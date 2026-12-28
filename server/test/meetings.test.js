import { beforeEach, describe, expect, it } from 'vitest';
import {
  buildApp,
  loginAs,
  makeClass,
  makeMeeting,
  makeSession,
  makeUser,
  useDatabase,
} from './helpers.js';

useDatabase();

let app, admin;
beforeEach(async () => {
  app = buildApp();
  admin = await loginAs(app, await makeUser({ role: 'admin' }));
});

const DAY = { from: '2026-12-23', to: '2026-12-23' };
const ids = (response) => response.body.items.map((item) => item.id);

describe('listing', () => {
  it('puts a 07:00 Vietnam meeting on its Vietnam date', async () => {
    const early = await makeMeeting('2026-12-23T07:00:00+07:00');
    const late = await makeMeeting('2026-12-23T21:30:00+07:00');
    await makeMeeting('2026-12-22T21:30:00+07:00');
    await makeMeeting('2026-12-24T00:00:00+07:00');
    expect(ids(await admin.get('/api/meetings').query(DAY))).toEqual([early.id, late.id]);
  });

  it('shows each role its own meetings, with class, people and session', async () => {
    const [lecturer, student] = [await makeUser({ role: 'lecturer' }), await makeUser()];
    const courseClass = await makeClass({ lecturer, students: [student.id] });
    const mine = await makeMeeting('2026-12-23T07:00:00+07:00', { courseClass });
    const session = await makeSession(mine);
    await makeMeeting('2026-12-23T09:00:00+07:00');
    for (const user of [lecturer, student]) {
      const response = await (await loginAs(app, user)).get('/api/meetings').query(DAY);
      expect(ids(response)).toEqual([mine.id]);
      expect(response.body.items[0]).toMatchObject({
        class: { id: courseClass.id, code: courseClass.code },
        lecturer: { fullName: lecturer.fullName },
        session: { id: session.id, status: 'open' },
      });
      expect(response.text).not.toContain('secret');
    }
    expect((await admin.get('/api/meetings').query(DAY)).body.items[1].session).toBeNull();
  });

  it('filters by class and refuses a missing, backwards or huge range', async () => {
    const meeting = await makeMeeting('2026-12-23T07:00:00+07:00');
    await makeMeeting('2026-12-23T07:00:00+07:00');
    const classId = String(meeting.courseClass._id);
    expect(ids(await admin.get('/api/meetings').query({ ...DAY, classId }))).toEqual([meeting.id]);
    for (const range of [
      {},
      { from: '2026-12-23', to: '2026-12-22' },
      { from: '2026-01-01', to: '2027-01-01' },
      { from: '2026-02-31', to: '2026-03-01' },
    ]) {
      expect((await admin.get('/api/meetings').query(range)).status).toBe(400);
    }
  });
});

describe('adding and changing', () => {
  const at = (time, date = '2026-12-23') => `${date}T${time}:00+07:00`;
  const add = (courseClass, start, end, room = 'A1') =>
    admin
      .post('/api/meetings')
      .send({ classId: courseClass.id, startAt: at(start), endAt: at(end), room });

  it('rejects end before start and a meeting that runs past midnight', async () => {
    const courseClass = await makeClass();
    expect((await add(courseClass, '09:00', '09:00')).status).toBe(400);
    const overnight = {
      classId: courseClass.id,
      room: 'A1',
      startAt: at('22:00'),
      endAt: at('01:00', '2026-12-24'),
    };
    expect((await admin.post('/api/meetings').send(overnight)).status).toBe(400);
  });

  it('rejects room and lecturer overlaps and allows back-to-back meetings', async () => {
    const lecturer = await makeUser({ role: 'lecturer' });
    const [first, second, other] = [
      await makeClass({ lecturer }),
      await makeClass({ lecturer }),
      await makeClass(),
    ];
    expect((await add(first, '07:00', '09:00')).status).toBe(201);
    const room = await add(other, '08:59', '10:00', ' a1 ');
    expect(room.status).toBe(409);
    expect(room.body.error.code).toBe('CONFLICT');
    expect(room.body.error.message).toContain(first.code);
    expect((await add(second, '06:00', '07:01', 'B2')).status).toBe(409);
    expect((await add(second, '09:00', '10:00')).status).toBe(201);
    expect((await add(other, '05:00', '07:00')).status).toBe(201);
  });

  it('lets only one of two clashing meetings added at once succeed', async () => {
    const [a, b] = [await makeClass(), await makeClass()];
    const responses = await Promise.all([add(a, '07:00', '09:00'), add(b, '08:00', '10:00')]);
    expect(responses.map(({ status }) => status).sort()).toEqual([201, 409]);
  });

  it('moves a meeting and remembers where the timetable had put it', async () => {
    const startAt = new Date(at('07:00'));
    const meeting = await makeMeeting(startAt, { source: 'import', originalStartAt: startAt });
    const response = await admin
      .patch(`/api/meetings/${meeting.id}`)
      .send({ startAt: at('08:00'), endAt: at('10:00') });
    expect(response.status).toBe(200);
    const saved = await meeting.constructor.findById(meeting.id);
    expect(saved.source).toBe('manual');
    expect(saved.originalStartAt).toEqual(startAt);
    expect(saved.startAt).toEqual(new Date(at('08:00')));
  });

  it('frees the room of a cancelled meeting, and checks again when it is restored', async () => {
    const meeting = await makeMeeting(at('07:00'), { room: 'A1' });
    const path = `/api/meetings/${meeting.id}`;
    expect((await admin.patch(path).send({ status: 'cancelled' })).status).toBe(200);
    expect((await add(await makeClass(), '07:00', '09:00')).status).toBe(201);
    expect((await admin.patch(path).send({ status: 'scheduled' })).status).toBe(409);
  });

  it('refuses to change or cancel a meeting that has a session', async () => {
    const meeting = await makeMeeting(at('07:00'));
    await makeSession(meeting);
    for (const change of [{ status: 'cancelled' }, { room: 'B1' }]) {
      const response = await admin.patch(`/api/meetings/${meeting.id}`).send(change);
      expect(response.status).toBe(409);
      expect(response.body.error.code).toBe('HAS_SESSION');
    }
  });

  it('is for admins only', async () => {
    const courseClass = await makeClass();
    const lecturer = await loginAs(app, courseClass.lecturer);
    const meeting = await makeMeeting(at('07:00'), { courseClass });
    expect((await lecturer.patch(`/api/meetings/${meeting.id}`).send({ room: 'B' })).status).toBe(
      403,
    );
    expect((await lecturer.post('/api/meetings').send({})).status).toBe(403);
  });
});
