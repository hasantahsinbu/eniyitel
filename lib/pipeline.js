import { randomUUID } from 'node:crypto';
import {
  BRANDS, BRAND_BY_SLUG, MIN_YEAR, MAX_PER_BRAND, FETCH_CONCURRENCY, MAX_LIVE_ENRICH, LIVE_BATCH_SIZE,
  SCAN_MODES, normalizeScanMode, resolveScanPlan,
} from './config.js';
import * as store from './store.js';
import { deriveFeatures } from './features.js';
import { scorePool, resolveWeights, PROFILE_BY_KEY } from './scoring.js';
import { mapPool } from './http.js';
import { buildNonConnBaseSet, hasConnSuffix, modelBaseKey } from './akakce.js';
import { isFoldableName } from './foldables.js';
import { listModels, invalidatePhoneMeta } from './models.js';
import { phonePath } from './phone-url.js';
import { summarizePriceHistory, renderPriceHistorySvg } from './price-history.js';

/** URL parametrelerinden arama kriterlerini üretir. */
export function parseCriteria(params = {}) {
  const brands = String(params.brands || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => BRAND_BY_SLUG.has(s));
  const num = (v) => {
    const n = Number(String(v ?? '').replace(/[^\d.]/g, ''));
    return Number.isFinite(n) && n > 0 ? n : null;
  };
  let min = num(params.min);
  let max = num(params.max);
  if (min && max && min > max) [min, max] = [max, min];

  let weights = null;
  if (params.w) {
    try {
      weights = JSON.parse(params.w);
    } catch {
      weights = null;
    }
  }
  if (!weights && params.profile && PROFILE_BY_KEY.has(params.profile)) {
    weights = PROFILE_BY_KEY.get(params.profile).weights;
  }
  const foldableFlag = String(params.foldable ?? '').toLowerCase();
  const allBrandsFlag = String(params.allBrands ?? '').toLowerCase();
  return {
    brands,
    min: min || 0,
    max: max || null,
    weights: resolveWeights(weights),
    profile: params.profile || null,
    foldable: foldableFlag === '1' || foldableFlag === 'true' || foldableFlag === 'yes' || foldableFlag === 'on',
    mode: normalizeScanMode(params.mode),
    allBrands: allBrandsFlag === '1' || allBrandsFlag === 'true' || allBrandsFlag === 'yes' || allBrandsFlag === 'on',
  };
}

export function buildItem(phone, entry) {
  const price = entry.price ? { ...entry.price } : null;
  const features = deriveFeatures({ brief: phone.brief || entry.brief, specs: entry.specs });
  const brand = BRAND_BY_SLUG.get(phone.maker);
  return {
    id: String(phone.id),
    name: phone.name,
    maker: phone.maker,
    makerName: brand?.name || phone.maker,
    image: phone.image || entry.image || null,
    url: phone.url,
    announced: phone.announced || null,
    announcedTs: phone.announcedTs || 0,
    path: phonePath(phone.id, phone.name),
    price,
    features,
    sources: { specsAt: entry.specsAt || null, priceAt: entry.priceAt || null },
  };
}

export function previewItem(item, source) {
  const f = item.features;
  return {
    id: item.id,
    name: item.name,
    maker: item.maker,
    makerName: item.makerName,
    image: item.image,
    announced: item.announced,
    price: item.price?.bestPrice ?? null,
    offerCount: item.price?.offerCount ?? null,
    chip: f.chipset.label,
    display: f.display.chip,
    battery: f.battery.capacityMah,
    camera: f.camera.summary,
    source,
  };
}

/**
 * Adayları her turda markalar arasında dönüşümlü sıraya dizer; böylece ilk canlı dalga
 * tek bir markanın modelleriyle dolmaz, farklı markalardan en güncel adaylar taranır.
 */
