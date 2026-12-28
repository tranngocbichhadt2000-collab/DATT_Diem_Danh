import { beforeEach, describe, expect, it } from 'vitest';
import { Notification } from '../src/models/Notification.js';
import { syncThresholds } from '../src/modules/stats/service.js';
import {
  buildApp,
  fakeClock,
  loginAs,
  makeClass,
  makeHistory,
  makeMeeting,
  makeSubject,
  makeUser,
  useDatabase,
} from './helpers.js';

useDatabase();

let app, agent;
beforeEach(async () => {
  app = buildApp({ now: fakeClock('2026-12-23T10:00:00+07:00') });
  agent = await loginAs(app, await makeUser({ role: 'admin' }));
});

describe('managing classes', () => {
  it('creates a class with the default absence limit and edits it', async () => {
    const [subject, lecturer] = [await makeSubject(), await makeUser({ role: 'lecturer' })];
    const created = await agent.post('/api/classes').send({
      code: 'int2211 01',
      subjectId: subject.id,
      lecturerId: lecturer.id,
      semester: '2026-2027 HK1',
    });
    expect(created.status).toBe(201);
    expect(created.body.class).toMatchObject({
      code: 'INT2211 01',
      absenceLimitPercent: 20,
      studentCount: 0,
      subject: { code: subject.code },
      lecturer: { fullName: lecturer.fullName },
    });
    const path = `/api/classes/${created.body.class.id}`;
    const edited = await agent.patch(path).send({ absenceLimitPercent: 30 });
    expect(edited.body.class.absenceLimitPercent).toBe(30);
    expect((await agent.patch(path).send({ absenceLimitPercent: 101 })).status).toBe(400);
    expect((await agent.delete(path)).status).toBe(204);
  });

  it('refuses a class whose lecturer is not a lecturer account, or whose subject is missing', async () => {
    const [subject, student] = [await makeSubject(), await makeUser()];
    const body = { code: 'A', subjectId: subject.id, lecturerId: student.id, semester: 'HK1' };
    expect((await agent.post('/api/classes').send(body)).body.error.details[0].field).toBe(
      'lecturerId',
    );
    const lecturer = await makeUser({ role: 'lecturer' });
    const missing = { ...body, lecturerId: lecturer.id, subjectId: student.id };
    expect((await agent.post('/api/classes').send(missing)).body.error.details[0].field).toBe(
      'subjectId',
    );
  });

  it('refuses a locked lecturer, but still edits a class that already has one', async () => {
    const [subject, locked] = [
      await makeSubject(),
      await makeUser({ role: 'lecturer', active: false }),
    ];
    const body = { code: 'A', subjectId: subject.id, lecturerId: locked.id, semester: 'HK1' };
    const created = await agent.post('/api/classes').send(body);
    expect(created.status).toBe(400);
    expect(created.body.error.details[0]).toMatchObject({
      field: 'lecturerId',
      message: expect.stringContaining('khóa'),
    });
    const other = await makeClass();
    const reassigned = await agent
      .patch(`/api/classes/${other.id}`)
      .send({ lecturerId: locked.id });
    expect(reassigned.status).toBe(400);
    const theirs = await makeClass({ lecturer: locked });
    const edited = await agent
      .patch(`/api/classes/${theirs.id}`)
      .send({ lecturerId: locked.id, absenceLimitPercent: 30 });
    expect(edited.status).toBe(200);
  });

  it('refuses a new lecturer who already teaches at the same time, ignoring past meetings', async () => {
    const [busy, free] = [await makeClass({ code: 'BUSY' }), await makeClass()];
    const assign = () =>
      agent.patch(`/api/classes/${free.id}`).send({ lecturerId: busy.lecturer.id });
    const [past, future] = ['2020-01-06T07:00:00+07:00', '2099-01-05T07:00:00+07:00'];
    await makeMeeting(past, { courseClass: busy });
    await makeMeeting(past, { courseClass: free });
    await makeMeeting(future, { courseClass: free });
    const clash = await makeMeeting(future, { courseClass: busy });
    const refused = await assign();
    expect(refused.status).toBe(409);
    expect(refused.body.error.message).toContain('BUSY');
    await clash.updateOne({ status: 'cancelled' });
    expect((await assign()).status).toBe(200);
  });

  it('searches by class code and subject name, and lists semesters', async () => {
    const subject = await makeSubject({ name: 'Mạng máy tính' });
    await makeClass({ code: 'NET 01', subject, semester: '2026-2027 HK1' });
    await makeClass({ code: 'WEB 01', semester: '2025-2026 HK2' });
    const byName = await agent.get('/api/classes').query({ search: 'mang may' });
    expect(byName.body.items.map((item) => item.code)).toEqual(['NET 01']);
    const byCode = await agent.get('/api/classes').query({ search: 'web' });
    expect(byCode.body.items.map((item) => item.code)).toEqual(['WEB 01']);
    const semester = await agent.get('/api/classes').query({ semester: '2025-2026 HK2' });
    expect(semester.body.total).toBe(1);
    expect((await agent.get('/api/classes/semesters')).body.items).toEqual([
      '2026-2027 HK1',
      '2025-2026 HK2',
    ]);
  });
});

