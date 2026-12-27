/* ==========================================================================
   En İyi Tel — fiyat geçmişi yardımcıları (saf veri + SVG grafik)
   ========================================================================== */

export const PRICE_HISTORY_MAX = 180;
export const PRICE_HISTORY_SAME_PRICE_MS = 24 * 60 * 60 * 1000;

const cleanPrice = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 1000 ? Math.round(n) : null;
};

const cleanTime = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};

const cleanCount = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

/** Kayıtlı fiyat geçmişini güvenli biçime getirir: geçersizleri atar, zamana göre sıralar, sınırlar. */
export function normalizePriceHistory(history, maxPoints = PRICE_HISTORY_MAX) {
  if (!Array.isArray(history)) return [];
  const points = [];
  for (const raw of history) {
    if (!raw || typeof raw !== 'object') continue;
    const t = cleanTime(raw.t ?? raw.at ?? raw.priceAt);
    const price = cleanPrice(raw.price ?? raw.p ?? raw.bestPrice);
    if (!t || !price) continue;
    const offerCount = cleanCount(raw.offerCount ?? raw.offers ?? raw.o);
    points.push({ t, price, offerCount });
  }
  points.sort((a, b) => a.t - b.t);
  const out = [];
  for (const p of points) {
    if (out.length && out[out.length - 1].t === p.t) out[out.length - 1] = p;
    else out.push(p);
  }
  const limit = Math.max(1, Math.floor(Number(maxPoints) || PRICE_HISTORY_MAX));
  return out.length > limit ? out.slice(-limit) : out;
}

/**
 * Yeni canlı fiyat gözlemini geçmişe ekler.
 * - Aynı fiyat 24 saat içinde tekrar görülürse yeni nokta açmaz (teklif sayısını günceller).
 * - Aynı fiyat 24 saatten sonra görülürse günlük süreklilik noktası ekler.
 * - İlk geçmiş kaydında önceki önbellek fiyatı varsa başlangıç noktası olarak tohumlar.
 */
export function appendPricePoint(
  history,
  point,
  { previousPrice = null, previousAt = null, previousOfferCount = 0, maxPoints = PRICE_HISTORY_MAX } = {},
) {
  let points = normalizePriceHistory(history, maxPoints);
  const t = cleanTime(point?.t);
  const price = cleanPrice(point?.price ?? point?.p ?? point?.bestPrice);
  if (!t || !price) return points;
  const offerCount = cleanCount(point?.offerCount ?? point?.o);

  if (!points.length) {
    const prevPrice = cleanPrice(previousPrice);
    const prevAt = cleanTime(previousAt);
    if (prevPrice && prevAt && prevAt < t) {
      points.push({ t: prevAt, price: prevPrice, offerCount: cleanCount(previousOfferCount) });
    }
  }

  const last = points[points.length - 1];
  if (last && t < last.t) {
    points.push({ t, price, offerCount });
    return normalizePriceHistory(points, maxPoints);
  }
  if (last && last.price === price) {
    if (t - last.t <= PRICE_HISTORY_SAME_PRICE_MS) {
      last.offerCount = Math.max(last.offerCount, offerCount);
      return points;
    }
    points.push({ t, price, offerCount });
  } else {
    points.push({ t, price, offerCount });
  }
  const limit = Math.max(1, Math.floor(Number(maxPoints) || PRICE_HISTORY_MAX));
  return points.length > limit ? points.slice(-limit) : points;
}

/**
 * Grafik ve özet kartları için fiyat geçmişini özetler.
 * Güncel fiyat verilmişse ve geçmişte yoksa/farklıysa son noktaya eklenir.
 */
