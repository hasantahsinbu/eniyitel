import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR, TTL, BRAND_BY_SLUG } from './config.js';
import {
  listingUrl,
  parseListingPage,
  parseListingPageCount,
  parseListingMarkdown,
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
import { singleFlight } from './singleflight.js';
import { appendPricePoint, PRICE_HISTORY_MAX } from './price-history.js';
import { writeJsonAtomic } from './json-store.js';

const LISTS_DIR = path.join(DATA_DIR, 'lists');
const PHONES_DIR = path.join(DATA_DIR, 'phones');

const listMem = new Map(); // slug -> {fetchedAt, phones}
const phoneMem = new Map(); // id -> entry (sık erişilen kayıtlar için sıcak bellek önbelleği)
const listInFlight = new Map(); // slug -> Promise (tekilleştirme)
const priceInFlight = new Map(); // id:strict -> Promise (tekilleştirme)
const specsInFlight = new Map(); // id -> Promise (tekilleştirme)
const PHONE_MEM_MAX = 2500;
const hotCache = { hits: 0, misses: 0, evictions: 0 };

function trimPhoneMem() {
  while (phoneMem.size > PHONE_MEM_MAX) {
    const oldest = phoneMem.keys().next().value;
    if (oldest == null) break;
    phoneMem.delete(oldest);
    hotCache.evictions++;
  }
}

/** Sıcak bellek önbelleği ve tekilleştirme durumu (health/panel için). */
export function getHotCacheStatus() {
  return {
    phoneMem: phoneMem.size,
    phoneMemMax: PHONE_MEM_MAX,
    listMem: listMem.size,
    hits: hotCache.hits,
    misses: hotCache.misses,
    evictions: hotCache.evictions,
    hitRate: hotCache.hits + hotCache.misses > 0
      ? Math.round((hotCache.hits / (hotCache.hits + hotCache.misses)) * 1000) / 10
      : 0,
  };
}

const STATS_TTL = 30 * 1000;
let statsCache = null; // { at, stats }
let statsInFlight = null;
let statsVersion = 0;

function invalidateStatsCache() {
  statsCache = null;
  statsVersion++;
}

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

/* ------------------------------------------------------------------ */
/* Marka listeleri (GSMArena)                                          */
/* ------------------------------------------------------------------ */

const nameTokens = (s) => String(s || '').toLocaleLowerCase('tr').replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean);

/** Canlı liste ile önbellekteki listeyi birleştirir; yeni adları ve eski adları alias olarak korur. */
function mergeBrandPhones(brand, cachedPhones, livePhones, { viaReader = false } = {}) {
  const cachedById = new Map((cachedPhones || []).map((p) => [String(p.id), p]));
  const seen = new Set();
  const out = [];

  for (const p of livePhones) {
    const id = String(p.id || '');
    if (!id || seen.has(id)) continue;
    seen.add(id);
    const existing = cachedById.get(id);
    if (existing) {
      let name = existing.name || p.name;
      const liveTokens = nameTokens(p.name);
      const cachedSet = new Set(nameTokens(existing.name));
      const liveIncluded = liveTokens.length > 0 && liveTokens.every((t) => cachedSet.has(t));
      // Okuyucu kısa adı ürünün yeniden adlandırıldığını gösteriyorsa (ör. Fold Wide → Galaxy Z Fold8) canlı adı kullan
      if (viaReader && !liveIncluded && p.name) name = p.name;
      else if (!existing.name && p.name) name = p.name;
      const aliases = new Set([...(Array.isArray(existing.aliases) ? existing.aliases : []), existing.name, p.name, p.shortName].filter(Boolean));
      aliases.delete(name);
      const brief = { ...(existing.brief || {}) };
      for (const [k, v] of Object.entries(p.brief || {})) if (v != null && v !== '') brief[k] = v;
      out.push({
        ...existing,
        ...p,
        name,
        aliases: [...aliases],
        announced: p.announced || existing.announced,
        announcedTs: p.announcedTs || existing.announcedTs,
        announcedYear: p.announcedYear || existing.announcedYear,
        image: p.image || existing.image,
        url: p.url || existing.url,
        brief,
      });
    } else {
      const aliases = new Set([p.shortName].filter(Boolean));
      aliases.delete(p.name);
      // Okuyucu yalnızca ilk sayfayı verir ve duyuru tarihini taşımaz; tarihi bilinmeyenler
      // announcedYear=0 ile saklanır, katalogda GSMArena model kimliğinden tahmin edilir.
      out.push({
        ...p,
        name: p.name,
        aliases: [...aliases],
        announced: p.announced || null,
        announcedTs: Number(p.announcedTs) || 0,
        announcedYear: Number(p.announcedYear) || 0,
      });
    }
  }

  // Canlı sayfalarda görünmeyen eski önbellek kayıtlarını koru (sayfa 2/3 modelleri)
  for (const old of cachedPhones || []) {
    const id = String(old.id || '');
    if (!id || seen.has(id)) continue;
    out.push({ ...old, aliases: Array.isArray(old.aliases) ? old.aliases : [] });
  }
  return out;
}

