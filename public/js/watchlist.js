/* ==========================================================================
   En İyi Tel — izleme listesi (tarayıcıda localStorage) ve izleme düğmeleri
   ========================================================================== */
import { esc, icon, phonePath, toast } from './util.js';

export const WATCHLIST_STORAGE_KEY = 'eniyitel_watchlist_v1';
export const WATCHLIST_MAX = 50;

const cleanId = (value) => String(value ?? '').replace(/[^\d]/g, '').slice(0, 24);

const cleanPrice = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n >= 1000 ? Math.round(n) : null;
};

const cleanOfferCount = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
};

/** Hedef fiyat: boş/0 -> null; geçerliyse en az 1000 ₺. */
const cleanTargetPrice = (value) => {
  if (value == null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 1000 ? Math.min(10_000_000, Math.round(n)) : null;
};

const cleanImage = (value) => (/^https?:\/\//i.test(String(value || '')) ? String(value) : '');

const cleanPath = (id, name, value) => {
  const p = String(value || '');
  if (p.startsWith('/') && !p.startsWith('//') && p.length <= 200) return p;
  return phonePath(id, name);
};

const cleanTime = (value) => {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : Date.now();
};

function storage() {
  try {
    return globalThis.localStorage || null;
  } catch {
    return null;
  }
}

/** Kayıtlı tek bir izleme öğesini güvenli biçime getirir; geçersizse null. */
export function normalizeWatchItem(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const id = cleanId(raw.id);
  if (!id) return null;
  const name = String(raw.name || '').replace(/\s+/g, ' ').trim().slice(0, 120) || `Telefon ${id}`;
  return {
    id,
    name,
    makerName: String(raw.makerName || raw.maker || '').replace(/\s+/g, ' ').trim().slice(0, 80),
    image: cleanImage(raw.image),
    path: cleanPath(id, name, raw.path),
    price: cleanPrice(raw.price),
    offerCount: cleanOfferCount(raw.offerCount),
    targetPrice: cleanTargetPrice(raw.targetPrice),
    addedAt: cleanTime(raw.addedAt),
  };
}

export function loadWatchlist() {
  const st = storage();
  if (!st) return [];
  try {
    const parsed = JSON.parse(st.getItem(WATCHLIST_STORAGE_KEY) || '[]');
    if (!Array.isArray(parsed)) return [];
    const seen = new Set();
    const out = [];
    for (const raw of parsed) {
      const item = normalizeWatchItem(raw);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      out.push(item);
      if (out.length >= WATCHLIST_MAX) break;
    }
    return out;
  } catch {
    return [];
  }
}

export function saveWatchlist(list) {
  const st = storage();
  if (!st) return false;
  try {
    const seen = new Set();
    const clean = [];
    for (const raw of Array.isArray(list) ? list : []) {
      const item = normalizeWatchItem(raw);
      if (!item || seen.has(item.id)) continue;
      seen.add(item.id);
      clean.push(item);
      if (clean.length >= WATCHLIST_MAX) break;
    }
    st.setItem(WATCHLIST_STORAGE_KEY, JSON.stringify(clean));
    return true;
  } catch {
    return false;
  }
}

export const watchlistCount = () => loadWatchlist().length;

export function isWatched(id) {
  const key = cleanId(id);
  return !!key && loadWatchlist().some((x) => x.id === key);
}

export function addToWatchlist(item) {
  const clean = normalizeWatchItem(item);
  if (!clean) return { ok: false, watched: false, error: 'Telefon bilgisi eksik.' };
  const list = loadWatchlist();
  if (list.some((x) => x.id === clean.id)) {
    return { ok: true, watched: true, added: false, item: list.find((x) => x.id === clean.id) };
  }
  if (list.length >= WATCHLIST_MAX) {
    return { ok: false, watched: false, limit: true, error: `İzleme listesi en fazla ${WATCHLIST_MAX} telefon tutabilir.` };
  }
  const next = [{ ...clean, addedAt: Date.now() }, ...list];
  const ok = saveWatchlist(next);
  if (!ok) return { ok: false, watched: false, error: 'İzleme listesi tarayıcıya kaydedilemedi.' };
  return { ok: true, watched: true, added: true, item: next[0] };
}

export function removeFromWatchlist(id) {
  const key = cleanId(id);
  if (!key) return { ok: false, watched: false };
  const list = loadWatchlist();
  if (!list.some((x) => x.id === key)) return { ok: true, watched: false, removed: false };
  const ok = saveWatchlist(list.filter((x) => x.id !== key));
  return { ok, watched: false, removed: ok };
}

export function toggleWatchlist(item) {
  const clean = normalizeWatchItem(item);
  if (!clean) return { ok: false, watched: false, error: 'Telefon bilgisi eksik.' };
  return isWatched(clean.id) ? removeFromWatchlist(clean.id) : addToWatchlist(clean);
}

/** İzlenen telefonun önbellekten gelen ad/fiyat/görsel bilgisini günceller. */
export function updateWatchlistItem(id, patch = {}) {
  const key = cleanId(id);
  if (!key) return false;
  const list = loadWatchlist();
  const idx = list.findIndex((x) => x.id === key);
  if (idx < 0) return false;
  const merged = normalizeWatchItem({ ...list[idx], ...patch, id: key, addedAt: list[idx].addedAt });
  if (!merged) return false;
  list[idx] = merged;
  return saveWatchlist(list);
}

function watchDataAttrs(item) {
  return [
    `data-action="watch"`,
    `data-id="${esc(item.id)}"`,
    `data-name="${esc(item.name)}"`,
    `data-maker="${esc(item.makerName || '')}"`,
    `data-image="${esc(item.image || '')}"`,
    `data-path="${esc(item.path || '')}"`,
    item.price ? `data-price="${esc(item.price)}"` : '',
    item.offerCount ? `data-offer-count="${esc(item.offerCount)}"` : '',
  ].filter(Boolean).join(' ');
}

/** İzlemeye ekle/çıkar düğmesi üretir (durum, syncWatchButtons ile güncellenir). */
export function buildWatchButton(item, { variant = 'ghost', label = 'İzlemeye Ekle', activeLabel = 'İzlemede' } = {}) {
  const clean = normalizeWatchItem(item);
  if (!clean) return '';
  const on = isWatched(clean.id);
  const action = on ? 'İzleme listesinden çıkar' : 'İzlemeye ekle';
  const visible = on ? activeLabel : label;
  const attrs = `${watchDataAttrs(clean)} data-watch-label="${esc(label)}" data-watch-active-label="${esc(activeLabel)}"`;
  if (variant === 'icon') {
    return `<button type="button" class="icon-btn btn-watch ${on ? 'active' : ''}" ${attrs} title="${esc(action)}" aria-label="${esc(clean.name)} · ${esc(action)}" aria-pressed="${on}">${icon('watch')}</button>`;
  }
  // Görünen etiket erişilebilir adın içinde yer almalı (WCAG 2.5.3 label-in-name).
  const ariaLabel = `${visible} · ${clean.name} · ${action}`;
  if (variant === 'mini') {
    return `<button type="button" class="btn-ghost btn-sm btn-watch ${on ? 'active' : ''}" ${attrs} title="${esc(action)}" aria-label="${esc(ariaLabel)}" aria-pressed="${on}">${icon('watch')} <span data-watch-label>${esc(visible)}</span></button>`;
  }
  return `<button type="button" class="btn-ghost btn-sm btn-watch ${on ? 'active' : ''}" ${attrs} title="${esc(action)}" aria-label="${esc(ariaLabel)}" aria-pressed="${on}">${icon('watch')} <span data-watch-label>${esc(visible)}</span></button>`;
}

export function updateWatchCounts(root = document) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  const count = watchlistCount();
  root.querySelectorAll('[data-watch-count]').forEach((el) => {
    el.textContent = String(count);
    el.classList.toggle('hidden', count === 0);
  });
}

/** Sayfadaki tüm izleme düğmelerini localStorage durumuna göre eşitler. */
export function syncWatchButtons(root = document) {
  if (!root || typeof root.querySelectorAll !== 'function') return;
  root.querySelectorAll('[data-action="watch"]').forEach((btn) => {
    const on = isWatched(btn.dataset.id);
    btn.classList.toggle('active', on);
    btn.setAttribute('aria-pressed', String(on));
    const span = btn.querySelector('[data-watch-label]');
    const visible = on ? (btn.dataset.watchActiveLabel || 'İzlemede') : (btn.dataset.watchLabel || 'İzlemeye Ekle');
    if (span) span.textContent = visible;
    const action = on ? 'İzleme listesinden çıkar' : 'İzlemeye ekle';
    btn.title = action;
    const label = span
      ? `${visible} · ${btn.dataset.name} · ${action}`
      : (btn.dataset.name ? `${btn.dataset.name} · ${action}` : action);
    btn.setAttribute('aria-label', label);
  });
  updateWatchCounts(root);
}

function itemFromButton(btn) {
  return {
    id: btn.dataset.id,
    name: btn.dataset.name,
    makerName: btn.dataset.maker,
    image: btn.dataset.image,
    path: btn.dataset.path,
    price: btn.dataset.price,
    offerCount: btn.dataset.offerCount,
  };
}

/** Tüm sayfalarda data-action="watch" tıklamalarını ve yeni düğmeleri yönetir. */
export function initWatchlistGlobal() {
  if (typeof document === 'undefined') return null;
  if (typeof window !== 'undefined' && window.__eniyitelWatchGlobal) return window.EnIyiTelWatch;

  const api = {
    normalizeWatchItem,
    loadWatchlist,
    saveWatchlist,
    watchlistCount,
    isWatched,
    addToWatchlist,
    removeFromWatchlist,
    toggleWatchlist,
    updateWatchlistItem,
    buildWatchButton,
    syncWatchButtons: () => syncWatchButtons(document),
    updateWatchCounts: () => updateWatchCounts(document),
  };

  if (typeof window !== 'undefined') {
    window.EnIyiTelWatch = api;
    window.__eniyitelWatchGlobal = true;
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-action="watch"]');
    if (!btn) return;
    e.preventDefault();
    const item = itemFromButton(btn);
    if (!cleanId(item.id)) return;
    const res = toggleWatchlist(item);
    if (!res.ok) {
      if (res.error) toast(res.error);
      return;
    }
    const name = String(item.name || '').trim() || 'Telefon';
    if (res.watched) toast(`${name} izleme listesine eklendi.`);
    else toast(`${name} izleme listesinden çıkarıldı.`);
    syncWatchButtons(document);
    document.dispatchEvent(new CustomEvent('watchlist:change', {
      detail: { id: cleanId(item.id), watched: !!res.watched, count: watchlistCount() },
    }));
  });

  if (typeof MutationObserver === 'function' && document.body) {
    let scheduled = false;
    const scheduleSync = () => {
      if (scheduled) return;
      scheduled = true;
      const run = () => {
        scheduled = false;
        syncWatchButtons(document);
      };
      if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
      else setTimeout(run, 0);
    };
    const observer = new MutationObserver(scheduleSync);
    observer.observe(document.body, { childList: true, subtree: true });
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', (e) => {
      if (e.key && e.key !== WATCHLIST_STORAGE_KEY) return;
      syncWatchButtons(document);
      document.dispatchEvent(new CustomEvent('watchlist:change', {
        detail: { id: null, watched: null, count: watchlistCount(), external: true },
      }));
    });
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => syncWatchButtons(document), { once: true });
  } else {
    syncWatchButtons(document);
  }
  return api;
}
