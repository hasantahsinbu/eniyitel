/* ==========================================================================
   En İyi Tel — canlı tarama akışı (NDJSON olayları, otomatik yeniden deneme)
   ========================================================================== */
import { $, $$, esc, icon, tl, fmtNum, toast, scrollToEl } from './util.js';
import {
  state, STAGE_ORDER, STAGE_LABELS, STAGE_TITLES, SCAN_STATUS, MAX_SCAN_RETRIES, SCAN_RETRY_DELAYS,
} from './state.js';
import { resetAiExplainPanel } from './ai.js';
import { updateCompareBar, renderResults } from './render.js';
import { parseCriteriaFromUrl } from './navigation.js';

export function resetScanUI() {
  state.scan = { stage: 'idle', done: 0, total: 0, candidates: 0, found: 0, warnings: [], hitIds: new Set() };
  $('.scan-card').classList.remove('complete');
  $$('#scan-steps li').forEach((li) => li.classList.remove('active', 'done'));
  const bar = $('#scan-bar');
  bar.classList.remove('indeterminate');
  bar.style.width = '0%';
  $('#scan-title').textContent = 'Telefonlar taranıyor…';
  $('#scan-message').textContent = 'Bağlanıyor…';
  $('#scan-step-label').textContent = 'Adım 1 / 3 · Adayları topla';
  $('#scan-counter').textContent = '';
  $('#scan-now-text').textContent = 'Hazırlanıyor…';
  $('#scan-ticker').innerHTML = '';
  $('#scan-warnings').classList.add('hidden');
  $('#scan-warnings').innerHTML = '';
  $('#scan-retry')?.classList.add('hidden');
}

/** Sonuç sayfası açılır açılmaz URL'deki kriterlerle canlı taramayı başlatır. */
export async function startSearch(criteria, { retry = false } = {}) {
  if (state.scanning) return;
  if (!retry) {
    if (state.scanRetryTimer) {
      clearTimeout(state.scanRetryTimer);
      state.scanRetryTimer = null;
    }
    state.scanRetryCount = 0;
  }
  const c = criteria || state.lastCriteria || parseCriteriaFromUrl();
  state.lastCriteria = c;
  state.weights = { ...c.weights };

  // sıfırla
  const seq = ++state.searchSeq;
  state.scanning = true;
  state.items = [];
  state.summary = null;
  state.resultsReady = false;
  state.compare.clear();
  state.sort = 'match';
  const sortSel = $('#sort-select');
  if (sortSel) sortSel.value = 'match';
  updateCompareBar();
  resetScanUI();
  resetAiExplainPanel();
  $('#results').classList.add('hidden');
  $('#scan').classList.remove('hidden');

  const params = new URLSearchParams();
  if (c.brands.length) params.set('brands', c.brands.join(','));
  if (c.min > 0) params.set('min', String(c.min));
  if (c.max != null) params.set('max', String(c.max));
  params.set('w', JSON.stringify(c.weights));
  if (c.foldable) params.set('foldable', '1');
  if (c.live != null && c.live !== '') params.set('live', String(c.live));

  if (state.controller) state.controller.abort();
  const controller = new AbortController();
  state.controller = controller;

  try {
    const res = await fetch('/api/recommend?' + params.toString(), {
      signal: controller.signal,
      headers: { Accept: 'application/x-ndjson' },
    });
    if (!res.ok || !res.body) throw new Error('Sunucu yanıtı: ' + res.status);

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buf = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line) continue;
        try {
          handleEvent(JSON.parse(line));
        } catch (err) {
          console.warn('Olay ayrıştırılamadı', err);
        }
      }
    }
    if (buf.trim()) {
      try { handleEvent(JSON.parse(buf)); } catch { /* yoksay */ }
    }
    if (state.scanning) finishScanWithoutDone();
  } catch (err) {
    if (err.name === 'AbortError') return;
    console.error(err);
    state.scanning = false;
    failScanWithRetry('Sunucuya ulaşılamadı ya da bağlantı koptu.');
  }
}

