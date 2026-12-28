import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AttendanceRecord } from '../src/models/AttendanceRecord.js';
import { AttendanceSession } from '../src/models/AttendanceSession.js';
import { CourseClass } from '../src/models/CourseClass.js';
import { Notification } from '../src/models/Notification.js';
import { closeExpired } from '../src/modules/sessions/service.js';
import {
  buildApp,
  fakeClock,
  loginAs,
  makeClass,
  makeHistory,
  makeMeeting,
  makeRecord,
  makeUser,
  makeUsers,
  useDatabase,
} from './helpers.js';

useDatabase();

const START = '2026-12-23T07:00:00+07:00';
let now, app, students, courseClass, meeting, lecturer;
// The status each student had on the page being saved.
let seen;
beforeEach(async () => {
  vi.restoreAllMocks();
  seen = new Map();
  now = fakeClock('2026-12-23T10:00:00+07:00');
  app = buildApp({ now });
  students = await makeUsers(3);
  courseClass = await makeClass({ students: students.map(({ id }) => id) });
  meeting = await makeMeeting(START, { courseClass });
  lecturer = await loginAs(app, courseClass.lecturer);
});

const path = () => `/api/meetings/${meeting.id}/records`;
const load = async (agent = lecturer) => (await agent.get(path())).body;
const save = (entries, agent = lecturer) => agent.put(path()).send({ entries });
const entry = (student, status, version = 0, note = '') => ({
  studentId: student.id,
  from: seen.get(student.id) ?? null,
  status,
  version,
  note,
});
const edits = () => Notification.find({ type: 'record_edited' });

describe('reading results', () => {
  it('lists everyone, before and after a session', async () => {
    const before = await load();
    expect(before.session).toBeNull();
    expect(before.class.code).toBe(courseClass.code);
    expect(before.students.map(({ status, version }) => [status, version])).toEqual([
      [null, 0],
      [null, 0],
      [null, 0],
    ]);
    await makeHistory(meeting, students, { [students[0].code]: 'late' });
    const after = await load();
    expect(after.session.status).toBe('closed');
    expect(after.students.map(({ status, version }) => [status, version])).toEqual([
      ['late', 1],
      ['absent', 0],
      ['absent', 0],
    ]);
  });

  it('still shows a removed student who has a record', async () => {
    await makeHistory(meeting, students, { [students[0].code]: 'present' });
    await courseClass.updateOne({ $pull: { students: students[0]._id } });
    expect((await load()).students.map(({ student }) => student.id)).toContain(students[0].id);
    seen.set(students[0].id, 'present');
    expect((await save([entry(students[0], 'late', 1)])).status).toBe(200);
  });
});