export function interleaveTasksByBrand(tasks) {
  const buckets = new Map();
  for (const task of tasks) {
    const key = task.phone.maker || task.phone.makerName || '';
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(task);
  }
  const out = [];
  let progressed = true;
  while (progressed) {
    progressed = false;
    for (const bucket of buckets.values()) {
      const next = bucket.shift();
      if (next) {
        out.push(next);
        progressed = true;
      }
    }
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Dalga dalga canlı tarama oturumları                                 */
/* ------------------------------------------------------------------ */

const SCAN_SESSIONS = new Map();
const SCAN_SESSION_TTL = 30 * 60 * 1000;
const MAX_SCAN_SESSIONS = 40;

function cleanupScanSessions() {
  const now = Date.now();
  for (const [id, session] of SCAN_SESSIONS) {
    if (!session.active && now - session.updatedAt > SCAN_SESSION_TTL) SCAN_SESSIONS.delete(id);
  }
  while (SCAN_SESSIONS.size > MAX_SCAN_SESSIONS) {
    let oldest = null;
    for (const session of SCAN_SESSIONS.values()) {
      if (session.active) continue;
      if (!oldest || session.updatedAt < oldest.updatedAt) oldest = session;
    }
    if (!oldest) break;
    SCAN_SESSIONS.delete(oldest.id);
  }
}

/** Çalışan/duraklatılmış bir canlı tarama oturumunu durdurmayı ister (aktif istekler bittikten sonra durur). */
export function stopRecommendSession(id) {
  const session = SCAN_SESSIONS.get(String(id));
  if (!session) return false;
  session.stopRequested = true;
  session.updatedAt = Date.now();
  return true;
}

export function getScanSessionStats() {
  cleanupScanSessions();
  let active = 0;
  for (const session of SCAN_SESSIONS.values()) if (session.active) active++;
  return { active, total: SCAN_SESSIONS.size };
}

const fmtTry = (n) => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(Math.round(Number(n) || 0));

function buildBudgetSuggestion(session, scored, summary) {
  if (scored.length > 0) return null;
  const max = session.budgetMax;
  const lowestOver = Number(session.stats.lowestOutOfBudget);
  if (max && Number.isFinite(lowestOver) && lowestOver > max) {
    const suggestedMax = Math.max(Math.ceil(lowestOver / 1000) * 1000, Math.ceil((lowestOver * 1.03) / 1000) * 1000);
    return {
      type: 'raise-max',
      currentMax: max,
      suggestedMax,
      cheapestFound: lowestOver,
      params: { max: suggestedMax },
      message: `${fmtTry(max)} ₺ bütçeyle uygun model bulunamadı; taranan en ucuz model ${fmtTry(lowestOver)} ₺. Bütçe üst sınırını ${fmtTry(suggestedMax)} ₺ yapıp tekrar deneyebilirsin.`,
    };
  }
  if (max && max < 12000) {
    const suggestedMax = 15000;
    return {
      type: 'raise-max',
      currentMax: max,
      suggestedMax,
      params: { max: suggestedMax },
      message: `${fmtTry(max)} ₺ çok düşük bir üst sınır; bu bütçede uygun model çıkmadı. Üst sınırı ${fmtTry(suggestedMax)} ₺ yapıp tekrar denemeyi dene.`,
    };
  }
  return null;
}

function buildScanSummary(session, { remaining, stopped = false, batchSize = LIVE_BATCH_SIZE } = {}) {
  const scored = scorePool(session.itemsAll, session.weights, { budgetMax: session.budgetMax });
  const hasMore = remaining > 0;
  const mode = normalizeScanMode(session.mode);
  const stats = { ...session.stats };
  if (!Number.isFinite(Number(stats.lowestOutOfBudget))) delete stats.lowestOutOfBudget;
  if (!Number.isFinite(Number(stats.highestBelowBudget))) delete stats.highestBelowBudget;
  const summary = {
    totalCandidates: session.totalCandidates,
    scannedLive: session.scannedCount,
    eligible: scored.length,
    fromCache: 0,
    foldable: session.onlyFoldable,
    ...stats,
    budget: { min: session.budgetMin, max: session.budgetMax },
    allBrands: !!session.allBrands,
    mode,
    modeLabel: SCAN_MODES[mode]?.label || mode,
    plan: session.plan || resolveScanPlan(mode, session.brandCount || 1),
    liveLimit: session.maxLive || session.tasks.length,
    weights: session.weights,
    elapsedMs: Date.now() - session.t0,
    timestamp: Date.now(),
    sessionId: session.id,
    totalPlanned: session.tasks.length,
    scannedModels: session.tasks.filter((t) => t.done).length,
    skippedModels: session.stats.skipped || 0,
    remaining,
    hasMore,
    partial: hasMore,
    stopped: !!stopped,
    batchSize,
    nextBatch: Math.min(batchSize, remaining),
  };
  summary.budgetSuggestion = buildBudgetSuggestion(session, scored, summary);
  return { scored, summary };
}

async function runScanBatch(session, emit, batchSize, { shouldCancel = () => false } = {}) {
  const pending = session.tasks.filter((t) => !t.done && !t.started);
  const batchTasks = pending.slice(0, Math.max(0, batchSize));
  const total = session.tasks.length;
  const startDone = session.scannedCount;
  const stoppedNow = () => session.stopRequested || !!shouldCancel();

  session.active = true;
  try {
    emit({
      type: 'status', stage: 'enrich',
      message: batchTasks.length
        ? `${batchTasks.length} model için Akakçe fiyatları internetten canlı çekiliyor, GSMArena teknik özellikleri kontrol ediliyor…`
        : 'Canlı taranacak model kalmadı.',
      progress: { done: startDone, total },
    });

    let priceWarnCount = 0;
    let specWarnCount = 0;

    if (batchTasks.length) {
      await mapPool(batchTasks, FETCH_CONCURRENCY, async (task) => {
        if (stoppedNow()) return;
        task.started = true;
        const phone = task.phone;
        const stats = session.stats;
        const finish = (status) => {
          task.done = true;
          session.scannedCount++;
          session.updatedAt = Date.now();
          emit({
            type: 'scan',
            done: session.scannedCount,
            total,
            id: String(phone.id),
            name: phone.name,
            maker: phone.maker,
            status,
          });
        };

        try {
          let priceRes;
          try {
            priceRes = await store.ensurePrice(phone, { force: true, strictConn: !!task.strictConn });
            stats.priceLookups++;
          } catch (err) {
            stats.errors++;
            finish('error');
            priceWarnCount++;
            if (priceWarnCount <= 2) emit({ type: 'warn', stage: 'enrich', message: `${phone.name}: Akakçe fiyatı alınamadı (${err.message}).` });
            else if (priceWarnCount === 3) emit({ type: 'warn', stage: 'enrich', message: 'Bazı modellerin fiyatları şu an kontrol edilemedi (Akakçe istek sınırı).' });
            return;
          }
          const price = priceRes.price;
          if (!price || !(price.bestPrice >= 1000)) {
            stats.noPrice++;
            finish('no-price');
            return;
          }
          if (session.budgetMax && price.bestPrice > session.budgetMax) {
            stats.outOfBudget++;
            stats.lowestOutOfBudget = Math.min(Number(stats.lowestOutOfBudget) || Infinity, price.bestPrice);
            finish('over-budget');
            return;
          }
          if (session.budgetMin && price.bestPrice < session.budgetMin) {
            stats.belowBudget++;
            stats.highestBelowBudget = Math.max(Number(stats.highestBelowBudget) || 0, price.bestPrice);
            finish('below-budget');
            return;
          }
          // Fiyat yenilendikten sonra güncel kayda bak: özellikleri kısa süre önce alınamamışsa tekrar zorlama
          const currentEntry = await store.getPhoneEntry(phone.id);
          if (!store.specsFreshness(currentEntry) && store.specsMissedRecently(currentEntry)) {
            stats.noSpecs++;
            finish('no-specs');
            return;
          }
          let specsRes;
          try {
            specsRes = await store.ensureSpecs(phone);
            stats.specsLookups++;
          } catch (err) {
            stats.errors++;
            finish('error');
            specWarnCount++;
            if (specWarnCount <= 2) emit({ type: 'warn', stage: 'enrich', message: `${phone.name}: GSMArena detayı alınamadı (${err.message}).` });
            else if (specWarnCount === 3) emit({ type: 'warn', stage: 'enrich', message: 'Bazı modellerin teknik özellikleri şu an alınamadı (GSMArena istek sınırı).' });
            return;
          }
          const entry = specsRes.entry;
          if (!entry.price) entry.price = price;
          const item = buildItem(phone, entry);
          session.itemsAll.push(item);
          // Fiyat ağ hatası nedeniyle eski kayıttan geldiyse bunu sonuçta belirt
          const fromStale = priceRes.source === 'stale';
          const source = fromStale ? 'cache' : 'live';
          if (fromStale) stats.cachedHits++;
          else stats.liveHits++;
          emit({ type: 'hit', item: previewItem(item, source), source });
          finish('hit');
        } catch (err) {
          stats.errors++;
          finish('error');
          emit({ type: 'warn', stage: 'enrich', message: `${phone.name}: işlenemedi (${err.message}).` });
        }
      });
    }

    const stopped = session.stopRequested || !!shouldCancel();
    const remaining = session.tasks.filter((t) => !t.done).length;
    emit({ type: 'status', stage: 'score', message: `${session.itemsAll.length} uygun model kriterlere göre puanlanıp sıralanıyor…` });
    const { scored, summary } = buildScanSummary(session, { remaining, stopped, batchSize });
    // Hızlı modda uygun sonuç çıkmadıysa daha geniş mod önerisi ekle.
    if (!summary.budgetSuggestion && session.mode === 'hizli' && scored.length === 0 && remaining === 0) {
      summary.modeSuggestion = {
        mode: 'dengeli',
        message: 'Hızlı modda uygun model çıkmadı; daha fazla model taramak için Dengeli veya Geniş modu deneyebilirsin.',
      };
    }
    emit({ type: 'results', items: scored, summary });
    emit({ type: 'done', summary });
    if (remaining === 0) SCAN_SESSIONS.delete(session.id);
    else session.updatedAt = Date.now();
  } finally {
    session.active = false;
  }
}

/**
 * Kriterlere göre internetten (GSMArena + Akakçe) canlı tarama yapar ve sonuçları olaylar hâlinde yayınlar.
 * Tarama dalgalar hâlinde ilerler: ilk dalga `LIVE_BATCH_SIZE` (veya `options.batch`) modeli tarar,
 * sonuçları yayınlayıp `hasMore` ile duraklar. `options.sessionId` verilerek sonraki dalgalar sürdürülür.
 * Olaylar: status, warn, candidates, hit, scan, results, error, done
 */
export async function recommend(criteria, emit = () => {}, options = {}) {
  const t0 = Date.now();
  const shouldCancel = typeof options.shouldCancel === 'function' ? options.shouldCancel : () => false;
  const requestedBatch = Number(options.batch);
  const hasRequestedBatch = Number.isFinite(requestedBatch) && requestedBatch >= 1;
  const batchSize = hasRequestedBatch ? Math.max(1, Math.floor(requestedBatch)) : LIVE_BATCH_SIZE;

  cleanupScanSessions();

  // Var olan oturumun sonraki dalgasını sürdür
  if (options.sessionId) {
    const session = SCAN_SESSIONS.get(String(options.sessionId));
    if (!session) {
      emit({ type: 'error', message: 'Tarama oturumu sona erdi ya da süresi doldu. Lütfen aramayı yeniden başlat.' });
      return;
    }
    if (session.active) {
      emit({ type: 'error', message: 'Bu tarama oturumu şu anda devam ediyor. Mevcut taramanın bitmesini bekle.' });
      return;
    }
    session.stopRequested = false;
    session.updatedAt = Date.now();
    const nextBatch = hasRequestedBatch ? Math.min(batchSize, 100) : (session.batchSize || batchSize);
    await runScanBatch(session, emit, nextBatch, { shouldCancel });
    return;
  }

  const weights = resolveWeights(criteria.weights);
  const budgetMin = Number(criteria.min) > 0 ? Number(criteria.min) : null;
  const budgetMax = Number(criteria.max) > 0 ? Number(criteria.max) : null;
  const onlyFoldable = !!criteria.foldable;
  const anyBrandFilter = !!(criteria.brands && criteria.brands.length);
  const includeAllBrands = !!criteria.allBrands;
  const selectedBrands = anyBrandFilter
    ? criteria.brands.map((s) => BRAND_BY_SLUG.get(s)).filter(Boolean)
    : (includeAllBrands ? BRANDS.slice() : BRANDS.filter((b) => b.core));
  // Mod + seçilen marka sayısına göre canlı limit ve dalga boyutu otomatik belirlenir.
  const mode = normalizeScanMode(criteria.mode || options.mode);
  const plan = resolveScanPlan(mode, selectedBrands.length, {
    maxLiveCap: Math.max(MAX_LIVE_ENRICH, SCAN_MODES.genis.maxLive),
  });
  const maxLive = Number.isFinite(options.maxLive)
    ? Math.max(1, Math.floor(options.maxLive))
    : plan.maxLive;
  const initialBatch = hasRequestedBatch ? Math.min(Math.floor(requestedBatch), 100) : Math.min(plan.batch, maxLive);

  const stats = {
    liveLists: 0, cachedLists: 0, listErrors: 0, priceLookups: 0, specsLookups: 0,
    liveHits: 0, cachedHits: 0, noPrice: 0, noSpecs: 0, outOfBudget: 0, belowBudget: 0, errors: 0, skipped: 0,
    lowestOutOfBudget: Infinity, highestBelowBudget: 0,
  };

  const brandLabel = anyBrandFilter
    ? selectedBrands.map((b) => b.name).join(', ')
    : includeAllBrands ? 'tüm markalar' : 'tüm popüler markalar';
  const modelKindLabel = onlyFoldable ? 'katlanabilir model' : 'model';
  emit({ type: 'status', stage: 'discover', message: `GSMArena'dan ${brandLabel} için güncel ${onlyFoldable ? 'katlanabilir ' : ''}model listeleri kontrol ediliyor…` });

  /* 1) Marka listeleri -------------------------------------------------- */
  const lists = new Array(selectedBrands.length).fill(null);
  let listDone = 0;
  await mapPool(selectedBrands, 4, async (brand, i) => {
    try {
      const res = await store.getBrandList(brand.slug);
      lists[i] = { brand, ...res };
      if (res.source === 'live') stats.liveLists++;
      else stats.cachedLists++;
      if (res.error) {
        stats.listErrors++;
        emit({ type: 'warn', stage: 'discover', message: `${brand.name} listesi yenilenemedi, kayıtlı liste kullanıldı.` });
      }
      const phones = res.list.filter((p) => p.kind === 'phone' && p.name && (p.announcedYear || 0) >= MIN_YEAR && (!onlyFoldable || isFoldableName(p.name))).length;
      listDone++;
      emit({
        type: 'status', stage: 'discover',
        message: `${brand.name}: ${phones} güncel ${modelKindLabel}${res.source === 'live' ? ' (canlı)' : ' (önbellek)'}`,
        progress: { done: listDone, total: selectedBrands.length },
      });
    } catch (err) {
      stats.listErrors++;
      listDone++;
      emit({ type: 'warn', stage: 'discover', message: `${brand.name} listesi şu an alınamadı, diğer markalarla devam ediliyor.` });
      emit({ type: 'status', stage: 'discover', message: `${brand.name}: liste alınamadı`, progress: { done: listDone, total: selectedBrands.length } });
    }
  });

  /* 2) Aday havuzu ------------------------------------------------------ */
  const seen = new Set();
  const candidates = [];
  const byBrand = [];
  for (const l of lists) {
    if (!l) continue;
    let count = 0;
    for (const p of l.list) {
      if (p.kind !== 'phone' || !p.name || (p.announcedYear || 0) < MIN_YEAR) continue;
      if (onlyFoldable && !isFoldableName(p.name)) continue;
      if (seen.has(p.id)) continue;
      if (count >= MAX_PER_BRAND) break;
      seen.add(p.id);
      count++;
      candidates.push({ ...p, maker: l.brand.slug, makerName: l.brand.name });
    }
    byBrand.push({ slug: l.brand.slug, name: l.brand.name, count, source: l.source });
  }
  if (!candidates.length) {
    emit({ type: 'error', message: 'Hiçbir markadan model listesi alınamadı. İnternet bağlantını kontrol edip tekrar dene.' });
    emit({ type: 'done', summary: { ...stats, totalCandidates: 0, eligible: 0, elapsedMs: Date.now() - t0, hasMore: false, remaining: 0, partial: false } });
    return;
  }

  /* 3) Kayıtları sıraya al --------------------------------------------- */
  // Aynı modelin 4G sürümü de katalogda varsa 5G/4G ekli modeller yalnızca aynı eki taşıyan tekliflerle eşleşir
  const allNames = [];
  for (const l of lists) {
    if (!l) continue;
    for (const p of l.list) if (p.kind === 'phone' && p.name) allNames.push(p.name);
  }
  const nonConnBases = buildNonConnBaseSet(allNames);
  const strictFor = (phone) => hasConnSuffix(phone.name) && nonConnBases.has(modelBaseKey(phone.name));

  // Her aramada fiyatlar Akakçe'den canlı çekilir; teknik özellikler eksik veya
  // 14 günden eskiyse GSMArena'dan canlı çekilir, taze özellik kaydı hızlı skorlama için kullanılır.
  // JSON kayıtları ağ/rate-limit hatasında yedek kalır; taze bir fiyat kaydı doğrudan sonuç olmaz.
  const todo = [];
  for (const phone of candidates) {
    const entry = await store.getPhoneEntry(phone.id);
    const hint = Number(entry?.price?.bestPrice) || 0;
    let type = 1; // fiyat ipucu yok
    if (hint >= 1000) {
      const outOfBudget = (budgetMax && hint > budgetMax) || (budgetMin && hint < budgetMin);
      type = outOfBudget ? 2 : 0; // bütçeye yakın görünenleri önce canlı dene
    }
    todo.push({ phone, type, strictConn: strictFor(phone) });
  }

  const brandRank = new Map(BRANDS.map((b, i) => [b.slug, i]));
  // Fiyat ipucu olmayan 2019–2022 modelleri, yeni ipucusuz adaylardan önce dene;
  // ucuz segmentte eski modellerin bulunma ihtimali yüksektir.
  const legacyRank = (phone) => {
    const year = Number(phone?.announcedYear) || 0;
    return year >= MIN_YEAR && year < 2023 ? 0 : 1;
  };
  const compareTodo = (a, b) =>
    a.type - b.type
    || legacyRank(a.phone) - legacyRank(b.phone)
    || (brandRank.get(a.phone.maker) ?? 99) - (brandRank.get(b.phone.maker) ?? 99)
    || (b.phone.announcedTs || 0) - (a.phone.announcedTs || 0);
  todo.sort(compareTodo);
  const ordered = [];
  for (const type of [0, 1, 2]) {
    ordered.push(...interleaveTasksByBrand(todo.filter((t) => t.type === type)));
  }
  const liveTodo = ordered.slice(0, maxLive).map((t) => ({ ...t, started: false, done: false }));
  stats.skipped = Math.max(0, ordered.length - liveTodo.length);

  const session = {
    id: randomUUID(),
    createdAt: t0,
    updatedAt: Date.now(),
    t0,
    weights,
    budgetMin,
    budgetMax,
    onlyFoldable,
    mode: plan.mode,
    plan,
    maxLive,
    batchSize: initialBatch,
    brandCount: selectedBrands.length,
    allBrands: includeAllBrands && !anyBrandFilter,
    totalCandidates: candidates.length,
    stats,
    tasks: liveTodo,
    scannedCount: 0,
    itemsAll: [],
    active: false,
    stopRequested: false,
  };
  SCAN_SESSIONS.set(session.id, session);
  cleanupScanSessions();

  emit({
    type: 'candidates', total: candidates.length, byBrand, sessionId: session.id,
    mode: plan.mode, modeLabel: plan.label, maxLive, batchSize: initialBatch,
    message: `${candidates.length} güncel ${onlyFoldable ? 'katlanabilir telefon' : 'telefon'} adayı bulundu.`,
  });

  if (!session.tasks.length) {
    emit({ type: 'status', stage: 'enrich', message: 'Canlı taranacak model bulunamadı.', progress: { done: 0, total: 0 } });
    emit({ type: 'status', stage: 'score', message: '0 uygun model kriterlere göre puanlanıp sıralanıyor…' });
    const { scored, summary } = buildScanSummary(session, { remaining: 0, stopped: false, batchSize: initialBatch });
    emit({ type: 'results', items: scored, summary });
    emit({ type: 'done', summary });
    SCAN_SESSIONS.delete(session.id);
    return;
  }

  await runScanBatch(session, emit, initialBatch, { shouldCancel });
}

const DETAIL_SPECS_MAX_AGE = 3 * 24 * 60 * 60 * 1000; // detayda teknik özellikler en fazla 3 gün önbellekten

/** /api/phone/:id için tam detay nesnesi üretir; `live` true ise fiyat ve özellikleri internetten canlı çeker. */
export async function getPhoneDetail(id, { live = true } = {}) {
  const key = String(id);
  let entry = await store.getPhoneEntry(key);

  // Telefon kaydı hiç yoksa canlı/önbellek katalogdan model bilgisini bul (isim, URL, görsel)
  let model = null;
  if (!entry || !entry.url || !entry.maker) {
    try {
      const models = await listModels({ since: 2010 });
      model = models.find((m) => String(m.id) === key) || null;
    } catch { /* katalog okunamadıysa mevcut kayıtla devam */ }
  }
  if (!entry && model) {
    entry = {
      id: key,
      name: model.name,
      maker: model.maker,
      slug: model.url ? model.url.split('/').pop() : null,
      url: model.url,
      image: model.image,
      announced: model.announced || null,
      announcedTs: model.announcedEstimated ? 0 : model.announcedTs,
      brief: null,
    };
  }
  if (!entry) return null;

  if (model) {
    if (!entry.url && model.url) entry.url = model.url;
    if (!entry.maker && model.maker) entry.maker = model.maker;
    if (!entry.image && model.image) entry.image = model.image;
    if (!entry.name && model.name) entry.name = model.name;
  }

  const phoneForFetch = {
    id: key,
    name: entry.name || model?.name,
    maker: entry.maker || model?.maker,
    image: entry.image || model?.image,
    url: entry.url,
    slug: entry.slug || (entry.url ? entry.url.split('/').pop() : null),
    announced: entry.announced || (model?.announcedEstimated ? null : model?.announced),
    announcedTs: entry.announcedTs || (model?.announcedEstimated ? 0 : model?.announcedTs),
    brief: entry.brief || null,
  };

  const mergeMeta = (fresh) => {
    if (!fresh) return entry;
    const merged = { ...fresh };
    for (const k of ['url', 'maker', 'image', 'name', 'slug', 'announced', 'announcedTs', 'brief']) {
      if (!merged[k] && phoneForFetch[k]) merged[k] = phoneForFetch[k];
    }
    return merged;
  };

  if (live) {
    // Fiyatı her detay açılışında Akakçe'den canlı çek; ağ hatasında eski fiyat yedek kalır.
    try {
      await store.ensurePrice(phoneForFetch, { force: true });
      entry = mergeMeta(await store.getPhoneEntry(key));
    } catch (err) {
      console.error(`[detail] ${key} canlı fiyat alınamadı:`, err.message);
    }

    // Teknik özellikleri her detay açılışında GSMArena'dan (doğrudan ya da okuyucu yedeğiyle) canlı çek;
    // ağ/rate-limit hatasında diskteki son özellik kaydı yedek olarak kullanılır.
    if (entry.url && !store.specsMissedRecently(entry)) {
      try {
        const res = await store.ensureSpecs(phoneForFetch, { force: true, maxAge: DETAIL_SPECS_MAX_AGE });
        if (res?.entry) entry = mergeMeta(res.entry);
        if (res?.source === 'live') invalidatePhoneMeta(key);
      } catch (err) {
        console.error(`[detail] ${key} canlı özellikler alınamadı:`, err.message);
      }
    }
  }

  const brand = BRAND_BY_SLUG.get(entry.maker || model?.maker);
  const displayName = String(entry.specs?.name || model?.name || entry.name || '')
    .replace(/\s*-\s*Full\s+(?:phone|tablet|watch)\s+specifications\s*$/i, '')
    .trim();
  const announced = entry.announced || (model?.announcedEstimated ? (model?.announcedYear ? String(model.announcedYear) : null) : model?.announced) || null;
  const phone = {
    id: key, name: displayName, maker: entry.maker || model?.maker,
    image: entry.image || model?.image, url: entry.url || model?.url,
    announced, announcedTs: entry.announcedTs || (model?.announcedEstimated ? 0 : model?.announcedTs),
    brief: entry.brief || null,
  };
  const item = buildItem(phone, entry);
  const priceHistory = summarizePriceHistory(entry.priceHistory, {
    currentPrice: entry.price?.bestPrice ?? null,
    currentAt: entry.priceAt ?? entry.price?.fetchedAt ?? null,
  });
  return {
    id: item.id, name: item.name || displayName, maker: item.maker, makerName: brand?.name || item.maker,
    image: item.image, url: item.url, announced: item.announced,
    path: phonePath(item.id, item.name || displayName),
    price: entry.price ? {
      bestPrice: entry.price.bestPrice, offerCount: entry.price.offerCount, cheapest: entry.price.cheapest,
      variants: entry.price.variants || [], storageGB: entry.price.storageGB, ramGB: entry.price.ramGB,
      fetchedAt: entry.price.fetchedAt || entry.priceAt || null,
    } : null,
    priceHistory: { ...priceHistory, svg: renderPriceHistorySvg(priceHistory) },
    features: item.features,
    specs: {
      quick: entry.specs?.quick || {},
      sections: entry.specs?.sections || {},
      tests: entry.specs?.tests || null,
      priceText: entry.specs?.priceText || null,
      announced: entry.specs?.announced || null,
      status: entry.specs?.status || null,
    },
    sources: {
      gsmarena: entry.url || model?.url || null,
      akakce: entry.price?.cheapest?.url || null,
      specsAt: entry.specsAt || null,
      priceAt: entry.priceAt || null,
      liveSpecs: entry.specsVia || null,
    },
  };
}
