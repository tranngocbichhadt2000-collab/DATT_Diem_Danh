import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { apiError, lecturer, mockApi, renderApp } from './helpers.jsx';

const row = (n, status, version, extra) => ({
  student: { id: `s${n}`, code: `SV00${n}`, fullName: `Sinh viên ${n}`, adminClass: 'K68' },
  status,
  method: version ? 'qr' : null,
  checkedAt: null,
  note: '',
  version,
  history: [],
  ...extra,
});
const page = (students, extra) => ({
  meeting: {
    id: 'b1',
    startAt: '2026-12-23T00:00:00.000Z',
    endAt: '2026-12-23T02:00:00.000Z',
    room: 'A2-301',
    status: 'scheduled',
  },
  class: { id: 'c1', code: 'INT2211 01' },
  subject: { code: 'INT2211', name: 'Cơ sở dữ liệu' },
  lecturer: { fullName: 'Nguyễn Thu Hà' },
  session: { id: 'p1', status: 'closed' },
  students,
  ...extra,
});
const base = { 'GET /api/auth/me': { user: lecturer } };
const PATH = '/api/meetings/b1/records';
const open = () => renderApp('/lecturer/meetings/b1/records');
const pick = async (name, status) => {
  const group = await screen.findByRole('radiogroup', { name: `Kết quả của ${name}` });
  await userEvent.click(within(group).getByRole('radio', { name: status }));
};

it('sends only changed rows when saving edits', async () => {
  const rows = [row(1, 'present', 1), row(2, 'absent', 0), row(3, 'late', 2)];
  const saved = [row(1, 'present', 1), row(2, 'excused', 1), row(3, 'late', 2)];
  const api = mockApi({
    ...base,
    [`GET ${PATH}`]: page(rows),
    [`PUT ${PATH}`]: page(saved),
  });
  open();
  await pick('Sinh viên 1', 'Vắng');
  await pick('Sinh viên 1', 'Có mặt'); // back to how it was
  await pick('Sinh viên 2', 'Có phép');
  await userEvent.type(screen.getByLabelText('Ghi chú cho Sinh viên 2'), 'Ốm');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu 1 thay đổi' }));
  await waitFor(() =>
    expect(api.sent('PUT', PATH)[0]?.body).toEqual({
      entries: [{ studentId: 's2', from: 'absent', status: 'excused', note: 'Ốm', version: 0 }],
    }),
  );
  // jsdom cannot open popovers, so it counts the message as hidden.
  expect(await screen.findByText('Đã lưu kết quả')).toBeInTheDocument();
});

it("shows who changed what when a save is refused, and keeps the lecturer's choices", async () => {
  const theirs = {
    by: { fullName: 'Thư ký khoa' },
    at: '2026-12-23T03:05:00.000Z',
    from: 'present',
    to: 'late',
    note: '',
  };
  const newer = page([row(1, 'late', 2, { history: [theirs] }), row(2, 'absent', 0)]);
  let refuse = true;
  const api = mockApi({
    ...base,
    [`GET ${PATH}`]: page([row(1, 'present', 1), row(2, 'absent', 0)]),
    [`PUT ${PATH}`]: () => {
      if (!refuse) return newer;
      refuse = false;
      return apiError(409, 'EDIT_CONFLICT', 'Kết quả vừa được người khác thay đổi', newer);
    },
  });
  open();
  await pick('Sinh viên 1', 'Có phép');
  await pick('Sinh viên 2', 'Muộn');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu 2 thay đổi' }));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Sinh viên 1: Thư ký khoa đổi Có mặt thành Muộn lúc 10:05');
  const group = screen.getByRole('radiogroup', { name: 'Kết quả của Sinh viên 1' });
  expect(within(group).getByRole('radio', { name: 'Có phép' })).toBeChecked();
  await userEvent.click(screen.getByRole('button', { name: 'Lưu 2 thay đổi' }));
  await waitFor(() => expect(api.sent('PUT', PATH)).toHaveLength(2));
  expect(api.sent('PUT', PATH)[1].body.entries[0]).toMatchObject({ studentId: 's1', version: 2 });
});

