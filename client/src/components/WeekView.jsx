import { ChevronLeft, ChevronRight } from 'lucide-react';
import {
  addDays,
  formatShortDate,
  formatTimeRange,
  fromInputs,
  startOfWeek,
  toDateInput,
  todayInput,
  weekdayLabel,
} from '../lib/format.js';
import { Button, IconButton } from './Button.jsx';

const noonOf = (day) => fromInputs(day, '12:00');

export function WeekSwitcher({ date, onChange }) {
  const monday = startOfWeek(date);
  return (
    <div className="flex flex-wrap items-center gap-1">
      <IconButton
        icon={ChevronLeft}
        label="Tuần trước"
        onClick={() => onChange(addDays(date, -7))}
      />
      <span className="min-w-28 text-center sm:min-w-32 font-medium tabular-nums">
        {formatShortDate(noonOf(monday))} – {formatShortDate(noonOf(addDays(monday, 6)))}
      </span>
      <IconButton icon={ChevronRight} label="Tuần sau" onClick={() => onChange(addDays(date, 7))} />
      <Button variant="secondary" size="sm" onClick={() => onChange(todayInput())}>
        Tuần này
      </Button>
    </div>
  );
}

// Seven day columns where there is room for them, otherwise a list of the days with classes.
export function WeekGrid({ date, meetings, renderMeeting }) {
  const monday = startOfWeek(date);
  const today = todayInput();
  const days = Array.from({ length: 7 }, (_, index) => addDays(monday, index));
  return (
    <div className="@container">
      <ol className="grid gap-px overflow-hidden rounded-xl border border-line bg-line @4xl:grid-cols-7">
        {days.map((day) => {
          const items = meetings.filter(({ startAt }) => toDateInput(startAt) === day);
          return (
            <li
              key={day}
              aria-current={day === today ? 'date' : undefined}
              className={`min-w-0 p-2 @4xl:min-h-72 ${day === today ? 'bg-ground' : 'bg-surface'} ${items.length ? '' : '@max-4xl:hidden'}`}
            >
              <p
                className={`mb-2 flex items-baseline justify-between px-1 text-sm ${day === today ? 'font-semibold text-primary' : 'text-muted'}`}
              >
                {weekdayLabel(noonOf(day))}
                <span className="tabular-nums">{formatShortDate(noonOf(day))}</span>
              </p>
              <ul className="flex flex-col gap-2">
                {items.map((meeting) => (
                  <li key={meeting.id}>{renderMeeting(meeting)}</li>
                ))}
              </ul>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export function MeetingBlock({ meeting, children }) {
  const cancelled = meeting.status === 'cancelled';
  return (
    <div
      className={`rounded-lg p-2.5 text-sm ${cancelled ? 'border border-dashed border-line-strong text-muted' : 'bg-primary-soft'}`}
    >
      <p className="font-medium tabular-nums">{formatTimeRange(meeting.startAt, meeting.endAt)}</p>
      <p className={`mt-0.5 font-semibold ${cancelled ? 'line-through' : ''}`}>
        {meeting.subject.name}
      </p>
      <p className="text-muted">{meeting.class.code}</p>
      <p className="text-muted">Phòng {meeting.room}</p>
      {cancelled && <p className="font-medium text-absent-ink">Đã hủy</p>}
      {children}
    </div>
  );
}
