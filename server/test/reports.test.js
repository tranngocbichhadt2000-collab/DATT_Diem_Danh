import ExcelJS from 'exceljs';
import { beforeEach, describe, expect, it } from 'vitest';
import { classSummary } from '../src/modules/stats/service.js';
import {
  buildApp,
  fakeClock,
  loginAs,
  makeClass,
  makeHistory,
  makeMeeting,
  makeRecord,
  makeSession,
  makeUser,
  makeUsers,
  useDatabase,
} from './helpers.js';

useDatabase();

let app, students, courseClass, lecturer, admin;
beforeEach(async () => {
  app = buildApp({ now: fakeClock('2026-12-23T10:00:00+07:00') });
  students = await makeUsers(2);
  courseClass = await makeClass({ students: students.map(({ id }) => id) });
  lecturer = await loginAs(app, courseClass.lecturer);
  admin = await loginAs(app, await makeUser({ role: 'admin' }));
});
const meetingAt = (start, overrides) =>
  makeMeeting(`2026-12-${start}:00+07:00`, { courseClass, ...overrides });

describe('class report', () => {
  const load = (agent, id = courseClass.id) => agent.get(`/api/reports/classes/${id}`);

  it('gives counts per meeting and one status per meeting for each student', async () => {
    const [a, b] = students;
    const first = await meetingAt('21T07:00');
    await makeHistory(first, students, { [a.code]: 'late' });
    const cancelled = await meetingAt('22T07:00', { status: 'cancelled' });
    const today = await meetingAt('23T07:00');
    const { body } = await load(lecturer);
    expect(body.class).toMatchObject({ id: courseClass.id, code: courseClass.code });
    expect(body.byMeeting).toMatchObject([
      { meetingId: first.id, session: { status: 'closed' }, late: 1, absent: 1, present: 0 },
      { meetingId: cancelled.id, status: 'cancelled', session: null },
      { meetingId: today.id, session: null },
    ]);
    expect(body.totalMeetings).toBe(2);
    expect(body.students).toMatchObject([
      { student: { id: a.id }, late: 1, absenceRate: 0, statuses: ['late', null, null] },
      { student: { id: b.id }, absent: 1, absenceRate: 0.5, level: 'exceeded' },
    ]);
  });

  it('is for the class lecturer and admins', async () => {
    const other = await loginAs(app, await makeUser({ role: 'lecturer' }));
    expect((await load(other)).status).toBe(404);
    expect((await load(await loginAs(app, students[0]))).status).toBe(403);
    expect((await load(admin)).status).toBe(200);
    expect((await load(admin, 'nope')).status).toBe(404);
  });
});

describe('lecturer home', () => {
  it('shows today, meetings without attendance, and students at risk, for own classes only', async () => {
    const forgotten = await meetingAt('21T07:00');
    const taken = await meetingAt('22T07:00');
    await makeHistory(taken, students, { [students[0].code]: 'present' });
    await meetingAt('20T07:00', { status: 'cancelled' });
    const now = await meetingAt('23T09:00');
    await makeSession(now, { expiresAt: new Date('2026-12-23T10:05:00+07:00') });
    await makeRecord(now, students[0], 'late');
    // Checked in, then was removed from the class: still counted, like on the live screen.
    await makeRecord(now, await makeUser(), 'present');
    await makeMeeting('2026-12-23T09:00:00+07:00');
    await makeMeeting('2026-12-21T09:00:00+07:00');

    const { body } = await lecturer.get('/api/reports/lecturer-home');
    expect(body.today).toMatchObject([
      { id: now.id, session: { status: 'open' }, studentCount: 3, attended: 2 },
    ]);
    expect(body.withoutAttendance.map(({ id }) => id)).toEqual([forgotten.id]);
    expect(body.atRisk).toMatchObject([
      {
        student: { id: students[1].id },
        class: { id: courseClass.id, subjectName: expect.any(String) },
        level: 'exceeded',
      },
    ]);
    expect((await admin.get('/api/reports/lecturer-home')).status).toBe(403);
  });
});

it('counts a finished meeting by its own roster on the home page, like the live screen', async () => {
  const meeting = await meetingAt('23T07:00');
  const session = await makeHistory(meeting, students, { [students[0].code]: 'late' });
  await courseClass.updateOne({ $pull: { students: students[0]._id } });
  const [today] = (await lecturer.get('/api/reports/lecturer-home')).body.today;
  const { counts } = (await lecturer.get(`/api/sessions/${session.id}/live`)).body;
  expect(today).toMatchObject({ studentCount: 2, attended: 1 });
  expect(counts).toMatchObject({ total: 2, late: 1 });
});