function finishScanWithoutDone() {
  state.scanning = false;
  if (state.resultsReady) {
    $('#scan').classList.add('hidden');
    $('#results').classList.remove('hidden');
    renderResults();
    scrollToEl($('#results'));
  } else {
    failScanWithRetry('Bağlantı beklenmedik şekilde sona erdi.');
  }
}

function failScan(message, { showRetry = false } = {}) {
  $('#scan-title').textContent = 'Tarama tamamlanamadı';
  $('#scan-message').textContent = message;
  $$('#scan-steps li').forEach((li) => li.classList.remove('active'));
  $('#scan-bar').classList.remove('indeterminate');
  $('#scan-bar').style.width = '0%';
  $('#scan-counter').textContent = '';
  const retryBox = $('#scan-retry');
  if (retryBox) retryBox.classList.toggle('hidden', !showRetry);
  toast(message);
}

/** Başarısız taramayı kısa bir gecikmeyle otomatik yeniden başlatır; denemeler bitince elle tekrar düğmesi gösterir. */
function failScanWithRetry(message) {
  if (state.scanRetryCount >= MAX_SCAN_RETRIES) {
    failScan(`${message} Otomatik yeniden denemeler tükendi; aşağıdaki “Yeniden Tara” düğmesine basabilirsin.`, { showRetry: true });
    return;
  }
  const delay = SCAN_RETRY_DELAYS[state.scanRetryCount] ?? 3200;
  state.scanRetryCount++;
  const attempt = state.scanRetryCount;
  const totalAttempts = MAX_SCAN_RETRIES + 1;
  const seq = state.searchSeq;
  // Açık kalan eski akış varsa kapat; yeni deneme temiz başlasın
  try { state.controller?.abort(); } catch { /* yoksay */ }
  const seconds = Math.max(1, Math.round(delay / 1000));
  failScan(`${message} ${seconds} saniye içinde otomatik olarak yeniden taranıyor… (deneme ${attempt + 1}/${totalAttempts})`);
  clearTimeout(state.scanRetryTimer);
  state.scanRetryTimer = setTimeout(() => {
    state.scanRetryTimer = null;
    if (seq !== state.searchSeq) return; // bu arada başka arama başladıysa karışma
    startSearch(state.lastCriteria, { retry: true });
  }, delay);
}

function handleEvent(evt) {
  switch (evt.type) {
    case 'status': onStatus(evt); break;
    case 'warn': onWarn(evt); break;
    case 'candidates': onCandidates(evt); break;
    case 'hit': onHit(evt); break;
    case 'scan': onScan(evt); break;
    case 'results': onResults(evt); break;
    case 'done': onDone(evt); break;
    case 'error': onServerError(evt); break;
    default: break;
  }
}

function setStage(stage) {
  const idx = stage === 'done' ? 3 : Math.max(0, STAGE_ORDER.indexOf(stage));
  $$('#scan-steps li').forEach((li, i) => {
    li.classList.toggle('done', i < idx);
    li.classList.toggle('active', stage !== 'done' && i === idx);
  });
  const stepNo = stage === 'done' ? 3 : Math.min(3, idx + 1);
  $('#scan-step-label').textContent = `Adım ${stepNo} / 3 · ${STAGE_LABELS[stage] || ''}`;
  $('#scan-title').textContent = STAGE_TITLES[stage] || 'Telefonlar taranıyor…';
}

function setProgress({ pct, text, indeterminate }) {
  const bar = $('#scan-bar');
  bar.classList.toggle('indeterminate', !!indeterminate);
  if (!indeterminate) bar.style.width = `${Math.max(0, Math.min(100, pct || 0))}%`;
  if (text != null) $('#scan-counter').textContent = text;
}

function onStatus(evt) {
  if (evt.stage && evt.stage !== state.scan.stage) {
    state.scan.stage = evt.stage;
    setStage(evt.stage);
    if (evt.stage === 'enrich') setProgress({ pct: 0, text: '', indeterminate: true });
    if (evt.stage === 'score') setProgress({ pct: 100, text: '', indeterminate: false });
  }
  if (evt.message) $('#scan-message').textContent = evt.message;
  if (evt.stage === 'discover' && evt.progress && evt.progress.total) {
    setProgress({
      pct: (evt.progress.done / evt.progress.total) * 100,
      text: `${evt.progress.done} / ${evt.progress.total} marka`,
      indeterminate: false,
    });
  }
}

