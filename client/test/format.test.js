import { expect, it } from 'vitest';
import { formatDate, formatPercent, formatTime, weekdayLabel } from '../src/lib/format.js';

it('shows Vietnam time whatever the device time zone is', () => {
  expect(formatTime('2026-12-23T00:00:00.000Z')).toBe('07:00');
  expect(formatDate('2026-12-22T17:30:00.000Z')).toBe('23/12/2026');
  expect(weekdayLabel('2026-12-22T17:30:00.000Z')).toBe('Thứ Tư');
});

it('writes percentages the Vietnamese way', () => {
  expect(formatPercent(0.125)).toBe('12,5%');
  expect(formatPercent(0)).toBe('0%');
});
