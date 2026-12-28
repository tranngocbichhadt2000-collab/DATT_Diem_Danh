import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { admin, apiError, mockApi, renderApp } from './helpers.jsx';

const meeting = {
  id: 'b1',
  startAt: '2026-12-23T00:00:00.000Z',
  endAt: '2026-12-23T02:00:00.000Z',
  room: 'A2-301',
  status: 'scheduled',
  class: { id: 'c1', code: 'INT2211 01', semester: 'HK1' },
  subject: { code: 'INT2211', name: 'Cơ sở dữ liệu' },
  lecturer: { code: 'GV001', fullName: 'Nguyễn Thu Hà' },
  session: null,
};
const base = {
  'GET /api/auth/me': { user: admin },
  'GET /api/meetings': { items: [meeting] },
};
const file = new File(['x'], 'tkb.xlsx');
const plan = (extra) => ({
  rows: [{ rowNumber: 2, errors: [], label: 'INT2211 01' }],
  canConfirm: true,
  toCreate: 4,
  toReplace: 2,
  classes: [{ code: 'INT2211 01', toCreate: 4, toReplace: 2 }],
  kept: [
    { meetingId: '1', startAt: meeting.startAt, reason: 'past' },
    { meetingId: '2', startAt: meeting.startAt, reason: 'cancelled' },
  ],
  ...extra,
});

