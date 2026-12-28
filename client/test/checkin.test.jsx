import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { parseCheckinLink } from '../src/lib/checkinUrl.js';
import { apiError, mockApi, renderApp, student } from './helpers.jsx';

const SESSION = '6b2b339899c73892e46b8c6a';
const LINK = `/checkin?s=${SESSION}&t=token-1`;
const me = { 'GET /api/auth/me': { user: student } };
const done = {
  status: 'present',
  checkedAt: '2026-12-23T00:03:00.000Z',
  alreadyCheckedIn: false,
  className: 'INT2211 01',
  subjectName: 'Cơ sở dữ liệu',
};
const POST = 'POST /api/checkin';
const sent = (api) => api.sent('POST', '/api/checkin').map(({ body }) => body);
const typeCode = async (code) => {
  await userEvent.type(await screen.findByLabelText('Mã 6 chữ số'), code);
  await userEvent.click(screen.getByRole('button', { name: 'Điểm danh' }));
};

it('checks in once when opened from a QR link', async () => {
  const api = mockApi({ ...me, [POST]: done });
  renderApp(LINK);
  expect(await screen.findByRole('heading', { name: 'Điểm danh thành công' })).toBeVisible();
  expect(screen.getByText('Cơ sở dữ liệu')).toBeVisible();
  expect(screen.getByText(/07:03/)).toBeVisible();
  expect(screen.getByRole('link', { name: 'Xem lịch sử' })).toHaveAttribute(
    'href',
    '/student/history',
  );
  expect(sent(api)).toEqual([{ sessionId: SESSION, token: 'token-1' }]);
});

it('goes to login and back when signed out', async () => {
  const api = mockApi({
    'GET /api/auth/me': apiError(401, 'UNAUTHENTICATED', 'Hãy đăng nhập'),
    'POST /api/auth/login': { user: student },
    [POST]: done,
  });
  renderApp(LINK);
  await userEvent.type(await screen.findByLabelText('Mã số hoặc email'), 'SV001');
  expect(sent(api)).toEqual([]);
  await userEvent.type(screen.getByLabelText('Mật khẩu'), '123456');
  await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
  expect(await screen.findByRole('heading', { name: 'Điểm danh thành công' })).toBeVisible();
  expect(sent(api)).toHaveLength(1);
});

it('asks to scan again when the code ran out while signing in', async () => {
  mockApi({
    'GET /api/auth/me': apiError(401, 'UNAUTHENTICATED', 'Hãy đăng nhập'),
    'POST /api/auth/login': { user: student },
    [POST]: apiError(400, 'CODE_INVALID', 'x'),
  });
  renderApp(LINK);
  await userEvent.type(await screen.findByLabelText('Mã số hoặc email'), 'SV001');
  await userEvent.type(screen.getByLabelText('Mật khẩu'), '123456');
  await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
  expect(await screen.findByRole('heading', { name: 'Bạn đã đăng nhập' })).toBeVisible();
});

it('explains an expired code and offers scanning again or typing a code', async () => {
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: () => {} }, clipboard: {} });
  let answer = apiError(400, 'CODE_INVALID', 'x');
  const api = mockApi({ ...me, [POST]: () => answer });
  renderApp(LINK);
  expect(await screen.findByRole('heading', { name: 'Mã không đúng hoặc đã đổi' })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Quét mã QR' })).toBeVisible();
  answer = done;
  await typeCode('123456');
  expect(await screen.findByRole('heading', { name: 'Điểm danh thành công' })).toBeVisible();
  expect(sent(api).at(-1)).toEqual({ code: '123456' });
});

