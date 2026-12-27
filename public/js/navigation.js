/* ==========================================================================
   En İyi Tel — arama kriterleri, URL üretimi ve sayfa yönlendirme
   ========================================================================== */
import { $, toast, tl, numParam, sameWeights } from './util.js';
import { state, PAGE } from './state.js';
import { activeProfileKey, cleanWeights } from './form-ui.js';

/** Formu doğrular, kriterleri URL parametrelerine çevirip sonuçlar sayfasına (sonuclar.html) gider. */
export function goToResultsFromForm(ev) {
  if (ev) ev.preventDefault();
  let min = state.min || 0;
  let max = state.max || null;
  if (max != null && min > max) [min, max] = [max, min];
  if (max != null && max < 1000) {
    toast('En çok bütçe en az 1.000 ₺ olmalı.');
    $('#budget-max')?.focus();
    return;
  }
  const criteria = {
    min, max,
    brands: [...state.selectedBrands],
    weights: cleanWeights(),
    p: activeProfileKey() || state.lastProfileKey,
    foldable: PAGE === 'foldable' || !!state.aiParse?.criteria?.foldable,
    mode: state.scanMode || 'dengeli',
    allBrands: !state.selectedBrands.size && !!state.allBrands,
  };
  const live = new URLSearchParams(location.search).get('live');
  if (live != null && live !== '') criteria.live = live;
  location.href = buildResultsUrl(criteria);
}

/** Kriterleri sonuç sayfasının URL parametrelerine çevirir: brands, min, max, w (yüzdeler), p, mode, allBrands, live. */
export function buildResultsQuery(criteria) {
  const params = new URLSearchParams();
  if (criteria.brands && criteria.brands.length) params.set('brands', criteria.brands.join(','));
  if (criteria.min > 0) params.set('min', String(criteria.min));
  if (criteria.max != null) params.set('max', String(criteria.max));
  params.set('w', JSON.stringify(criteria.weights));
  if (criteria.p) params.set('p', criteria.p);
  if (criteria.foldable) params.set('foldable', '1');
  if (criteria.mode && criteria.mode !== 'dengeli') params.set('mode', criteria.mode);
  if (criteria.allBrands && !(criteria.brands && criteria.brands.length)) params.set('allBrands', '1');
  if (criteria.live != null && criteria.live !== '') params.set('live', String(criteria.live));
  return params.toString();
}

export function buildResultsUrl(criteria) {
  return 'sonuclar.html?' + buildResultsQuery(criteria);
}

export function buildEditUrl(criteria) {
  return (criteria.foldable ? 'katlanabilir.html?' : 'index.html?') + buildResultsQuery(criteria) + '#bul';
}

export function criteriaBudgetText(c) {
  if (c.max == null) return c.min ? `${tl(c.min)} ve üzeri` : 'Sınır yok';
  return c.min ? `${tl(c.min)} – ${tl(c.max)}` : `${tl(c.max)}’ye kadar`;
}

export function parseCriteriaFromUrl() {
  const params = new URLSearchParams(location.search);
  const brandSlugs = String(params.get('brands') || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
  const brands = brandSlugs.filter((slug) => state.brands.some((b) => b.slug === slug));
  let min = numParam(params.get('min')) || 0;
  let max = numParam(params.get('max'));
  if (min && max && min > max) [min, max] = [max, min];
  const live = params.get('live');
  const foldableFlag = String(params.get('foldable') || '').toLowerCase();
  const foldable = foldableFlag === '1' || foldableFlag === 'true';
  const rawMode = String(params.get('mode') || '').trim().toLowerCase();
  const mode = ['hizli', 'hızlı', 'fast'].includes(rawMode) ? 'hizli'
    : ['genis', 'geniş', 'wide', 'full'].includes(rawMode) ? 'genis' : 'dengeli';
  const allBrandsFlag = String(params.get('allBrands') || '').toLowerCase();
  const allBrands = ['1', 'true', 'yes', 'on'].includes(allBrandsFlag);

  let weights = {};
  if (params.get('w')) {
    try {
      const raw = JSON.parse(params.get('w'));
      for (const p of state.priorities) {
        const n = Number(raw?.[p.key]);
        if (Number.isFinite(n) && n > 0) weights[p.key] = Math.min(100, n);
      }
    } catch { weights = {}; }
  }
  if (!Object.keys(weights).length) {
    const prof = state.profiles.find((x) => x.key === params.get('p')) || state.profiles.find((x) => x.key === 'balanced') || state.profiles[0];
    if (prof) weights = { ...prof.weights };
  }
  if (!Object.keys(weights).length) weights = { ...state.weights };

  const matched = state.profiles.find((x) => sameWeights(x.weights, weights)) || null;
  return {
    brands, min, max, weights, live, foldable, mode, allBrands,
    p: matched?.key || params.get('p') || null,
    profileName: matched ? matched.name : 'Özel seçim',
    custom: !matched,
  };
}
