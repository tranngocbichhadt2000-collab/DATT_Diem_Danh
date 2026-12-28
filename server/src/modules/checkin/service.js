import { matches } from '../../lib/attendanceCode.js';
import { AppError } from '../../lib/errors.js';
import { DAY_MS } from '../../lib/time.js';
import { AttendanceRecord } from '../../models/AttendanceRecord.js';
import { AttendanceSession } from '../../models/AttendanceSession.js';
import { CourseClass } from '../../models/CourseClass.js';
import { settleSession } from '../sessions/service.js';

const DUPLICATE_KEY = 11000;

const codeInvalid = () => new AppError(400, 'CODE_INVALID', 'Mã không đúng hoặc đã hết hạn');

async function answer(record, alreadyCheckedIn) {
  const { code, subject } = await CourseClass.findById(record.courseClass).populate(
    'subject',
    'name',
  );
  return {
    status: record.status,
    checkedAt: record.checkedAt ?? null,
    alreadyCheckedIn,
    className: code,
    subjectName: subject.name,
  };
}

async function findByQr({ sessionId, token }, student, now) {
  const session = await AttendanceSession.findById(sessionId).select('+secret');
  if (!session) throw codeInvalid();
  if (session.status !== 'open' || session.expiresAt <= now) {
    throw new AppError(409, 'SESSION_CLOSED', 'Phiên điểm danh đã đóng');
  }
  if (!matches(session.secret, { token }, now)) throw codeInvalid();
  if (!(await CourseClass.exists({ _id: session.courseClass, students: student._id }))) {
    throw new AppError(403, 'NOT_ENROLLED', 'Bạn không có tên trong lớp này');
  }
  return session;
}

async function findByCode({ code }, student, now) {
  const classIds = await CourseClass.find({ students: student._id }).distinct('_id');
  const sessions = await AttendanceSession.find({
    courseClass: { $in: classIds },
    status: 'open',
    expiresAt: { $gt: now },
  }).select('+secret');
  const found = sessions.filter(({ secret }) => matches(secret, { code }, now));
  if (found.length === 0) throw codeInvalid();
  if (found.length > 1) {
    throw new AppError(409, 'CODE_AMBIGUOUS', 'Mã này trùng với hai lớp. Hãy quét mã QR');
  }
  return found[0];
}

// The answer to a check-in can get lost on the way. By the time the student tries the same code
// again it has changed, but it still proves which check-in it belongs to. Only for a day: later on
// it is an old code by mistake, and "done" would be read as done today.
async function findRepeat({ code }, student, now) {
  const record =
    code &&
    (await AttendanceRecord.findOne({
      student: student._id,
      method: 'code',
      checkedAt: { $gt: new Date(now.getTime() - DAY_MS) },
    }).sort({ checkedAt: -1 }));
  if (!record) return null;
  const session = await AttendanceSession.findOne({ meeting: record.meeting }).select('+secret');
  return session && matches(session.secret, { code }, record.checkedAt) ? record : null;
}

// The session may have closed between accepting a check-in and saving it.
async function correctAbsence({ _id }) {
  const { status } = await AttendanceSession.findById(_id);
  if (status === 'closed') await settleSession(_id);
}

// given: { sessionId, token } from the QR, or { code } typed by hand. onMatch runs once it is right.
export async function checkIn(given, { student, deviceId, now, onMatch }) {
  if (given.sessionId) {
    // Reloading the page of an old link should still say "done", not "expired".
    const session = await AttendanceSession.findById(given.sessionId);
    const done =
      session &&
      (await AttendanceRecord.findOne({
        meeting: session.meeting,
        student: student._id,
        status: { $in: ['present', 'late'] },
      }));
    if (done) {
      onMatch();
      return answer(done, true);
    }
  }
  let session;
  try {
    session = await (given.sessionId ? findByQr : findByCode)(given, student, now);
  } catch (error) {
    const repeat = error.code === 'CODE_INVALID' && (await findRepeat(given, student, now));
    if (!repeat) throw error;
    onMatch();
    return answer(repeat, true);
  }
  onMatch();

  const own = { meeting: session.meeting, student: student._id };
  try {
    const record = await AttendanceRecord.create({
      ...own,
      courseClass: session.courseClass,
      status: now <= session.lateAt ? 'present' : 'late',
      method: given.sessionId ? 'qr' : 'code',
      checkedAt: now,
      deviceId,
    });
    await correctAbsence(session);
    return await answer(record, false);
  } catch (error) {
    if (error.code !== DUPLICATE_KEY) throw error;
    // One request can break both unique indexes, so the index named in the error proves nothing.
    const existing = await AttendanceRecord.findOne(own);
    if (existing) return answer(existing, true);
    throw new AppError(
      409,
      'DEVICE_USED',
      'Thiết bị này đã điểm danh cho sinh viên khác trong buổi này',
    );
  }
}