describe('outcomes', () => {
  const failures = {
    CODE_AMBIGUOUS: 'Hãy quét QR để chọn đúng lớp',
    NOT_ENROLLED: 'Bạn không có tên trong lớp này',
    SESSION_CLOSED: 'Phiên điểm danh đã đóng',
    DEVICE_USED: 'Thiết bị này đã điểm danh cho sinh viên khác',
    TOO_MANY_ATTEMPTS: 'Bạn đã nhập sai quá nhiều lần',
  };
  it.each(Object.entries(failures))('%s has its own message', async (code, title) => {
    mockApi({ ...me, [POST]: apiError(400, code, 'x') });
    renderApp(LINK);
    expect(await screen.findByRole('heading', { name: title })).toBeVisible();
  });

  it.each([
    ['late', false, 'Đã điểm danh, tính muộn'],
    ['present', true, 'Bạn đã điểm danh lúc 07:03'],
    ['absent', true, 'Giảng viên đã ghi bạn: Vắng'],
  ])('%s, done before: %s', async (status, alreadyCheckedIn, title) => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-23T03:00:00.000Z') });
    const checkedAt = status === 'absent' ? null : done.checkedAt;
    mockApi({ ...me, [POST]: { ...done, status, checkedAt, alreadyCheckedIn } });
    renderApp(LINK);
    expect(await screen.findByRole('heading', { name: title })).toBeVisible();
  });

  it('does not claim to know the result after a server error', async () => {
    mockApi({ ...me, [POST]: apiError(500, 'INTERNAL', 'Hệ thống gặp lỗi') });
    renderApp(LINK);
    expect(await screen.findByRole('heading', { name: 'Chưa nhận được kết quả' })).toBeVisible();
  });

  it('sends the same code again after the connection was lost', async () => {
    let online = false;
    const api = mockApi({
      ...me,
      [POST]: () => (online ? done : Promise.reject(new TypeError('Failed to fetch'))),
    });
    renderApp(LINK);
    expect(await screen.findByRole('heading', { name: 'Chưa nhận được kết quả' })).toBeVisible();
    // The server may have saved it: only the answer is known to be missing.
    expect(screen.queryByText(/chưa được điểm danh/i)).toBeNull();
    expect(screen.getByRole('link', { name: 'Xem lịch sử' })).toBeVisible();
    online = true;
    await userEvent.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByRole('heading', { name: 'Điểm danh thành công' })).toBeVisible();
    expect(sent(api)[1]).toEqual({ sessionId: SESSION, token: 'token-1' });
  });
});

it('says the day of a check-in that was not today', async () => {
  const checkedAt = '2026-12-01T00:03:00.000Z';
  mockApi({ ...me, [POST]: { ...done, checkedAt, alreadyCheckedIn: true } });
  renderApp(LINK);
  const title = 'Bạn đã điểm danh lúc 07:03 01/12/2026';
  expect(await screen.findByRole('heading', { name: title })).toBeVisible();
});

it('accepts a pasted code with spaces', async () => {
  const api = mockApi({ ...me, [POST]: done });
  renderApp('/checkin');
  await userEvent.click(await screen.findByLabelText('Mã 6 chữ số'));
  await userEvent.paste(' 123 456 ');
  await userEvent.click(screen.getByRole('button', { name: 'Điểm danh' }));
  await waitFor(() => expect(sent(api)).toEqual([{ code: '123456' }]));
});

it('does not send an incomplete code', async () => {
  const api = mockApi({ ...me, [POST]: done });
  renderApp('/checkin');
  await typeCode('123');
  expect(await screen.findByText('Hãy nhập đủ 6 chữ số')).toBeVisible();
  expect(sent(api)).toEqual([]);
});

it('hides the scan button without camera support', async () => {
  mockApi(me);
  renderApp('/checkin');
  expect(await screen.findByLabelText('Mã 6 chữ số')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Quét mã QR' })).toBeNull();
});

it('reads only our own parameters from a scanned link', () => {
  const token = { sessionId: SESSION, token: 'a_b-c' };
  expect(parseCheckinLink(`http://192.168.1.5:4000/checkin?s=${SESSION}&t=a_b-c`)).toEqual(token);
  expect(parseCheckinLink('https://evil.com/other')).toBeNull();
  expect(parseCheckinLink(`http://x.vn/checkin?s=${SESSION}`)).toBeNull();
  expect(parseCheckinLink('http://x.vn/checkin?s=nope&t=1')).toBeNull();
  expect(parseCheckinLink('WIFI:S:quan-cafe;;')).toBeNull();
});

it('starts over when the check-in tab is tapped after a result', async () => {
  mockApi({ ...me, [POST]: apiError(409, 'SESSION_CLOSED', 'x') });
  renderApp('/checkin');
  await typeCode('123456');
  expect(await screen.findByRole('heading', { name: 'Phiên điểm danh đã đóng' })).toBeVisible();
  await userEvent.click(screen.getByRole('link', { name: 'Điểm danh' }));
  await waitFor(() =>
    expect(screen.queryByRole('heading', { name: 'Phiên điểm danh đã đóng' })).toBeNull(),
  );
  expect(screen.getByLabelText('Mã 6 chữ số')).toHaveValue('');
});