it('asks before results move to another subject or semester', async () => {
  const student = await makeUser();
  const courseClass = await makeClass({ students: [student.id] });
  const path = `/api/classes/${courseClass.id}`;
  const meeting = await makeMeeting('2026-12-21T07:00:00+07:00', { courseClass });
  expect((await agent.patch(path).send({ semester: 'HK1' })).status).toBe(200);
  await makeHistory(meeting, [student]);
  const subjectId = (await makeSubject()).id;
  for (const change of [{ semester: 'HK2' }, { subjectId }]) {
    const refused = await agent.patch(path).send(change);
    expect(refused.status).toBe(409);
    expect(refused.body.error).toMatchObject({
      code: 'HAS_RESULTS',
      details: [{ field: 'moveResults' }],
    });
  }
  expect((await agent.get(path)).body.class.semester).toBe('HK1');
  const same = { semester: 'HK1', absenceLimitPercent: 30 };
  expect((await agent.patch(path).send(same)).status).toBe(200);
  const moved = await agent.patch(path).send({ semester: 'HK2', subjectId, moveResults: true });
  expect(moved.body.class).toMatchObject({ semester: 'HK2', subject: { id: subjectId } });
});

it('refuses to delete a class that has meetings', async () => {
  const meeting = await makeMeeting('2026-12-23T07:00:00+07:00');
  const response = await agent.delete(`/api/classes/${meeting.courseClass._id}`);
  expect(response.status).toBe(409);
  expect(response.body.error.code).toBe('IN_USE');
});

describe('students of a class', () => {
  it('adds pasted codes and reports unknown and repeated ones', async () => {
    const courseClass = await makeClass();
    await makeUser({ code: 'SV001' });
    await makeUser({ code: 'SV002' });
    await makeUser({ code: 'GV009', role: 'lecturer' });
    const path = `/api/classes/${courseClass.id}/students`;
    const first = await agent.post(path).send({ codes: [' sv001', 'SV001', 'SV404', 'GV009', ''] });
    expect(first.body).toEqual({ added: ['SV001'], alreadyIn: [], notFound: ['SV404', 'GV009'] });
    const second = await agent.post(path).send({ codes: ['SV001', 'SV002'] });
    expect(second.body).toEqual({ added: ['SV002'], alreadyIn: ['SV001'], notFound: [] });
    const detail = await agent.get(`/api/classes/${courseClass.id}`);
    expect(detail.body.class.students.map((student) => student.code)).toEqual(['SV001', 'SV002']);
  });

  it('removes a student', async () => {
    const student = await makeUser();
    const courseClass = await makeClass({ students: [student.id] });
    const path = `/api/classes/${courseClass.id}`;
    expect((await agent.delete(`${path}/students/${student.id}`)).status).toBe(204);
    expect((await agent.get(path)).body.class.students).toEqual([]);
  });
});

it('takes back the absence warning of a removed student, and repeats it if they return', async () => {
  const student = await makeUser();
  const courseClass = await makeClass({ students: [student.id] });
  await makeHistory(await makeMeeting('2026-12-21T07:00:00+07:00', { courseClass }), [student]);
  await syncThresholds(courseClass.id);
  const warnings = () => Notification.countDocuments({ user: student.id });
  expect(await warnings()).toBe(1);
  const path = `/api/classes/${courseClass.id}/students`;
  await agent.delete(`${path}/${student.id}`);
  expect(await warnings()).toBe(0);
  await agent.post(path).send({ codes: [student.code] });
  expect(await warnings()).toBe(1);
});

