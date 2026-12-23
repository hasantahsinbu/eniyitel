import { cleanHtml, decodeEntities } from './http.js';
import { PoliteClient } from './polite.js';

export const GS_BASE = 'https://www.gsmarena.com/';

/* Devre kesici: GSMArena 429/403 döndürdüğünde bir süre doğrudan istek atılmaz;
   marka listeleri önbellekten, ürün detayları r.jina.ai okuyucusundan gelir. */
let gsBlockedUntil = 0;
const GS_BLOCK_PAUSE = 5 * 60 * 1000;
export function isGsBlocked() {
  return Date.now() < gsBlockedUntil;
}
export function noteGsBlock() {
  gsBlockedUntil = Math.max(gsBlockedUntil, Date.now() + GS_BLOCK_PAUSE);
}
export function noteGsError(err) {
  const s = err?.status;
  if (s === 429 || s === 403 || s === 503 || /doğrulama|Turnstile/i.test(err?.message || '')) noteGsBlock();
}

/** GSMArena için nazik istemci: istekleri aralıklı başlatır; 429'da devre kesici devreye girer. */
export const gsmClient = new PoliteClient({
  minInterval: Math.max(200, Number(process.env.GSM_MIN_INTERVAL || 700)),
  jitter: 180,
  retries: Number(process.env.GSM_RETRIES || 2),
  cooldownBase: 3000,
  cooldownMax: 12000,
  timeout: 15000,
  label: 'GSMArena',
  shouldAbort: () => isGsBlocked(),
  onRateLimit: () => noteGsBlock(),
});

const MONTHS = {
  jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5,
  jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11,
};

export function parseYearMonth(text) {
  const m = /(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+(\d{4})/i.exec(text || '');
  if (!m) return null;
  const month = MONTHS[m[1].toLowerCase().slice(0, 3)] ?? 0;
  const year = Number(m[2]);
  return { year, month, ts: Date.UTC(year, month, 15) };
}

/** Marka listesi sayfasının URL'si (1. sayfa veya sonrası). */
export function listingUrl(brand, page = 1) {
  if (page <= 1) return `${GS_BASE}${brand.slug}-phones-${brand.id}.php`;
  return `${GS_BASE}${brand.slug}-phones-f-${brand.id}-0-p${page}.php`;
}

/**
 * GSMArena marka listesi sayfasını ayrıştırır.
 * Her kart: telefonun tam adı, URL'si, görseli ve kısa özet bilgileri.
 */
export function parseListingPage(html, brandSlug) {
  const cards = [];
  const re = /<li>\s*<a href="([^"]+?-\d+\.php)"[^>]*>\s*<img([^>]*?)>\s*<strong>\s*<span>([^<]*)<\/span>\s*<\/strong>\s*<\/a>/g;
  let m;
  while ((m = re.exec(html))) {
    const [, slug, attrs, modelShort] = m;
    const src = /src=("?)([^"\s>]+)\1/.exec(attrs)?.[2] || '';
    const title = decodeEntities(/title="([^"]*)"/.exec(attrs)?.[1] || '').replace(/\u2033/g, '″');
    const id = /-(\d+)\.php$/.exec(slug)?.[1];
    if (!id) continue;

    // Başlık: "Samsung Galaxy S26 Ultra smartphone. Announced Feb 2026. Features ..."
    const titleKindM = /\b(smartphone|tablet|watch|phone)\b\.?\s*(?:Announced|$)/i.exec(title);
    let kind = 'other';
    if (/\bsmartphone\b/i.test(title)) kind = 'phone';
    else if (/\btablet\b/i.test(title)) kind = 'tablet';
    else if (/\bwatch\b/i.test(title)) kind = 'watch';
    else if (/\bphone\b/i.test(title) && titleKindM) kind = 'featurephone';

    let fullName = title
      .replace(/\s+(Android\s+)?(smartphone|tablet|watch|phone)\.\s*.*$/i, '')
      .replace(/\.\s*$/, '')
      .trim();
    if (!fullName) fullName = decodeEntities(modelShort || '').trim();

    const announcedText = /Announced\s+([A-Z][a-z]{2}\s+\d{4})/.exec(title)?.[1] || null;
    const ym = parseYearMonth(announcedText || '');
    const displaySize = /Features\s+([\d.]+)\s*[″′"]+\s*display/.exec(title)?.[1];
    const chipset = /,\s*([^,]+?)\s+chipset/.exec(title)?.[1];
    const battery = /([\d,]+)\s*mAh battery/.exec(title)?.[1];
    const storage = /([\d.]+)\s*(?:GB|TB)\s+storage/.exec(title)?.[0]?.replace(/\s+storage$/, '');
    const ram = /([\d.]+)\s*(?:GB|TB)\s+RAM/.exec(title)?.[0]?.replace(/\s+RAM$/, '');

    cards.push({
      id,
      slug,
      maker: brandSlug,
      name: fullName,
      url: GS_BASE + slug,
      image: src || null,
      kind,
      announced: announcedText,
      announcedTs: ym?.ts ?? 0,
      announcedYear: ym?.year ?? 0,
      brief: {
        displayIn: displaySize ? Number(displaySize) : null,
        chipset: chipset || null,
        batteryMah: battery ? Number(battery.replace(/,/g, '')) : null,
        storage: storage || null,
        ram: ram || null,
        title,
      },
    });
  }
  return cards;
}

