/* ==========================================================================
   En İyi Tel — sonuç sayfası başlatma, kriter çubuğu ve olay bağlamaları
   ========================================================================== */
import { $, $$, esc, icon, fmtWeight } from './util.js';
import { state } from './state.js';
import { criteriaBudgetText, buildEditUrl, buildResultsUrl, buildResultsQuery, parseCriteriaFromUrl } from './navigation.js';
import { prioName } from './form-ui.js';
import { renderList, syncCompareButtons, updateCompareBar, openCompareModal } from './render.js';
import { startSearch, continueScan, stopScan } from './scan.js';
import { initAiResults } from './ai.js';

/** Sonuç sayfasının üstündeki "aranan kriterler" çubuğu + düzenleme bağlantıları. */
export function renderCriteriaBar(c) {
  const wrap = $('#criteria-chips');
  if (!wrap) return;
  const chips = [];
  chips.push(`<span class="crit-chip">${icon('tag')} Bütçe: <b>${esc(criteriaBudgetText(c))}</b></span>`);
  if (c.foldable) chips.push(`<span class="crit-chip">${icon('display')} Model: <b>Katlanabilir</b></span>`);
  const brandTxt = c.brands.length
    ? (c.brands.length <= 3 ? c.brands.map((s) => state.brands.find((b) => b.slug === s)?.name || s).join(', ') : `${c.brands.length} marka`)
    : c.allBrands ? 'Tüm markalar' : c.foldable ? 'Tüm katlanabilir markalar' : 'Tüm popüler markalar';
  chips.push(`<span class="crit-chip">${icon('display')} Marka: <b>${esc(brandTxt)}</b></span>`);
  chips.push(`<span class="crit-chip">${icon('balance')} Profil: <b>${esc(c.profileName)}</b></span>`);
  const entries = Object.entries(c.weights).filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]);
  for (const [key, w] of entries.slice(0, 4)) {
    chips.push(`<span class="crit-chip weight"><b>${esc(prioName(key))}</b> %${fmtWeight(w)}</span>`);
  }
  if (entries.length > 4) chips.push(`<span class="crit-chip more">+${entries.length - 4} öncelik daha</span>`);
  wrap.innerHTML = chips.join('');
  renderModeSwitch(c);
  const edit = $('#edit-search-btn');
  if (edit) edit.href = buildEditUrl(c);
  const fresh = $('#new-search-btn');
  if (fresh) fresh.href = c.foldable ? 'katlanabilir.html#bul' : 'index.html#bul';
  const ask = $('#ask-assistant-btn');
  if (ask) {
    const query = buildResultsQuery(c) + (c.profileName ? `&profileName=${encodeURIComponent(c.profileName)}` : '');
    ask.href = `/asistan.html?${query}`;
  }
  if (c.foldable) {
    $$('#site-nav a').forEach((a) => {
      const on = a.getAttribute('href') === 'katlanabilir.html';
      a.classList.toggle('active', on);
      if (on) a.setAttribute('aria-current', 'page');
      else a.removeAttribute('aria-current');
    });
  }
  document.title = (c.foldable ? 'Katlanabilir Telefon Sonuçları' : 'Sonuçlar') + ' · En İyi Tel';
}

/** Tarama genişliği geçişi: hızlı / dengeli / geniş modu aynı kriterlerle yeniden başlatır. */
function renderModeSwitch(c) {
  const box = $('#criteria-modes');
  if (!box) return;
  const modes = [
    { key: 'hizli', label: 'Hızlı' },
    { key: 'dengeli', label: 'Dengeli' },
    { key: 'genis', label: 'Geniş' },
  ];
  const current = c.mode || 'dengeli';
  box.innerHTML = modes.map((m) => `<button type="button" class="mode-pill ${m.key === current ? 'active' : ''}" data-rescan-mode="${m.key}" aria-pressed="${m.key === current}">${m.label}</button>`).join('');
}

export function bindResultsEvents() {
  $('#sort-select')?.addEventListener('change', (e) => {
    state.sort = e.target.value;
    renderList();
  });
  $('#empty-widen')?.addEventListener('click', () => {
    const c = state.lastCriteria || {};
    const suggestion = state.summary?.budgetSuggestion;
    const next = suggestion?.params
      ? { ...c, ...suggestion.params }
      : { ...c, min: 0, max: c.max ? Math.ceil((c.max * 1.25) / 1000) * 1000 : null };
    location.href = buildResultsUrl(next);
  });
  $('#empty-clear')?.addEventListener('click', () => {
    const c = state.lastCriteria || {};
    location.href = buildResultsUrl({ ...c, brands: [] });
  });
  $('#criteria-modes')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-rescan-mode]');
    if (!btn || state.scanning) return;
    const c = state.lastCriteria || parseCriteriaFromUrl();
    location.href = buildResultsUrl({ ...c, mode: btn.dataset.rescanMode });
  });
  $('#compare-open')?.addEventListener('click', openCompareModal);
  $('#compare-clear')?.addEventListener('click', () => {
    state.compare.clear();
    syncCompareButtons();
    updateCompareBar();
  });
  $('#scan-retry-btn')?.addEventListener('click', () => {
    if (state.scanning) return;
    startSearch(state.lastCriteria || parseCriteriaFromUrl());
  });
  $('#scan-stop')?.addEventListener('click', stopScan);
  $('#scan-more-btn')?.addEventListener('click', () => {
    if (state.scanning) return;
    continueScan();
  });
}

export function initResults() {
  const criteria = parseCriteriaFromUrl();
  state.lastCriteria = criteria;
  state.weights = { ...criteria.weights };
  renderCriteriaBar(criteria);
  bindResultsEvents();
  initAiResults();
  startSearch(criteria);
}
