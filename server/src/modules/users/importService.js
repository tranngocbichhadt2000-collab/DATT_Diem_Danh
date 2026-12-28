import { withTransaction } from '../../db.js';
import { AppError } from '../../lib/errors.js';
import { readRows, rowErrors, writeWorkbook } from '../../lib/excel.js';
import { normalizeSearch } from '../../lib/text.js';
import { z } from '../../lib/zod.js';
import { User } from '../../models/User.js';
import { hashRandomPassword } from '../auth/service.js';
import { userFields } from './fields.js';
import { randomPassword } from './service.js';

const MAX_ROWS = 300;
const COLUMNS = [
  { key: 'code', header: 'Mã số', type: 'text' },
  { key: 'fullName', header: 'Họ tên', type: 'text' },
  { key: 'email', header: 'Email', type: 'text' },
  { key: 'role', header: 'Vai trò', type: 'text' },
  { key: 'adminClass', header: 'Lớp hành chính', type: 'text', optional: true },
];
const ROLES = { 'sinh vien': 'student', 'giang vien': 'lecturer' };
const rowSchema = z.object(userFields);

export const template = () =>
  writeWorkbook({
    sheetName: 'Tài khoản',
    columns: COLUMNS.map(({ key, header }) => ({ key, header, width: 24, style: { numFmt: '@' } })),
    rows: [],
    notes: [
      'Vai trò: ghi "Sinh viên" hoặc "Giảng viên". Tài khoản Admin phải tạo riêng từng người.',
      'Lớp hành chính chỉ cần cho sinh viên.',
      'Hệ thống tạo mật khẩu ngẫu nhiên và trả về một file để bạn gửi cho từng người.',
    ],
  });

export async function parseUsers(buffer) {
  const rows = await readRows(buffer, COLUMNS, { maxRows: MAX_ROWS });
  if (rows.length === 0) throw new AppError(400, 'IMPORT_EMPTY', 'File chưa có dòng nào');
  return rows.map(({ rowNumber, values }) => {
    const errors = rowErrors(values);
    if (errors.length) {
      return { rowNumber, errors, label: typeof values.code === 'string' ? values.code : '' };
    }
    const parsed = rowSchema.safeParse(values);
    if (!parsed.success) errors.push(...parsed.error.issues.map(({ message }) => message));
    const role = ROLES[normalizeSearch(values.role)];
    if (!role) errors.push('Vai trò phải là Sinh viên hoặc Giảng viên');
    const code = values.code.toUpperCase();
    return {
      rowNumber,
      errors,
      label: code,
      fields: { ...parsed.data, code, email: values.email.toLowerCase(), role },
    };
  });
}

async function markDuplicates(rows, dbSession = null) {
  const valid = rows.filter(({ fields }) => fields);
  const taken = await User.find({
    $or: [
      { code: { $in: valid.map(({ fields }) => fields.code) } },
      { email: { $in: valid.map(({ fields }) => fields.email) } },
    ],
  }).session(dbSession);
  const labels = { code: 'Mã số', email: 'Email' };
  const checked = rows.map((row) => ({ ...row, errors: [...row.errors] }));
  for (const key of ['code', 'email']) {
    const existing = new Set(taken.map((user) => user[key]));
    const inFile = Map.groupBy(
      checked.filter(({ fields }) => fields),
      ({ fields }) => fields[key],
    );
    for (const [value, group] of inFile) {
      for (const { errors } of group) {
        if (existing.has(value)) errors.push(`${labels[key]} đã có trong hệ thống`);
        if (group.length > 1) errors.push(`${labels[key]} bị lặp trong file`);
      }
    }
  }
  return checked;
}

const publicPlan = (rows) => ({
  rows: rows.map(({ rowNumber, errors, label }) => ({ rowNumber, errors, label })),
  canConfirm: rows.every(({ errors }) => errors.length === 0),
  toCreate: rows.filter(({ errors }) => errors.length === 0).length,
});

export const previewUsers = async (rows) => publicPlan(await markDuplicates(rows));

async function assertImportable(rows, dbSession) {
  const plan = publicPlan(await markDuplicates(rows, dbSession));
  if (!plan.canConfirm) {
    throw new AppError(409, 'IMPORT_INVALID', 'File còn lỗi nên chưa nhập được', plan);
  }
}

export async function confirmUsers(rows) {
  // Checked first because hashing hundreds of passwords takes seconds, too long for a transaction.
  await assertImportable(rows);
  const accounts = [];
  for (const { fields } of rows) {
    const password = randomPassword();
    const passwordHash = await hashRandomPassword(password);
    accounts.push({ password, document: { ...fields, passwordHash, mustChangePassword: true } });
  }
  await withTransaction(async (dbSession) => {
    await assertImportable(rows, dbSession);
    await User.insertMany(
      accounts.map(({ document }) => document),
      { session: dbSession },
    );
  });
  const passwordFile = await writeWorkbook({
    sheetName: 'Mật khẩu lần đầu',
    columns: [
      { key: 'code', header: 'Mã số' },
      { key: 'fullName', header: 'Họ tên', width: 28 },
      { key: 'email', header: 'Email', width: 30 },
      { key: 'password', header: 'Mật khẩu lần đầu', width: 22 },
    ],
    rows: accounts.map(({ document, password }) => ({ ...document, password })),
  });
  return { createdCount: accounts.length, passwordFile: passwordFile.toString('base64') };
}
