const isLocal = (origin) =>
  /^(localhost|127\.\d+\.\d+\.\d+|\[::1\])$/.test(new URL(origin).hostname);

// Addresses a phone can open, the best guess first. Phones cannot open "localhost".
export function baseOptions({ origin, publicUrl, addresses }) {
  if (publicUrl) return [publicUrl.replace(/\/+$/, '')];
  if (!isLocal(origin)) return [origin];
  const { protocol, port } = new URL(origin);
  const onNetwork = addresses.map((address) => `${protocol}//${address}${port && `:${port}`}`);
  return onNetwork.length ? onNetwork : [origin];
}

export const defaultBase = (options) => baseOptions(options)[0];

export const checkinUrl = (base, sessionId, token) =>
  `${base}/checkin?${new URLSearchParams({ s: sessionId, t: token })}`;

// Takes only our two values out of a scanned text. The address itself is never opened.
export function parseCheckinLink(text) {
  let url;
  try {
    url = new URL(text);
  } catch {
    return null;
  }
  const [sessionId, token] = [url.searchParams.get('s'), url.searchParams.get('t')];
  const isOurs = url.pathname === '/checkin' && /^[0-9a-f]{24}$/i.test(sessionId) && token;
  return isOurs ? { sessionId, token } : null;
}
