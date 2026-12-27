import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from './env.js';

// .env dosyasını import anında yükle, böylece aşağıdaki process.env okumaları
// .env üzerinden gelen DATA_DIR, PORT, HOST vb. değerleri alır.
loadEnv();

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PUBLIC_DIR = path.join(ROOT, 'public');
export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
// Çalışma zamanı verileri (AI kullanım/geri bildirim kayıtları, geçici önbellekler) katalog verisinden ayrı tutulur.
export const CACHE_DIR = process.env.CACHE_DIR ? path.resolve(process.env.CACHE_DIR) : path.join(ROOT, '.runtime');
export const PORT = Number(process.env.PORT || 3000);
export const HOST = process.env.HOST || '0.0.0.0';
// Kanonik paylaşım adresi (ör. https://eniyitel.example). Boşsa istekteki Host başlığından türetilir.
export const SITE_URL = String(process.env.SITE_URL || '').trim().replace(/\/+$/, '');

export const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36';

/** Cache süreleri (ms) */
export const TTL = {
  list: 12 * 60 * 60 * 1000, // marka model listeleri: 12 saat
  specs: 14 * 24 * 60 * 60 * 1000, // teknik özellikler: 14 gün
  price: 12 * 60 * 60 * 1000, // Akakçe fiyatları: 12 saat
  priceMiss: 6 * 60 * 60 * 1000, // bulunamayan fiyatlar: 6 saat sonra yeniden denenir
};

export const MIN_YEAR = 2019; // bu yıldan eski modeller taranmaz
export const MAX_PER_BRAND = 120; // marka başına değerlendirilecek en fazla aday (2019+ eski modeller dahil)
export const FETCH_CONCURRENCY = 5; // eşzamanlı dış istek sayısı
export const MAX_LIVE_ENRICH = Number(process.env.MAX_LIVE_ENRICH || 70); // tek aramada canlı taranacak en fazla models
const rawLiveBatch = Number(process.env.LIVE_BATCH_SIZE || 15);
export const LIVE_BATCH_SIZE = Number.isFinite(rawLiveBatch) && rawLiveBatch >= 1 ? Math.floor(rawLiveBatch) : 15; // bir dalgada canlı taranacak model

/**
 * GSMArena marka listesi. id: GSMArena maker id, pages: taranacak liste sayfası.
 * Sıralama arayüzdeki popülerlik sırasıdır.
 */
export const BRANDS = [
  { slug: 'samsung', id: 9, name: 'Samsung', pages: 3, core: true },
  { slug: 'apple', id: 48, name: 'Apple', pages: 2, core: true },
  { slug: 'xiaomi', id: 80, name: 'Xiaomi', pages: 3, core: true },
  { slug: 'oppo', id: 82, name: 'Oppo', pages: 2, core: true },
  { slug: 'realme', id: 118, name: 'Realme', pages: 2, core: true },
  { slug: 'honor', id: 121, name: 'Honor', pages: 2, core: true },
  { slug: 'oneplus', id: 95, name: 'OnePlus', pages: 2, core: true },
  { slug: 'vivo', id: 98, name: 'Vivo', pages: 2, core: true },
  { slug: 'nothing', id: 128, name: 'Nothing', pages: 2, core: true },
  { slug: 'motorola', id: 4, name: 'Motorola', pages: 2, core: true },
  { slug: 'huawei', id: 58, name: 'Huawei', pages: 2, core: true },
  { slug: 'google', id: 107, name: 'Google', pages: 2, core: true },
  { slug: 'tecno', id: 120, name: 'Tecno', pages: 2, core: true },
  { slug: 'infinix', id: 119, name: 'Infinix', pages: 2, core: true },
  { slug: 'asus', id: 46, name: 'Asus', pages: 1, core: true },
  { slug: 'sony', id: 7, name: 'Sony', pages: 1, core: true },
  { slug: 'nokia', id: 1, name: 'Nokia', pages: 1, core: true },
  { slug: 'htc', id: 45, name: 'HTC', pages: 1, core: true },
  { slug: 'zte', id: 62, name: 'ZTE', pages: 1, core: true },
  { slug: 'tcl', id: 123, name: 'TCL', pages: 1, core: true },
  { slug: 'meizu', id: 74, name: 'Meizu', pages: 1, core: true },
  { slug: 'umidigi', id: 135, name: 'Umidigi', pages: 1 },
  { slug: 'doogee', id: 129, name: 'Doogee', pages: 1 },
  { slug: 'blackview', id: 116, name: 'Blackview', pages: 1 },
  { slug: 'cubot', id: 130, name: 'Cubot', pages: 1 },
  { slug: 'oukitel', id: 132, name: 'Oukitel', pages: 1 },
  { slug: 'itel', id: 131, name: 'Itel', pages: 1 },
  { slug: 'oscal', id: 134, name: 'Oscal', pages: 1 },
  { slug: 'alcatel', id: 5, name: 'Alcatel', pages: 1 },
  { slug: 'hotwav', id: 138, name: 'Hotwav', pages: 1 },
  { slug: 'rugone', id: 136, name: 'RugOne', pages: 1 },
  { slug: 'zeed', id: 137, name: 'Zeed', pages: 1 },
  { slug: 'micromax', id: 66, name: 'Micromax', pages: 1 },
  { slug: 'lg', id: 20, name: 'LG', pages: 1 },
  { slug: 'lenovo', id: 73, name: 'Lenovo', pages: 1 },
];

