import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv } from './env.js';

// .env dosyasını import anında yükle, böylece aşağıdaki process.env okumaları
// .env üzerinden gelen DATA_DIR, PORT, HOST vb. değerleri alır.
loadEnv();

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PUBLIC_DIR = path.join(ROOT, 'public');
export const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(ROOT, 'data');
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

export const MIN_YEAR = 2023; // bu yıldan eski modeller taranmaz
export const MAX_PER_BRAND = 60; // marka başına değerlendirilecek en fazla aday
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
