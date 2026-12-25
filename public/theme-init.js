/* ==========================================================================
   En İyi Tel — tema başlangıcı (CSS'ten önce çalışır, tema titremesini önler)
   Tercih: system | light | dark · localStorage: eniyitel-theme
   ========================================================================== */
(() => {
  'use strict';

  const STORAGE_KEY = 'eniyitel-theme';
  const PREFS = ['system', 'light', 'dark'];
  const THEME_COLORS = { dark: '#070a10', light: '#f4f6fa' };
  const root = document.documentElement;
  const media = typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-color-scheme: light)')
    : null;

  const normalize = (value) => (PREFS.includes(value) ? value : 'system');
  const readStored = () => {
    try {
      return normalize(localStorage.getItem(STORAGE_KEY));
    } catch {
      return 'system';
    }
  };
  const systemTheme = () => (media && media.matches ? 'light' : 'dark');

  let preference = readStored();
  const resolve = (pref = preference) => (pref === 'system' ? systemTheme() : pref);

  const syncMeta = (resolved) => {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', THEME_COLORS[resolved] || THEME_COLORS.dark);
  };

  const apply = (nextPref, persist = false) => {
    preference = normalize(nextPref);
    if (persist) {
      try {
        localStorage.setItem(STORAGE_KEY, preference);
      } catch {
        /* gizli mod / depolama kapalıysa oturum boyunca geçerli kalır */
      }
    }
    const resolved = resolve();
    root.setAttribute('data-theme-pref', preference);
    root.setAttribute('data-theme', resolved);
    root.style.colorScheme = resolved;
    syncMeta(resolved);
    const detail = { preference, resolved };
    try {
      document.dispatchEvent(new CustomEvent('eniyitel:themechange', { detail }));
    } catch {
      /* CustomEvent yoksa yalnızca DOM öznitelikleri güncellenir */
    }
    return detail;
  };

  const cycle = () => {
    const next = PREFS[(PREFS.indexOf(preference) + 1) % PREFS.length];
    return apply(next, true);
  };

  const onSystemChange = () => {
    if (preference === 'system') apply('system', false);
  };

  if (media) {
    if (typeof media.addEventListener === 'function') media.addEventListener('change', onSystemChange);
    else if (typeof media.addListener === 'function') media.addListener(onSystemChange);
  }

  window.addEventListener('storage', (event) => {
    if (!event || event.key !== STORAGE_KEY) return;
    apply(event.newValue == null ? 'system' : normalize(event.newValue), false);
  });

  window.EnIyiTelTheme = Object.freeze({
    STORAGE_KEY,
    THEME_COLORS,
    getState: () => ({ preference, resolved: resolve() }),
    setPreference: (pref) => apply(pref, true),
    cycle,
  });

  apply(preference, false);
})();
