import request from 'supertest';
import { beforeEach, expect, it } from 'vitest';
import { readRows, writeWorkbook } from '../src/lib/excel.js';
import { User } from '../src/models/User.js';
import { buildApp, loginAs, makeUser, useDatabase } from './helpers.js';

useDatabase();

let app, admin;
beforeEach(async () => {
  app = buildApp();
  admin = await loginAs(app, await makeUser({ code: 'ADMIN', role: 'admin' }));
});

const HEADERS = ['Mã số', 'Họ tên', 'Email', 'Vai trò', 'Lớp hành chính'];
const file = (...rows) =>
  writeWorkbook({
    sheetName: 'A',
    columns: HEADERS.map((header) => ({ key: header, header })),
    rows: rows.map((row) => Object.fromEntries(row.map((value, i) => [HEADERS[i], value]))),
  });
const send = (step, buffer) =>
  admin.post(`/api/users/import/${step}`).attach('file', buffer, 'users.xlsx');

it('creates accounts with first passwords that work once', async () => {
  const buffer = await file(
    [20210001, 'Lê Bảo', 'bao@example.com', 'Sinh viên', 'CNTT1'],
    ['GV010', 'Đỗ Hạnh', 'hanh@example.com', 'giảng viên', ''],
  );
  expect((await send('preview', buffer)).body).toMatchObject({ canConfirm: true, toCreate: 2 });
  expect(await User.countDocuments()).toBe(1);
  const { body } = await send('confirm', buffer);
  expect(body.createdCount).toBe(2);
  const rows = await readRows(Buffer.from(body.passwordFile, 'base64'), [
    { key: 'code', header: 'Mã số', type: 'text' },
    { key: 'password', header: 'Mật khẩu lần đầu', type: 'text' },
  ]);
  expect(rows.map(({ values }) => values.code)).toEqual(['20210001', 'GV010']);
  const login = await request(app)
    .post('/api/auth/login')
    .send({ identifier: '20210001', password: rows[0].values.password });
  expect(login.body.user).toMatchObject({ role: 'student', mustChangePassword: true });
  expect((await User.findOne({ code: 'GV010' })).role).toBe('lecturer');
  expect((await admin.get('/api/users').query({ search: 'do hanh' })).body.total).toBe(1);
});

it('rejects Admin rows and reports duplicates in the file and in the database', async () => {
  await makeUser({ code: 'SV001', email: 'taken@example.com' });
  const buffer = await file(
    ['BOSS', 'A', 'a@example.com', 'Admin', ''],
    ['sv001', 'B', 'b@example.com', 'Sinh viên', ''],
    ['SV002', 'C', 'TAKEN@example.com', 'Sinh viên', ''],
    ['SV003', 'D', 'd@example.com', 'Sinh viên', ''],
    ['sv003', 'E', 'e@example.com', 'Sinh viên', ''],
    ['SV004', '', 'not-an-email', 'Sinh viên', ''],
    ['SV005', 'G', 'g@example.com', 'Sinh viên', ''],
  );
  const { body } = await send('preview', buffer);
  expect(body.canConfirm).toBe(false);
  const bad = body.rows.filter(({ errors }) => errors.length).map(({ rowNumber }) => rowNumber);
  expect(bad).toEqual([2, 3, 4, 5, 6, 7]);
  expect((await send('confirm', buffer)).status).toBe(409);
  expect(await User.countDocuments()).toBe(2);
});

it('limits a file to 300 accounts', async () => {
  const rows = Array.from({ length: 301 }, (_, i) => [`S${i}`, 'A', `s${i}@x.vn`, 'Sinh viên', '']);
  expect((await send('preview', await file(...rows))).body.error.code).toBe('IMPORT_TOO_LARGE');
});