function onWarn(evt) {
  const msg = String(evt.message || '').trim();
  if (!msg) return;
  if (!state.scan.warnings.includes(msg)) state.scan.warnings.push(msg);
  const box = $('#scan-warnings');
  const shown = state.scan.warnings.slice(-2);
  const extra = state.scan.warnings.length - shown.length;
  box.innerHTML =
    shown.map((m) => `<div>${icon('warn')} ${esc(m)}</div>`).join('') +
    (extra > 0 ? `<div>+${extra} uyarı daha</div>` : '');
  box.classList.remove('hidden');
}

function onCandidates(evt) {
  state.scan.candidates = evt.total || 0;
  $('#scan-message').textContent = `${evt.message || ''} Şimdi fiyatlar ve teknik özellikler kontrol ediliyor…`.trim();
  setProgress({ pct: 100, text: `${fmtNum(evt.total)} aday`, indeterminate: false });
}

function onHit(evt) {
  const it = evt.item;
  if (!it || state.scan.hitIds.has(it.id)) return;
  state.scan.hitIds.add(it.id);
  state.scan.found++;
  const ticker = $('#scan-ticker');
  const row = document.createElement('div');
  row.className = 'tick-row';
  row.innerHTML = `<span class="tick-thumb">${it.image ? `<img src="${esc(it.image)}" alt="" width="30" height="30" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()">` : icon('display')}</span>
    <span class="tick-name">${esc(it.name)}</span>
    <span class="src-badge ${evt.source === 'live' ? 'live' : 'cache'}">${evt.source === 'live' ? 'canlı' : 'önbellek'}</span>
    <span class="tick-price">${tl(it.price)}</span>`;
  ticker.prepend(row);
  while (ticker.children.length > 5) ticker.lastElementChild.remove();
}

function onScan(evt) {
  const st = SCAN_STATUS[evt.status] || ['kontrol edildi', ''];
  const now = $('#scan-now-text');
  now.innerHTML = `${esc(evt.name)} <span class="now-status ${st[1]}">— ${esc(st[0])}</span>`;
  setProgress({
    pct: evt.total ? (evt.done / evt.total) * 100 : 0,
    text: `${evt.done} / ${evt.total} model`,
    indeterminate: evt.total === 0,
  });
}

function onResults(evt) {
  state.items = Array.isArray(evt.items) ? evt.items : [];
  state.summary = evt.summary || null;
  state.resultsReady = true;
  state.listLimit = 24;
  renderResults();
}

function onDone(evt) {
  state.scanning = false;
  if (evt.summary) state.summary = evt.summary;
  const s = state.summary || {};
  setStage('done');
  $('.scan-card').classList.add('complete');
  setProgress({ pct: 100, text: '', indeterminate: false });
  $('#scan-title').textContent = s.eligible > 0 ? `${s.eligible} uygun telefon bulundu!` : 'Tarama tamamlandı';
  $('#scan-message').textContent = s.eligible > 0
    ? `${s.scannedLive || 0} model internetten canlı tarandı${s.cachedHits ? `, ${s.cachedHits} model ağ hatası nedeniyle son kayıttan tamamlandı` : ''}. En iyi eşleşmeler hazırlanıyor…`
    : 'Kriterlere uyan bir model çıkmadı; önerileri birazdan göstereceğiz.';
  const now = $('#scan-now-text');
  now.textContent = 'Tamamlandı';
  const seq = state.searchSeq;
  setTimeout(() => {
    if (seq !== state.searchSeq) return; // bu arada yeni bir arama başladıysa karışma
    $('#scan').classList.add('hidden');
    const results = $('#results');
    results.classList.remove('hidden');
    renderResults();
    scrollToEl(results);
  }, 520);
}

function onServerError(evt) {
  state.scanning = false;
  failScanWithRetry(evt.message || 'Sunucu tarafında bir hata oluştu.');
}
