import { BRANDS, BRAND_BY_SLUG, MIN_YEAR, MAX_PER_BRAND, FETCH_CONCURRENCY, MAX_LIVE_ENRICH } from './config.js';
import * as store from './store.js';
import { deriveFeatures } from './features.js';
import { scorePool, resolveWeights, PROFILE_BY_KEY } from './scoring.js';
import { mapPool } from './http.js';
import { buildNonConnBaseSet, hasConnSuffix, modelBaseKey } from './akakce.js';
import { isFoldableName } from './foldables.js';
import { listModels, invalidatePhoneMeta } from './models.js';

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
  return {
    brands,
    min: min || 0,
    max: max || null,
    weights: resolveWeights(weights),
    profile: params.profile || null,
    foldable: foldableFlag === '1' || foldableFlag === 'true' || foldableFlag === 'yes' || foldableFlag === 'on',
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
 * Kriterlere göre internetten (GSMArena + Akakçe) canlı tarama yapar ve sonuçları olaylar hâlinde yayınlar.
 * Olaylar: status, warn, candidates, hit, scan, progress, results, error, done
 */
export async function recommend(criteria, emit = () => {}, options = {}) {
  const maxLive = Number.isFinite(options.maxLive) ? Math.max(0, options.maxLive) : MAX_LIVE_ENRICH;
  const t0 = Date.now();
  const weights = resolveWeights(criteria.weights);
  const budgetMin = Number(criteria.min) > 0 ? Number(criteria.min) : null;
  const budgetMax = Number(criteria.max) > 0 ? Number(criteria.max) : null;
  const onlyFoldable = !!criteria.foldable;
  const anyBrandFilter = !!(criteria.brands && criteria.brands.length);
  const selectedBrands = anyBrandFilter
    ? criteria.brands.map((s) => BRAND_BY_SLUG.get(s)).filter(Boolean)
    : BRANDS.filter((b) => b.core);

  const stats = {
    liveLists: 0, cachedLists: 0, listErrors: 0, priceLookups: 0, specsLookups: 0,
    liveHits: 0, cachedHits: 0, noPrice: 0, noSpecs: 0, outOfBudget: 0, belowBudget: 0, errors: 0, skipped: 0,
  };

  const brandLabel = anyBrandFilter
    ? selectedBrands.map((b) => b.name).join(', ')
    : 'tüm popüler markalar';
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
    emit({ type: 'done', summary: { ...stats, totalCandidates: 0, eligible: 0, elapsedMs: Date.now() - t0 } });
    return;
  }
  emit({ type: 'candidates', total: candidates.length, byBrand, message: `${candidates.length} güncel ${onlyFoldable ? 'katlanabilir telefon' : 'telefon'} adayı bulundu.` });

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
    todo.push({ phone, entry, type, strictConn: strictFor(phone) });
  }

  stats.cachedHits = 0;
  todo.sort((a, b) => a.type - b.type || (b.phone.announcedTs || 0) - (a.phone.announcedTs || 0));
  const liveTodo = todo.slice(0, maxLive);
  stats.skipped = Math.max(0, todo.length - liveTodo.length);

  emit({
    type: 'status', stage: 'enrich',
    message: liveTodo.length
      ? `${liveTodo.length} model için Akakçe fiyatları internetten canlı çekiliyor, GSMArena teknik özellikleri kontrol ediliyor…`
      : 'Canlı taranacak model bulunamadı.',
    progress: { done: 0, total: liveTodo.length },
  });

  /* 4) Canlı zenginleştirme --------------------------------------------- */
  const itemsAll = [];
  let done = 0;
  const total = liveTodo.length;
  const emitScan = (phone, status) => {
    done++;
    emit({ type: 'scan', done, total, id: String(phone.id), name: phone.name, maker: phone.maker, status });
  };

  let priceWarnCount = 0;
  let specWarnCount = 0;

  if (total > 0) {
    await mapPool(liveTodo, FETCH_CONCURRENCY, async (task) => {
      const phone = task.phone;
      let priceRes;
      try {
        priceRes = await store.ensurePrice(phone, { force: true, strictConn: !!task.strictConn });
        stats.priceLookups++;
      } catch (err) {
        stats.errors++;
        emitScan(phone, 'error');
        priceWarnCount++;
        if (priceWarnCount <= 2) emit({ type: 'warn', stage: 'enrich', message: `${phone.name}: Akakçe fiyatı alınamadı (${err.message}).` });
        else if (priceWarnCount === 3) emit({ type: 'warn', stage: 'enrich', message: 'Bazı modellerin fiyatları şu an kontrol edilemedi (Akakçe istek sınırı).' });
        return;
      }
      const price = priceRes.price;
      if (!price || !(price.bestPrice >= 1000)) {
        stats.noPrice++;
        emitScan(phone, 'no-price');
        return;
      }
      if (budgetMax && price.bestPrice > budgetMax) {
        stats.outOfBudget++;
        emitScan(phone, 'over-budget');
        return;
      }
      if (budgetMin && price.bestPrice < budgetMin) {
        stats.belowBudget++;
        emitScan(phone, 'below-budget');
        return;
      }
      // Fiyat yenilendikten sonra güncel kayda bak: özellikleri kısa süre önce alınamamışsa tekrar zorlama
      const currentEntry = await store.getPhoneEntry(phone.id);
      if (!store.specsFreshness(currentEntry) && store.specsMissedRecently(currentEntry)) {
        stats.noSpecs++;
        emitScan(phone, 'no-specs');
        return;
      }
      let specsRes;
      try {
        specsRes = await store.ensureSpecs(phone);
        stats.specsLookups++;
      } catch (err) {
        stats.errors++;
        emitScan(phone, 'error');
        specWarnCount++;
        if (specWarnCount <= 2) emit({ type: 'warn', stage: 'enrich', message: `${phone.name}: GSMArena detayı alınamadı (${err.message}).` });
        else if (specWarnCount === 3) emit({ type: 'warn', stage: 'enrich', message: 'Bazı modellerin teknik özellikleri şu an alınamadı (GSMArena istek sınırı).' });
        return;
      }
      const entry = specsRes.entry;
      if (!entry.price) entry.price = price;
      const item = buildItem(phone, entry);
      itemsAll.push(item);
      // Fiyat ağ hatası nedeniyle eski kayıttan geldiyse bunu sonuçta belirt
      const fromStale = priceRes.source === 'stale';
      const source = fromStale ? 'cache' : 'live';
      if (fromStale) stats.cachedHits++;
      else stats.liveHits++;
      emit({ type: 'hit', item: previewItem(item, source), source });
      emitScan(phone, 'hit');
    });
  }

  /* 5) Puanlama ---------------------------------------------------------- */
  emit({ type: 'status', stage: 'score', message: `${itemsAll.length} uygun model kriterlere göre puanlanıp sıralanıyor…` });
  const scored = scorePool(itemsAll, weights, { budgetMax });

  const summary = {
    totalCandidates: candidates.length,
    scannedLive: total,
    eligible: scored.length,
    fromCache: 0,
    foldable: onlyFoldable,
    ...stats,
    budget: { min: budgetMin, max: budgetMax },
    weights,
    elapsedMs: Date.now() - t0,
    timestamp: Date.now(),
  };
  emit({ type: 'results', items: scored, summary });
  emit({ type: 'done', summary });
}

const DETAIL_SPECS_MAX_AGE = 3 * 24 * 60 * 60 * 1000; // detayda teknik özellikler en fazla 3 gün önbellekten

/** /api/phone/:id için tam detay nesnesi üretir; fiyat ve özellikleri internetten canlı çeker. */
export async function getPhoneDetail(id) {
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
  return {
    id: item.id, name: item.name || displayName, maker: item.maker, makerName: brand?.name || item.maker,
    image: item.image, url: item.url, announced: item.announced,
    price: entry.price ? {
      bestPrice: entry.price.bestPrice, offerCount: entry.price.offerCount, cheapest: entry.price.cheapest,
      variants: entry.price.variants || [], storageGB: entry.price.storageGB, ramGB: entry.price.ramGB,
      fetchedAt: entry.price.fetchedAt || entry.priceAt || null,
    } : null,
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
