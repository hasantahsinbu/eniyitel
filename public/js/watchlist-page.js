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
  const chart = history.svg && history.count >= 2 ? `<div class="watch-chart">${history.svg}</div>` : '';
  return `<div class="watch-history">
    ${chart}
    <div class="watch-history-stats">
      <span><small>En düşük</small><b>${esc(low)}</b></span>
      <span><small>En yüksek</small><b>${esc(high)}</b></span>
      <span class="watch-change ${esc(dir)}"><small>${esc(fmtNum(history.count))} kayıt</small><b>${esc(change)}</b></span>
    </div>
  </div>`;
}

function watchCard(item) {
  const image = safeHttp(item.image);
  const history = histories.get(String(item.id)) || null;
  const media = image
    ? `<img src="${esc(image)}" alt="${esc(item.name)}" width="96" height="112" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">`
    : icon('display');
  const offers = item.offerCount ? `${fmtNum(item.offerCount)} teklif` : 'Akakçe';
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
  summary.textContent = `${fmtNum(items.length)} telefon izleniyor${priced.length ? ` · bilinen fiyat toplamı ${tl(total)}` : ''} · en fazla ${WATCHLIST_MAX} telefon`;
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
      histories.set(String(info.id), info.priceHistory || null);
      updateWatchlistItem(info.id, knownPatch(info));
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
  histories.set(String(id), detail.priceHistory || null);
  updateWatchlistItem(id, knownPatch(detail));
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
  };
  setProgress();

  const worker = async () => {
    while (cursor < ids.length) {
      const id = ids[cursor++];
      try {
        const detail = await fetchLiveDetail(id);
        applyDetail(id, detail);
        ok++;
      } catch (err) {
        console.error(err);
        failed++;
      }
      done++;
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
  bindEvents();
  refreshCached();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
