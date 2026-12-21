import { clamp, round } from './http.js';

/* ------------------------------------------------------------------ */
/* Küçük yardımcılar                                                   */
/* ------------------------------------------------------------------ */

const firstNum = (re, s) => {
  const m = re.exec(String(s ?? ''));
  return m ? Number(m[1].replace(',', '.')) : null;
};

const splitVariants = (text) =>
  String(text || '')
    .split(/\s+\|\s+/)
    .map((s) => s.trim())
    .filter(Boolean);

/* ------------------------------------------------------------------ */
/* Çipset puanı (0-100)                                                */
/* ------------------------------------------------------------------ */

const LEGACY_SNAPDRAGON = {
  888: 66, 870: 60, 865: 59, 860: 56, 855: 52, 850: 48, 845: 44, 835: 38, 780: 52, 778: 46,
  750: 42, 732: 38, 730: 38, 720: 36, 710: 34, 695: 42, 690: 39, 685: 37, 680: 35, 678: 36,
  675: 34, 670: 33, 665: 32, 662: 30, 660: 29, 480: 26, 460: 22, 450: 20, 439: 18, 429: 16,
};

function snapdragonScore(s) {
  let m;
  if ((m = /snapdragon 8 elite gen (\d+)/.exec(s))) return clamp(96 + (Number(m[1]) - 5), 0, 100);
  if (/snapdragon 8 elite/.test(s)) return 90;
  if ((m = /snapdragon 8\+ gen (\d+)/.exec(s))) return 82 + Number(m[1]);
  if ((m = /snapdragon 8 gen (\d+)/.exec(s))) return 76 + Number(m[1]) * 4; // Gen1 80 ... Gen4 92
  if ((m = /snapdragon 8s gen (\d+)/.exec(s))) return 70 + Number(m[1]) * 4;
  if ((m = /snapdragon 7\+ gen (\d+)/.exec(s))) return 66 + Number(m[1]) * 3;
  if ((m = /snapdragon 7 gen (\d+)/.exec(s))) return 55 + Number(m[1]) * 3.5;
  if ((m = /snapdragon 7s gen (\d+)/.exec(s))) return 49 + Number(m[1]) * 3;
  if ((m = /snapdragon 6 gen (\d+)/.exec(s))) return 40 + Number(m[1]) * 4;
  if ((m = /snapdragon 6s gen (\d+)/.exec(s))) return 38 + Number(m[1]) * 4;
  if ((m = /snapdragon 4\+ gen (\d+)/.exec(s))) return 34 + Number(m[1]) * 2;
  if ((m = /snapdragon 4 gen (\d+)/.exec(s))) return 24 + Number(m[1]) * 3;
  const legacy = /snapdragon (\d{3})/.exec(s);
  if (legacy) return LEGACY_SNAPDRAGON[Number(legacy[1])] ?? 30;
  return 40;
}

const DIMENSITY_TABLE = {
  9600: 100, 9500: 97, 9400: 94, 9300: 90, 9200: 87, 9000: 82,
  8400: 60, 8350: 59, 8300: 58, 8250: 56, 8200: 55, 8100: 53, 8050: 52, 8020: 51,
  7400: 49, 7300: 46, 7200: 43, 7100: 41, 7050: 40, 7025: 39, 7000: 38,
  6400: 34, 6300: 31, 6200: 29, 6100: 26, 6080: 25, 6020: 24, 6000: 23,
  1300: 50, 1200: 46, 1100: 42, 1080: 40, 1050: 38, 1000: 37, 930: 34, 920: 32, 900: 30, 830: 28, 820: 27, 810: 26, 800: 25, 720: 22, 700: 21,
};

const EXYNOS_TABLE = {
  2700: 99, 2600: 96, 2500: 92, 2400: 87, 2300: 84, 2200: 76, 2100: 70, 2000: 66,
  1680: 58, 1580: 56, 1480: 50, 1380: 46, 1330: 42, 1280: 40, 1080: 33, 990: 32, 9825: 31, 9820: 31,
  9810: 29, 980: 28, 9611: 25, 9610: 23, 9609: 23, 850: 27, 7885: 20, 7904: 19,
};

