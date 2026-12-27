import { decodeEntities } from './http.js';
import { PoliteClient } from './polite.js';

export const AKAKCE_BASE = 'https://www.akakce.com';

/**
 * Akakçe nazik istemcisi: kısa süreli yoğun trafikte 429 döndürdüğü için istekleri
 * aralıklı başlatır, 429'da topluca bekleyip yeniden dener.
 */
export const akakceClient = new PoliteClient({
  minInterval: Math.max(150, Number(process.env.AKAKCE_MIN_INTERVAL || 280)),
  jitter: 60,
  retries: 4,
  cooldownBase: 5000,
  cooldownMax: 40000,
  timeout: 15000,
  label: 'Akakçe',
  headers: {
    'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
    Referer: AKAKCE_BASE + '/',
  },
});

/** Akakçe nazik istemci durumu (health paneli için). */
export function getAkakceSourceStatus() {
  const now = Date.now();
  return {
    cooldownRemainingMs: Math.max(0, akakceClient.cooldownUntil - now),
    requests: akakceClient.stats.requests,
    rateLimits: akakceClient.stats.rateLimits,
    errors: akakceClient.stats.errors,
    skipped: akakceClient.stats.skipped,
  };
}

const BRAND_TOKENS = new Set([
  'samsung', 'apple', 'xiaomi', 'google', 'oppo', 'realme', 'honor', 'oneplus', 'vivo',
  'nothing', 'motorola', 'moto', 'huawei', 'tecno', 'infinix', 'asus', 'sony', 'nokia',
  'htc', 'zte', 'tcl', 'meizu', 'umidigi', 'doogee', 'blackview', 'cubot', 'oukitel',
  'itel', 'oscal', 'alcatel', 'hotwav', 'rugone', 'zeed', 'micromax', 'lg', 'lenovo',
]);

/**
 * Model adından SONRA gelebilecek ve modelin kimliğini değiştirmeyen kelimeler:
 * renkler ve ilan/ürün açıklayıcıları. Bunların dışındaki her ek kelime
 * ("Pro", "FE", "5G", "Fusion", "F", "2" gibi) farklı bir model işareti sayılır ve eşleşme reddedilir.
 */
const TRAILING_OK = new Set([
  // Türkçe renkler
  'siyah', 'beyaz', 'mavi', 'gri', 'yesil', 'titanyum', 'mor', 'gumus', 'mavisi', 'pembe', 'turuncu',
  'altin', 'acik', 'lacivert', 'buz', 'kirmizi', 'grafit', 'yesili', 'kozmik', 'lila', 'burgonya', 'col',
  'deniz', 'gece', 'kobalt', 'naturel', 'siyahi', 'zumrut', 'mercan', 'koyu', 'kahverengi', 'aurora', 'buzul',
  'rengi', 'gun', 'su', 'yaban', 'mersini', 'platin', 'kizil', 'kahve', 'krem', 'lavanta', 'murdum',
  'kirmizisi', 'beyazi', 'grisi', 'mavimsi', 'yesilimsi', 'fume', 'antrasit', 'eflatun', 'sari', 'kiremit',
  // İngilizce renkler
  'black', 'white', 'blue', 'green', 'red', 'purple', 'gray', 'grey', 'silver', 'gold', 'pink', 'orange',
  'navy', 'titanium', 'graphite', 'lavender', 'cream', 'mint', 'burgundy', 'ice', 'natural', 'starlight',
  'midnight', 'obsidian', 'ivory', 'bronze', 'beige', 'sand', 'slate', 'steel', 'yellow', 'violet', 'cobalt',
  'marble', 'jade', 'amber', 'sapphire', 'onyx', 'pearl', 'emerald', 'rose', 'desert', 'glacier', 'frost',
  'sky', 'ocean', 'sunset', 'copper', 'platinum', 'forest', 'coral', 'lime', 'mist', 'aurora',
  // İlan / ürün açıklayıcıları
  'akilli', 'telefon', 'telefonu', 'cep', 'ozellikli', 'garantili', 'ithalatci', 'turkiye', 'cift', 'hatli',
  'kayitli', 'yurt', 'disi', 'pasaport', 'sifir', 'kutulu', 'faturali', 'tr', 'uyumlu', 'global', 'versiyon',
  'versiyonu', 'gb', 'tb',
]);

