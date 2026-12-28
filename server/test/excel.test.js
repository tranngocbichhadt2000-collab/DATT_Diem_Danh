import ExcelJS from 'exceljs';
import { expect, it } from 'vitest';
import { CellError, readRows, writeWorkbook } from '../src/lib/excel.js';

const COLUMNS = [
  { key: 'code', header: 'Mã lớp', type: 'text' },
  { key: 'day', header: 'Thứ', type: 'weekday' },
  { key: 'start', header: 'Giờ bắt đầu', type: 'time' },
  { key: 'from', header: 'Ngày bắt đầu', type: 'date' },
];

async function sheet(rows, headers = COLUMNS.map((column) => column.header)) {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Sheet1');
  worksheet.addRow(headers);
  rows.forEach((row) => worksheet.addRow(row));
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

it('reads numeric codes, Excel time and date cells, and skips blank rows', async () => {
  const time = new Date(Date.UTC(1899, 11, 30, 7, 0));
  const date = new Date(Date.UTC(2027, 0, 4));
  const buffer = await sheet([
    [20210001, 2, time, date],
    [],
    [' abc ', 'Thứ 7', '13:05', '04/01/2027'],
    [{ richText: [{ text: 'A' }, { text: 'B' }] }, 'CN', 0.5, '4/1/2027'],
    ['', '  ', null, ''],
  ]);
  expect(await readRows(buffer, COLUMNS)).toEqual([
    { rowNumber: 2, values: { code: '20210001', day: 1, start: '07:00', from: '2027-01-04' } },
    { rowNumber: 4, values: { code: 'abc', day: 6, start: '13:05', from: '2027-01-04' } },
    { rowNumber: 5, values: { code: 'AB', day: 0, start: '12:00', from: '2027-01-04' } },
  ]);
});

it('keeps the leading zeros a number is shown with, and refuses what it cannot be sure of', async () => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet('Sheet1');
  worksheet.addRow(['Mã lớp']);
  const cells = [
    [123, '000000'],
    [1234567, '000000'],
    ['000123', '@'],
    [123, '0'],
    [123, 'General'],
    [1, '"SV"000'],
    [1234567890123456, 'General'],
    [new Date(Date.UTC(2027, 0, 4)), 'dd/mm/yyyy'],
  ];
  cells.forEach(([value, numFmt]) => {
    worksheet.addRow([value]).getCell(1).numFmt = numFmt;
  });
  const rows = await readRows(Buffer.from(await workbook.xlsx.writeBuffer()), [COLUMNS[0]]);
  const codes = rows.map(({ values }) => values.code);
  expect(codes.slice(0, 5)).toEqual(['000123', '1234567', '000123', '123', '123']);
  for (const refused of codes.slice(5)) {
    expect(refused).toBeInstanceOf(CellError);
    expect(refused.message).toContain('Text');
  }
});

it('finds columns by name in any order, ignoring case and accents', async () => {
  const buffer = await sheet(
    [['04/01/2027', '07:00', 3, 'X']],
    ['NGÀY BẮT ĐẦU', 'gio bat dau', 'Thứ', ' Mã lớp '],
  );
  expect((await readRows(buffer, COLUMNS))[0].values).toEqual({
    code: 'X',
    day: 2,
    start: '07:00',
    from: '2027-01-04',
  });
});

it('returns bad cells as errors instead of throwing', async () => {
  const [row] = await readRows(await sheet([['', 'Thứ 9', '25:00', '31/02/2027']]), COLUMNS);
  for (const value of Object.values(row.values)) expect(value).toBeInstanceOf(CellError);
  expect(row.values.start.message).toContain('Giờ bắt đầu');
});

it('names a missing column and refuses files that are not workbooks', async () => {
  await expect(readRows(await sheet([], ['Mã lớp', 'Thứ']), COLUMNS)).rejects.toMatchObject({
    status: 400,
    message: expect.stringContaining('Giờ bắt đầu'),
  });
  await expect(readRows(Buffer.from('hello'), COLUMNS)).rejects.toMatchObject({ status: 400 });
});

it('writes text that looks like a formula as plain text', async () => {
  const buffer = await writeWorkbook({
    sheetName: 'A',
    columns: [{ key: 'name', header: 'Tên' }],
    rows: [{ name: '=1+1' }],
  });
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer);
  expect(workbook.worksheets[0].getCell('A2').value).toBe('=1+1');
});
