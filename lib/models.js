import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR, BRAND_BY_SLUG, BRANDS } from './config.js';
import { isFoldableName, foldableType } from './foldables.js';
import { getBrandList } from './store.js';
import { isGsBlocked, isReaderBlocked } from './gsmarena.js';

const LISTS_DIR = path.join(DATA_DIR, 'lists');
const PHONES_DIR = path.join(DATA_DIR, 'phones');
const CACHE_MS = 60 * 1000;
const LIVE_REFRESH_AFTER_MS = 5 * 60 * 1000;
let cache = null;
let liveRefreshPromise = null;
let liveRefreshStartedAt = 0;
let liveRefreshDoneAt = 0;
let lastCacheClearAt = 0;
let liveProgress = {
  targets: [], done: 0, total: 0, current: null, updated: [], failed: [],
  startedAt: 0, doneAt: 0, perBrand: {},
};

// Telefon kayıtlarından yalnızca listeleme için gereken alanları kısa süre bellekte tut.
// Böylece canlı yenileme sırasında katalog her tazelendiğinde tüm telefon kayıtları yeniden okunmaz.
const PHONE_META_TTL = 60 * 1000;
const phoneMeta = new Map(); // id -> { at, meta }

async function readPhoneMeta(id) {
  const cached = phoneMeta.get(id);
  if (cached && Date.now() - cached.at < PHONE_META_TTL) return cached.meta;
  const entry = await readJson(path.join(PHONES_DIR, `${id}.json`));
  if (!entry) {
    phoneMeta.set(id, { at: Date.now(), meta: null });
    return null;
  }
  const cleanSpecName = (s) => (s ? String(s).replace(/\s*-\s*Full\s+(?:phone|tablet|watch)\s+specifications\s*$/i, '').trim() : null);
  const rawNames = `${entry.name || ''} ${entry.specs?.name || ''}`;
  let specKind = entry.specKind || 'phone';
  if (/\bFull\s+tablet\s+specifications\b/i.test(rawNames)) specKind = 'tablet';
  else if (/\bFull\s+watch\s+specifications\b/i.test(rawNames)) specKind = 'watch';
  const best = entry.price?.bestPrice;
  const announcedTs = Number(entry.announcedTs) || 0;
  const meta = {
    image: entry.image || null,
    url: entry.url || null,
    entryName: cleanSpecName(entry.name),
    aliases: Array.isArray(entry.aliases) ? entry.aliases : [],
    specsName: cleanSpecName(entry.specs?.name),
    specKind,
    announced: entry.announced || null,
    announcedTs,
    announcedYear: Number(entry.announcedYear) || (announcedTs ? new Date(announcedTs).getUTCFullYear() : 0),
    price: best >= 1000 ? best : null,
    offerCount: Number(entry.price?.offerCount) || 0,
    priceUrl: entry.price?.cheapest?.url || null,
    hasSpecs: !!entry.specs?.name,
    priceAt: entry.priceAt || entry.price?.fetchedAt || null,
  };
  phoneMeta.set(id, { at: Date.now(), meta });
  return meta;
}

/**
 * 2010–2015 arası ikonik modeller: marka listeleri ağırlıklı olarak 2016+ modelleri içerdiği için
 * "En efsane telefon" anketinin 2010'dan başlayan aramasını bu kürasyon tamamlar.
 * [id, ad, marka slug, marka adı, yıl]
 */
