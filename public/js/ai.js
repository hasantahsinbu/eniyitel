/* ==========================================================================
   En İyi Tel — yapay zekâ arama ve yorum arayüzü
   ========================================================================== */
import { $, esc, icon, tl, fmtWeight, scrollToEl, toast, sameWeights, EQUAL_WEIGHTS } from './util.js';
import { state } from './state.js';
import { postAi, loadDetail } from './api.js';
import {
  syncBudgetInputs, renderBrands, renderProfiles, renderPriorities, cleanWeights, prioName,
} from './form-ui.js';
import { criteriaBudgetText, goToResultsFromForm } from './navigation.js';

const compactObj = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== null && v !== ''));

export function aiCriteriaPayload(c) {
  const criteria = c || {};
  const weights = criteria.weights && Object.keys(criteria.weights).length ? criteria.weights : cleanWeights();
  const matched = state.profiles.find((p) => sameWeights(p.weights, weights));
  const profileName = criteria.profileName || matched?.name || state.profiles.find((p) => p.key === criteria.p)?.name || 'Özel seçim';
  return {
    min: criteria.min || 0,
    max: criteria.max ?? null,
    foldable: !!criteria.foldable,
    brands: Array.isArray(criteria.brands) ? criteria.brands : [],
    weights,
    profileName,
  };
}

export function aiPhoneContextFromItem(it) {
  const hl = (label) => (it.highlights || []).find((h) => h.label === label)?.value || '';
  const raw = it.raw || {};
  const features = compactObj({
    chipset: raw.chipset?.label || hl('İşlemci'),
    display: raw.display?.raw || hl('Ekran'),
    camera: raw.camera?.summary || hl('Kamera'),
    battery: hl('Batarya'),
    software: hl('Yazılım'),
    water: hl('Dayanıklılık') && !/Belirtilmemiş/i.test(hl('Dayanıklılık')) ? hl('Dayanıklılık') : '',
    weightG: Number.isFinite(Number(raw.weightG)) ? Number(raw.weightG) : undefined,
    updatesYears: Number.isFinite(Number(raw.updatesYears)) ? Number(raw.updatesYears) : undefined,
  });
  return {
    id: String(it.id),
    name: it.name,
    price: it.price?.bestPrice ?? null,
    announced: it.announced || null,
    match: it.match,
    features,
    highlights: (it.highlights || []).slice(0, 8).map((h) => ({ label: h.label, value: h.value })),
    reasons: it.reasons || [],
    cautions: it.cautions || [],
    scores: it.scores || {},
  };
}

export function aiPhoneContextFromDetail(it, detail) {
  const f = detail?.features || {};
  const hl = (label) => (it?.highlights || []).find((h) => h.label === label)?.value || '';
  const features = compactObj({
    chipset: f.chipset?.label || hl('İşlemci'),
    display: f.display?.chip || hl('Ekran'),
    battery: f.battery?.summary || hl('Batarya'),
    camera: f.camera?.summary || hl('Kamera'),
    video: f.camera?.videoLabel || '',
    software: f.software?.summary || hl('Yazılım'),
    water: f.water?.ip || '',
    weightG: f.body?.weightG ?? undefined,
    has5g: f.has5g,
    hasNfc: f.hasNfc,
    hasOis: f.camera?.hasOis,
    hasTele: f.camera?.hasTele,
    updatesYears: f.software?.updatesYears ?? undefined,
  });
  return {
    id: String(detail?.id || it?.id),
    name: detail?.name || it?.name || 'Telefon',
    price: detail?.price?.bestPrice ?? it?.price?.bestPrice ?? null,
    announced: detail?.announced || it?.announced || null,
    match: it?.match,
    features,
    highlights: (it?.highlights || []).slice(0, 8).map((h) => ({ label: h.label, value: h.value })),
    reasons: it?.reasons || [],
    cautions: it?.cautions || [],
    scores: it?.scores || {},
  };
}

export function showAiStatus(text, kind = 'loading', showFallback = false) {
  const status = $('#ai-search-status');
  if (!status) return;
  status.classList.remove('hidden', 'loading', 'error', 'warn', 'ok');
  status.classList.add(kind);
  const ic = kind === 'error' || kind === 'warn' ? 'warn' : kind === 'ok' ? 'check' : 'spark';
  status.innerHTML = `<span class="ai-status-ic">${kind === 'loading' ? '<span class="ai-spinner"></span>' : icon(ic)}</span><span>${esc(text)}</span>${showFallback ? '<button type="button" class="link-btn" data-ai-goto-form>Normal aramaya git</button>' : ''}`;
}

