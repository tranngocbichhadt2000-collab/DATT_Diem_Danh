import { lockTimetable, withTransaction } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { readRows, rowErrors, tooLarge, writeWorkbook } from '../../lib/excel.js';
import { DAY_MS, fromVn } from '../../lib/time.js';
import { AttendanceSession } from '../../models/AttendanceSession.js';
import { CourseClass } from '../../models/CourseClass.js';
import { Meeting } from '../../models/Meeting.js';
import { describeConflict, findConflicts } from '../meetings/conflicts.js';
import { notifySchedule } from '../notifications/service.js';
import { syncThresholds } from '../stats/service.js';

const MAX_ROWS = 1000;
const MAX_DAYS = 200;
const MAX_MEETINGS = 5000;
const MAX_ERRORS_PER_ROW = 3;

const COLUMNS = [
  { key: 'classCode', header: 'Mã lớp học phần', type: 'text' },
  { key: 'weekday', header: 'Thứ', type: 'weekday' },
  { key: 'start', header: 'Giờ bắt đầu', type: 'time' },
  { key: 'end', header: 'Giờ kết thúc', type: 'time' },
  { key: 'room', header: 'Phòng', type: 'text' },
  { key: 'from', header: 'Ngày bắt đầu', type: 'date' },
  { key: 'to', header: 'Ngày kết thúc', type: 'date' },
];

export const template = () =>
  writeWorkbook({
    sheetName: 'Thời khóa biểu',
    columns: COLUMNS.map(({ key, header }) => ({ key, header, style: { numFmt: '@' } })),
    rows: [],
    notes: [
      'Mỗi dòng là một buổi học lặp lại hằng tuần trong khoảng ngày đã ghi.',
      'Mã lớp học phần phải có sẵn trong hệ thống. Ví dụ: INT2211 01',
      'Thứ: ghi 2 đến 7, hoặc CN. Giờ: 07:00. Ngày: 04/01/2027.',
      'Nhập lại file sẽ thay các buổi sắp tới của những lớp có trong file.',
      'Buổi đã qua, đã điểm danh, đã hủy hoặc đã sửa tay được giữ nguyên.',
    ],
  });

export async function parseTimetable(buffer) {
  const rows = await readRows(buffer, COLUMNS, { maxRows: MAX_ROWS });
  if (rows.length === 0) throw new AppError(400, 'IMPORT_EMPTY', 'File chưa có dòng nào');
  return rows;
}

function weeklyDates({ weekday, from, to }) {
  const dates = [];
  const first = Date.parse(from);
  const offset = (weekday - new Date(first).getUTCDay() + 7) % 7;
  for (let day = first + offset * DAY_MS; day <= Date.parse(to); day += 7 * DAY_MS) {
    dates.push(new Date(day).toISOString().slice(0, 10));
  }
  return dates;
}

// Turns one row into its weekly meetings, or adds to the row's errors.
function expandRow({ values, errors }, courseClass) {
  if (errors.length) return [];
  const { start, end, room, from, to } = values;
  if (!courseClass) errors.push(`Không có lớp học phần ${values.classCode}`);
  if (end <= start) errors.push('Giờ kết thúc phải sau giờ bắt đầu');
  if (to < from) errors.push('Ngày kết thúc phải sau ngày bắt đầu');
  if (Date.parse(to) - Date.parse(from) > MAX_DAYS * DAY_MS) {
    errors.push(`Khoảng ngày không được dài quá ${MAX_DAYS} ngày`);
  }
  if (errors.length) return [];
  const dates = weeklyDates(values);
  if (dates.length === 0) errors.push('Không có buổi nào trong khoảng ngày này');
  return dates.map((date) => ({
    courseClass: courseClass._id,
    classCode: courseClass.code,
    lecturer: courseClass.lecturer,
    startAt: fromVn(date, start),
    endAt: fromVn(date, end),
    room,
  }));
}

function reasonToKeep(meeting, attended, now) {
  if (attended.has(meeting.id)) return 'attended';
  if (meeting.status === 'cancelled') return 'cancelled';
  if (meeting.startAt <= now) return 'past';
  return meeting.source === 'manual' ? 'edited' : null;
}

async function currentMeetings(classIds, now, dbSession) {
  const meetings = await Meeting.find({ courseClass: { $in: classIds } })
    .sort({ startAt: 1 })
    .session(dbSession);
  const attended = new Set(
    (
      await AttendanceSession.find({ courseClass: { $in: classIds } })
        .select('meeting')
        .session(dbSession)
    ).map(({ meeting }) => String(meeting)),
  );
  const [kept, replaced] = [[], []];
  for (const meeting of meetings) {
    const reason = reasonToKeep(meeting, attended, now);
    if (reason) kept.push({ meeting, reason });
    else replaced.push(meeting);
  }
  return { kept, replaced };
}

