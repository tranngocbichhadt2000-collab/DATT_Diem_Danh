import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AttendanceRecord } from '../src/models/AttendanceRecord.js';
import { AttendanceSession } from '../src/models/AttendanceSession.js';
import { CourseClass } from '../src/models/CourseClass.js';
import { Notification } from '../src/models/Notification.js';
import { closeExpired, closeSession, networkAddresses } from '../src/modules/sessions/service.js';
import { attendanceRows } from '../src/modules/stats/attendanceRows.js';

import {
  buildApp,
  fakeClock,
  loginAs,
  makeClass,
  makeMeeting,
  makeRecord,
  makeUser,
  makeUsers,
  useDatabase,
} from './helpers.js';

useDatabase();

const START = '2026-12-23T07:00:00+07:00';
const MINUTE = 60_000;
let now, app, lecturer, courseClass, meeting, students;

beforeEach(async () => {
  vi.restoreAllMocks();
  now = fakeClock(START);
  app = buildApp({ now });
  students = await makeUsers(3);
  courseClass = await makeClass({ students: students.map(({ id }) => id) });
  lecturer = await loginAs(app, courseClass.lecturer);
  meeting = await makeMeeting(START, { courseClass });
});

const open = (body = {}, target = meeting, agent = lecturer) =>
  agent.post(`/api/meetings/${target.id}/session`).send(body);
const openId = async (body) => (await open(body)).body.session.id;
const live = async (id) => (await lecturer.get(`/api/sessions/${id}/live`)).body;
const statuses = async (target = meeting) =>
  (await attendanceRows({ meetingIds: [target.id] })).map(({ status }) => status);
const absentNotes = () => Notification.find({ type: 'marked_absent' });

describe('opening', () => {
  it('opens for the class lecturer and tells the students', async () => {
    const response = await open();
    expect(response.status).toBe(201);
    const session = await AttendanceSession.findById(response.body.session.id);
    expect(session.expiresAt - session.openedAt).toBe(15 * MINUTE);
    expect(session.lateAt - session.openedAt).toBe(10 * MINUTE);
    expect(await Notification.countDocuments({ type: 'session_opened' })).toBe(3);
  });

  it('opens only for that lecturer, only on the meeting day, only once', async () => {
    const other = await loginAs(app, await makeUser({ role: 'lecturer' }));
    const admin = await loginAs(app, await makeUser({ role: 'admin' }));
    expect((await open({}, meeting, other)).status).toBe(404);
    expect((await open({}, meeting, admin)).status).toBe(403);
    const cancelled = await makeMeeting(START, { courseClass, status: 'cancelled' });
    expect((await open({}, cancelled)).status).toBe(409);
    now.set('2026-12-22T23:59:00+07:00');
    expect((await open()).body.error.code).toBe('NOT_TODAY');
    now.set('2026-12-24T00:00:00+07:00');
    expect((await open()).status).toBe(409);
    now.set('2026-12-23T00:00:00+07:00');
    const both = await Promise.all([open(), open()]);
    expect(both.map(({ status }) => status).sort()).toEqual([201, 409]);
    expect(await AttendanceSession.countDocuments()).toBe(1);
  });

  it('refuses durations outside 1 to 180 minutes', async () => {
    for (const body of [
      { durationMinutes: 0 },
      { durationMinutes: 181 },
      { lateAfterMinutes: -1 },
    ]) {
      expect((await open(body)).status).toBe(400);
    }
  });
});