/**
 * Okuyucu markdown'ında HTML başlık öznitelikleri (title="... smartphone/tablet/watch") kaybolduğu için
 * cihaz türünü slug + ad üzerinden tahmin eder.
 */
export function classifyListingKind(slug, name) {
  const low = `${slug || ''} ${name || ''}`.toLowerCase();
  if (/watch(?=[\s\d_-]|$)|smart ?band|band(?=[\s\d_-]|$)/.test(low)) return 'watch';
  if (/tab(?=[\s\d_-]|$)|tablet|ipad|pad(?=[\s\d_-]|$)/.test(low)) return 'tablet';
  return 'phone';
}

/**
 * r.jina.ai okuyucudan gelen markdown marka listesini telefon kartlarına çevirir.
 * Markdown satırı: * [![Image N](görsel)**Galaxy Z Fold8**](https://m.gsmarena.com/samsung_galaxy_z_fold_wide_5g-14673.php)
 * Okuyucu kısa görünen adı verir; canlı ürün sayfası başlığıyla (ör. "Samsung Galaxy Z Fold8") eşleşir.
 */
export function parseListingMarkdown(md, brandSlug, brandName = '') {
  const cards = [];
  const seen = new Set();
  const re = /^\s*\*\s+\[(?:!\[[^\]]*\]\(([^)]+)\)\s*)?\*\*([^*]+)\*\*\]\((https?:\/\/[^)\s]*-(\d+)\.php)\)/;
  const brandFirst = String(brandName || '').trim().split(/\s+/)[0].toLowerCase();
  for (const line of String(md || '').split(/\r?\n/)) {
    const m = re.exec(line);
    if (!m) continue;
    const [, img, shortRaw, rawUrl, id] = m;
    if (!id || seen.has(id)) continue;
    const shortName = decodeEntities(shortRaw).replace(/\s+/g, ' ').trim();
    if (!shortName) continue;
    const slug = rawUrl.split('/').pop();
    const kind = classifyListingKind(slug, shortName);
    const startsWithBrand = brandFirst && shortName.toLowerCase().startsWith(brandFirst);
    const fullName = startsWithBrand || !brandName ? shortName : `${brandName} ${shortName}`;
    seen.add(id);
    cards.push({
      id,
      slug,
      maker: brandSlug,
      name: fullName,
      shortName,
      url: rawUrl.replace('://m.gsmarena.com/', '://www.gsmarena.com/'),
      image: img || null,
      kind,
      fromReader: true,
      announced: null,
      announcedTs: 0,
      announcedYear: 0,
      brief: {},
    });
  }
  return cards;
}

/** Marka listesindeki sayfalama bağlantılarından toplam sayfa sayısını tahmin eder. */
export function parseListingPageCount(html) {
  let max = 1;
  for (const m of html.matchAll(/-p(\d+)\.php/g)) {
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > max && n < 200) max = n;
  }
  return max;
}

const SPEC_TITLE_RE = /\s*-\s*Full\s+(phone|tablet|watch)\s+specifications\s*$/i;

/** "HTC A101 - Full tablet specifications" → ad "HTC A101", tür "tablet". */
function cleanSpecTitle(raw) {
  const s = String(raw || '').trim();
  const kindMatch = /\bFull\s+(phone|tablet|watch)\s+specifications\b/i.exec(s);
  const name = s.replace(SPEC_TITLE_RE, '').replace(/^\[\d+\]\s*/, '').trim();
  return { name: name || null, kind: kindMatch ? kindMatch[1].toLowerCase() : 'phone' };
}

/**
 * Ürün sayfasını (teknik özellikler) ayrıştırır.
 * Satırlar: <table> içindeki <th>section</th> + <td class="ttl">label</td> + <td class="nfo" data-spec="key">value</td>
 */