const LEGACY_SEED = [
  ['legacy-iphone-4', 'Apple iPhone 4', 'apple', 'Apple', 2010],
  ['legacy-galaxy-s', 'Samsung Galaxy S', 'samsung', 'Samsung', 2010],
  ['legacy-htc-desire', 'HTC Desire', 'htc', 'HTC', 2010],
  ['legacy-nexus-one', 'Google Nexus One', 'google', 'Google', 2010],
  ['legacy-nokia-n8', 'Nokia N8', 'nokia', 'Nokia', 2010],
  ['legacy-xperia-x10', 'Sony Ericsson Xperia X10', 'sony-ericsson', 'Sony Ericsson', 2010],
  ['legacy-lg-optimus-one', 'LG Optimus One', 'lg', 'LG', 2010],
  ['legacy-bold-9780', 'BlackBerry Bold 9780', 'blackberry', 'BlackBerry', 2010],
  ['legacy-motorola-droid-x', 'Motorola Droid X', 'motorola', 'Motorola', 2010],
  ['legacy-iphone-4s', 'Apple iPhone 4S', 'apple', 'Apple', 2011],
  ['legacy-galaxy-s2', 'Samsung Galaxy S II', 'samsung', 'Samsung', 2011],
  ['legacy-galaxy-note', 'Samsung Galaxy Note', 'samsung', 'Samsung', 2011],
  ['legacy-htc-sensation', 'HTC Sensation', 'htc', 'HTC', 2011],
  ['legacy-xperia-arc', 'Sony Ericsson Xperia Arc', 'sony-ericsson', 'Sony Ericsson', 2011],
  ['legacy-lg-optimus-2x', 'LG Optimus 2X', 'lg', 'LG', 2011],
  ['legacy-nokia-n9', 'Nokia N9', 'nokia', 'Nokia', 2011],
  ['legacy-lumia-800', 'Nokia Lumia 800', 'nokia', 'Nokia', 2011],
  ['legacy-atrix-4g', 'Motorola Atrix 4G', 'motorola', 'Motorola', 2011],
  ['legacy-xiaomi-mi-1', 'Xiaomi Mi 1', 'xiaomi', 'Xiaomi', 2011],
  ['legacy-bold-9900', 'BlackBerry Bold 9900', 'blackberry', 'BlackBerry', 2011],
  ['legacy-galaxy-nexus', 'Samsung Galaxy Nexus', 'samsung', 'Samsung', 2011],
  ['legacy-iphone-5', 'Apple iPhone 5', 'apple', 'Apple', 2012],
  ['legacy-galaxy-s3', 'Samsung Galaxy S III', 'samsung', 'Samsung', 2012],
  ['legacy-galaxy-note-2', 'Samsung Galaxy Note II', 'samsung', 'Samsung', 2012],
  ['legacy-htc-one-x', 'HTC One X', 'htc', 'HTC', 2012],
  ['legacy-xperia-s', 'Sony Xperia S', 'sony', 'Sony', 2012],
  ['legacy-lg-optimus-g', 'LG Optimus G', 'lg', 'LG', 2012],
  ['legacy-lumia-920', 'Nokia Lumia 920', 'nokia', 'Nokia', 2012],
  ['legacy-nexus-4', 'Google Nexus 4', 'google', 'Google', 2012],
  ['legacy-xiaomi-mi-2', 'Xiaomi Mi 2', 'xiaomi', 'Xiaomi', 2012],
  ['legacy-oppo-find-5', 'Oppo Find 5', 'oppo', 'Oppo', 2012],
  ['legacy-razr-maxx', 'Motorola RAZR Maxx', 'motorola', 'Motorola', 2012],
  ['legacy-ascend-p1', 'Huawei Ascend P1', 'huawei', 'Huawei', 2012],
  ['legacy-iphone-5s', 'Apple iPhone 5s', 'apple', 'Apple', 2013],
  ['legacy-iphone-5c', 'Apple iPhone 5c', 'apple', 'Apple', 2013],
  ['legacy-galaxy-s4', 'Samsung Galaxy S4', 'samsung', 'Samsung', 2013],
  ['legacy-galaxy-note-3', 'Samsung Galaxy Note 3', 'samsung', 'Samsung', 2013],
  ['legacy-htc-one-m7', 'HTC One M7', 'htc', 'HTC', 2013],
  ['legacy-xperia-z', 'Sony Xperia Z', 'sony', 'Sony', 2013],
  ['legacy-xperia-z1', 'Sony Xperia Z1', 'sony', 'Sony', 2013],
  ['legacy-lg-g2', 'LG G2', 'lg', 'LG', 2013],
  ['legacy-nexus-5', 'Google Nexus 5', 'google', 'Google', 2013],
  ['legacy-moto-g-2013', 'Motorola Moto G (2013)', 'motorola', 'Motorola', 2013],
  ['legacy-moto-x-2013', 'Motorola Moto X (2013)', 'motorola', 'Motorola', 2013],
  ['legacy-lumia-1020', 'Nokia Lumia 1020', 'nokia', 'Nokia', 2013],
  ['legacy-lumia-1520', 'Nokia Lumia 1520', 'nokia', 'Nokia', 2013],
  ['legacy-xiaomi-mi-3', 'Xiaomi Mi 3', 'xiaomi', 'Xiaomi', 2013],
  ['legacy-oppo-n1', 'Oppo N1', 'oppo', 'Oppo', 2013],
  ['legacy-ascend-p6', 'Huawei Ascend P6', 'huawei', 'Huawei', 2013],
  ['legacy-iphone-6', 'Apple iPhone 6', 'apple', 'Apple', 2014],
  ['legacy-iphone-6-plus', 'Apple iPhone 6 Plus', 'apple', 'Apple', 2014],
  ['legacy-galaxy-s5', 'Samsung Galaxy S5', 'samsung', 'Samsung', 2014],
  ['legacy-galaxy-note-4', 'Samsung Galaxy Note 4', 'samsung', 'Samsung', 2014],
  ['legacy-htc-one-m8', 'HTC One M8', 'htc', 'HTC', 2014],
  ['legacy-xperia-z3', 'Sony Xperia Z3', 'sony', 'Sony', 2014],
  ['legacy-lg-g3', 'LG G3', 'lg', 'LG', 2014],
  ['legacy-nexus-6', 'Google Nexus 6', 'google', 'Google', 2014],
  ['legacy-oneplus-one', 'OnePlus One', 'oneplus', 'OnePlus', 2014],
  ['legacy-xiaomi-mi-4', 'Xiaomi Mi 4', 'xiaomi', 'Xiaomi', 2014],
  ['legacy-redmi-note', 'Xiaomi Redmi Note', 'xiaomi', 'Xiaomi', 2014],
  ['legacy-huawei-mate-7', 'Huawei Mate 7', 'huawei', 'Huawei', 2014],
  ['legacy-oppo-find-7', 'Oppo Find 7', 'oppo', 'Oppo', 2014],
  ['legacy-lumia-930', 'Nokia Lumia 930', 'nokia', 'Nokia', 2014],
  ['legacy-iphone-6s', 'Apple iPhone 6s', 'apple', 'Apple', 2015],
  ['legacy-iphone-6s-plus', 'Apple iPhone 6s Plus', 'apple', 'Apple', 2015],
  ['legacy-galaxy-s6', 'Samsung Galaxy S6', 'samsung', 'Samsung', 2015],
  ['legacy-galaxy-s6-edge', 'Samsung Galaxy S6 edge', 'samsung', 'Samsung', 2015],
  ['legacy-galaxy-note-5', 'Samsung Galaxy Note 5', 'samsung', 'Samsung', 2015],
  ['legacy-htc-one-m9', 'HTC One M9', 'htc', 'HTC', 2015],
  ['legacy-xperia-z5', 'Sony Xperia Z5', 'sony', 'Sony', 2015],
  ['legacy-lg-g4', 'LG G4', 'lg', 'LG', 2015],
  ['legacy-nexus-6p', 'Google Nexus 6P', 'google', 'Google', 2015],
  ['legacy-nexus-5x', 'Google Nexus 5X', 'google', 'Google', 2015],
  ['legacy-oneplus-2', 'OnePlus 2', 'oneplus', 'OnePlus', 2015],
  ['legacy-huawei-p8', 'Huawei P8', 'huawei', 'Huawei', 2015],
  ['legacy-huawei-mate-8', 'Huawei Mate 8', 'huawei', 'Huawei', 2015],
  ['legacy-honor-7', 'Honor 7', 'honor', 'Honor', 2015],
  ['legacy-asus-zenfone-2', 'Asus ZenFone 2', 'asus', 'Asus', 2015],
  ['legacy-moto-x-style', 'Motorola Moto X Style', 'motorola', 'Motorola', 2015],
  ['legacy-lumia-950', 'Microsoft Lumia 950', 'microsoft', 'Microsoft', 2015],
  ['legacy-lumia-950-xl', 'Microsoft Lumia 950 XL', 'microsoft', 'Microsoft', 2015],
];

