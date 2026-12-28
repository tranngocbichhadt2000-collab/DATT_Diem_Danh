// Limits failed tries per key, in memory. One server process runs the whole app, so that is enough.
export function createFailureLimiter({ limit, windowMs }) {
  const windows = new Map();

  function current(key, now) {
    const entry = windows.get(key);
    if (entry && now.getTime() >= entry.resetAt) {
      windows.delete(key);
      return undefined;
    }
    return entry;
  }

  return {
    // Counts this try and says whether it may go ahead. Counting before the slow check, not after
    // it, stops parallel requests from slipping past the limit.
    attempt(key, now) {
      const entry = current(key, now) ?? { count: 0, resetAt: now.getTime() + windowMs };
      windows.set(key, entry);
      entry.count += 1;
      return entry.count <= limit;
    },
    // Takes back one try that turned out not to be a failure.
    refund(key) {
      const entry = windows.get(key);
      if (entry) entry.count -= 1;
    },
    clear(key) {
      windows.delete(key);
    },
  };
}