export function parseProductPage(html) {
  const rawName = cleanHtml(/<h1[^>]*class="specs-phone-name-title"[^>]*>([\s\S]*?)<\/h1>/.exec(html)?.[1] || '') || '';
  const titleRaw = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] || '';
  const parsedTitle = cleanSpecTitle(rawName);
  const titleKind = /\bFull\s+(phone|tablet|watch)\s+specifications\b/i.exec(titleRaw)?.[1]?.toLowerCase() || null;
  const name = parsedTitle.name;
  const kind = titleKind || parsedTitle.kind;

  const quick = {};
  for (const m of html.matchAll(/data-spec="([a-z0-9]+)-hl"[^>]*>([\s\S]*?)<\/(?:span|div|a|strong|td)>/gi)) {
    const key = m[1];
    if (!(key in quick)) quick[key] = cleanHtml(m[2]);
  }

  const byKey = {};
  const bySpec = {};
  const sections = {};

  const tableRe = /<table[^>]*>([\s\S]*?)<\/table>/gi;
  let tm;
  while ((tm = tableRe.exec(html))) {
    const table = tm[1];
    const thM = /<th[^>]*rowspan[^>]*>([\s\S]*?)<\/th>/i.exec(table);
    if (!thM) continue;
    const section = cleanHtml(thM[1]);
    if (!section) continue;
    sections[section] = sections[section] || {};
    const rowRe = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
    let rm;
    while ((rm = rowRe.exec(table))) {
      const row = rm[1];
      const ttl = /<td class="ttl"[^>]*>([\s\S]*?)<\/td>/i.exec(row);
      const nfo = /<td class="nfo"[^>]*>([\s\S]*?)<\/td>/i.exec(row);
      if (!ttl || !nfo) continue;
      const label = cleanHtml(ttl[1]);
      const specKey = /data-spec="([^"]+)"/i.exec(nfo[0])?.[1] || null;
      if (!label && !specKey) continue;
      const value = cleanHtml(nfo[1]);
      if (!value) continue;
      if (specKey) {
        if (bySpec[specKey] == null) bySpec[specKey] = value;
        else if (!bySpec[specKey].split(' | ').includes(value)) bySpec[specKey] += ` | ${value}`;
      }
      if (label) {
        const k = `${section}|${label}`;
        if (byKey[k] == null) byKey[k] = value;
        else if (!byKey[k].split(' | ').includes(value)) byKey[k] += ` | ${value}`;
        if (sections[section][label] == null) sections[section][label] = value;
        else if (!sections[section][label].split(' | ').includes(value)) sections[section][label] += ` | ${value}`;
      }
    }
  }

  const specs = assembleSpecs(name, sections, bySpec, quick);
  if (specs) specs.kind = kind;
  return specs;
}

function pickByLabel(obj, labels) {
  if (!obj) return null;
  for (const l of labels) if (obj[l]) return obj[l];
  return null;
}