const ACCESSORY_WORDS = [
  'kılıf', 'kilif', 'ekran koruyucu', 'ekran kırılmaz', 'şarj aleti', 'sarj aleti', 'adaptör',
  'adaptor', 'kablo', 'kulaklık', 'kulaklik', 'batarya', 'pil ', 'lens', 'kamera koruyucu',
  'powerbank', 'power bank', 'tutucu', 'hafıza kartı', 'microsd', 'ekran filmi', 'cam filmi',
  'nano cam', 'tempered', 'hydrogel', 'bumpers', 'kılıfı', 'kapak',
];

export function akakceSearchUrl(query) {
  return `${AKAKCE_BASE}/arama/?q=${encodeURIComponent(query)}`;
}

/** Akakçe arama sayfasındaki Astro adasının props JSON'undan ürün listesini çıkarır. */
export function parseAkakceSearch(html) {
  const m =
    /<astro-island[^>]*component-export="SearchWrapper"[^>]*props="([^"]*)"/s.exec(html) ||
    /props="(\{&quot;searchData[\s\S]*?)"\s/.exec(html);
  if (!m) return [];
  let props;
  try {
    props = JSON.parse(decodeEntities(m[1]));
  } catch {
    return [];
  }
  const raw = findProducts(props);
  if (!raw) return [];
  const unwrapped = unwrapAstro(raw);
  const offers = [];
  const seen = new Set();
  (function flatten(items) {
    if (!Array.isArray(items)) {
      if (items && typeof items === 'object' && 'name' in items) items = [items];
      else return;
    }
    for (const it of items) {
      if (Array.isArray(it)) flatten(it);
      else if (it && typeof it === 'object' && 'name' in it && 'price' in it) {
        const url = it.url ? (String(it.url).startsWith('http') ? String(it.url) : AKAKCE_BASE + it.url) : null;
        const key = url || it.name;
        if (seen.has(key)) continue;
        seen.add(key);
        offers.push({
          name: decodeEntities(String(it.name)).trim(),
          price: Number(it.price) || 0,
          offerCount: Number(it.countOfPrices) || 0,
          url,
          image: it.imageUrl || null,
          category: typeof it.url === 'string' && it.url.includes('/cep-telefonu/') ? 'phone' : 'other',
        });
      }
    }
  })(unwrapped);
  return offers;
}

function findProducts(node, depth = 0) {
  if (!node || depth > 12) return null;
  if (Array.isArray(node)) {
    for (const v of node) {
      const r = findProducts(v, depth + 1);
      if (r) return r;
    }
    return null;
  }
  if (typeof node === 'object') {
    if (Array.isArray(node.products)) return node.products;
    if (node.products && typeof node.products === 'object') return node.products;
    for (const v of Object.values(node)) {
      const r = findProducts(v, depth + 1);
      if (r) return r;
    }
  }
  return null;
}

/** Astro serileştirme biçimi: [0, değer] → değer, [1, [öğeler]] → dizi */
function unwrapAstro(v) {
  if (Array.isArray(v)) {
    if (v.length === 2 && (v[0] === 0 || v[0] === 1)) {
      return v[0] === 0 ? unwrapAstro(v[1]) : v[1].map(unwrapAstro);
    }
    return v.map(unwrapAstro);
  }
  if (v && typeof v === 'object') {
    const o = {};
    for (const [k, val] of Object.entries(v)) o[k] = unwrapAstro(val);
    return o;
  }
  return v;
}

