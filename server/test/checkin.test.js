import { beforeEach, describe, expect, it } from 'vitest';
import { currentCodes } from '../src/lib/attendanceCode.js';
import { AttendanceRecord } from '../src/models/AttendanceRecord.js';
import { AttendanceSession } from '../src/models/AttendanceSession.js';
import { Notification } from '../src/models/Notification.js';
import { closeExpired, closeSession } from '../src/modules/sessions/service.js';
import { attendanceRows } from '../src/modules/stats/attendanceRows.js';
import {
  buildApp,
  fakeClock,
  loginAs,
  makeClass,
  makeMeeting,
  makeSession,
  makeUsers,
  useDatabase,
} from './helpers.js';

useDatabase();

const START = '2026-12-23T07:00:00+07:00';
const MINUTE = 60_000;
let now, app, students, courseClass, meeting, session, agents;

async function prepare(count) {
  now = fakeClock(START);
  app = buildApp({ now });
  students = await makeUsers(count);
  courseClass = await makeClass({ students: students.map(({ id }) => id) });
  meeting = await makeMeeting(START, { courseClass });
  session = await makeSession(meeting);
  agents = await Promise.all(students.map((student) => loginAs(app, student)));
}
beforeEach(() => prepare(2));

const codes = (secret = 'test-session-secret') => currentCodes(secret, now());
const byQr = (agent, target = session) =>
  agent.post('/api/checkin').send({ sessionId: target.id, token: codes().token });
const byCode = (agent, code = codes().code) => agent.post('/api/checkin').send({ code });
const wrongCode = () => (codes().code === '000000' ? '000001' : '000000');
const outcome = ({ status, body }) => (status === 200 ? 'ok' : body.error.code);

describe('checking in', () => {
  it('works by QR and by code, and says for which class', async () => {
    const qr = await byQr(agents[0]);
    expect(qr.status).toBe(200);
    expect(qr.body).toMatchObject({
      status: 'present',
      alreadyCheckedIn: false,
      className: courseClass.code,
    });
    expect(qr.body.subjectName).toBeTruthy();
    expect((await byCode(agents[1])).body.status).toBe('present');
    const methods = await AttendanceRecord.find().sort('_id').distinct('method');
    expect(methods.sort()).toEqual(['code', 'qr']);
  });

  it('marks present up to the late time and late after it', async () => {
    now.advance(10 * MINUTE);
    expect((await byQr(agents[0])).body.status).toBe('present');
    now.advance(1);
    expect((await byQr(agents[1])).body.status).toBe('late');
  });

  it('answers a second try with the first result, also from an old link', async () => {
    const link = { sessionId: session.id, token: codes().token };
    const first = await agents[0].post('/api/checkin').send(link);
    now.advance(11 * MINUTE);
    for (const response of [
      await byQr(agents[0]),
      await agents[0].post('/api/checkin').send(link),
    ]) {
      expect(response.body).toMatchObject({
        status: 'present',
        alreadyCheckedIn: true,
        checkedAt: first.body.checkedAt,
      });
    }
  });

  it('answers a repeated code whose first answer was lost, after the code has changed', async () => {
    const { code } = codes();
    const first = await byCode(agents[0], code);
    now.advance(41_000);
    const again = await byCode(agents[0], code);
    expect(again.status).toBe(200);
    expect(again.body).toMatchObject({
      status: 'present',
      alreadyCheckedIn: true,
      checkedAt: first.body.checkedAt,
    });
    // Only the person it checked in, and only that code.
    expect(outcome(await byCode(agents[1], code))).toBe('CODE_INVALID');
    expect(outcome(await byCode(agents[0], wrongCode()))).toBe('CODE_INVALID');
    now.set('2026-12-23T07:20:00+07:00');
    expect((await byCode(agents[0], code)).body.alreadyCheckedIn).toBe(true);
  });

  it('stops recognising a repeated code after a day', async () => {
    const { code } = codes();
    await byCode(agents[0], code);
    now.set('2027-01-02T07:00:00+07:00');
    expect(outcome(await byCode(agents[0], code))).toBe('CODE_INVALID');
  });

  it('does not block a student who keeps reloading a finished check-in', async () => {
    const link = { sessionId: session.id, token: codes().token };
    for (let i = 0; i < 12; i += 1) {
      expect(outcome(await agents[0].post('/api/checkin').send(link))).toBe('ok');
      if (i === 0) now.advance(41_000);
    }
  });

  it('refuses an old code, a finished session and a made-up one', async () => {
    const { token, code } = codes();
    now.advance(40_000);
    const old = await agents[0].post('/api/checkin').send({ sessionId: session.id, token });
    expect(old.status).toBe(400);
    expect(outcome(old)).toBe('CODE_INVALID');
    expect(outcome(await byCode(agents[0], code))).toBe('CODE_INVALID');
    expect(outcome(await byQr(agents[0], { id: '6b2b29a824190554419c1e61' }))).toBe('CODE_INVALID');
    now.set('2026-12-23T07:15:00+07:00');
    expect(outcome(await byQr(agents[0]))).toBe('SESSION_CLOSED');
    expect(await AttendanceRecord.countDocuments()).toBe(0);
  });

  it('refuses a student outside the class, and people who are not students', async () => {
    const [outsider] = await makeUsers(1);
    const agent = await loginAs(app, outsider);
    expect(outcome(await byQr(agent))).toBe('NOT_ENROLLED');
    expect(outcome(await byCode(agent))).toBe('CODE_INVALID');
    expect((await byQr(await loginAs(app, courseClass.lecturer))).status).toBe(403);
  });

  it('refuses a body that is neither a link nor a code', async () => {
    const bodies = [{}, { code: '12' }, { code: { $ne: '' } }, { sessionId: session.id }];
    for (const body of bodies) {
      expect((await agents[0].post('/api/checkin').send(body)).status).toBe(400);
    }
  });

  it('asks for the QR when a code fits two open sessions', async () => {
    const second = await makeClass({ students: [students[0].id] });
    await makeSession(await makeMeeting(START, { courseClass: second }));
    const response = await byCode(agents[0]);
    expect(response.status).toBe(409);
    expect(outcome(response)).toBe('CODE_AMBIGUOUS');
    expect(await AttendanceRecord.countDocuments()).toBe(0);
    expect(outcome(await byCode(agents[1]))).toBe('ok');
  });

  it('blocks after 10 wrong codes in a minute and recovers in the next', async () => {
    for (let i = 0; i < 10; i += 1) {
      expect(outcome(await byCode(agents[0], wrongCode()))).toBe('CODE_INVALID');
    }
    const blocked = await byCode(agents[0]);
    expect(blocked.status).toBe(429);
    expect(outcome(blocked)).toBe('TOO_MANY_ATTEMPTS');
    expect(outcome(await byCode(agents[1]))).toBe('ok');
    now.advance(MINUTE);
    expect(outcome(await byCode(agents[0]))).toBe('ok');
  });
});

