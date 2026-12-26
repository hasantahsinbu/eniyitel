import fs from 'node:fs';
import path from 'node:path';
import { BRANDS, PUBLIC_DIR, BRAND_BY_SLUG } from './config.js';
import { listModels } from './models.js';
import { getPhoneDetail } from './pipeline.js';
import { getPollResults } from './polls.js';

const TR_MAP = { 'İ': 'i', 'I': 'i', 'ı': 'i', 'Ğ': 'g', 'ğ': 'g', 'Ü': 'u', 'ü': 'u', 'Ş': 's', 'ş': 's', 'Ö': 'o', 'ö': 'o', 'Ç': 'c', 'ç': 'c' };
const normalize = (s) => String(s || '').replace(/[İIıĞğÜüŞşÖöÇç]/g, (c) => TR_MAP[c] || c).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const clampNum = (v, min, max) => Math.max(min, Math.min(max, v));

let markalarCache = null;
function loadMarkalar() {
  if (markalarCache) return markalarCache;
  try {
    const json = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'data', 'brands.json'), 'utf8'));
    markalarCache = {
      STATUSES: Array.isArray(json.statuses) ? json.statuses : [],
      BRANDS: Array.isArray(json.brands) ? json.brands : [],
    };
  } catch (err) {
    console.error('[ai-tools] marka verisi okunamadı:', err.message);
    markalarCache = null;
  }
  return markalarCache;
}

function truncate(v, max = 220) {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? s.slice(0, max - 1) + '…' : s;
}

/** Soğuk sohbet bağlamı için ürün detayını küçültür. */
export function compactDetail(detail) {
  if (!detail) return null;
  const f = detail.features || {};
  const sections = detail.specs?.sections || {};
  const wanted = ['Display', 'Platform', 'Main Camera', 'Selfie camera', 'Battery', 'Memory', 'Body', 'Sound', 'Comms'];
  const miniSections = {};
  for (const name of wanted) {
    const sec = sections[name];
    if (!sec || typeof sec !== 'object') continue;
    miniSections[name] = {};
    let n = 0;
    for (const [label, value] of Object.entries(sec)) {
      if (!value || String(value).trim() === '-' || /^sar/i.test(label) || /bands/i.test(label)) continue;
      miniSections[name][label] = truncate(value, 200);
      if (++n >= 7) break;
    }
    if (!Object.keys(miniSections[name]).length) delete miniSections[name];
  }
  return {
    id: String(detail.id),
    name: detail.name,
    makerName: detail.makerName || detail.maker || null,
    announced: detail.announced || null,
    url: detail.url || detail.sources?.gsmarena || null,
    price: detail.price?.bestPrice
      ? {
          bestPrice: detail.price.bestPrice,
          offerCount: detail.price.offerCount || 0,
          storageGB: detail.price.storageGB || null,
          cheapestUrl: detail.price.cheapest?.url || null,
        }
      : null,
    features: {
      chipset: f.chipset?.label || null,
      display: f.display?.chip || null,
      battery: f.battery?.summary || null,
      camera: f.camera?.summary || null,
      video: f.camera?.videoLabel || null,
      software: f.software?.summary || null,
      water: f.water?.ip || null,
      weightG: f.body?.weightG ?? f.compact?.weightG ?? null,
      has5g: !!f.has5g,
      hasNfc: !!f.hasNfc,
      updatesYears: f.software?.updatesYears ?? null,
      hasOis: !!f.camera?.hasOis,
      hasTele: !!f.camera?.hasTele,
    },
    specs: {
      quick: detail.specs?.quick || {},
      sections: miniSections,
    },
    sources: {
      gsmarena: detail.sources?.gsmarena || detail.url || null,
      specsAt: detail.sources?.specsAt || null,
      liveSpecs: detail.sources?.liveSpecs || null,
    },
  };
}

function findBrand(value) {
  const q = normalize(value);
  if (!q) return null;
  return BRANDS.find((b) => b.slug === q || normalize(b.name) === q) || null;
}

