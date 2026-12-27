/* ==========================================================================
   En İyi Tel — ana sayfa / katlanabilir arama formu başlatma ve olaylar
   ========================================================================== */
import { $, fmtNum, numParam } from './util.js';
import { state } from './state.js';
import {
  renderHeroStats, renderSourceStats, renderBudgetPresets, syncBudgetInputs, highlightBudgetPreset,
  updateBudgetNote, renderBrands, renderProfiles, applyProfile, equalizePriorities, renderPriorities,
  togglePriorityOn, togglePriorityOff, stepPriority, changePriorityTo,
} from './form-ui.js';
import { goToResultsFromForm } from './navigation.js';
import { initAiSearch } from './ai.js';

export function initHome() {
  // "Aramayı Değiştir" ile dönüldüyse kriterleri URL'den geri yükle
  restoreCriteriaFromUrl();

  renderHeroStats(state.meta?.stats);
  renderSourceStats(state.meta, state.meta?.stats);
  renderBudgetPresets();
  syncBudgetInputs();
  renderBrands();
  renderProfiles();
  renderPriorities(); // satırları çizer + profil kartlarını ve özeti eşitler
  renderScanModeUI();
  bindHomeEvents();
  initAiSearch();
}

/** Tarama genişliği kartlarını ve popüler olmayan markalar anahtarını durumla eşitler. */
function renderScanModeUI() {
  const grid = $('#scan-mode-grid');
  if (grid) {
    for (const card of grid.querySelectorAll('[data-scan-mode]')) {
      const on = card.dataset.scanMode === state.scanMode;
      card.classList.toggle('active', on);
      card.setAttribute('aria-checked', String(on));
    }
  }
  const nonPopular = $('#include-nonpopular');
  if (nonPopular) nonPopular.checked = !!state.allBrands;
}

function restoreCriteriaFromUrl() {
  const params = new URLSearchParams(location.search);
  if (![...params.keys()].length) return;
  if (params.has('min') || params.has('max')) {
    state.min = numParam(params.get('min')) || 0;
    state.max = numParam(params.get('max'));
  }
  if (params.has('brands')) {
    state.selectedBrands.clear();
    for (const slug of String(params.get('brands')).split(',').map((s) => s.trim().toLowerCase())) {
      if (state.brands.some((b) => b.slug === slug)) state.selectedBrands.add(slug);
    }
  }
  if (params.has('w')) {
    try {
      const raw = JSON.parse(params.get('w'));
      const clean = {};
      for (const p of state.priorities) {
        const n = Number(raw?.[p.key]);
        if (Number.isFinite(n) && n > 0) clean[p.key] = Math.min(100, n);
      }
      if (Object.keys(clean).length) {
        state.weights = clean;
        state.track = { lastKey: null, runKey: null, runDonor: null };
        state.manual = new Set();
      }
    } catch { /* geçersiz w: varsayılan kalır */ }
  }
  const p = params.get('p');
  if (p && state.profiles.some((x) => x.key === p)) state.lastProfileKey = p;
  const mode = String(params.get('mode') || '').trim().toLowerCase();
  if (['hizli', 'hızlı', 'genis', 'geniş', 'dengeli'].includes(mode)) {
    state.scanMode = ['hizli', 'hızlı'].includes(mode) ? 'hizli' : ['genis', 'geniş'].includes(mode) ? 'genis' : 'dengeli';
  }
  const allBrands = String(params.get('allBrands') || '').toLowerCase();
  if (allBrands) state.allBrands = ['1', 'true', 'yes', 'on'].includes(allBrands);
}