it('does not let an old link reset the count of wrong codes', async () => {
  const link = { sessionId: session.id, token: 'x' };
  await byQr(agents[0]);
  const answers = [];
  for (let i = 0; i < 12; i += 1) {
    answers.push(outcome(await byCode(agents[0], wrongCode())));
    if (i < 10) await agents[0].post('/api/checkin').send(link);
  }
  expect(answers.slice(0, 10)).toEqual(Array(10).fill('CODE_INVALID'));
  expect(answers.slice(10)).toEqual(Array(2).fill('TOO_MANY_ATTEMPTS'));
});

describe('devices', () => {
  it('lets only one of two students use the same device at once', async () => {
    const deviceId = '3f0c7f0a-54a5-4a54-9d5e-0f6f5f0c7a11';
    const [first, second] = [
      await loginAs(app, students[0], { deviceId }),
      await loginAs(app, students[1], { deviceId }),
    ];
    const results = await Promise.all([byQr(first), byQr(second)]);
    expect(results.map(outcome).sort()).toEqual(['DEVICE_USED', 'ok']);
    expect(await AttendanceRecord.countDocuments()).toBe(1);
  });

  it('keeps one record when a student sends two requests at once', async () => {
    const results = await Promise.all([byQr(agents[0]), byQr(agents[0]), byCode(agents[0])]);
    expect(results.map(outcome)).toEqual(['ok', 'ok', 'ok']);
    expect(results.filter(({ body }) => !body.alreadyCheckedIn)).toHaveLength(1);
    expect(await AttendanceRecord.countDocuments()).toBe(1);
  });
});

describe('around closing', () => {
  it('a check-in saved just after closing leaves no absence notification', async () => {
    const { create } = AttendanceRecord;
    AttendanceRecord.create = async (...args) => {
      AttendanceRecord.create = create;
      await closeSession(session.id, now());
      await closeExpired(now());
      return create.apply(AttendanceRecord, args);
    };
    expect(outcome(await byQr(agents[0]))).toBe('ok');
    const notes = await Notification.find();
    expect(notes.filter(({ user }) => String(user) === students[0].id)).toEqual([]);
    expect(notes.filter(({ user }) => String(user) === students[1].id)).not.toEqual([]);
  });

  it('stays consistent when closing, reopening and checking in overlap', async () => {
    await prepare(4);
    const lecturer = await loginAs(app, courseClass.lecturer);
    const path = `/api/sessions/${session.id}`;
    for (let round = 0; round < 10; round += 1) {
      await Promise.all([
        lecturer.post(`${path}/close`),
        lecturer.post(`${path}/reopen`).send({ durationMinutes: 5 }),
        byQr(agents[round % 4]),
        closeExpired(now()),
      ]);
      const { status, roster } = await AttendanceSession.findById(session.id);
      const rows = await attendanceRows({ meetingIds: [meeting.id] });
      const people = rows.map(({ student }) => student.code);
      expect(new Set(people).size).toBe(people.length);
      if (status === 'open') expect(rows.every(({ record }) => record)).toBe(true);
      else expect(rows).toHaveLength(roster.length);
    }
    await lecturer.post(`${path}/close`);
    await closeExpired(now());
    const rows = await attendanceRows({ meetingIds: [meeting.id] });
    const absent = rows
      .filter(({ status }) => status === 'absent')
      .map((r) => String(r.student._id));
    const told = await Notification.find({ type: 'marked_absent' }).distinct('user');
    expect(told.map(String).sort()).toEqual(absent.sort());
  });

  it('handles 100 students checking in at once', async () => {
    await prepare(100);
    const lecturer = await loginAs(app, courseClass.lecturer);
    const results = await Promise.all(agents.map((agent) => byQr(agent)));
    expect(results.every(({ status }) => status === 200)).toBe(true);
    expect(await AttendanceRecord.countDocuments()).toBe(100);
    const { body } = await lecturer.get(`/api/sessions/${session.id}/live`);
    expect(body.counts).toMatchObject({ total: 100, present: 100 });
    await lecturer.post(`/api/sessions/${session.id}/close`);
    expect(await Notification.countDocuments({ type: 'marked_absent' })).toBe(0);
  }, 20_000);
});
