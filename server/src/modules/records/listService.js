import { normalizeSearch } from '../../lib/text.js';
import { attendanceRows } from '../stats/attendanceRows.js';

// Results of all classes, newest meeting first. Absences are worked out rather than stored, so
// filtering by person and status happens here and not in the database.
export async function listRecords({ classId, from, to, search, status, page, pageSize }) {
  const rows = await attendanceRows({ ...(classId && { classIds: [classId] }), from, to });
  const words = normalizeSearch(search).split(/\s+/).filter(Boolean);
  const found = rows
    .filter(({ student, status: actual }) => {
      const text = normalizeSearch(`${student.code} ${student.fullName}`);
      return (!status || actual === status) && words.every((word) => text.includes(word));
    })
    .sort(
      (a, b) =>
        b.meeting.startAt - a.meeting.startAt ||
        a.courseClass.code.localeCompare(b.courseClass.code) ||
        a.student.code.localeCompare(b.student.code),
    );
  return {
    total: found.length,
    items: found
      .slice((page - 1) * pageSize, page * pageSize)
      .map(({ meeting, courseClass, student, status: actual, method, checkedAt, record }) => ({
        id: `${meeting._id}-${student._id}`,
        meeting: {
          id: String(meeting._id),
          startAt: meeting.startAt,
          endAt: meeting.endAt,
          room: meeting.room,
        },
        class: { id: String(courseClass._id), code: courseClass.code },
        subject: { name: courseClass.subject.name },
        student: { id: String(student._id), code: student.code, fullName: student.fullName },
        status: actual,
        method,
        checkedAt,
        edited: Boolean(record?.history.some(({ from }) => from)),
      })),
  };
}