export async function searchPhones(args = {}) {
  const query = String(args.query ?? '').slice(0, 120).trim();
  const brand = args.brand ? findBrand(args.brand) : null;
  if (args.brand && !brand) return { error: 'Bilinmeyen marka', brands: BRANDS.map((b) => b.slug) };
  const limit = clampNum(Math.round(Number(args.limit) || 8), 1, 12);
  const since = clampNum(Math.round(Number(args.since) || 2010), 2010, new Date().getFullYear());
  const foldable = typeof args.foldable === 'boolean' ? args.foldable : null;
  const maxPrice = Number(args.maxPrice) > 0 ? Number(args.maxPrice) : null;
  const minPrice = Number(args.minPrice) > 0 ? Number(args.minPrice) : null;
  const words = normalize(query).split(/\s+/).filter(Boolean);

  const models = await listModels({ since });
  let priceExcluded = 0;
  let list = models.filter((m) => {
    if (brand && m.maker !== brand.slug) return false;
    if (foldable === true && !m.foldable) return false;
    if (foldable === false && m.foldable) return false;
    if (words.length) {
      const hay = normalize([
        m.name, m.shortName, ...(Array.isArray(m.aliases) ? m.aliases : []),
        m.makerName, m.maker, m.announced, m.announcedYear, m.chipset,
        m.foldable ? 'katlanabilir foldable fold flip' : '',
      ].join(' '));
      const compact = hay.replace(/ /g, '');
      if (!words.every((w) => hay.includes(w) || compact.includes(w))) return false;
    }
    if (maxPrice != null || minPrice != null) {
      if (!(m.price > 0)) { priceExcluded++; return false; }
      if (maxPrice != null && m.price > maxPrice) return false;
      if (minPrice != null && m.price < minPrice) return false;
    }
    return true;
  });

  list = list.sort((a, b) => (b.announcedTs || 0) - (a.announcedTs || 0) || a.name.localeCompare(b.name, 'tr'));
  const total = list.length;
  const results = list.slice(0, limit).map((m) => ({
    id: m.id,
    name: m.name,
    makerName: m.makerName,
    announced: m.announced || (m.announcedYear ? String(m.announcedYear) : null),
    announcedYear: m.announcedYear || null,
    price: m.price || null,
    foldable: !!m.foldable,
    chipset: m.chipset || null,
    displayIn: m.displayIn || null,
    batteryMah: m.batteryMah || null,
    url: m.url || null,
  }));
  const notes = [];
  if (total > results.length) notes.push(`Toplam ${total} sonuçtan ilk ${results.length} tanesi gösteriliyor.`);
  if (priceExcluded) notes.push(`Fiyatı önbellekte olmayan ${priceExcluded} model fiyat filtresi nedeniyle listelenmedi.`);
  return { count: total, showing: results.length, results, ...(notes.length ? { note: notes.join(' ') } : {}) };
}

export async function getPhoneDetailTool(args = {}) {
  const id = String(args.id ?? '').trim();
  if (!/^[a-zA-Z0-9_-]{1,48}$/.test(id)) return { error: 'Geçersiz telefon kimliği' };
  try {
    // AI araçları yalnızca önbellekteki kaydı kullanır; her araç çağrısında zorunlu canlı dış istek yapmaz.
    const detail = await getPhoneDetail(id, { live: false });
    if (!detail) return { error: 'Telefon bulunamadı' };
    return compactDetail(detail);
  } catch (err) {
    return { error: `Telefon detayı alınamadı: ${err.message}` };
  }
}

export async function comparePhones(args = {}) {
  const raw = Array.isArray(args.ids) ? args.ids : args.id ? [args.id] : [];
  const ids = [...new Set(raw.map((x) => String(x ?? '').trim()).filter((x) => /^[a-zA-Z0-9_-]{1,48}$/.test(x)))].slice(0, 3);
  if (ids.length < 2) return { error: 'Karşılaştırma için 2–3 geçerli telefon kimliği gerekli' };
  const phones = await Promise.all(ids.map(async (id) => {
    try {
      const d = await getPhoneDetail(id, { live: false });
      return d ? compactDetail(d) : { id, error: 'Telefon bulunamadı' };
    } catch (err) {
      return { id, error: `Detay alınamadı: ${err.message}` };
    }
  }));
  return { phones };
}

export function listBrands() {
  const data = loadMarkalar();
  if (data?.BRANDS) {
    return {
      count: data.BRANDS.length,
      brands: data.BRANDS.map((b) => ({
        id: b.id, name: b.name, status: b.status, country: b.country, founded: b.founded,
      })),
    };
  }
  return { count: BRANDS.length, brands: BRANDS.map((b) => ({ id: b.slug, name: b.name, status: 'active' })) };
}

export function getBrandStory(args = {}) {
  const data = loadMarkalar();
  const list = data?.BRANDS || [];
  const q = normalize(args.brand || args.id || args.name || '');
  if (!q) return { error: 'Marka adı gerekli' };
  const words = q.split(/\s+/).filter(Boolean);
  const found = list.find((b) => normalize(b.id) === q || normalize(b.name) === q)
    || list.find((b) => {
      const hay = normalize([b.id, b.name, b.country, ...(b.models || [])].join(' '));
      return words.every((w) => hay.includes(w));
    });
  if (!found) return { error: 'Marka bulunamadı', brands: list.slice(0, 20).map((b) => b.name) };
  return {
    id: found.id,
    name: found.name,
    country: found.country,
    founded: found.founded,
    status: found.status,
    summary: found.short,
    story: truncate(found.story, 1200),
    models: found.models || [],
    legacy: found.legacy || null,
  };
}

