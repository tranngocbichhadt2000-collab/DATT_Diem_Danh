const TIME_ZONE = 'Asia/Ho_Chi_Minh';
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

const date = new Intl.DateTimeFormat('vi-VN', {
  timeZone: TIME_ZONE,
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});
const time = new Intl.DateTimeFormat('vi-VN', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});
const percent = new Intl.NumberFormat('vi-VN', { style: 'percent', maximumFractionDigits: 1 });
const WEEKDAYS = ['Chủ Nhật', 'Thứ Hai', 'Thứ Ba', 'Thứ Tư', 'Thứ Năm', 'Thứ Sáu', 'Thứ Bảy'];

const inVietnam = (value) => new Date(new Date(value).getTime() + VN_OFFSET_MS);

export const formatDate = (value) => date.format(new Date(value));
export const formatShortDate = (value) => formatDate(value).slice(0, 5);
export const formatTime = (value) => time.format(new Date(value));
export const formatDateTime = (value) => `${formatTime(value)} ${formatDate(value)}`;
export const formatTimeRange = (start, end) => `${formatTime(start)}–${formatTime(end)}`;
export const formatPercent = (rate) => percent.format(rate);
export const formatRate = (rate) => (rate === null ? 'Chưa có' : formatPercent(rate));
export const weekdayLabel = (value) => WEEKDAYS[inVietnam(value).getUTCDay()];

// Vietnam calendar dates as "YYYY-MM-DD", the form the API and date inputs use.
export const toDateInput = (value) => inVietnam(value).toISOString().slice(0, 10);
export const todayInput = () => toDateInput(Date.now());
// A date from the address bar can be anything.
export const dateOrToday = (text) =>
  /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(Date.parse(text)) ? text : todayInput();
export const addDays = (dateInput, days) =>
  new Date(Date.parse(`${dateInput}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
export const startOfWeek = (dateInput) => {
  const weekday = new Date(`${dateInput}T00:00:00Z`).getUTCDay();
  return addDays(dateInput, -((weekday + 6) % 7));
};
export const fromInputs = (dateInput, timeInput) => `${dateInput}T${timeInput}:00+07:00`;

export const STATUS_LABELS = {
  present: 'Có mặt',
  late: 'Muộn',
  absent: 'Vắng',
  excused: 'Có phép',
};
export const METHOD_LABELS = { qr: 'Quét QR', code: 'Nhập mã', manual: 'Nhập tay' };
export const ROLE_LABELS = { student: 'Sinh viên', lecturer: 'Giảng viên', admin: 'Admin' };
export const LEVEL_LABELS = { ok: 'Bình thường', warning: 'Cảnh báo', exceeded: 'Vượt ngưỡng' };