it('asks for every student when making up a missed session', async () => {
  const api = mockApi({
    ...base,
    [`GET ${PATH}`]: page([row(1, null, 0), row(2, null, 0)], { session: null }),
    [`PUT ${PATH}`]: page([row(1, 'present', 1), row(2, 'absent', 1)]),
  });
  open();
  const save = await screen.findByRole('button', { name: 'Lưu điểm danh bù' });
  await pick('Sinh viên 1', 'Có mặt');
  expect(save).toBeDisabled();
  await userEvent.click(screen.getByRole('button', { name: 'Tất cả có mặt' }));
  await pick('Sinh viên 2', 'Vắng');
  await userEvent.click(save);
  await waitFor(() =>
    expect(api.sent('PUT', PATH)[0]?.body.entries.map(({ status }) => status)).toEqual([
      'present',
      'absent',
    ]),
  );
});

it('does not bring back a choice that was undone before a conflict', async () => {
  const newer = page([row(1, 'late', 2), row(2, 'late', 1)]);
  const api = mockApi({
    ...base,
    [`GET ${PATH}`]: page([row(1, 'present', 1), row(2, 'absent', 0)]),
    [`PUT ${PATH}`]: apiError(409, 'EDIT_CONFLICT', 'x', newer),
  });
  open();
  await pick('Sinh viên 1', 'Vắng');
  await pick('Sinh viên 1', 'Có mặt');
  await pick('Sinh viên 2', 'Có phép');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu 1 thay đổi' }));
  await screen.findByRole('alert');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu 1 thay đổi' }));
  await waitFor(() => expect(api.sent('PUT', PATH)).toHaveLength(2));
  expect(api.sent('PUT', PATH)[1].body.entries.map(({ studentId }) => studentId)).toEqual(['s2']);
});

it('asks before leaving with unsaved choices', async () => {
  mockApi({
    ...base,
    [`GET ${PATH}`]: page([row(1, 'present', 1)]),
    'GET /api/reports/classes/c1': {
      class: { id: 'c1', code: 'INT2211 01', semester: 'HK1', subject: { name: 'Cơ sở dữ liệu' } },
      totalMeetings: 0,
      byMeeting: [],
      students: [],
    },
  });
  open();
  await pick('Sinh viên 1', 'Vắng');
  const address = () => screen.getByTestId('address').textContent;
  const back = screen.getByRole('link', { name: 'INT2211 01' });
  await userEvent.click(back);
  await userEvent.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Hủy' }),
  );
  expect(address()).toBe('/lecturer/meetings/b1/records');
  expect(screen.getByRole('radio', { name: 'Vắng' })).toBeChecked();
  await userEvent.click(back);
  await userEvent.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Rời trang' }),
  );
  await waitFor(() => expect(address()).toBe('/lecturer/classes/c1?tab=meetings'));
});

it('takes no further choices while saving', async () => {
  let finish;
  mockApi({
    ...base,
    [`GET ${PATH}`]: page([row(1, 'present', 1)]),
    [`PUT ${PATH}`]: () => new Promise((resolve) => (finish = resolve)),
  });
  open();
  await pick('Sinh viên 1', 'Vắng');
  await userEvent.click(screen.getByRole('button', { name: 'Lưu 1 thay đổi' }));
  await waitFor(() => expect(screen.getByRole('radio', { name: 'Muộn' })).toBeDisabled());
  finish(page([row(1, 'absent', 2)]));
  await waitFor(() => expect(screen.getByRole('radio', { name: 'Muộn' })).toBeEnabled());
});

it('asks before logging out with unsaved choices', async () => {
  let signedIn = true;
  const api = mockApi({
    'GET /api/auth/me': () =>
      signedIn ? { user: lecturer } : apiError(401, 'UNAUTHENTICATED', 'Bạn cần đăng nhập'),
    'POST /api/auth/logout': () => {
      signedIn = false;
      return { status: 204, body: null };
    },
    [`GET ${PATH}`]: page([row(1, 'present', 1)]),
  });
  open();
  await pick('Sinh viên 1', 'Vắng');
  const logout = screen.getByRole('button', { name: 'Đăng xuất' });
  await userEvent.click(logout);
  await userEvent.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Hủy' }),
  );
  expect(api.sent('POST', '/api/auth/logout')).toHaveLength(0);
  expect(screen.getByRole('radio', { name: 'Vắng' })).toBeChecked();
  await userEvent.click(logout);
  await userEvent.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Rời trang' }),
  );
  await waitFor(() => expect(screen.getByTestId('address')).toHaveTextContent(/^\/login$/));
  expect(api.sent('POST', '/api/auth/logout')).toHaveLength(1);
});