const HELIO_TABLE = {
  // G serisi
  100: 45, 99: 42, 96: 39, 95: 38, 91: 36, 90: 35, 88: 34, 85: 32, 81: 29, 80: 28,
  72: 26, 70: 25, 57: 22, 52: 21, 50: 20, 37: 18, 36: 17, 35: 16, 25: 15, 24: 14,
  // P serisi (çakışan numaralar G serisinde daha yaygın; P için ayrı tablo kullanılır)
};
const HELIO_P_TABLE = { 95: 42, 90: 40, 70: 33, 65: 31, 60: 29, 35: 21, 30: 19, 22: 16, 23: 16, 20: 14, 10: 12 };

const UNISOC_TABLE = {
  900: 46, 820: 42, 810: 40, 765: 36, 760: 34, 740: 30, 7250: 28, 725: 28, 720: 27,
  620: 24, 618: 23, 616: 22, 612: 21, 610: 20, 606: 19, 310: 15, 107: 10,
};

function singleChipScore(raw) {
  const s = raw.toLowerCase();
  let m;
  if ((m = /apple a(\d+)\s*(pro|ultra)?/.exec(s))) {
    const gen = Number(m[1]);
    const bonus = m[2] === 'pro' ? 4 : m[2] === 'ultra' ? 6 : 0;
    return clamp(30 + (gen - 12) * 9 + bonus, 25, 100);
  }
  if (s.includes('snapdragon')) return snapdragonScore(s);
  if ((m = /dimensity (\d{3,4})/.exec(s))) {
    const n = Number(m[1]);
    if (DIMENSITY_TABLE[n] != null) return DIMENSITY_TABLE[n];
    if (n >= 9000) return clamp(82 + ((n - 9000) / 100) * 2.6, 80, 100);
    if (n >= 8000) return clamp(50 + ((n - 8000) / 100) * 2.2, 50, 70);
    if (n >= 7000) return clamp(38 + ((n - 7000) / 100) * 2.6, 38, 57);
    if (n >= 6000) return clamp(22 + ((n - 6000) / 100) * 3, 22, 38);
    return 28;
  }
  if ((m = /exynos (\d{3,4})/.exec(s))) {
    const n = Number(m[1]);
    if (EXYNOS_TABLE[n] != null) return EXYNOS_TABLE[n];
    return n >= 2000 ? clamp(70 + ((n - 2000) / 100) * 4, 70, 100) : clamp(28 + ((n - 800) / 100) * 2, 25, 60);
  }
  if ((m = /tensor g(\d+)/.exec(s))) return clamp(44 + Number(m[1]) * 6, 40, 95);
  if ((m = /kirin (\d{4})[a-z]*/.exec(s))) {
    const n = Number(m[1]);
    const table = { 9000: 88, 9010: 82, 9020: 86, 9030: 90, 8000: 56, 985: 56, 990: 60, 710: 40, 820: 52 };
    return table[n] ?? (n >= 9000 ? 80 : n >= 8000 ? 54 : 38);
  }
  if ((m = /helio ([gp])(\d+)/.exec(s))) {
    return (m[1] === 'p' ? HELIO_P_TABLE : HELIO_TABLE)[Number(m[2])] ?? (m[1] === 'p' ? 30 : 22);
  }
  if ((m = /(?:unisoc|tiger|spreadtrum)?\s*t(\d{3,4})\b/.exec(s))) return UNISOC_TABLE[Number(m[1])] ?? 20;
  if (/sc9863/.test(s)) return 12;
  if (/snapdragon/.test(s)) return 40;
  if (/dimensity/.test(s)) return 45;
  return 25;
}

export function chipsetLabel(raw) {
  const s = String(raw || '').replace(/\s+/g, ' ').trim();
  const patterns = [
    /Snapdragon\s+(?:8\s+Elite(?:\s+Gen\s+\d+)?|\d+s?\+?\s+Gen\s+\d+|\d{3}(?:\s+5G)?)(?:\s*\([^)]*\))?/i,
    /Apple\s+A\d+\s*(?:Pro|Ultra|Bionic)?(?:\s*\([^)]*\))?/i,
    /(?:MediaTek\s+)?Dimensity\s+\d{3,4}(?:\s*\+|\s+Pro|\s+Ultra|\s+Max)?(?:\s*\([^)]*\))?/i,
    /(?:Samsung\s+)?Exynos\s+\d{3,4}(?:\s*\([^)]*\))?/i,
    /(?:Google\s+)?Tensor\s+G\d+(?:\s*\([^)]*\))?/i,
    /Kirin\s+\d{4}[a-z]*(?:\s*\([^)]*\))?/i,
    /Helio\s+[GP]\d+(?:\s*\([^)]*\))?/i,
    /(?:Unisoc\s+)?(?:Tiger\s+)?T\d{3,4}(?:\s*\([^)]*\))?/i,
  ];
  for (const re of patterns) {
    const m = re.exec(s);
    if (m) return m[0].replace(/\s+/g, ' ').trim();
  }
  return s.replace(/^(Qualcomm|MediaTek|Mediatek|Samsung|HiSilicon)\s+/i, '').slice(0, 42);
}

