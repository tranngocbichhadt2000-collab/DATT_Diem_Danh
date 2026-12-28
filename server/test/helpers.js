import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, inject } from 'vitest';
import { createApp } from '../src/app.js';
import { connectDb, ensureLocks } from '../src/db.js';
import { AttendanceSession } from '../src/models/AttendanceSession.js';
import { AttendanceRecord } from '../src/models/AttendanceRecord.js';
import { CourseClass } from '../src/models/CourseClass.js';
import { Meeting } from '../src/models/Meeting.js';
import { Subject } from '../src/models/Subject.js';
import { User } from '../src/models/User.js';

export const PASSWORD = 'secret123';
const PASSWORD_HASH = bcrypt.hashSync(PASSWORD, 4);

// Every test file gets its own database on the in-memory server, which vanishes after the run.
export function useDatabase() {
  beforeAll(async () => {
    const uri = new URL(inject('mongoUri'));
    uri.pathname = `/test_${randomUUID().slice(0, 8)}`;
    await connectDb(uri.toString());
  });
  beforeEach(async () => {
    for (const model of Object.values(mongoose.models)) await model.deleteMany({});
    await ensureLocks();
  });
  afterAll(() => mongoose.disconnect());
}

export function buildApp({ now = () => new Date(), ...options } = {}) {
  return createApp({ now, config: { jwtSecret: 'test-only', publicUrl: '' }, ...options });
}

// A clock that tests move by hand.
export function fakeClock(iso) {
  let current = new Date(iso);
  const now = () => new Date(current);
  now.set = (value) => (current = new Date(value));
  now.advance = (ms) => (current = new Date(current.getTime() + ms));
  return now;
}

let counter = 0;
export function makeUser(overrides = {}) {
  counter += 1;
  return User.create({
    code: `U${String(counter).padStart(4, '0')}`,
    fullName: `Người dùng ${counter}`,
    email: `u${counter}@example.com`,
    role: 'student',
    passwordHash: PASSWORD_HASH,
    ...overrides,
  });
}

export const makeUsers = (count) => Promise.all(Array.from({ length: count }, () => makeUser()));

export async function loginAs(app, user, { deviceId, password = PASSWORD } = {}) {
  const agent = request.agent(app);
  if (deviceId) agent.jar.setCookie(`deviceId=${deviceId}; Path=/`, '127.0.0.1', '/');
  const response = await agent.post('/api/auth/login').send({ identifier: user.code, password });
  if (response.status !== 200) throw new Error(`login failed: ${response.text}`);
  return agent;
}

export const makeSubject = (overrides = {}) => {
  counter += 1;
  return Subject.create({
    code: `MH${counter}`,
    name: `Môn học ${counter}`,
    credits: 3,
    ...overrides,
  });
};

export async function makeClass(overrides = {}) {
  counter += 1;
  return CourseClass.create({
    code: `LHP${counter}`,
    subject: overrides.subject ?? (await makeSubject()),
    lecturer: overrides.lecturer ?? (await makeUser({ role: 'lecturer' })),
    semester: '2026-2027 HK1',
    ...overrides,
  });
}

const HOUR_MS = 60 * 60 * 1000;
// start is an ISO time; the meeting lasts two hours unless endAt says otherwise.
export async function makeMeeting(start, overrides = {}) {
  counter += 1;
  const startAt = new Date(start);
  return Meeting.create({
    courseClass: overrides.courseClass ?? (await makeClass()),
    startAt,
    endAt: new Date(startAt.getTime() + 2 * HOUR_MS),
    room: `P${counter}`,
    source: 'manual',
    ...overrides,
  });
}

export function makeSession(meeting, overrides = {}) {
  const openedAt = meeting.startAt;
  return AttendanceSession.create({
    meeting: meeting._id,
    courseClass: meeting.courseClass,
    status: 'open',
    secret: 'test-session-secret',
    openedAt,
    lateAt: new Date(openedAt.getTime() + 10 * 60 * 1000),
    expiresAt: new Date(openedAt.getTime() + 15 * 60 * 1000),
    ...overrides,
  });
}

export function makeRecord(meeting, student, status = 'present', overrides = {}) {
  return AttendanceRecord.create({
    meeting: meeting._id,
    courseClass: meeting.courseClass,
    student: student._id,
    status,
    method: 'manual',
    ...overrides,
  });
}

// A finished session: everyone in the roster who is missing from results was absent.
export async function makeHistory(meeting, roster, results = {}) {
  const session = await makeSession(meeting, {
    status: 'closed',
    closedAt: meeting.endAt,
    roster: roster.map(({ _id }) => _id),
    settledRevision: 1,
  });
  for (const student of roster) {
    if (results[student.code]) await makeRecord(meeting, student, results[student.code]);
  }
  return session;
}
