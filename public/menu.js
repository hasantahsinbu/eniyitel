/* ==========================================================================
   En İyi Tel — tüm sayfalarda ortak menü davranışı
   Masaüstünde yatay sekme çubuğu, dar ekranlarda açılır menü.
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

  function initMenu() {
    const yearEl = document.getElementById('footer-year');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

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

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initMenu);
  else initMenu();
})();
