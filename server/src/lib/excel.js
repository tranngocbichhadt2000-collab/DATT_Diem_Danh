import ExcelJS from 'exceljs';
import { Unzip, UnzipInflate } from 'fflate';
import { AppError } from './errors.js';
import { normalizeSearch } from './text.js';

const MAX_UNCOMPRESSED_BYTES = 50 * 1024 * 1024;
const PIECE_BYTES = 16 * 1024;

export class CellError {
  constructor(message) {
    this.message = message;
  }
}

export const tooLarge = (message) => new AppError(400, 'IMPORT_TOO_LARGE', message);

// Unpacks piece by piece and only counts, because the sizes written in the file can be false.
function checkUncompressedSize(buffer) {
  let total = 0;
  const unzip = new Unzip((entry) => {
    entry.ondata = (error, chunk) => {
      if (error) throw error;
      total += chunk.length;
      if (total > MAX_UNCOMPRESSED_BYTES) throw tooLarge('Nội dung file Excel vượt quá 50 MB');
    };
    entry.start();
  });
  unzip.register(UnzipInflate);
  try {
    for (let at = 0; at < buffer.length; at += PIECE_BYTES) {
      unzip.push(buffer.subarray(at, at + PIECE_BYTES), at + PIECE_BYTES >= buffer.length);
    }
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(400, 'INVALID_FILE', 'Tệp không phải là file Excel .xlsx');
  }
}

// A cell can hold plain values, a formula with its result, a link or formatted text.
function plainValue(value) {
  if (value === null || value === undefined || value instanceof Date) return value ?? '';
  if (typeof value !== 'object') return value;
  if (value.richText) return value.richText.map(({ text }) => text).join('');
  if ('result' in value) return plainValue(value.result);
  if ('text' in value) return plainValue(value.text);
  return '';
}

const pad = (number) => String(number).padStart(2, '0');

// Excel stores a time as a fraction of a day, which can land just under the minute.
function timeFromMinutes(minutes) {
  const rounded = Math.round(minutes) % 1440;
  return `${pad(Math.floor(rounded / 60))}:${pad(rounded % 60)}`;
}

function parseTime(value) {
  if (value instanceof Date) return timeFromMinutes(((value.getTime() / 60000) % 1440) + 1440);
  if (typeof value === 'number') {
    return value >= 0 && value < 1 ? timeFromMinutes(value * 1440) : undefined;
  }
  const match = /^(\d{1,2})[:hH](\d{2})(?::\d{2})?$/.exec(value);
  if (!match || match[1] > 23 || match[2] > 59) return undefined;
  return `${pad(match[1])}:${match[2]}`;
}

function parseDate(value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  const match = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value);
  if (!match) return undefined;
  const iso = `${match[3]}-${pad(match[2])}-${pad(match[1])}`;
  const date = new Date(`${iso}T00:00:00Z`);
  // 31/02 would silently roll over into March.
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(iso) ? iso : undefined;
}

// Monday is 2 in Vietnamese; the result counts from 0 for Sunday, like Date.getUTCDay().
function parseWeekday(value) {
  const text = normalizeSearch(String(value));
  if (text === 'cn' || text === 'chu nhat') return 0;
  const match = /^(?:thu\s*|t)?([2-7])$/.exec(text);
  return match ? Number(match[1]) - 1 : undefined;
}

const PLAIN_FORMAT = /^(general|@|[#,. ]*0)$/i;
// Excel keeps 15 digits of a number and turns the rest into zeros.
const MAX_EXACT = 1e15;

// A code typed as a number can look different from what is stored: 123 shown as 000123.
function parseText(value, format = 'General') {
  if (value instanceof Date) return undefined;
  if (typeof value !== 'number') return String(value).trim() || undefined;
  if (Math.abs(value) >= MAX_EXACT) return undefined;
  if (/^0+$/.test(format)) return String(value).padStart(format.length, '0');
  return PLAIN_FORMAT.test(format) ? String(value) : undefined;
}

const PARSERS = {
  text: parseText,
  time: parseTime,
  date: parseDate,
  weekday: parseWeekday,
};
const HINTS = {
  text: ' (hãy chuyển ô sang dạng Text rồi nhập lại)',
  time: ' (ví dụ 07:00)',
  date: ' (ví dụ 04/01/2027)',
  weekday: ' (từ 2 đến 7, hoặc CN)',
};

function parseCell(cell, { type, header, optional }) {
  const raw = plainValue(cell.value);
  const value = typeof raw === 'string' ? raw.trim() : raw;
  if (value === '') return optional ? '' : new CellError(`Thiếu ${header}`);
  return PARSERS[type](value, cell.numFmt) ?? new CellError(`${header} không đúng${HINTS[type]}`);
}

function findColumns(headerRow, columns) {
  const positions = new Map();
  headerRow.eachCell((cell, position) => {
    positions.set(normalizeSearch(String(plainValue(cell.value))), position);
  });
  const missing = columns.filter(({ header }) => !positions.has(normalizeSearch(header)));
  if (missing.length) {
    const names = missing.map(({ header }) => header).join(', ');
    throw new AppError(400, 'MISSING_COLUMNS', `File thiếu cột: ${names}`);
  }
  return columns.map((column) => ({
    ...column,
    position: positions.get(normalizeSearch(column.header)),
  }));
}

// columns: [{ key, header, type: 'text' | 'time' | 'date' | 'weekday', optional? }]
export async function readRows(buffer, columns, { maxRows = Infinity } = {}) {
  checkUncompressedSize(buffer);
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    throw new AppError(400, 'INVALID_FILE', 'Không đọc được file Excel');
  }
  const [worksheet] = workbook.worksheets;
  if (!worksheet) throw new AppError(400, 'INVALID_FILE', 'File Excel không có trang tính nào');
  const located = findColumns(worksheet.getRow(1), columns);

  const rows = [];
  worksheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const cells = located.map((column) => [column, row.getCell(column.position)]);
    if (cells.every(([, cell]) => String(plainValue(cell.value)).trim() === '')) return;
    rows.push({
      rowNumber,
      values: Object.fromEntries(
        cells.map(([column, cell]) => [column.key, parseCell(cell, column)]),
      ),
    });
  });
  if (rows.length > maxRows) throw tooLarge(`Mỗi file chỉ được tối đa ${maxRows} dòng`);
  return rows;
}

// columns: [{ key, header, width? }]; notes become a second sheet for people to read.
function addSheet(workbook, { sheetName, columns, rows }) {
  const worksheet = workbook.addWorksheet(sheetName, { views: [{ state: 'frozen', ySplit: 1 }] });
  worksheet.columns = columns.map(({ width = 18, ...column }) => ({ ...column, width }));
  worksheet.getRow(1).font = { bold: true };
  worksheet.addRows(rows);
}

// more: further sheets of { sheetName, columns, rows }.
export async function writeWorkbook({ notes = [], more = [], ...first }) {
  const workbook = new ExcelJS.Workbook();
  for (const sheet of [first, ...more]) addSheet(workbook, sheet);
  if (notes.length) {
    const guide = workbook.addWorksheet('Hướng dẫn');
    guide.getColumn(1).width = 90;
    guide.addRows(notes.map((note) => [note]));
  }
  return Buffer.from(await workbook.xlsx.writeBuffer());
}

export const rowErrors = (values) =>
  Object.values(values)
    .filter((value) => value instanceof CellError)
    .map(({ message }) => message);
