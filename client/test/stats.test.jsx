import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { admin, lecturer, mockApi, renderApp } from './helpers.jsx';
// Loaded on demand by the app. Loading them here keeps that time out of the tests' waiting limit.
import '../src/pages/admin/HomePage.jsx';
import '../src/pages/lecturer/StatsPage.jsx';

const semesters = {
  'GET /api/classes/semesters': {
    items: ['2026-2027 HK2', '2026-2027 HK1', '2025-2026 HK2'],
    current: '2026-2027 HK1',
  },
};
const overview = {
  totals: { students: 60, classes: 1, attendanceRate: 0.875, atRisk: 1 },
  statusCounts: { present: 70, late: 5, absent: 15, excused: 10 },
  byWeek: [
    { weekStart: '2026-12-14', attendanceRate: 0.9 },
    { weekStart: '2026-12-21', attendanceRate: 0.85 },
  ],
  byClass: [
    {
      class: { id: 'c1', code: 'INT2211 01' },
      subject: { name: 'Cơ sở dữ liệu' },
      lecturer: { fullName: 'Nguyễn Thu Hà' },
      studentCount: 30,
      takenMeetings: 8,
      totalMeetings: 15,
      attendanceRate: 0.875,
      atRisk: 1,
    },
  ],
  atRisk: [
    {
      student: { id: 's12', code: 'SV012', fullName: 'Trần Đức Anh', adminClass: 'K68A' },
      class: { id: 'c1', code: 'INT2211 01', subjectName: 'Cơ sở dữ liệu' },
      absent: 4,
      absenceRate: 4 / 15,
      level: 'exceeded',
    },
  ],
};
const empty = {
  totals: { students: 0, classes: 0, attendanceRate: null, atRisk: 0 },
  statusCounts: { present: 0, late: 0, absent: 0, excused: 0 },
  byWeek: [],
  byClass: [],
  atRisk: [],
};
const figure = (label) => screen.getByText(label, { selector: 'dt' }).nextElementSibling;

