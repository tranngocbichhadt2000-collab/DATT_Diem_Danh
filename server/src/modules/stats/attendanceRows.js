import { DAY_MS, fromVn } from '../../lib/time.js';
import { AttendanceRecord } from '../../models/AttendanceRecord.js';
import { AttendanceSession } from '../../models/AttendanceSession.js';
import { CourseClass } from '../../models/CourseClass.js';
import { Meeting } from '../../models/Meeting.js';
import { User } from '../../models/User.js';

const byId = (documents) => new Map(documents.map((document) => [String(document._id), document]));

export const dateFilter = ({ from, to }) =>
  from || to
    ? {
        startAt: {
          ...(from && { $gte: fromVn(from) }),
          ...(to && { $lt: new Date(fromVn(to).getTime() + DAY_MS) }),
        },
      }
    : {};

// The one place that turns records and rosters into results. Every record gives a row, and in a
// closed session everyone in the roster without a record gives an absent row.
// from and to are Vietnam dates, both included. Rows are sorted by meeting time, then student code.
export async function attendanceRows({ classIds, studentId, meetingIds, from, to }) {
  const scope = {
    ...(classIds && { courseClass: { $in: classIds } }),
    ...((meetingIds || from || to) && {
      meeting: {
        $in: await Meeting.find({
          ...(meetingIds && { _id: { $in: meetingIds } }),
          ...(classIds && { courseClass: { $in: classIds } }),
          ...dateFilter({ from, to }),
        }).distinct('_id'),
      },
    }),
  };
  // Sessions first: a check-in saved in between must win over the absence, not the other way round.
  const sessions = await AttendanceSession.find({
    ...scope,
    status: 'closed',
    ...(studentId && { roster: studentId }),
  }).lean();
  const records = await AttendanceRecord.find({
    ...scope,
    ...(studentId && { student: studentId }),
  }).lean();

  const recorded = new Set(records.map(({ meeting, student }) => `${meeting} ${student}`));
  const results = [
    ...records.map((record) => ({
      meeting: record.meeting,
      courseClass: record.courseClass,
      student: record.student,
      status: record.status,
      method: record.method,
      checkedAt: record.checkedAt ?? null,
      record,
    })),
    ...sessions.flatMap(({ meeting, courseClass, roster }) =>
      (studentId ? [studentId] : roster)
        .filter((student) => !recorded.has(`${meeting} ${student}`))
        .map((student) => ({
          meeting,
          courseClass,
          student,
          status: 'absent',
          method: null,
          checkedAt: null,
          record: null,
        })),
    ),
  ];

  const idsOf = (key) => [...new Set(results.map((result) => String(result[key])))];
  const [meetings, classes, students] = await Promise.all([
    Meeting.find({ _id: { $in: idsOf('meeting') } }).lean(),
    CourseClass.find({ _id: { $in: idsOf('courseClass') } })
      .select('-students')
      .populate([
        { path: 'subject', select: 'code name' },
        { path: 'lecturer', select: 'code fullName' },
      ])
      .lean(),
    User.find({ _id: { $in: idsOf('student') } })
      .select('code fullName adminClass')
      .lean(),
  ]);
  const [meetingById, classById, studentById] = [byId(meetings), byId(classes), byId(students)];
  return results
    .map((result) => ({
      ...result,
      meeting: meetingById.get(String(result.meeting)),
      courseClass: classById.get(String(result.courseClass)),
      student: studentById.get(String(result.student)),
    }))
    .sort(
      (a, b) => a.meeting.startAt - b.meeting.startAt || (a.student.code < b.student.code ? -1 : 1),
    );
}