it('writes a new absence limit into warnings already sent', async () => {
  const student = await makeUser();
  const courseClass = await makeClass({ students: [student.id], absenceLimitPercent: 20 });
  await makeHistory(await makeMeeting('2026-12-21T07:00:00+07:00', { courseClass }), [student]);
  await syncThresholds(courseClass.id);
  await agent.patch(`/api/classes/${courseClass.id}`).send({ absenceLimitPercent: 30 });
  const warnings = await Notification.find({ user: student.id });
  expect(warnings).toHaveLength(1);
  expect(warnings[0].body).toContain('30%');
});

it('keeps an old warning true when a lower limit is now exceeded', async () => {
  const student = await makeUser();
  const courseClass = await makeClass({ students: [student.id], absenceLimitPercent: 60 });
  await makeHistory(await makeMeeting('2026-12-21T07:00:00+07:00', { courseClass }), [student]);
  await makeMeeting('2026-12-28T07:00:00+07:00', { courseClass });
  await syncThresholds(courseClass.id);
  await agent.patch(`/api/classes/${courseClass.id}`).send({ absenceLimitPercent: 30 });
  const bodies = (await Notification.find({ user: student.id }).sort('_id')).map(
    ({ body }) => body,
  );
  expect(bodies).toEqual([
    expect.stringContaining('đã đạt ít nhất một nửa ngưỡng 30%'),
    expect.stringContaining('đã vượt ngưỡng 30%'),
  ]);
});

describe('the current semester', () => {
  const current = async () => (await agent.get('/api/classes/semesters')).body.current;

  it('stays until a meeting of the next one has started, whatever the names', async () => {
    expect(await current()).toBeNull();
    const old = await makeClass({ semester: 'HK2 2025-2026' });
    const running = await makeClass({ semester: 'HK1 2026-2027' });
    const next = await makeClass({ semester: 'HK2 2026-2027' });
    expect(await current()).toBe('HK2 2026-2027');
    await makeMeeting('2027-02-01T07:00:00+07:00', { courseClass: next });
    await makeMeeting('2026-12-28T07:00:00+07:00', { courseClass: running });
    expect(await current()).toBe('HK1 2026-2027');
    await makeMeeting('2026-02-02T07:00:00+07:00', { courseClass: old });
    expect(await current()).toBe('HK2 2025-2026');
    await makeMeeting('2026-09-07T07:00:00+07:00', { courseClass: running });
    expect(await current()).toBe('HK1 2026-2027');
    // A make-up meeting of the finished semester does not bring it back.
    await makeMeeting('2026-12-22T07:00:00+07:00', { courseClass: old });
    expect(await current()).toBe('HK1 2026-2027');
    const cancelled = { courseClass: next, status: 'cancelled' };
    await makeMeeting('2026-12-22T09:00:00+07:00', cancelled);
    expect(await current()).toBe('HK1 2026-2027');
  });
});

describe('what other roles see', () => {
  it("shows lecturers their own classes and hides other lecturers' classes", async () => {
    const lecturer = await makeUser({ role: 'lecturer' });
    const student = await makeUser();
    const mine = await makeClass({ lecturer, students: [student.id] });
    const other = await makeClass();
    const theirs = await loginAs(app, lecturer);
    expect((await theirs.get('/api/classes')).body.items.map((item) => item.id)).toEqual([mine.id]);
    expect((await theirs.get(`/api/classes/${mine.id}`)).body.class.students).toHaveLength(1);
    expect((await theirs.get(`/api/classes/${other.id}`)).status).toBe(404);
    expect((await theirs.delete(`/api/classes/${mine.id}`)).status).toBe(403);
    expect(
      (await theirs.post(`/api/classes/${mine.id}/students`).send({ codes: ['A'] })).status,
    ).toBe(403);
  });

  it('shows students the classes they are in, without their classmates', async () => {
    const student = await makeUser();
    const mine = await makeClass({ students: [student.id] });
    const other = await makeClass();
    const theirs = await loginAs(app, student);
    expect((await theirs.get('/api/classes')).body.items.map((item) => item.id)).toEqual([mine.id]);
    const detail = await theirs.get(`/api/classes/${mine.id}`);
    expect(detail.status).toBe(200);
    expect(detail.body.class).not.toHaveProperty('students');
    expect((await theirs.get(`/api/classes/${other.id}`)).status).toBe(404);
  });
});
