import { UA } from './config.js';

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Zaman aşımlı, yeniden denemeli metin indirme.
 */
export async function fetchText(url, { timeout = 15000, headers = {}, retries = 1 } = {}) {
  let lastErr;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, {
        redirect: 'follow',
        signal: AbortSignal.timeout(timeout),
        headers: {
          'User-Agent': UA,
          Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
          ...headers,
        },
      });
      if (!res.ok) {
        const err = new Error(`HTTP ${res.status} (${url})`);
        err.status = res.status;
        throw err;
      }
      return await res.text();
    } catch (err) {
      lastErr = err;
      if (attempt < retries) await sleep(350 + attempt * 500 + Math.random() * 250);
    }
  }
  throw lastErr;
}

const NAMED = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', Prime: '′', prime: '′',
  deg: '°', micro: 'µ', times: '×', ndash: '–', mdash: '—', hellip: '…', rsquo: '’',
  lsquo: '‘', rdquo: '”', ldquo: '“', middot: '·', bull: '•', eacute: 'é', uuml: 'ü',
  ouml: 'ö', ccedil: 'ç', Uuml: 'Ü', Ouml: 'Ö', Ccedil: 'Ç', szlig: 'ß', infin: '∞',
  frac12: '½', frac14: '¼', frac34: '¾', sup2: '²', sup3: '³', copy: '©', reg: '®',
  trade: '™', laquo: '«', raquo: '»', shy: '', zwj: '', zwnj: '', ensp: ' ', emsp: ' ',
  thinsp: ' ', lrm: '', rlm: '', Tab: ' ',
};

export function decodeEntities(s) {
  return String(s ?? '').replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (m, code) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X'
        ? parseInt(code.slice(2), 16)
        : parseInt(code.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return NAMED[code] ?? m;
  });
}

/** HTML parçasını düz metne çevirir; <br> etiketlerini ayırıcıya dönüştürür. */
export function cleanHtml(s, { br = ' | ' } = {}) {
  let t = String(s ?? '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<br\s*\/?>/gi, br)
    .replace(/<[^>]*>/g, ' ');
  t = decodeEntities(t)
    .replace(/\u00a0/g, ' ')
    .replace(/[ \t\r\n]+/g, ' ')
    .replace(/\s*\|\s*(\|\s*)+/g, ' | ')
    .trim();
  return t.replace(/^[\s|]+|[\s|]+$/g, '').trim();
}

/**
 * Basit eşzamanlılık havuzu: verilen işleri en fazla `limit` eşzamanlı çalıştırır.
 * Sonuçlar girdi sırasıyla döner; hatalar `onError` ile bildirilir, iş null döner.
 */
export async function mapPool(items, limit, worker, { onError } = {}) {
  const results = new Array(items.length).fill(null);
  let next = 0;
  const runners = Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, async () => {
    while (true) {
      const i = next++;
      if (i >= items.length) return;
      try {
        results[i] = await worker(items[i], i);
      } catch (err) {
        results[i] = null;
        if (onError) onError(err, items[i], i);
      }
    }
  });
  await Promise.all(runners);
  return results;
}

export function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

export function round(n, digits = 1) {
  const f = 10 ** digits;
  return Math.round(n * f) / f;
}

export function formatTL(n) {
  if (n == null || !Number.isFinite(n)) return '—';
  return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(Math.round(n)) + ' ₺';
}
