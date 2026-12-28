import { CourseClass } from '../../models/CourseClass.js';
import { currentSemester, publicClass } from '../classes/service.js';
import { attendanceRows } from '../stats/attendanceRows.js';
import { absenceOf, countMeetings } from '../stats/service.js';

// Includes classes the student has left, as long as results remain.
export async function myAttendance(user, { classId }, now) {
  const rows = await attendanceRows({
    studentId: user.id,
    ...(classId && { classIds: [classId] }),
  });
  const enrolledIn = await CourseClass.find({
    students: user._id,
    ...(classId && { _id: classId }),
  }).distinct('_id');
  const classes = await CourseClass.find({
    _id: { $in: [...enrolledIn, ...rows.map(({ courseClass }) => courseClass._id)] },
  })
    .sort({ code: 1 })
    .populate(['subject', 'lecturer']);
  const totals = await countMeetings(classes.map(({ _id }) => _id));
  const rowsOf = Map.groupBy(rows, ({ courseClass }) => String(courseClass._id));
  return {
    currentSemester: await currentSemester({ _id: { $in: classes.map(({ _id }) => _id) } }, now),
    classes: classes.map((courseClass) => {
      const { subject, lecturer, id, code, semester } = publicClass(courseClass);
      const totalMeetings = totals.get(id) ?? 0;
      return {
        class: { id, code, semester },
        subject,
        lecturer: { fullName: lecturer.fullName },
        totalMeetings,
        absenceLimitPercent: courseClass.absenceLimitPercent,
        ...absenceOf(rowsOf.get(id) ?? [], totalMeetings, courseClass.absenceLimitPercent),
      };
    }),
    records: rows
      .map(({ meeting, courseClass, status, checkedAt }) => ({
        meeting: {
          id: String(meeting._id),
          startAt: meeting.startAt,
          endAt: meeting.endAt,
          room: meeting.room,
        },
        class: { id: String(courseClass._id), code: courseClass.code },
        subject: { name: courseClass.subject.name },
        status,
        checkedAt,
      }))
      .reverse(),
  };
}
