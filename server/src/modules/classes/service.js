import { lockTimetable, withTransaction } from '../../db.js';
import { AppError, notFound } from '../../lib/errors.js';
import { findPage, searchFilter } from '../../lib/request.js';
import { AttendanceSession } from '../../models/AttendanceSession.js';
import { CourseClass } from '../../models/CourseClass.js';
import { Meeting } from '../../models/Meeting.js';
import { publicSubject, Subject } from '../../models/Subject.js';
import { User } from '../../models/User.js';
import { describeConflict, findConflicts } from '../meetings/conflicts.js';
import { syncThresholds } from '../stats/service.js';

const PEOPLE_FIELDS = 'code fullName email adminClass active';
const POPULATE = [{ path: 'subject' }, { path: 'lecturer', select: PEOPLE_FIELDS }];

const person = (user) => ({
  id: String(user._id),
  code: user.code,
  fullName: user.fullName,
  email: user.email,
  adminClass: user.adminClass,
  active: user.active,
});

export const publicClass = (courseClass) => ({
  id: String(courseClass._id),
  code: courseClass.code,
  subject: publicSubject(courseClass.subject),
  lecturer: person(courseClass.lecturer),
  semester: courseClass.semester,
  studentCount: courseClass.students.length,
  absenceLimitPercent: courseClass.absenceLimitPercent,
});

// The classes a person may see. Everything about a class goes through this filter.
export function visibleTo(user) {
  if (user.role === 'admin') return {};
  return user.role === 'lecturer' ? { lecturer: user._id } : { students: user._id };
}

export async function getClassForUser(classId, user) {
  const courseClass = await CourseClass.findOne({ _id: classId, ...visibleTo(user) }).populate(
    POPULATE,
  );
  if (!courseClass) throw notFound('Không tìm thấy lớp học phần');
  return courseClass;
}

export async function listClasses({ search, semester, page, pageSize }, user) {
  const byText = searchFilter(search);
  const filter = {
    ...visibleTo(user),
    ...(semester && { semester }),
    ...(search && {
      $or: [byText, { subject: { $in: await Subject.find(byText).distinct('_id') } }],
    }),
  };
  const options = { page, pageSize, sort: { semester: -1, code: 1 }, populate: POPULATE };
  const { rows, total } = await findPage(CourseClass, filter, options);
  return { items: rows.map(publicClass), total };
}

export async function listSemesters(user) {
  return (await CourseClass.find(visibleTo(user)).distinct('semester')).sort().reverse();
}

// Semesters are free text, so the timetable says which one is running: the last to have begun, or
// the first to come. Setting up the next semester early therefore changes nothing.
export async function currentSemester(classFilter, now) {
  const classes = await CourseClass.find(classFilter).select('semester').lean();
  const semesterOf = new Map(classes.map(({ _id, semester }) => [String(_id), semester]));
  const starts = await Meeting.aggregate([
    { $match: { courseClass: { $in: classes.map(({ _id }) => _id) }, status: 'scheduled' } },
    { $group: { _id: '$courseClass', first: { $min: '$startAt' } } },
    { $sort: { first: 1 } },
  ]);
  const begins = new Map();
  for (const { _id, first } of starts) {
    const semester = semesterOf.get(String(_id));
    if (!begins.has(semester)) begins.set(semester, first);
  }
  const inOrder = [...begins];
  const running = inOrder.findLast(([, first]) => first <= now) ?? inOrder[0];
  return running?.[0] ?? [...new Set(semesterOf.values())].sort().at(-1) ?? null;
}

export async function getClassDetail(classId, user) {
  const courseClass = await getClassForUser(classId, user);
  const detail = publicClass(courseClass);
  if (user.role === 'student') return detail;
  const students = await User.find({ _id: { $in: courseClass.students } }).sort({ code: 1 });
  return { ...detail, students: students.map(person) };
}

async function checkReferences({ subjectId, lecturerId }, dbSession, currentLecturer) {
  const wrong = (field, message) => new AppError(400, 'VALIDATION', message, [{ field, message }]);
  if (subjectId && !(await Subject.exists({ _id: subjectId }).session(dbSession))) {
    throw wrong('subjectId', 'Môn học không tồn tại');
  }
  const lecturer =
    lecturerId && (await User.findOne({ _id: lecturerId, role: 'lecturer' }).session(dbSession));
  if (lecturerId && !lecturer) throw wrong('lecturerId', 'Hãy chọn một tài khoản giảng viên');
  // A class keeps a lecturer who was locked later, so that its other details can still be edited.
  if (lecturer && !lecturer.active && !lecturer.equals(currentLecturer)) {
    throw wrong('lecturerId', 'Tài khoản giảng viên này đang bị khóa');
  }
}