const LEGACY_MODELS = LEGACY_SEED.map(([id, name, maker, makerName, year]) => ({
  id,
  name,
  maker,
  makerName,
  image: null,
  url: null,
  announced: String(year),
  announcedTs: Date.UTC(year, 5, 15),
  announcedYear: year,
  foldable: isFoldableName(name),
  foldableType: isFoldableName(name) ? foldableType(name) : null,
  chipset: null,
  displayIn: null,
  batteryMah: null,
  price: null,
  offerCount: 0,
  priceUrl: null,
  hasSpecs: false,
  priceAt: null,
  legacy: true,
}));

async function readJson(file) {
  try {
    return JSON.parse(await fs.readFile(file, 'utf8'));
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('[models] okunamadı', file, err.message);
    return null;
  }
}

export function clearModelsCache() {
  cache = null;
}

/** Tek bir modelin kayıt önbelleğini düşürür (ör. canlı özellikler alındıktan sonra adı güncellensin). */
export function invalidatePhoneMeta(id) {
  phoneMeta.delete(String(id));
  cache = null;
}

function clearModelsCacheThrottled() {
  if (Date.now() - lastCacheClearAt < 15000) return;
  lastCacheClearAt = Date.now();
  cache = null;
}

export function getLiveStatus() {
  return {
    refreshing: !!liveRefreshPromise,
    lastRefreshStartedAt: liveRefreshStartedAt || null,
    lastRefreshDoneAt: liveRefreshDoneAt || null,
    progress: {
      targets: [...liveProgress.targets],
      done: liveProgress.done,
      total: liveProgress.total,
      current: liveProgress.current,
      updated: [...liveProgress.updated],
      failed: [...liveProgress.failed],
      startedAt: liveProgress.startedAt || null,
      doneAt: liveProgress.doneAt || null,
      perBrand: { ...liveProgress.perBrand },
    },
  };
}