export async function getBrandList(slug, { force = false, maxAge = TTL.list, maxPages = null, allowReader = true } = {}) {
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

  return singleFlight(listInFlight, slug, async () => {
    const liveCards = [];
    const seen = new Set();
    let pagesFetched = 0;
    let pageLimit = Math.min(brand.pages, Number(maxPages) > 0 ? Number(maxPages) : brand.pages);
    let firstError = null;
    let usedReader = false;

    for (let page = 1; page <= pageLimit; page++) {
      let cards = null;
      let pageErr = null;

      if (!isGsBlocked()) {
        try {
          const html = await fetchListingPage(listingUrl(brand, page));
          if (/Turnstile check/i.test(html) || !/class="makers"/.test(html)) {
            throw new Error('GSMArena doğrulama ekranı döndürdü');
          }
          const parsed = parseListingPage(html, slug).filter((c) => c.kind === 'phone' && c.name);
          if (!parsed.length) {
            if (page === 1) throw new Error('GSMArena listesi boş döndü');
            break;
          }
          cards = parsed;
          if (page === 1) {
            const total = parseListingPageCount(html);
            if (total >= 1) pageLimit = Math.min(pageLimit, total);
          }
        } catch (err) {
          noteGsError(err);
          pageErr = err;
        }
      } else {
        pageErr = new Error('GSMArena geçici olarak istek sınırı uyguluyor');
      }

      // Doğrudan erişim engelliyse/429 ise r.jina.ai okuyucusundan canlı marka listesi (ilk sayfa)
      if (!cards && allowReader && page === 1 && pagesFetched === 0 && !isReaderBlocked()) {
        try {
          const md = await fetchMarkdownViaReader(listingUrl(brand, page));
          const parsed = parseListingMarkdown(md, slug, brand.name).filter((c) => c.kind === 'phone' && c.name);
          if (parsed.length) {
            cards = parsed;
            usedReader = true;
          }
        } catch (err) {
          pageErr = pageErr || err;
        }
      }

      if (!cards) {
        if (page === 1) firstError = pageErr || new Error('Liste alınamadı');
        break;
      }

      pagesFetched++;
      for (const c of cards) {
        if (seen.has(c.id)) continue;
        seen.add(c.id);
        liveCards.push(c);
      }
      if (usedReader) break; // okuyucu yedeğinde yalnızca ilk sayfa çekilir, eski sayfalar önbellekten korunur
    }

    if (pagesFetched === 0) {
      if (cached?.phones?.length) {
        return { list: cached.phones, fetchedAt: cached.fetchedAt, source: 'stale', error: firstError?.message || 'Liste yenilenemedi' };
      }
      throw firstError || new Error(`${brand.name} listesi alınamadı`);
    }

    const phones = mergeBrandPhones(brand, cached?.phones || [], liveCards, { viaReader: usedReader });
    const data = { slug, fetchedAt: Date.now(), pages: pagesFetched, phones, liveVia: usedReader ? 'reader' : 'direct' };
    listMem.set(slug, data);
    await writeJsonAtomic(file, data);
    invalidateStatsCache();
    return { list: phones, fetchedAt: data.fetchedAt, source: 'live', via: data.liveVia, error: firstError?.message || null };
  });
}

/* ------------------------------------------------------------------ */
/* Telefon kayıtları (özellikler + fiyat)                              */
/* ------------------------------------------------------------------ */

const phoneFile = (id) => path.join(PHONES_DIR, `${id}.json`);

/** Kaydedilmeden önce telefon kaydının minimum şemasını doğrular.
 *  Boş, dizi, kimliksiz veya isim kaydı diske yazılmayıp veri bozulmasını önler. */
export function validatePhoneEntry(entry) {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
    throw new Error('Geçersiz telefon kaydı: nesne olmalı');
  }
  const id = String(entry.id || '').trim();
  if (!id) throw new Error('Geçersiz telefon kaydı: kimlik (id) zorunludur');
  const name = String(entry.name || entry.specs?.name || '').trim();
  if (!name) throw new Error(`Geçersiz telefon kaydı (id=${id}): isim (name veya specs.name) zorunludur`);
  return { id, name };
}