describe('the live view', () => {
  it('shows codes and who has arrived, and hides the codes once closed', async () => {
    const id = await openId();
    await makeRecord(meeting, students[0], 'late', { method: 'qr', checkedAt: now() });
    const before = await live(id);
    expect(before).toMatchObject({
      status: 'open',
      remainingMs: 15 * MINUTE,
      counts: { total: 3, late: 1, present: 0, absent: 0, excused: 0 },
      class: { code: courseClass.code },
    });
    expect(before.token).toHaveLength(22);
    expect(before.code).toHaveLength(6);
    expect(before.students.map(({ status }) => status)).toEqual(['late', null, null]);
    await lecturer.post(`/api/sessions/${id}/close`);
    const after = await live(id);
    expect(after).toMatchObject({ status: 'closed', token: null, code: null });
    expect(after.counts).toMatchObject({ late: 1, absent: 2 });
  });

  it('is only for the class lecturer and never returns the secret', async () => {
    const id = await openId();
    const { secret } = await AttendanceSession.findById(id).select('+secret');
    const other = await loginAs(app, await makeUser({ role: 'lecturer' }));
    const student = await loginAs(app, students[0]);
    expect((await other.get(`/api/sessions/${id}/live`)).status).toBe(404);
    expect((await other.post(`/api/sessions/${id}/close`)).status).toBe(404);
    expect((await student.get(`/api/sessions/${id}/live`)).status).toBe(403);
    const responses = [
      await lecturer.get(`/api/sessions/${id}/live`),
      await lecturer.post(`/api/sessions/${id}/close`),
      await lecturer.post(`/api/sessions/${id}/reopen`).send({ durationMinutes: 5 }),
    ];
    for (const { text } of responses) expect(text).not.toContain(secret);
  });

  it('puts addresses of virtual networks last, because phones cannot reach them', () => {
    const at = (address) => [{ family: 'IPv4', internal: false, address }];
    expect(
      networkAddresses({
        'vEthernet (WSL (Hyper-V firewall))': at('172.20.0.1'),
        bridge100: at('192.168.64.1'),
        'Wi-Fi': at('192.168.1.5'),
        lo0: [{ family: 'IPv4', internal: true, address: '127.0.0.1' }],
        'VMware Network Adapter VMnet8': at('192.168.80.1'),
        en0: [{ family: 'IPv6', internal: false, address: 'fe80::1' }, ...at('10.0.0.7')],
      }),
    ).toEqual(['192.168.1.5', '10.0.0.7', '172.20.0.1', '192.168.64.1', '192.168.80.1']);
  });

  it('lists the addresses other devices on the network can use', async () => {
    const { body } = await lecturer.get('/api/network-addresses');
    expect(body.publicUrl).toBe('');
    expect(body.addresses).not.toContain('127.0.0.1');
    expect((await (await loginAs(app, students[0])).get('/api/network-addresses')).status).toBe(
      403,
    );
  });
});

