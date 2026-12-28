import { expect, it } from 'vitest';
import { checkinUrl, defaultBase } from '../src/lib/checkinUrl.js';

const LAN = ['192.168.1.5', '10.0.0.2'];

it('picks an address phones can open', () => {
  const origin = 'http://localhost:4000';
  expect(defaultBase({ origin, publicUrl: '', addresses: LAN })).toBe('http://192.168.1.5:4000');
  expect(defaultBase({ origin, publicUrl: '', addresses: [] })).toBe(origin);
  expect(defaultBase({ origin: 'http://127.0.0.1:5173', publicUrl: '', addresses: LAN })).toBe(
    'http://192.168.1.5:5173',
  );
  expect(defaultBase({ origin: 'https://diemdanh.vn', publicUrl: '', addresses: LAN })).toBe(
    'https://diemdanh.vn',
  );
  expect(defaultBase({ origin, publicUrl: 'https://app.vn/', addresses: LAN })).toBe(
    'https://app.vn',
  );
});

it('builds the link inside the QR', () => {
  expect(checkinUrl('http://192.168.1.5:4000', 'abc', 'a_b-c')).toBe(
    'http://192.168.1.5:4000/checkin?s=abc&t=a_b-c',
  );
});
