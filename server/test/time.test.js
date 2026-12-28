import { expect, it } from 'vitest';
import { fromVn, vnDateString, vnDayRange } from '../src/lib/time.js';

it('converts a Vietnam wall-clock time to UTC', () => {
  expect(fromVn('2026-12-23', '07:00').toISOString()).toBe('2026-12-23T00:00:00.000Z');
});

it('gives the Vietnam date of an instant late in the UTC day', () => {
  expect(vnDateString(new Date('2026-12-22T17:30:00Z'))).toBe('2026-12-23');
  expect(vnDateString(new Date('2026-12-22T16:59:59Z'))).toBe('2026-12-22');
});

it('gives the Vietnam day around an instant, end exclusive', () => {
  const { start, end } = vnDayRange(new Date('2026-12-23T05:00:00Z'));
  expect(start.toISOString()).toBe('2026-12-22T17:00:00.000Z');
  expect(end.toISOString()).toBe('2026-12-23T17:00:00.000Z');
});
