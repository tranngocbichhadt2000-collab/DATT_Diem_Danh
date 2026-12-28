import { expect, it } from 'vitest';
import { safeNext } from '../src/lib/safeNext.js';

it('keeps paths inside the app', () => {
  expect(safeNext('/checkin?s=1&t=2')).toBe('/checkin?s=1&t=2');
});

it('drops anything that could leave the app', () => {
  for (const next of [
    '//evil.com',
    '/\\evil.com',
    'https://evil.com',
    'javascript:1',
    '/\t/evil.com',
    '/\n/evil.com',
    '',
    null,
  ]) {
    expect(safeNext(next)).toBe('/');
  }
});
