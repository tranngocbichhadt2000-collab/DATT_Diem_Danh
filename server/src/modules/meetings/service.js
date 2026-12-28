import { lockTimetable, withTransaction } from '../../db.js';
import { AppError, notFound } from '../../lib/errors.js';
import { vnDateString, vnTimeString } from '../../lib/time.js';
import { AttendanceSession } from '../../models/AttendanceSession.js';
import { CourseClass } from '../../models/CourseClass.js';
import { Meeting } from '../../models/Meeting.js';
import { visibleTo } from '../classes/service.js';
import { notifySchedule } from '../notifications/service.js';
import { attendanceRows, dateFilter } from '../stats/attendanceRows.js';
import { syncThresholds } from '../stats/service.js';
import { describeConflict, findConflicts } from './conflicts.js';

export const MEETING_POPULATE = {
  path: 'courseClass',
  select: 'code semester subject lecturer absenceLimitPercent',
  populate: [
    { path: 'subject', select: 'code name' },
    { path: 'lecturer', select: 'code fullName' },
  ],
};

export const publicMeeting = ({ _id, courseClass, startAt, endAt, room, status }) => ({
  id: String(_id),
  startAt,
  endAt,
  room,
  status,
  class: { id: String(courseClass._id), code: courseClass.code, semester: courseClass.semester },
  subject: { code: courseClass.subject.code, name: courseClass.subject.name },
  lecturer: { code: courseClass.lecturer.code, fullName: courseClass.lecturer.fullName },
});

async function statusesOf(student, scope) {
  const rows = await attendanceRows({ ...scope, studentId: student.id });
  return new Map(rows.map(({ meeting, status }) => [String(meeting._id), status]));
}

export async function listMeetings({ from, to, classId }, user) {
  const classIds = await CourseClass.find({
    ...visibleTo(user),
    ...(classId && { _id: classId }),
  }).distinct('_id');
  const meetings = await Meeting.find({
    courseClass: { $in: classIds },
    ...dateFilter({ from, to }),
  })
    .sort({ startAt: 1, _id: 1 })
    .populate(MEETING_POPULATE);
  const sessions = await AttendanceSession.find({ meeting: { $in: meetings.map((m) => m._id) } });
  const byMeeting = new Map(sessions.map((session) => [String(session.meeting), session]));
  const myStatuses =
    user.role === 'student' ? await statusesOf(user, { classIds, from, to }) : undefined;
  return meetings.map((meeting) => {
    const session = byMeeting.get(meeting.id);
    return {
      ...publicMeeting(meeting),
      session: session ? { id: session.id, status: session.status } : null,
      ...(myStatuses && { myStatus: myStatuses.get(meeting.id) ?? null }),
    };
  });
}

function checkTimes({ startAt, endAt }) {
  const wrong = (message) =>
    new AppError(400, 'VALIDATION', message, [{ field: 'endAt', message }]);
  if (endAt <= startAt) throw wrong('Giờ kết thúc phải sau giờ bắt đầu');
  if (vnDateString(startAt) !== vnDateString(endAt)) {
    throw wrong('Buổi học phải bắt đầu và kết thúc trong cùng một ngày');
  }
}

async function checkConflicts(meeting, courseClass, dbSession) {
  const { startAt, endAt, room } = meeting;
  const candidate = {
    startAt,
    endAt,
    room,
    lecturer: courseClass.lecturer,
    classCode: courseClass.code,
  };
  const [conflict] = await findConflicts([candidate], {
    ignoreMeetingIds: [meeting._id],
    dbSession,
  });
  if (conflict) throw new AppError(409, 'CONFLICT', describeConflict(conflict));
}

async function announce(meeting, title) {
  const { startAt, endAt, room, courseClass } = meeting;
  const day = vnDateString(startAt);
  await notifySchedule(await CourseClass.findById(courseClass._id), {
    title,
    body: `${courseClass.subject.name} (${courseClass.code}): ${vnTimeString(startAt)}–${vnTimeString(endAt)} ngày ${day.split('-').reverse().join('/')}, phòng ${room}.`,
    day,
    meeting: meeting._id,
  });
  await syncThresholds(meeting.courseClass._id);
}

export async function createMeeting({ classId, ...fields }) {
  checkTimes(fields);
  const meeting = await withTransaction(async (dbSession) => {
    await lockTimetable(dbSession);
    const courseClass = await CourseClass.findById(classId).session(dbSession);
    if (!courseClass) throw notFound('Không tìm thấy lớp học phần');
    const draft = new Meeting({ ...fields, courseClass: classId, source: 'manual' });
    await checkConflicts(draft, courseClass, dbSession);
    return draft.save({ session: dbSession });
  });
  await meeting.populate(MEETING_POPULATE);
  await announce(meeting, 'Có buổi học mới');
  return publicMeeting(meeting);
}

function describeChange(meeting) {
  if (meeting.isModified('status')) {
    return meeting.status === 'cancelled' ? 'Buổi học bị hủy' : 'Buổi học được khôi phục';
  }
  return ['startAt', 'endAt', 'room'].some((path) => meeting.isModified(path))
    ? 'Buổi học đổi lịch'
    : null;
}

export async function updateMeeting(id, changes) {
  let change;
  const meeting = await withTransaction(async (dbSession) => {
    await lockTimetable(dbSession);
    const current = await Meeting.findById(id).session(dbSession);
    if (!current) throw notFound('Không tìm thấy buổi học');
    if (await AttendanceSession.exists({ meeting: id }).session(dbSession)) {
      throw new AppError(409, 'HAS_SESSION', 'Buổi học đã điểm danh nên không thể đổi hoặc hủy');
    }
    current.set({ ...changes, source: 'manual' });
    change = describeChange(current);
    checkTimes(current);
    if (current.status === 'scheduled') {
      const courseClass = await CourseClass.findById(current.courseClass).session(dbSession);
      await checkConflicts(current, courseClass, dbSession);
    }
    return current.save({ session: dbSession });
  });
  await meeting.populate(MEETING_POPULATE);
  if (change) await announce(meeting, change);
  return publicMeeting(meeting);
}