/**
 * Marka listelerini internetten (GSMArena doğrudan veya r.jina.ai okuyucusu üzerinden) canlı yeniler.
 * İstekleri bloke etmemek için arka planda sırayla çalışır; her marka güncellendikçe model önbelleği tazelenir.
 * `slugs` verilirse yalnızca o markalar kontrollü biçimde yenilenir.
 */
export function startLiveRefresh({ force = false, slugs = null } = {}) {
  if (liveRefreshPromise) return { started: false, refreshing: true, live: getLiveStatus() };
  if (!force && liveRefreshStartedAt && Date.now() - liveRefreshStartedAt < LIVE_REFRESH_AFTER_MS) {
    return { started: false, refreshing: false, live: getLiveStatus() };
  }
  liveRefreshStartedAt = Date.now();
  liveRefreshPromise = (async () => {
    let targets = Array.isArray(slugs) && slugs.length ? slugs : null;
    if (!targets) {
      const existing = new Set(
        (await fs.readdir(LISTS_DIR).catch(() => []))
          .filter((f) => f.endsWith('.json'))
          .map((f) => f.replace(/\.json$/, ''))
      );
      targets = [
        ...BRANDS.filter((b) => existing.has(b.slug)).map((b) => b.slug),
        ...BRANDS.filter((b) => b.core && !existing.has(b.slug)).map((b) => b.slug),
      ];
    }
    liveProgress = {
      targets: [...targets], done: 0, total: targets.length, current: null,
      updated: [], failed: [], startedAt: liveRefreshStartedAt, doneAt: 0, perBrand: {},
    };
    for (const slug of targets) {
      if (isGsBlocked() && isReaderBlocked()) break;
      liveProgress.current = slug;
      liveProgress.perBrand[slug] = { state: 'running', startedAt: Date.now() };
      try {
        const res = await getBrandList(slug, { force: true, maxAge: 0, maxPages: 1 });
        if (res.source === 'live') {
          clearModelsCacheThrottled();
          liveProgress.updated.push(slug);
          liveProgress.perBrand[slug] = { state: 'updated', source: res.source, via: res.via || null, at: Date.now() };
        } else {
          liveProgress.perBrand[slug] = { state: 'cached', error: res.error || null, at: Date.now() };
        }
      } catch (err) {
        liveProgress.failed.push(slug);
        liveProgress.perBrand[slug] = { state: 'failed', error: String(err.message || err).slice(0, 160), at: Date.now() };
      }
      liveProgress.done++;
      if (isReaderBlocked() && isGsBlocked()) break;
    }
    liveProgress.current = null;
    liveProgress.doneAt = Date.now();
  })().finally(() => {
    liveRefreshPromise = null;
    liveRefreshDoneAt = Date.now();
    clearModelsCache();
  });
  return { started: true, refreshing: true, live: getLiveStatus() };
}