describe('editing results', () => {
  beforeEach(async () => {
    await makeHistory(meeting, students, { [students[0].code]: 'present' });
    students.forEach(({ id }, i) => seen.set(id, i === 0 ? 'present' : 'absent'));
  });

  it('stores who changed what, when, and the note', async () => {
    const response = await save([
      entry(students[0], 'late', 1),
      entry(students[1], 'excused', 0, 'Có giấy khám'),
    ]);
    expect(response.status).toBe(200);
    const [first, second, third] = response.body.students;
    const by = { fullName: courseClass.lecturer.fullName };
    const at = now().toISOString();
    expect(first).toMatchObject({ status: 'late', version: 2, method: 'manual' });
    expect(first.history).toMatchObject([{ by, at, from: 'present', to: 'late' }]);
    expect(second).toMatchObject({ status: 'excused', version: 1, note: 'Có giấy khám' });
    expect(second.history).toMatchObject([
      { by, at, from: 'absent', to: 'excused', note: 'Có giấy khám' },
    ]);
    expect(third).toMatchObject({ status: 'absent', version: 0, history: [] });
  });

  it('keeps how and when a student checked in', async () => {
    const checkedAt = new Date(START);
    await AttendanceRecord.updateOne({ student: students[0]._id }, { method: 'qr', checkedAt });
    await save([entry(students[0], 'late', 1)]);
    expect((await load()).students[0]).toMatchObject({
      method: 'qr',
      checkedAt: checkedAt.toISOString(),
    });
  });

  it('writes no history or notification when nothing changed', async () => {
    const response = await save([entry(students[0], 'present', 1), entry(students[1], 'absent')]);
    expect(response.status).toBe(200);
    expect(response.body.students[0]).toMatchObject({ version: 1, history: [] });
    expect(await AttendanceRecord.countDocuments()).toBe(1);
    expect(await Notification.countDocuments()).toBe(0);
  });

  it("refuses a save based on old data and keeps the first editor's result", async () => {
    const admin = await loginAs(app, await makeUser({ role: 'admin' }));
    const results = await Promise.all([
      save([entry(students[0], 'late', 1)]),
      save([entry(students[0], 'excused', 1), entry(students[1], 'late')], admin),
    ]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    const refused = results.find(({ status }) => status === 409);
    expect(refused.body.error.code).toBe('EDIT_CONFLICT');
    expect(refused.body.error.details.students).toHaveLength(3);
    expect((await load()).students[0].history).toHaveLength(1);
  });

  it('saves nothing at all when one entry is out of date', async () => {
    const response = await save([entry(students[1], 'late'), entry(students[0], 'late', 7)]);
    expect(response.status).toBe(409);
    expect(await AttendanceRecord.countDocuments()).toBe(1);
  });

  it('refuses an edit when the student checked in after the page was loaded', async () => {
    await makeRecord(meeting, students[1], 'present');
    expect((await save([entry(students[1], 'excused')])).status).toBe(409);
  });

  it('refuses an edit made before the session closed and made the student absent', async () => {
    seen.set(students[1].id, null);
    const response = await save([entry(students[1], 'excused')]);
    expect(response.status).toBe(409);
    expect(await AttendanceRecord.countDocuments()).toBe(1);
  });

  it('needs to know which result was seen', async () => {
    const { from, ...unseen } = entry(students[1], 'late');
    expect(from).toBe('absent');
    expect((await save([unseen])).status).toBe(400);
  });

  it('tells the student about an edit and about a newly crossed threshold', async () => {
    await save([entry(students[0], 'absent', 1)]);
    const [edit] = await edits();
    expect(String(edit.user)).toBe(students[0].id);
    expect(edit.body).toContain('Có mặt');
    expect(edit.body).toContain('Vắng');
    const crossed = await Notification.find({ type: 'absence_exceeded' }).distinct('user');
    expect(crossed.map(String)).toContain(students[0].id);
  });

  it('takes back the absence notification of a student who was not absent', async () => {
    const [, student, other] = students;
    await AttendanceSession.updateOne({}, { settledRevision: 0 });
    await closeExpired(now());
    expect(await Notification.countDocuments({ type: 'marked_absent' })).toBe(2);
    await save([entry(student, 'present')]);
    const left = await Notification.find({ type: 'marked_absent' }).distinct('user');
    expect(left.map(String)).toEqual([other.id]);
  });

  it('keeps the absence notification when only a note was added', async () => {
    await AttendanceSession.updateOne({}, { settledRevision: 0 });
    await closeExpired(now());
    await save([entry(students[1], 'absent', 0, 'Không liên lạc được')]);
    expect(await Notification.countDocuments({ type: 'marked_absent' })).toBe(2);
    expect(await edits()).toEqual([]);
  });

  it('tells a student once who was marked absent before the session closed', async () => {
    await AttendanceSession.updateOne(
      {},
      { status: 'open', roster: [], expiresAt: new Date('2026-12-23T10:05:00+07:00') },
    );
    seen.clear();
    await save([entry(students[1], 'absent')]);
    now.advance(10 * 60_000);
    await closeExpired(now());
    const told = await Notification.find({
      user: students[1].id,
      type: { $in: ['marked_absent', 'record_edited'] },
    });
    expect(told.map(({ type }) => type)).toEqual(['marked_absent']);
  });

  it('corrects warnings even when the server stopped right after saving', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    vi.spyOn(Notification, 'insertMany').mockRejectedValueOnce(new Error('server stopped'));
    expect((await save([entry(students[0], 'absent', 1)])).status).toBe(500);
    await closeExpired(now());
    const warned = await Notification.find({ type: 'absence_exceeded' }).distinct('user');
    expect(warned.map(String)).toContain(students[0].id);
  });

  it('lets admins edit any class and lecturers only their own', async () => {
    const admin = await loginAs(app, await makeUser({ role: 'admin' }));
    const other = await loginAs(app, await makeUser({ role: 'lecturer' }));
    const student = await loginAs(app, students[0]);
    const entries = [entry(students[1], 'late')];
    expect((await other.get(path())).status).toBe(404);
    expect((await save(entries, other)).status).toBe(404);
    expect((await student.get(path())).status).toBe(403);
    expect((await save(entries, student)).status).toBe(403);
    expect((await save(entries, admin)).status).toBe(200);
  });

  it('rejects strangers, repeated students and unknown statuses', async () => {
    const [stranger] = await makeUsers(1);
    const twice = [entry(students[1], 'late'), entry(students[1], 'present')];
    for (const entries of [[entry(stranger, 'late')], twice, [entry(students[1], 'gone')], []]) {
      expect((await save(entries)).status).toBe(400);
    }
    expect(await AttendanceRecord.countDocuments()).toBe(1);
  });
});