describe('closing', () => {
  it('makes everyone without a record absent and tells them', async () => {
    const id = await openId();
    await makeRecord(meeting, students[0]);
    expect((await lecturer.post(`/api/sessions/${id}/close`)).status).toBe(204);
    expect((await lecturer.post(`/api/sessions/${id}/close`)).status).toBe(204);
    expect(await statuses()).toEqual(['present', 'absent', 'absent']);
    expect((await absentNotes()).map(({ user }) => String(user)).sort()).toEqual(
      [students[1].id, students[2].id].sort(),
    );
    expect(await Notification.countDocuments({ type: 'absence_exceeded' })).toBe(2);
  });

  it('works for a class with no students', async () => {
    const empty = await makeClass({ lecturer: courseClass.lecturer, students: [] });
    const target = await makeMeeting('2026-12-23T10:00:00+07:00', { courseClass: empty });
    const { id } = (await open({}, target)).body.session;
    expect((await lecturer.post(`/api/sessions/${id}/close`)).status).toBe(204);
    expect((await live(id)).counts.total).toBe(0);
  });

  it('happens by itself after the time is up, also after a restart', async () => {
    const id = await openId({ durationMinutes: 5 });
    now.advance(5 * MINUTE - 1);
    await closeExpired(now());
    expect((await AttendanceSession.findById(id)).status).toBe('open');
    now.advance(1);
    await closeExpired(now());
    expect((await AttendanceSession.findById(id)).status).toBe('closed');
    expect(await statuses()).toEqual(['absent', 'absent', 'absent']);
    expect(await absentNotes()).toHaveLength(3);
  });

  it('shows an overdue session as closed even before the timer runs', async () => {
    const id = await openId({ durationMinutes: 5 });
    now.advance(6 * MINUTE);
    expect((await live(id)).status).toBe('closed');
  });

  it('counts the class as it was when the time ran out, not when the timer runs', async () => {
    const admin = await loginAs(app, await makeUser({ role: 'admin' }));
    const joining = await makeUser();
    await openId({ durationMinutes: 1 });
    now.advance(MINUTE + 3000);
    const path = `/api/classes/${courseClass.id}/students`;
    expect((await admin.post(path).send({ codes: [joining.code] })).status).toBe(200);
    expect((await admin.delete(`${path}/${students[0].id}`)).status).toBe(204);
    await closeExpired(now());
    const rows = await attendanceRows({ meetingIds: [meeting.id] });
    expect(rows.map(({ student }) => String(student._id)).sort()).toEqual(
      students.map(({ id }) => id).sort(),
    );
  });

  it.each([
    ['removes', 'removed'],
    ['adds', 'added'],
  ])('uses the class of that moment when an admin %s someone just before', async (_, change) => {
    const admin = await loginAs(app, await makeUser({ role: 'admin' }));
    const joining = await makeUser();
    await openId({ durationMinutes: 1 });
    now.advance(MINUTE - 1000);
    const path = `/api/classes/${courseClass.id}/students`;
    if (change === 'added') await admin.post(path).send({ codes: [joining.code] });
    else await admin.delete(`${path}/${students[0].id}`);
    now.advance(4000);
    await closeExpired(now());
    expect(await statuses()).toHaveLength(change === 'added' ? 4 : 2);
  });

  it('recovers when the server stops right after closing', async () => {
    const id = await openId();
    await closeSession(id, now()); // nothing sent yet
    expect(await absentNotes()).toHaveLength(0);
    await closeExpired(now());
    await closeExpired(now());
    expect(await statuses()).toHaveLength(3);
    expect(await absentNotes()).toHaveLength(3);
  });

  it('recovers when the server stops half way through notifying', async () => {
    const id = await openId();
    await closeSession(id, now());
    const { insertMany } = Notification;
    vi.spyOn(Notification, 'insertMany').mockImplementationOnce(async (documents, options) => {
      await insertMany.call(Notification, documents.slice(0, 1), options);
      throw new Error('server stopped');
    });
    await expect(closeExpired(now())).rejects.toThrow('server stopped');
    expect(await absentNotes()).toHaveLength(1);
    await closeExpired(now());
    expect(await absentNotes()).toHaveLength(3);
  });
});

describe('reopening', () => {
  const reopen = (id) => lecturer.post(`/api/sessions/${id}/reopen`).send({ durationMinutes: 5 });

  it('removes derived absences and their warnings, keeps manual edits and the first late time', async () => {
    const id = await openId();
    const { lateAt } = await AttendanceSession.findById(id);
    await makeRecord(meeting, students[0], 'excused');
    await lecturer.post(`/api/sessions/${id}/close`);
    now.advance(MINUTE);
    expect((await reopen(id)).status).toBe(200);
    const session = await AttendanceSession.findById(id);
    expect(session).toMatchObject({ status: 'open', lateAt });
    expect(session.expiresAt).toEqual(new Date(now().getTime() + 5 * MINUTE));
    expect(await statuses()).toEqual(['excused']);
    const left = await Notification.distinct('type');
    expect(left).toEqual(['session_opened']);
    expect((await reopen(id)).status).toBe(409);
    await lecturer.post(`/api/sessions/${id}/close`);
    expect(await absentNotes()).toHaveLength(2);
  });

  it('is refused on another day', async () => {
    const id = await openId();
    await lecturer.post(`/api/sessions/${id}/close`);
    now.set('2026-12-24T07:00:00+07:00');
    expect((await reopen(id)).status).toBe(409);
  });

  it('leaves no false notification when it happens while they are being sent', async () => {
    const id = await openId();
    await closeSession(id, now());
    const { insertMany } = Notification;
    vi.spyOn(Notification, 'insertMany').mockImplementationOnce(async (documents, options) => {
      await reopen(id);
      return insertMany.call(Notification, documents, options);
    });
    await closeExpired(now());
    expect((await AttendanceSession.findById(id)).status).toBe('open');
    expect(await Notification.distinct('type')).toEqual(['session_opened']);
  });
});

