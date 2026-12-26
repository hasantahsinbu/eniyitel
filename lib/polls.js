import fs from 'node:fs/promises';
import path from 'node:path';
import { DATA_DIR } from './config.js';
import { listModels } from './models.js';
import { writeJsonAtomic } from './json-store.js';

/** Modeller & Anketler sayfasındaki anket kategorileri */
export const POLL_CATEGORIES = [
  { key: 'all', name: 'Tümü' },
  { key: 'genel', name: 'Genel' },
  { key: 'efsane', name: 'Efsane Telefonlar' },
  { key: 'kamera', name: 'Kamera' },
  { key: 'performans', name: 'Performans' },
  { key: 'pil', name: 'Pil & Şarj' },
  { key: 'katlanabilir', name: 'Katlanabilir' },
  { key: 'fiyat-performans', name: 'Fiyat/Performans' },
  { key: 'tasarim', name: 'Tasarım & Ekran' },
  { key: 'marka', name: 'Marka & Tercih' },
  { key: 'duello', name: 'Düellolar' },
];

/** Anket tanımları — oy sayıları data/polls.json içinde tutulur. */
export const POLLS = [
  {
    id: 'en-efsane-telefon',
    category: 'efsane',
    featured: true,
    search: true,
    searchSince: 2010,
    searchPlaceholder: "2010'dan beri telefon ara: iPhone 4, Galaxy S3, Nokia N8...",
    searchHint: 'En az 2 harf yaz; örneğin “iPhone 4”, “Galaxy S3”, “Nokia N8”, “OnePlus One”...',
    question: 'En efsane telefon hangisiydi?',
    desc: "2010'dan bugüne iz bırakan telefonlar arasından seç: arama yap, modeli bul ve oy ver. Sadece bu ankette tüm modelleri arayabilirsin.",
    options: [],
    tags: ['efsane telefon', '2010', 'nostalji', 'ikonik', 'en iyi telefon'],
  },
  {
    id: 'en-iyi-genel-2026',
    category: 'genel',
    search: true,
    searchSince: 2020,
    question: "2026'nın en iyi telefonu hangisi?",
    desc: 'Kamera, performans, pil ve yazılımı birlikte düşününce gönlündeki amiral gemisi hangisi?',
    options: [
      { id: 'iphone-18-pro-max', label: 'Apple iPhone 18 Pro Max' },
      { id: 'galaxy-s26-ultra', label: 'Samsung Galaxy S26 Ultra 5G' },
      { id: 'xiaomi-18-pro-max', label: 'Xiaomi 18 Pro Max 5G' },
      { id: 'vivo-x500-pro-max', label: 'vivo X500 Pro Max 5G' },
      { id: 'pixel-11-pro-xl', label: 'Google Pixel 11 Pro XL 5G' },
      { id: 'mate-90-pro-max', label: 'Huawei Mate 90 Pro Max 5G' },
    ],
    tags: ['en iyi telefon', '2026', 'amiral gemisi', 'genel'],
  },
  {
    id: 'en-iyi-kamera',
    category: 'kamera',
    search: true,
    searchSince: 2020,
    question: 'Hangi telefon en iyi fotoğraf çeker?',
    desc: 'Gündüz, gece, portre ve zoom... Fotoğrafçılıkta kazanan senin için hangisi?',
    options: [
      { id: 'iphone-18-pro-max', label: 'Apple iPhone 18 Pro Max' },
      { id: 'galaxy-s26-ultra', label: 'Samsung Galaxy S26 Ultra 5G' },
      { id: 'xiaomi-18-pro-max', label: 'Xiaomi 18 Pro Max 5G' },
      { id: 'vivo-x500-pro-max', label: 'vivo X500 Pro Max 5G' },
      { id: 'pixel-11-pro-xl', label: 'Google Pixel 11 Pro XL 5G' },
      { id: 'mate-90-pro-max', label: 'Huawei Mate 90 Pro Max 5G' },
    ],
    tags: ['kamera', 'fotoğraf', 'en iyi fotoğraf', 'gece modu', 'zoom'],
  },
  {
    id: 'en-iyi-video',
    category: 'kamera',
    search: true,
    searchSince: 2020,
    question: 'Hangi telefon en iyi video çeker?',
    desc: '4K/8K kayıt, sabitleme ve mikrofon kalitesi... Video için tercihin?',
    options: [
      { id: 'iphone-18-pro-max', label: 'Apple iPhone 18 Pro Max' },
      { id: 'galaxy-s26-ultra', label: 'Samsung Galaxy S26 Ultra 5G' },
      { id: 'vivo-x500-pro-max', label: 'vivo X500 Pro Max 5G' },
      { id: 'mate-90-pro-max', label: 'Huawei Mate 90 Pro Max 5G' },
      { id: 'find-x10-pro-max', label: 'Oppo Find X10 Pro Max' },
      { id: 'xiaomi-18-pro-max', label: 'Xiaomi 18 Pro Max 5G' },
    ],
    tags: ['video', 'kamera', '4k', '8k', 'vlog'],
  },
  {
    id: 'en-iyi-pil',
    category: 'pil',
    search: true,
    searchSince: 2020,
    question: 'Pil ömrü en iyi telefon hangisi?',
    desc: 'Günü hatta iki günü çıkaran, seni şarj aleti aramaktan kurtaran model?',
    options: [
      { id: 'honor-600', label: 'Honor 600 5G (7000 mAh)' },
      { id: 'honor-x9e-pro', label: 'Honor X9e Pro 5G' },
      { id: 'redmi-note-17-pro-max', label: 'Xiaomi Redmi Note 17 Pro Max 5G' },
      { id: 'tecno-pova-8-pro', label: 'Tecno Pova 8 Pro 5G' },
      { id: 'galaxy-s26-ultra', label: 'Samsung Galaxy S26 Ultra 5G' },
      { id: 'iphone-18-pro-max', label: 'Apple iPhone 18 Pro Max' },
    ],
    tags: ['pil', 'batarya', 'pil ömrü', 'mah', 'şarj'],
  },
  {
    id: 'en-iyi-oyun',
    category: 'performans',
    search: true,
    searchSince: 2020,
    question: 'Oyun için en iyi telefon hangisi?',
    desc: 'Yüksek FPS, serin çalışan çipset ve akıcı ekran... Oyuncuların favorisi?',
    options: [
      { id: 'iphone-18-pro-max', label: 'Apple iPhone 18 Pro Max' },
      { id: 'galaxy-s26-ultra', label: 'Samsung Galaxy S26 Ultra 5G' },
      { id: 'poco-f9-ultra', label: 'Xiaomi Poco F9 Ultra 5G' },
      { id: 'iqoo-16', label: 'vivo iQOO 16 5G' },
      { id: 'oneplus-16', label: 'OnePlus 16 5G' },
      { id: 'xiaomi-18-pro-max', label: 'Xiaomi 18 Pro Max 5G' },
    ],
    tags: ['oyun', 'gaming', 'fps', 'performans', 'işlemci'],
  },
  {
    id: 'en-iyi-katlanabilir',
    category: 'katlanabilir',
    search: true,
    searchSince: 2020,
    searchFilter: 'foldable',
    searchPlaceholder: 'Katlanabilir ara: Galaxy Z Fold, Razr, Magic V...',
    searchHint: 'En az 2 harf yaz; örneğin “Z Fold”, “Razr”, “Magic V”, “Find N”...',
    question: 'En iyi katlanabilir telefon hangisi?',
    desc: 'Menteşe, ekran kırışıklığı, yazılım ve fiyat dengesi... Katlanabilirlerin şampiyonu?',
    options: [
      { id: 'z-fold8-ultra', label: 'Samsung Galaxy Z Fold8 Ultra 5G' },
      { id: 'z-flip8', label: 'Samsung Galaxy Z Flip8 5G' },
      { id: 'magic-v6', label: 'Honor Magic V6 5G' },
      { id: 'mate-x8', label: 'Huawei Mate X8 5G' },
      { id: 'find-n6', label: 'Oppo Find N6 5G' },
      { id: 'razr-fold', label: 'Motorola Razr Fold 5G' },
    ],
    tags: ['katlanabilir', 'fold', 'flip', 'foldable'],
  },
  {
    id: 'en-iyi-fp',
    category: 'fiyat-performans',
    search: true,
    searchSince: 2020,
    question: 'Fiyat/performans şampiyonu hangisi?',
    desc: 'Her kuruşa en çok donanımı hangi telefon veriyor?',
    options: [
      { id: 'poco-x8-pro', label: 'Xiaomi Poco X8 Pro 5G' },
      { id: 'honor-600', label: 'Honor 600 5G' },
      { id: 'galaxy-a57', label: 'Samsung Galaxy A57 5G' },
      { id: 'camon-50-ultra', label: 'Tecno Camon 50 Ultra 5G' },
      { id: 'reno16-pro', label: 'Oppo Reno16 Pro 5G' },
      { id: 'redmi-note-17-pro-max', label: 'Xiaomi Redmi Note 17 Pro Max 5G' },
    ],
    tags: ['fiyat performans', 'bütçe', 'uygun', 'değer'],
  },
  {
    id: 'en-iyi-kompakt',
    category: 'genel',
    search: true,
    searchSince: 2020,
    question: 'En iyi kompakt telefon hangisi?',
    desc: 'Tek elle rahat kullanılan, cebe kolay sığan ama güçlü bir telefon arıyorsan?',
    options: [
      { id: 'iphone-17e', label: 'Apple iPhone 17e' },
      { id: 'galaxy-s26', label: 'Samsung Galaxy S26 5G' },
      { id: 'xiaomi-18', label: 'Xiaomi 18 5G' },
      { id: 'z-flip8', label: 'Samsung Galaxy Z Flip8 5G' },
      { id: 'razr-60', label: 'Motorola Razr 60' },
      { id: 'pixel-10a', label: 'Google Pixel 10a 5G' },
    ],
    tags: ['kompakt', 'küçük', 'tek elle', 'hafif'],
  },
  {
    id: 'en-iyi-tasarim',
    category: 'tasarim',
    search: true,
    searchSince: 2020,
    question: 'Tasarımı en güzel telefon hangisi?',
    desc: 'Renk, malzeme, ekran çerçevesi ve duruş... Estetik olarak favorin?',
    options: [
      { id: 'nothing-3', label: 'Nothing Phone (3) 5G' },
      { id: 'z-flip8', label: 'Samsung Galaxy Z Flip8 5G' },
      { id: 'iphone-18-pro-max', label: 'Apple iPhone 18 Pro Max' },
      { id: 'razr-ultra-2026', label: 'Motorola Razr Ultra 2026' },
      { id: 'magic9-pro-max', label: 'Honor Magic9 Pro Max 5G' },
      { id: 'xiaomi-18-pro-max', label: 'Xiaomi 18 Pro Max 5G' },
    ],
    tags: ['tasarım', 'görünüm', 'estetik', 'şık'],
  },
  {
    id: 'en-iyi-yazilim',
    category: 'marka',
    search: true,
    searchSince: 2020,
    question: 'Yazılım ve güncelleme desteği en iyi hangisi?',
    desc: 'Akıcılık, güncelleme hızı ve kaç yıl destek... Hangi ekosistem daha güvenilir?',
    options: [
      { id: 'iphone-18-pro-max', label: 'Apple iPhone 18 Pro Max (iOS)' },
      { id: 'pixel-11-pro-xl', label: 'Google Pixel 11 Pro XL (Android)' },
      { id: 'galaxy-s26-ultra', label: 'Samsung Galaxy S26 Ultra (One UI)' },
      { id: 'nothing-3', label: 'Nothing Phone (3) (Nothing OS)' },
      { id: 'xiaomi-18-pro-max', label: 'Xiaomi 18 Pro Max (HyperOS)' },
      { id: 'oneplus-16', label: 'OnePlus 16 (OxygenOS)' },
    ],
    tags: ['yazılım', 'güncelleme', 'android', 'ios', 'arayüz'],
  },
  {
    id: 'en-iyi-ekran',
    category: 'tasarim',
    search: true,
    searchSince: 2020,
    question: 'En iyi ekran hangi telefonda?',
    desc: 'Parlaklık, renk doğruluğu, 120Hz akıcılık ve LTPO verimliliği...',
    options: [
      { id: 'galaxy-s26-ultra', label: 'Samsung Galaxy S26 Ultra 5G' },
      { id: 'pixel-11-pro-xl', label: 'Google Pixel 11 Pro XL 5G' },
      { id: 'iphone-18-pro-max', label: 'Apple iPhone 18 Pro Max' },
      { id: 'xiaomi-18-pro-max', label: 'Xiaomi 18 Pro Max 5G' },
      { id: 'magic9-pro-max', label: 'Honor Magic9 Pro Max 5G' },
      { id: 'find-x10-pro-max', label: 'Oppo Find X10 Pro Max' },
    ],
    tags: ['ekran', 'oled', '120hz', 'parlaklık', 'ltpo'],
  },
  {
    id: 'en-iyi-sarj',
    category: 'pil',
    search: true,
    searchSince: 2020,
    question: 'Şarj hızı en iyi hangisi?',
    desc: '10–20 dakikada günü tamamlayan hızlı şarj teknolojisi kimde?',
    options: [
      { id: 'xiaomi-18-pro-max', label: 'Xiaomi 18 Pro Max 5G' },
      { id: 'vivo-x500-pro-max', label: 'vivo X500 Pro Max 5G' },
      { id: 'find-x10-pro-max', label: 'Oppo Find X10 Pro Max' },
      { id: 'oneplus-16', label: 'OnePlus 16 5G' },
      { id: 'magic9-pro-max', label: 'Honor Magic9 Pro Max 5G' },
      { id: 'galaxy-s26-ultra', label: 'Samsung Galaxy S26 Ultra 5G' },
    ],
    tags: ['şarj', 'hızlı şarj', 'watt', 'kablosuz'],
  },
  {
    id: 'en-iyi-marka',
    category: 'marka',
    question: 'Telefon denince aklına ilk hangi marka geliyor?',
    desc: 'Marka sadakati anketi: gönlündeki marka hangisi?',
    options: [
      { id: 'samsung', label: 'Samsung' },
      { id: 'apple', label: 'Apple' },
      { id: 'xiaomi', label: 'Xiaomi' },
      { id: 'google', label: 'Google' },
      { id: 'honor', label: 'Honor' },
      { id: 'oppo', label: 'Oppo' },
      { id: 'vivo', label: 'vivo' },
      { id: 'diger', label: 'Diğer' },
    ],
    tags: ['marka', 'samsung', 'apple', 'xiaomi', 'favori'],
  },
  {
    id: 'iphone-vs-android',
    category: 'marka',
    question: 'iPhone mu Android mi?',
    desc: 'Bitmeyen tartışma: hangi tarafı seçiyorsun?',
    options: [
      { id: 'iphone', label: 'iPhone' },
      { id: 'android', label: 'Android' },
      { id: 'ikisi-de', label: 'İkisini de kullanıyorum / fark etmez' },
    ],
    tags: ['iphone', 'android', 'tartışma', 'kavga'],
  },
  {
    id: 'android-arayuz',
    category: 'marka',
    question: 'Android tarafında en iyi arayüz hangisi?',
    desc: 'One UI, HyperOS, ColorOS, OxygenOS, MagicOS ve Pixel Android...',
    options: [
      { id: 'one-ui', label: 'Samsung One UI' },
      { id: 'hyperos', label: 'Xiaomi HyperOS' },
      { id: 'coloros', label: 'Oppo / OnePlus ColorOS–OxygenOS' },
      { id: 'pixel-android', label: 'Google Pixel Android' },
      { id: 'magicos', label: 'Honor MagicOS' },
      { id: 'nothing-os', label: 'Nothing OS' },
    ],
    tags: ['android', 'arayüz', 'one ui', 'hyperos', 'oxygenos'],
  },
  {
    id: 'duello-iphone-samsung',
    category: 'duello',
    question: 'Düello: iPhone 18 Pro Max mı Galaxy S26 Ultra mı?',
    desc: 'İki 2026 devi karşı karşıya. Senin kazananın?',
    options: [
      { id: 'iphone-18-pro-max', label: 'Apple iPhone 18 Pro Max' },
      { id: 'galaxy-s26-ultra', label: 'Samsung Galaxy S26 Ultra 5G' },
    ],
    tags: ['iphone', 'samsung', 'düello', 'karşılaştırma'],
  },
  {
    id: 'duello-kamera',
    category: 'duello',
    question: 'Fotoğraf düellosu: Pixel 11 Pro XL mı iPhone 18 Pro Max mı?',
    desc: 'Hesaplamalı fotoğrafçılığın iki ustası; sence hangisi daha iyi kare çekiyor?',
    options: [
      { id: 'pixel-11-pro-xl', label: 'Google Pixel 11 Pro XL 5G' },
      { id: 'iphone-18-pro-max', label: 'Apple iPhone 18 Pro Max' },
    ],
    tags: ['kamera', 'fotoğraf', 'pixel', 'iphone', 'düello'],
  },
  {
    id: 'duello-fp',
    category: 'duello',
    question: 'Fiyat/performans düellosu: Poco X8 Pro mu Honor 600 mü?',
    desc: 'Bütçe dostu iki güçlü rakip; hangisi daha çok değer veriyor?',
    options: [
      { id: 'poco-x8-pro', label: 'Xiaomi Poco X8 Pro 5G' },
      { id: 'honor-600', label: 'Honor 600 5G' },
    ],
    tags: ['fiyat performans', 'poco', 'honor', 'düello'],
  },
  {
    id: 'duello-fold-flip',
    category: 'duello',
    question: 'Katlanabilir tercihi: kitap gibi mi, kapaklı mı?',
    desc: 'Büyük ekran deneyimi mi, cebe sığan kompaktlık mı?',
    options: [
      { id: 'book', label: 'Kitap gibi açılan (Fold)' },
      { id: 'flip', label: 'Kapaklı / kompakt (Flip)' },
      { id: 'tri', label: 'Üçe katlanan (TriFold)' },
    ],
    tags: ['katlanabilir', 'fold', 'flip', 'düello'],
  },
  {
    id: 'duello-batarya-govde',
    category: 'duello',
    question: 'Büyük batarya mı, ince hafif gövde mi?',
    desc: 'Teknoloji dengesi: hangisini feda edersin?',
    options: [
      { id: 'buyuk-pil', label: 'Büyük batarya (7000 mAh+)' },
      { id: 'ince-govde', label: 'İnce ve hafif gövde' },
      { id: 'dengeli', label: 'İkisi dengeli olsun' },
    ],
    tags: ['batarya', 'ince', 'hafif', 'düello'],
  },
];