/**
 * GSMArena model kimlikleri zamanla artar. Okuyucu listesinden gelen ve duyuru tarihi bilinmeyen
 * modeller için bilinen (kimlik, tarih) çiftlerinden enterpolasyonla duyuru tarihi tahmin edilir.
 */
function estimateMissingDates(models) {
  const anchorMap = new Map();
  for (const m of models) {
    if (m.announcedEstimated || !m.announcedTs || !m.announcedYear) continue;
    const n = Number(m.id);
    if (!Number.isFinite(n) || anchorMap.has(n)) continue;
    if (m.announcedTs < Date.UTC(2008, 0, 1) || m.announcedTs > Date.now() + 365 * 86400000) continue;
    anchorMap.set(n, m.announcedTs);
  }
  const anchors = [...anchorMap.entries()].sort((a, b) => a[0] - b[0]);
  const START_2010 = Date.UTC(2010, 0, 1);
  const now = Date.now();

  for (const m of models) {
    if (m.announcedTs && m.announcedYear) continue;
    const n = Number(m.id);
    if (!Number.isFinite(n) || !anchors.length) {
      m.announcedTs = now;
      m.announcedYear = new Date(now).getUTCFullYear();
      m.announcedEstimated = true;
      continue;
    }
    let ts;
    if (n <= anchors[0][0]) {
      const span = Math.min(anchors.length - 1, 60);
      const [ia, ta] = anchors[0];
      const [ib, tb] = anchors[span];
      const slope = span > 0 ? (tb - ta) / Math.max(1, ib - ia) : 0;
      ts = slope > 0 ? ta - (ia - n) * slope : ta;
    } else if (n >= anchors[anchors.length - 1][0]) {
      const last = anchors.length - 1;
      const prev = Math.max(0, last - 100);
      const [ia, ta] = anchors[prev];
      const [ib, tb] = anchors[last];
      const slope = ib > ia ? (tb - ta) / (ib - ia) : 0;
      ts = slope > 0 ? tb + (n - ib) * slope : tb;
      if (ts > now) ts = now;
    } else {
      let lo = 0;
      let hi = anchors.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (anchors[mid][0] <= n) lo = mid;
        else hi = mid;
      }
      const [ia, ta] = anchors[lo];
      const [ib, tb] = anchors[hi];
      ts = ib > ia ? ta + ((tb - ta) * (n - ia)) / (ib - ia) : ta;
    }
    if (ts < START_2010) {
      m.announcedTs = 0;
      m.announcedYear = 0;
      m.announcedEstimated = true;
      continue;
    }
    m.announcedTs = Math.round(ts);
    m.announcedYear = new Date(m.announcedTs).getUTCFullYear();
    m.announcedEstimated = true;
  }
}

/**
 * 2020 ve sonrası tüm telefon modellerini (marka listeleri + telefon önbelleği) döndürür.
 * Sonuçlar yeni duyurulanlardan eskiye doğru sıralanır.
 */
