import { beforeEach, expect, it } from 'vitest';
import { CourseClass } from '../src/models/CourseClass.js';
import {
  buildApp,
  fakeClock,
  loginAs,
  makeClass,
  makeHistory,
  makeMeeting,
  makeUser,
  makeUsers,
  useDatabase,
} from './helpers.js';

useDatabase();

let app, me, other, first, second, agent;
beforeEach(async () => {
  app = buildApp({ now: fakeClock('2026-12-23T10:00:00+07:00') });
  [me, other] = await makeUsers(2);
  const students = [me.id, other.id];
  first = await makeClass({ students });
  second = await makeClass({ students });
  const taken = await makeMeeting('2026-12-21T07:00:00+07:00', { courseClass: first });
  await makeMeeting('2026-12-28T07:00:00+07:00', { courseClass: first });
  const later = await makeMeeting('2026-12-22T07:00:00+07:00', { courseClass: second });
  await makeHistory(taken, [me, other], { [other.code]: 'present' });
  await makeHistory(later, [me, other], { [me.code]: 'late' });
  agent = await loginAs(app, me);
});
const load = (query = '') => agent.get(`/api/me/attendance${query}`);

it('gives a student their own totals per class and records, newest first', async () => {
  const { body } = await load();
  expect(body.classes).toHaveLength(2);
  expect(body.classes.find((item) => item.class.id === first.id)).toMatchObject({
    class: { code: first.code },
    subject: { name: expect.any(String) },
    totalMeetings: 2,
    absent: 1,
    present: 0,
    absenceRate: 0.5,
    level: 'exceeded',
  });
  expect(body.records).toMatchObject([
    { class: { id: second.id }, status: 'late' },
    { class: { id: first.id }, status: 'absent', checkedAt: null },
  ]);
  expect(JSON.stringify(body)).not.toContain(other.code);
});

it('names the semester that is running, not a later one the student is enrolled in', async () => {
  await makeClass({ students: [me.id], semester: '2026-2027 HK2' });
  expect((await load()).body.currentSemester).toBe('2026-2027 HK1');
});

it('can be limited to one class', async () => {
  const { body } = await load(`?classId=${second.id}`);
  expect(body.classes.map((item) => item.class.id)).toEqual([second.id]);
  expect(body.records).toHaveLength(1);
  expect((await load('?classId=nope')).status).toBe(400);
});

it('keeps classes the student has left, and lists new ones without records', async () => {
  await CourseClass.updateOne({ _id: first.id }, { students: [other.id] });
  const fresh = await makeClass({ students: [me.id] });
  const { body } = await load();
  const ids = body.classes.map((item) => item.class.id);
  expect(ids.toSorted()).toEqual([first.id, second.id, fresh.id].toSorted());
  expect(body.records).toHaveLength(2);
});

it('is empty for a class of others, and only for students', async () => {
  const foreign = await makeClass({ students: [other.id] });
  expect((await load(`?classId=${foreign.id}`)).body).toMatchObject({ classes: [], records: [] });
  const admin = await loginAs(app, await makeUser({ role: 'admin' }));
  expect((await admin.get('/api/me/attendance')).status).toBe(403);
});
