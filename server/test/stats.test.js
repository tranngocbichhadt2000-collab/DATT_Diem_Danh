import { beforeEach, describe, expect, it } from 'vitest';
import { attendanceRows } from '../src/modules/stats/attendanceRows.js';
import { absenceLevel, classSummary } from '../src/modules/stats/service.js';
import {
  buildApp,
  loginAs,
  makeClass,
  makeHistory,
  makeMeeting,
  makeRecord,
  makeSession,
  makeUser,
  useDatabase,
} from './helpers.js';

useDatabase();

let students, courseClass;
beforeEach(async () => {
  students = [await makeUser(), await makeUser(), await makeUser()];
  courseClass = await makeClass({ students: students.map(({ id }) => id) });
});
const meetingOn = (day, overrides) =>
  makeMeeting(`2026-12-${day}T07:00:00+07:00`, { courseClass, ...overrides });

describe('absenceLevel', () => {
  it('warns from half the limit and exceeds only above it', () => {
    expect(absenceLevel(0.099, 20)).toBe('ok');
    expect(absenceLevel(0.1, 20)).toBe('warning');
    expect(absenceLevel(0.2, 20)).toBe('warning');
    expect(absenceLevel(0.201, 20)).toBe('exceeded');
    expect(absenceLevel(3 / 15, 20)).toBe('warning');
    expect(absenceLevel(0, 0)).toBe('ok');
    expect(absenceLevel(0.01, 0)).toBe('exceeded');
  });
});

describe('classSummary', () => {
  it('counts late as attended and excused as not absent, over all scheduled meetings', async () => {
    const [a, b, c] = students;
    await makeHistory(await meetingOn('01'), students, { [a.code]: 'late', [b.code]: 'excused' });
    await makeHistory(await meetingOn('02'), students, { [a.code]: 'present', [b.code]: 'absent' });
    await meetingOn('03');
    await meetingOn('04');
    await meetingOn('05', { status: 'cancelled' });
    const summary = await classSummary(courseClass.id);
    expect(summary.totalMeetings).toBe(4);
    const byCode = Object.fromEntries(summary.students.map((row) => [row.student.code, row]));
    expect(byCode[a.code]).toMatchObject({
      present: 1,
      late: 1,
      absent: 0,
      excused: 0,
      level: 'ok',
    });
    expect(byCode[b.code]).toMatchObject({
      excused: 1,
      absent: 1,
      absenceRate: 0.25,
      level: 'exceeded',
    });
    expect(byCode[c.code]).toMatchObject({ present: 0, absent: 2, absenceRate: 0.5 });
    expect(JSON.stringify(summary)).not.toContain('passwordHash');
  });

  it('handles a class with no meetings and one with no students', async () => {
    const summary = await classSummary(courseClass.id);
    expect(summary.totalMeetings).toBe(0);
    expect(summary.students.map(({ absenceRate, level }) => [absenceRate, level])).toEqual([
      [0, 'ok'],
      [0, 'ok'],
      [0, 'ok'],
    ]);
    const empty = await makeClass();
    await makeHistory(await makeMeeting('2026-12-01T07:00:00+07:00', { courseClass: empty }), []);
    expect((await classSummary(empty.id)).students).toEqual([]);
  });
});

describe('attendanceRows', () => {
  it('derives absences from the roster of closed sessions only, and a record always wins', async () => {
    const [a, b, c] = students;
    const closed = await meetingOn('01');
    await makeHistory(closed, [a, b], { [a.code]: 'excused' });
    const open = await meetingOn('02');
    await makeSession(open);
    await makeRecord(open, c, 'present');
    const rows = await attendanceRows({ classIds: [courseClass.id] });
    expect(
      rows.map(({ meeting, student, status, record }) => [
        String(meeting._id),
        student.code,
        status,
        record !== null,
      ]),
    ).toEqual([
      [closed.id, a.code, 'excused', true],
      [closed.id, b.code, 'absent', false],
      [open.id, c.code, 'present', true],
    ]);
  });

  it('filters by student, meeting and Vietnam date', async () => {
    const [a, b] = students;
    const [first, second] = [await meetingOn('01'), await meetingOn('02')];
    await makeHistory(first, [a, b]);
    await makeHistory(second, [a, b], { [a.code]: 'late' });
    expect(await attendanceRows({ studentId: a.id })).toHaveLength(2);
    expect(await attendanceRows({ meetingIds: [first.id] })).toHaveLength(2);
    const range = { studentId: a.id, from: '2026-12-02', to: '2026-12-02' };
    expect((await attendanceRows(range)).map(({ status }) => status)).toEqual(['late']);
  });
});

it('shows a student their own status in the meeting list', async () => {
  const [a, b] = students;
  await makeHistory(await meetingOn('01'), students, { [a.code]: 'late' });
  await meetingOn('02');
  const app = buildApp();
  const statuses = async (user) => {
    const agent = await loginAs(app, user);
    const { body } = await agent
      .get('/api/meetings')
      .query({ from: '2026-12-01', to: '2026-12-02' });
    return body.items.map(({ myStatus }) => myStatus);
  };
  expect(await statuses(a)).toEqual(['late', null]);
  expect(await statuses(b)).toEqual(['absent', null]);
  expect(await statuses(courseClass.lecturer)).toEqual([undefined, undefined]);
});