/** HTML ve markdown ayrıştırıcılarının ortak çıktısı: düz alanlar + bölüm tablosu. */
export function assembleSpecs(name, sections, bySpec = {}, quick = {}) {
  const pick = (section, ...labels) => {
    for (const l of labels) if (sections[section]?.[l] != null) return sections[section][l];
    return null;
  };
  return {
    name,
    quick,
    networkTech: bySpec.nettech || pick('Network', 'Technology'),
    announced: bySpec.year || pick('Launch', 'Announced'),
    status: bySpec.status || pick('Launch', 'Status'),
    dimensions: bySpec.dimensions || pick('Body', 'Dimensions'),
    weight: bySpec.weight || pick('Body', 'Weight'),
    build: bySpec.build || pick('Body', 'Build'),
    sim: bySpec.sim || pick('Body', 'SIM'),
    bodyOther: bySpec.bodyother || pick('Body', 'Other'),
    displayType: bySpec.displaytype || pick('Display', 'Type'),
    displaySize: bySpec.displaysize || pick('Display', 'Size'),
    displayResolution: bySpec.displayresolution || pick('Display', 'Resolution'),
    displayProtection: bySpec.displayprotection || pick('Display', 'Protection'),
    os: bySpec.os || pick('Platform', 'OS'),
    chipset: bySpec.chipset || pick('Platform', 'Chipset'),
    cpu: bySpec.cpu || pick('Platform', 'CPU'),
    gpu: bySpec.gpu || pick('Platform', 'GPU'),
    cardSlot: bySpec.memoryslot || pick('Memory', 'Card slot'),
    internal: bySpec.internalmemory || pick('Memory', 'Internal'),
    camMain: bySpec.cam1modules || pick('Main Camera', 'Penta', 'Quad', 'Triple', 'Dual', 'Single'),
    camMainFeatures: bySpec.cam1features || pick('Main Camera', 'Features'),
    camMainVideo: bySpec.cam1video || pick('Main Camera', 'Video'),
    camSelfie: bySpec.cam2modules || pick('Selfie camera', 'Quad', 'Triple', 'Dual', 'Single'),
    camSelfieFeatures: bySpec.cam2features || pick('Selfie camera', 'Features'),
    camSelfieVideo: bySpec.cam2video || pick('Selfie camera', 'Video'),
    loudspeaker: pick('Sound', 'Loudspeaker'),
    jack: pick('Sound', '3.5mm jack'),
    wlan: bySpec.wlan || pick('Comms', 'WLAN'),
    bluetooth: bySpec.bluetooth || pick('Comms', 'Bluetooth'),
    gps: bySpec.gps || pick('Comms', 'Positioning', 'GPS'),
    nfc: bySpec.nfc || pick('Comms', 'NFC'),
    radio: bySpec.radio || pick('Comms', 'Radio'),
    usb: bySpec.usb || pick('Comms', 'USB'),
    sensors: bySpec.sensors || pick('Features', 'Sensors'),
    featuresOther: bySpec.featuresother || pick('Features', 'Other'),
    batteryType: bySpec.batdescription1 || pick('Battery', 'Type'),
    charging: pick('Battery', 'Charging') || bySpec.batcharging || null,
    colors: pick('Misc', 'Colors'),
    models: pick('Misc', 'Models'),
    priceText: bySpec.price || pick('Misc', 'Price'),
    tests: {
      performance: bySpec.tbench || pick('Our Tests', 'Performance'),
      display: pick('Our Tests', 'Display'),
      loudspeaker: pick('Our Tests', 'Loudspeaker'),
      battery: bySpec.batlife2 || pick('Our Tests', 'Battery'),
    },
    euBattery: pick('EU LABEL', 'Battery'),
    sections,
  };
}

/** Markdown hücresini düz metne çevirir: bağlantıları, kalın yazıları ve <br> işaretlerini temizler. */
function mdClean(cell) {
  let t = String(cell ?? '')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\*\s*\*\s*\*/g, ' | ')
    .replace(/\*\*/g, '')
    .replace(/\\\|/g, '|');
  t = decodeEntities(t).replace(/\u00a0/g, ' ').replace(/[ \t]+/g, ' ').trim();
  t = t.replace(/\s*\|\s*(\|\s*)+/g, ' | ').replace(/\s*\|\s*$/g, '').trim();
  // "cm 2" → "cm²", "µm" gibi birim boşluklarını toparla
  t = t.replace(/cm 2\b/g, 'cm²');
  return t;
}

/**
 * GSMArena sayfasının r.jina.ai okuyucu çıktısını (markdown) ürün sayfasıyla aynı yapıya çevirir.
 * Doğrudan erişim 429 ile engellendiğinde yedek yol olarak kullanılır.
 */
const MD_SECTIONS = {
  'network': 'Network', 'launch': 'Launch', 'body': 'Body', 'display': 'Display', 'platform': 'Platform',
  'memory': 'Memory', 'main camera': 'Main Camera', 'selfie camera': 'Selfie camera', 'sound': 'Sound',
  'comms': 'Comms', 'features': 'Features', 'battery': 'Battery', 'misc': 'Misc', 'our tests': 'Our Tests',
  'eu label': 'EU LABEL',
};