const TR_MAP = { İ: 'i', I: 'i', ı: 'i', Ğ: 'g', ğ: 'g', Ü: 'u', ü: 'u', Ş: 's', ş: 's', Ö: 'o', ö: 'o', Ç: 'c', ç: 'c' };

/** İsimleri karşılaştırmak için küçük harfli, noktalama işaretsiz kelime dizisi. */
export function nameTokens(s) {
  return String(s || '')
    .replace(/[İIıĞğÜüŞşÖöÇç]/g, (c) => TR_MAP[c] || c)
    .toLowerCase()
    .replace(/\+/g, ' plus ')
    .replace(/[()\/,_\-–—]/g, ' ')
    .replace(/[^a-z0-9.]+/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^\.+|\.+$/g, ''))
    .filter(Boolean);
}

function isAccessory(name) {
  const n = name.toLowerCase();
  return ACCESSORY_WORDS.some((w) => n.includes(w));
}

/**
 * Akakçe sonuçlarından GSMArena model adına ait telefonları seçer.
 * - Zorunlu kelimelerin tamamı teklif adında olmalı (marka önekleri hariç).
 * - Teklifte modelde olmayan "pro, max, ultra, fe, 5g, 4g..." gibi ayırt edici ek kelime olmamalı.
 * - Model adı 5G/4G içeriyorsa aynı bağlantı türünü yazan teklifler tercih edilir.
 */
/** Model adının bağlantı (5G/4G) ve marka öneki olmadan birleşik anahtarı. */
export function modelBaseKey(name) {
  const tokens = nameTokens(name);
  return tokens.filter((t) => !BRAND_TOKENS.has(t) && t !== '5g' && t !== '4g').join('');
}

export function hasConnSuffix(name) {
  const tokens = nameTokens(name);
  return tokens.includes('5g') || tokens.includes('4g');
}

/**
 * Aynı ana modelin hem 5G hem 4G sürümü katalogda varsa, 5G/4G ekli modelin fiyatı
 * yalnızca aynı bağlantı türünü açıkça yazan tekliflerden alınmalıdır.
 * (Ör. "Honor X7e Plus 5G" ile "Honor X7e Plus" ayrı modellerdir.)
 */
export function buildNonConnBaseSet(phoneNames) {
  const set = new Set();
  for (const n of phoneNames) {
    if (n && !hasConnSuffix(n)) {
      const k = modelBaseKey(n);
      if (k) set.add(k);
    }
  }
  return set;
}

/**
 * Akakçe sonuçlarından GSMArena model adına ait telefonları seçer.
 * Eşleştirme, boşluksuz birleşik biçimde kelime sınırlarına saygılı olarak yapılır:
 *  - "Z Fold8" ↔ "Z Fold 8", "S24+" ↔ "S24 Plus" eşleşir.
 *  - Modelin bittiği yerden sonra gelen "pro, max, ultra, fe, 5g, 4g, F, C" gibi ekler
 *    (veya GB/TB ile bitmeyen çıplak sayılar: "Spark Go 2") yanlış eşleşmeyi engeller.
 *
 * @param {string} modelName GSMArena model adı
 * @param {Array} rawOffers Akakçe teklifleri
 * @param {Object} opts { strictConn?: boolean } — true ise 5G/4G eki birebir aranır
 */