/** AI'nin anladığı kriterleri mevcut forma işler (bütçe, marka, ağırlık, profil). */
export function applyAiCriteria(criteria, interpretation) {
  const c = criteria || {};
  state.min = Number(c.min) > 0 ? Number(c.min) : 0;
  state.max = c.max != null && Number(c.max) > 0 ? Number(c.max) : null;
  if (state.min && state.max && state.min > state.max) [state.min, state.max] = [state.max, state.min];
  state.selectedBrands = new Set(Array.isArray(c.brands) ? c.brands.filter((slug) => state.brands.some((b) => b.slug === slug)) : []);
  const weights = {};
  for (const p of state.priorities) {
    const n = Number(c.weights?.[p.key]);
    if (Number.isFinite(n) && n > 0) weights[p.key] = Math.min(100, n);
  }
  state.weights = Object.keys(weights).length ? weights : { ...EQUAL_WEIGHTS };
  state.track = { lastKey: null, runKey: null, runDonor: null };
  state.manual = new Set();
  const matched = state.profiles.find((p) => sameWeights(p.weights, state.weights));
  state.lastProfileKey = matched?.key || (state.profiles.some((p) => p.key === c.profile) ? c.profile : 'balanced');
  syncBudgetInputs();
  renderBrands();
  renderProfiles();
  renderPriorities();
  state.aiParse = { criteria: c, interpretation: interpretation || '' };
}

export function renderAiPreview(criteria, interpretation, data) {
  const preview = $('#ai-search-preview');
  if (!preview) return;
  const c = criteria || {};
  const budget = criteriaBudgetText(c);
  const brandTxt = c.brands?.length
    ? c.brands.map((slug) => state.brands.find((b) => b.slug === slug)?.name || slug).join(', ')
    : (c.foldable ? 'Tüm katlanabilir markalar' : 'Fark etmez');
  const matched = state.profiles.find((p) => sameWeights(p.weights, c.weights));
  const profileTxt = matched?.name || 'Özel seçim';
  const active = Object.entries(c.weights || {}).filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]);
  const chips = [
    `<span class="crit-chip">${icon('tag')} Bütçe: <b>${esc(budget)}</b></span>`,
    ...(c.foldable ? [`<span class="crit-chip">${icon('display')} Model: <b>Katlanabilir</b></span>`] : []),
    `<span class="crit-chip">${icon('display')} Marka: <b>${esc(brandTxt)}</b></span>`,
    `<span class="crit-chip">${icon('balance')} Profil: <b>${esc(profileTxt)}</b></span>`,
    ...active.slice(0, 4).map(([key, w]) => `<span class="crit-chip weight"><b>${esc(prioName(key))}</b> %${fmtWeight(w)}</span>`),
  ];
  if (active.length > 4) chips.push(`<span class="crit-chip more">+${active.length - 4} öncelik daha</span>`);
  preview.innerHTML = `<div class="ai-preview-top">
      <span class="ai-preview-label">${icon('check')} Anladığım istek</span>
      ${data?.source === 'cache' ? '<span class="ai-cache-tag">önbellekten</span>' : ''}
    </div>
    <p class="ai-preview-interpretation">${esc(interpretation || 'Kriterler forma işlendi.')}</p>
    <div class="criteria-chips">${chips.join('')}</div>
    <div class="ai-preview-actions">
      <button type="button" class="btn-primary btn-sm" id="ai-go-results">Sonuçları Göster ${icon('arrow')}</button>
      <button type="button" class="btn-ghost btn-sm" id="ai-edit-form">Formda Düzenle</button>
      <button type="button" class="link-btn" id="ai-dismiss">Vazgeç</button>
    </div>
    <p class="ai-preview-note">Kriterler aşağıdaki forma işlendi; bütçe, marka ve öncelikleri oradan da değiştirebilirsin. Sonuçlar canlı GSMArena + Akakçe verileriyle hesaplanır.</p>`;
  preview.classList.remove('hidden');
}