const readSheets = async (agent, path) => {
  const response = await agent
    .get(path)
    .buffer()
    .parse((res, done) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });
  expect(response.status).toBe(200);
  expect(response.headers['content-disposition']).toContain('.xlsx');
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(response.body);
  return workbook.worksheets.map((sheet) =>
    sheet
      .getSheetValues()
      .slice(1)
      .map((row) => row.slice(1)),
  );
};

describe('overview', () => {
  const SEMESTER = encodeURIComponent('2026-2027 HK1');
  const load = (agent = admin, semester = SEMESTER) =>
    agent.get(`/api/reports/overview?semester=${semester}`);

  it('computes overview numbers from a known small data set', async () => {
    const [a, b] = students;
    // Sunday 20:00 UTC on the 13th is already Monday the 14th in Vietnam.
    const early = await makeMeeting('2026-12-14T03:00:00+07:00', { courseClass });
    await makeHistory(early, students, { [a.code]: 'present', [b.code]: 'late' });
    await makeHistory(await meetingAt('20T07:00'), students, { [a.code]: 'excused' });
    await makeHistory(await meetingAt('21T07:00'), students, { [a.code]: 'present' });
    await meetingAt('28T07:00');
    // Still open: one arrival says nothing about the rate yet.
    const open = await meetingAt('23T09:30');
    await makeSession(open, { expiresAt: new Date('2026-12-23T10:05:00+07:00') });
    await makeRecord(open, a, 'present');
    const otherTerm = await makeClass({ semester: '2025-2026 HK2', students: [a.id] });
    await makeHistory(await makeMeeting('2026-03-02T07:00:00+07:00', { courseClass: otherTerm }), [
      a,
    ]);

    const { body } = await load();
    expect(body.totals).toEqual({ students: 2, classes: 1, attendanceRate: 0.5, atRisk: 1 });
    expect(body.statusCounts).toEqual({ present: 2, late: 1, absent: 2, excused: 1 });
    expect(body.byWeek).toEqual([
      { weekStart: '2026-12-14', attendanceRate: 0.5 },
      { weekStart: '2026-12-21', attendanceRate: 0.5 },
    ]);
    expect(body.byClass).toMatchObject([
      {
        class: { id: courseClass.id },
        studentCount: 2,
        takenMeetings: 3,
        totalMeetings: 5,
        attendanceRate: 0.5,
        atRisk: 1,
      },
    ]);
    expect(body.atRisk).toMatchObject([{ student: { id: b.id }, absent: 2, absenceRate: 0.4 }]);
  });

  it('counts the finished meetings of a class without students like its own report does', async () => {
    const emptied = await makeClass();
    const meeting = await makeMeeting('2026-12-21T07:00:00+07:00', { courseClass: emptied });
    await makeHistory(meeting, []);
    const { body } = await load();
    const row = body.byClass.find((item) => item.class.id === emptied.id);
    expect(row).toMatchObject({ takenMeetings: 1, totalMeetings: 1, attendanceRate: null });
    const report = await admin.get(`/api/reports/classes/${emptied.id}`);
    expect(report.body.byMeeting[0].session.status).toBe('closed');
  });

  it('returns zeros for a semester with no data', async () => {
    const { body } = await load(admin, 'none');
    expect(body).toEqual({
      totals: { students: 0, classes: 0, attendanceRate: null, atRisk: 0 },
      statusCounts: { present: 0, late: 0, absent: 0, excused: 0 },
      byWeek: [],
      byClass: [],
      atRisk: [],
    });
  });

  it('is for admins, and exports the same numbers', async () => {
    await makeHistory(await meetingAt('21T07:00'), students, { [students[0].code]: 'present' });
    expect((await load(lecturer)).status).toBe(403);
    expect((await lecturer.get('/api/reports/overview/export')).status).toBe(403);
    const [classes, atRisk] = await readSheets(
      admin,
      `/api/reports/overview/export?semester=${SEMESTER}`,
    );
    expect(classes[1][0]).toBe(courseClass.code);
    expect(classes[1].at(-2)).toBe(0.5);
    expect(atRisk).toHaveLength(2);
    expect(atRisk[1][0]).toBe(students[1].code);
  });
});

