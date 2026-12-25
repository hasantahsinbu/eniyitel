import { clamp, round } from './http.js';

/** Arayüzde gösterilecek öncelikler */
export const PRIORITIES = [
  { key: 'camera', name: 'Kamera', icon: 'camera', desc: 'Fotoğraf ve video kalitesi' },
  { key: 'battery', name: 'Batarya ömrü', icon: 'battery', desc: 'Gerçek kullanım süresi' },
  { key: 'performance', name: 'Performans', icon: 'chip', desc: 'İşlemci gücü ve akıcılık' },
  { key: 'gaming', name: 'Oyun', icon: 'gamepad', desc: 'Yüksek FPS ve ısınma direnci' },
  { key: 'display', name: 'Ekran', icon: 'display', desc: 'Panel, akıcılık ve parlaklık' },
  { key: 'charging', name: 'Hızlı şarj', icon: 'bolt', desc: 'Kablolu ve kablosuz şarj gücü' },
  { key: 'updates', name: 'Uzun ömür', icon: 'refresh', desc: 'Yazılım güncelleme desteği' },
  { key: 'compact', name: 'Kompaktlık', icon: 'feather', desc: 'Hafiflik ve tek elle kullanım' },
  { key: 'value', name: 'Fiyat/performans', icon: 'tag', desc: 'Her kuruşa düşen donanım' },
  { key: 'storage', name: 'Depolama', icon: 'storage', desc: 'Başlangıç depolama ve RAM' },
  { key: 'water', name: 'Suya dayanıklılık', icon: 'shield', desc: 'IP sertifikası ve sağlamlık' },
  { key: 'audio', name: 'Ses', icon: 'speaker', desc: 'Hoparlör, kulaklık girişi' },
];

export const PRIORITY_BY_KEY = new Map(PRIORITIES.map((p) => [p.key, p]));

/** Dengeli profil: tüm kriterlere eşit pay (%100 / 12 ≈ %8,33). */
const EQUAL_SHARE = 100 / PRIORITIES.length;
const equalWeights = () => Object.fromEntries(PRIORITIES.map((p) => [p.key, EQUAL_SHARE]));

/**
 * Kullanım profilleri: her profilin öncelik ağırlıkları yüzde (%) olarak tanımlıdır ve
 * toplamı 100'dür. Dengeli profil tüm kriterlere eşit pay verir (kesirli %8,333...).
 * Arayüzdeki "ince ayar" bölümü bu yüzdelerle dolar; kullanıcı isterse her kriterin
 * yüzdesini değiştirebilir (toplam 100 olmasa bile oranlar korunarak ölçeklenir).
 */
export const PROFILES = [
  {
    key: 'balanced', name: 'Dengeli', icon: 'balance', desc: 'Tüm kriterler seçili, eşit ağırlıklı',
    weights: equalWeights(),
  },
  {
    key: 'camera', name: 'Fotoğraf & Video', icon: 'camera', desc: 'Sosyal medya ve anılar için en iyi kamera',
    weights: { camera: 55, display: 15, performance: 12, battery: 10, updates: 8 },
  },
  {
    key: 'gaming', name: 'Oyun', icon: 'gamepad', desc: 'Yüksek FPS, serin çalışan güçlü donanım',
    weights: { gaming: 38, performance: 26, battery: 15, charging: 11, display: 10 },
  },
  {
    key: 'battery', name: 'Pil Ömrü', icon: 'battery', desc: 'Günü rahatça çıkaran, geç şarj isteyen',
    weights: { battery: 55, charging: 20, value: 12, performance: 7, updates: 6 },
  },
  {
    key: 'budget', name: 'Fiyat/Performans', icon: 'tag', desc: 'En düşük bütçeyle en çok değer',
    weights: { value: 45, performance: 15, battery: 15, updates: 9, camera: 9, display: 7 },
  },
  {
    key: 'compact', name: 'Kompakt & Şık', icon: 'feather', desc: 'Hafif, küçük ve tek elle rahat',
    weights: { compact: 42, camera: 17, performance: 14, display: 11, battery: 8, updates: 8 },
  },
  {
    key: 'business', name: 'İş & Uzun Ömür', icon: 'briefcase', desc: 'Uzun destek, güçlü pil ve güvenlik',
    weights: { updates: 26, battery: 21, performance: 16, camera: 13, water: 13, display: 11 },
  },
];