async function chooseFile() {
  await userEvent.click(await screen.findByRole('button', { name: 'Nhập từ Excel' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.upload(within(dialog).getByLabelText('Chọn file Excel'), file);
  return dialog;
}

it('shows a week from Monday to Sunday and moves between weeks', async () => {
  const api = mockApi(base);
  renderApp('/admin/timetable?date=2026-12-23');
  expect(await screen.findByText('Cơ sở dữ liệu')).toBeVisible();
  expect(api.sent('GET', '/api/meetings')[0].query).toMatchObject({
    from: '2026-12-21',
    to: '2026-12-27',
  });
  await userEvent.click(screen.getByRole('button', { name: 'Tuần sau' }));
  await waitFor(() =>
    expect(api.sent('GET', '/api/meetings').at(-1).query.from).toBe('2026-12-28'),
  );
});

it('shows the current week when the address holds an impossible date', async () => {
  mockApi(base);
  renderApp('/admin/timetable?date=2026-13-01');
  expect(await screen.findByRole('heading', { name: 'Thời khóa biểu' })).toBeVisible();
  expect(await screen.findByRole('button', { name: 'Tuần sau' })).toBeVisible();
});

it('previews a file, explains what is kept, then imports it', async () => {
  const api = mockApi({
    ...base,
    'POST /api/timetable/preview': plan(),
    'POST /api/timetable/confirm': { created: 4, replaced: 2 },
  });
  renderApp('/admin/timetable');
  const dialog = await chooseFile();
  expect(await within(dialog).findByText('4 buổi mới')).toBeVisible();
  expect(within(dialog).getByText('Thay 2 buổi sắp tới')).toBeVisible();
  expect(within(dialog).getByText(/1 buổi đã qua, 1 buổi đã hủy/)).toBeVisible();
  await userEvent.click(within(dialog).getByRole('button', { name: 'Xác nhận nhập' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  expect(api.sent('POST', '/api/timetable/confirm')).toHaveLength(1);
});

it('lists the rows to fix and blocks the import', async () => {
  mockApi({
    ...base,
    'POST /api/timetable/preview': plan({
      canConfirm: false,
      rows: [
        { rowNumber: 2, errors: [], label: 'INT2211 01' },
        { rowNumber: 3, errors: ['Trùng phòng A1'], label: 'INT3306 01' },
      ],
    }),
  });
  renderApp('/admin/timetable');
  const dialog = await chooseFile();
  expect(await within(dialog).findByText('Trùng phòng A1')).toBeVisible();
  expect(within(dialog).getByText('Dòng 3')).toBeVisible();
  expect(within(dialog).getByRole('button', { name: 'Xác nhận nhập' })).toBeDisabled();
});

it('shows fresh errors when the timetable changed between preview and confirm', async () => {
  mockApi({
    ...base,
    'POST /api/timetable/preview': plan(),
    'POST /api/timetable/confirm': apiError(
      409,
      'IMPORT_INVALID',
      'File còn lỗi nên chưa nhập được',
      plan({ canConfirm: false, rows: [{ rowNumber: 2, errors: ['Trùng phòng B2'], label: 'A' }] }),
    ),
  });
  renderApp('/admin/timetable');
  const dialog = await chooseFile();
  await userEvent.click(await within(dialog).findByRole('button', { name: 'Xác nhận nhập' }));
  expect(await within(dialog).findByText('Trùng phòng B2')).toBeVisible();
});

it('adds a meeting in Vietnam time', async () => {
  const courseClass = { id: 'c1', code: 'INT2211 01', subject: { name: 'Cơ sở dữ liệu' } };
  const api = mockApi({
    ...base,
    'GET /api/classes': { items: [courseClass], total: 1 },
    'POST /api/meetings': { status: 201, body: { meeting } },
  });
  renderApp('/admin/timetable?date=2026-12-23');
  await userEvent.click(await screen.findByRole('button', { name: 'Thêm buổi học' }));
  const dialog = await screen.findByRole('dialog');
  await userEvent.type(within(dialog).getByLabelText('Lớp học phần'), 'int');
  await userEvent.click(await within(dialog).findByRole('button', { name: /INT2211 01/ }));
  await userEvent.clear(within(dialog).getByLabelText('Giờ bắt đầu'));
  await userEvent.type(within(dialog).getByLabelText('Giờ bắt đầu'), '13:00');
  await userEvent.clear(within(dialog).getByLabelText('Giờ kết thúc'));
  await userEvent.type(within(dialog).getByLabelText('Giờ kết thúc'), '15:00');
  await userEvent.type(within(dialog).getByLabelText('Phòng'), 'B1');
  await userEvent.click(within(dialog).getByRole('button', { name: 'Lưu' }));
  await waitFor(() =>
    expect(api.sent('POST', '/api/meetings')[0]?.body).toEqual({
      classId: 'c1',
      startAt: '2026-12-23T13:00:00+07:00',
      endAt: '2026-12-23T15:00:00+07:00',
      room: 'B1',
    }),
  );
});

it('points out classes that would end up with fewer meetings', async () => {
  mockApi({
    ...base,
    'POST /api/timetable/preview': plan({
      toCreate: 7,
      toReplace: 6,
      classes: [
        { code: 'INT2211 01', toCreate: 1, toReplace: 6 },
        { code: 'INT3306 01', toCreate: 6, toReplace: 0 },
      ],
    }),
  });
  renderApp('/admin/timetable');
  const dialog = await chooseFile();
  expect(await within(dialog).findByText('Lịch mới ít buổi hơn lịch cũ')).toBeVisible();
  const row = within(dialog).getByRole('row', { name: /INT2211 01/ });
  expect(row).toHaveTextContent('Bớt 5');
  expect(within(dialog).getByRole('row', { name: /INT3306 01/ })).toHaveTextContent('Thêm 6');
});

it('cannot be closed or given another file while an import is running', async () => {
  let finish;
  mockApi({
    ...base,
    'POST /api/timetable/preview': plan(),
    'POST /api/timetable/confirm': () => new Promise((resolve) => (finish = resolve)),
  });
  renderApp('/admin/timetable');
  const dialog = await chooseFile();
  await userEvent.click(await within(dialog).findByRole('button', { name: 'Xác nhận nhập' }));
  await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Hủy' })).toBeDisabled());
  expect(within(dialog).getByRole('button', { name: 'Đóng' })).toBeDisabled();
  expect(within(dialog).getByLabelText('Chọn file Excel')).toBeDisabled();
  expect(dialog).toHaveAttribute('closedby', 'none');
  fireEvent(dialog, new Event('cancel', { cancelable: true }));
  expect(screen.getByRole('dialog')).toBeVisible();
  finish({ created: 4, replaced: 2 });
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
});
