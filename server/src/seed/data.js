import { DAY_MS, fromVn, vnDateString, vnTimeString } from '../lib/time.js';
import { AttendanceRecord } from '../models/AttendanceRecord.js';
import { AttendanceSession } from '../models/AttendanceSession.js';
import { CourseClass } from '../models/CourseClass.js';
import { Meeting } from '../models/Meeting.js';
import { Subject } from '../models/Subject.js';
import { User } from '../models/User.js';
import { hashPassword } from '../modules/auth/service.js';
import { newSecret } from '../modules/sessions/service.js';
import { syncThresholds } from '../modules/stats/service.js';

export const DEMO_PASSWORD = '123456';

const MINUTE_MS = 60 * 1000;
const STUDENTS = 60;
const PAST_WEEKS = 8;
const TOTAL_WEEKS = 15;

const LECTURERS = ['Nguyễn Thu Hà', 'Trần Quốc Bảo', 'Lê Thị Minh Nguyệt', 'Phạm Đức Long'];
const SUBJECTS = [
  ['INT2211', 'Cơ sở dữ liệu', 3],
  ['INT3306', 'Phát triển ứng dụng Web', 3],
  ['INT2209', 'Mạng máy tính', 3],
  ['INT2210', 'Cấu trúc dữ liệu và giải thuật', 4],
  ['INT2208', 'Công nghệ phần mềm', 3],
  ['INT3401', 'Trí tuệ nhân tạo', 3],
];
// The first class is the one to demonstrate: GV001 teaches it, SV001 attends it, and it meets today.
// group: which half of the students attends (0, 1), or everyone (null).
const CLASSES = [
  { subject: 0, number: '01', lecturer: 0, group: 0, room: 'A2-301' },
  { subject: 0, number: '02', lecturer: 1, group: 1, room: 'A2-302' },
  { subject: 1, number: '01', lecturer: 1, group: 0, room: 'B1-204' },
  { subject: 1, number: '02', lecturer: 2, group: 1, room: 'B1-205' },
  { subject: 2, number: '01', lecturer: 0, group: 1, room: 'C3-105' },
  { subject: 3, number: '01', lecturer: 2, group: 0, room: 'A2-401' },
  { subject: 4, number: '01', lecturer: 3, group: null, room: 'Hội trường B' },
  { subject: 5, number: '01', lecturer: 3, group: 1, room: 'C3-201' },
];
const CANCELLED = { classIndex: 2, week: 5 };
const FORGOTTEN = { classIndex: 4, week: PAST_WEEKS - 1 };
// Weeks missed in the first class, by student number: SV007 gets a warning, SV012 is over the limit.
const FIXED_ABSENCES = { 1: [3], 7: [1, 4], 12: [0, 2, 5, 6] };

const FAMILY_NAMES = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đặng', 'Bùi', 'Đỗ', 'Ngô'];
const GIVEN_NAMES = [
  ['Thị Ngọc Ánh', 'Phương Linh', 'Thu Trang', 'Khánh Huyền', 'Thùy Dương', 'Mai Chi'],
  ['Hoàng Long', 'Đức Anh', 'Quang Huy', 'Minh Khôi', 'Tuấn Kiệt', 'Gia Bảo'],
];

// A small seeded generator, so the same day always gives the same data.
function createRandom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

const pad = (number, length) => String(number).padStart(length, '0');
const addDays = (day, count) => vnDateString(new Date(fromVn(day).getTime() + count * DAY_MS));
const weekdayOf = (day) => new Date(`${day}T00:00:00Z`).getUTCDay();
const minutesAfter = (date, minutes) => new Date(date.getTime() + minutes * MINUTE_MS);

// Families change every student and given names every ten, so no two of the 60 share a full name.
const studentName = (index) =>
  index === 0
    ? 'Trần Minh Anh'
    : `${FAMILY_NAMES[index % 10]} ${GIVEN_NAMES[index % 2][Math.floor(index / 10)]}`;

async function createPeople() {
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const account = (code, fullName, role, adminClass = '') => ({
    code,
    fullName,
    email: `${code.toLowerCase()}@demo.edu.vn`,
    role,
    adminClass,
    passwordHash,
  });
  await User.create(account('ADMIN', 'Thư ký khoa', 'admin'));
  const lecturers = await User.insertMany(
    LECTURERS.map((name, i) => account(`GV${pad(i + 1, 3)}`, name, 'lecturer')),
  );
  const students = await User.insertMany(
    Array.from({ length: STUDENTS }, (_, i) =>
      account(
        `SV${pad(i + 1, 3)}`,
        studentName(i),
        'student',
        i < STUDENTS / 2 ? 'CNTT-K68A' : 'CNTT-K68B',
      ),
    ),
  );
  return { lecturers, students };
}

function semesterOf(day) {
  const [year, month] = day.split('-').map(Number);
  const firstYear = month >= 8 ? year : year - 1;
  return `${firstYear}-${firstYear + 1} ${month >= 8 || month === 1 ? 'HK1' : 'HK2'}`;
}

