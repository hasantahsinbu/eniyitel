import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR, TTL, BRAND_BY_SLUG } from './config.js';
import {
  listingUrl,
  parseListingPage,
  parseListingPageCount,
  parseProductPage,
  parseProductMarkdown,
  fetchListingPage,
  fetchProductPage,
  fetchMarkdownViaReader,
  isGsBlocked,
  isReaderBlocked,
  noteGsError,
} from './gsmarena.js';
import { lookupPrice } from './akakce.js';

const LISTS_DIR = path.join(DATA_DIR, 'lists');
const PHONES_DIR = path.join(DATA_DIR, 'phones');

const listMem = new Map(); // slug -> {fetchedAt, phones}
const phoneMem = new Map(); // id -> entry
const writeChains = new Map(); // dosya -> Promise (sıralı yazma)

export const isFresh = (ts, maxAge) => typeof ts === 'number' && Date.now() - ts < maxAge;

async function readJson(file) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    console.error('[store] okunamadı', file, err.message);
    return null;
  }
}

function writeJson(file, data) {
  const prev = writeChains.get(file) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(async () => {
      await fs.mkdir(path.dirname(file), { recursive: true });
      const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
      await fs.writeFile(tmp, JSON.stringify(data));
      await fs.rename(tmp, file);
    });
  writeChains.set(file, next);
  next.finally(() => {
    if (writeChains.get(file) === next) writeChains.delete(file);
  }).catch(() => {});
  return next;
}

/* ------------------------------------------------------------------ */
/* Marka listeleri (GSMArena)                                          */
/* ------------------------------------------------------------------ */

export async function getBrandList(slug, { force = false, maxAge = TTL.list } = {}) {
  const brand = BRAND_BY_SLUG.get(slug);
  if (!brand) throw new Error(`Bilinmeyen marka: ${slug}`);
  const file = path.join(LISTS_DIR, `${slug}.json`);

  let cached = listMem.get(slug);
  if (!cached) {
    cached = await readJson(file);
    if (cached) listMem.set(slug, cached);
  }
  if (cached && !force && isFresh(cached.fetchedAt, maxAge)) {
    return { list: cached.phones, fetchedAt: cached.fetchedAt, source: 'cache' };
  }

  const all = [];
  const seen = new Set();
  let pagesFetched = 0;
  let maxPages = brand.pages;
  let firstError = null;

  if (isGsBlocked()) {
    firstError = new Error('GSMArena geçici olarak istek sınırı uyguluyor');
    maxPages = 0; // doğrudan istek atma; önbellek varsa bayat listeyle devam et
  }

  for (let page = 1; page <= maxPages; page++) {
    try {
      const html = await fetchListingPage(listingUrl(brand, page));
      if (/Turnstile check/i.test(html) || !/class="makers"/.test(html)) {
        throw new Error('GSMArena doğrulama ekranı döndürdü');
      }
      const cards = parseListingPage(html, slug).filter((c) => c.kind === 'phone' && c.name);
      if (!cards.length) break;
      pagesFetched++;
      for (const c of cards) {
        if (seen.has(c.id)) continue;
        seen.add(c.id);
        all.push(c);
      }
      if (page === 1) {
        const total = parseListingPageCount(html);
        if (total >= 1) maxPages = Math.min(maxPages, total);
      }
    } catch (err) {
      noteGsError(err);
      if (page === 1) firstError = err;
      break;
    }
  }

  if (pagesFetched === 0) {
    if (cached?.phones?.length) {
      return { list: cached.phones, fetchedAt: cached.fetchedAt, source: 'stale', error: firstError?.message || 'Liste yenilenemedi' };
    }
    throw firstError || new Error(`${brand.name} listesi alınamadı`);
  }

  const data = { slug, fetchedAt: Date.now(), pages: pagesFetched, phones: all };
  listMem.set(slug, data);
  await writeJson(file, data);
  return { list: all, fetchedAt: data.fetchedAt, source: 'live', error: firstError?.message || null };
}

/* ------------------------------------------------------------------ */
/* Telefon kayıtları (özellikler + fiyat)                              */
/* ------------------------------------------------------------------ */