export function matchOffers(modelName, rawOffers, { strictConn = false } = {}) {
  const modelAll = nameTokens(modelName);
  const modelSet = new Set(modelAll);
  const conn = modelSet.has('5g') ? '5g' : modelSet.has('4g') ? '4g' : null;
  const required = modelAll.filter((t) => !BRAND_TOKENS.has(t) && t !== '5g' && t !== '4g');
  const modelCompact = required.join('');
  if (!modelCompact) return null;

  const candidates = [];
  for (const o of rawOffers) {
    if (!o || !o.url || o.category !== 'phone') continue;
    if (!(o.price >= 1000) || !(o.offerCount >= 1)) continue;
    if (isAccessory(o.name)) continue;

    const tokens = nameTokens(o.name);
    if (!tokens.length) continue;
    const starts = [];
    const ends = [];
    let acc = 0;
    for (const t of tokens) {
      starts.push(acc);
      acc += t.length;
      ends.push(acc);
    }
    const offerStr = tokens.join('');

    // Modelin birleşik hâlini, teklifte yalnızca kelime başında başlayıp kelime sonunda bitecek şekilde ara.
    // Modelin öncesindeki kelimeler yalnızca marka ön eki olabilir (ör. "Samsung", "Apple");
    // böylece "Xiaomi Redmi 17 5G" teklifi "Xiaomi 17 5G" modeliyle eşleşmez.
    let from = 0;
    let found = -1;
    let endIdx = -1;
    for (;;) {
      const pos = offerStr.indexOf(modelCompact, from);
      if (pos === -1) break;
      const endPos = pos + modelCompact.length;
      const sIdx = starts.indexOf(pos);
      const eIdx = ends.indexOf(endPos);
      if (sIdx !== -1 && eIdx !== -1) {
        let prefixOk = true;
        for (let k = 0; k < sIdx; k++) {
          if (!BRAND_TOKENS.has(tokens[k])) { prefixOk = false; break; }
        }
        if (prefixOk) {
          found = pos;
          endIdx = eIdx;
          break;
        }
      }
      from = pos + 1;
    }
    if (found === -1) continue;

    // Modelin bittiği yerden sonra yalnızca şunlar gelebilir: depolama/RAM ("256 GB", "12 GB"),
    // modelin kendi bağlantı eki (5G/4G), renk adları ve ilan açıklayıcıları.
    // "Pro, FE, Fusion, F, 2" gibi başka her şey farklı bir model işaretidir → teklifi reddet.
    const trailing = tokens.slice(endIdx + 1);
    let bad = false;
    let connSeen = false;
    for (let i = 0; i < trailing.length; i++) {
      const t = trailing[i];
      const next = trailing[i + 1];
      if (conn && t === conn) { connSeen = true; continue; }
      if (/^\d+(?:\.\d+)?$/.test(t) && (next === 'gb' || next === 'tb')) { i++; continue; }
      if (TRAILING_OK.has(t)) continue;
      bad = true;
      break;
    }
    if (bad) continue;

    const connMatch = conn ? (connSeen ? 2 : 1) : 1;
    if (conn && strictConn && connMatch !== 2) continue;
    candidates.push({ o, connMatch });
  }
  if (!candidates.length) return null;

  const bestConn = Math.max(...candidates.map((c) => c.connMatch));
  const pool = candidates.filter((c) => c.connMatch === bestConn).map((c) => c.o);
  pool.sort((a, b) => a.price - b.price || b.offerCount - a.offerCount);

  const seenNames = new Set();
  const variants = [];
  for (const o of pool) {
    if (seenNames.has(o.name)) continue;
    seenNames.add(o.name);
    variants.push(o);
    if (variants.length >= 8) break;
  }

  const best = pool[0];
  const variant = parseVariant(best.name);
  return {
    query: modelName,
    bestPrice: best.price,
    offerCount: best.offerCount,
    cheapest: {
      name: best.name,
      price: best.price,
      offerCount: best.offerCount,
      url: best.url,
    },
    variants: variants.map((v) => ({
      name: v.name,
      price: v.price,
      offerCount: v.offerCount,
      url: v.url,
      storageGB: parseVariant(v.name).storageGB,
      ramGB: parseVariant(v.name).ramGB,
    })),
    storageGB: variant.storageGB,
    ramGB: variant.ramGB,
    matchCount: pool.length,
  };
}