const toFields = ({ subjectId, lecturerId, ...fields }) => ({
  ...fields,
  ...(subjectId && { subject: subjectId }),
  ...(lecturerId && { lecturer: lecturerId }),
});

export async function createClass(input) {
  const courseClass = await withTransaction(async (dbSession) => {
    // Locked, so the subject cannot be deleted between the check and the save.
    await lockTimetable(dbSession);
    await checkReferences(input, dbSession);
    const [created] = await CourseClass.create([toFields(input)], { session: dbSession });
    return created;
  });
  return publicClass(await courseClass.populate(POPULATE));
}

async function checkNewLecturer(courseClass, now, dbSession) {
  const meetings = await Meeting.find({
    courseClass: courseClass._id,
    status: 'scheduled',
    startAt: { $gt: now },
  })
    .session(dbSession)
    .lean();
  const conflicts = await findConflicts(
    meetings.map((meeting) => ({ ...meeting, lecturer: courseClass.lecturer })),
    { ignoreMeetingIds: meetings.map(({ _id }) => _id), dbSession },
  );
  const clash = conflicts.find(({ type }) => type === 'lecturer');
  if (clash) throw new AppError(409, 'CONFLICT', describeConflict(clash));
}

// Results belong to the class, so they follow it to another subject or semester. That is right for
// a correction, and wrong when someone reuses last semester's class.
async function checkResultsStay(courseClass, dbSession) {
  if (!courseClass.isModified('subject') && !courseClass.isModified('semester')) return;
  if (await AttendanceSession.exists({ courseClass: courseClass._id }).session(dbSession)) {
    const message =
      'Lớp này đã có kết quả điểm danh, và kết quả cũ sẽ chuyển sang môn và học kỳ mới. Nếu đây là lớp của học kỳ khác, hãy tạo lớp mới.';
    throw new AppError(409, 'HAS_RESULTS', message, [{ field: 'moveResults', message }]);
  }
}

export async function updateClass(classId, { moveResults, ...input }, now) {
  let limitChanged;
  const courseClass = await withTransaction(async (dbSession) => {
    await lockTimetable(dbSession);
    const current = await CourseClass.findById(classId).session(dbSession);
    if (!current) throw notFound('Không tìm thấy lớp học phần');
    await checkReferences(input, dbSession, current.lecturer);
    current.set(toFields(input));
    if (!moveResults) await checkResultsStay(current, dbSession);
    limitChanged = current.isModified('absenceLimitPercent');
    if (current.isModified('lecturer')) await checkNewLecturer(current, now, dbSession);
    return current.save({ session: dbSession });
  });
  if (limitChanged) await syncThresholds(classId);
  return publicClass(await courseClass.populate(POPULATE));
}

export async function deleteClass(classId, user) {
  await getClassForUser(classId, user);
  await withTransaction(async (dbSession) => {
    // Locked, so no meeting can be added between the check and the delete.
    await lockTimetable(dbSession);
    if (await Meeting.exists({ courseClass: classId }).session(dbSession)) {
      throw new AppError(409, 'IN_USE', 'Lớp học phần đã có buổi học nên không thể xóa');
    }
    await CourseClass.deleteOne({ _id: classId }, { session: dbSession });
  });
}

export async function addStudents(classId, codes, user) {
  const courseClass = await getClassForUser(classId, user);
  const wanted = [...new Set(codes.map((code) => code.toUpperCase()).filter(Boolean))];
  const found = await User.find({ code: { $in: wanted }, role: 'student' });
  const byCode = new Map(found.map((student) => [student.code, student._id]));
  const enrolled = new Set(courseClass.students.map(String));

  const result = { added: [], alreadyIn: [], notFound: [] };
  for (const code of wanted) {
    if (!byCode.has(code)) result.notFound.push(code);
    else if (enrolled.has(String(byCode.get(code)))) result.alreadyIn.push(code);
    else result.added.push(code);
  }
  await CourseClass.updateOne(
    { _id: classId },
    { $addToSet: { students: { $each: result.added.map((code) => byCode.get(code)) } } },
  );
  await syncThresholds(classId);
  return result;
}

export async function removeStudent(classId, studentId, user) {
  await getClassForUser(classId, user);
  await CourseClass.updateOne({ _id: classId }, { $pull: { students: studentId } });
  await syncThresholds(classId);
}