function bindHomeEvents() {
  $('#finder-form').addEventListener('submit', goToResultsFromForm);

  // Bütçe
  $('#budget-presets').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-preset]');
    if (!btn) return;
    const p = state.presets.find((x) => x.key === btn.dataset.preset);
    if (!p) return;
    state.min = p.min || 0;
    state.max = p.max || null;
    syncBudgetInputs();
  });
  for (const [id, key] of [['#budget-min', 'min'], ['#budget-max', 'max']]) {
    const el = $(id);
    el.addEventListener('input', () => {
      const digits = el.value.replace(/[^\d]/g, '').slice(0, 9);
      const num = digits ? Number(digits) : null;
      if (key === 'min') state.min = num || 0;
      else state.max = num;
      el.value = num ? fmtNum(num) : '';
      highlightBudgetPreset();
      updateBudgetNote();
    });
    el.addEventListener('focus', () => el.select());
  }

  // Markalar
  $('#brand-chips').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-brand]');
    if (!btn) return;
    const slug = btn.dataset.brand;
    if (!slug) state.selectedBrands.clear();
    else if (state.selectedBrands.has(slug)) state.selectedBrands.delete(slug);
    else state.selectedBrands.add(slug);
    renderBrands();
  });
  $('#brands-toggle').addEventListener('click', () => {
    state.showAllBrands = !state.showAllBrands;
    renderBrands();
  });

  // Popüler olmayan markaları da tara
  $('#include-nonpopular')?.addEventListener('change', (e) => {
    state.allBrands = !!e.target.checked;
  });

  // Tarama genişliği
  $('#scan-mode-grid')?.addEventListener('click', (e) => {
    const card = e.target.closest('[data-scan-mode]');
    if (!card) return;
    state.scanMode = card.dataset.scanMode;
    renderScanModeUI();
  });

  // Profiller
  $('#profile-grid').addEventListener('click', (e) => {
    const card = e.target.closest('[data-profile]');
    if (card) applyProfile(card.dataset.profile);
  });

  // Öncelikler: ekle/çıkar ve −/+ düğmeleri
  $('#priority-grid').addEventListener('click', (e) => {
    const row = e.target.closest('.prio-row');
    const actEl = e.target.closest('[data-act]');
    if (!row || !actEl) return;
    const key = row.dataset.priority;
    const act = actEl.dataset.act;
    if (act === 'toggle') {
      if ((state.weights[key] || 0) > 0) togglePriorityOff(key);
      else togglePriorityOn(key);
      return;
    }
    if (act === 'dec' || act === 'inc') {
      stepPriority(key, act === 'inc' ? 5 : -5);
    }
  });
  // Öncelikler: yüzde kutusu ve kaydırıcı (yazarken odak kaybolmasın diye yerinde güncelleme)
  $('#priority-grid').addEventListener('input', (e) => {
    const row = e.target.closest('.prio-row');
    const actEl = e.target.closest('[data-act]');
    if (!row || !actEl) return;
    const key = row.dataset.priority;
    if (actEl.dataset.act === 'input') {
      const raw = String(actEl.value).trim();
      const num = Number(raw);
      // Yazarken geçici boşluk veya 0: bekle; kutudan çıkınca (change) boş/0 ise öncelik kapatılır
      if (raw === '' || !Number.isFinite(num) || num <= 0) return;
      changePriorityTo(key, num, { typed: true }); // elle yazılan değer sabitlenir
    } else if (actEl.dataset.act === 'range') {
      changePriorityTo(key, actEl.value, { typed: false });
    }
  });
  // Öncelikler: yüzde kutusundan çıkınca boş/0 ise önceliği kapat, değilse yuvarla
  $('#priority-grid').addEventListener('change', (e) => {
    const input = e.target.closest('input[data-act="input"]');
    if (!input) return;
    const row = input.closest('.prio-row');
    const key = row?.dataset.priority;
    if (!key) return;
    const raw = String(input.value).trim();
    const v = Number(raw);
    if (raw === '' || !Number.isFinite(v) || v <= 0) togglePriorityOff(key);
    else changePriorityTo(key, v, { typed: true });
  });
  $('#priorities-reset')?.addEventListener('click', () => applyProfile(state.lastProfileKey));
  $('#priorities-equalize')?.addEventListener('click', equalizePriorities);

  // İnce ayar çekmecesi: kapalı kutucuk, tıklayınca açılır
  const prioToggle = $('#priorities-toggle');
  const prioDrawer = $('#priorities-drawer');
  if (prioToggle && prioDrawer) {
    const syncPrioDrawer = (open) => {
      prioDrawer.hidden = !open;
      prioToggle.setAttribute('aria-expanded', String(open));
      const label = prioToggle.querySelector('.btn-label');
      if (label) label.textContent = open ? 'İnce ayarları kapat' : 'İnce ayarları aç';
    };
    prioToggle.addEventListener('click', () => syncPrioDrawer(prioDrawer.hidden));
    syncPrioDrawer(false);
  }
}