export async function listModels({ since = 2020, force = false } = {}) {
  const minSince = Math.max(2010, Number.isFinite(Number(since)) ? Number(since) : 2020);
  if (!force && cache && Date.now() - cache.at < CACHE_MS) {
    return cache.models.filter((m) => m.announcedYear >= minSince);
  }

  const listFiles = (await fs.readdir(LISTS_DIR).catch(() => [])).filter((f) => f.endsWith('.json'));
  const byId = new Map();

  for (const file of listFiles) {
    const data = await readJson(path.join(LISTS_DIR, file));
    if (!data || !Array.isArray(data.phones)) continue;
    const slug = data.slug || file.replace(/\.json$/, '');
    const brandInfo = BRAND_BY_SLUG.get(slug);
    for (const p of data.phones) {
      if (!p || p.kind !== 'phone' || !p.name || !p.id) continue;
      const year = Number(p.announcedYear) || 0;
      // Yılı bilinmeyen (okuyucudan yeni keşfedilen) modeller 0 ile gelir; aşağıda model kimliğinden tahmin edilir
      if (year && year < 2010) continue;
      const key = String(p.id);
      if (byId.has(key)) continue;
      byId.set(key, {
        id: key,
        name: p.name,
        shortName: p.shortName || null,
        aliases: Array.isArray(p.aliases) ? p.aliases : [],
        maker: slug,
        makerName: brandInfo?.name || slug,
        image: p.image || null,
        url: p.url || null,
        announced: p.announced || null,
        announcedTs: Number(p.announcedTs) || 0,
        announcedYear: year,
        foldable: isFoldableName(p.name),
        foldableType: isFoldableName(p.name) ? foldableType(p.name) : null,
        chipset: p.brief?.chipset || null,
        displayIn: p.brief?.displayIn || null,
        batteryMah: p.brief?.batteryMah || null,
        price: null,
        offerCount: 0,
        priceUrl: null,
        hasSpecs: false,
        priceAt: null,
      });
    }
  }

  // Önbellekteki telefon kayıtlarından fiyat / özellik / görsel bilgilerini birleştir
  const ids = [...byId.keys()];
  const chunk = 80;
  for (let i = 0; i < ids.length; i += chunk) {
    await Promise.all(ids.slice(i, i + chunk).map(async (id) => {
      const meta = await readPhoneMeta(id);
      if (!meta) return;
      const m = byId.get(id);
      if (!m) return;
      // Ürün sayfası bu cihazın tablet/saat olduğunu gösterdiyse telefondan dışla
      if (meta.specKind && meta.specKind !== 'phone') {
        m.excluded = true;
        return;
      }
      if (meta.image && !m.image) m.image = meta.image;
      if (meta.url && !m.url) m.url = meta.url;
      // Canlı ürün sayfasından alınmış daha doğru ad varsa listedeki adı alias olarak koru
      if (meta.specsName && meta.entryName && meta.entryName !== m.name) {
        const aliases = new Set([...(m.aliases || []), m.name, ...meta.aliases, meta.specsName].filter(Boolean));
        aliases.delete(meta.entryName);
        m.name = meta.entryName;
        m.aliases = [...aliases];
      }
      // Ürün sayfasından alınmış kesin duyuru tarihi, tahmini tarihin önüne geçer
      if (meta.announcedTs && (!m.announcedTs || m.announcedEstimated)) {
        m.announcedTs = meta.announcedTs;
        m.announcedYear = meta.announcedYear || new Date(meta.announcedTs).getUTCFullYear();
        m.announcedEstimated = false;
        if (meta.announced) m.announced = meta.announced;
      } else {
        if (meta.announced && !m.announced) m.announced = meta.announced;
        if (!m.announcedYear && meta.announcedTs) {
          m.announcedTs = meta.announcedTs;
          m.announcedYear = meta.announcedYear || new Date(meta.announcedTs).getUTCFullYear();
        }
      }
      if (meta.price) {
        m.price = meta.price;
        m.offerCount = meta.offerCount;
        m.priceUrl = meta.priceUrl;
      }
      m.hasSpecs = meta.hasSpecs;
      m.priceAt = meta.priceAt;
    }));
  }

  estimateMissingDates([...byId.values()]);

  for (const legacy of LEGACY_MODELS) {
    if (!byId.has(legacy.id)) byId.set(legacy.id, legacy);
  }

  const models = [...byId.values()]
    .filter((m) => !m.excluded && m.announcedYear >= 2010)
    .sort((a, b) => (b.announcedTs || 0) - (a.announcedTs || 0) || a.name.localeCompare(b.name, 'tr'));

  cache = { at: Date.now(), models };
  return models.filter((m) => m.announcedYear >= minSince);
}