it('shows the running semester first, and another one on request', async () => {
  const api = mockApi({
    'GET /api/auth/me': { user: admin },
    ...semesters,
    'GET /api/reports/overview': ({ searchParams }) =>
      searchParams.get('semester') === '2026-2027 HK1' ? overview : empty,
  });
  renderApp('/admin');
  expect(await screen.findByText('Trần Đức Anh')).toBeVisible();
  expect(figure('Tỉ lệ đi học')).toHaveTextContent('87,5%');
  expect(screen.getByText('1 lượt cảnh báo')).toBeVisible();
  expect(screen.getByText('Vượt ngưỡng')).toBeVisible();
  expect(screen.getByRole('listitem', { name: 'Vắng: 15 (15%)' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Xuất Excel' })).toHaveAttribute(
    'href',
    '/api/reports/overview/export?semester=2026-2027+HK1',
  );
  await userEvent.selectOptions(screen.getByLabelText('Học kỳ'), '2025-2026 HK2');
  expect(await screen.findByText('Chưa có')).toBeVisible();
  expect(screen.queryByText('Trần Đức Anh')).toBeNull();
  expect(api.sent('GET', '/api/reports/overview')).toHaveLength(2);
  // Everything reached from here is about the same semester.
  const chosen = 'semester=2025-2026+HK2';
  expect(screen.getByTestId('address')).toHaveTextContent(`/admin?${chosen}`);
  const links = {
    'Xem danh sách': `/admin/users?role=student&${chosen}`,
    'Xem các lớp': `/admin/classes?${chosen}`,
    'Xem theo lớp': `/admin/reports?${chosen}`,
  };
  for (const [name, href] of Object.entries(links)) {
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
  }
});

it.each([
  ['/admin/reports', '/api/reports/overview', 'Học kỳ'],
  ['/admin/classes', '/api/classes', 'Lọc theo học kỳ'],
  ['/admin/users', '/api/users', 'Lọc theo học kỳ'],
])('opens %s at the semester in the address', async (page, path, label) => {
  const api = mockApi({
    'GET /api/auth/me': { user: admin },
    ...semesters,
    'GET /api/reports/overview': empty,
  });
  renderApp(`${page}?semester=2025-2026+HK2`);
  await waitFor(() => expect(screen.getByLabelText(label)).toHaveValue('2025-2026 HK2'));
  await waitFor(() => expect(api.sent('GET', path)[0]?.query.semester).toBe('2025-2026 HK2'));
});

it('falls back to the running semester when the address names an unknown one', async () => {
  const api = mockApi({
    'GET /api/auth/me': { user: admin },
    ...semesters,
    'GET /api/reports/overview': empty,
  });
  renderApp('/admin/reports?semester=HK9');
  await waitFor(() =>
    expect(api.sent('GET', '/api/reports/overview')[0]?.query.semester).toBe('2026-2027 HK1'),
  );
});

it('filters attendance data and leads to editing', async () => {
  const api = mockApi({
    'GET /api/auth/me': { user: admin },
    'GET /api/records': {
      total: 1,
      items: [
        {
          id: 'b1-s1',
          meeting: {
            id: 'b1',
            startAt: '2026-12-23T00:00:00.000Z',
            endAt: '2026-12-23T02:00:00.000Z',
            room: 'A2-301',
          },
          class: { id: 'c1', code: 'INT2211 01' },
          subject: { name: 'Cơ sở dữ liệu' },
          student: { id: 's1', code: 'SV001', fullName: 'Trần Minh Anh' },
          status: 'late',
          method: 'qr',
          checkedAt: '2026-12-23T00:12:00.000Z',
          edited: true,
        },
      ],
    },
  });
  renderApp('/admin/attendance');
  const table = await screen.findByRole('table', { name: 'Dữ liệu điểm danh' });
  const row = (await within(table).findByText('Trần Minh Anh')).closest('tr');
  expect(row).toHaveTextContent('Muộn');
  expect(row).toHaveTextContent('Đã sửa');
  expect(within(row).getByRole('link', { name: /Xem và sửa/ })).toHaveAttribute(
    'href',
    '/admin/meetings/b1/records',
  );
  await userEvent.selectOptions(screen.getByLabelText('Trạng thái'), 'absent');
  await waitFor(() =>
    expect(api.sent('GET', '/api/records').at(-1).query).toMatchObject({
      status: 'absent',
      from: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/),
    }),
  );
});

const report = {
  class: {
    id: 'c1',
    code: 'INT2211 01',
    semester: '2026-2027 HK1',
    subject: { name: 'Cơ sở dữ liệu' },
    absenceLimitPercent: 20,
  },
  totalMeetings: 3,
  summary: { present: 1, late: 0, absent: 1, excused: 0, attendanceRate: 0.5 },
  byMeeting: [
    ['b1', '2026-12-09', { id: 'p1', status: 'closed' }, 1, 1],
    ['b2', '2026-12-16', null, 0, 0],
    ['b3', '2026-12-23', { id: 'p3', status: 'open' }, 1, 0],
  ].map(([meetingId, day, session, present, absent]) => ({
    meetingId,
    startAt: `${day}T00:00:00.000Z`,
    endAt: `${day}T02:00:00.000Z`,
    room: 'A1',
    status: 'scheduled',
    session,
    present,
    late: 0,
    absent,
    excused: 0,
  })),
  students: [],
};

it('leaves meetings without finished attendance out of the lecturer chart', async () => {
  mockApi({
    'GET /api/auth/me': { user: lecturer },
    'GET /api/classes': { items: [report.class], total: 1 },
    'GET /api/reports/classes/c1': report,
  });
  renderApp('/lecturer/stats');
  await waitFor(() => expect(figure('Tỉ lệ đi học')).toHaveTextContent('50%'));
  await userEvent.click(screen.getByText('Xem dạng bảng'));
  const rows = within(screen.getByRole('table', { name: 'Tỉ lệ đi học theo buổi' })).getAllByRole(
    'row',
  );
  expect(rows.map((row) => row.textContent)).toEqual(['BuổiTỉ lệ đi học', '09/1250%']);
  expect(screen.getByText(/Đang có buổi mở điểm danh/)).toBeVisible();
  expect(screen.getByRole('link', { name: 'Xuất Excel' })).toHaveAttribute(
    'href',
    '/api/reports/classes/c1/export',
  );
});

it('lets an admin open results and make-up attendance from a class report', async () => {
  mockApi({
    'GET /api/auth/me': { user: admin },
    'GET /api/reports/classes/c1': report,
  });
  renderApp('/admin/reports/classes/c1?tab=meetings');
  expect(await screen.findByRole('link', { name: 'Xem kết quả' })).toHaveAttribute(
    'href',
    '/admin/meetings/b1/records',
  );
  expect(screen.getByRole('link', { name: 'Điểm danh bù' })).toHaveAttribute(
    'href',
    '/admin/meetings/b2/records',
  );
  expect(screen.getByText('Đang điểm danh')).toBeVisible();
  expect(screen.getByText(/Đang có buổi mở điểm danh/)).toBeVisible();
  expect(screen.queryByRole('link', { name: 'Xem màn hình' })).toBeNull();
});

it('offers every class of a lecturer who has more than one page of them', async () => {
  const classes = Array.from({ length: 130 }, (_, n) => ({
    ...report.class,
    id: `c${n + 1}`,
    code: `LHP ${n + 1}`,
  }));
  mockApi({
    'GET /api/auth/me': { user: lecturer },
    'GET /api/classes': ({ searchParams }) => {
      const [page, size] = [searchParams.get('page') ?? 1, Number(searchParams.get('pageSize'))];
      return { items: classes.slice((page - 1) * size, page * size), total: classes.length };
    },
    'GET /api/reports/classes/c1': report,
  });
  renderApp('/lecturer/stats');
  const options = within(await screen.findByLabelText('Lớp học phần')).getAllByRole('option');
  expect(options).toHaveLength(130);
  expect(options.at(-1)).toHaveTextContent('LHP 130');
});

it('starts the statistics of a lecturer at a class of the running semester', async () => {
  const next = { ...report.class, id: 'c9', code: 'NEXT 01', semester: '2026-2027 HK2' };
  mockApi({
    'GET /api/auth/me': { user: lecturer },
    ...semesters,
    'GET /api/classes': { items: [next, report.class], total: 2 },
    'GET /api/reports/classes/c1': report,
  });
  renderApp('/lecturer/stats');
  expect(await screen.findByLabelText('Lớp học phần')).toHaveValue('c1');
});