export function chipsetScore(text) {
  const variants = splitVariants(text);
  if (!variants.length) return { score: 25, label: null };
  let best = { score: 0, label: null };
  for (const v of variants) {
    const sc = singleChipScore(v);
    if (sc > best.score) best = { score: sc, label: chipsetLabel(v) };
  }
  return best;
}

/* ------------------------------------------------------------------ */
/* Kamera                                                              */
/* ------------------------------------------------------------------ */

function parseCameraModule(str) {
  const s = String(str || '').trim();
  const mp = firstNum(/(\d+(?:\.\d+)?)\s*MP/i, s);
  const apM = /f\/(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?/i.exec(s);
  const aperture = apM ? Math.min(Number(apM[1]), Number(apM[2] || apM[1])) : null;
  const sensorM = /(\d+(?:\.\d+)?)\/(\d+(?:\.\d+)?)\s*["″]/.exec(s);
  const diagIn = sensorM ? Number(sensorM[1]) / Number(sensorM[2]) : null;
  const ois = /\bois\b|sensor[- ]shift/i.test(s);
  const zoom = firstNum(/(\d+(?:\.\d+)?)\s*x\s*optical zoom/i, s);
  const isUltra = /ultra-?wide|ultrawide/i.test(s);
  const isTele = /telephoto|periscope/i.test(s) || zoom != null;
  const isMacroOrDepth = /\b(macro|depth)\b/i.test(s) && !isUltra && !isTele && !/wide/i.test(s);
  const isWide = /\bwide\b/i.test(s) && !isUltra && !isTele && !isMacroOrDepth;
  const af = /pdaf|autofocus|\baf\b|laser af/i.test(s);
  return { raw: s, mp, aperture, diagIn, ois, zoom, isUltra, isTele, isWide, isMacroOrDepth, af };
}

function analyzeVideo(text) {
  const s = String(text || '');
  if (!s || /^yes$/i.test(s.trim())) return { raw: s || null, score: 1, label: s && /yes/i.test(s) ? 'Video kaydı' : null, is8k: false, is4k60: false };
  const is8k = /8K/i.test(s);
  const is4k = /4K/i.test(s);
  const is4k60 = /4K@[^,;]*\b(?:60|120)\b/i.test(s) || /4K[^,;]*60fps/i.test(s);
  let score = 1;
  if (is8k) score = 10;
  else if (is4k60) score = 8;
  else if (is4k) score = 6;
  else if (/1080p/i.test(s)) score = 3;
  if (/HDR10\+|Dolby Vision|10-bit/i.test(s)) score += 1;
  let label = 'Video';
  if (is8k) label = '8K video';
  else if (is4k60) label = '4K 60fps video';
  else if (is4k) label = '4K video';
  else if (/1080p/i.test(s)) label = '1080p video';
  return { raw: s, score, label, is8k, is4k60 };
}

export function analyzeCamera(camMain, camMainFeatures, camMainVideo, camSelfie, camSelfieFeatures) {
  const modules = splitVariants(camMain).map(parseCameraModule);
  let main = modules.find((m) => m.isWide) || modules.find((m) => !m.isUltra && !m.isTele && !m.isMacroOrDepth) || modules[0] || null;
  const tele = modules.filter((m) => m.isTele && !m.isUltra).sort((a, b) => (b.zoom || 0) - (a.zoom || 0) || (b.mp || 0) - (a.mp || 0))[0] || null;
  const ultra = modules.filter((m) => m.isUltra).sort((a, b) => (b.mp || 0) - (a.mp || 0))[0] || null;

  let score = 0;
  // Ana kamera: 30..92
  if (main) {
    const sensorNorm = main.diagIn != null ? clamp((main.diagIn - 0.3) / 0.5, 0.15, 1) : 0.45;
    const oisFactor = main.ois ? 1 : 0.3;
    const apScore = main.aperture != null ? clamp((2.2 - main.aperture) / 0.8, 0, 1) : 0.4;
    const mpFactor = main.mp >= 50 ? 1 : main.mp >= 12 ? 0.6 : 0.3;
    score += 30 + 30 * sensorNorm + 14 * oisFactor + 10 * apScore + 8 * mpFactor;
  }
  // Telefoto: 0..44
  let teleScore = 0;
  if (tele) {
    const zoom = tele.zoom || 2;
    const zoomScore = clamp((zoom - 1.5) / 3.5, 0.15, 1);
    teleScore = 8 + 22 * zoomScore + (tele.ois ? 6 : 0) + (tele.mp >= 40 ? 6 : tele.mp >= 10 ? 3 : 1) + (/periscope/i.test(tele.raw) || zoom >= 4.5 ? 2 : 0);
    score += teleScore;
  }
  // Ultra geniş: 0..17
  let ultraScore = 0;
  if (ultra) {
    ultraScore = 6 + (ultra.mp >= 12 ? 6 : ultra.mp >= 8 ? 4 : 2) + (ultra.af ? 3 : 0) + (ultra.aperture != null && ultra.aperture <= 2.0 ? 2 : 0);
    score += ultraScore;
  }
  // Ön kamera: 1..12
  const selfieModules = splitVariants(camSelfie).map(parseCameraModule);
  const selfie = selfieModules[0] || null;
  let selfieScore = 0;
  if (selfie) {
    const mp = selfie.mp || 0;
    selfieScore = (mp >= 50 ? 9 : mp >= 32 ? 8 : mp >= 12 ? 6 : mp >= 8 ? 3 : 1) + (selfie.af ? 3 : 0);
  }
  // Video: 1..11
  const video = analyzeVideo(camMainVideo);
  score += video.score;

  // Kağıt üstünde yüksek MP'li ama düşük sensörlü modüllere karşı küçük düzeltme
  if (main && main.diagIn == null && main.mp >= 100) score -= 6;

  const teleLabel = tele
    ? `${tele.mp || '?'} MP${tele.zoom ? ` · ${String(tele.zoom).replace('.', ',')}x optik zoom` : ' telefoto'}`
    : null;
  const mainLabel = main ? `${main.mp || '?'} MP${main.ois ? ' OIS' : ''}${main.aperture ? ` f/${main.aperture}` : ''}` : null;
  const ultraLabel = ultra ? `${ultra.mp || '?'} MP ultra geniş` : null;

  return {
    score: round(score, 2),
    raw: round(score, 2),
    main,
    tele,
    ultra,
    selfie,
    selfieMp: selfie?.mp ?? null,
    video,
    hasOis: !!main?.ois,
    hasTele: !!tele,
    maxZoom: tele?.zoom ?? null,
    hasUltrawide: !!ultra,
    summary: [mainLabel, tele ? `${tele.mp || '?'} MP${tele.zoom ? ` ${String(tele.zoom).replace('.', ',')}x` : ' telefoto'}` : null, ultraLabel]
      .filter(Boolean)
      .join(' + ') || null,
    videoLabel: video.label,
    modulesCount: modules.filter((m) => !m.isMacroOrDepth).length,
    moduleLabels: {
      main: mainLabel,
      tele: teleLabel,
      ultra: ultraLabel,
      selfie: selfie ? `${selfie.mp || '?'} MP${selfie.af ? ' AF' : ''}` : null,
    },
  };
}

/* ------------------------------------------------------------------ */
/* Ekran                                                               */
/* ------------------------------------------------------------------ */

export function analyzeDisplay({ displayType, displaySize, displayResolution, testDisplay }) {
  const t = String(displayType || '');
  const isOled = /oled|amoled|super retina|ltpo/i.test(t) && !/ips|lcd|tft/i.test(t);
  const isLtpo = /ltpo|promotion|adaptive/i.test(t) || /\b1\s*[-–]\s*\d+\s*Hz/i.test(t);
  let refreshHz = 60;
  for (const m of t.matchAll(/(\d{2,3})\s*Hz(?!\s*pwm)/gi)) {
    const n = Number(m[1]);
    if (n >= 30 && n <= 240) refreshHz = Math.max(refreshHz, n);
  }
  const sizeIn = firstNum(/(\d+(?:\.\d+)?)\s*inch/i, displaySize) ?? firstNum(/^([\d.]+)/, displaySize);
  const res = /(\d+)\s*x\s*(\d+)/i.exec(displayResolution || '');
  const w = res ? Number(res[1]) : null;
  const h = res ? Number(res[2]) : null;
  let ppi = firstNum(/~?\s*(\d+)\s*ppi/i, displayResolution);
  if (!ppi && w && h && sizeIn) ppi = Math.round(Math.hypot(w, h) / sizeIn);

  const peakNits = firstNum(/(\d+)\s*nits?\s*\(peak\)/i, t);
  const hbmNits = firstNum(/(\d+)\s*nits?\s*\(hbm\)/i, t);
  const typNits = firstNum(/(\d+)\s*nits?\s*\(typ\)/i, t);
  const measuredNits = firstNum(/(\d+)\s*nits\s*max brightness/i, testDisplay);
  const brightnessForScore = peakNits ?? (hbmNits ? hbmNits * 1.5 : measuredNits ? measuredNits * 1.7 : typNits ? typNits * 2.2 : 450);
  const hasHdr = /hdr10\+|hdr10|dolby vision|hdr/i.test(t);

  const oledScore = isOled ? 30 : 4;
  const refreshNorm = clamp((refreshHz - 60) / 84, 0, 1);
  const ppiNorm = ppi ? clamp((ppi - 250) / 250, 0, 1) : 0;
  const brightNorm = clamp((brightnessForScore - 500) / 2500, 0, 1);
  const raw = oledScore + refreshNorm * 26 + ppiNorm * 16 + brightNorm * 22 + (isLtpo ? 5 : 0) + (hasHdr ? 3 : 0);

  const parts = [];
  if (sizeIn) parts.push(`${String(sizeIn).replace('.', ',')}"`);
  if (isOled) parts.push(isLtpo ? 'LTPO OLED' : 'OLED');
  else if (/ips|lcd/i.test(t)) parts.push('LCD');
  if (refreshHz > 60) parts.push(`${refreshHz}Hz`);
  if (peakNits) parts.push(`${peakNits} nit`);
  else if (hbmNits) parts.push(`${hbmNits} nit`);
  const panelName = isOled ? (isLtpo ? 'LTPO OLED' : 'OLED') : /ips|lcd/i.test(t) ? 'LCD' : (t.split(',')[0] || 'Ekran');

  return {
    raw: round(raw, 2),
    isOled,
    isLtpo,
    refreshHz,
    sizeIn,
    width: w,
    height: h,
    ppi,
    peakNits,
    hbmNits,
    typNits,
    measuredNits,
    brightnessForScore,
    hasHdr,
    resolutionLabel: w && h ? `${w} × ${h}` : null,
    panelType: panelName,
    typeRaw: t || null,
    summary: parts.join(' · ') || null,
    chip: sizeIn ? `${String(sizeIn).replace('.', ',')}" ${panelName}${refreshHz > 60 ? ` ${refreshHz}Hz` : ''}` : panelName,
  };
}

/* ------------------------------------------------------------------ */
/* Gövde, batarya, yazılım, diğer                                      */
/* ------------------------------------------------------------------ */

export function analyzeBody({ dimensions, weight, build, bodyOther }) {
  const dimM = /(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)\s*mm/i.exec(dimensions || '');
  const hardware = dimM ? { height: Number(dimM[1]), width: Number(dimM[2]), thick: Number(dimM[3]) } : null;
  let weightG = firstNum(/(\d+(?:\.\d+)?)\s*g\b/, weight);
  if (weightG != null && weightG < 80) weightG = null; // "167 g or 168 g" ilk değeri alır
  const ipMatches = [...String(bodyOther || '').matchAll(/IP(\d)(\d)/g)].map((m) => ({ code: m[0], a: Number(m[1]), b: Number(m[2]) }));
  let ip = null;
  if (ipMatches.length) {
    ipMatches.sort((x, y) => y.a * 10 + y.b - (x.a * 10 + x.b));
    ip = ipMatches[0].code;
  }
  const ipScoreMap = { IP69: 92, IP68: 90, IP67: 80, IP66: 70, IP65: 60, IP64: 50, IP53: 35, IP52: 30, IP51: 25, IP5X: 25, IPX4: 20, IPX2: 10, IPX0: 0 };
  const milStd = /MIL-STD/i.test(bodyOther || '');
  const titanium = /titanium/i.test(build || '');
  const aluminum = /alumin(i)?um/i.test(build || '');
  const plastic = /plastic/i.test(build || '');
  return {
    weightG: weightG != null ? round(weightG, 0) : null,
    hardware,
    ip,
    ipScore: ip ? (ipScoreMap[ip] ?? 40) : 0,
    milStd,
    materials: titanium ? 'Titanyum' : aluminum ? 'Alüminyum' : plastic ? 'Plastik' : null,
    summary: [weightG != null ? `${Math.round(weightG)} g` : null, hardware ? `${hardware.thick} mm` : null, ip, milStd ? 'MIL-STD-810H' : null]
      .filter(Boolean)
      .join(' · ') || null,
  };
}

export function analyzeBattery({ batteryType, charging, briefBatteryMah, testBattery }) {
  const caps = [...String(batteryType || '').matchAll(/(\d[\d.,]*)\s*mAh/gi)].map((m) => Number(m[1].replace(/[.,]/g, '')));
  let capacityMah = caps.length ? Math.max(...caps) : briefBatteryMah || null;
  const c = String(charging || '');
  const segments = splitVariants(c);
  let wiredW = null;
  let wirelessW = null;
  let hasWireless = /wireless|magsafe|qi\b|qi2/i.test(c);
  let hasReverse = /reverse/i.test(c);

  for (const seg of segments) {
    if (/reverse/i.test(seg)) continue; // ters kablosuz şarj, kablolu gücü değildir
    const w = firstNum(/(\d+(?:\.\d+)?)\s*W\b/i, seg);
    if (/wireless|magsafe|qi\b|qi\d/i.test(seg)) {
      if (w != null) wirelessW = Math.max(wirelessW || 0, w);
    } else if (w != null) {
      wiredW = Math.max(wiredW || 0, w);
    }
  }
  // Watt yazmayan üreticiler (ör. Apple): "50% in 15 min" ifadesinden ortalama gücü tahmin et
  if (wiredW == null) {
    const rate = /(\d+)\s*%\s*in\s*(\d+)\s*min/i.exec(c);
    if (rate && capacityMah) {
      const pct = Number(rate[1]) / 100;
      const hours = Number(rate[2]) / 60;
      wiredW = Math.round(((capacityMah / 1000) * 3.85 * pct) / hours);
      wiredW = clamp(wiredW, 10, 150);
    }
  }
  if (hasWireless && wirelessW == null) wirelessW = 10;
  if (wiredW == null) wiredW = 18;

  let activeUseH = null;
  const tb = String(testBattery || '');
  const tm = /Active use score\s+(\d+):(\d+)\s*h/i.exec(tb) || /(\d+):(\d+)\s*h/i.exec(tb);
  if (tm) activeUseH = Number(tm[1]) + Number(tm[2]) / 60;
  const measured = activeUseH != null;
  // GSMArena "Active use score" yoksa (ör. mobil sayfa) kapasiteye dayalı doğrusal tahmin:
  // 58 ölçümlü model üzerinde yapılan regresyondan (usage ≈ 5.5 + 0.0018 × mAh)
  const usageH = activeUseH != null
    ? activeUseH
    : capacityMah
      ? clamp(5.5 + capacityMah * 0.0018, 8, 26)
      : 10;
  const chargingRaw = wiredW + (hasWireless ? 8 + (wirelessW || 10) * 0.25 : 0) + (hasReverse ? 2 : 0);

  return {
    capacityMah,
    wiredW,
    wirelessW,
    hasWireless,
    hasReverse,
    activeUseH: activeUseH != null ? round(activeUseH, 2) : null,
    usageH: round(usageH, 2),
    measured,
    chargingRaw: round(chargingRaw, 1),
    wiredLabel: `${wiredW}W`,
    wirelessLabel: hasWireless ? `${wirelessW}W kablosuz` : null,
    summary: capacityMah ? `${capacityMah} mAh · ${wiredW}W${hasWireless ? ' + kablosuz' : ''}` : `${wiredW}W şarj`,
    lifeLabel: activeUseH != null ? `${Math.floor(activeUseH)} sa ${Math.round((activeUseH % 1) * 60)} dk aktif kullanım` : `~${Math.round(usageH)} sa tahmini kullanım`,
  };
}

export function analyzeSoftware({ os, brandSlug }) {
  const o = String(os || '');
  const isIOS = /(^|[^A-Za-z])iOS\b/i.test(o.split(',')[0] || '');
  const isAndroid = /Android/i.test(o);
  let updatesYears = null;
  let m;
  if ((m = /up to (\d+)\s+major\s+(?:OS\s+|Android\s+)?(?:updates|upgrades|versions)/i.exec(o))) updatesYears = Number(m[1]);
  else if ((m = /up to (\d+)\s+years?\s+of\s+(?:OS\s+|Android\s+|software\s+)?(?:updates|upgrades)/i.exec(o))) updatesYears = Number(m[1]);
  else if ((m = /(\d+)\s+(?:major\s+)?(?:OS|Android)\s+(?:updates|upgrades)/i.exec(o))) updatesYears = Number(m[1]);
  if (updatesYears == null) updatesYears = isIOS ? 6 : 2.5;

  const currentM = /(?:Android|iOS)\s+(\d+(?:\.\d+)?)/i.exec(o);
  const upgradeM = /upgradable to (?:Android|iOS)\s+(\d+(?:\.\d+)?)/i.exec(o);
  const current = currentM ? Number(currentM[1]) : null;
  const latest = upgradeM ? Number(upgradeM[1]) : current;
  return {
    raw: updatesYears,
    updatesYears,
    isIOS,
    isAndroid,
    osName: isIOS ? 'iOS' : isAndroid ? 'Android' : o.split(',')[0] || null,
    currentVersion: current,
    latestVersion: latest,
    declared: /up to \d+|upgradable to/i.test(o),
    summary: (isIOS ? 'iOS' : isAndroid ? 'Android' : '') + (latest ? ` ${latest}` : '') + (updatesYears >= 2.5 ? ` · ${String(updatesYears).replace('.', ',')} yıl güncelleme` : ''),
  };
}

export function analyzeMemory({ internal, cardSlot }) {
  const variants = [];
  for (const m of String(internal || '').matchAll(/(\d+(?:\.\d+)?)\s*(TB|GB)\s+(\d+(?:\.\d+)?)\s*(TB|GB)\s+RAM/gi)) {
    const st = m[2].toUpperCase() === 'TB' ? Number(m[1]) * 1024 : Number(m[1]);
    const ram = m[4].toUpperCase() === 'TB' ? Number(m[3]) * 1024 : Number(m[3]);
    variants.push({ storageGB: Math.round(st), ramGB: Math.round(ram) });
  }
  // Bazı sayfalarda RAM yazımı farklı olabilir: yalnız depolama yakalama
  if (!variants.length) {
    for (const m of String(internal || '').matchAll(/(\d+(?:\.\d+)?)\s*(TB|GB)/gi)) {
      const st = m[2].toUpperCase() === 'TB' ? Number(m[1]) * 1024 : Number(m[1]);
      variants.push({ storageGB: Math.round(st), ramGB: null });
    }
  }
  const storages = variants.map((v) => v.storageGB).filter((n) => n > 0);
  const rams = variants.map((v) => v.ramGB).filter((n) => n != null && n > 0);
  const minStorage = storages.length ? Math.min(...storages) : null;
  const maxStorage = storages.length ? Math.max(...storages) : null;
  const minRam = rams.length ? Math.min(...rams) : null;
  const maxRam = rams.length ? Math.max(...rams) : null;
  const expandable = cardSlot ? !/^no\b/i.test(cardSlot.trim()) : false;
  const fmt = (gb) => (gb == null ? null : gb >= 1024 ? `${Math.round((gb / 1024) * 10) / 10} TB` : `${gb} GB`);
  return {
    variants,
    minStorage,
    maxStorage,
    minRam,
    maxRam,
    expandable,
    summary: minStorage ? (minStorage === maxStorage ? fmt(minStorage) : `${fmt(minStorage)} – ${fmt(maxStorage)}`) : null,
    ramSummary: minRam ? (minRam === maxRam ? `${minRam} GB` : `${minRam}–${maxRam} GB`) : null,
  };
}

export function analyzeAudio({ loudspeaker, jack, testLoudspeaker, featuresOther }) {
  const stereo = /stereo/i.test(loudspeaker || '');
  const hasJack = jack != null && !/^no\b/i.test(String(jack).trim());
  const lufs = firstNum(/(-?\d+(?:\.\d+)?)\s*LUFS/i, testLoudspeaker);
  const dolby = /dolby atmos/i.test(loudspeaker || '') || /dolby atmos/i.test(featuresOther || '');
  const lufsNorm = lufs != null ? clamp((lufs + 32) / 10, 0, 1) : 0.5;
  const raw = (stereo ? 22 : 4) + (hasJack ? 8 : 0) + (dolby ? 5 : 0) + lufsNorm * 14 + (lufs != null ? 6 : 0);
  return {
    raw: round(raw, 1),
    stereo,
    hasJack,
    dolby,
    lufs,
    summary: [stereo ? 'Stereo hoparlör' : 'Tek hoparlör', hasJack ? '3.5 mm giriş' : null, dolby ? 'Dolby Atmos' : null].filter(Boolean).join(' · '),
  };
}

export function analyzePriceText(priceText) {
  const eur = firstNum(/€\s*([\d.,]+)/, priceText);
  const usd = firstNum(/\$\s*([\d.,]+)/, priceText);
  return { launchEur: eur, launchUsd: usd };
}

/* ------------------------------------------------------------------ */
/* Ana fonksiyon: ham özelliklerden türetilmiş özellikler               */
/* ------------------------------------------------------------------ */

export function deriveFeatures({ brief, specs }) {
  const s = specs || {};
  const chipset = chipsetScore(s.chipset || brief?.chipset || '');
  const camera = analyzeCamera(s.camMain, s.camMainFeatures, s.camMainVideo, s.camSelfie, s.camSelfieFeatures);
  const display = analyzeDisplay({
    displayType: s.displayType,
    displaySize: s.displaySize,
    displayResolution: s.displayResolution,
    testDisplay: s.tests?.display,
  });
  if (!display.sizeIn && brief?.displayIn) display.sizeIn = brief.displayIn;
  const body = analyzeBody({ dimensions: s.dimensions, weight: s.weight, build: s.build, bodyOther: s.bodyOther });
  const battery = analyzeBattery({
    batteryType: s.batteryType,
    charging: s.charging,
    briefBatteryMah: brief?.batteryMah,
    testBattery: s.tests?.battery,
  });
  const software = analyzeSoftware({ os: s.os });
  const memory = analyzeMemory({ internal: s.internal, cardSlot: s.cardSlot });
  const audio = analyzeAudio({
    loudspeaker: s.loudspeaker,
    jack: s.jack,
    testLoudspeaker: s.tests?.loudspeaker,
    featuresOther: s.featuresOther,
  });
  const network5g = /5G/i.test(s.networkTech || '');
  const nfc = s.nfc != null && !/^no\b/i.test(String(s.nfc).trim());
  const priceText = analyzePriceText(s.priceText);

  // Kompaktlık: hafiflik + küçük ekran (yüksek = daha kompakt)
  const weightG = body.weightG ?? 198;
  const sizeIn = display.sizeIn ?? 6.6;
  const compactRaw = 50 * clamp((215 - weightG) / 80, -0.3, 1) + 50 * clamp((6.95 - sizeIn) / 1.1, 0, 1) + (body.ipScore > 0 ? 3 : 0);

  return {
    chipset,
    camera,
    display,
    body,
    battery,
    software,
    memory,
    audio,
    compact: { raw: round(compactRaw, 2) },
    water: { raw: body.ipScore + (body.milStd ? 4 : 0), ip: body.ip, milStd: body.milStd },
    storage: { raw: null }, // fiyat teklifindeki varyantla birlikte scoring.js'de hesaplanır
    has5g: network5g,
    hasNfc: nfc,
    launchPrice: priceText,
    tests: s.tests || null,
    extras: {
      usb: s.usb || null,
      bluetooth: s.bluetooth || null,
      wlan: s.wlan || null,
      sensors: s.sensors || null,
      sim: s.sim || null,
      colors: s.colors || null,
      models: s.models || null,
      cardSlot: s.cardSlot || null,
      protection: s.displayProtection || null,
    },
  };
}