const POLL_BY_ID = new Map(POLLS.map((p) => [p.id, p]));
export const POLL_FILE = path.join(DATA_DIR, 'polls.json');

let mem = null;

// Oy veren başına son oy: istemcinin gönderdiği previousOptionId'ye güvenmek yerine
// önceki oy sunucu tarafında tutulur (bellek içi, sınırlı ve TTL'li).
const voterVotes = new Map(); // `${voterId}:${pollId}` -> { optionId, at }
const VOTER_VOTE_TTL = 180 * 24 * 60 * 60 * 1000;
const MAX_VOTER_VOTES = 50_000;

function pruneVoterVotes(now = Date.now()) {
  for (const [key, rec] of voterVotes) {
    if (now - rec.at > VOTER_VOTE_TTL) voterVotes.delete(key);
  }
  while (voterVotes.size > MAX_VOTER_VOTES) {
    const oldest = voterVotes.keys().next().value;
    if (oldest == null) break;
    voterVotes.delete(oldest);
  }
}

async function loadStore() {
  if (mem) return mem;
  try {
    const raw = JSON.parse(await fs.readFile(POLL_FILE, 'utf8'));
    const counts = raw && typeof raw.counts === 'object' && raw.counts ? raw.counts : {};
    const labels = raw && typeof raw.labels === 'object' && raw.labels ? raw.labels : {};
    mem = { counts, labels, updatedAt: raw?.updatedAt || null };
  } catch (err) {
    if (err.code !== 'ENOENT') console.error('[polls] okunamadı', err.message);
    mem = { counts: {}, labels: {}, updatedAt: null };
  }
  return mem;
}

