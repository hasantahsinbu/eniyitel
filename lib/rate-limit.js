/**
 * Bellek içi sabit pencereli hız sınırlayıcı.
 * Harita boyutu sınırlıdır; süresi dolan kovalar temizlenir, alan dolarsa en eski kova atılır.
 */
export function createRateLimiter({ windowMs = 60_000, max = 60, maxBuckets = 5000 } = {}) {
  const buckets = new Map();

  function sweep(now = Date.now(), currentWindowMs = windowMs) {
    for (const [key, bucket] of buckets) {
      if (now - bucket.start >= currentWindowMs) buckets.delete(key);
    }
  }

  function check(identifier, opts = {}) {
    const now = opts.now ?? Date.now();
    const win = opts.windowMs ?? windowMs;
    const limit = Math.max(1, Number(opts.max ?? max) || max);
    const key = String(identifier || 'anon').slice(0, 200);

    let bucket = buckets.get(key);
    if (!bucket || now - bucket.start >= win) {
      bucket = { start: now, count: 0 };
      buckets.set(key, bucket);
      if (buckets.size > maxBuckets) sweep(now, win);
      while (buckets.size > maxBuckets) {
        const oldest = buckets.keys().next().value;
        if (oldest == null) break;
        buckets.delete(oldest);
      }
    }

    if (bucket.count >= limit) {
      return {
        ok: false,
        limit,
        retryAfterSec: Math.max(1, Math.ceil((win - (now - bucket.start)) / 1000)),
      };
    }
    bucket.count++;
    return { ok: true, limit, remaining: Math.max(0, limit - bucket.count) };
  }

  return {
    check,
    sweep,
    reset: () => buckets.clear(),
    size: () => buckets.size,
  };
}
