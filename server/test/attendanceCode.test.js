import { expect, it } from 'vitest';
import { currentCodes, matches, SLOT_MS } from '../src/lib/attendanceCode.js';

const start = Math.ceil(Date.parse('2026-12-23T07:00:00+07:00') / SLOT_MS) * SLOT_MS;
const at = (offset) => new Date(start + offset);

it('accepts a code in its slot and the next one, and not after', () => {
  const { token, code, refreshInMs } = currentCodes('secret', at(0));
  expect(refreshInMs).toBe(20_000);
  expect(currentCodes('secret', at(19_999)).refreshInMs).toBe(1);
  expect(token).toMatch(/^[\w-]{22}$/);
  expect(code).toMatch(/^\d{6}$/);
  for (const given of [{ token }, { code }]) {
    expect(matches('secret', given, at(0))).toBe(true);
    expect(matches('secret', given, at(39_999))).toBe(true);
    expect(matches('secret', given, at(40_000))).toBe(false);
    expect(matches('secret', given, at(-1))).toBe(false);
    expect(matches('other', given, at(0))).toBe(false);
  }
});

it('refuses anything that is not a code', () => {
  for (const given of [{}, { token: '' }, { code: '12' }, { token: 'é'.repeat(22) }]) {
    expect(matches('secret', given, at(0))).toBe(false);
  }
});
