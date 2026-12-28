import ExcelJS from 'exceljs';
import request from 'supertest';
import { expect, it } from 'vitest';
import { writeWorkbook } from '../src/lib/excel.js';
import { buildApp, fakeClock, loginAs, makeUser, useDatabase } from './helpers.js';

useDatabase();

const MINUTE = 60_000;
const SEMESTER = '2026-2027 HK2';
const columns = [
  'Mã lớp học phần',
  'Thứ',
  'Giờ bắt đầu',
  'Giờ kết thúc',
  'Phòng',
  'Ngày bắt đầu',
  'Ngày kết thúc',
].map((header) => ({ key: header, header }));

const ok = async (call) => {
  const response = await call;
  if (response.status >= 300) throw new Error(`${response.status}: ${response.text}`);
  return response.body;
};

async function download(agent, path) {
  const { body } = await agent
    .get(path)
    .buffer()
    .parse((res, done) => {
      const chunks = [];
      res.on('data', (chunk) => chunks.push(chunk));
      res.on('end', () => done(null, Buffer.concat(chunks)));
    });
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(body);
  const [header, ...rows] = workbook.worksheets[0]
    .getSheetValues()
    .slice(1)
    .map((row) => row.slice(1));
  return rows.map((row) => Object.fromEntries(header.map((name, i) => [name, row[i]])));
}

it('gives the same numbers everywhere, from the first account to the exported file', async () => {
  const now = fakeClock('2027-01-04T06:00:00+07:00');
  const app = buildApp({ now });
  const admin = await loginAs(app, await makeUser({ role: 'admin' }));

  // Accounts: everyone starts with a one-time password and has to replace it.
  const join = async (code, role) => {
    const { user, initialPassword } = await ok(
      admin
        .post('/api/users')
        .send({ code, role, fullName: `Người ${code}`, email: `${code}@truong.edu.vn` }),
    );
    const agent = request.agent(app);
    await ok(agent.post('/api/auth/login').send({ identifier: code, password: initialPassword }));
    expect((await agent.get('/api/meetings?from=2027-01-04&to=2027-01-04')).status).toBe(403);
    await ok(
      agent
        .post('/api/auth/change-password')
        .send({ currentPassword: initialPassword, newPassword: `rieng-${code}` }),
    );
    return { user, agent };
  };
  const lecturer = await join('GV900', 'lecturer');
  const [an, binh, chi] = [
    await join('SV901', 'student'),
    await join('SV902', 'student'),
    await join('SV903', 'student'),
  ];

  const { subject } = await ok(
    admin.post('/api/subjects').send({ code: 'INT9', name: 'Cơ sở dữ liệu', credits: 3 }),
  );
  const { class: courseClass } = await ok(
    admin.post('/api/classes').send({
      code: 'INT9 01',
      subjectId: subject.id,
      lecturerId: lecturer.user.id,
      semester: SEMESTER,
    }),
  );
  await ok(
    admin
      .post(`/api/classes/${courseClass.id}/students`)
      .send({ codes: ['SV901', 'SV902', 'SV903'] }),
  );

  // Four Mondays, 07:00 to 09:00.
  const cells = ['INT9 01', 2, '07:00', '09:00', 'A1', '04/01/2027', '31/01/2027'];
  const timetable = await writeWorkbook({
    sheetName: 'TKB',
    columns,
    rows: [Object.fromEntries(cells.map((value, i) => [columns[i].header, value]))],
  });
  const { created } = await ok(
    admin.post('/api/timetable/confirm').attach('file', timetable, 'tkb.xlsx'),
  );
  expect(created).toBe(4);
  const { items: meetings } = await ok(an.agent.get('/api/meetings?from=2027-01-01&to=2027-01-31'));

  // First meeting: one by QR, one by code and late, one missing.
  now.set('2027-01-04T07:00:00+07:00');
  const open = async (meeting) =>
    (await ok(lecturer.agent.post(`/api/meetings/${meeting.id}/session`).send({}))).session;
  const live = (session) => ok(lecturer.agent.get(`/api/sessions/${session.id}/live`));
  const first = await open(meetings[0]);
  const { token } = await live(first);
  await ok(an.agent.post('/api/checkin').send({ sessionId: first.id, token }));
  now.advance(12 * MINUTE);
  const { code } = await live(first);
  const late = await ok(binh.agent.post('/api/checkin').send({ code }));
  expect(late.status).toBe('late');
  await ok(lecturer.agent.post(`/api/sessions/${first.id}/close`));

  // Second meeting: nobody but An comes, and Chi turns out to be excused.
  now.set('2027-01-11T07:00:00+07:00');
  const second = await open(meetings[1]);
  await ok(
    an.agent.post('/api/checkin').send({ sessionId: second.id, token: (await live(second)).token }),
  );
  now.advance(20 * MINUTE);
  const path = `/api/meetings/${meetings[1].id}/records`;
  const page = await ok(lecturer.agent.get(path));
  expect(page.session.status).toBe('closed');
  const row = page.students.find(({ student }) => student.code === 'SV903');
  await ok(
    lecturer.agent.put(path).send({
      entries: [
        { studentId: chi.user.id, from: row.status, status: 'excused', version: row.version },
      ],
    }),
  );

  const expected = {
    SV901: { present: 2, late: 0, absent: 0, excused: 0, absenceRate: 0, level: 'ok' },
    SV902: { present: 0, late: 1, absent: 1, excused: 0, absenceRate: 0.25, level: 'exceeded' },
    SV903: { present: 0, late: 0, absent: 1, excused: 1, absenceRate: 0.25, level: 'exceeded' },
  };

  for (const { user, agent } of [an, binh, chi]) {
    const mine = await ok(agent.get('/api/me/attendance'));
    expect(mine.classes).toMatchObject([{ totalMeetings: 4, ...expected[user.code] }]);
    expect(mine.records).toHaveLength(2);
  }
  const report = await ok(lecturer.agent.get(`/api/reports/classes/${courseClass.id}`));
  for (const item of report.students) expect(item).toMatchObject(expected[item.student.code]);
  expect(report.summary).toEqual({
    present: 2,
    late: 1,
    absent: 2,
    excused: 1,
    attendanceRate: 0.5,
  });

  const overview = await ok(
    admin.get(`/api/reports/overview?semester=${encodeURIComponent(SEMESTER)}`),
  );
  expect(overview).toMatchObject({
    totals: { students: 3, classes: 1, attendanceRate: 0.5, atRisk: 2 },
    statusCounts: { present: 2, late: 1, absent: 2, excused: 1 },
  });
  expect(overview.byWeek.map(({ attendanceRate }) => attendanceRate)).toEqual([2 / 3, 1 / 3]);
  expect((await ok(admin.get('/api/records?status=absent'))).total).toBe(2);

  const exported = await download(admin, `/api/reports/classes/${courseClass.id}/export`);
  for (const item of exported) {
    const { present, late: lateCount, absent, excused, absenceRate } = expected[item['Mã số']];
    expect(item).toMatchObject({
      'Có mặt': present,
      Muộn: lateCount,
      Vắng: absent,
      'Có phép': excused,
      'Tỉ lệ vắng': absenceRate,
    });
  }

  // The warning reached exactly the two students over the limit.
  for (const { user, agent } of [an, binh, chi]) {
    const { items } = await ok(agent.get('/api/notifications'));
    const warned = items.some(({ type }) => type === 'absence_exceeded');
    expect(warned).toBe(expected[user.code].level === 'exceeded');
  }
});