describe('class export', () => {
  const path = () => `/api/reports/classes/${courseClass.id}/export`;

  it('exports a workbook whose rows match classSummary', async () => {
    const [a, b] = students;
    await makeHistory(await meetingAt('21T07:00'), students, { [a.code]: 'late' });
    await meetingAt('28T07:00');
    const [[header, ...rows]] = await readSheets(lecturer, path());
    const summary = await classSummary(courseClass.id);
    const column = (name) => header.indexOf(name);
    expect(rows).toHaveLength(2);
    rows.forEach((row, i) => {
      const { student, present, late, absent, excused, absenceRate } = summary.students[i];
      expect(row[column('Mã số')]).toBe(student.code);
      expect(
        ['Có mặt', 'Muộn', 'Vắng', 'Có phép', 'Tỉ lệ vắng'].map((name) => row[column(name)]),
      ).toEqual([present, late, absent, excused, absenceRate]);
    });
    const day = column('21/12/2026 07:00');
    expect(rows.map((row) => row[day])).toEqual(['Muộn', 'Vắng']);
    expect(rows[1][column('Mã số')]).toBe(b.code);
  });

  it('says that students who left the class are not in the list', async () => {
    const [, notes] = await readSheets(lecturer, path());
    expect(notes.flat().join()).toContain('đã rời lớp');
  });

  it('marks the column of a meeting whose attendance is still open', async () => {
    const expiresAt = new Date('2026-12-23T10:15:00+07:00');
    await makeSession(await meetingAt('23T09:30'), { expiresAt });
    const [[header]] = await readSheets(lecturer, path());
    expect(header).toContain('23/12/2026 09:30 (đang mở)');
  });

  it("refuses another lecturer's class", async () => {
    const other = await loginAs(app, await makeUser({ role: 'lecturer' }));
    expect((await other.get(path())).status).toBe(404);
  });
});

describe('attendance data', () => {
  const load = async (query = '') => (await admin.get(`/api/records?${query}`)).body;

  it('filters records by class, date and unaccented name', async () => {
    const [a, b] = students;
    await a.updateOne({ fullName: 'Đỗ Ánh Tuyết' });
    await makeHistory(await meetingAt('20T07:00'), students, { [a.code]: 'late' });
    await makeHistory(await meetingAt('21T00:30'), students, { [a.code]: 'present' });
    const otherClass = await makeClass({ students: [a.id] });
    await makeHistory(await makeMeeting('2026-12-22T07:00:00+07:00', { courseClass: otherClass }), [
      a,
    ]);

    expect((await load()).total).toBe(5);
    const listed = (await load(`classId=${courseClass.id}`)).items;
    expect(listed.map(({ student }) => student.code)).toEqual([a.code, b.code, a.code, b.code]);
    expect((await load(`classId=${courseClass.id}`)).total).toBe(4);
    expect((await load('from=2026-12-21&to=2026-12-21')).total).toBe(2);
    const byName = await load('search=anh%20do');
    expect(byName.items.map(({ status }) => status)).toEqual(['absent', 'present', 'late']);
    expect((await load(`search=${b.code}&status=absent`)).total).toBe(2);
    expect(byName.items[0]).toMatchObject({
      student: { code: a.code, fullName: 'Đỗ Ánh Tuyết' },
      class: { code: otherClass.code },
      meeting: { room: expect.any(String) },
      edited: false,
    });
  });

  it('calls only changed results edited, not those of a make-up attendance', async () => {
    const [a, b] = students;
    const meeting = await meetingAt('21T07:00');
    const save = (entries) => lecturer.put(`/api/meetings/${meeting.id}/records`).send({ entries });
    await save(
      [a, b].map(({ id }) => ({ studentId: id, from: null, status: 'present', version: 0 })),
    );
    expect((await load()).items.map(({ edited }) => edited)).toEqual([false, false]);
    await save([{ studentId: b.id, from: 'present', status: 'late', version: 1 }]);
    expect((await load()).items.map(({ edited }) => edited)).toEqual([false, true]);
  });

  it('comes in pages, and only for admins', async () => {
    await makeHistory(await meetingAt('20T07:00'), students);
    const second = await load('page=2&pageSize=1');
    expect(second).toMatchObject({ total: 2 });
    expect(second.items).toHaveLength(1);
    expect((await lecturer.get('/api/records')).status).toBe(403);
    expect((await admin.get('/api/records?from=nonsense')).status).toBe(400);
  });
});