export const BRAND_BY_SLUG = new Map(BRANDS.map((b) => [b.slug, b]));

/** Arayüzde ana listede gösterilecek popüler markalar */
export const POPULAR_BRAND_COUNT = 14;

/** Marka seçilmediğinde taranacak çekirdek markalar (core: true) */
export const CORE_BRAND_COUNT = 21;

export const SOURCES = {
  gsmarena: 'GSMArena',
  akakce: 'Akakçe',
};

/**
 * Kullanıcının seçebileceği tarama limit profilleri.
 * Etkin canlı model sayısı ve dalga boyutu, seçilen marka sayısına göre otomatik dengelenir.
 */
export const SCAN_MODES = {
  hizli: { key: 'hizli', label: 'Hızlı', maxLive: 40, batch: 10, perBrand: 4, minLive: 8, desc: 'Daha az model, en hızlı sonuç' },
  dengeli: { key: 'dengeli', label: 'Dengeli', maxLive: 70, batch: 15, perBrand: 6, minLive: 15, desc: 'Hız ve kapsam dengesi (önerilen)' },
  genis: { key: 'genis', label: 'Geniş', maxLive: 150, batch: 24, perBrand: 12, minLive: 24, desc: 'Daha çok model, daha geniş tarama' },
};

export function normalizeScanMode(mode) {
  const raw = String(mode || '').trim().toLowerCase();
  if (raw === 'hizli' || raw === 'hızlı' || raw === 'fast') return 'hizli';
  if (raw === 'genis' || raw === 'geniş' || raw === 'wide' || raw === 'full') return 'genis';
  return 'dengeli';
}

/**
 * Seçilen moda ve taranacak marka sayısına göre canlı tarama planını hesaplar.
 * Az marka seçilince boşa istek atılmaz; çok markada üst sınır korunur.
 */
export function resolveScanPlan(mode, brandCount, { maxLiveCap = Math.max(MAX_LIVE_ENRICH, SCAN_MODES.genis.maxLive) } = {}) {
  const key = normalizeScanMode(mode);
  const cfg = SCAN_MODES[key];
  const count = Math.max(1, Math.floor(Number(brandCount) || 1));
  const cap = Math.max(1, Math.floor(Number(maxLiveCap) || MAX_LIVE_ENRICH));
  const rawLive = Math.max(cfg.minLive, Math.min(cfg.maxLive, count * cfg.perBrand));
  const maxLive = Math.max(1, Math.min(cap, rawLive));
  const ratio = cfg.maxLive > 0 ? maxLive / cfg.maxLive : 1;
  const batch = Math.max(4, Math.min(30, Math.round(cfg.batch * ratio), maxLive));
  return { mode: key, label: cfg.label, maxLive, batch, brandCount: count };
}

