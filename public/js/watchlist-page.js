/* ==========================================================================
   En İyi Tel — izleme listesi sayfası (localStorage + önbellek/canlı fiyat)
   ========================================================================== */
import { $, esc, icon, tl, fmtNum, toast } from './util.js';
import {
  loadWatchlist, saveWatchlist, updateWatchlistItem, buildWatchButton, WATCHLIST_MAX,
} from './watchlist.js';

let items = [];
const histories = new Map();
let busy = false;

const safeHttp = (value) => (/^https?:\/\//i.test(String(value || '')) ? String(value) : '');
const NOTIFY_PREF_KEY = 'eniyitel_watch_notify_v1';
const NOTIFIED_KEY = 'eniyitel_watch_notified_v1';

/* ------------------------------ fiyat bildirimleri ------------------------------ */

function prefStore() {
  try { return globalThis.localStorage || null; } catch { return null; }
}

function notificationsEnabled() {
  const st = prefStore();
  return !!st && st.getItem(NOTIFY_PREF_KEY) === 'on';
}

function setNotificationsEnabled(on) {
  const st = prefStore();
  if (st) {
    if (on) st.setItem(NOTIFY_PREF_KEY, 'on');
    else st.removeItem(NOTIFY_PREF_KEY);
  }
}

function notifiedMap() {
  const st = prefStore();
  if (!st) return {};
  try {
    const parsed = JSON.parse(st.getItem(NOTIFIED_KEY) || '{}');
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch { return {}; }
}

/** Aynı fiyat için tekrar bildirim atmamak için son bildirilen fiyatı saklar. */
function markNotified(id, price) {
  const st = prefStore();
  if (!st) return;
  const map = notifiedMap();
  map[String(id)] = Number(price) || 0;
  try { st.setItem(NOTIFIED_KEY, JSON.stringify(map)); } catch { /* kota dolu olabilir */ }
}

function shouldNotifyPrice(id, price) {
  const map = notifiedMap();
  const key = String(id);
  if (map[key] === Number(price)) return false;
  markNotified(id, price);
  return true;
}

/** Bildirimi gönder: önce Notification API, yoksa PWA service worker bildirimi. */
async function sendPriceNotification(item, title, body) {
  if (!notificationsEnabled()) return;
  const options = {
    body,
    tag: `eniyitel-price-${item.id}`,
    data: { path: item.path || '/izleme.html' },
  };
  const icon = safeHttp(item.image);
  if (icon) options.icon = icon;
  try {
    if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
      new Notification(title, options);
      return;
    }
    const reg = await globalThis.navigator?.serviceWorker?.getRegistration?.();
    await reg?.showNotification?.(title, options);
  } catch (err) {
    console.warn('[watch] bildirim gönderilemedi', err);
  }
}

/** Fiyat düştü mü / hedef fiyatına ulaştı mı kontrol eder ve bildirim üretir. */
async function checkPriceEvents(item, prevPrice, { live = true } = {}) {
  const price = Number(item.price);
  if (!Number.isFinite(price) || price < 1000) return;
  const target = Number(item.targetPrice);
  if (Number.isFinite(target) && price <= target) {
    if (shouldNotifyPrice(`target-${item.id}`, price)) {
      await sendPriceNotification(
        item,
        `${item.name} hedef fiyata ulaştı`,
        `Hedefin ${tl(target)} idi; güncel fiyat ${tl(price)}.`,
      );
      toast(`${item.name} hedef fiyata ulaştı: ${tl(price)}`);
    }
    return;
  }
  const old = Number(prevPrice);
  if (live && Number.isFinite(old) && old >= 1000 && price < old) {
    const pct = Math.round(((old - price) / old) * 1000) / 10;
    if (shouldNotifyPrice(`drop-${item.id}`, price)) {
      await sendPriceNotification(
        item,
        `${item.name} fiyatı düştü`,
        `${tl(old)} → ${tl(price)} (%${fmtNum(pct, 1)} indirim).`,
      );
    }
  }
}

async function ensureNotificationPermission() {
  if (typeof Notification === 'undefined') {
    toast('Bu tarayıcı bildirimleri desteklemiyor; sayfa açıkken fiyat uyarıları yine gösterilir.');
    return false;
  }
  if (Notification.permission === 'granted') return true;
  if (Notification.permission === 'denied') {
    toast('Bildirim izni tarayıcı ayarlarından kapalı.');
    return false;
  }
  try {
    const perm = await Notification.requestPermission();
    return perm === 'granted';
  } catch {
    return false;
  }
}

function syncNotifyButton() {
  const btn = $('#watch-notify');
  const label = $('#watch-notify-label');
  if (!btn || !label) return;
  const on = notificationsEnabled();
  btn.classList.toggle('active', on);
  btn.setAttribute('aria-pressed', String(on));
  label.textContent = on ? 'Bildirimler açık' : 'Fiyat bildirimlerini aç';
}

function historyHtml(history) {
  if (!history || !history.count || history.current == null) {
    return `<p class="watch-history-empty">Henüz fiyat geçmişi yok. “Fiyatı Güncelle” ile ilk canlı kaydı al.</p>`;
  }
  const dir = history.direction || 'flat';
  const change = dir === 'flat'
    ? 'Değişim yok'
    : `${dir === 'down' ? '↓' : '↑'} ${tl(Math.abs(history.change))} (${fmtNum(Math.abs(history.changePct || 0), 1)}%)`;
  const low = history.lowest?.price != null ? tl(history.lowest.price) : '—';
  const high = history.highest?.price != null ? tl(history.highest.price) : '—';
  const low30 = history.low30Price != null ? tl(history.low30Price) : null;
  const change30 = history.low30Price != null
    ? `${history.change30 < 0 ? '↓' : history.change30 > 0 ? '↑' : '·'} ${tl(Math.abs(history.change30))} (${fmtNum(Math.abs(history.change30Pct || 0), 1)}%)`
    : null;
  const chart = history.svg && history.count >= 2 ? `<div class="watch-chart">${history.svg}</div>` : '';
  return `<div class="watch-history">
    ${history.is30DayLow ? `<span class="watch-badge low">${icon('chart')} Son 30 günün en düşük fiyatı</span>` : ''}
    ${chart}
    <div class="watch-history-stats">
      <span><small>En düşük</small><b>${esc(low)}</b></span>
      <span><small>En yüksek</small><b>${esc(high)}</b></span>
      ${low30 ? `<span><small>30 gün en düşük</small><b>${esc(low30)}</b></span>` : ''}
      <span class="watch-change ${esc(dir)}"><small>${esc(fmtNum(history.count))} kayıt</small><b>${esc(change)}</b></span>
      ${change30 ? `<span class="watch-change ${history.change30 < 0 ? 'down' : history.change30 > 0 ? 'up' : 'flat'}"><small>30 gün değişim</small><b>${esc(change30)}</b></span>` : ''}
    </div>
  </div>`;
}

function watchCard(item) {
  const image = safeHttp(item.image);
  const history = histories.get(String(item.id)) || null;
  const media = image
    ? `<img src="${esc(image)}" alt="${esc(item.name)}" width="96" height="112" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : icon('display');
  const offers = item.offerCount ? `${fmtNum(item.offerCount)} teklif` : 'Akakçe';
  const target = Number(item.targetPrice);
  const hasTarget = Number.isFinite(target) && target >= 1000;
  const price = Number(item.price);
  const targetReached = hasTarget && Number.isFinite(price) && price >= 1000 && price <= target;
  const badges = [];
  if (targetReached) badges.push(`<span class="watch-badge target">${icon('check')} Hedef fiyata ulaştı</span>`);
  if (history?.is30DayLow) badges.push(`<span class="watch-badge low">${icon('chart')} 30 günün en düşüğü</span>`);
  return `<article class="watch-card" data-id="${esc(item.id)}">
    <a class="watch-thumb" href="${esc(item.path)}" aria-label="${esc(item.name)} telefon sayfası">${media}</a>
    <div class="watch-body">
      <div class="watch-head">
        <div class="watch-title">
          <small class="watch-maker">${esc(item.makerName || 'Telefon')}</small>
          <h2 class="watch-name"><a href="${esc(item.path)}">${esc(item.name)}</a></h2>
        </div>
        ${buildWatchButton(item, { variant: 'mini', activeLabel: 'Listeden Çıkar' })}
      </div>
      <div class="watch-price-row">
        <b class="watch-price">${item.price ? tl(item.price) : 'Fiyat bilgisi yok'}</b>
        <span class="watch-meta">${esc(offers)}</span>
      </div>
      ${badges.length ? `<div class="watch-badges">${badges.join('')}</div>` : ''}
      <div class="watch-target-row">
        <label for="watch-target-${esc(item.id)}">Hedef fiyat</label>
        <span class="watch-target-field">
          <input id="watch-target-${esc(item.id)}" type="number" inputmode="numeric" min="1000" step="100"
            placeholder="örn. 25000" value="${hasTarget ? esc(String(Math.round(target))) : ''}"
            data-watch-target="${esc(item.id)}" aria-label="${esc(item.name)} için hedef fiyat (₺)">
          <i>₺</i>
        </span>
        <small>Fiyat bu değere inince haber veririz.</small>
      </div>
      ${historyHtml(history)}
      <div class="watch-card-actions">
        <button type="button" class="btn-primary btn-sm watch-update-btn" data-watch-update="${esc(item.id)}">
          ${icon('refresh')} <span>Fiyatı Güncelle</span>
        </button>
        <a class="btn-ghost btn-sm" href="${esc(item.path)}">Telefon Sayfası ${icon('arrow')}</a>
      </div>
    </div>
  </article>`;
}

function pruneHistories() {
  const ids = new Set(items.map((x) => String(x.id)));
  for (const key of histories.keys()) {
    if (!ids.has(key)) histories.delete(key);
  }
}

function render() {
  const grid = $('#watch-grid');
  const empty = $('#watch-empty');
  const summary = $('#watch-summary');
  const refreshAll = $('#watch-refresh-all');
  const clear = $('#watch-clear');
  if (!grid || !empty || !summary) return;

  const has = items.length > 0;
  empty.classList.toggle('hidden', has);
  if (refreshAll) refreshAll.disabled = !has || busy;
  if (clear) clear.disabled = !has || busy;

  if (!has) {
    grid.innerHTML = '';
    summary.textContent = 'İzleme listen boş.';
    return;
  }

  const priced = items.filter((x) => x.price);
  const total = priced.reduce((sum, x) => sum + Number(x.price), 0);
  const targets = items.filter((x) => Number(x.targetPrice) >= 1000).length;
  const hit = items.filter((x) => Number(x.targetPrice) >= 1000 && Number(x.price) <= Number(x.targetPrice)).length;
  summary.textContent = `${fmtNum(items.length)} telefon izleniyor${priced.length ? ` · bilinen fiyat toplamı ${tl(total)}` : ''}${targets ? ` · ${fmtNum(targets)} hedef fiyat${hit ? ` (${fmtNum(hit)} ulaşıldı)` : ''}` : ''} · en fazla ${WATCHLIST_MAX} telefon`;
  grid.innerHTML = items.map(watchCard).join('');
}

function knownPatch(info) {
  const patch = {};
  if (info.name) patch.name = info.name;
  if (info.makerName) patch.makerName = info.makerName;
  if (safeHttp(info.image)) patch.image = info.image;
  if (info.path) patch.path = info.path;
  if (info.price && Number.isFinite(Number(info.price.bestPrice))) patch.price = Number(info.price.bestPrice);
  if (info.price && Number.isFinite(Number(info.price.offerCount))) patch.offerCount = Number(info.price.offerCount);
  return patch;
}

/** Kayıtlı kimlikler için yalnızca sunucu önbelleğindeki özetleri tazeler (canlı istek tetiklemez). */
async function refreshCached() {
  if (!items.length) return;
  const ids = items.map((x) => x.id).join(',');
  try {
    const res = await fetch('/api/phones?ids=' + encodeURIComponent(ids), {
      headers: { Accept: 'application/json' },
      cache: 'no-store',
    });
    if (!res.ok) throw new Error('Sunucu yanıtı: ' + res.status);
    const data = await res.json();
    for (const info of data.items || []) {
      const prev = items.find((x) => String(x.id) === String(info.id)) || null;
      histories.set(String(info.id), info.priceHistory || null);
      updateWatchlistItem(info.id, knownPatch(info));
      const updated = loadWatchlist().find((x) => String(x.id) === String(info.id));
      if (updated) checkPriceEvents(updated, prev?.price ?? null, { live: false });
    }
    for (const id of data.missing || []) histories.delete(String(id));
    items = loadWatchlist();
    pruneHistories();
    render();
  } catch (err) {
    console.error(err);
    // Önbellek okunamazsa localStorage'daki son bilinen fiyatlarla devam et.
  }
}

async function fetchLiveDetail(id) {
  const res = await fetch('/api/phone/' + encodeURIComponent(id), {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('Sunucu yanıtı: ' + res.status);
  return res.json();
}

function applyDetail(id, detail) {
  const prev = items.find((x) => String(x.id) === String(id)) || null;
  histories.set(String(id), detail.priceHistory || null);
  updateWatchlistItem(id, knownPatch(detail));
  const updated = loadWatchlist().find((x) => String(x.id) === String(id));
  if (updated) checkPriceEvents(updated, prev?.price ?? null, { live: true });
}

function setCardBusy(id, busyText = null) {
  const btn = document.querySelector(`[data-watch-update="${CSS.escape(String(id))}"]`);
  if (!btn) return;
  const label = btn.querySelector('span');
  if (busyText) {
    btn.disabled = true;
    if (label) label.textContent = busyText;
  } else {
    btn.disabled = false;
    if (label) label.textContent = 'Fiyatı Güncelle';
  }
}

function setBulkProgress({ done = 0, total = 0, ok = 0, failed = 0 } = {}) {
  const box = $('#watch-progress');
  const fill = $('#watch-progress-fill');
  const text = $('#watch-progress-text');
  if (!box) return;
  const active = total > 0 && done < total;
  box.classList.toggle('hidden', !active);
  if (!active) return;
  if (fill) fill.style.width = `${Math.round((done / total) * 100)}%`;
  if (text) {
    text.textContent = `Güncelleniyor… ${done}/${total}${ok ? ` · ${ok} tamam` : ''}${failed ? ` · ${failed} hata` : ''}`;
  }
}

async function updateOne(id, button) {
  if (busy || button?.disabled) return;
  const label = button?.querySelector('span');
  if (button) button.disabled = true;
  if (label) label.textContent = 'Güncelleniyor…';
  try {
    const detail = await fetchLiveDetail(id);
    applyDetail(id, detail);
    items = loadWatchlist();
    render();
    toast(`${detail.name || 'Telefon'} fiyatı güncellendi.`);
  } catch (err) {
    console.error(err);
    toast('Güncel fiyat alınamadı. İnternet bağlantını kontrol edip tekrar dene.');
    if (button) button.disabled = false;
    if (label) label.textContent = 'Fiyatı Güncelle';
  }
}

async function updateAll() {
  if (busy || !items.length) return;
  busy = true;
  const ids = items.map((x) => x.id);
  const button = $('#watch-refresh-all');
  const label = button?.querySelector('span');
  let done = 0;
  let ok = 0;
  let failed = 0;
  let cursor = 0;
  render();
  if (button) button.disabled = true;

  const setProgress = () => {
    if (label) label.textContent = `Güncelleniyor… (${done}/${ids.length})`;
    setBulkProgress({ done, total: ids.length, ok, failed });
  };
  setProgress();

  const worker = async () => {
    while (cursor < ids.length) {
      const id = ids[cursor++];
      setCardBusy(id, 'Güncelleniyor…');
      try {
        const detail = await fetchLiveDetail(id);
        applyDetail(id, detail);
        ok++;
      } catch (err) {
        console.error(err);
        failed++;
      }
      done++;
      setCardBusy(id, null);
      setProgress();
    }
  };

  try {
    await Promise.all(Array.from({ length: Math.min(2, ids.length) }, worker));
    items = loadWatchlist();
    pruneHistories();
    toast(failed
      ? `${fmtNum(ok)} telefon güncellendi; ${fmtNum(failed)} tanesi alınamadı.`
      : `${fmtNum(ok)} telefonun fiyatı güncellendi.`);
  } finally {
    busy = false;
    if (label) label.textContent = 'Tüm Fiyatları Güncelle';
    setBulkProgress({ done: ids.length, total: ids.length });
    render();
  }
}

function bindEvents() {
  document.addEventListener('click', (e) => {
    const updateBtn = e.target.closest('[data-watch-update]');
    if (!updateBtn) return;
    e.preventDefault();
    updateOne(updateBtn.dataset.watchUpdate, updateBtn);
  });

  // Hedef fiyat kaydetme (değişince kaydedilir; boş bırakılırsa temizlenir)
  document.addEventListener('change', (e) => {
    const input = e.target.closest('[data-watch-target]');
    if (!input) return;
    const id = input.dataset.watchTarget;
    const raw = String(input.value).replace(/[^\d]/g, '');
    const value = raw ? Number(raw) : null;
    const ok = updateWatchlistItem(id, { targetPrice: value });
    if (!ok) {
      toast('Hedef fiyat kaydedilemedi.');
      return;
    }
    items = loadWatchlist();
    pruneHistories();
    render();
    const item = items.find((x) => String(x.id) === String(id));
    if (value && item?.price && Number(item.price) <= value) {
      toast(`${item.name} hedef fiyata çoktan ulaştı: ${tl(item.price)}`);
      checkPriceEvents(item, null, { live: false });
    } else if (value) {
      toast(`Hedef fiyat kaydedildi: ${tl(value)}. Fiyat düşerse bildirim alırsın.`);
    } else {
      toast('Hedef fiyat temizlendi.');
    }
  });

  $('#watch-notify')?.addEventListener('click', async () => {
    if (notificationsEnabled()) {
      setNotificationsEnabled(false);
      toast('Fiyat bildirimleri kapatıldı.');
    } else {
      const granted = await ensureNotificationPermission();
      if (granted) {
        setNotificationsEnabled(true);
        toast('Fiyat bildirimleri açıldı. Fiyat düştüğünde haber vereceğiz.');
      }
    }
    syncNotifyButton();
  });

  document.addEventListener('watchlist:change', (e) => {
    items = loadWatchlist();
    pruneHistories();
    render();
    if (e.detail?.external && items.length) refreshCached();
  });

  const refreshAll = $('#watch-refresh-all');
  if (refreshAll) refreshAll.addEventListener('click', updateAll);

  const clear = $('#watch-clear');
  if (clear) {
    clear.addEventListener('click', () => {
      if (busy || !items.length) return;
      if (typeof window !== 'undefined' && typeof window.confirm === 'function') {
        const ok = window.confirm('İzleme listesindeki tüm telefonlar kaldırılsın mı?');
        if (!ok) return;
      }
      saveWatchlist([]);
      histories.clear();
      items = loadWatchlist();
      render();
      toast('İzleme listesi temizlendi.');
    });
  }
}

function init() {
  const yearEl = $('#footer-year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());
  items = loadWatchlist();
  pruneHistories();
  render();
  syncNotifyButton();
  bindEvents();
  refreshCached();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