export const PROFILE_BY_KEY = new Map(PROFILES.map((p) => [p.key, p]));

/** İstemciden gelen ağırlıkları (yüzde 0–100) temizler; boşsa Dengeli profilini döndürür. */
export function resolveWeights(input) {
  const clean = {};
  if (input && typeof input === 'object') {
    for (const [k, v] of Object.entries(input)) {
      if (!PRIORITY_BY_KEY.has(k)) continue;
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) clean[k] = clamp(n, 0.1, 100);
    }
  }
  if (!Object.keys(clean).length) return { ...PROFILE_BY_KEY.get('balanced').weights };
  return clean;
}

const tl = (n) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(Math.round(n)) + ' ₺';
const tr = (n, d = 1) => (n == null ? '—' : String(round(n, d)).replace('.', ','));

/* ------------------------------------------------------------------ */
/* Ham metrikler                                                       */
/* ------------------------------------------------------------------ */

function computeRaws(item) {
  const f = item.features;
  const p = item.price || {};
  const baseStorage = p.storageGB || f.memory.minStorage || 128;
  const ram = p.ramGB || f.memory.minRam || 6;
  const storageRaw = Math.log2(Math.max(baseStorage, 16)) * 10 + ram * 3 + (f.memory.expandable ? 3 : 0);
  const chip = f.chipset.score;
  const refresh = clamp(f.display.refreshHz, 60, 165);
  const usage = f.battery.usageH;
  return {
    camera: f.camera.score,
    battery: usage,
    performance: chip,
    gaming: chip + (refresh / 120) * 8 + (f.display.isOled ? 4 : 0) + Math.min(usage, 20) * 0.6,
    display: f.display.raw,
    charging: f.battery.chargingRaw,
    updates: f.software.updatesYears,
    compact: f.compact.raw,
    storage: storageRaw,
    water: f.water.raw,
    audio: f.audio.raw,
    value: null, // aşağıda kalite endeksinden hesaplanır
  };
}

/**
 * Mutlak kalite çapaları: her ham metriği anlamlı bir [alt, üst] aralığına göre 0–1'e taşır.
 * Böylece "6 yıl güncelleme" gibi güçlü bir değer, aday havuzunda 7 yıllık bir model yoksa
 * haksız biçimde 0 puana düşmez. (Değer/fiyat performansı ise havuza göre göreli hesaplanır.)
 */
export const ANCHORS = {
  camera: [40, 165],
  battery: [9, 25], // saat cinsinden kullanım ömrü
  performance: [20, 100], // çipset puanı
  gaming: [35, 120],
  display: [15, 100],
  charging: [12, 115], // kablolu + kablosuz şarj ham puanı
  updates: [2, 7], // yıl
  compact: [-12, 75],
  storage: [80, 140],
  water: [0, 92],
  audio: [12, 42],
};

function anchorNorm(value, [lo, hi]) {
  if (value == null || !Number.isFinite(value)) return 0;
  return clamp((value - lo) / (hi - lo), 0, 1);
}

function normalize(rawByKey, items) {
  const norms = {};
  for (const key of Object.keys(rawByKey)) {
    if (key === 'value') continue;
    const anchor = ANCHORS[key];
    norms[key] = {};
    for (const it of items) {
      const v = rawByKey[key][it.id];
      // Çapa tanımlı değilse (beklenmeyen anahtar) havuza göre min-max'a düş
      if (!anchor) {
        const vals = items.map((x) => rawByKey[key][x.id]).filter((n) => n != null && Number.isFinite(n));
        const min = vals.length ? Math.min(...vals) : 0;
        const max = vals.length ? Math.max(...vals) : 1;
        norms[key][it.id] = v == null || !Number.isFinite(v) ? 0 : max === min ? 0.8 : clamp((v - min) / (max - min), 0, 1);
      } else {
        norms[key][it.id] = anchorNorm(v, anchor);
      }
    }
  }
  return norms;
}

/* ------------------------------------------------------------------ */
/* Gerekçeler ve uyarılar                                              */
/* ------------------------------------------------------------------ */