/**
 * Çalışma zamanı yapılandırmasını doğrular (gizli anahtar değerleri döndürmez).
 * Geçersiz ortam değişkenleri güvenli varsayılana düşer; raporlama/health için özet döner.
 */
export function validateConfig(env = process.env) {
  const issues = [];
  const warnings = [];
  const positiveInt = (name, value, fallback, { min = 1, max = 1_000_000 } = {}) => {
    const n = Number(value);
    if (value == null || value === '') return fallback;
    if (!Number.isFinite(n) || n < min || n > max) {
      issues.push(`${name} geçersiz (${String(value).slice(0, 24)}); ${fallback} kullanılıyor.`);
      return fallback;
    }
    return Math.floor(n);
  };
  const port = positiveInt('PORT', env.PORT, 3000, { min: 1, max: 65535 });
  const host = String(env.HOST || '0.0.0.0').trim() || '0.0.0.0';
  if (/[\s/]/.test(host)) issues.push('HOST geçersiz; 0.0.0.0 kullanılıyor.');
  const maxLive = positiveInt('MAX_LIVE_ENRICH', env.MAX_LIVE_ENRICH, 70, { min: 1, max: 500 });
  const liveBatch = positiveInt('LIVE_BATCH_SIZE', env.LIVE_BATCH_SIZE, 15, { min: 1, max: 100 });
  const aiTimeout = positiveInt('AI_REQUEST_TIMEOUT_MS', env.AI_REQUEST_TIMEOUT_MS, 18000, { min: 1000, max: 120000 });
  const aiTotal = positiveInt('AI_TOTAL_TIMEOUT_MS', env.AI_TOTAL_TIMEOUT_MS, 26000, { min: 2000, max: 180000 });
  if (aiTimeout > aiTotal) warnings.push('AI_REQUEST_TIMEOUT_MS toplam süreden büyük; sağlayıcı bütçesi toplamla sınırlanır.');
  const siteUrl = String(env.SITE_URL || '').trim();
  if (siteUrl && !/^https?:\/\/[^/\s]+/i.test(siteUrl)) {
    issues.push('SITE_URL http(s) adresi değil; yok sayılıyor.');
  }
  const cacheDir = env.CACHE_DIR ? path.resolve(String(env.CACHE_DIR)) : path.join(ROOT, '.runtime');
  const dataDir = env.DATA_DIR ? path.resolve(String(env.DATA_DIR)) : path.join(ROOT, 'data');
  if (cacheDir === dataDir) warnings.push('CACHE_DIR ile DATA_DIR aynı; çalışma zamanı önbelleği katalog verisinden ayrılmalı.');
  return {
    ok: issues.length === 0,
    issues,
    warnings,
    settings: {
      port, host, dataDir: path.relative(ROOT, dataDir) || '.', cacheDir: path.relative(ROOT, cacheDir) || '.',
      minYear: MIN_YEAR, maxPerBrand: MAX_PER_BRAND, maxLiveEnrich: maxLive, liveBatchSize: liveBatch,
      fetchConcurrency: FETCH_CONCURRENCY, aiTimeoutMs: aiTimeout, aiTotalTimeoutMs: aiTotal,
      scanModes: Object.keys(SCAN_MODES),
    },
  };
}

/** Sağlık uçları için özet model/yıllandırma bilgisi (yol sızdırmaz). */
export function getCatalogInfo() {
  return {
    maxLiveEnrich: MAX_LIVE_ENRICH,
    liveBatchSize: LIVE_BATCH_SIZE,
    maxPerBrand: MAX_PER_BRAND,
    minYear: MIN_YEAR,
    brands: BRANDS.length,
    scanModes: SCAN_MODES,
  };
}
