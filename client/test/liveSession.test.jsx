import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it, vi } from 'vitest';
import { lecturer, mockApi, renderApp } from './helpers.jsx';

const person = (n, status, checkedAt = null) => ({
  id: `s${n}`,
  code: `SV00${n}`,
  fullName: `Sinh viên ${n}`,
  status,
  checkedAt,
});
const live = (overrides) => ({
  id: 'p1',
  status: 'open',
  token: 'token-1',
  code: '482915',
  refreshInMs: 20_000,
  remainingMs: 600_000,
  expiresAt: new Date(Date.now() + 600_000).toISOString(),
  class: { id: 'c1', code: 'INT2211 01' },
  subject: { code: 'INT2211', name: 'Cơ sở dữ liệu' },
  meeting: { id: 'b1', room: 'A2-301', startAt: new Date().toISOString(), endAt: '2099-01-01' },
  counts: { total: 3, present: 1, late: 1, absent: 0, excused: 0 },
  students: [
    person(1, 'present', '2026-12-23T00:01:00Z'),
    person(2, 'late', '2026-12-23T00:12:00Z'),
    person(3, null),
  ],
  ...overrides,
});
const PATH = 'GET /api/sessions/p1/live';
const base = {
  'GET /api/auth/me': { user: lecturer },
  'GET /api/network-addresses': { publicUrl: '', addresses: ['192.168.1.5'] },
};
const offline = () => Promise.reject(new TypeError('Failed to fetch'));

it('shows the QR, a split code, the count and the newest arrivals first', async () => {
  mockApi({ ...base, [PATH]: live() });
  renderApp('/lecturer/sessions/p1');
  expect(await screen.findByRole('img', { name: 'Mã QR điểm danh' })).toBeVisible();
  expect(screen.getByText('482 915')).toBeVisible();
  expect(screen.getByText('2 / 3')).toBeVisible();
  const names = within(screen.getByRole('list', { name: 'Đã điểm danh' })).getAllByText(
    /Sinh viên/,
  );
  expect(names.map((node) => node.textContent)).toEqual(['Sinh viên 2', 'Sinh viên 1']);
  expect(await screen.findByText('http://192.168.1.5:3000')).toBeVisible();
});