it("reopens attendance from today's results, but not with unsaved choices", async () => {
  const today = page([row(1, 'present', 1)]);
  today.meeting = { ...today.meeting, startAt: new Date().toISOString(), endAt: '2099-01-01' };
  const api = mockApi({
    ...base,
    [`GET ${PATH}`]: today,
    'POST /api/sessions/p1/reopen': { session: { id: 'p1', status: 'open' } },
  });
  open();
  const reopen = await screen.findByRole('button', { name: 'Mở lại điểm danh' });
  await pick('Sinh viên 1', 'Vắng');
  expect(reopen).toBeDisabled();
  await pick('Sinh viên 1', 'Có mặt');
  await userEvent.click(reopen);
  await userEvent.click(
    within(await screen.findByRole('dialog')).getByRole('button', { name: 'Mở lại' }),
  );
  await waitFor(() =>
    expect(screen.getByTestId('address')).toHaveTextContent('/lecturer/sessions/p1'),
  );
  expect(api.sent('POST', '/api/sessions/p1/reopen')).toHaveLength(1);
});

it("offers no reopening for another day's results", async () => {
  mockApi({
    ...base,
    [`GET ${PATH}`]: page([row(1, 'present', 1)], {
      meeting: {
        id: 'b1',
        startAt: '2020-01-01T00:00:00Z',
        endAt: '2020-01-01T02:00:00Z',
        room: 'A1',
        status: 'scheduled',
      },
    }),
  });
  open();
  await screen.findByRole('radiogroup');
  expect(screen.queryByRole('button', { name: 'Mở lại điểm danh' })).toBeNull();
});

it('names the students someone else marked absent meanwhile, which leaves no version', async () => {
  const theirs = page([row(1, 'absent', 0), row(2, 'present', 1)]);
  const api = mockApi({
    ...base,
    [`GET ${PATH}`]: page([row(1, null, 0), row(2, null, 0)], { session: null }),
    [`PUT ${PATH}`]: apiError(409, 'EDIT_CONFLICT', 'x', theirs),
  });
  open();
  await userEvent.click(await screen.findByRole('button', { name: 'Tất cả có mặt' }));
  await userEvent.click(screen.getByRole('button', { name: 'Lưu điểm danh bù' }));
  const alert = await screen.findByRole('alert');
  expect(alert).toHaveTextContent('Sinh viên 1: kết quả mới là Vắng');
  expect(api.sent('PUT', PATH)[0].body.entries[0]).toMatchObject({ from: null });
  expect(screen.getByRole('button', { name: 'Lưu 1 thay đổi' })).toBeEnabled();
});

it('finds a student by name without accents or by code, and still saves everyone', async () => {
  const people = [row(1, null, 0), row(2, null, 0)];
  people[0].student.fullName = 'Nguyễn Đức Đạt';
  const api = mockApi({
    ...base,
    [`GET ${PATH}`]: page(people, { session: null }),
    [`PUT ${PATH}`]: page([row(1, 'present', 1), row(2, 'present', 1)]),
  });
  open();
  const search = await screen.findByRole('searchbox');
  await userEvent.type(search, 'duc dat');
  expect(screen.getAllByRole('radiogroup')).toHaveLength(1);
  expect(screen.getByText('Nguyễn Đức Đạt')).toBeVisible();
  await userEvent.clear(search);
  await userEvent.type(search, 'sv002');
  expect(screen.getByText('Sinh viên 2')).toBeVisible();
  expect(screen.queryByText('Nguyễn Đức Đạt')).toBeNull();
  await userEvent.type(search, 'x');
  expect(screen.getByText('Không có sinh viên nào khớp')).toBeVisible();
  await userEvent.click(screen.getByRole('button', { name: 'Tất cả có mặt' }));
  await userEvent.click(screen.getByRole('button', { name: 'Lưu điểm danh bù' }));
  await waitFor(() => expect(api.sent('PUT', PATH)[0]?.body.entries).toHaveLength(2));
});
