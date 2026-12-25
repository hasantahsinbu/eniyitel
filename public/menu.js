/* ==========================================================================
   En İyi Tel — tüm sayfalarda ortak davranışlar
   Masaüstünde yatay sekme çubuğu, dar ekranlarda açılır menü; tema düğmesi;
   service worker kaydı; görsel yedeği ve içeriğe geç bağlantısı.
   ========================================================================== */
(() => {
  'use strict';

  // Görseller yüklenemezse (CSP satır içi onerror'a izin vermez): kart yer tutucusuna geç.
  const IMG_PLACEHOLDER_PARENTS = new Set(['model-media', 'thumb', 'winner-media', 'runner-media', 'dm-media', 'cmp-thumb']);
  document.addEventListener('error', (event) => {
    const img = event.target;
    if (!img || img.tagName !== 'IMG') return;
    const parent = img.parentElement;
    if (parent && [...parent.classList].some((c) => IMG_PLACEHOLDER_PARENTS.has(c))) {
      parent.classList.add('img-fallback');
    }
    img.remove();
  }, true);

  function initFooterYear() {
    const yearEl = document.getElementById('footer-year');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());
  }

  function initMenu() {
    const toggle = document.getElementById('nav-toggle');
    const nav = document.getElementById('site-nav');
    if (!toggle || !nav) return;

    const setOpen = (open, { focusToggle = false } = {}) => {
      nav.classList.toggle('open', open);
      toggle.setAttribute('aria-expanded', String(open));
      toggle.setAttribute('aria-label', open ? 'Menüyü kapat' : 'Menüyü aç');
      document.body.classList.toggle('nav-open', open);
      if (!open && focusToggle) toggle.focus();
    };
    const isOpen = () => nav.classList.contains('open');

    toggle.addEventListener('click', (e) => {
      e.stopPropagation();
      setOpen(!isOpen());
    });

    nav.addEventListener('click', (e) => {
      if (e.target.closest('a')) setOpen(false);
    });

    document.addEventListener('click', (e) => {
      if (!isOpen()) return;
      if (e.target.closest('#site-nav') || e.target.closest('#nav-toggle')) return;
      setOpen(false);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isOpen()) setOpen(false, { focusToggle: true });
    });

    window.addEventListener('resize', () => {
      if (window.innerWidth > 1180 && isOpen()) setOpen(false);
    });
  }

  function initSkipLink() {
    const link = document.querySelector('.skip-link');
    const target = document.getElementById('main-content');
    if (!link || !target) return;
    link.addEventListener('click', () => {
      const focusTarget = () => {
        try { target.focus({ preventScroll: true }); } catch { target.focus(); }
      };
      if (typeof window.requestAnimationFrame === 'function') window.requestAnimationFrame(focusTarget);
      else setTimeout(focusTarget, 0);
    });
  }

  function initThemeToggle() {
    const button = document.getElementById('theme-toggle') || document.querySelector('[data-theme-toggle]');
    const api = window.EnIyiTelTheme;
    if (!button || !api) return;

    let live = document.getElementById('theme-status');
    if (!live) {
      live = document.createElement('span');
      live.id = 'theme-status';
      live.className = 'sr-only';
      live.setAttribute('role', 'status');
      live.setAttribute('aria-live', 'polite');
      document.body.appendChild(live);
    }

    const prefLabel = { system: 'Sistem', light: 'Açık', dark: 'Koyu' };
    const nextAction = {
      system: 'Açık temaya geç.',
      light: 'Koyu temaya geç.',
      dark: 'Sistem tercihine dön.',
    };

    const sync = (state = api.getState()) => {
      const pref = prefLabel[state.preference] || prefLabel.system;
      const resolved = state.resolved === 'light' ? 'açık' : 'koyu';
      const action = nextAction[state.preference] || nextAction.system;
      button.setAttribute('aria-label', `Tema tercihi: ${pref} (şu an ${resolved}). ${action}`);
      button.setAttribute('title', `Tema: ${pref} (${resolved}) · ${action}`);
      button.dataset.themePref = state.preference;
      button.dataset.themeResolved = state.resolved;
    };

    button.addEventListener('click', () => {
      api.cycle();
    });

    document.addEventListener('eniyitel:themechange', (event) => {
      const detail = event.detail || api.getState();
      sync(detail);
      const pref = prefLabel[detail.preference] || prefLabel.system;
      const resolved = detail.resolved === 'light' ? 'Açık tema' : 'Koyu tema';
      live.textContent = `Tema tercihi ${pref}: ${resolved}.`;
    });

    sync();
  }

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    if (!/^https?:$/.test(location.protocol)) return;
    try {
      if (window.top !== window.self) return;
    } catch {
      return;
    }
    const register = () => {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(() => {
        /* Service worker desteklenmiyorsa veya güvenli bağlam yoksa uygulama normal çalışır. */
      });
    };
    if (document.readyState === 'complete') register();
    else window.addEventListener('load', register, { once: true });
  }

  function init() {
    initFooterYear();
    initMenu();
    initSkipLink();
    initThemeToggle();
    registerServiceWorker();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
