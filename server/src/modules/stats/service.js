import { CourseClass } from '../../models/CourseClass.js';
import { Meeting } from '../../models/Meeting.js';
import { Notification } from '../../models/Notification.js';
import { User } from '../../models/User.js';
import { notify } from '../notifications/service.js';
import { attendanceRows } from './attendanceRows.js';

const ROUNDING = 1e-9;

export function absenceLevel(rate, limitPercent) {
  const percent = rate * 100;
  if (percent > limitPercent + ROUNDING) return 'exceeded';
  return percent > 0 && percent >= limitPercent / 2 - ROUNDING ? 'warning' : 'ok';
}

export function countStatuses(rows) {
  const counts = { present: 0, late: 0, absent: 0, excused: 0 };
  for (const { status } of rows) counts[status] += 1;
  return counts;
}

// The share of results that count as attending; null while there are none.
export function attendanceRate(rows) {
  const { present, late } = countStatuses(rows);
  return rows.length ? (present + late) / rows.length : null;
}

export function absenceOf(rows, totalMeetings, limitPercent) {
  const counts = countStatuses(rows);
  const absenceRate = totalMeetings ? counts.absent / totalMeetings : 0;
  return { ...counts, absenceRate, level: absenceLevel(absenceRate, limitPercent) };
}

// How many meetings each class has over the whole term, cancelled ones left out.
export async function countMeetings(classIds) {
  const counts = await Meeting.aggregate([
    { $match: { courseClass: { $in: classIds }, status: 'scheduled' } },
    { $group: { _id: '$courseClass', total: { $sum: 1 } } },
  ]);
  return new Map(counts.map(({ _id, total }) => [String(_id), total]));
}

// One summary per class, about the students enrolled now.
export async function classSummaries(filter) {
  const classes = await CourseClass.find(filter).sort({ code: 1 }).lean();
  const classIds = classes.map(({ _id }) => _id);
  const [totals, rows, students] = await Promise.all([
    countMeetings(classIds),
    attendanceRows({ classIds }),
    User.find({ _id: { $in: classes.flatMap((courseClass) => courseClass.students) } })
      .select('code fullName adminClass')
      .sort({ code: 1 })
      .lean(),
  ]);
  const key = (classId, studentId) => `${classId} ${studentId}`;
  const grouped = Map.groupBy(rows, (row) => key(row.courseClass._id, row.student._id));
  return classes.map((courseClass) => {
    const totalMeetings = totals.get(String(courseClass._id)) ?? 0;
    const enrolled = new Set(courseClass.students.map(String));
    return {
      classId: String(courseClass._id),
      totalMeetings,
      students: students
        .filter(({ _id }) => enrolled.has(String(_id)))
        .map(({ _id, code, fullName, adminClass }) => ({
          student: { id: String(_id), code, fullName, adminClass },
          ...absenceOf(
            grouped.get(key(courseClass._id, _id)) ?? [],
            totalMeetings,
            courseClass.absenceLimitPercent,
          ),
        })),
    };
  });
}

export async function classSummary(classId) {
  const [summary] = await classSummaries({ _id: classId });
  return summary;
}

const THRESHOLDS = {
  warning: {
    type: 'absence_warning',
    title: 'Sắp chạm ngưỡng vắng',
    levels: ['warning', 'exceeded'],
  },
  exceeded: { type: 'absence_exceeded', title: 'Vượt ngưỡng vắng', levels: ['exceeded'] },
};

async function applyThresholds(courseClass, students) {
  const classId = courseClass._id;
  for (const [level, { type, title, levels }] of Object.entries(THRESHOLDS)) {
    const dedupeKey = `threshold:${classId}:${level}`;
    const idsAt = (wanted) =>
      students.filter((row) => wanted.includes(row.level)).map(({ student }) => student.id);
    await Notification.deleteMany({ dedupeKey, user: { $nin: idsAt(levels) } });
    const body = `Số buổi vắng môn ${courseClass.subject.name} (${courseClass.code}) ${
      level === 'exceeded' ? 'đã vượt' : 'đã đạt ít nhất một nửa'
    } ngưỡng ${courseClass.absenceLimitPercent}%.`;
    // The limit may have changed since a warning was sent, and it is not sent twice. Both
    // texts stay true for someone who has since moved on to the next level.
    await Notification.updateMany({ dedupeKey, body: { $ne: body } }, { body });
    await notify(idsAt([level]), { type, title, body, link: '/student/history', dedupeKey });
  }
}

// Makes threshold notifications match the numbers: sends what became true, removes what no longer
// is. Safe to run any number of times. It looks again after writing, because results may have
// changed in the meantime.
export async function syncThresholds(classId) {
  const courseClass = await CourseClass.findById(classId).populate('subject', 'name').lean();
  let applied;
  for (;;) {
    const { students } = await classSummary(classId);
    const levels = students.map(({ student, level }) => `${student.id} ${level}`).join();
    if (levels === applied) return;
    await applyThresholds(courseClass, students);
    applied = levels;
  }
}

// Run at startup: finds warnings missed because the server stopped between a change and its sync.
export async function syncAllThresholds() {
  for (const classId of await CourseClass.distinct('_id')) await syncThresholds(classId);
}