export async function pollResultsTool(args = {}) {
  try {
    const payload = await getPollResults();
    const q = normalize(args.query || args.pollId || '');
    const words = q.split(/\s+/).filter(Boolean);
    let polls = payload.polls || [];
    if (words.length) {
      polls = polls.filter((p) => {
        const hay = normalize([p.id, p.category, p.question, p.desc, ...(p.options || []).map((o) => o.label)].join(' '));
        return words.every((w) => hay.includes(w));
      });
    }
    return {
      totalPolls: (payload.polls || []).length,
      showing: Math.min(polls.length, 5),
      polls: polls.slice(0, 5).map((p) => {
        const total = p.totalVotes || 0;
        const top = [...(p.options || [])].sort((a, b) => (b.votes || 0) - (a.votes || 0)).slice(0, 5);
        return {
          id: p.id,
          question: p.question,
          category: p.category,
          totalVotes: total,
          topOptions: top.map((o) => ({ label: o.label, votes: o.votes || 0, pct: total > 0 ? Math.round(((o.votes || 0) / total) * 100) : 0 })),
        };
      }),
    };
  } catch (err) {
    return { error: `Anket sonuçları alınamadı: ${err.message}` };
  }
}

export const CHAT_TOOLS = [
  {
    type: 'function',
    function: {
      name: 'search_phones',
      description: 'Katalogda (GSMArena marka listeleri + canlı önbellek) telefon arar. Sonuçlarda isim, duyuru tarihi, varsa Akakçe fiyatı ve kısa bilgiler döner.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'Model adı veya anahtar kelimeler, örn. "Fold8", "Redmi Note", "iPhone 18"' },
          brand: { type: 'string', description: 'Marka slug veya adı, örn. samsung, apple, xiaomi' },
          minPrice: { type: 'number', description: 'En düşük Türkiye fiyatı (TL); yalnızca fiyatı önbellekte olan modeller döner' },
          maxPrice: { type: 'number', description: 'En yüksek Türkiye fiyatı (TL); yalnızca fiyatı önbellekte olan modeller döner' },
          foldable: { type: 'boolean', description: 'true ise sadece katlanabilirler, false ise sadece normal telefonlar' },
          limit: { type: 'integer', description: 'En fazla sonuç (1-12, varsayılan 8)' },
        },
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_phone_detail',
      description: 'Belirli bir telefonun özelliklerini (GSMArena) ve varsa güncel Akakçe fiyatını getirir. Detay için önce search_phones ile kimlik al.',
      parameters: {
        type: 'object',
        properties: { id: { type: 'string', description: 'Telefon kimliği (search_phones sonucundaki id)' } },
        required: ['id'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'compare_phones',
      description: '2–3 telefonu özellik ve fiyat açısından yan yana getirir.',
      parameters: {
        type: 'object',
        properties: {
          ids: { type: 'array', items: { type: 'string' }, minItems: 2, maxItems: 3, description: 'Karşılaştırılacak telefon kimlikleri' },
        },
        required: ['ids'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_brands',
      description: 'Katalogda ve marka hikâyelerinde bulunan markaları listeler.',
      parameters: { type: 'object', properties: {}, additionalProperties: false },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_brand_story',
      description: 'Bir markanın kuruluşu, tarihi, öne çıkan modelleri ve güncel durumu hakkında bilgi verir.',
      parameters: {
        type: 'object',
        properties: { brand: { type: 'string', description: 'Marka adı veya kimliği, örn. nokia, samsung' } },
        required: ['brand'],
        additionalProperties: false,
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_poll_results',
      description: 'Topluluk anketlerinin güncel sonuçlarını getirir; query ile anket konusu aranabilir.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string', description: 'Anket konusu, örn. "kamera", "en iyi telefon"' } },
        additionalProperties: false,
      },
    },
  },
];

export async function executeTool(name, args = {}) {
  switch (name) {
    case 'search_phones': return searchPhones(args);
    case 'get_phone_detail': return getPhoneDetailTool(args);
    case 'compare_phones': return comparePhones(args);
    case 'list_brands': return listBrands();
    case 'get_brand_story': return getBrandStory(args);
    case 'get_poll_results': return pollResultsTool(args);
    default: return { error: `Bilinmeyen araç: ${name}` };
  }
}

export function collectPhoneRefs(name, result) {
  if (!result || result.error) return [];
  if (name === 'search_phones' && Array.isArray(result.results)) {
    return result.results.map((m) => ({ id: m.id, name: m.name, makerName: m.makerName, price: m.price ?? null }));
  }
  if (name === 'get_phone_detail' && result.id) {
    return [{ id: result.id, name: result.name, makerName: result.makerName, price: result.price?.bestPrice ?? null }];
  }
  if (name === 'compare_phones' && Array.isArray(result.phones)) {
    return result.phones.filter((p) => p && p.id && !p.error).map((p) => ({ id: p.id, name: p.name, makerName: p.makerName, price: p.price?.bestPrice ?? null }));
  }
  return [];
}