it('switches to the closed state and hides the QR when polling reports closed', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let answer = live();
  mockApi({ ...base, [PATH]: () => answer });
  renderApp('/lecturer/sessions/p1');
  await screen.findByText('482 915');
  answer = live({
    status: 'closed',
    token: null,
    code: null,
    refreshInMs: null,
    remainingMs: 0,
    counts: { total: 3, present: 1, late: 1, absent: 1, excused: 0 },
  });
  await act(() => vi.advanceTimersByTimeAsync(3500));
  expect(await screen.findByText('Đã đóng điểm danh')).toBeVisible();
  expect(screen.queryByRole('img', { name: 'Mã QR điểm danh' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Mở lại' })).toBeVisible();
  expect(screen.getByRole('link', { name: 'Sửa kết quả' })).toHaveAttribute(
    'href',
    '/lecturer/meetings/b1/records',
  );
  // Reopened from another device: the projector shows the code again by itself.
  answer = live({ code: '135790' });
  await act(() => vi.advanceTimersByTimeAsync(5500));
  expect(await screen.findByText('135 790')).toBeVisible();
});

it('keeps the list, hides an outdated QR while offline, and recovers', async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  let answer = () => live();
  mockApi({ ...base, [PATH]: () => answer() });
  renderApp('/lecturer/sessions/p1');
  await screen.findByText('482 915');
  answer = offline;
  await act(() => vi.advanceTimersByTimeAsync(4000));
  expect(await screen.findByText('Đang kết nối lại…')).toBeVisible();
  expect(screen.getByText('482 915')).toBeVisible();
  expect(screen.getByText('Sinh viên 1')).toBeVisible();
  await act(() => vi.advanceTimersByTimeAsync(20_000));
  expect(screen.queryByText('482 915')).toBeNull();
  expect(screen.queryByRole('img', { name: 'Mã QR điểm danh' })).toBeNull();
  expect(screen.getByText('Sinh viên 1')).toBeVisible();
  answer = () => live({ token: 'token-2', code: '000123' });
  await act(() => vi.advanceTimersByTimeAsync(4000));
  expect(await screen.findByText('000 123')).toBeVisible();
  expect(screen.queryByText('Đang kết nối lại…')).toBeNull();
});

it('closes only after a confirmation', async () => {
  const api = mockApi({
    ...base,
    [PATH]: live(),
    'POST /api/sessions/p1/close': { status: 204, body: null },
  });
  renderApp('/lecturer/sessions/p1');
  await userEvent.click(await screen.findByRole('button', { name: 'Đóng điểm danh' }));
  expect(api.sent('POST', '/api/sessions/p1/close')).toHaveLength(0);
  const dialog = screen.getByRole('dialog');
  expect(dialog).toHaveTextContent('1 sinh viên chưa điểm danh sẽ bị tính vắng');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Đóng điểm danh' }));
  await waitFor(() => expect(api.sent('POST', '/api/sessions/p1/close')).toHaveLength(1));
});

it('opens attendance from the home page and goes to the projector screen', async () => {
  const meeting = {
    id: 'b1',
    startAt: '2026-12-23T00:00:00.000Z',
    endAt: '2099-12-23T02:00:00.000Z',
    room: 'A2-301',
    status: 'scheduled',
    class: { id: 'c1', code: 'INT2211 01' },
    subject: { name: 'Cơ sở dữ liệu' },
    session: null,
    studentCount: 45,
    attended: 0,
  };
  const api = mockApi({
    ...base,
    'GET /api/reports/lecturer-home': { today: [meeting], withoutAttendance: [], atRisk: [] },
    'POST /api/meetings/b1/session': { status: 201, body: { session: { id: 'p1' } } },
    [PATH]: live(),
  });
  renderApp('/lecturer');
  await userEvent.click(await screen.findByRole('button', { name: 'Mở điểm danh' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.clear(within(dialog).getByLabelText('Mở trong (phút)'));
  await userEvent.type(within(dialog).getByLabelText('Mở trong (phút)'), '20');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Bắt đầu' }));
  expect(await screen.findByText('482 915')).toBeVisible();
  expect(api.sent('POST', '/api/meetings/b1/session')[0].body).toEqual({
    durationMinutes: 20,
    lateAfterMinutes: 10,
  });
});

it('still offers the QR after a class that ended today, next to make-up attendance', async () => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T03:00:00.000Z') });
  const ended = (id, day) => ({
    id,
    startAt: `${day}T00:00:00.000Z`,
    endAt: `${day}T02:00:00.000Z`,
    room: 'A2-301',
    status: 'scheduled',
    class: { id: 'c1', code: 'INT2211 01' },
    subject: { name: 'Cơ sở dữ liệu' },
    session: null,
    studentCount: 45,
    attended: 0,
  });
  mockApi({
    ...base,
    'GET /api/reports/lecturer-home': {
      today: [ended('b1', '2026-12-23')],
      withoutAttendance: [ended('b0', '2026-12-22')],
      atRisk: [],
    },
  });
  renderApp('/lecturer');
  expect(await screen.findAllByRole('button', { name: 'Mở điểm danh' })).toHaveLength(1);
  expect(screen.getAllByRole('link', { name: 'Điểm danh bù' })).toHaveLength(2);
  vi.useRealTimers();
});

it('remembers the address chosen for phones, as long as the machine still has it', async () => {
  const addresses = ['172.20.0.1', '192.168.1.5'];
  const network = { publicUrl: '', addresses };
  mockApi({ ...base, 'GET /api/network-addresses': network, [PATH]: live() });
  const first = renderApp('/lecturer/sessions/p1');
  const select = await screen.findByLabelText('Địa chỉ cho điện thoại');
  expect(select).toHaveValue('http://172.20.0.1:3000');
  await userEvent.selectOptions(select, 'http://192.168.1.5:3000');
  first.unmount();
  const second = renderApp('/lecturer/sessions/p1');
  expect(await screen.findByLabelText('Địa chỉ cho điện thoại')).toHaveValue(
    'http://192.168.1.5:3000',
  );
  second.unmount();
  network.addresses = ['172.20.0.1', '10.0.0.7'];
  renderApp('/lecturer/sessions/p1');
  expect(await screen.findByLabelText('Địa chỉ cho điện thoại')).toHaveValue(
    'http://172.20.0.1:3000',
  );
});

it('lists everyone it counts, also those the lecturer marked by hand', async () => {
  mockApi({
    ...base,
    [PATH]: live({
      counts: { total: 3, present: 2, late: 1, absent: 0, excused: 0 },
      students: [
        person(1, 'present', '2026-12-23T00:01:00Z'),
        person(2, 'late', '2026-12-23T00:12:00Z'),
        person(3, 'present'),
      ],
    }),
  });
  renderApp('/lecturer/sessions/p1');
  expect(await screen.findByText('3 / 3')).toBeVisible();
  const items = within(screen.getByRole('list', { name: 'Đã điểm danh' })).getAllByRole('listitem');
  expect(items).toHaveLength(3);
  expect(items[2]).toHaveTextContent('Sinh viên 3');
  expect(items[2]).toHaveTextContent('Giảng viên xác nhận');
});

it('reopens a session closed today from the home page', async () => {
  const today = {
    id: 'b1',
    startAt: new Date().toISOString(),
    endAt: '2099-01-01T00:00:00Z',
    room: 'A1',
    status: 'scheduled',
    class: { id: 'c1', code: 'INT2211 01' },
    subject: { name: 'Cơ sở dữ liệu' },
    session: { id: 'p1', status: 'closed' },
    studentCount: 3,
    attended: 2,
  };
  const api = mockApi({
    ...base,
    'GET /api/reports/lecturer-home': { today: [today], withoutAttendance: [], atRisk: [] },
    'POST /api/sessions/p1/reopen': { session: { id: 'p1', status: 'open' } },
    [PATH]: live(),
  });
  renderApp('/lecturer');
  await userEvent.click(await screen.findByRole('button', { name: 'Mở lại điểm danh' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Mở lại' }));
  expect(await screen.findByText('482 915')).toBeVisible();
  expect(api.sent('POST', '/api/sessions/p1/reopen')[0].body).toEqual({ durationMinutes: 5 });
  expect(screen.getByTestId('address')).toHaveTextContent('/lecturer/sessions/p1');
});