export function initAiSearch() {
  const card = $('#ai-search-card');
  if (!card) return;
  if (!state.aiStatus?.enabled) {
    card.classList.add('hidden');
    return;
  }
  card.classList.remove('hidden');
  const form = $('#ai-search-form');
  const input = $('#ai-search-input');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    requestAiParse();
  });
  $('#ai-examples')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ai-example]');
    if (!btn || !input) return;
    input.value = btn.dataset.aiExample || '';
    input.focus();
    requestAiParse();
  });
  $('#ai-search-preview')?.addEventListener('click', (e) => {
    if (e.target.closest('#ai-go-results')) {
      goToResultsFromForm();
    } else if (e.target.closest('#ai-edit-form')) {
      scrollToEl($('#bul'));
      toast('Kriterler forma işlendi; buradan düzenleyebilirsin.');
    } else if (e.target.closest('#ai-dismiss')) {
      state.aiParse = null;
      $('#ai-search-preview')?.classList.add('hidden');
    }
  });
  $('#ai-search-status')?.addEventListener('click', (e) => {
    if (e.target.closest('[data-ai-goto-form]')) {
      scrollToEl($('#bul'));
      $('#budget-min')?.focus();
    }
  });
}

export async function requestAiParse() {
  if (state.aiParseBusy) return;
  const input = $('#ai-search-input');
  const query = String(input?.value || '').replace(/\s+/g, ' ').trim();
  if (!query) {
    showAiStatus('Bir cümle yazıp tekrar dene; örneğin “40 bin liraya kadar kamerası iyi bir telefon”.', 'warn');
    input?.focus();
    return;
  }
  state.aiParseBusy = true;
  const submit = $('#ai-search-submit');
  const preview = $('#ai-search-preview');
  if (submit) submit.disabled = true;
  preview?.classList.add('hidden');
  showAiStatus('İsteğin anlaşılıyor… Ücretsiz AI modeli yanıt veriyor, birkaç saniye sürebilir.', 'loading');
  try {
    const data = await postAi('/api/ai/parse', { query });
    const criteria = data.criteria || {};
    applyAiCriteria(criteria, data.interpretation || '');
    $('#ai-search-status')?.classList.add('hidden');
    renderAiPreview(criteria, data.interpretation || '', data);
  } catch (err) {
    console.error(err);
    preview?.classList.add('hidden');
    showAiStatus((err.message || 'Yapay zekâ isteği şu an yanıt veremedi.') + ' Normal arama formu aşağıda kullanılabilir.', 'error', true);
  } finally {
    state.aiParseBusy = false;
    if (submit) submit.disabled = false;
  }
}

/* ------------------------------ sonuç: AI yorumu ------------------------------ */
export function initAiResults() {
  const btn = $('#ai-explain-btn');
  btn?.addEventListener('click', requestTopExplain);
  if (!state.aiStatus?.enabled) $('#ai-explain-panel')?.classList.add('hidden');
}

export function resetAiExplainPanel() {
  state.aiTopBusy = false;
  const panel = $('#ai-explain-panel');
  const body = $('#ai-explain-body');
  const note = $('#ai-explain-note');
  const btn = $('#ai-explain-btn');
  const label = btn?.querySelector('.btn-label');
  if (body) {
    body.classList.add('hidden');
    body.innerHTML = '';
  }
  note?.classList.add('hidden');
  if (btn) btn.disabled = false;
  if (label) label.textContent = 'Yorumu Oluştur';
  panel?.classList.add('hidden');
}

function aiSummaryHtml(s, phoneMap) {
  const p = phoneMap.get(String(s.id));
  const name = p?.name || s.id;
  const pros = Array.isArray(s.pros) && s.pros.length
    ? `<div class="ai-sum-list ai-pros"><span>Artılar</span><ul>${s.pros.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`
    : '';
  const cons = Array.isArray(s.cons) && s.cons.length
    ? `<div class="ai-sum-list ai-cons"><span>Dikkat</span><ul>${s.cons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`
    : '';
  return `<article class="ai-sum-card">
    <div class="ai-sum-head">
      <b>${esc(name)}</b>
      ${p?.price ? `<span class="ai-sum-price">${tl(p.price)}</span>` : ''}
    </div>
    <p class="ai-sum-text">${esc(s.summary)}</p>
    ${pros}${cons}
  </article>`;
}

