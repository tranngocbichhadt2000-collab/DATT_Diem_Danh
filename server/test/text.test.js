import { expect, it } from 'vitest';
import { escapeRegex, normalizeSearch } from '../src/lib/text.js';

it('ignores case and Vietnamese diacritics', () => {
  expect(normalizeSearch('  Nguyễn Đức ĐẠT ')).toBe('nguyen duc dat');
});

it('makes user input safe inside a regular expression', () => {
  expect(new RegExp(escapeRegex('a(b.*')).test('xa(b.*y')).toBe(true);
});