export function parseProductMarkdown(md) {
  const text = String(md || '');
  const rawTitle = /^Title:\s*(.+)$/m.exec(text)?.[1]?.trim() || null;
  let parsedTitle = cleanSpecTitle(rawTitle || '');
  let name = parsedTitle.name;
  let kind = parsedTitle.kind;
  if (!name || /too many requests|turnstile/i.test(name)) {
    const h = /Markdown Content:[\s\S]{0,900}?\n#\s+([^\n]+)/.exec(text);
    parsedTitle = cleanSpecTitle(h ? h[1].trim() : '');
    name = parsedTitle.name;
    kind = parsedTitle.kind;
  }
  if (!name || /too many requests|turnstile/i.test(name)) return { name: null };

  const sections = {};
  const add = (section, label, value) => {
    if (!section || !label || !value) return;
    sections[section] = sections[section] || {};
    if (sections[section][label] == null) sections[section][label] = value;
    else if (!sections[section][label].split(' | ').includes(value)) sections[section][label] += ` | ${value}`;
  };

  // İki biçim desteklenir:
  //  - Masaüstü okuyucu: | Bölüm | Etiket | Değer |  (3 sütun, bölüm her tablonun ilk satırında)
  //  - Mobil okuyucu:    | Bölüm |  (tek hücreli başlık satırı) ardından | Etiket | Değer |
  let current = null;
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (/^#{1,4}\s/.test(line)) {
      if (current) break; // özellik tabloları bitti; sonraki başlıklar (yorumlar, haberler) ayrıştırılmaz
      continue;
    }
    if (!line.startsWith('|')) continue;
    if (/^\|\s*:?-{2,}/.test(line)) continue; // ayırıcı satır | --- |
    let cells = line.split('|').map((c) => c.trim());
    if (cells[0] === '') cells.shift();
    if (cells.length && cells[cells.length - 1] === '') cells.pop();
    if (!cells.length) continue;

    if (cells.length === 1) {
      const secName = mdClean(cells[0]).toLowerCase();
      if (MD_SECTIONS[secName]) current = MD_SECTIONS[secName];
      continue;
    }
    if (cells.length >= 3) {
      // Masaüstü biçimi: ilk hücre bölüm adıdır ve bölümü başlatır
      const secKey = mdClean(cells[0]).toLowerCase();
      if (MD_SECTIONS[secKey]) {
        current = MD_SECTIONS[secKey];
        const label = mdClean(cells[1]) || 'Other';
        add(current, label, mdClean(cells.slice(2).join(' | ')));
      } else if (current) {
        // Bölüm adı beklenmeyen biçimdeyse mevcut bölüme ekle
        add(current, mdClean(cells[0]) || 'Other', mdClean(cells.slice(1).join(' | ')));
      }
    } else if (cells.length === 2 && current) {
      const label = mdClean(cells[0]) || 'Other';
      add(current, label, mdClean(cells[1]));
    }
  }
  if (!Object.keys(sections).length) return { name: null };
  const specs = assembleSpecs(name, sections, {}, {});
  if (specs) specs.kind = kind;
  return specs;
}

export async function fetchListingPage(url) {
  return gsmClient.fetchText(url, { timeout: 15000 });
}

export async function fetchProductPage(url) {
  return gsmClient.fetchText(url, { timeout: 18000 });
}

/* r.jina.ai okuyucu istemcisi: anonim kullanımda dakikalık istek sınırı vardır.
   İstekleri yavaş aralıklarla başlatır; 429/403'te kısa süreli devre dışı kalır. */
let readerBlockedUntil = 0;
const READER_BLOCK_PAUSE = 3 * 60 * 1000;
export function isReaderBlocked() {
  return Date.now() < readerBlockedUntil;
}
function noteReaderBlock() {
  readerBlockedUntil = Math.max(readerBlockedUntil, Date.now() + READER_BLOCK_PAUSE);
}
const readerClient = new PoliteClient({
  minInterval: Math.max(800, Number(process.env.READER_MIN_INTERVAL || 3200)),
  jitter: 500,
  retries: 3,
  cooldownBase: 6000,
  cooldownMax: 20000,
  timeout: 45000,
  label: 'Okuyucu (r.jina.ai)',
  headers: { Accept: 'text/plain', 'X-Return-Format': 'markdown' },
  shouldAbort: () => isReaderBlocked(),
  onRateLimit: () => noteReaderBlock(),
});

/** GSMArena doğrudan erişim ve r.jina.ai okuyucu devre kesici durumları (health paneli için). */
export function getGsmSourceStatus() {
  const now = Date.now();
  const pick = (c) => ({
    requests: c.stats.requests,
    rateLimits: c.stats.rateLimits,
    errors: c.stats.errors,
    skipped: c.stats.skipped,
  });
  return {
    gsmarena: {
      blocked: now < gsBlockedUntil,
      blockedRemainingMs: Math.max(0, gsBlockedUntil - now),
      ...pick(gsmClient),
    },
    reader: {
      blocked: now < readerBlockedUntil,
      blockedRemainingMs: Math.max(0, readerBlockedUntil - now),
      ...pick(readerClient),
    },
  };
}

/**
 * r.jina.ai okuyucuyla sayfayı markdown olarak getirir (GSMArena doğrudan erişimi engellediğinde).
 * Okuyucu tarafında www.gsmarena.com zaman zaman domain engeline takıldığı için mobil adres (m.gsmarena.com) kullanılır;
 * aynı ürün sayfası orada da aynı içerikle yayınlanır.
 */
export async function fetchMarkdownViaReader(url, { timeout } = {}) {
  const target = String(url).replace('://www.gsmarena.com/', '://m.gsmarena.com/');
  return readerClient.fetchText(`https://r.jina.ai/${target}`, { timeout });
}
