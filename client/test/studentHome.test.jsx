import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { mockApi, renderApp, student } from './helpers.jsx';

const meeting = (id, name, session, myStatus = null) => ({
  id,
  startAt: '2026-12-23T00:00:00.000Z',
  endAt: '2026-12-23T02:00:00.000Z',
  room: 'A2-301',
  status: 'scheduled',
  class: { id: `c${id}`, code: `${name} 01` },
  subject: { name },
  lecturer: { fullName: 'Nguyễn Thu Hà' },
  session,
  myStatus,
});
const summary = (name, level) => ({
  class: { id: name, code: `${name} 01` },
  subject: { name },
  totalMeetings: 15,
  present: 5,
  late: 0,
  absent: 2,
  excused: 0,
  absenceRate: 2 / 15,
  level,
});
const base = {
  'GET /api/auth/me': { user: student },
  'GET /api/meetings': {
    items: [
      meeting('1', 'Mạng', { id: 'p1', status: 'open' }),
      meeting('2', 'Toán', { id: 'p2', status: 'open' }, 'present'),
    ],
  },
  'GET /api/me/attendance': {
    classes: [summary('Mạng', 'warning'), summary('Toán', 'ok')],
    records: [],
  },
  'GET /api/notifications': {
    items: [
      { id: 'n1', title: 'Bạn bị ghi vắng', body: 'Mạng', link: '/student/history', read: false },
    ].map((item) => ({ ...item, createdAt: '2026-12-23T00:00:00.000Z' })),
    unread: 1,
  },
};

it('puts open sessions the student still has to join first', async () => {
  mockApi(base);
  renderApp('/student');
  const open = await screen.findByRole('region', { name: 'Đang mở điểm danh' });
  expect(within(open).getByText('Mạng')).toBeVisible();
  expect(within(open).queryByText('Toán')).toBeNull();
  const risk = await screen.findByRole('region', { name: 'Chuyên cần' });
  expect(risk).toHaveTextContent('Mạng');
  expect(risk).not.toHaveTextContent('Toán');
  await userEvent.click(within(open).getByRole('link', { name: 'Điểm danh ngay' }));
  expect(screen.getByTestId('address')).toHaveTextContent('/checkin');
});

it('shows unread notifications, and opening one marks it read', async () => {
  const api = mockApi({ ...base, 'POST /api/notifications/n1/read': { status: 204, body: null } });
  renderApp('/student');
  await userEvent.click(await screen.findByRole('link', { name: 'Thông báo, 1 chưa đọc' }));
  await userEvent.click(await screen.findByRole('link', { name: /Bạn bị ghi vắng/ }));
  await waitFor(() => expect(api.sent('POST', '/api/notifications/n1/read')).toHaveLength(1));
  expect(screen.getByTestId('address')).toHaveTextContent('/student/history');
});

it('shows how many meetings had each result, per class', async () => {
  const again = (id, semester, extra) => ({
    ...summary('Toán', 'ok'),
    class: { id, code: `${id} 01`, semester },
    absenceLimitPercent: 20,
    present: 7,
    late: 1,
    absent: 1,
    excused: 0,
    absenceRate: 1 / 15,
    ...extra,
  });
  mockApi({
    ...base,
    'GET /api/me/attendance': {
      classes: [again('TOAN1', '2025-2026 HK2'), again('TOAN2', '2026-2027 HK1', { present: 3 })],
      records: [],
    },
  });
  renderApp('/student/history');
  const first = await screen.findByRole('listitem', { name: 'Toán, TOAN1 01' });
  for (const text of ['Có mặt7', 'Muộn1', 'Vắng1', 'Có phép0', '6,7%', '20%', '2025-2026 HK2']) {
    expect(first).toHaveTextContent(text);
  }
  // The same subject taken twice stays apart in the filter.
  const options = within(screen.getByLabelText('Lọc theo lớp')).getAllByRole('option');
  expect(options.map((option) => option.textContent)).toEqual([
    'Mọi lớp',
    'Toán · TOAN1 01 · 2025-2026 HK2',
    'Toán · TOAN2 01 · 2026-2027 HK1',
  ]);
});

