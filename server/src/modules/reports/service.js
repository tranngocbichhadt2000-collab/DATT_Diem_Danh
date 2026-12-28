import { vnDayRange, vnWeekStart } from '../../lib/time.js';
import { AttendanceSession } from '../../models/AttendanceSession.js';
import { CourseClass } from '../../models/CourseClass.js';
import { Meeting } from '../../models/Meeting.js';
import { getClassForUser, publicClass, visibleTo } from '../classes/service.js';
import { MEETING_POPULATE, publicMeeting } from '../meetings/service.js';
import { attendanceRows } from '../stats/attendanceRows.js';
import { attendanceRate, classSummaries, classSummary, countStatuses } from '../stats/service.js';

const LIST_SIZE = 20;

const publicSession = (session) => (session ? { id: session.id, status: session.status } : null);

async function sessionsOf(meetings) {
  const sessions = await AttendanceSession.find({ meeting: { $in: meetings.map((m) => m._id) } });
  return new Map(sessions.map((session) => [String(session.meeting), session]));
}

// While a session is open only arrivals are known, which would look like full attendance.
async function finishedRows(classIds) {
  const [rows, open] = await Promise.all([
    attendanceRows({ classIds }),
    AttendanceSession.find({ courseClass: { $in: classIds }, status: 'open' }).distinct('meeting'),
  ]);
  const openIds = new Set(open.map(String));
  return rows.filter(({ meeting }) => !openIds.has(String(meeting._id)));
}

export async function overview(semester) {
  const classes = await CourseClass.find(semester ? { semester } : {})
    .sort({ code: 1 })
    .populate(['subject', 'lecturer']);
  const classIds = classes.map(({ _id }) => _id);
  const [rows, summaries, finished] = await Promise.all([
    finishedRows(classIds),
    classSummaries({ _id: { $in: classIds } }),
    AttendanceSession.find({ courseClass: { $in: classIds }, status: 'closed' }).lean(),
  ]);
  const summaryOf = new Map(summaries.map((summary) => [summary.classId, summary]));
  const rowsOf = Map.groupBy(rows, ({ courseClass }) => String(courseClass._id));
  const byWeek = Map.groupBy(rows, ({ meeting }) => vnWeekStart(meeting.startAt));
  const infoOf = new Map(
    classes.map(({ id, code, subject }) => [id, { id, code, subjectName: subject.name }]),
  );
  const atRisk = atRiskOf(summaries, infoOf);
  return {
    totals: {
      students: new Set(classes.flatMap(({ students }) => students.map(String))).size,
      classes: classes.length,
      attendanceRate: attendanceRate(rows),
      atRisk: new Set(atRisk.map(({ student }) => student.id)).size,
    },
    statusCounts: countStatuses(rows),
    byWeek: [...byWeek]
      .map(([weekStart, group]) => ({ weekStart, attendanceRate: attendanceRate(group) }))
      .sort((a, b) => (a.weekStart < b.weekStart ? -1 : 1)),
    byClass: classes.map((courseClass) => {
      const { id, code, subject, lecturer, studentCount } = publicClass(courseClass);
      const own = rowsOf.get(id) ?? [];
      const { totalMeetings, students } = summaryOf.get(id);
      return {
        class: { id, code },
        subject,
        lecturer,
        studentCount,
        // Counted from sessions, not results: a class without students has none.
        takenMeetings: finished.filter((session) => courseClass._id.equals(session.courseClass))
          .length,
        totalMeetings,
        attendanceRate: attendanceRate(own),
        atRisk: students.filter(({ level }) => level !== 'ok').length,
      };
    }),
    atRisk,
  };
}

export async function classReport(classId, user) {
  const courseClass = await getClassForUser(classId, user);
  const meetings = await Meeting.find({ courseClass: classId }).sort({ startAt: 1 });
  const [sessions, rows, summary] = await Promise.all([
    sessionsOf(meetings),
    attendanceRows({ classIds: [classId] }),
    classSummary(classId),
  ]);
  const byMeeting = Map.groupBy(rows, ({ meeting }) => String(meeting._id));
  const statusOf = new Map(
    rows.map(({ meeting, student, status }) => [`${meeting._id} ${student._id}`, status]),
  );
  const finished = rows.filter(
    ({ meeting }) => sessions.get(String(meeting._id))?.status === 'closed',
  );
  return {
    class: publicClass(courseClass),
    totalMeetings: summary.totalMeetings,
    summary: { ...countStatuses(finished), attendanceRate: attendanceRate(finished) },
    byMeeting: meetings.map(({ id, startAt, endAt, room, status }) => ({
      meetingId: id,
      startAt,
      endAt,
      room,
      status,
      session: publicSession(sessions.get(id)),
      ...countStatuses(byMeeting.get(id) ?? []),
    })),
    students: summary.students.map((row) => ({
      ...row,
      statuses: meetings.map(({ id }) => statusOf.get(`${id} ${row.student.id}`) ?? null),
    })),
  };
}

export async function lecturerHome(user, now) {
  const own = visibleTo(user);
  const classes = await CourseClass.find(own).populate('subject');
  const classIds = classes.map(({ _id }) => _id);
  const enrolledIn = new Map(classes.map(({ id, students }) => [id, students.map(String)]));
  const { start, end } = vnDayRange(now);
  const scheduled = { courseClass: { $in: classIds }, status: 'scheduled' };
  const attendedIds = await AttendanceSession.find({ courseClass: { $in: classIds } }).distinct(
    'meeting',
  );
  const [today, withoutAttendance, summaries] = await Promise.all([
    Meeting.find({ courseClass: { $in: classIds }, startAt: { $gte: start, $lt: end } })
      .sort({ startAt: 1 })
      .populate(MEETING_POPULATE),
    Meeting.find({ ...scheduled, endAt: { $lte: now }, _id: { $nin: attendedIds } })
      .sort({ startAt: -1 })
      .limit(LIST_SIZE)
      .populate(MEETING_POPULATE),
    classSummaries(own),
  ]);
  const [sessions, rows] = await Promise.all([
    sessionsOf(today),
    attendanceRows({ meetingIds: today.map(({ _id }) => _id) }),
  ]);
  const classById = new Map(
    classes.map(({ id, code, subject }) => [id, { id, code, subjectName: subject.name }]),
  );
  return {
    today: today.map((meeting) => {
      const session = sessions.get(meeting.id);
      const own = rows.filter((row) => meeting._id.equals(row.meeting._id));
      const counts = countStatuses(own);
      // The same people as on the live screen: once closed, those the session counted.
      const people = new Set([
        ...(session?.status === 'closed' ? [] : enrolledIn.get(String(meeting.courseClass._id))),
        ...own.map(({ student }) => String(student._id)),
      ]);
      return {
        ...publicMeeting(meeting),
        session: publicSession(session),
        studentCount: people.size,
        attended: counts.present + counts.late,
      };
    }),
    withoutAttendance: withoutAttendance.map(publicMeeting),
    atRisk: atRiskOf(summaries, classById),
  };
}

// Everyone at or near the absence limit, the worst first.
export const atRiskOf = (summaries, classById) =>
  summaries
    .flatMap(({ classId, students }) =>
      students
        .filter(({ level }) => level !== 'ok')
        .map(({ student, absent, absenceRate, level }) => ({
          student,
          class: classById.get(classId),
          absent,
          absenceRate,
          level,
        })),
    )
    .sort((a, b) => b.absenceRate - a.absenceRate || (a.student.code < b.student.code ? -1 : 1));