export function summarizePriceHistory(
  history,
  { currentPrice = null, currentAt = null, maxPoints = PRICE_HISTORY_MAX } = {},
) {
  let points = normalizePriceHistory(history, maxPoints);
  const cp = cleanPrice(currentPrice);
  const ca = cleanTime(currentAt);
  if (cp) {
    const last = points[points.length - 1];
    if (!last) {
      points.push({ t: ca || Date.now(), price: cp, offerCount: 0 });
    } else if (last.price !== cp && (!ca || ca >= last.t)) {
      points.push({ t: ca || last.t + 1, price: cp, offerCount: 0 });
    }
  }
  const limit = Math.max(1, Math.floor(Number(maxPoints) || PRICE_HISTORY_MAX));
  if (points.length > limit) points = points.slice(-limit);

  if (!points.length) {
    return {
      points: [], count: 0, current: null, first: null, last: null,
      lowest: null, highest: null, average: null,
      change: 0, changePct: 0, direction: 'flat', spanDays: 0, updatedAt: ca || null,
      low30d: null, high30d: null, low30Price: null, high30Price: null,
      is30DayLow: false, change30: 0, change30Pct: 0, windowDays: 30,
    };
  }

  const first = points[0];
  const last = points[points.length - 1];
  let lowest = first;
  let highest = first;
  let sum = 0;
  for (const p of points) {
    if (p.price < lowest.price) lowest = p;
    if (p.price > highest.price) highest = p;
    sum += p.price;
  }
  const current = cp || last.price;
  const change = current - first.price;
  const changePct = first.price ? (change / first.price) * 100 : 0;

  // Son 30 gün penceresi: güncel fiyat ve son 30 gündeki gözlemler.
  const nowRef = ca || last.t;
  const cutoff = nowRef - 30 * 86400000;
  const recent = points.filter((p) => p.t >= cutoff);
  if (!recent.length) recent.push({ t: nowRef, price: current, offerCount: 0 });
  let low30 = recent[0];
  let high30 = recent[0];
  let sum30 = 0;
  for (const p of recent) {
    if (p.price < low30.price) low30 = p;
    if (p.price > high30.price) high30 = p;
    sum30 += p.price;
  }
  const base30 = recent[0];
  const change30 = current - base30.price;
  const change30Pct = base30.price ? (change30 / base30.price) * 100 : 0;
  return {
    points,
    count: points.length,
    current,
    first: { ...first },
    last: { ...last },
    lowest: { ...lowest },
    highest: { ...highest },
    average: Math.round(sum / points.length),
    change,
    changePct: Math.round(changePct * 10) / 10,
    direction: change < 0 ? 'down' : change > 0 ? 'up' : 'flat',
    spanDays: Math.max(0, Math.round((last.t - first.t) / 86400000)),
    updatedAt: ca || last.t,
    low30d: { ...low30 },
    high30d: { ...high30 },
    low30Price: low30.price,
    high30Price: high30.price,
    low30Average: Math.round(sum30 / recent.length),
    is30DayLow: points.length >= 2 && current <= low30.price,
    change30,
    change30Pct: Math.round(change30Pct * 10) / 10,
    windowDays: 30,
  };
}

const xmlEscape = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

const svgNumber = (n) => Number(n).toFixed(1);

/** Sunucu tarafında telefon sayfası için fiyat geçmişi çizgi grafiği üretir (2+ nokta gerekir). */
export function renderPriceHistorySvg(
  summaryOrPoints,
  { width = 720, height = 220, label = 'Fiyat geçmişi grafiği' } = {},
) {
  const raw = Array.isArray(summaryOrPoints) ? summaryOrPoints : summaryOrPoints?.points;
  const points = normalizePriceHistory(raw);
  if (points.length < 2) return '';

  const w = Math.max(260, Math.round(Number(width) || 720));
  const h = Math.max(140, Math.round(Number(height) || 220));
  const pad = { top: 20, right: 18, bottom: 26, left: 18 };
  const innerW = w - pad.left - pad.right;
  const innerH = h - pad.top - pad.bottom;
  const tMin = points[0].t;
  const tMax = points[points.length - 1].t;
  const tSpan = Math.max(1, tMax - tMin);
  let minP = Math.min(...points.map((p) => p.price));
  let maxP = Math.max(...points.map((p) => p.price));
  if (minP === maxP) {
    const bump = Math.max(1, minP * 0.02);
    minP -= bump;
    maxP += bump;
  }
  const pSpan = maxP - minP;
  const coords = points.map((p) => ({
    ...p,
    x: pad.left + ((p.t - tMin) / tSpan) * innerW,
    y: pad.top + (1 - (p.price - minP) / pSpan) * innerH,
  }));
  const line = coords.map((c, i) => `${i ? 'L' : 'M'}${svgNumber(c.x)} ${svgNumber(c.y)}`).join(' ');
  const baseline = pad.top + innerH;
  const area = `${line} L${svgNumber(coords[coords.length - 1].x)} ${svgNumber(baseline)} L${svgNumber(coords[0].x)} ${svgNumber(baseline)} Z`;
  const grid = [0, 0.5, 1].map((ratio) => {
    const y = pad.top + innerH * ratio;
    return `<line class="ph-grid" x1="${pad.left}" y1="${svgNumber(y)}" x2="${w - pad.right}" y2="${svgNumber(y)}"/>`;
  }).join('');
  const fmt = (n) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(Math.round(Number(n)));
  const dots = coords.map((c, i) => {
    const day = new Date(c.t).toISOString().slice(0, 10);
    const last = i === coords.length - 1;
    return `<circle class="ph-dot${last ? ' ph-dot-last' : ''}" cx="${svgNumber(c.x)}" cy="${svgNumber(c.y)}" r="${last ? 4 : 2.4}"><title>${xmlEscape(day)} · ${fmt(c.price)} ₺</title></circle>`;
  }).join('');

  return `<svg class="price-chart" viewBox="0 0 ${w} ${h}" role="img" aria-label="${xmlEscape(label)}" data-price-chart>
  ${grid}
  <path class="ph-area" d="${area}"/>
  <path class="ph-line" d="${line}"/>
  <g class="ph-dots">${dots}</g>
</svg>`;
}