function reasonText(key, item, norms) {
  const f = item.features;
  const p = item.price || {};
  switch (key) {
    case 'camera':
      return `Kamera: ${f.camera.summary || 'temel kamera kurulumu'}${f.camera.videoLabel ? ` · ${f.camera.videoLabel}` : ''}`;
    case 'battery':
      return `Batarya: ${f.battery.capacityMah || '—'} mAh, ${f.battery.lifeLabel}`;
    case 'performance':
      return `Performans: ${f.chipset.label || 'Güçlü çipset'}${f.memory.ramSummary ? `, ${f.memory.ramSummary} RAM` : ''}`;
    case 'gaming':
      return `Oyun: ${f.chipset.label || 'Güçlü çipset'} + ${f.display.refreshHz}Hz ${f.display.panelType} ekran`;
    case 'display':
      return `Ekran: ${f.display.summary || f.display.chip}`;
    case 'charging':
      return `Şarj: ${f.battery.wiredLabel} kablolu${f.battery.hasWireless ? ` + ${f.battery.wirelessLabel}` : ''}`;
    case 'updates':
      return `Yazılım: ${f.software.summary}`;
    case 'compact':
      return `Kompaktlık: ${f.body.weightG ? `${f.body.weightG} g` : 'Hafif gövde'}${f.display.sizeIn ? `, ${tr(f.display.sizeIn, 2)}" ekran` : ''}`;
    case 'value':
      return `Fiyat/performans: ${tl(p.bestPrice)} · bütçene göre güçlü donanım`;
    case 'storage':
      return `Depolama: ${p.storageGB ? `${p.storageGB} GB` : f.memory.summary || '—'}${p.ramGB ? ` + ${p.ramGB} GB RAM` : ''}`;
    case 'water':
      return `Dayanıklılık: ${f.water.ip || 'IP koruması'}${f.water.milStd ? ' + MIL-STD-810H' : ''}`;
    case 'audio':
      return `Ses: ${f.audio.summary}`;
    default:
      return null;
  }
}

function buildCautions(item, { budgetMax, weights }) {
  const f = item.features;
  const price = item.price?.bestPrice ?? 0;
  const list = [];
  // Ağırlıklar yüzde olarak gelebilir; anlamlı sayılmak için toplam içindeki paya bakılır
  const wSum = Object.values(weights).reduce((s, w) => s + w, 0) || 1;
  const share = (k) => (weights[k] || 0) / wSum;
  const matters = (k) => share(k) >= 0.05; // en az %5 pay

  if (budgetMax && Number.isFinite(budgetMax) && price >= budgetMax * 0.9) {
    list.push({ k: 'price', t: `Bütçenin üst sınırına çok yakın (${tl(price)}).` });
  }
  if (matters('camera') || share('value') >= 0.1) {
    if (!f.camera.hasOis) list.push({ k: 'camera', t: 'Ana kamerada OIS (optik görüntü sabitleme) yok.' });
    if (!f.camera.hasTele) list.push({ k: 'camera', t: 'Telefoto lensi yok; yakınlaştırma dijital yapılıyor.' });
    if (f.camera.selfieMp && f.camera.selfieMp < 8) list.push({ k: 'camera', t: `Ön kamera ${f.camera.selfieMp} MP ile mütevazı.` });
  }
  if (matters('display') || matters('gaming')) {
    if (!f.display.isOled) list.push({ k: 'display', t: 'LCD ekran: OLED panel kadar canlı renk ve derin siyah sunmaz.' });
    if (f.display.refreshHz <= 60) list.push({ k: 'display', t: 'Ekran 60Hz; 120Hz modellere göre daha az akıcı.' });
  }
  if (matters('battery') || matters('charging')) {
    if (f.battery.wiredW < 25) list.push({ k: 'battery', t: `Şarj hızı düşük (${f.battery.wiredW}W).` });
    if (!f.battery.hasWireless && price > 30000) list.push({ k: 'battery', t: 'Kablosuz şarj desteği yok.' });
  }
  if (matters('compact') && f.body.weightG && f.body.weightG >= 210) {
    list.push({ k: 'compact', t: `Ağır bir cihaz (${f.body.weightG} g).` });
  }
  if (matters('updates') && f.software.updatesYears < 4) {
    list.push({ k: 'updates', t: 'Yazılım güncelleme taahhüdü kısa görünüyor.' });
  }
  if (matters('water') && f.water.raw <= 0) {
    list.push({ k: 'water', t: 'Suya/toza dayanıklılık (IP) sertifikası belirtilmemiş.' });
  }
  if (matters('storage')) {
    const st = item.price?.storageGB || f.memory.minStorage;
    if (st && st <= 128) list.push({ k: 'storage', t: `Bu fiyata ${st} GB depolama sunuluyor.` });
  }
  if (!f.has5g && (matters('performance') || matters('updates'))) {
    list.push({ k: 'misc', t: '5G desteği yok.' });
  }
  // Ağırlıklı kategorileri önce göster
  const order = Object.entries(weights).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  list.sort((a, b) => (order.indexOf(b.k) + (b.k === 'price' ? 10 : 0)) - (order.indexOf(a.k) + (a.k === 'price' ? 10 : 0)));
  return list.slice(0, 3).map((x) => x.t);
}

