import { createHmac, timingSafeEqual } from 'node:crypto';

// A code belongs to one slot and stays valid through the next, so it lives 20 to 40 seconds.
export const SLOT_MS = 20_000;

const hmac = (secret, text) => createHmac('sha256', secret).update(text).digest();
const tokenAt = (secret, slot) => hmac(secret, `qr:${slot}`).toString('base64url').slice(0, 22);
const codeAt = (secret, slot) =>
  String(hmac(secret, `code:${slot}`).readUInt32BE() % 1_000_000).padStart(6, '0');

const slotOf = (now) => Math.floor(now.getTime() / SLOT_MS);

function sameText(a, b) {
  const [left, right] = [Buffer.from(a), Buffer.from(b)];
  return left.length === right.length && timingSafeEqual(left, right);
}

export function currentCodes(secret, now) {
  const slot = slotOf(now);
  return {
    token: tokenAt(secret, slot),
    code: codeAt(secret, slot),
    refreshInMs: (slot + 1) * SLOT_MS - now.getTime(),
  };
}

export function matches(secret, { token, code }, now) {
  const slot = slotOf(now);
  return [slot, slot - 1].some((candidate) =>
    token !== undefined
      ? sameText(token, tokenAt(secret, candidate))
      : code !== undefined && sameText(code, codeAt(secret, candidate)),
  );
}
