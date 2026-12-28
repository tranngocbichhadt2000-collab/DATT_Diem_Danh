import { randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { withTransaction } from '../../db.js';
import { currentCodes } from '../../lib/attendanceCode.js';
import { AppError, notFound } from '../../lib/errors.js';
import { vnDateString, vnDayRange } from '../../lib/time.js';
import { AttendanceRecord } from '../../models/AttendanceRecord.js';
import { AttendanceSession } from '../../models/AttendanceSession.js';
import { CourseClass } from '../../models/CourseClass.js';
import { Meeting } from '../../models/Meeting.js';
import { Notification } from '../../models/Notification.js';
import { User } from '../../models/User.js';
import { visibleTo } from '../classes/service.js';
import { MEETING_POPULATE, publicMeeting } from '../meetings/service.js';
import { notify } from '../notifications/service.js';
import { attendanceRows } from '../stats/attendanceRows.js';
import { countStatuses, syncAllThresholds, syncThresholds } from '../stats/service.js';

const MINUTE_MS = 60 * 1000;
const TIMER_MS = 15 * 1000;

export const newSecret = () => randomBytes(32).toString('base64url');
const after = (now, minutes) => new Date(now.getTime() + minutes * MINUTE_MS);

// Attendance belongs to one day, so a session opened late in the evening ends at midnight.
const endAfter = (now, minutes) => new Date(Math.min(after(now, minutes), vnDayRange(now).end));

const publicSession = ({ id, status, openedAt, expiresAt, lateAt, closedAt }) => ({
  id,
  status,
  openedAt,
  expiresAt,
  lateAt,
  closedAt: closedAt ?? null,
});

function checkToday(meeting, now) {
  if (vnDateString(meeting.startAt) !== vnDateString(now)) {
    throw new AppError(409, 'NOT_TODAY', 'Chỉ điểm danh được trong ngày diễn ra buổi học');
  }
}

export async function openSession(meetingId, { durationMinutes, lateAfterMinutes }, user, now) {
  const { session, meeting, courseClass } = await withTransaction(async (dbSession) => {
    // Written first, so an import removing or an admin changing this meeting cannot overlap.
    const found = await Meeting.findByIdAndUpdate(
      meetingId,
      { $inc: { sessionCount: 1 } },
      { session: dbSession },
    );
    const ownClass =
      found &&
      (await CourseClass.findOne({ _id: found.courseClass, ...visibleTo(user) })
        .populate('subject', 'name')
        .session(dbSession));
    if (!ownClass) throw notFound('Không tìm thấy buổi học');
    if (found.status === 'cancelled') {
      throw new AppError(409, 'MEETING_CANCELLED', 'Buổi học này đã bị hủy');
    }
    checkToday(found, now);
    if (await AttendanceSession.exists({ meeting: meetingId }).session(dbSession)) {
      throw new AppError(409, 'HAS_SESSION', 'Buổi học này đã mở điểm danh rồi');
    }
    const [created] = await AttendanceSession.create(
      [
        {
          meeting: meetingId,
          courseClass: found.courseClass,
          status: 'open',
          secret: newSecret(),
          openedAt: now,
          expiresAt: endAfter(now, durationMinutes),
          lateAt: after(now, lateAfterMinutes),
          settledRevision: 1,
        },
      ],
      { session: dbSession },
    );
    return { session: created, meeting: found, courseClass: ownClass };
  });
  await notify(courseClass.students, {
    type: 'session_opened',
    title: 'Đang điểm danh',
    body: `${courseClass.subject.name} (${courseClass.code}) đang điểm danh tại phòng ${meeting.room}.`,
    link: '/checkin',
    meeting: meeting._id,
    dedupeKey: `opened:${session.id}`,
  });
  return publicSession(session);
}

// Ends an open session in one write: status and roster together, so it can never be half closed.
export async function closeSession(id, now, filter = {}) {
  const session = await AttendanceSession.findOne({ _id: id, status: 'open', ...filter });
  if (!session) return;
  const { students } = await CourseClass.findById(session.courseClass);
  await AttendanceSession.updateOne(
    // The same end time: a session reopened meanwhile has a new one and must stay open.
    { _id: id, status: 'open', expiresAt: session.expiresAt },
    {
      $set: {
        status: 'closed',
        closedAt: now < session.expiresAt ? now : session.expiresAt,
        roster: students,
      },
      $inc: { revision: 1 },
    },
  );
}

// An absence that an edit produced was already announced as that edit.
const needsAbsenceNote = ({ status, record }) =>
  status === 'absent' && !record?.history.some(({ from, to }) => from && from !== to);

// Makes the notifications about a session match its results, whatever state they were left in:
// absences are announced while it is closed and taken back when it is open again. Safe to repeat,
// and starts over when the session changes while it runs.
export async function settleSession(id) {
  for (;;) {
    const { meeting, courseClass, status, revision } = await AttendanceSession.findById(id);
    const dedupeKey = `absent:${meeting}`;
    const rows = status === 'closed' ? await attendanceRows({ meetingIds: [meeting] }) : [];
    const absent = rows.filter(needsAbsenceNote);
    const absentIds = absent.map(({ student }) => student._id);
    await Notification.deleteMany({ dedupeKey, user: { $nin: absentIds } });
    if (absent.length) {
      const { subject, code } = absent[0].courseClass;
      const day = vnDateString(absent[0].meeting.startAt).split('-').reverse().join('/');
      await notify(absentIds, {
        type: 'marked_absent',
        title: 'Bạn bị ghi vắng',
        body: `${subject.name} (${code}), buổi ngày ${day}.`,
        link: '/student/history',
        meeting,
        dedupeKey,
      });
    }
    // A check-in accepted just before closing may have been saved after the rows were read.
    const attended = await AttendanceRecord.find({ meeting, status: { $ne: 'absent' } });
    await Notification.deleteMany({
      dedupeKey,
      user: { $in: attended.map(({ student }) => student) },
    });
    await syncThresholds(courseClass);
    const { matchedCount } = await AttendanceSession.updateOne(
      { _id: id, revision },
      { settledRevision: revision },
    );
    if (matchedCount > 0) return;
  }
}

async function settleUnfinished() {
  const unfinished = await AttendanceSession.find({
    $expr: { $ne: ['$settledRevision', '$revision'] },
  }).distinct('_id');
  for (const id of unfinished) await settleSession(id);
}

async function closeOverdue(now) {
  const overdue = { expiresAt: { $lte: now } };
  const sessions = await AttendanceSession.find({ status: 'open', ...overdue }).distinct('_id');
  for (const id of sessions) await closeSession(id, now, overdue);
  return sessions.length > 0;
}

export async function closeExpired(now) {
  await closeOverdue(now);
  await settleUnfinished();
}

// For requests: looks for unfinished work only when a session has just run out.
export async function closeIfOverdue(now) {
  if (await closeOverdue(now)) await settleUnfinished();
}

export function startSessionTimer(now) {
  syncAllThresholds().catch((error) => {
    console.error('Checking absence warnings failed:', error.message);
  });
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      await closeExpired(now());
    } catch (error) {
      console.error('Closing sessions failed, will try again:', error.message);
    } finally {
      running = false;
    }
  };
  tick();
  return setInterval(tick, TIMER_MS);
}

