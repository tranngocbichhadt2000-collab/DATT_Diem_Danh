import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { admin, apiError, lecturer, mockApi, renderApp, student } from './helpers.jsx';

const me = { 'GET /api/auth/me': { user: admin } };
const courseClass = {
  id: 'c1',
  code: 'INT2211 01',
  semester: '2026-2027 HK1',
  studentCount: 1,
  absenceLimitPercent: 20,
  subject: { id: 'm1', code: 'INT2211', name: 'Cơ sở dữ liệu', credits: 3 },
  lecturer,
  students: [student],
};

it('shows the first password once after creating an account', async () => {
  const api = mockApi({
    ...me,
    'GET /api/users': { items: [student], total: 1 },
    'POST /api/users': { status: 201, body: { user: student, initialPassword: 'Abc23xyzKM' } },
  });
  renderApp('/admin/users');
  await userEvent.click(await screen.findByRole('button', { name: 'Thêm tài khoản' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText('Mã số'), 'SV010');
  await userEvent.type(within(dialog).getByLabelText('Họ tên'), 'Lê Bảo');
  await userEvent.type(within(dialog).getByLabelText('Email'), 'bao@example.com');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
  expect(await screen.findByText('Abc23xyzKM')).toBeVisible();
  expect(api.sent('POST', '/api/users')[0].body).toMatchObject({ code: 'SV010', role: 'student' });
});

it('puts a server complaint next to the field it is about', async () => {
  mockApi({
    ...me,
    'GET /api/users': { items: [], total: 0 },
    'POST /api/users': apiError(409, 'DUPLICATE', 'Mã này đã được sử dụng', [
      { field: 'code', message: 'Mã này đã được sử dụng' },
    ]),
  });
  renderApp('/admin/users');
  await userEvent.click(await screen.findByRole('button', { name: 'Thêm tài khoản' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText('Mã số'), 'SV001');
  await userEvent.type(within(dialog).getByLabelText('Họ tên'), 'A');
  await userEvent.type(within(dialog).getByLabelText('Email'), 'a@example.com');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(within(dialog).getByLabelText('Mã số')).toBeInvalid());
});

it('searches from the first page', async () => {
  const api = mockApi({ ...me, 'GET /api/users': { items: [student], total: 45 } });
  renderApp('/admin/users');
  await userEvent.click(await screen.findByRole('button', { name: 'Trang sau' }));
  await waitFor(() => expect(api.sent('GET', '/api/users').at(-1).query.page).toBe('2'));
  await userEvent.type(screen.getByRole('searchbox'), 'anh');
  await waitFor(() =>
    expect(api.sent('GET', '/api/users').at(-1).query).toMatchObject({ search: 'anh', page: '1' }),
  );
});

it('adds pasted student codes and shows what happened to each', async () => {
  const api = mockApi({
    ...me,
    'GET /api/classes/c1': { class: courseClass },
    'POST /api/classes/c1/students': { added: ['SV002'], alreadyIn: ['SV001'], notFound: ['X9'] },
  });
  renderApp('/admin/classes/c1');
  await userEvent.click(await screen.findByRole('button', { name: 'Thêm sinh viên' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText('Dán danh sách mã số'), 'SV001, SV002;X9');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Thêm vào lớp' }));
  expect(await within(dialog).findByText(/Không tìm thấy: X9/)).toBeVisible();
  expect(within(dialog).getByText(/Đã thêm: SV002/)).toBeVisible();
  expect(api.sent('POST', '/api/classes/c1/students')[0].body).toEqual({
    codes: ['SV001', 'SV002', 'X9'],
  });
});

it('adds one student found by name', async () => {
  const found = { ...student, id: 's2', code: 'SV002', fullName: 'Lê Hà' };
  const api = mockApi({
    ...me,
    'GET /api/classes/c1': { class: courseClass },
    'GET /api/users': { items: [found], total: 1 },
    'POST /api/classes/c1/students': { added: ['SV002'], alreadyIn: [], notFound: [] },
  });
  renderApp('/admin/classes/c1');
  await userEvent.click(await screen.findByRole('button', { name: 'Thêm sinh viên' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText('Tìm theo tên hoặc mã số'), 'ha');
  await userEvent.click(await within(dialog).findByRole('button', { name: /Lê Hà/ }));
  await waitFor(() =>
    expect(api.sent('POST', '/api/classes/c1/students')[0].body).toEqual({ codes: ['SV002'] }),
  );
  expect(api.sent('GET', '/api/users').at(-1).query).toMatchObject({
    role: 'student',
    search: 'ha',
  });
});

it('gathers the actions of a row in one menu for phones', async () => {
  const api = mockApi({
    ...me,
    'GET /api/users': { items: [student], total: 1 },
    'PATCH /api/users/s1': { user: { ...student, active: false } },
  });
  renderApp('/admin/users?role=student');
  await userEvent.click(await screen.findByRole('button', { name: 'Thao tác với SV001' }));
  expect(api.sent('GET', '/api/users')[0].query.role).toBe('student');
  const menu = await screen.findByRole('dialog', { name: 'Trần Minh Anh' });
  expect(
    within(menu)
      .getAllByRole('button')
      .map((button) => button.textContent),
  ).toEqual(['', 'Sửa thông tin', 'Đặt lại mật khẩu', 'Khóa tài khoản']);
  await userEvent.click(within(menu).getByRole('button', { name: 'Khóa tài khoản' }));
  const confirm = await screen.findByRole('dialog', { name: 'Khóa tài khoản SV001?' });
  await userEvent.click(within(confirm).getByRole('button', { name: 'Khóa tài khoản' }));
  await waitFor(() =>
    expect(api.sent('PATCH', '/api/users/s1')[0]?.body).toEqual({ active: false }),
  );
});

it('asks before the results of a class move to another semester', async () => {
  const message = 'Lớp này đã có kết quả điểm danh';
  const api = mockApi({
    ...me,
    'GET /api/classes/c1': { class: courseClass },
    'PATCH /api/classes/c1': ({ body }) =>
      body.moveResults
        ? { class: courseClass }
        : apiError(409, 'HAS_RESULTS', message, [{ field: 'moveResults', message }]),
  });
  renderApp('/admin/classes/c1');
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa' }));
  const dialog = await screen.findByRole('dialog');
  expect(within(dialog).queryByRole('checkbox')).toBeNull();
  await userEvent.type(within(dialog).getByLabelText('Học kỳ'), ' phụ');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
  expect(await within(dialog).findByText(message)).toBeVisible();
  await userEvent.click(within(dialog).getByRole('checkbox'));
  await userEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(api.sent('PATCH', '/api/classes/c1').at(-1).body.moveResults).toBe(true);
});

it('says how many students are lost with a class', async () => {
  mockApi({ ...me, 'GET /api/classes/c1': { class: courseClass } });
  renderApp('/admin/classes/c1');
  await userEvent.click(await screen.findByRole('button', { name: 'Xóa lớp' }));
  expect(await screen.findByRole('dialog')).toHaveTextContent('danh sách 1 sinh viên');
});

it('offers only lecturers whose account is in use, and shows why one is refused', async () => {
  const api = mockApi({
    ...me,
    'GET /api/classes/c1': { class: courseClass },
    'GET /api/users': { items: [lecturer], total: 1 },
    'PATCH /api/classes/c1': apiError(400, 'VALIDATION', 'Dữ liệu chưa hợp lệ', [
      { field: 'lecturerId', message: 'Tài khoản giảng viên này đang bị khóa' },
    ]),
  });
  renderApp('/admin/classes/c1');
  await userEvent.click(await screen.findByRole('button', { name: 'Sửa' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.click(within(dialog).getAllByRole('button', { name: 'Đổi' })[1]);
  await userEvent.type(within(dialog).getByLabelText('Giảng viên'), 'gv');
  await userEvent.click(await within(dialog).findByRole('button', { name: /GV001/ }));
  expect(api.sent('GET', '/api/users').at(-1).query).toMatchObject({
    role: 'lecturer',
    active: 'true',
  });
  await userEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
  expect(await within(dialog).findByText('Tài khoản giảng viên này đang bị khóa')).toBeVisible();
});