const phoneFile = (id) => path.join(PHONES_DIR, `${id}.json`);

export async function getPhoneEntry(id) {
  const key = String(id);
  if (phoneMem.has(key)) return phoneMem.get(key);
  const entry = await readJson(phoneFile(key));
  if (entry) phoneMem.set(key, entry);
  return entry;
}

export async function savePhoneEntry(entry) {
  const key = String(entry.id);
  phoneMem.set(key, entry);
  await writeJson(phoneFile(key), entry);
}

/** Fiyat kaydı taze mi? (fiyat yoksa "bulunamadı" kaydının tazeliğine bakılır) */
export function priceFreshness(entry) {
  if (!entry) return { fresh: false, hasPrice: false };
  if (entry.price) {
    const versionOk = entry.priceV === PRICE_VERSION;
    return { fresh: versionOk && isFresh(entry.priceAt, TTL.price), hasPrice: true };
  }
  if (entry.priceMissAt) return { fresh: isFresh(entry.priceMissAt, TTL.priceMiss), hasPrice: false, miss: true };
  return { fresh: false, hasPrice: false };
}

export function specsFreshness(entry) {
  return !!(entry?.specs?.name && isFresh(entry.specsAt, TTL.specs));
}

/** Teknik özellikleri yakın zamanda alınamamış kayıtlar için olumsuz önbellek (1 saat). */
export const SPECS_MISS_TTL = 60 * 60 * 1000;
export function specsMissedRecently(entry) {
  return !!(entry && !entry.specs?.name && entry.specsMissAt && isFresh(entry.specsMissAt, SPECS_MISS_TTL));
}

/**
 * Akakçe'den canlı fiyat çeker (veya taze önbellekten döner).
 * Dönüş: { price, source: 'cache'|'live'|'stale', miss?, error? }
 */
export const PRICE_VERSION = 2; // eşleştirme kuralları değişince eski fiyat kayıtları yenilenir

export async function ensurePrice(phone, { force = false, maxAge = TTL.price, strictConn = false } = {}) {
  let entry = (await getPhoneEntry(phone.id)) || { id: String(phone.id) };
  phoneMem.set(String(phone.id), entry);

  // Sürümü eski kayıtlar (ör. eski eşleştirme kurallarıyla bulunmuş fiyatlar) taze sayılmaz
  if (entry.price && entry.priceV !== PRICE_VERSION) {
    entry.price = null;
    entry.priceAt = null;
    entry.priceMissAt = null;
  }

  if (!force) {
    if (entry.price && isFresh(entry.priceAt, maxAge)) return { price: entry.price, source: 'cache', entry };
    if (!entry.price && entry.priceMissAt && isFresh(entry.priceMissAt, TTL.priceMiss)) {
      return { price: null, source: 'cache', entry, miss: true };
    }
  }

  const now = Date.now();
  try {
    const { match } = await lookupPrice(phone.name || entry.name, { strictConn });
    entry.name = entry.name || phone.name;
    entry.priceV = PRICE_VERSION;
    if (match) {
      entry.price = match;
      entry.priceAt = now;
      entry.priceMissAt = null;
    } else {
      entry.priceMissAt = now;
      entry.priceAt = now;
      if (!entry.price) entry.price = null;
    }
    await savePhoneEntry(entry);
    return { price: entry.price || null, source: 'live', entry, miss: !match };
  } catch (err) {
    if (entry.price) return { price: entry.price, source: 'stale', entry, error: err.message };
    throw err;
  }
}

/**
 * Teknik özellikleri getirir: önce GSMArena'dan doğrudan dener; site istek sınırı uyguluyorsa
 * r.jina.ai okuyucusu üzerinden aynı sayfayı markdown olarak alıp ayrıştırır.
 */