export async function getPhoneEntry(id) {
  const key = String(id);
  if (phoneMem.has(key)) {
    hotCache.hits++;
    const value = phoneMem.get(key);
    // LRU: erişilen kaydı sona taşı
    phoneMem.delete(key);
    phoneMem.set(key, value);
    return value;
  }
  hotCache.misses++;
  const entry = await readJson(phoneFile(key));
  if (entry) {
    phoneMem.set(key, entry);
    trimPhoneMem();
  }
  return entry;
}

export async function savePhoneEntry(entry) {
  const { id } = validatePhoneEntry(entry);
  phoneMem.delete(id);
  phoneMem.set(id, entry);
  trimPhoneMem();
  await writeJsonAtomic(phoneFile(id), entry);
  invalidateStatsCache();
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

  const flightKey = `${String(phone.id)}:${strictConn ? 'strict' : 'any'}`;
  return singleFlight(priceInFlight, flightKey, async () => {
    const now = Date.now();
    let target = (await getPhoneEntry(phone.id)) || entry;
    if (target.price && target.priceV !== PRICE_VERSION) {
      target.price = null;
      target.priceAt = null;
      target.priceMissAt = null;
    }
    try {
      const { match } = await lookupPrice(phone.name || target.name || entry.name, { strictConn });
      // Ağ isteği sürerken özellik kaydı yazılmış olabilir; en güncel kaydı tekrar okuyup birleştir
      const latest = (await getPhoneEntry(phone.id)) || target;
      if (latest.price && latest.priceV !== PRICE_VERSION) {
        latest.price = null;
        latest.priceAt = null;
        latest.priceMissAt = null;
      }
      latest.name = latest.name || phone.name || entry.name;
      latest.priceV = PRICE_VERSION;
      if (match) {
        // Aynı fiyat 24 saat içinde tekrar görülürse yeni nokta açma; değişimde veya günlük süreklilikte kaydet
        const previousPrice = latest.price?.bestPrice ?? null;
        const previousAt = latest.priceAt ?? null;
        const previousOfferCount = latest.price?.offerCount ?? 0;
        latest.priceHistory = appendPricePoint(
          latest.priceHistory,
          { t: now, price: match.bestPrice, offerCount: match.offerCount || 0 },
          { previousPrice, previousAt, previousOfferCount, maxPoints: PRICE_HISTORY_MAX },
        );
        latest.price = match;
        latest.priceAt = now;
        latest.priceMissAt = null;
      } else {
        latest.priceMissAt = now;
        latest.priceAt = now;
        if (!latest.price) latest.price = null;
      }
      await savePhoneEntry(latest);
      return { price: latest.price || null, source: 'live', entry: latest, miss: !match };
    } catch (err) {
      const latest = (await getPhoneEntry(phone.id)) || target;
      if (latest.price) return { price: latest.price, source: 'stale', entry: latest, error: err.message };
      throw err;
    }
  });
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
const MONTH_INDEX = {
  january: 0, february: 1, march: 2, april: 3, may: 4, june: 5,
  july: 6, august: 7, september: 8, october: 9, november: 10, december: 11,
};

/** Ürün sayfasındaki "Announced" alanından (ör. "2026, July 22") duyuru tarihini çıkarır. */
function parseSpecDate(specs) {
  const raw = specs?.announced || specs?.sections?.Launch?.Announced || specs?.status || specs?.sections?.Launch?.Status || '';
  const m = /(\d{4}),\s*([A-Za-z]+)(?:\s+(\d{1,2}))?/.exec(String(raw));
  if (!m) return null;
  const monthIndex = MONTH_INDEX[m[2].toLowerCase()];
  const year = Number(m[1]);
  if (monthIndex == null || !year) return null;
  const day = Math.min(28, Math.max(1, Number(m[3]) || 15));
  return {
    year,
    ts: Date.UTC(year, monthIndex, day),
    label: `${m[2].slice(0, 3)} ${year}`,
  };
}

export async function ensureSpecs(phone, { force = false, maxAge = TTL.specs } = {}) {
  const entry = (await getPhoneEntry(phone.id)) || { id: String(phone.id) };
  phoneMem.set(String(phone.id), entry);

  if (!force && entry.specs?.name && isFresh(entry.specsAt, maxAge)) {
    return { entry, source: 'cache', via: entry.specsVia || null };
  }
  return singleFlight(specsInFlight, String(phone.id), async () => {
    let latest = (await getPhoneEntry(phone.id)) || entry;
    try {
      const { specs, via } = await fetchSpecsSmart(phone.url);
      // Ağ isteği sürerken fiyat kaydı güncellenmiş olabilir; en güncel kayıt üzerine yaz
      latest = (await getPhoneEntry(phone.id)) || latest;
      // Canlı ürün sayfası başlığı listedeki addan farklıysa (ör. "Fold Wide" → "Galaxy Z Fold8") canlı adı kullan
      const liveName = specs.name || phone.name || latest.name;
      const aliases = new Set([...(Array.isArray(latest.aliases) ? latest.aliases : []), latest.name, phone.name, specs.name].filter(Boolean));
      aliases.delete(liveName);
      const specDate = parseSpecDate(specs);
      // Ürün sayfasındaki kesin duyuru tarihi, listeden gelen/tahmin edilen tarihe göre önceliklidir
      const announcedTs = specDate?.ts || phone.announcedTs || latest.announcedTs || 0;
      const announced = specDate?.label || phone.announced || latest.announced || null;
      const next = {
        ...latest,
        id: String(phone.id),
        slug: phone.slug || latest.slug,
        url: phone.url,
        name: liveName,
        aliases: [...aliases],
        maker: phone.maker || latest.maker,
        image: phone.image || latest.image || null,
        announced,
        announcedTs,
        announcedYear: specDate?.year || latest.announcedYear || (announcedTs ? new Date(announcedTs).getUTCFullYear() : 0),
        brief: phone.brief || latest.brief || null,
        specKind: specs.kind || latest.specKind || 'phone',
        specs,
        specsVia: via,
        specsAt: Date.now(),
      };
      delete next.specsMissAt;
      delete next.specsMissError;
      await savePhoneEntry(next);
      return { entry: next, source: 'live', via };
    } catch (err) {
      latest = (await getPhoneEntry(phone.id)) || latest;
      if (latest.specs?.name) return { entry: latest, source: 'stale', error: err.message };
      // Olumsuz önbellek: aynı model için her aramada tekrar tekrar denenmesini önle
      if (!latest.name && phone.name) latest.name = phone.name;
      latest.specsMissAt = Date.now();
      latest.specsMissError = String(err.message || err).slice(0, 200);
      await savePhoneEntry(latest);
      throw err;
    }
  });
}

/** Eşzamanlı dış isteklerin tekilleştirme durumunu (health paneli için) döndürür. */
export function getInFlightStatus() {
  return { lists: listInFlight.size, prices: priceInFlight.size, specs: specsInFlight.size };
}

/* ------------------------------------------------------------------ */
/* İstatistikler                                                       */
/* ------------------------------------------------------------------ */

async function computeStats() {
  const stats = {
    catalogPhones: 0, withPrice: 0, withSpecs: 0, lists: 0,
    lastPriceAt: null, lastSpecsAt: null, lastListAt: null, dataDir: DATA_DIR,
  };
  const [listFiles, phoneFiles] = await Promise.all([
    fs.readdir(LISTS_DIR).catch(() => []),
    fs.readdir(PHONES_DIR).catch(() => []),
  ]);
  const jsonListFiles = listFiles.filter((f) => f.endsWith('.json'));
  const jsonPhoneFiles = phoneFiles.filter((f) => f.endsWith('.json'));
  stats.lists = jsonListFiles.length;

  const runPool = async (items, concurrency, worker) => {
    let next = 0;
    const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
      while (next < items.length) {
        const item = items[next++];
        await worker(item);
      }
    });
    await Promise.all(workers);
  };

  await runPool(jsonListFiles, 16, async (f) => {
    const d = await readJson(path.join(LISTS_DIR, f));
    if (d?.fetchedAt && (!stats.lastListAt || d.fetchedAt > stats.lastListAt)) stats.lastListAt = d.fetchedAt;
  });
  await runPool(jsonPhoneFiles, 24, async (f) => {
    const d = await readJson(path.join(PHONES_DIR, f));
    if (!d) return;
    stats.catalogPhones++;
    if (d.price?.bestPrice) {
      stats.withPrice++;
      if (d.priceAt && (!stats.lastPriceAt || d.priceAt > stats.lastPriceAt)) stats.lastPriceAt = d.priceAt;
    }
    if (d.specs?.name) {
      stats.withSpecs++;
      if (d.specsAt && (!stats.lastSpecsAt || d.specsAt > stats.lastSpecsAt)) stats.lastSpecsAt = d.specsAt;
    }
  });
  return stats;
}

export async function getStats() {
  if (statsCache && Date.now() - statsCache.at < STATS_TTL) return { ...statsCache.stats };
  if (!statsInFlight) {
    const version = statsVersion;
    statsInFlight = computeStats()
      .then((stats) => {
        if (version === statsVersion) statsCache = { at: Date.now(), stats };
        return stats;
      })
      .finally(() => { statsInFlight = null; });
  }
  return { ...(await statsInFlight) };
}
