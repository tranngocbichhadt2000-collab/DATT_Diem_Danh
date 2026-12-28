import { withTransaction } from '../../db.js';
import { AppError, notFound } from '../../lib/errors.js';
import { vnDateString } from '../../lib/time.js';
import { AttendanceRecord } from '../../models/AttendanceRecord.js';
import { AttendanceSession } from '../../models/AttendanceSession.js';
import { CourseClass } from '../../models/CourseClass.js';
import { Meeting } from '../../models/Meeting.js';
import { User } from '../../models/User.js';
import { visibleTo } from '../classes/service.js';
import { MEETING_POPULATE, publicMeeting } from '../meetings/service.js';
import { notify } from '../notifications/service.js';
import { newSecret, settleSession } from '../sessions/service.js';

const DUPLICATE_KEY = 11000;
const STATUS_LABELS = { present: 'Có mặt', late: 'Muộn', absent: 'Vắng', excused: 'Có phép' };

async function getMeeting(meetingId, user) {
  const meeting = await Meeting.findById(meetingId).populate(MEETING_POPULATE);
  const visible =
    meeting && (await CourseClass.exists({ _id: meeting.courseClass._id, ...visibleTo(user) }));
  if (!visible) throw notFound('Không tìm thấy buổi học');
  return meeting;
}

async function readState(meeting, dbSession = null) {
  const [courseClass, session, records] = [
    await CourseClass.findById(meeting.courseClass._id).session(dbSession),
    await AttendanceSession.findOne({ meeting: meeting._id }).session(dbSession),
    await AttendanceRecord.find({ meeting: meeting._id }).session(dbSession),
  ];
  return {
    session,
    enrolled: courseClass.students.map(String),
    roster: new Set(session?.roster.map(String)),
    records: new Map(records.map((record) => [String(record.student), record])),
  };
}

const statusOf = ({ records, roster }, studentId) =>
  records.get(studentId)?.status ?? (roster.has(studentId) ? 'absent' : null);

export async function getRecords(meetingId, user) {
  const meeting = await getMeeting(meetingId, user);
  const state = await readState(meeting);
  const { session, records, enrolled, roster } = state;
  const people = await User.find({
    _id: { $in: [...new Set([...enrolled, ...roster, ...records.keys()])] },
  })
    .select('code fullName adminClass')
    .sort({ code: 1 });
  const editorIds = [...records.values()].flatMap(({ history }) => history.map(({ by }) => by));
  const editors = await User.find({ _id: { $in: editorIds } }).select('fullName');
  const nameOf = new Map(editors.map(({ id, fullName }) => [id, fullName]));

  const { class: courseClass, subject, lecturer, ...rest } = publicMeeting(meeting);
  return {
    meeting: rest,
    class: courseClass,
    subject,
    lecturer,
    session: session && { id: session.id, status: session.status },
    students: people.map(({ id, code, fullName, adminClass }) => {
      const record = records.get(id);
      return {
        student: { id, code, fullName, adminClass },
        status: statusOf(state, id),
        method: record?.method ?? null,
        checkedAt: record?.checkedAt ?? null,
        note: record?.note ?? '',
        version: record?.version ?? 0,
        history: (record?.history ?? []).map(({ by, at, from, to, note }) => ({
          by: { fullName: nameOf.get(String(by)) },
          at,
          from: from ?? null,
          to,
          note: note ?? '',
        })),
      };
    }),
  };
}

const invalid = (message) =>
  new AppError(400, 'VALIDATION', message, [{ field: 'entries', message }]);

// Raised inside the transaction; the caller adds the current rows to the answer.
class OutOfDate extends Error {}

async function startMakeUp(meetingId, state, entries, now, dbSession) {
  // Written and read here, not before the transaction: it may have been moved or cancelled since.
  const meeting = await Meeting.findByIdAndUpdate(
    meetingId,
    { $inc: { sessionCount: 1 } },
    { session: dbSession },
  );
  if (meeting.status === 'cancelled') {
    throw new AppError(409, 'MEETING_CANCELLED', 'Buổi học này đã bị hủy');
  }
  if (meeting.endAt > now) {
    throw new AppError(409, 'NOT_ENDED', 'Chỉ điểm danh bù được khi buổi học đã kết thúc');
  }
  const given = new Set(entries.map(({ studentId }) => studentId));
  if (state.enrolled.some((id) => !given.has(id))) {
    throw invalid('Hãy chọn trạng thái cho tất cả sinh viên');
  }
  await AttendanceSession.create(
    [
      {
        meeting: meeting._id,
        courseClass: meeting.courseClass,
        status: 'closed',
        secret: newSecret(),
        openedAt: meeting.startAt,
        lateAt: meeting.startAt,
        expiresAt: meeting.endAt,
        closedAt: now,
        roster: state.enrolled,
      },
    ],
    { session: dbSession },
  );
}