function buildHighlights(item) {
  const f = item.features;
  const p = item.price || {};
  const h = [];
  h.push({ icon: 'display', label: 'Ekran', value: f.display.chip + (f.display.peakNits ? ` · ${f.display.peakNits} nit` : '') });
  h.push({ icon: 'chip', label: 'İşlemci', value: f.chipset.label || '—' });
  h.push({ icon: 'camera', label: 'Kamera', value: f.camera.summary || '—' });
  h.push({ icon: 'battery', label: 'Batarya', value: f.battery.capacityMah ? `${f.battery.capacityMah} mAh` : '—' });
  h.push({ icon: 'bolt', label: 'Şarj', value: f.battery.wiredLabel + (f.battery.hasWireless ? ' + kablosuz' : '') });
  h.push({ icon: 'weight', label: 'Ağırlık', value: f.body.weightG ? `${f.body.weightG} g` : '—' });
  h.push({ icon: 'storage', label: 'Depolama', value: [p.storageGB ? `${p.storageGB} GB` : f.memory.summary, p.ramGB ? `${p.ramGB} GB RAM` : f.memory.ramSummary].filter(Boolean).join(' · ') || '—' });
  h.push({ icon: 'shield', label: 'Dayanıklılık', value: f.water.ip ? `${f.water.ip}${f.water.milStd ? ' + MIL-STD' : ''}` : 'Belirtilmemiş' });
  h.push({ icon: 'refresh', label: 'Yazılım', value: f.software.summary || '—' });
  return h;
}

/* ------------------------------------------------------------------ */
/* Ana puanlama                                                        */
/* ------------------------------------------------------------------ */

/**
 * Aday havuzunu puanlar ve sıralar.
 * @param {Array} items {id, name, maker, image, url, announced, price, features, brief}
 * @param {Object} weights {camera: 3, battery: 2, ...}
 * @param {Object} opts {budgetMax}
 */