async function getOwnSession(id, user) {
  const session = await AttendanceSession.findById(id).select('+secret');
  const courseClass =
    session && (await CourseClass.findOne({ _id: session.courseClass, ...visibleTo(user) }));
  if (!courseClass) throw notFound('Không tìm thấy phiên điểm danh');
  return { session, courseClass };
}

export async function closeByLecturer(id, user, now) {
  await getOwnSession(id, user);
  await closeSession(id, now);
  await settleSession(id);
}

export async function reopenSession(id, { durationMinutes }, user, now) {
  const { session } = await getOwnSession(id, user);
  checkToday(await Meeting.findById(session.meeting), now);
  const reopened = await AttendanceSession.findOneAndUpdate(
    { _id: id, status: 'closed' },
    {
      $set: { status: 'open', expiresAt: endAfter(now, durationMinutes), roster: [] },
      $unset: { closedAt: 1 },
      $inc: { revision: 1 },
    },
    { returnDocument: 'after' },
  );
  if (!reopened) throw new AppError(409, 'ALREADY_OPEN', 'Phiên điểm danh đang mở');
  await settleSession(id);
  return publicSession(reopened);
}

export async function liveView(id, user, now) {
  const { session, courseClass } = await getOwnSession(id, user);
  const isOpen = session.status === 'open';
  const [meeting, rows] = await Promise.all([
    Meeting.findById(session.meeting).populate(MEETING_POPULATE),
    attendanceRows({ meetingIds: [session.meeting] }),
  ]);
  const byStudent = new Map(rows.map((row) => [String(row.student._id), row]));
  const people = await User.find({
    _id: { $in: [...(isOpen ? courseClass.students : []), ...byStudent.keys()] },
  })
    .select('code fullName')
    .sort({ code: 1 });
  return {
    ...publicSession(session),
    ...(isOpen
      ? currentCodes(session.secret, now)
      : { token: null, code: null, refreshInMs: null }),
    remainingMs: isOpen ? Math.max(0, session.expiresAt - now) : 0,
    ...pickMeeting(meeting),
    counts: { total: people.length, ...countStatuses(rows) },
    students: people.map((person) => ({
      id: person.id,
      code: person.code,
      fullName: person.fullName,
      status: byStudent.get(person.id)?.status ?? null,
      checkedAt: byStudent.get(person.id)?.checkedAt ?? null,
    })),
  };
}

function pickMeeting(document) {
  const { class: courseClass, subject, ...meeting } = publicMeeting(document);
  return { class: courseClass, subject, meeting };
}

const VIRTUAL_NETWORK = /vethernet|wsl|docker|vmware|vmnet|virtualbox|vboxnet|^bridge|^br-|^utun/i;

// Networks of virtual machines and VPNs come last: phones cannot reach the machine through them.
export const networkAddresses = (interfaces = networkInterfaces()) =>
  Object.entries(interfaces)
    .sort(([a], [b]) => VIRTUAL_NETWORK.test(a) - VIRTUAL_NETWORK.test(b))
    .flatMap(([, addresses]) => addresses)
    .filter(({ family, internal }) => family === 'IPv4' && !internal)
    .map(({ address }) => address);
