// Checks in 100 students within 10 seconds against a real server, then compares the counts.
// Run by hand (npm run load); timings depend on the machine, so it is not part of the tests.
import { performance } from 'node:perf_hooks';
import mongoose from 'mongoose';
import { createApp } from '../server/src/app.js';
import { connectDb } from '../server/src/db.js';
import { currentCodes } from '../server/src/lib/attendanceCode.js';
import { AttendanceSession } from '../server/src/models/AttendanceSession.js';
import { CourseClass } from '../server/src/models/CourseClass.js';
import { Meeting } from '../server/src/models/Meeting.js';
import { Subject } from '../server/src/models/Subject.js';
import { User } from '../server/src/models/User.js';
import { hashPassword } from '../server/src/modules/auth/service.js';

const STUDENTS = 100;
const SPREAD_MS = 10_000;
const PORT = 4010;
const DB_NAME = 'attendance_loadtest';
const BASE = `http://127.0.0.1:${PORT}/api`;
const PASSWORD = 'load-test-only';

const uri = new URL(process.env.LOADTEST_URI ?? 'mongodb://127.0.0.1:27018/?directConnection=true');
uri.pathname = `/${DB_NAME}`;
// It empties that database first, so it never runs against a shared server.
if (!['127.0.0.1', 'localhost', '[::1]'].includes(uri.hostname)) {
  throw new Error('LOADTEST_URI phải là MongoDB trên máy này (localhost)');
}

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const percentile = (times, p) =>
  Math.round(times.toSorted((a, b) => a - b)[Math.ceil(times.length * p) - 1]);

function client() {
  const cookies = new Map();
  return async function call(method, path, body) {
    const started = performance.now();
    const response = await fetch(BASE + path, {
      method,
      headers: {
        'content-type': 'application/json',
        cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
      },
      body: body && JSON.stringify(body),
    });
    for (const line of response.headers.getSetCookie()) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(line);
      cookies.set(name, value);
    }
    const text = await response.text();
    return {
      ok: response.ok,
      data: text ? JSON.parse(text) : null,
      ms: performance.now() - started,
    };
  };
}

async function clear() {
  for (const model of Object.values(mongoose.models)) await model.deleteMany({});
}

async function prepare() {
  await clear();
  const passwordHash = await hashPassword(PASSWORD);
  const person = (code, role) => ({
    code,
    fullName: `Người dùng ${code}`,
    email: `${code}@example.com`,
    role,
    passwordHash,
  });
  const lecturer = await User.create(person('LT-GV', 'lecturer'));
  const students = await User.create(
    Array.from({ length: STUDENTS }, (_, i) => person(`LT-${i + 1}`, 'student')),
  );
  const subject = await Subject.create({ code: 'LT', name: 'Đo tải', credits: 3 });
  const courseClass = await CourseClass.create({
    code: 'LT 01',
    subject,
    lecturer,
    semester: 'LT',
    students,
  });
  const meeting = await Meeting.create({
    courseClass,
    startAt: new Date(),
    endAt: new Date(Date.now() + 60 * 60 * 1000),
    room: 'LT',
    source: 'manual',
  });
  return { students, meeting };
}

async function login(code) {
  const call = client();
  const { ok, ms } = await call('POST', '/auth/login', { identifier: code, password: PASSWORD });
  if (!ok) throw new Error(`Login failed for ${code}`);
  return { call, ms };
}

async function run() {
  const { students, meeting } = await prepare();
  const lecturer = await login('LT-GV');
  const logins = await Promise.all(students.map(({ code }) => login(code)));
  const opened = await lecturer.call('POST', `/meetings/${meeting.id}/session`, {});
  const { id } = opened.data.session;
  const { secret } = await AttendanceSession.findById(id).select('+secret');

  let polling = true;
  const polls = [];
  const poller = (async () => {
    while (polling) {
      polls.push(await lecturer.call('GET', `/sessions/${id}/live`));
      await wait(3000);
    }
  })();
  const checkins = await Promise.all(
    logins.map(async ({ call }, i) => {
      await wait((i * SPREAD_MS) / STUDENTS);
      const { token } = currentCodes(secret, new Date());
      return call('POST', '/checkin', { sessionId: id, token });
    }),
  );
  polling = false;
  await poller;
  await lecturer.call('POST', `/sessions/${id}/close`);
  const { counts } = (await lecturer.call('GET', `/sessions/${id}/live`)).data;

  const p95 = percentile(
    checkins.map(({ ms }) => ms),
    0.95,
  );
  const failed = [...checkins, ...polls].filter(({ ok }) => !ok).length;
  console.log(
    `Login, ${STUDENTS} at once: p95 ${percentile(
      logins.map(({ ms }) => ms),
      0.95,
    )} ms`,
  );
  console.log(`Check-in over ${SPREAD_MS / 1000} s: p95 ${p95} ms`);
  console.log(
    `Live view: p95 ${percentile(
      polls.map(({ ms }) => ms),
      0.95,
    )} ms`,
  );
  console.log(`Failed requests: ${failed}. Counts after closing: ${JSON.stringify(counts)}`);
  return failed === 0 && counts.present === STUDENTS && counts.total === STUDENTS && p95 < 1000;
}

await connectDb(uri.href);
if (mongoose.connection.name !== DB_NAME) throw new Error('Refusing to use another database');
const app = createApp({ config: { jwtSecret: 'load-test-only', publicUrl: '' } });
const server = app.listen(PORT, '127.0.0.1');
try {
  const passed = await run();
  console.log(passed ? 'PASS' : 'FAIL');
  process.exitCode = passed ? 0 : 1;
} finally {
  server.close();
  await clear();
  await mongoose.disconnect();
}
