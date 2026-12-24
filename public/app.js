/* ==========================================================================
   En İyi Tel — istemci uygulaması giriş noktası (ES modülleri, build gerekmez)
   ========================================================================== */
import { $, $$, toast, EQUAL_WEIGHTS, shareLink } from './js/util.js';
import { state, PAGE } from './js/state.js';
import { applyProfile } from './js/form-ui.js';
import { initHome } from './js/home.js';
import { initResults } from './js/results-page.js';
import { closeModal, openDetail, renderList, toggleCompare } from './js/render.js';
import { requestDetailExplain } from './js/ai.js';

/* ------------------------------ başlatma ------------------------------ */
async function init() {
  const yearEl = $('#footer-year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());
  bindGlobalEvents();

  // Varsayılan ağırlıklar (meta gelene kadar yedek; Dengeli profili: tüm kriterlere eşit pay)
  state.weights = { ...EQUAL_WEIGHTS };

  try {
    const res = await fetch('/api/meta', { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error('meta ' + res.status);
    const meta = await res.json();
    state.meta = meta;
    state.brands = meta.brands || [];
    state.profiles = meta.profiles || [];
    state.priorities = meta.priorities || [];
    state.presets = meta.budgetPresets || [];
    state.aiStatus = meta.ai || null;
    if (PAGE === 'home' || PAGE === 'foldable') applyProfile('balanced', { silent: true });
  } catch (err) {
    console.error(err);
    toast('Sunucu verilerine ulaşılamadı. Sayfayı yenilemeyi dene.');
  }

  if (PAGE === 'results') initResults();
  else initHome();
}

/** Her iki sayfada ortak: modallar, detay/karşılaştırma tıklamaları, ESC. */
function bindGlobalEvents() {
  document.addEventListener('click', (e) => {
    const closeEl = e.target.closest('[data-close]');
    if (closeEl) {
      closeModal(closeEl.closest('.modal'));
      return;
    }
    if (e.target.closest('#show-more-btn')) {
      state.listLimit += 30;
      renderList();
      return;
    }
    const actionEl = e.target.closest('[data-action]');
    if (!actionEl) return;
    const { action, id } = actionEl.dataset;
    if (action === 'detail') openDetail(id);
    else if (action === 'compare' || action === 'uncompare') toggleCompare(id);
    else if (action === 'ai-detail') requestDetailExplain(id, actionEl);
    else if (action === 'share-phone') {
      const url = actionEl.dataset.shareUrl || location.href;
      const title = actionEl.dataset.shareTitle ? `${actionEl.dataset.shareTitle} — En İyi Tel` : document.title;
      shareLink({ url, title, button: actionEl });
    }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') $$('.modal:not(.hidden)').forEach(closeModal);
  });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