async function saveStore(store) {
  await writeJsonAtomic(POLL_FILE, store);
}

const MODEL_OPTION_RE = /^model:[A-Za-z0-9_-]{1,60}$/;

/** Saf oy güncelleme: verilen sayımları bozmadan yeni sayım döndürür. */
export function applyVote(counts, pollId, optionId, previousOptionId = null) {
  const poll = POLL_BY_ID.get(pollId);
  if (!poll) return { ok: false, error: 'not_found' };
  const isValidOption = (id) => (poll.search ? MODEL_OPTION_RE.test(String(id || '')) : poll.options.some((o) => o.id === id));
  if (!isValidOption(optionId)) return { ok: false, error: 'invalid_option' };
  const next = { ...(counts || {}) };
  const cur = { ...(next[pollId] || {}) };
  if (previousOptionId && previousOptionId !== optionId && isValidOption(previousOptionId)) {
    cur[previousOptionId] = Math.max(0, (Number(cur[previousOptionId]) || 0) - 1);
  }
  cur[optionId] = Math.max(0, Number(cur[optionId]) || 0) + 1;
  next[pollId] = cur;
  return { ok: true, counts: next };
}

function pollResult(poll, counts, labels = {}) {
  const cur = counts?.[poll.id] || {};
  if (poll.search) {
    const options = Object.entries(cur)
      .filter(([id]) => MODEL_OPTION_RE.test(String(id || '')))
      .map(([id, votes]) => ({ id, label: labels?.[id] || id, votes: Math.max(0, Number(votes) || 0) }))
      .filter((o) => o.votes > 0)
      .sort((a, b) => b.votes - a.votes || a.label.localeCompare(b.label, 'tr'));
    const totalVotes = options.reduce((s, o) => s + o.votes, 0);
    return { ...poll, options, totalVotes };
  }
  const options = poll.options.map((o) => ({ ...o, votes: Math.max(0, Number(cur[o.id]) || 0) }));
  const totalVotes = options.reduce((s, o) => s + o.votes, 0);
  return { ...poll, options, totalVotes };
}