// Works out what an import would do. Preview shows it; confirm runs it again behind the lock.
async function planImport(parsed, now, dbSession = null) {
  const rows = parsed.map(({ rowNumber, values }) => ({
    rowNumber,
    values,
    errors: rowErrors(values),
  }));
  const codes = rows.map(({ values }) => String(values.classCode).toUpperCase());
  const classes = await CourseClass.find({ code: { $in: codes } }).session(dbSession);
  const byCode = new Map(classes.map((courseClass) => [courseClass.code, courseClass]));
  const { kept, replaced } = await currentMeetings(classes, now, dbSession);

  const slot = (classId, date) => `${classId} ${date.getTime()}`;
  const withMeetings = new Set(
    [...kept, ...replaced.map((meeting) => ({ meeting }))].map(({ meeting }) =>
      String(meeting.courseClass),
    ),
  );
  const takenSlots = new Set(
    kept.flatMap(({ meeting }) =>
      [meeting.startAt, meeting.originalStartAt]
        .filter(Boolean)
        .map((date) => slot(meeting.courseClass, date)),
    ),
  );
  const isWanted = ({ courseClass, startAt }) =>
    !takenSlots.has(slot(courseClass, startAt)) &&
    (startAt > now || !withMeetings.has(String(courseClass)));

  const drafts = rows.flatMap((row, rowIndex) =>
    expandRow(row, byCode.get(codes[rowIndex]))
      .filter(isWanted)
      .map((draft) => ({ ...draft, rowIndex })),
  );
  if (drafts.length > MAX_MEETINGS) {
    throw tooLarge(`Mỗi file chỉ được tạo tối đa ${MAX_MEETINGS} buổi học`);
  }

  const changes = classes.map((courseClass) => {
    const count = (meetings) =>
      meetings.filter((meeting) => courseClass._id.equals(meeting.courseClass)).length;
    return { code: courseClass.code, toCreate: count(drafts), toReplace: count(replaced) };
  });
  // Usually last term's file, or a wrong end date. Wiping a timetable is never what a file is for:
  // single meetings can be cancelled.
  for (const { code, toCreate, toReplace } of changes) {
    const own = rows.filter((row, index) => codes[index] === code);
    if (toCreate > 0 || toReplace === 0 || own.some(({ errors }) => errors.length)) continue;
    for (const { errors } of own) {
      errors.push(
        `Lớp ${code} sẽ mất cả ${toReplace} buổi sắp tới mà không có buổi nào thay thế. Kiểm tra lại ngày bắt đầu và ngày kết thúc`,
      );
    }
  }

  const conflicts = await findConflicts(drafts, {
    ignoreMeetingIds: replaced.map(({ _id }) => _id),
    dbSession,
  });
  const reported = new Set();
  for (const conflict of conflicts) {
    const { rowIndex } = drafts[conflict.index];
    // The same two classes usually clash every week; the first week says enough.
    const clash = `${rowIndex} ${conflict.type} ${conflict.with.classCode}`;
    const { errors } = rows[rowIndex];
    if (reported.has(clash) || errors.length >= MAX_ERRORS_PER_ROW) continue;
    reported.add(clash);
    errors.push(describeConflict(conflict));
  }
  return {
    rows,
    classes,
    changes,
    drafts,
    kept,
    replaced,
    canConfirm: rows.every(({ errors }) => !errors.length),
  };
}

const publicPlan = ({ rows, changes, drafts, kept, replaced, canConfirm }) => ({
  rows: rows.map(({ rowNumber, errors, values }) => ({
    rowNumber,
    errors,
    label: typeof values.classCode === 'string' ? values.classCode : '',
  })),
  canConfirm,
  toCreate: drafts.length,
  toReplace: replaced.length,
  classes: changes,
  kept: kept.map(({ meeting, reason }) => ({
    meetingId: meeting.id,
    startAt: meeting.startAt,
    reason,
  })),
});

export const previewTimetable = async (rows, now) => publicPlan(await planImport(rows, now));

// Classes whose upcoming meetings really differ, so importing the same file again tells nobody.
function changedClasses({ classes, drafts, replaced }) {
  const fingerprint = (meetings, { _id }) =>
    meetings
      .filter(({ courseClass }) => String(courseClass) === String(_id))
      .map(({ startAt, endAt, room }) => [startAt.getTime(), endAt.getTime(), room].join())
      .sort()
      .join(';');
  return classes.filter(
    (courseClass) => fingerprint(drafts, courseClass) !== fingerprint(replaced, courseClass),
  );
}

export async function confirmTimetable(rows, now) {
  const plan = await applyImport(rows, now);
  for (const courseClass of changedClasses(plan)) {
    await notifySchedule(courseClass, {
      title: 'Thời khóa biểu được cập nhật',
      body: `Lịch học của lớp ${courseClass.code} vừa thay đổi. Hãy xem lại lịch.`,
    });
    await syncThresholds(courseClass._id);
  }
  return { created: plan.drafts.length, replaced: plan.replaced.length };
}

function applyImport(rows, now) {
  return withTransaction(async (dbSession) => {
    await lockTimetable(dbSession);
    const plan = await planImport(rows, now, dbSession);
    if (!plan.canConfirm) {
      throw new AppError(
        409,
        'IMPORT_INVALID',
        'File còn lỗi nên chưa nhập được',
        publicPlan(plan),
      );
    }
    await Meeting.deleteMany(
      { _id: { $in: plan.replaced.map(({ _id }) => _id) } },
      { session: dbSession },
    );
    await Meeting.insertMany(
      plan.drafts.map(({ courseClass, startAt, endAt, room }) => ({
        courseClass,
        startAt,
        endAt,
        room,
        source: 'import',
        originalStartAt: startAt,
      })),
      { session: dbSession },
    );
    return plan;
  });
}
