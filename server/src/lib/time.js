// Vietnam has been UTC+7 without daylight saving since 1975, so a fixed offset is exact.
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
export const DAY_MS = 24 * 60 * 60 * 1000;

export function fromVn(dateString, time = '00:00') {
  return new Date(`${dateString}T${time}:00+07:00`);
}

const shifted = (date) => new Date(date.getTime() + VN_OFFSET_MS).toISOString();

export const vnDateString = (date) => shifted(date).slice(0, 10);
export const vnTimeString = (date) => shifted(date).slice(11, 16);

// The Monday of the Vietnam week a moment falls in.
export function vnWeekStart(date) {
  const day = new Date(`${vnDateString(date)}T00:00:00Z`);
  const sinceMonday = (day.getUTCDay() + 6) % 7;
  return new Date(day.getTime() - sinceMonday * DAY_MS).toISOString().slice(0, 10);
}

export function vnDayRange(date) {
  const start = fromVn(vnDateString(date));
  return { start, end: new Date(start.getTime() + DAY_MS) };
}