async function fetchSpecsSmart(url) {
  let directErr = null;
  if (!isGsBlocked()) {
    try {
      const html = await fetchProductPage(url);
      if (/Turnstile check/i.test(html)) {
        directErr = new Error('GSMArena doğrulama ekranı döndürdü');
        noteGsError(directErr);
      } else {
        const specs = parseProductPage(html);
        if (specs.name && specs.displayType) return { specs, via: 'direct' };
        directErr = new Error('Telefon sayfası ayrıştırılamadı');
      }
    } catch (err) {
      noteGsError(err);
      directErr = err;
    }
  } else {
    directErr = new Error('GSMArena geçici olarak istek sınırı uyguluyor');
  }

  // Yedek yol: r.jina.ai okuyucu
  let readerErr = null;
  if (!isReaderBlocked()) {
    try {
      const md = await fetchMarkdownViaReader(url);
      const specs = parseProductMarkdown(md);
      if (specs.name && specs.displayType) return { specs, via: 'reader' };
      readerErr = new Error('okuyucu çıktısı ayrıştırılamadı');
    } catch (err) {
      readerErr = err;
    }
  } else {
    readerErr = new Error('okuyucu yedeği geçici olarak kullanılamıyor');
  }
  const err = new Error(`${directErr?.message || 'GSMArena erişilemedi'} · yedek: ${readerErr?.message || 'yok'}`);
  if (directErr?.status) err.status = directErr.status;
  throw err;
}

/**
 * Teknik özellikleri getirir (veya taze önbellekten döner).
 * Dönüş: { entry, source: 'cache'|'live'|'stale', via?: 'direct'|'reader', error? }
 */
export async function ensureSpecs(phone, { force = false, maxAge = TTL.specs } = {}) {
  let entry = (await getPhoneEntry(phone.id)) || { id: String(phone.id) };
  phoneMem.set(String(phone.id), entry);

  if (!force && entry.specs?.name && isFresh(entry.specsAt, maxAge)) {
    return { entry, source: 'cache', via: entry.specsVia || null };
  }
  try {
    const { specs, via } = await fetchSpecsSmart(phone.url);
    entry = {
      ...entry,
      id: String(phone.id),
      slug: phone.slug,
      url: phone.url,
      name: phone.name,
      maker: phone.maker,
      image: phone.image || entry.image || null,
      announced: phone.announced,
      announcedTs: phone.announcedTs,
      brief: phone.brief || entry.brief || null,
      specs,
      specsVia: via,
      specsAt: Date.now(),
    };
    await savePhoneEntry(entry);
    return { entry, source: 'live', via };
  } catch (err) {
    if (entry.specs?.name) return { entry, source: 'stale', error: err.message };
    // Olumsuz önbellek: aynı model için her aramada tekrar tekrar denenmesini önle
    entry.specsMissAt = Date.now();
    entry.specsMissError = String(err.message || err).slice(0, 200);
    await savePhoneEntry(entry);
    throw err;
  }
}

/* ------------------------------------------------------------------ */
/* İstatistikler                                                       */
/* ------------------------------------------------------------------ */

export async function getStats() {
  const stats = {
    catalogPhones: 0, withPrice: 0, withSpecs: 0, lists: 0,
    lastPriceAt: null, lastSpecsAt: null, lastListAt: null, dataDir: DATA_DIR,
  };
  const [listFiles, phoneFiles] = await Promise.all([
    fs.readdir(LISTS_DIR).catch(() => []),
    fs.readdir(PHONES_DIR).catch(() => []),
  ]);
  stats.lists = listFiles.filter((f) => f.endsWith('.json')).length;
  for (const f of listFiles.filter((f) => f.endsWith('.json'))) {
    const d = await readJson(path.join(LISTS_DIR, f));
    if (d?.fetchedAt && (!stats.lastListAt || d.fetchedAt > stats.lastListAt)) stats.lastListAt = d.fetchedAt;
  }
  for (const f of phoneFiles.filter((f) => f.endsWith('.json'))) {
    const d = await readJson(path.join(PHONES_DIR, f));
    if (!d) continue;
    stats.catalogPhones++;
    if (d.price?.bestPrice) {
      stats.withPrice++;
      if (d.priceAt && (!stats.lastPriceAt || d.priceAt > stats.lastPriceAt)) stats.lastPriceAt = d.priceAt;
    }
    if (d.specs?.name) {
      stats.withSpecs++;
      if (d.specsAt && (!stats.lastSpecsAt || d.specsAt > stats.lastSpecsAt)) stats.lastSpecsAt = d.specsAt;
    }
  }
  return stats;
}