export async function requestTopExplain() {
  if (!state.aiStatus?.enabled || state.aiTopBusy) return;
  const top = [...state.items].sort((a, b) => a.rank - b.rank).slice(0, 3);
  if (!top.length) return;
  const btn = $('#ai-explain-btn');
  const body = $('#ai-explain-body');
  const note = $('#ai-explain-note');
  const label = btn?.querySelector('.btn-label');
  state.aiTopBusy = true;
  if (btn) btn.disabled = true;
  if (label) label.textContent = 'Yorum hazırlanıyor…';
  body?.classList.remove('hidden');
  note?.classList.add('hidden');
  if (body) body.innerHTML = '<div class="ai-explain-loading"><span class="ai-spinner"></span><span>Ücretsiz AI modeli yanıt hazırlıyor…</span></div>';
  try {
    const data = await postAi('/api/ai/explain', {
      phones: top.map(aiPhoneContextFromItem),
      criteria: aiCriteriaPayload(state.lastCriteria),
    });
    const phoneMap = new Map(top.map((it) => [String(it.id), { name: it.name, price: it.price?.bestPrice }]));
    if (body) body.innerHTML = `<div class="ai-sum-grid">${(data.summaries || []).map((s) => aiSummaryHtml(s, phoneMap)).join('')}</div>`;
    if (note) {
      note.textContent = `AI yorumu${data.model ? ' · ' + data.model : ''}${data.source === 'cache' ? ' · önbellekten' : ''}. Yalnızca bu sayfadaki puanlar ve kaynak veriler kullanıldı; teknik özellikler GSMArena, fiyatlar Akakçe kaynaklıdır.`;
      note.classList.remove('hidden');
    }
    if (label) label.textContent = 'Yeniden Oluştur';
  } catch (err) {
    console.error(err);
    if (body) body.innerHTML = `<div class="ai-error">${icon('warn')}<span>${esc(err.message || 'AI yorumu şu an oluşturulamadı. Normal sonuçlar etkilenmedi.')}</span></div>`;
    if (label) label.textContent = 'Tekrar Dene';
  } finally {
    state.aiTopBusy = false;
    if (btn) btn.disabled = false;
  }
}

export async function requestDetailExplain(id, btn) {
  if (!state.aiStatus?.enabled) return;
  id = String(id || '');
  const box = document.querySelector(`[data-ai-detail-result="${id}"]`);
  if (!box || box.dataset.busy === '1') return;
  box.dataset.busy = '1';
  const label = btn?.querySelector('span');
  if (btn) btn.disabled = true;
  if (label) label.textContent = 'Yorum hazırlanıyor…';
  box.innerHTML = '<div class="ai-explain-loading"><span class="ai-spinner"></span><span>Ücretsiz AI modeli yanıt hazırlıyor…</span></div>';
  try {
    const item = state.items.find((x) => String(x.id) === id) || state.compare.get(id) || null;
    let detail = null;
    try { detail = await loadDetail(id); } catch { /* detay önbelleği yoksa elimizdeki bağlamla devam et */ }
    const phone = aiPhoneContextFromDetail(item, detail);
    const data = await postAi('/api/ai/explain', {
      phones: [phone],
      criteria: aiCriteriaPayload(state.lastCriteria),
    });
    const phoneMap = new Map([[String(id), { name: detail?.name || item?.name || id, price: detail?.price?.bestPrice ?? item?.price?.bestPrice }]]);
    box.innerHTML = `<div class="ai-sum-grid single">${(data.summaries || []).map((s) => aiSummaryHtml(s, phoneMap)).join('')}</div>
      <p class="ai-source-note">AI yorumu${data.model ? ' · ' + data.model : ''}. GSMArena/Akakçe verileri ve puanlara dayanır; satın almadan önce özellikleri doğrula.</p>`;
  } catch (err) {
    console.error(err);
    box.innerHTML = `<div class="ai-error">${icon('warn')}<span>${esc(err.message || 'AI yorumu alınamadı.')}</span></div>`;
  } finally {
    delete box.dataset.busy;
    if (btn) btn.disabled = false;
    if (label) label.textContent = 'Bu telefon için yorum al';
  }
}
