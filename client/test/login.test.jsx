import { focusManager } from '@tanstack/react-query';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import { admin, apiError, lecturer, mockApi, renderApp, student } from './helpers.jsx';

const signedOut = apiError(401, 'UNAUTHENTICATED', 'Bạn cần đăng nhập');
const address = () => screen.getByTestId('address').textContent;

async function signIn() {
  await userEvent.type(await screen.findByLabelText('Mã số hoặc email'), 'SV001');
  await userEvent.type(screen.getByLabelText('Mật khẩu'), 'secret123');
  await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
}

it('shows the server message when login fails and keeps the typed name', async () => {
  mockApi({
    'GET /api/auth/me': signedOut,
    'POST /api/auth/login': apiError(401, 'INVALID_CREDENTIALS', 'Mật khẩu không đúng'),
  });
  renderApp('/login');
  await signIn();
  expect(await screen.findByRole('alert')).toHaveTextContent('Mật khẩu không đúng');
  expect(screen.getByLabelText('Mã số hoặc email')).toHaveValue('SV001');
});

it('says so when the server cannot be reached', async () => {
  const api = mockApi({
    'GET /api/auth/me': signedOut,
    'POST /api/auth/login': () => {
      throw new TypeError('Failed to fetch');
    },
  });
  renderApp('/login');
  await signIn();
  expect(await screen.findByRole('alert')).toHaveTextContent('Không có kết nối');
  expect(api.sent('POST', '/api/auth/login')).toHaveLength(1);
});

it.each([
  [student, '/login', '/student'],
  [lecturer, '/login', '/lecturer'],
  [admin, '/login', '/admin'],
  [student, '/login?next=%2Fstudent%2Fhistory', '/student/history'],
  [student, '/login?next=https%3A%2F%2Fevil.com', '/student'],
  [student, '/login?next=%2Fadmin', '/student'],
])('sends $role from %s to %s', async (user, from, to) => {
  let signedIn = false;
  mockApi({
    'GET /api/auth/me': () => (signedIn ? { user } : signedOut),
    'POST /api/auth/login': () => {
      signedIn = true;
      return { user };
    },
  });
  renderApp(from);
  await signIn();
  await waitFor(() => expect(address()).toBe(to));
});

it('asks a signed-out visitor to log in and remembers where they were going', async () => {
  mockApi({ 'GET /api/auth/me': signedOut });
  renderApp('/student/history?classId=1');
  await waitFor(() => expect(address()).toBe('/login?next=%2Fstudent%2Fhistory%3FclassId%3D1'));
});

it('sends an account that must change its password to that screen, then on', async () => {
  const user = { ...student, mustChangePassword: true };
  const api = mockApi({
    'GET /api/auth/me': { user },
    'POST /api/auth/change-password': { user: student },
  });
  renderApp('/student/history');
  await waitFor(() => expect(address()).toMatch(/^\/change-password/));
  await userEvent.type(await screen.findByLabelText('Mật khẩu hiện tại'), 'old-one');
  await userEvent.type(screen.getByLabelText('Mật khẩu mới'), 'brandnew1');
  await userEvent.type(screen.getByLabelText('Nhập lại mật khẩu mới'), 'different');
  await userEvent.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));
  expect(await screen.findByText('Hai mật khẩu mới không giống nhau')).toBeVisible();
  expect(api.sent('POST', '/api/auth/change-password')).toHaveLength(0);
  await userEvent.clear(screen.getByLabelText('Nhập lại mật khẩu mới'));
  await userEvent.type(screen.getByLabelText('Nhập lại mật khẩu mới'), 'brandnew1');
  await userEvent.click(screen.getByRole('button', { name: 'Đổi mật khẩu' }));
  await waitFor(() => expect(address()).toBe('/student/history'));
});

it('lets someone leave the forced password screen', async () => {
  let signedIn = true;
  const user = { ...student, mustChangePassword: true };
  mockApi({
    'GET /api/auth/me': () => (signedIn ? { user } : signedOut),
    'POST /api/auth/logout': () => {
      signedIn = false;
      return { status: 204, body: null };
    },
  });
  renderApp('/student');
  await userEvent.click(await screen.findByRole('button', { name: 'Đăng xuất' }));
  await waitFor(() => expect(address()).toBe('/login'));
});

describe('a login that ends while a page is open', () => {
  afterEach(() => focusManager.setFocused(undefined));
  const records = {
    meeting: { id: 'b1', startAt: '2026-12-23T00:00:00Z', endAt: '2026-12-23T02:00:00Z' },
    class: { id: 'c1', code: 'INT2211 01' },
    subject: { name: 'Cơ sở dữ liệu' },
    session: { id: 'p1', status: 'closed' },
    students: [],
  };
  const today = {
    id: 'b1',
    startAt: '2026-12-23T00:00:00Z',
    endAt: '2026-12-23T02:00:00Z',
    room: 'A1',
    status: 'scheduled',
    class: { id: 'c1', code: 'INT2211 01' },
    subject: { name: 'Cơ sở dữ liệu' },
    session: { id: 'p1', status: 'closed' },
    studentCount: 1,
    attended: 0,
  };
  it.each([
    ['/student', student, 'Hôm nay', 'GET /api/meetings', { items: [] }],
    [
      '/lecturer',
      lecturer,
      'Xem kết quả',
      'GET /api/reports/lecturer-home',
      { today: [today], withoutAttendance: [], atRisk: [] },
    ],
    [
      '/lecturer/meetings/b1/records',
      lecturer,
      'Kết quả điểm danh',
      'GET /api/notifications',
      { items: [], unread: 0 },
    ],
    [
      '/admin/users',
      admin,
      'Đặt lại mật khẩu ADMIN',
      'GET /api/users',
      { items: [admin], total: 1 },
    ],
  ])('%s goes to the login page', async (path, user, sign, address, body) => {
    let valid = true;
    mockApi({
      'GET /api/auth/me': () => (valid ? { user } : signedOut),
      'GET /api/meetings/b1/records': records,
      [address]: () => (valid ? body : signedOut),
    });
    renderApp(path);
    await waitFor(() =>
      expect(screen.queryByText(sign) ?? screen.queryByLabelText(sign)).not.toBeNull(),
    );
    valid = false;
    // Coming back to the tab asks the server again.
    act(() => {
      focusManager.setFocused(false);
      focusManager.setFocused(true);
    });
    expect(await screen.findByRole('heading', { name: 'Đăng nhập' })).toBeVisible();
  });
});
