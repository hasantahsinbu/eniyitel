import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR, MIN_YEAR, TTL } from './config.js';
import * as store from './store.js';
import { invalidatePhoneMeta } from './models.js';
import { getAkakceSourceStatus } from './akakce.js';
import { isGsBlocked } from './gsmarena.js';

const LISTS_DIR = path.join(DATA_DIR, 'lists');
const LEGACY_END_YEAR = 2022;
const DEFAULT_LIMIT = Math.max(1, Math.min(50, Number(process.env.LEGACY_WARM_LIMIT) || 12));

const status = {
  running: false,
  runs: 0,
  scanned: 0,
  found: 0,
  missed: 0,
  errors: 0,
  queued: 0,
  lastRunAt: null,
  lastDoneAt: null,
  lastError: null,
  lastFound: [],
};

let inFlight = null;

export function getLegacyWarmerStatus() {
  return {
    running: status.running,
    runs: status.runs,
    scanned: status.scanned,
    found: status.found,
    missed: status.missed,
    errors: status.errors,
    queued: status.queued,
    lastRunAt: status.lastRunAt,
    lastDoneAt: status.lastDoneAt,
    lastError: status.lastError,
    lastFound: status.lastFound.slice(0, 5),
    minYear: MIN_YEAR,
    maxYear: LEGACY_END_YEAR,
  };
}

/** Fiyat ipucu olmayan / süresi dolmuş 2019–2022 modellerini öncelik sırasıyla listeler. */
export async function planLegacyPriceHints({ limit = DEFAULT_LIMIT, minYear = MIN_YEAR, maxYear = LEGACY_END_YEAR } = {}) {
  const files = (await fs.readdir(LISTS_DIR).catch(() => [])).filter((f) => f.endsWith('.json'));
  const seen = new Set();
  const missing = [];
  const stale = [];
  for (const file of files) {
    let data;
    try {
      data = JSON.parse(await fs.readFile(path.join(LISTS_DIR, file), 'utf8'));
    } catch {
      continue;
    }
    for (const p of data?.phones || []) {
      if (!p || p.kind !== 'phone' || !p.id || !p.name) continue;
      const year = Number(p.announcedYear) || 0;
      if (year < minYear || year > maxYear) continue;
      const id = String(p.id);
      if (seen.has(id)) continue;
      seen.add(id);
      let entry = null;
      try {
        entry = await store.getPhoneEntry(id);
      } catch { /* kayıt okunamazsa fiyat yok say */ }
      const fresh = store.priceFreshness(entry).fresh;
      if (entry?.price?.bestPrice && fresh) continue;
      const row = {
        id,
        name: entry?.name || p.name,
        url: entry?.url || p.url || null,
        maker: data.slug || p.maker || null,
        year,
        hasPrice: !!entry?.price?.bestPrice,
      };
      if (entry?.price?.bestPrice) stale.push(row);
      else missing.push(row);
    }
  }
  // Önce hiç fiyatı olmayanlar, sonra en eski modeller; her markadan dönüşümlü.
  missing.sort((a, b) => a.year - b.year || a.name.localeCompare(b.name, 'tr'));
  stale.sort((a, b) => a.year - b.year || a.name.localeCompare(b.name, 'tr'));
  const interleave = (rows) => {
    const buckets = new Map();
    for (const r of rows) {
      const key = r.maker || '';
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(r);
    }
    const out = [];
    let progressed = true;
    while (progressed) {
      progressed = false;
      for (const bucket of buckets.values()) {
        const next = bucket.shift();
        if (next) {
          out.push(next);
          progressed = true;
        }
      }
    }
    return out;
  };
  const ordered = [...interleave(missing), ...interleave(stale)];
  status.queued = ordered.length;
  return ordered.slice(0, Math.max(1, Number(limit) || DEFAULT_LIMIT));
}

/**
 * Arka planda 2019–2022 modellerinin fiyat ipuçlarını nazikçe doldurur.
 * Akakçe beklemedeyse veya GSMArena erişimi tıkandıysa çalışmaz; sunucuyu bloke etmez.
 */
export function startLegacyPriceWarm({ limit = DEFAULT_LIMIT, maxAgeMs = TTL.price } = {}) {
  if (process.env.LEGACY_WARMER_DISABLED === '1') return { started: false, reason: 'disabled' };
  if (inFlight) return { started: false, reason: 'running' };
  const ak = getAkakceSourceStatus();
  if (ak.cooldownRemainingMs > 0) return { started: false, reason: 'akakce_cooldown' };
  if (isGsBlocked()) return { started: false, reason: 'gsmarena_cooldown' };

  status.running = true;
  status.lastRunAt = Date.now();
  status.lastError = null;
  status.lastFound = [];

  inFlight = (async () => {
    let rows = [];
    try {
      rows = await planLegacyPriceHints({ limit });
    } catch (err) {
      status.lastError = String(err.message || err);
      return;
    }
    status.runs++;
    for (const row of rows) {
      if (getAkakceSourceStatus().cooldownRemainingMs > 0) break;
      const entry = await store.getPhoneEntry(row.id).catch(() => null);
      if (entry?.price?.bestPrice && Date.now() - Number(entry.priceAt || 0) < maxAgeMs) continue;
      status.scanned++;
      try {
        const res = await store.ensurePrice(
          { id: row.id, name: row.name, url: row.url, maker: row.maker },
          { force: true },
        );
        if (res?.price?.bestPrice >= 1000) {
          status.found++;
          status.lastFound.push({ id: row.id, name: row.name, price: res.price.bestPrice, year: row.year });
          invalidatePhoneMeta(row.id);
        } else {
          status.missed++;
        }
      } catch (err) {
        status.errors++;
        status.lastError = String(err.message || err).slice(0, 160);
        if (status.errors >= 3) break;
      }
    }
  })().finally(() => {
    inFlight = null;
    status.running = false;
    status.lastDoneAt = Date.now();
  });
  return { started: true, limit: rowsLength(limit) };
}

function rowsLength(limit) {
  return Math.max(1, Number(limit) || DEFAULT_LIMIT);
}

/** Testler ve zarif kapanış için arka plan fiyat doldurmasının bitmesini bekler. */
export async function flushLegacyPriceWarm() {
  await inFlight;
}

export function getLegacyPriceWarmPromise() {
  return inFlight;
}