const inSemester = (name, semester, counts) => ({
  ...summary(name, 'ok'),
  class: { id: name, code: name, semester },
  absenceLimitPercent: 20,
  ...counts,
});
const none = { present: 0, late: 0, absent: 0, excused: 0 };

it('sums up the running semester, also when a later one is already set up', async () => {
  mockApi({
    ...base,
    'GET /api/me/attendance': {
      currentSemester: '2026-2027 HK1',
      classes: [
        inSemester('Cũ', '2025-2026 HK2', { ...none, absent: 9 }),
        inSemester('Mạng', '2026-2027 HK1', { present: 7, late: 1, absent: 1, excused: 1 }),
        inSemester('Toán', '2026-2027 HK1', { ...none, present: 10 }),
        inSemester('Sau', '2026-2027 HK2', none),
      ],
      records: [],
    },
  });
  renderApp('/student');
  const panel = await screen.findByRole('region', { name: 'Chuyên cần học kỳ này' });
  expect(panel).toHaveTextContent('2026-2027 HK1');
  expect(panel).toHaveTextContent('18/20');
  expect(panel).toHaveTextContent('90%');
});

it('keeps the semester panel before the first result', async () => {
  mockApi({
    ...base,
    'GET /api/me/attendance': {
      currentSemester: 'HK1',
      classes: [inSemester('Mạng', 'HK1', none)],
      records: [],
    },
  });
  renderApp('/student');
  const panel = await screen.findByRole('region', { name: 'Chuyên cần học kỳ này' });
  expect(panel).toHaveTextContent('Chưa có buổi nào được điểm danh');
});

it("refreshes the student's totals together with today's meetings", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let present = 1;
  mockApi({
    ...base,
    'GET /api/me/attendance': () => ({
      currentSemester: 'HK1',
      classes: [inSemester('Mạng', 'HK1', { ...none, present, absent: 1 })],
      records: [],
    }),
  });
  renderApp('/student');
  expect(await screen.findByText(/1\/2 buổi/)).toBeVisible();
  present = 2;
  await act(() => vi.advanceTimersByTimeAsync(15_500));
  expect(await screen.findByText(/2\/3 buổi/)).toBeVisible();
});

it('leads from a subject to its own meetings', async () => {
  const record = (name) => ({
    meeting: { id: name, startAt: '2026-12-21T00:00:00Z', endAt: '2026-12-21T02:00:00Z' },
    class: { id: name, code: `${name} 01` },
    subject: { name },
    status: 'present',
    checkedAt: null,
  });
  mockApi({
    ...base,
    'GET /api/me/attendance': {
      ...base['GET /api/me/attendance'],
      records: [record('Mạng'), record('Toán')],
    },
  });
  renderApp('/student');
  const risk = await screen.findByRole('region', { name: 'Chuyên cần' });
  await userEvent.click(within(risk).getByRole('link', { name: /Mạng/ }));
  const meetings = () =>
    within(screen.getByRole('list', { name: 'Từng buổi' })).getAllByRole('listitem');
  expect(await screen.findByLabelText('Lọc theo lớp')).toHaveValue('Mạng');
  expect(meetings()).toHaveLength(1);
  await userEvent.click(screen.getByRole('link', { name: 'Xem từng buổi môn Toán, Toán 01' }));
  expect(screen.getByLabelText('Lọc theo lớp')).toHaveValue('Toán');
  expect(meetings()[0]).toHaveTextContent('Toán');
  await userEvent.selectOptions(screen.getByLabelText('Lọc theo lớp'), 'Mọi lớp');
  expect(meetings()).toHaveLength(2);
  expect(screen.getByTestId('address')).toHaveTextContent(/^\/student\/history$/);
});