describe('make-up attendance', () => {
  const all = () => students.map((student, i) => entry(student, i === 0 ? 'present' : 'absent'));

  it('records a past meeting that had no session', async () => {
    const response = await save(all());
    expect(response.status).toBe(200);
    expect(response.body.session.status).toBe('closed');
    expect(response.body.students.map(({ status, method }) => [status, method])).toEqual([
      ['present', 'manual'],
      ['absent', 'manual'],
      ['absent', 'manual'],
    ]);
    const told = await Notification.find({ type: 'marked_absent' }).distinct('user');
    expect(told).toHaveLength(2);
    expect(await edits()).toEqual([]);
  });

  it('needs every student, and a meeting that is over and was not cancelled', async () => {
    expect((await save(all().slice(1))).status).toBe(400);
    now.set('2026-12-23T08:59:00+07:00');
    expect((await save(all())).status).toBe(409);
    now.set('2026-12-23T09:00:00+07:00');
    await meeting.updateOne({ status: 'cancelled' });
    expect((await save(all())).status).toBe(409);
    expect(await AttendanceSession.countDocuments()).toBe(0);
  });

  it('is saved once when sent twice at the same time', async () => {
    const results = await Promise.all([save(all()), save(all())]);
    expect(results.map(({ status }) => status).sort()).toEqual([200, 409]);
    expect(await AttendanceRecord.countDocuments()).toBe(students.length);
    expect(await AttendanceSession.countDocuments()).toBe(1);
  });

  it("does not overwrite someone else's", async () => {
    const admin = await loginAs(app, await makeUser({ role: 'admin' }));
    const absent = students.map((student) => entry(student, 'absent'));
    expect((await save(absent, admin)).status).toBe(200);
    const second = await save(students.map((student) => entry(student, 'present')));
    expect(second.status).toBe(409);
    expect(second.body.error.code).toBe('EDIT_CONFLICT');
    expect(second.body.error.details.session.status).toBe('closed');
    expect((await load()).students.map(({ status }) => status)).toEqual([
      'absent',
      'absent',
      'absent',
    ]);
  });

  it('is refused when the meeting is cancelled while it is being saved', async () => {
    const { exists } = CourseClass;
    vi.spyOn(CourseClass, 'exists').mockImplementationOnce(async (filter) => {
      await meeting.updateOne({ status: 'cancelled' });
      return exists.call(CourseClass, filter);
    });
    expect((await save(all())).status).toBe(409);
    expect(await AttendanceSession.countDocuments()).toBe(0);
  });

  it('keeps a note about an absent student, and tells them once', async () => {
    const [first, second, third] = all();
    const response = await save([first, { ...second, note: 'Không liên lạc được' }, third]);
    expect(response.body.students[1]).toMatchObject({
      status: 'absent',
      note: 'Không liên lạc được',
    });
    expect(await Notification.countDocuments({ type: 'marked_absent' })).toBe(2);
  });

  it('still tells the absent students when the server stopped right after saving', async () => {
    vi.spyOn(console, 'error').mockImplementationOnce(() => {});
    vi.spyOn(Notification, 'insertMany').mockRejectedValueOnce(new Error('server stopped'));
    expect((await save(all())).status).toBe(500);
    await closeExpired(now());
    expect(await Notification.countDocuments({ type: 'marked_absent' })).toBe(2);
  });

  it.each([
    ['present', ''],
    ['present', 'Ghi chú'],
    ['late', ''],
    ['late', 'Ghi chú'],
    ['absent', ''],
    ['absent', 'Ghi chú'],
    ['excused', ''],
    ['excused', 'Ghi chú'],
  ])('keeps %s with note "%s" when the session is reopened', async (status, note) => {
    const [first, , third] = all();
    const { body } = await save([first, { ...entry(students[1], status), note }, third]);
    const reopened = await lecturer.post(`/api/sessions/${body.session.id}/reopen`).send({});
    expect(reopened.status).toBe(200);
    const { code } = (await lecturer.get(`/api/sessions/${body.session.id}/live`)).body;
    const agent = await loginAs(app, students[1]);
    const result = await agent.post('/api/checkin').send({ code });
    expect(result.body).toMatchObject({ alreadyCheckedIn: true, status });
  });
});
