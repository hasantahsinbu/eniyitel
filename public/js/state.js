/* ==========================================================================
   En İyi Tel — istemci durumu ve sayfa sabitleri
   ========================================================================== */

export const state = {
  meta: null,
  brands: [],
  profiles: [],
  priorities: [],
  presets: [],
  weights: {},
  track: { lastKey: null, runKey: null, runDonor: null }, // ağırlık değişim geçmişi (bağışçı/alıcı tercihi için)
  manual: new Set(), // sayı kutusuna elle yazılarak sabitlenen öncelikler; dengeleme önce diğerlerinden yapılır
  lastProfileKey: 'balanced',
  selectedBrands: new Set(),
  min: 20000,
  max: 35000,
  showAllBrands: false,
  scanMode: 'dengeli', // hizli | dengeli | genis
  allBrands: false, // popüler olmayan markaları da tara
  scanning: false,
  controller: null,
  items: [],
  summary: null,
  lastCriteria: null,
  sort: 'match',
  compare: new Map(),
  detailCache: new Map(),
  resultsReady: false,
  listLimit: 24,
  searchSeq: 0,
  scanRetryCount: 0,
  scanRetryTimer: null,
  scan: {
    stage: 'idle', done: 0, total: 0, candidates: 0, found: 0, warnings: [], hitIds: new Set(),
    sessionId: null, hasMore: false, remaining: 0, stopped: false,
    stopRequested: false, stopSent: false, failed: false, continuation: false,
  },
  aiStatus: null,
  aiParseBusy: false,
  aiTopBusy: false,
};

export const STAGE_ORDER = ['discover', 'enrich', 'score'];
export const STAGE_LABELS = { discover: 'Adayları topla', enrich: 'Fiyat & özellikleri çek', score: 'Puanla & sırala', done: 'Tamamlandı' };
export const STAGE_TITLES = {
  discover: 'Telefon listeleri taranıyor…',
  enrich: 'Fiyatlar ve özellikler canlı çekiliyor…',
  score: 'En iyi eşleşme hesaplanıyor…',
  done: 'Tarama tamamlandı',
};
export const SCAN_STATUS = {
  hit: ['bütçeye uygun, listeye eklendi', 'ok'],
  'over-budget': ['bütçenin üzerinde', ''],
  'no-price': ["Akakçe'de fiyat bulunamadı", ''],
  'below-budget': ['bütçenin altında', ''],
  'no-specs': ['teknik özellikler şu an alınamadı', ''],
  error: ['veri alınamadı', ''],
};

export const PAGE = document.body.dataset.page || 'home';
// Katlanabilir üreten markalar (katlanabilir arama sayfasında marka çipleri buna göre süzülür)
export const FOLDABLE_MAKERS = new Set([
  'samsung', 'google', 'honor', 'huawei', 'motorola', 'xiaomi', 'oppo',
  'oneplus', 'vivo', 'tecno', 'infinix', 'apple',
]);

// Tarama başarısız olursa kısa aralıklarla otomatik yeniden dene (toplam 1 + 3 deneme)
export const MAX_SCAN_RETRIES = 3;
export const SCAN_RETRY_DELAYS = [800, 1800, 3200];
