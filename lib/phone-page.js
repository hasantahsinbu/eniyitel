import { BRAND_BY_SLUG, SITE_URL } from './config.js';
import * as store from './store.js';
import { buildItem } from './pipeline.js';
import { listModels } from './models.js';
import { phonePath } from './phone-url.js';
import { summarizePriceHistory, renderPriceHistorySvg } from './price-history.js';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const formatTl = (n) => {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(Math.round(Number(n))) + ' ₺';
};

const formatDate = (ts) => {
  if (!ts) return null;
  try {
    return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ts));
  } catch {
    return null;
  }
};

const formatShortDate = (ts) => {
  if (!ts) return null;
  try {
    return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(ts));
  } catch {
    return null;
  }
};

function truncate(text, max = 160) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 60 ? cut.slice(0, lastSpace) : cut).trimEnd() + '…';
}

function safeAbsolute(base, path) {
  if (!path) return '';
  if (/^https?:\/\//i.test(path)) return path;
  const b = String(base || '').replace(/\/+$/, '');
  if (!b) return path;
  return b + (path.startsWith('/') ? path : '/' + path);
}

function safeExternalUrl(url, fallback = '') {
  return /^https?:\/\//i.test(String(url || '')) ? String(url) : fallback;
}

function safeImageUrl(url) {
  return /^https?:\/\//i.test(String(url || '')) ? String(url) : '';
}

function safeJsonLd(value) {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

/* ------------------------------ veri toplama ------------------------------ */

function priceFromModel(model) {
  const bestPrice = Number(model?.price);
  if (!Number.isFinite(bestPrice) || bestPrice < 1000) return null;
  return {
    bestPrice,
    offerCount: Number(model.offerCount) || 0,
    cheapest: model.priceUrl ? { url: model.priceUrl, name: model.name, price: bestPrice } : null,
    variants: [],
    fetchedAt: model.priceAt || null,
  };
}

/** Telefon sayfası için güncel önbellekteki kaydı (canlı istek tetiklemeden) derler. */
export async function getPhonePageData(id) {
  const key = String(id ?? '').replace(/[^\d]/g, '');
  if (!key) return null;

  const stored = await store.getPhoneEntry(key);
  if (stored && stored.specKind && stored.specKind !== 'phone') return null;

  let allModels = [];
  try {
    allModels = await listModels({ since: 2010 });
  } catch {
    allModels = [];
  }
  const model = allModels.find((m) => String(m.id) === key) || null;
  if (!stored && !model) return null;

  const merged = stored ? { ...stored } : {
    id: key,
    name: model.name,
    maker: model.maker,
    url: model.url,
    image: model.image,
    announced: model.announced || null,
    announcedTs: model.announcedTs || 0,
  };
  if (!merged.name) merged.name = model?.name || '';
  if (!merged.maker) merged.maker = model?.maker || '';
  if (!merged.url) merged.url = model?.url || null;
  if (!merged.image) merged.image = model?.image || null;
  if (!merged.announced) merged.announced = model?.announced || null;
  if (!merged.announcedTs) merged.announcedTs = model?.announcedTs || 0;

  const price = merged.price || priceFromModel(model);
  const entryForItem = merged.price === price ? merged : { ...merged, price };
  const displayName = String(merged.specs?.name || model?.name || merged.name || '')
    .replace(/\s*-\s*Full\s+(?:phone|tablet|watch)\s+specifications\s*$/i, '')
    .trim();
  if (!displayName) return null;

  const maker = merged.maker || model?.maker || '';
  const brief = merged.brief || (model && (model.displayIn || model.chipset || model.batteryMah)
    ? { displayIn: model.displayIn, chipset: model.chipset, batteryMah: model.batteryMah }
    : null);
  const phone = {
    id: key,
    name: displayName,
    maker,
    image: merged.image || null,
    url: merged.url || null,
    announced: merged.announced || (model?.announcedEstimated ? null : model?.announced) || null,
    announcedTs: merged.announcedTs || (model?.announcedEstimated ? 0 : model?.announcedTs) || 0,
    brief,
  };
  const item = buildItem(phone, entryForItem);
  const brand = BRAND_BY_SLUG.get(maker);
  const related = allModels
    .filter((m) => String(m.id) !== key && m.maker === maker && !m.excluded)
    .slice(0, 6)
    .map((m) => ({
      id: String(m.id),
      name: m.name,
      path: phonePath(m.id, m.name),
      image: m.image || null,
      announced: m.announced || (m.announcedYear ? String(m.announcedYear) : ''),
      price: Number(m.price) > 0 ? Number(m.price) : null,
    }));

  const priceHistory = summarizePriceHistory(merged.priceHistory, {
    currentPrice: price?.bestPrice ?? null,
    currentAt: merged.priceAt ?? price?.fetchedAt ?? null,
  });

  return {
    id: item.id,
    name: item.name || displayName,
    maker,
    makerName: brand?.name || model?.makerName || maker,
    image: item.image || null,
    url: item.url || null,
    announced: phone.announced,
    announcedTs: phone.announcedTs,
    brief,
    path: phonePath(item.id, item.name || displayName),
    price,
    priceHistory: { ...priceHistory, svg: renderPriceHistorySvg(priceHistory) },
    features: item.features,
    specs: {
      quick: merged.specs?.quick || {},
      sections: merged.specs?.sections || {},
      tests: merged.specs?.tests || null,
      priceText: merged.specs?.priceText || null,
      announced: merged.specs?.announced || null,
      status: merged.specs?.status || null,
      specsAt: merged.specsAt || null,
      via: merged.specsVia || null,
    },
    related,
    sources: {
      gsmarena: item.url || model?.url || null,
      akakce: price?.cheapest?.url || null,
      specsAt: merged.specsAt || null,
      priceAt: merged.priceAt || null,
      liveSpecs: merged.specsVia || null,
    },
    updatedAt: Math.max(Number(merged.priceAt) || 0, Number(merged.specsAt) || 0) || null,
  };
}

/* ------------------------------ SEO verisi ------------------------------ */

export function buildPhoneSeo(data, siteUrl = SITE_URL) {
  const base = String(siteUrl || '').replace(/\/+$/, '');
  const path = data.path || phonePath(data.id, data.name);
  const canonical = safeAbsolute(base, path);
  const f = data.features || {};
  const price = data.price?.bestPrice;

  const specBits = [];
  if (f.display?.summary || f.display?.chip) specBits.push(`ekranı ${f.display.summary || f.display.chip}`);
  if (f.chipset?.label) specBits.push(`işlemcisi ${f.chipset.label}`);
  if (f.camera?.summary) specBits.push(`kamerası ${f.camera.summary}`);
  if (f.battery?.summary) specBits.push(`bataryası ${f.battery.summary}`);
  const descParts = [`${data.name} fiyatı ve teknik özellikleri.`];
  if (price) {
    descParts.push(`Akakçe'de en düşük fiyat ${formatTl(price)}${data.price?.offerCount ? ` (${data.price.offerCount} teklif)` : ''}.`);
  }
  if (specBits.length) descParts.push(`Öne çıkanlar: ${specBits.slice(0, 3).join(', ')}.`);
  descParts.push("GSMArena ve Akakçe verileriyle güncellenir.");
  const description = truncate(descParts.join(' '), 160);

  const title = truncate(`${data.name} Fiyatı ve Teknik Özellikleri${data.announced ? ` (${data.announced})` : ''} · En İyi Tel`, 190);
  const image = safeImageUrl(data.image);
  const akakceUrl = safeExternalUrl(
    data.price?.cheapest?.url || data.sources?.akakce,
    `https://www.akakce.com/arama/?q=${encodeURIComponent(data.name)}`,
  );

  const product = {
    '@type': 'Product',
    name: data.name,
    description,
    sku: String(data.id),
    category: 'Smartphone',
    url: canonical,
    ...(image ? { image: [image] } : {}),
    ...(data.makerName || data.maker ? { brand: { '@type': 'Brand', name: data.makerName || data.maker } } : {}),
  };
  if (price) {
    product.offers = {
      '@type': 'Offer',
      url: akakceUrl,
      priceCurrency: 'TRY',
      price: String(Math.round(Number(price))),
      availability: 'https://schema.org/InStock',
      itemCondition: 'https://schema.org/NewCondition',
    };
  }

  const graph = [product];
  const breadcrumbs = [
    { name: 'Ana Sayfa', url: safeAbsolute(base, '/') },
    { name: 'Telefon Modelleri', url: safeAbsolute(base, '/modeller.html') },
    { name: data.name, url: canonical },
  ];
  graph.push({
    '@type': 'BreadcrumbList',
    itemListElement: breadcrumbs.map((b, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: b.name,
      item: b.url,
    })),
  });

  return {
    title,
    description,
    canonical,
    image,
    akakceUrl,
    jsonLd: { '@context': 'https://schema.org', '@graph': graph },
  };
}

/* ------------------------------ HTML yardımcıları ------------------------------ */

const ICONS = {
  logo: '<rect x="7" y="2.5" width="10" height="19" rx="3"/><path d="M10.5 5.6h3"/><path d="M12 9.4l1 2.5 2.5 1-2.5 1-1 2.5-1-2.5-2.5-1 2.5-1 1-2.5z" fill="currentColor" stroke="none"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M16.5 16.5L21 21"/>',
  external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
  globe: '<circle cx="12" cy="12" r="9.5"/><path d="M2.5 12h19M12 2.5c3 3 3 16 0 19M12 2.5c-3 3-3 16 0 19"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v5h-5"/>',
  check: '<path d="M4 12.5l5 5L20 6.5"/>',
  warn: '<path d="M12 3.5l9.5 17h-19L12 3.5z"/><path d="M12 10v4.5M12 17.5v.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.5 2"/>',
  display: '<rect x="6" y="2.5" width="12" height="19" rx="3"/><path d="M10.5 18.3h3"/>',
  chip: '<rect x="7" y="7" width="10" height="10" rx="2"/><path d="M10 2.5V5M14 2.5V5M10 19v2.5M14 19v2.5M2.5 10H5M2.5 14H5M19 10h2.5M19 14h2.5"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>',
  battery: '<rect x="2" y="7" width="17" height="10" rx="2.5"/><path d="M22 10.5v3"/><path d="M10.5 9l-2 3.5h3L9.5 15.5"/>',
  shield: '<path d="M12 2.5l8 3v6c0 5-3.4 8.5-8 10-4.6-1.5-8-5-8-10v-6l8-3z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  weight: '<circle cx="12" cy="5" r="2.5"/><path d="M6.5 8h11l3.5 12H3L6.5 8z"/>',
  info: '<circle cx="12" cy="12" r="9.5"/><path d="M12 11v6M12 7.5v.01"/>',
  spark: '<path d="M4.5 5.5h15a2 2 0 0 1 2 2v7.5a2 2 0 0 1-2 2H11l-4.5 3.5v-3.5h-2a2 2 0 0 1-2-2V7.5a2 2 0 0 1 2-2z"/><path d="M8 10h8M8 13h5"/>',
  watch: '<path d="M6 3.5h12a1 1 0 0 1 1 1v16l-7-4-7 4v-16a1 1 0 0 1 1-1z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M4.6 4.6L6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4"/>',
  moon: '<path d="M20.5 14.2A8.7 8.7 0 0 1 9.8 3.5 8.7 8.7 0 1 0 20.5 14.2z"/>',
  auto: '<circle cx="12" cy="12" r="8.5"/><path d="M12 3.5v17"/><path d="M12 5.5a6.5 6.5 0 0 1 0 13z" fill="currentColor" stroke="none"/>',
  chart: '<path d="M4 19V5M4 19h16"/><path d="M7 15l4-4 3 2.5 4.5-5.5"/><circle cx="18.5" cy="8" r="1.2" fill="currentColor" stroke="none"/>',
};

const svg = (name, cls = '') =>
  `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

function iconSprite() {
  return `<svg xmlns="http://www.w3.org/2000/svg" style="display:none" aria-hidden="true">
${Object.entries(ICONS).map(([id, body]) => `  <symbol id="i-${id}" viewBox="0 0 24 24">${body}</symbol>`).join('\n')}
</svg>`;
}

const DETAIL_GROUPS = [
  ['Ekran', ['Display']],
  ['Performans', ['Platform']],
  ['Kamera', ['Main Camera', 'Selfie camera']],
  ['Batarya', ['Battery']],
  ['Bellek', ['Memory']],
  ['Gövde & Tasarım', ['Body']],
  ['Bağlantı', ['Comms']],
  ['Ses', ['Sound']],
  ['Özellikler', ['Features']],
  ['Genel', ['Launch', 'Misc']],
];

const SPEC_LABEL_TR = {
  Technology: 'Teknoloji', Speed: 'Hız', Announced: 'Duyuruldu', Status: 'Durum', Dimensions: 'Boyutlar',
  Weight: 'Ağırlık', Build: 'Yapı', SIM: 'SIM', Other: 'Diğer', Type: 'Tür', Size: 'Boyut',
  Resolution: 'Çözünürlük', Protection: 'Koruma', OS: 'İşletim sistemi', Chipset: 'Yonga seti',
  CPU: 'İşlemci (CPU)', GPU: 'Grafik (GPU)', 'Card slot': 'Kart yuvası', Internal: 'Dahili depolama',
  Features: 'Özellikler', Video: 'Video', Loudspeaker: 'Hoparlör', '3.5mm jack': '3.5 mm kulaklık girişi',
  WLAN: 'Wi-Fi', Bluetooth: 'Bluetooth', Positioning: 'Konumlandırma', GPS: 'GPS', NFC: 'NFC',
  Radio: 'FM radyo', USB: 'USB', Sensors: 'Sensörler', Charging: 'Şarj', Colors: 'Renkler',
  Models: 'Model kodları', Price: 'Çıkış fiyatı', Performance: 'Performans', Display: 'Ekran',
  Battery: 'Batarya', Triple: 'üçlü kamera', Quad: 'dörtlü kamera', Dual: 'çift kamera',
  Single: 'tek kamera', Penta: 'beşli kamera',
};
const trSpecLabel = (label) => SPEC_LABEL_TR[label] || label;
const specValue = (v) => esc(String(v).replace(/\s*\|\s*/g, ' · '));

function buildSpecGroups(data) {
  const sections = data.specs?.sections || {};
  const groups = [];
  const pushGroup = (title, rows) => {
    const visible = rows.filter(([label, value]) => value && !/^sar/i.test(label) && String(value).trim() !== '-');
    if (visible.length) groups.push([title, visible]);
  };
  const netRows = sections.Network
    ? Object.entries(sections.Network).filter(([k]) => /Technology|Speed/i.test(k)).map(([k, v]) => [trSpecLabel(k), v])
    : [];
  const commsRows = sections.Comms
    ? Object.entries(sections.Comms).filter(([k]) => !/bands/i.test(k)).map(([k, v]) => [trSpecLabel(k), v])
    : [];
  pushGroup('Bağlantı', [...netRows, ...commsRows]);
  for (const [title, secs] of DETAIL_GROUPS) {
    if (title === 'Bağlantı') continue;
    const rows = [];
    for (const sec of secs) {
      if (!sections[sec]) continue;
      for (const [label, value] of Object.entries(sections[sec])) {
        const isCam = sec === 'Main Camera' || sec === 'Selfie camera';
        const lbl = isCam ? `${sec === 'Selfie camera' ? 'Ön' : 'Arka'} ${trSpecLabel(label)}` : trSpecLabel(label);
        rows.push([lbl, value]);
      }
    }
    pushGroup(title, rows);
  }
  if (!groups.length && data.brief) {
    const b = data.brief;
    const rows = [];
    if (b.displayIn) rows.push(['Ekran', `${b.displayIn} inç`]);
    if (b.chipset) rows.push(['Yonga seti', b.chipset]);
    if (b.batteryMah) rows.push(['Batarya', `${b.batteryMah} mAh`]);
    if (b.storage) rows.push(['Depolama', b.storage]);
    if (b.ram) rows.push(['RAM', b.ram]);
    if (rows.length) groups.push(['Özet teknik bilgiler', rows]);
  }
  return groups;
}

function buildHighlights(data) {
  const f = data.features || {};
  const items = [];
  if (f.chipset?.label) items.push(['chip', 'İşlemci', f.chipset.label]);
  if (f.display?.summary || f.display?.chip) items.push(['display', 'Ekran', f.display.summary || f.display.chip]);
  if (f.camera?.summary) items.push(['camera', 'Kamera', f.camera.summary]);
  if (f.battery?.summary) items.push(['battery', 'Batarya', f.battery.summary]);
  if (f.body?.summary) items.push(['weight', 'Gövde', f.body.summary]);
  if (f.software?.summary) items.push(['refresh', 'Yazılım', f.software.summary]);
  if (f.water?.ip) items.push(['shield', 'Dayanıklılık', f.water.ip + (f.water.milStd ? ' + MIL-STD' : '')]);
  return items;
}

function buildPills(data) {
  const f = data.features || {};
  const pills = [];
  if (f.has5g) pills.push('5G');
  if (f.hasNfc) pills.push('NFC');
  if (f.audio?.stereo) pills.push('Stereo hoparlör');
  if (f.audio?.hasJack) pills.push('3.5 mm giriş');
  if (f.memory?.expandable) pills.push('microSD');
  if (f.water?.ip) pills.push(f.water.ip + (f.water.milStd ? ' + MIL-STD' : ''));
  return pills;
}

function htmlHead({ title, description, canonical = '', image = '', robots = 'index, follow, max-image-preview:large', jsonLd = null }) {
  const imageTags = image
    ? `\n  <meta property="og:image" content="${esc(image)}">\n  <meta name="twitter:image" content="${esc(image)}">`
    : '';
  return `<!doctype html>
<html lang="tr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
  <title>${esc(title)}</title>
  <meta name="description" content="${esc(description)}">
  <meta name="robots" content="${esc(robots)}">
  ${canonical ? `<link rel="canonical" href="${esc(canonical)}">` : ''}
  <meta property="og:locale" content="tr_TR">
  <meta property="og:site_name" content="En İyi Tel">
  <meta property="og:type" content="${canonical ? 'product' : 'website'}">
  <meta property="og:title" content="${esc(title)}">
  <meta property="og:description" content="${esc(description)}">
  ${canonical ? `<meta property="og:url" content="${esc(canonical)}">` : ''}${imageTags}
  <meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">
  <meta name="twitter:title" content="${esc(title)}">
  <meta name="twitter:description" content="${esc(description)}">
  <meta name="theme-color" content="#070a10">
  <meta name="color-scheme" content="dark light">
  <meta name="mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-capable" content="yes">
  <meta name="apple-mobile-web-app-title" content="En İyi Tel">
  <link rel="manifest" href="/manifest.webmanifest">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="icon" href="/icons/icon-192.png" type="image/png" sizes="192x192">
  <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">
  <script src="/theme-init.js"></script>
  <link rel="stylesheet" href="/fonts.css">
  <link rel="stylesheet" href="/styles.css">${jsonLd ? `\n  <script type="application/ld+json">${safeJsonLd(jsonLd)}</script>` : ''}
</head>`;
}

function siteHeader() {
  return `<header class="site-header">
  <div class="container header-inner">
    <a class="logo" href="/" aria-label="En İyi Tel ana sayfa">
      <span class="logo-mark"><svg class="ic ic-fill" aria-hidden="true"><use href="#i-logo"/></svg></span>
      <span class="logo-text">En İyi <b>Tel</b></span>
    </a>
    <nav class="nav" id="site-nav" aria-label="Ana menü">
      <a href="/index.html#bul" class="nav-link">Bütçeye Göre Telefon</a>
      <a href="/katlanabilir.html" class="nav-link">Katlanabilir</a>
      <a href="/modeller.html" class="nav-link">Modeller &amp; Anketler</a>
      <a href="/izleme.html" class="nav-link">İzleme Listem <span class="watch-nav-count hidden" data-watch-count>0</span></a>
      <a href="/efsaneler.html" class="nav-link">Efsaneler</a>
      <a href="/markalar.html" class="nav-link">Marka Hikayeleri</a>
      <a href="/sozluk.html" class="nav-link">Özellik Rehberi</a>
    </nav>
    <div class="header-actions">
      <div class="live-pill" title="Telefon verileri ve fiyatlar internetten canlı çekilir">
        <span class="pulse"></span> Canlı veri
      </div>
      <button type="button" class="theme-toggle" id="theme-toggle" data-theme-toggle aria-label="Tema tercihini değiştir" title="Tema tercihini değiştir">
        <svg class="ic theme-icon theme-icon-system" aria-hidden="true"><use href="#i-auto"/></svg>
        <svg class="ic theme-icon theme-icon-light" aria-hidden="true"><use href="#i-sun"/></svg>
        <svg class="ic theme-icon theme-icon-dark" aria-hidden="true"><use href="#i-moon"/></svg>
      </button>
      <button type="button" class="nav-toggle" id="nav-toggle" aria-controls="site-nav" aria-expanded="false" aria-label="Menüyü aç">
        <svg class="ic ic-menu-open" aria-hidden="true"><use href="#i-menu"/></svg>
        <svg class="ic ic-menu-close" aria-hidden="true"><use href="#i-x"/></svg>
      </button>
    </div>
  </div>
</header>`;
}

function siteFooter() {
  return `<footer class="site-footer">
  <div class="container footer-inner">
    <div class="logo small">
      <span class="logo-mark"><svg class="ic ic-fill"><use href="#i-logo"/></svg></span>
      <span class="logo-text">En İyi <b>Tel</b></span>
    </div>
    <p>Bütçene, markana ve ihtiyacına göre telefon seçmeni kolaylaştıran bir karşılaştırma aracı.</p>
    <span class="footer-meta">GSMArena + Akakçe canlı verisi · <span id="footer-year"></span></span>
  </div>
</footer>`;
}

function formatPointDate(ts) {
  if (!ts) return '';
  try {
    return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
  } catch {
    return '';
  }
}

function renderHistorySection(history) {
  if (!history || !history.count || history.current == null) return '';
  const direction = history.direction || 'flat';
  const pointsCount = history.count || history.points?.length || 0;
  const changeLabel = direction === 'flat'
    ? 'Değişim yok'
    : `${direction === 'down' ? '↓' : '↑'} ${formatTl(Math.abs(history.change))} (${String(Math.abs(history.changePct ?? 0)).replace('.', ',')}%)`;
  const lowDate = history.lowest?.t ? formatShortDate(history.lowest.t) : '';
  const highDate = history.highest?.t ? formatShortDate(history.highest.t) : '';
  const spanLabel = history.spanDays > 0 ? `son ${history.spanDays} gün` : 'yeni kayıt';
  const low30 = history.low30Price != null ? formatTl(history.low30Price) : null;
  const change30 = history.low30Price != null
    ? `${history.change30 < 0 ? '↓' : history.change30 > 0 ? '↑' : '·'} ${formatTl(Math.abs(history.change30))} (${String(Math.abs(history.change30Pct ?? 0)).replace('.', ',')}%)`
    : null;
  const recent = (history.points || []).slice(-8).reverse();
  const chart = history.svg || renderPriceHistorySvg(history);
  const chartHtml = chart
    ? `<div class="ph-chart-wrap">${chart}</div>`
    : `<p class="phone-empty-note">Grafik için en az iki farklı fiyat kaydı gerekir. Fiyat her güncellendiğinde geçmiş burada birikir.</p>`;
  const recentHtml = recent.length
    ? `<div class="ph-table-wrap"><table class="ph-table">
        <caption class="sr-only">Son fiyat kayıtları</caption>
        <thead><tr><th scope="col">Tarih</th><th scope="col">En düşük fiyat</th><th scope="col">Teklif</th></tr></thead>
        <tbody>${recent.map((pt) => `<tr><td>${esc(formatPointDate(pt.t))}</td><td><b>${esc(formatTl(pt.price))}</b></td><td>${pt.offerCount ? `${esc(pt.offerCount)} teklif` : '—'}</td></tr>`).join('')}</tbody>
      </table>${pointsCount > recent.length ? `<p class="ph-more-note">+ ${pointsCount - recent.length} eski kayıt grafikte görünüyor.</p>` : ''}</div>`
    : '';
  return `<div class="dm-section price-history-section" id="fiyat-gecmisi">
    <h2>Fiyat geçmişi <span class="phone-sub">(Akakçe · ${esc(pointsCount)} kayıt · ${esc(spanLabel)})</span></h2>
    <div class="ph-stats" aria-label="Fiyat geçmişi özeti">
      <div class="ph-stat"><small>Güncel</small><b>${esc(formatTl(history.current))}</b><span>${esc(formatShortDate(history.updatedAt || history.last?.t) || '')}</span></div>
      <div class="ph-stat"><small>En düşük</small><b>${esc(formatTl(history.lowest?.price))}</b><span>${esc(lowDate || '')}</span></div>
      <div class="ph-stat"><small>En yüksek</small><b>${esc(formatTl(history.highest?.price))}</b><span>${esc(highDate || '')}</span></div>
      ${low30 ? `<div class="ph-stat"><small>30 gün en düşük</small><b>${esc(low30)}</b><span>${history.is30DayLow ? 'şu an en düşük' : 'son 30 gün'}</span></div>` : ''}
      <div class="ph-stat"><small>Ortalama</small><b>${esc(formatTl(history.average))}</b><span>${esc(pointsCount)} nokta</span></div>
      <div class="ph-stat ph-change ${esc(direction)}"><small>İlk kayda göre</small><b>${esc(changeLabel)}</b><span>${esc(formatShortDate(history.first?.t) || '')} → ${esc(formatShortDate(history.updatedAt || history.last?.t) || '')}</span></div>
      ${change30 ? `<div class="ph-stat ph-change ${history.change30 < 0 ? 'down' : history.change30 > 0 ? 'up' : 'flat'}"><small>30 gün değişim</small><b>${esc(change30)}</b><span>son 30 gün</span></div>` : ''}
    </div>
    ${chartHtml}
    ${recentHtml}
  </div>`;
}

/* ------------------------------ sayfa çizimi ------------------------------ */

export function renderPhonePage(data, { siteUrl = SITE_URL } = {}) {
  const seo = buildPhoneSeo(data, siteUrl);
  const f = data.features || {};
  const p = data.price || {};
  const akakceUrl = seo.akakceUrl;
  const gsmUrl = safeExternalUrl(data.url || data.sources?.gsmarena);
  const image = safeImageUrl(data.image);
  const priceNote = p.bestPrice
    ? [
      p.storageGB ? `${p.storageGB} GB` : null,
      p.offerCount ? `${p.offerCount} satıcı teklifi` : null,
      'Akakçe en düşük fiyat',
      p.fetchedAt ? `${formatShortDate(p.fetchedAt)} itibarıyla` : null,
    ].filter(Boolean).join(' · ')
    : "Akakçe'de güncel fiyat için bağlantıyı kullanabilirsin.";

  const highlights = buildHighlights(data);
  const pills = buildPills(data);
  const historyHtml = renderHistorySection(data.priceHistory);
  const watchAttrs = [
    `data-id="${esc(data.id)}"`,
    `data-name="${esc(data.name)}"`,
    `data-maker="${esc(data.makerName || data.maker || '')}"`,
    `data-image="${esc(image)}"`,
    `data-path="${esc(data.path || phonePath(data.id, data.name))}"`,
    `data-price="${p.bestPrice ? esc(p.bestPrice) : ''}"`,
    `data-offer-count="${p.offerCount ? esc(p.offerCount) : ''}"`,
  ].join(' ');
  const variants = Array.isArray(p.variants) ? p.variants.filter((v) => v && v.price > 0) : [];
  const tests = data.specs?.tests || {};
  const testTiles = [];
  if (tests.performance) testTiles.push(['Performans (AnTuTu / GeekBench)', tests.performance]);
  if (tests.display) testTiles.push(['Ekran parlaklığı (ölçülen)', tests.display]);
  if (tests.loudspeaker) testTiles.push(['Hoparlör ses seviyesi', tests.loudspeaker]);
  if (tests.battery) testTiles.push(['Batarya testi', tests.battery]);
  if (data.specs?.priceText) testTiles.push(['Avrupa / ABD çıkış fiyatı', data.specs.priceText]);
  const specGroups = buildSpecGroups(data);
  const related = Array.isArray(data.related) ? data.related.slice(0, 6) : [];
  const brandCompare = data.maker && BRAND_BY_SLUG.has(data.maker)
    ? `/sonuclar.html?brands=${encodeURIComponent(data.maker)}`
    : null;
  const updated = formatDate(data.updatedAt || data.sources?.priceAt || data.sources?.specsAt);

  const specsHtml = specGroups.length
    ? specGroups.map(([title, rows]) => `<div class="spec-group"><h3>${esc(title)}</h3><table class="spec-table"><tbody>${rows
      .map(([label, value]) => `<tr><td>${esc(label)}</td><td>${specValue(value)}</td></tr>`)
      .join('')}</tbody></table></div>`).join('')
    : `<p class="phone-empty-note">Bu modelin ayrıntılı teknik özellik tablosu henüz kayıtlı değil.${gsmUrl ? ` Tam özellikler için <a href="${esc(gsmUrl)}" target="_blank" rel="noopener">GSMArena sayfasına</a> bakabilirsin.` : ''}</p>`;

  const relatedHtml = related.length
    ? `<section class="phone-related" aria-labelledby="related-title">
      <div class="phone-section-head">
        <h2 id="related-title">${esc(data.makerName || data.maker)} diğer modelleri</h2>
        <a class="phone-text-link" href="/modeller.html">Tüm modeller ${svg('arrow')}</a>
      </div>
      <div class="related-grid">
        ${related.map((m) => {
          const img = safeImageUrl(m.image);
          return `<a class="related-card" href="${esc(m.path)}">
            <span class="related-thumb">${img ? `<img src="${esc(img)}" alt="" width="52" height="62" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : svg('display')}</span>
            <span class="related-info"><b>${esc(m.name)}</b><small>${esc([m.announced, m.price ? formatTl(m.price) : null].filter(Boolean).join(' · ') || 'Teknik özellikler')}</small></span>
            ${svg('arrow', 'related-arrow')}
          </a>`;
        }).join('')}
      </div>
    </section>`
    : '';

  const html = `${htmlHead({
    title: seo.title,
    description: seo.description,
    canonical: seo.canonical,
    image: seo.image,
    jsonLd: seo.jsonLd,
  })}
<body data-page="phone" data-phone-id="${esc(data.id)}">
<a class="skip-link" href="#main-content">İçeriğe geç</a>
${iconSprite()}
${siteHeader()}
<main id="main-content" tabindex="-1" class="phone-page">
  <div class="container">
    <nav class="phone-breadcrumb" aria-label="Sayfa yolu">
      <a href="/">Ana Sayfa</a><span aria-hidden="true">/</span>
      <a href="/modeller.html">Telefon Modelleri</a><span aria-hidden="true">/</span>
      <span aria-current="page">${esc(data.name)}</span>
    </nav>

    <article class="phone-shell">
      <div class="dm-head phone-hero">
        <div class="dm-media phone-media">${image
          ? `<img src="${esc(image)}" alt="${esc(data.name)}" width="178" height="200" fetchpriority="high" referrerpolicy="no-referrer">`
          : `<div class="placeholder">${svg('display')}</div>`}</div>
        <div class="dm-info">
          <div class="dm-brand">${esc([data.makerName || data.maker, data.announced].filter(Boolean).join(' · '))}</div>
          <h1 class="dm-name phone-title">${esc(data.name)}</h1>
          <div class="dm-price-row">
            <span class="dm-price">${p.bestPrice ? formatTl(p.bestPrice) : 'Fiyat bilgisi henüz yok'}</span>
            <span class="price-note">${p.bestPrice ? `<span class="store-dot"></span>` : ''}${esc(priceNote)}</span>
          </div>
          <div class="dm-actions">
            <a class="btn-primary btn-sm" href="${esc(akakceUrl)}" target="_blank" rel="noopener">${svg('external')} Akakçe'de Fiyatları Gör</a>
            ${gsmUrl ? `<a class="btn-ghost btn-sm" href="${esc(gsmUrl)}" target="_blank" rel="noopener">${svg('globe')} GSMArena'da İncele</a>` : ''}
            <button type="button" class="btn-ghost btn-sm" id="share-btn" data-share-url="${esc(seo.canonical)}" data-share-title="${esc(data.name)}">
              ${svg('share')} <span>Paylaş</span>
            </button>
            <button type="button" class="btn-ghost btn-sm btn-watch" data-action="watch" aria-pressed="false" ${watchAttrs}>
              ${svg('watch')} <span data-watch-label>İzlemeye Ekle</span>
            </button>
            <button type="button" class="btn-ghost btn-sm" id="phone-refresh-btn" data-id="${esc(data.id)}">
              ${svg('refresh')} <span>Fiyatı Güncelle</span>
            </button>
            <a class="btn-ghost btn-sm" href="/asistan.html?phone=${esc(data.id)}">${svg('spark')} Asistana Sor</a>
          </div>
          ${brandCompare ? `<div class="phone-secondary-link"><a class="phone-text-link" href="${esc(brandCompare)}">${svg('search')} ${esc(data.makerName || data.maker)} modellerini karşılaştır</a></div>` : ''}
          ${pills.length ? `<div class="dm-pills">${pills.map((x) => `<span class="mini-chip">${esc(x)}</span>`).join('')}</div>` : ''}
        </div>
      </div>

      ${highlights.length ? `<div class="dm-section">
        <h2>Öne çıkan özellikler</h2>
        <div class="highlights phone-highlights">
          ${highlights.map(([ic, label, value]) => `<div class="hl"><div class="hl-top">${svg(ic)}<span>${esc(label)}</span></div><b>${esc(value)}</b></div>`).join('')}
        </div>
      </div>` : ''}

      ${historyHtml}

      ${variants.length ? `<div class="dm-section">
        <h2>Fiyat teklifleri <span class="phone-sub">(Akakçe${p.fetchedAt ? ` · ${esc(formatShortDate(p.fetchedAt) || '')}` : ''})</span></h2>
        ${variants.slice(0, 8).map((v) => {
          const url = safeExternalUrl(v.url, akakceUrl);
          return `<a class="offer-row" href="${esc(url)}" target="_blank" rel="noopener">
            <span class="o-name">${esc(v.name || data.name)}</span>
            <span class="o-count">${v.offerCount ? `${esc(v.offerCount)} teklif` : ''}</span>
            <span class="o-price">${esc(formatTl(v.price))}</span>
            ${svg('external')}
          </a>`;
        }).join('')}
      </div>` : ''}

      ${testTiles.length ? `<div class="dm-section">
        <h2>GSMArena testleri</h2>
        <div class="test-grid">${testTiles.map(([label, value]) => `<div class="test-tile"><small>${esc(label)}</small><b>${specValue(value)}</b></div>`).join('')}</div>
      </div>` : ''}

      <div class="dm-section">
        <h2>Teknik özellikler${data.specs?.specsAt ? ` <span class="phone-sub">(GSMArena · ${esc(formatShortDate(data.specs.specsAt) || '')})</span>` : ''}</h2>
        <div class="phone-specs">${specsHtml}</div>
      </div>

      <p class="phone-disclaimer">${svg('info')} Kaynaklar: GSMArena (teknik özellikler) ve Akakçe (Türkiye fiyatları). Fiyatlar bilgilendirme amaçlıdır; satın alma işlemi satıcıda tamamlanır.${updated ? ` Son güncelleme: ${esc(updated)}.` : ''}</p>
    </article>

    ${relatedHtml}

    <section class="phone-cta">
      <div>
        <h2>Bütçene en uygun telefonu bul</h2>
        <p>Bütçeni ve önceliklerini söyle; GSMArena ve Akakçe'den canlı tarayıp en iyi eşleşmeleri sıralayalım.</p>
      </div>
      <a class="btn-primary btn-sm" href="/index.html#bul">Telefon Aramaya Başla ${svg('arrow')}</a>
    </section>
  </div>
</main>
${siteFooter()}
<div id="toast" class="toast hidden" role="status" aria-live="polite"></div>
<script src="/menu.js" defer></script>
<script type="module" src="/js/watchlist-global.js"></script>
<script type="module" src="/js/phone-page.js"></script>
</body>
</html>`;
  return html;
}

export function renderPhoneNotFound(siteUrl = '') {
  const canonical = safeAbsolute(siteUrl, '/');
  return `${htmlHead({
    title: 'Telefon bulunamadı · En İyi Tel',
    description: 'Aradığın telefon sayfası bulunamadı. Tüm telefon modellerine göz atabilir veya bütçene göre canlı arama yapabilirsin.',
    canonical,
    robots: 'noindex, follow',
  })}
<body data-page="notfound">
<a class="skip-link" href="#main-content">İçeriğe geç</a>
${iconSprite()}
${siteHeader()}
<main id="main-content" tabindex="-1" class="phone-page">
  <div class="container">
    <section class="phone-shell phone-notfound">
      <div class="phone-notfound-icon">${svg('warn')}</div>
      <h1>Telefon bulunamadı</h1>
      <p>Aradığın telefon sayfası kaldırılmış ya da adresi yanlış olabilir. Tüm modellere göz atabilir veya bütçene göre canlı arama yapabilirsin.</p>
      <div class="dm-actions phone-notfound-actions">
        <a class="btn-primary btn-sm" href="/modeller.html">Tüm Modeller ${svg('arrow')}</a>
        <a class="btn-ghost btn-sm" href="/index.html#bul">Telefon Ara</a>
      </div>
    </section>
  </div>
</main>
${siteFooter()}
<script src="/menu.js" defer></script>
</body>
</html>`;
}

/* ------------------------------ robots & sitemap ------------------------------ */

const xmlEscape = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

export function renderRobotsTxt(siteUrl = SITE_URL) {
  const base = String(siteUrl || '').replace(/\/+$/, '');
  return `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${base || ''}/sitemap.xml\n`;
}

/**
 * Ana sayfalar + tüm telefon sayfalarını içeren XML sitemap.
 * entries: [{ path, lastmod? }] ya da doğrudan path dizeleri.
 */
export function renderSitemapXml(entries = [], siteUrl = SITE_URL) {
  const base = String(siteUrl || '').replace(/\/+$/, '');
  const seen = new Set();
  const urls = [];
  const add = (path, lastmod = null) => {
    if (!path || seen.has(path)) return;
    seen.add(path);
    urls.push({ loc: path.startsWith('http') ? path : base + path, lastmod });
  };
  for (const p of ['/', '/katlanabilir.html', '/modeller.html', '/markalar.html', '/efsaneler.html', '/sozluk.html']) add(p);
  for (const entry of entries) {
    if (typeof entry === 'string') add(entry);
    else if (entry && entry.path) add(entry.path, entry.lastmod || null);
  }
  const body = urls.map(({ loc, lastmod }) => {
    const ts = lastmod && Number.isFinite(Number(lastmod)) ? new Date(Number(lastmod)) : null;
    const lastmodTag = ts && !Number.isNaN(ts.getTime()) ? `\n    <lastmod>${ts.toISOString()}</lastmod>` : '';
    return `  <url>\n    <loc>${xmlEscape(loc)}</loc>${lastmodTag}\n  </url>`;
  }).join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`;
}
