import { describe, expect, it } from 'vitest';
import { vnDateString } from '../src/lib/time.js';
import { AttendanceSession } from '../src/models/AttendanceSession.js';
import { CourseClass } from '../src/models/CourseClass.js';
import { Meeting } from '../src/models/Meeting.js';
import { Subject } from '../src/models/Subject.js';
import { User } from '../src/models/User.js';
import { findConflicts } from '../src/modules/meetings/conflicts.js';
import { attendanceRows } from '../src/modules/stats/attendanceRows.js';
import { classSummaries } from '../src/modules/stats/service.js';
import { DEMO_PASSWORD, seedAll } from '../src/seed/data.js';
import { buildApp, loginAs, useDatabase } from './helpers.js';

useDatabase();

const MOMENTS = {
  'on a weekday morning': '2026-12-23T09:10:00+07:00',
  'on a Sunday': '2026-12-27T14:00:00+07:00',
  'late at night': '2026-12-28T23:30:00+07:00',
  'just after midnight': '2027-01-01T00:05:00+07:00',
};

describe.each(Object.entries(MOMENTS))('demo data made %s', (_, moment) => {
  it('has a class to demonstrate today, history, and people at risk', async () => {
    const now = new Date(moment);
    await seedAll({ now });
    const count = (role) => User.countDocuments({ role });
    expect([await count('admin'), await count('lecturer'), await count('student')]).toEqual([
      1, 4, 60,
    ]);
    expect(await Subject.countDocuments()).toBe(6);
    expect(await CourseClass.countDocuments()).toBe(8);
    expect(await User.distinct('fullName')).toHaveLength(65);

    const lecturer = await User.findOne({ code: 'GV001' });
    const student = await User.findOne({ code: 'SV001' });
    const shared = await CourseClass.find({ lecturer, students: student._id }).distinct('_id');
    const today = (await Meeting.find()).filter(
      ({ startAt, endAt }) =>
        vnDateString(startAt) === vnDateString(now) && vnDateString(endAt) === vnDateString(now),
    );
    const demo = today.filter(({ courseClass }) => shared.some((id) => id.equals(courseClass)));
    expect(demo).toHaveLength(1);
    expect(await AttendanceSession.exists({ meeting: demo[0]._id })).toBeNull();

    const meetings = await Meeting.find({ status: 'scheduled' }).populate('courseClass').lean();
    const conflicts = await findConflicts(
      meetings.map(({ courseClass, ...meeting }) => ({
        ...meeting,
        lecturer: courseClass.lecturer,
        classCode: courseClass.code,
      })),
      { ignoreMeetingIds: meetings.map(({ _id }) => _id) },
    );
    expect(conflicts).toEqual([]);

    const sessions = await AttendanceSession.find();
    expect(sessions.length).toBeGreaterThan(50);
    expect(sessions.every(({ status, closedAt }) => status === 'closed' && closedAt <= now)).toBe(
      true,
    );
    const levels = (await classSummaries({})).flatMap(({ students }) =>
      students.map(({ level }) => level),
    );
    expect(levels).toContain('warning');
    expect(levels).toContain('exceeded');
    expect(levels.filter((level) => level === 'ok').length).toBeGreaterThan(levels.length / 2);
  });
});

it('lets the demo accounts sign in and open the class', async () => {
  const now = () => new Date('2026-12-23T23:30:00+07:00');
  await seedAll({ now: now() });
  expect(DEMO_PASSWORD).toBe('123456');
  const app = buildApp({ now });
  const [lecturer, student] = [
    await loginAs(app, { code: 'GV001' }, { password: DEMO_PASSWORD }),
    await loginAs(app, { code: 'SV001' }, { password: DEMO_PASSWORD }),
  ];
  const range = { from: '2026-12-23', to: '2026-12-23' };
  const [meeting] = (await student.get('/api/meetings').query(range)).body.items;
  const opened = await lecturer.post(`/api/meetings/${meeting.id}/session`).send({});
  expect(opened.status).toBe(201);
});

it('gives the same results every time for the same day', async () => {
  const now = new Date(MOMENTS['on a weekday morning']);
  const snapshot = async () => {
    await seedAll({ now });
    const rows = await attendanceRows({});
    return rows.map(({ meeting, student, status }) =>
      [meeting.startAt.toISOString(), student.code, student.fullName, status].join(' '),
    );
  };
  const first = await snapshot();
  for (const model of [User, Subject, CourseClass, Meeting, AttendanceSession]) {
    await model.deleteMany({});
  }
  const { AttendanceRecord } = await import('../src/models/AttendanceRecord.js');
  await AttendanceRecord.deleteMany({});
  expect(await snapshot()).toEqual(first);
});