export function buildPollPayload(counts, updatedAt = null, labels = {}) {
  return {
    categories: POLL_CATEGORIES,
    polls: POLLS.map((p) => pollResult(p, counts, labels)),
    updatedAt,
  };
}

export async function getPollResults() {
  const store = await loadStore();
  return buildPollPayload(store.counts, store.updatedAt, store.labels);
}

export async function castVote(pollId, optionId, opts = {}) {
  const poll = POLL_BY_ID.get(pollId);
  if (!poll) return { ok: false, error: 'not_found' };
  const voterId = typeof opts === 'string'
    ? opts
    : (opts && typeof opts === 'object' ? String(opts.voterId || '') : '');

  let label = null;
  if (poll.search) {
    if (!MODEL_OPTION_RE.test(String(optionId || ''))) return { ok: false, error: 'invalid_option' };
    const modelId = String(optionId).slice('model:'.length);
    const models = await listModels({ since: poll.searchSince || 2010 });
    const found = models.find((m) => m.id === modelId);
    if (!found) return { ok: false, error: 'invalid_option' };
    if (poll.searchFilter === 'foldable' && !found.foldable) return { ok: false, error: 'invalid_option' };
    label = found.name;
  }

  const store = await loadStore();
  const voterKey = voterId ? `${voterId.slice(0, 120)}:${pollId}` : null;
  const previousOptionId = voterKey ? (voterVotes.get(voterKey)?.optionId || null) : null;
  if (previousOptionId === optionId) {
    return { ok: true, poll: pollResult(poll, store.counts, store.labels), updatedAt: store.updatedAt, unchanged: true };
  }
  const result = applyVote(store.counts, pollId, optionId, previousOptionId);
  if (!result.ok) return result;
  store.counts = result.counts;
  if (label) {
    store.labels = store.labels || {};
    store.labels[optionId] = label;
  }
  store.updatedAt = Date.now();
  await saveStore(store);
  if (voterKey) {
    voterVotes.delete(voterKey);
    voterVotes.set(voterKey, { optionId, at: Date.now() });
    pruneVoterVotes();
  }
  return { ok: true, poll: pollResult(poll, store.counts, store.labels), updatedAt: store.updatedAt };
}