it('ends at midnight at the latest, so an open session is always one of today', async () => {
  const late = await makeMeeting('2026-12-23T21:00:00+07:00', { courseClass });
  const midnight = new Date('2026-12-24T00:00:00+07:00');
  now.set('2026-12-23T23:58:00+07:00');
  const { session } = (await open({ durationMinutes: 15 }, late)).body;
  expect(new Date(session.expiresAt)).toEqual(midnight);
  await lecturer.post(`/api/sessions/${session.id}/close`);
  const reopened = await lecturer
    .post(`/api/sessions/${session.id}/reopen`)
    .send({ durationMinutes: 3 });
  expect(new Date(reopened.body.session.expiresAt)).toEqual(midnight);
});

describe('repairing after the server stopped', () => {
  const stopDuring = (method) =>
    vi.spyOn(Notification, method).mockRejectedValueOnce(new Error('server stopped'));
  const quiet = () => vi.spyOn(console, 'error').mockImplementation(() => {});

  it('takes back absences when it stopped right after reopening', async () => {
    quiet();
    const id = await openId();
    await lecturer.post(`/api/sessions/${id}/close`);
    stopDuring('deleteMany');
    expect((await lecturer.post(`/api/sessions/${id}/reopen`).send({})).status).toBe(500);
    expect(await absentNotes()).toHaveLength(3);
    await closeExpired(now());
    expect(await Notification.distinct('type')).toEqual(['session_opened']);
  });

  it('finds warnings that were never sent', async () => {
    const id = await openId();
    await lecturer.post(`/api/sessions/${id}/close`);
    await Notification.deleteMany({ type: 'absence_exceeded' });
    const { syncAllThresholds } = await import('../src/modules/stats/service.js');
    await syncAllThresholds();
    expect(await Notification.countDocuments({ type: 'absence_exceeded' })).toBe(3);
  });
});

it('closing again while a reopening is still tidying up keeps the new notifications', async () => {
  const id = await openId();
  await lecturer.post(`/api/sessions/${id}/close`);
  const { deleteMany } = Notification;
  vi.spyOn(Notification, 'deleteMany').mockImplementationOnce(async (filter) => {
    await lecturer.post(`/api/sessions/${id}/close`);
    return deleteMany.call(Notification, filter);
  });
  await lecturer.post(`/api/sessions/${id}/reopen`).send({});
  expect((await AttendanceSession.findById(id)).status).toBe('closed');
  expect(await absentNotes()).toHaveLength(3);
});

it('a slow close does not end a session reopened meanwhile', async () => {
  const id = await openId();
  const { findById } = CourseClass;
  vi.spyOn(CourseClass, 'findById').mockImplementationOnce(async (classId) => {
    await closeSession(id, now());
    await lecturer.post(`/api/sessions/${id}/reopen`).send({ durationMinutes: 5 });
    return findById.call(CourseClass, classId);
  });
  await closeSession(id, now());
  expect(await AttendanceSession.findById(id)).toMatchObject({ status: 'open' });
});

it('keeps results of an open session out of the absences', async () => {
  await openId();
  expect(await statuses()).toEqual([]);
  expect(await AttendanceRecord.countDocuments()).toBe(0);
});
