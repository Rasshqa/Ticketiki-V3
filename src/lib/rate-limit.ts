// Sliding-window rate limiter with clean interface for Upstash Redis swap in production.
// shortcut: in-memory map per Node process, upgrade to Upstash Redis when horizontally scaling across regions.

interface RateBucket {
  count: number;
  resetAt: number;
}

declare global {
  var __ticketikiRateStore: Map<string, RateBucket> | undefined;
}

const store =
  globalThis.__ticketikiRateStore ?? new Map<string, RateBucket>();
globalThis.__ticketikiRateStore = store;

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  resetAt: number;
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): RateLimitResult {
  const now = Date.now();
  const existing = store.get(key);

  if (!existing || existing.resetAt <= now) {
    const resetAt = now + windowMs;
    store.set(key, { count: 1, resetAt });
    return { allowed: true, remaining: limit - 1, resetAt };
  }

  if (existing.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: existing.resetAt };
  }

  existing.count += 1;
  return {
    allowed: true,
    remaining: Math.max(0, limit - existing.count),
    resetAt: existing.resetAt,
  };
}