/** "Samsung Galaxy S26 Ultra 256 GB 12 GB" → { storageGB: 256, ramGB: 12 } */
export function parseVariant(name) {
  const caps = [];
  const re = /(\d+(?:[.,]\d+)?)\s*(TB|GB)\b/gi;
  let m;
  while ((m = re.exec(String(name || '')))) {
    const val = Number(m[1].replace(',', '.'));
    const gb = m[2].toUpperCase() === 'TB' ? Math.round(val * 1024) : Math.round(val);
    caps.push({ gb, index: m.index });
  }
  // Adın sonundaki "5G" gibi ifadeler GB/TB ile karışmaz; ilk kapasite depolama, ikincisi RAM'dir.
  const storageGB = caps[0]?.gb ?? null;
  const ramGB = caps[1] && caps[1].gb <= 64 ? caps[1].gb : null;
  return { storageGB, ramGB };
}

/** Model adından Akakçe için denenecek arama sorguları üretir (en isabetli olan önce). */
export function priceQueries(modelName) {
  const name = String(modelName || '').replace(/\s+/g, ' ').trim();
  const noConn = name.replace(/\s+(5G|4G|LTE)\s*$/i, '').trim();
  const list = [];
  const push = (q) => {
    q = String(q || '').replace(/\s+/g, ' ').trim();
    if (q && !list.includes(q)) list.push(q);
  };
  const subM = /^(Xiaomi|Apple|Oppo|Realme|Vivo|Honor|Huawei|Samsung|Motorola|Nothing|Tecno|Infinix|Asus|Sony)\s+(.+)$/i.exec(noConn);
  if (subM) {
    const brand = subM[1].toLowerCase();
    const rest = subM[2];
    // Apple ve Xiaomi'nin alt markaları (Poco/Redmi) Akakçe'de marka öneki olmadan listelenir
    if (brand === 'apple' || (brand === 'xiaomi' && /\b(Poco|Redmi)\b/i.test(rest))) push(rest);
    push(noConn);
    push(name);
    push(rest);
    // Eski modellerde listeleme bazen "Galaxy" kelimesini atlar veya yalnızca kısa adı kullanır.
    if (brand === 'samsung' && /^Galaxy\s+/i.test(rest)) push(`Samsung ${rest.replace(/^Galaxy\s+/i, '')}`);
    if (brand === 'xiaomi' && /\b(Poco|Redmi)\b/i.test(rest)) push(rest.replace(/\s+(5G|4G|LTE)\s*$/i, '').trim());
  } else {
    push(noConn);
    push(name);
  }
  return list;
}

/**
 * Akakçe'de arama yapar ve eşleşen en iyi teklif özetini döndürür.
 * Gerekirse farklı sorgu biçimleri denenir. Eşleşme yoksa null döner; ağ hatasında hata fırlatır.
 */
export async function lookupPrice(modelName, { timeout = 15000, maxQueries = 3, strictConn = false } = {}) {
  let lastErr = null;
  let totalResults = 0;
  let okCount = 0;
  let errCount = 0;
  for (const q of priceQueries(modelName).slice(0, maxQueries)) {
    try {
      const html = await akakceClient.fetchText(akakceSearchUrl(q), { timeout });
      const offers = parseAkakceSearch(html);
      okCount++;
      totalResults = Math.max(totalResults, offers.length);
      const match = matchOffers(modelName, offers, { strictConn });
      if (match) {
        match.fetchedAt = Date.now();
        match.query = q;
        return { match, totalResults };
      }
      // İlk sorgu sonuç döndürse bile eşleşme yoksa alternatif sorgu biçimleri denenir:
      // özellikle 2019–2022 modellerinde "Galaxy" öneki veya alt marka adı farklı yazılabiliyor.
    } catch (err) {
      lastErr = err;
      errCount++;
    }
  }
  // Sorgulardan biri bile ağ hatasıyla düştüyse sonucu kesin "fiyat yok" sayma (önbelleğe yazılmasın)
  if (lastErr && (okCount === 0 || errCount > 0)) throw lastErr;
  return { match: null, totalResults };
}