// The class to demonstrate meets around the current time, whatever the day or hour. The others each
// get their own day and time, never today, so nothing can clash.
function weeklySlots(now) {
  const today = vnDateString(now);
  const halfHours = Math.floor((fromVn(today, vnTimeString(now)) - fromVn(today)) / MINUTE_MS / 30);
  const start = Math.min(Math.max(halfHours, 13), 43) * 30;
  const time = (minutes) => `${pad(Math.floor(minutes / 60), 2)}:${pad(minutes % 60, 2)}`;
  const demo = { weekday: weekdayOf(today), start: time(start), end: time(start + 120) };

  const days = [1, 2, 3, 4, 5, 6].filter((day) => day !== demo.weekday);
  const others = CLASSES.slice(1).map((_, i) => ({
    weekday: days[i % days.length],
    ...(i < days.length ? { start: '07:00', end: '09:30' } : { start: '13:00', end: '15:30' }),
  }));
  return [demo, ...others];
}

function meetingsOf(courseClass, classIndex, slot, now) {
  const today = vnDateString(now);
  const monday = addDays(today, -((weekdayOf(today) + 6) % 7) - PAST_WEEKS * 7);
  return Array.from({ length: TOTAL_WEEKS }, (_, week) => {
    const day = addDays(monday, week * 7 + ((slot.weekday + 6) % 7));
    const startAt = fromVn(day, slot.start);
    const isCancelled = classIndex === CANCELLED.classIndex && week === CANCELLED.week;
    return {
      courseClass: courseClass._id,
      startAt,
      endAt: fromVn(day, slot.end),
      room: CLASSES[classIndex].room,
      status: isCancelled ? 'cancelled' : 'scheduled',
      source: 'import',
      originalStartAt: startAt,
    };
  });
}

function resultOf({ classIndex, week, studentNumber }, random) {
  const roll = random();
  if (classIndex === 0 && FIXED_ABSENCES[studentNumber]) {
    return FIXED_ABSENCES[studentNumber].includes(week) ? 'absent' : 'present';
  }
  if (roll < 0.04) return 'absent';
  if (roll < 0.06) return 'excused';
  return roll < 0.14 ? 'late' : 'present';
}

function recordOf(meeting, student, status, lecturer, random) {
  const common = {
    meeting: meeting._id,
    courseClass: meeting.courseClass,
    student: student._id,
    status,
  };
  if (status === 'excused') {
    const note = 'Có đơn xin phép';
    const change = { by: lecturer, at: meeting.endAt, from: 'absent', to: status, note };
    return { ...common, method: 'manual', note, history: [change] };
  }
  const minutes = status === 'late' ? 11 + random() * 3 : random() * 9;
  return {
    ...common,
    method: random() < 0.85 ? 'qr' : 'code',
    checkedAt: minutesAfter(meeting.startAt, minutes),
  };
}

const sessionOf = (meeting, roster) => ({
  meeting: meeting._id,
  courseClass: meeting.courseClass,
  status: 'closed',
  secret: newSecret(),
  openedAt: meeting.startAt,
  lateAt: minutesAfter(meeting.startAt, 10),
  expiresAt: minutesAfter(meeting.startAt, 15),
  closedAt: minutesAfter(meeting.startAt, 15),
  roster,
  settledRevision: 1,
});

export async function seedAll({ now }) {
  const random = createRandom(20261223);
  const { lecturers, students } = await createPeople();
  const subjects = await Subject.insertMany(
    SUBJECTS.map(([code, name, credits]) => ({ code, name, credits })),
  );
  const membersOf = CLASSES.map(({ group }) =>
    students.filter((_, i) => group === null || Math.floor(i / (STUDENTS / 2)) === group),
  );
  const classes = await CourseClass.insertMany(
    CLASSES.map(({ subject, number, lecturer }, i) => ({
      code: `${SUBJECTS[subject][0]} ${number}`,
      subject: subjects[subject]._id,
      lecturer: lecturers[lecturer]._id,
      semester: semesterOf(vnDateString(now)),
      students: membersOf[i].map(({ _id }) => _id),
    })),
  );

  const slots = weeklySlots(now);
  const [sessions, records] = [[], []];
  for (const [classIndex, courseClass] of classes.entries()) {
    const meetings = await Meeting.insertMany(
      meetingsOf(courseClass, classIndex, slots[classIndex], now),
    );
    for (const [week, meeting] of meetings.entries()) {
      const isForgotten = classIndex === FORGOTTEN.classIndex && week === FORGOTTEN.week;
      const isToday = vnDateString(meeting.startAt) === vnDateString(now);
      if (meeting.endAt > now || isToday || isForgotten || meeting.status === 'cancelled') continue;
      sessions.push(sessionOf(meeting, courseClass.students));
      for (const student of membersOf[classIndex]) {
        const studentNumber = students.indexOf(student) + 1;
        const status = resultOf({ classIndex, week, studentNumber }, random);
        // An absence is simply a missing record, as in real use.
        if (status !== 'absent') {
          records.push(recordOf(meeting, student, status, courseClass.lecturer, random));
        }
      }
    }
  }
  await AttendanceSession.insertMany(sessions);
  await AttendanceRecord.insertMany(records);
  for (const { _id } of classes) await syncThresholds(_id);
}