export function scorePool(items, weightsInput, opts = {}) {
  const weights = resolveWeights(weightsInput);
  if (!items.length) return [];
  const budgetMax = Number(opts.budgetMax) > 0 ? Number(opts.budgetMax) : null;

  const rawByKey = {};
  for (const key of PRIORITY_BY_KEY.keys()) rawByKey[key] = {};
  for (const it of items) {
    const raws = computeRaws(it);
    it._raws = raws;
    for (const [k, v] of Object.entries(raws)) rawByKey[k][it.id] = v;
  }
  const norms = normalize(rawByKey, items);

  // Kalite endeksi → fiyat/performans
  const valueRaw = {};
  for (const it of items) {
    const q =
      0.32 * norms.performance[it.id] +
      0.26 * norms.camera[it.id] +
      0.18 * norms.battery[it.id] +
      0.16 * norms.display[it.id] +
      0.08 * norms.updates[it.id];
    valueRaw[it.id] = (q * 100000) / Math.max(3000, it.price.bestPrice);
  }
  rawByKey.value = valueRaw;
  const valueVals = items.map((it) => valueRaw[it.id]);
  const vMin = Math.min(...valueVals);
  const vMax = Math.max(...valueVals);
  norms.value = {};
  for (const it of items) norms.value[it.id] = vMax === vMin ? 0.8 : clamp((valueRaw[it.id] - vMin) / (vMax - vMin), 0, 1);

  const wKeys = Object.keys(weights);
  const wSum = wKeys.reduce((s, k) => s + weights[k], 0);

  const scored = items.map((it) => {
    let total = 0;
    const breakdown = [];
    for (const key of wKeys) {
      const n = norms[key][it.id];
      total += weights[key] * n;
      const pr = PRIORITY_BY_KEY.get(key);
      breakdown.push({
        key,
        name: pr?.name || key,
        icon: pr?.icon || 'star',
        weight: weights[key],
        norm: Math.round(n * 100),
        raw: round(it._raws[key], 2),
        label: rawLabel(key, it),
      });
    }
    total = wSum > 0 ? total / wSum : 0;
    const match = Math.round(clamp(52 + 47 * Math.pow(total, 0.8), 40, 99));

    breakdown.sort((a, b) => b.weight * b.norm - a.weight * a.norm);
    const reasons = breakdown
      .filter((b) => b.weight > 0 && b.norm >= 40)
      .slice(0, 4)
      .map((b) => reasonText(b.key, it, norms))
      .filter(Boolean);
    // En az iki gerekçe olsun
    if (reasons.length < 2) {
      for (const b of breakdown) {
        if (reasons.length >= 2) break;
        const t = reasonText(b.key, it, norms);
        if (t && !reasons.includes(t)) reasons.push(t);
      }
    }

    const tech = {
      id: it.id,
      name: it.name,
      maker: it.maker,
      makerName: it.makerName || it.maker,
      image: it.image,
      url: it.url,
      announced: it.announced,
      price: {
        bestPrice: it.price.bestPrice,
        offerCount: it.price.offerCount,
        cheapest: it.price.cheapest,
        storageGB: it.price.storageGB,
        ramGB: it.price.ramGB,
        variantCount: it.price.variants?.length || 0,
        fetchedAt: it.price.fetchedAt || null,
      },
      highlights: buildHighlights(it),
      scores: Object.fromEntries(Object.keys(rawByKey).map((k) => [k, Math.round((norms[k]?.[it.id] ?? 0) * 100)])),
      raw: {
        chipset: it.features.chipset,
        display: { raw: it.features.display.raw, isOled: it.features.display.isOled, refreshHz: it.features.display.refreshHz, sizeIn: it.features.display.sizeIn, peakNits: it.features.display.peakNits },
        camera: { score: it.features.camera.score, summary: it.features.camera.summary },
        battery: { capacityMah: it.features.battery.capacityMah, usageH: it.features.battery.usageH, wiredW: it.features.battery.wiredW, hasWireless: it.features.battery.hasWireless, measured: it.features.battery.measured },
        updatesYears: it.features.software.updatesYears,
        weightG: it.features.body.weightG,
        ip: it.features.water.ip,
      },
    };

    return {
      ...tech,
      _total: total,
      match,
      breakdown,
      reasons,
      cautions: buildCautions(it, { budgetMax, weights }),
    };
  });

  scored.sort((a, b) => b._total - a._total || b.scores.value - a.scores.value || a.price.bestPrice - b.price.bestPrice);
  scored.forEach((s, i) => {
    s.rank = i + 1;
    delete s._total;
  });
  return scored;
}

function rawLabel(key, item) {
  const f = item.features;
  switch (key) {
    case 'camera': return f.camera.summary || 'Kamera';
    case 'battery': return `${tr(f.battery.usageH, 1)} sa kullanım${f.battery.measured ? '' : ' (tahmini)'}`;
    case 'performance': return `${f.chipset.label || '—'} · çipset puanı ${f.chipset.score}`;
    case 'gaming': return `${f.chipset.label || '—'} · ${f.display.refreshHz}Hz ekran`;
    case 'display': return f.display.summary || '—';
    case 'charging': return `${f.battery.wiredLabel} kablolu${f.battery.hasWireless ? ` · ${f.battery.wirelessLabel}` : ''}`;
    case 'updates': return `${tr(f.software.updatesYears, 1)} yıl güncelleme`;
    case 'compact': return `${f.body.weightG ? `${f.body.weightG} g` : '—'}${f.display.sizeIn ? ` · ${tr(f.display.sizeIn, 2)}"` : ''}`;
    case 'value': return `${new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(Math.round(item.price.bestPrice))} ₺ · kalite/fiyat dengesi`;
    case 'storage': return `${item.price.storageGB || f.memory.minStorage || '—'} GB${item.price.ramGB ? ` + ${item.price.ramGB} GB RAM` : ''}`;
    case 'water': return f.water.ip ? `${f.water.ip}${f.water.milStd ? ' + MIL-STD-810H' : ''}` : 'IP sertifikası yok';
    case 'audio': return f.audio.summary || '—';
    default: return null;
  }
}