async function saveEntry(entry, { meeting, state, by, now, dbSession }) {
  const { studentId, status } = entry;
  const record = state.records.get(studentId);
  const from = statusOf(state, studentId);
  if ((record?.version ?? 0) !== entry.version || from !== entry.from) throw new OutOfDate();
  const note = entry.note ?? record?.note ?? '';
  if (status === from && note === (record?.note ?? '')) return null;

  const change = { by, at: now, from: from ?? undefined, to: status, note };
  if (record) {
    const { matchedCount } = await AttendanceRecord.updateOne(
      { _id: record._id, version: record.version },
      { $set: { status, note }, $inc: { version: 1 }, $push: { history: change } },
      { session: dbSession },
    );
    if (matchedCount === 0) throw new OutOfDate();
  } else {
    await AttendanceRecord.create(
      [
        {
          meeting: meeting._id,
          courseClass: meeting.courseClass._id,
          student: studentId,
          status,
          note,
          method: 'manual',
          history: [change],
        },
      ],
      { session: dbSession },
    );
  }
  return { studentId, from, to: status };
}

function saveAll(meeting, entries, by, now) {
  return withTransaction(async (dbSession) => {
    const state = await readState(meeting, dbSession);
    const isMakeUp = !state.session;
    const known = new Set([...state.enrolled, ...state.roster, ...state.records.keys()]);
    if (entries.some(({ studentId }) => !known.has(studentId))) {
      throw invalid('Có sinh viên không thuộc lớp này');
    }
    if (isMakeUp) await startMakeUp(meeting._id, state, entries, now, dbSession);
    const context = { meeting, state, by, now, dbSession };
    const changes = [];
    for (const entry of entries) changes.push(await saveEntry(entry, context));
    const saved = changes.filter(Boolean);
    if (!isMakeUp && saved.length > 0) {
      await AttendanceSession.updateOne(
        { meeting: meeting._id },
        { $inc: { revision: 1 } },
        { session: dbSession },
      );
    }
    return { isMakeUp, changes: saved };
  });
}

async function announceEdits(meeting, changes) {
  const { subject, code } = meeting.courseClass;
  const day = vnDateString(meeting.startAt).split('-').reverse().join('/');
  // settleSession announces a first absence, and a note alone changes nothing for the student.
  const news = changes.filter(({ from, to }) => from !== to && (from || to !== 'absent'));
  const byChange = Map.groupBy(news, ({ from, to }) =>
    from ? `${STATUS_LABELS[from]} thành ${STATUS_LABELS[to]}` : STATUS_LABELS[to],
  );
  for (const [text, group] of byChange) {
    await notify(
      group.map(({ studentId }) => studentId),
      {
        type: 'record_edited',
        title: 'Kết quả điểm danh được sửa',
        body: `${subject.name} (${code}), buổi ngày ${day}: ${text}.`,
        link: '/student/history',
        meeting: meeting._id,
      },
    );
  }
}

// entries: [{ studentId, from, status, note?, version }]. All are saved, or none.
export async function saveRecords(meetingId, entries, user, now) {
  const meeting = await getMeeting(meetingId, user);
  let result;
  try {
    result = await saveAll(meeting, entries, user._id, now);
  } catch (error) {
    if (!(error instanceof OutOfDate) && error.code !== DUPLICATE_KEY) throw error;
    throw new AppError(
      409,
      'EDIT_CONFLICT',
      'Kết quả vừa được người khác thay đổi. Hãy xem lại rồi lưu',
      await getRecords(meetingId, user),
    );
  }
  const { isMakeUp, changes } = result;
  if (!isMakeUp) await announceEdits(meeting, changes);
  if (isMakeUp || changes.length > 0) {
    const session = await AttendanceSession.findOne({ meeting: meetingId });
    await settleSession(session.id);
  }
  return getRecords(meetingId, user);
}
