/* ==========================================================================
   En İyi Tel — canlı tarama akışı (NDJSON olayları, dalga devamı, durdurma, yeniden deneme)
   ========================================================================== */
import { $, $$, esc, icon, tl, fmtNum, toast, scrollToEl } from './util.js';
import {
  state, STAGE_ORDER, STAGE_LABELS, STAGE_TITLES, SCAN_STATUS, MAX_SCAN_RETRIES, SCAN_RETRY_DELAYS,
} from './state.js';
import { resetAiExplainPanel } from './ai.js';
import { updateCompareBar, renderResults } from './render.js';
import { parseCriteriaFromUrl } from './navigation.js';
import { fetchHealth } from './api.js';

function resetScanCardUI() {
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
  const actions = $('#scan-actions');
  const stopBtn = $('#scan-stop');
  actions?.classList.toggle('hidden', !state.scanning);
  if (stopBtn) {
    stopBtn.disabled = false;
    stopBtn.classList.remove('hidden');
    stopBtn.innerHTML = `${icon('x')}<span>Taramayı Durdur</span>`;
  }
}

export function resetScanUI() {
  state.scan = {
    stage: 'idle', done: 0, total: 0, candidates: 0, found: 0, warnings: [], hitIds: new Set(),
    sessionId: null, hasMore: false, remaining: 0, stopped: false,
    stopRequested: false, stopSent: false, failed: false, continuation: false,
  };
  resetScanCardUI();
}

/** Aynı tarama oturumunun sonraki dalgası için tarama kartını sıfırlar; önceki sonuçlar korunur. */
function prepareContinuationUI() {
  state.scan.stage = 'idle';
  state.scan.done = 0;
  state.scan.found = 0;
  state.scan.warnings = [];
  state.scan.hitIds = new Set();
  state.scan.stopped = false;
  state.scan.stopRequested = false;
  state.scan.stopSent = false;
  state.scan.failed = false;
  state.scan.continuation = true;
  resetScanCardUI();
}

async function refreshSourceHealth() {
  const el = $('#source-health');
  if (!el) return;
  try {
    const h = await fetchHealth();
    const src = h?.sources || {};
    const ak = src.akakce || {};
    const eff = src.gsmarenaEffective || 'ok';
    const pills = [];
    if (ak.state === 'cooldown' || Number(ak.cooldownRemainingMs) > 0) {
      const mins = Math.max(1, Math.ceil((Number(ak.cooldownRemainingMs) || 0) / 60000));
      pills.push(`<span class="src-pill warn">${icon('warn')} Akakçe geçici beklemede (${mins} dk)</span>`);
    } else {
      pills.push(`<span class="src-pill ok">${icon('check')} Akakçe canlı</span>`);
    }
    if (eff === 'reader-fallback') {
      pills.push(`<span class="src-pill warn">${icon('warn')} GSMArena doğrudan sınırlı · okuyucu yedeği devrede</span>`);
    } else if (eff === 'cooldown') {
      pills.push(`<span class="src-pill warn">${icon('warn')} GSMArena geçici beklemede</span>`);
    } else {
      pills.push(`<span class="src-pill ok">${icon('check')} GSMArena canlı</span>`);
    }
    el.innerHTML = `<span class="src-health-label">Kaynak durumu</span>${pills.join('')}`;
  } catch {
    // Sağlık bilgisi kritik değil; sessizce yoksay
  }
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
  state.searchSeq++;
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
  refreshSourceHealth();

  const params = new URLSearchParams();
  if (c.brands.length) params.set('brands', c.brands.join(','));
  if (c.min > 0) params.set('min', String(c.min));
  if (c.max != null) params.set('max', String(c.max));
  params.set('w', JSON.stringify(c.weights));
  if (c.foldable) params.set('foldable', '1');
  params.set('mode', c.mode || state.scanMode || 'dengeli');
  if (c.allBrands && !c.brands.length) params.set('allBrands', '1');
  if (c.live != null && c.live !== '') params.set('live', String(c.live));

  if (state.controller) state.controller.abort();
  const controller = new AbortController();
  state.controller = controller;

  try {
    await consumeStream('/api/recommend?' + params.toString(), controller);
  } catch (err) {
    if (err.name === 'AbortError') return;
    console.error(err);
    state.scanning = false;
    failScanWithRetry('Sunucuya ulaşılamadı ya da bağlantı koptu.');
  }
}

/** Sonuç ekranındaki "Daha fazla model tara" düğmesi: aynı oturumun sonraki dalgasını çalıştırır. */
export async function continueScan() {
  if (state.scanning) return;
  const sessionId = state.scan.sessionId;
  if (!sessionId) {
    toast('Tarama oturumu sona erdi; aramayı yeniden başlat.');
    return;
  }
  clearTimeout(state.scanRetryTimer);
  state.scanRetryTimer = null;
  state.scanRetryCount = 0;
  state.scanning = true;
  prepareContinuationUI();
  resetAiExplainPanel();
  $('#scan').classList.remove('hidden');
  $('#results').classList.add('hidden');
  updateCompareBar();
  refreshSourceHealth();
  scrollToEl($('#scan'));

  if (state.controller) state.controller.abort();
  const controller = new AbortController();
  state.controller = controller;

  try {
    await consumeStream('/api/recommend?sessionId=' + encodeURIComponent(sessionId), controller, { continuation: true });
  } catch (err) {
    if (err.name === 'AbortError') return;
    console.error(err);
    state.scanning = false;
    restorePreviousResults('Kalan modeller taranamadı; sonuçlar şu ana kadar taranan modelleri gösteriyor.');
  }
}

async function consumeStream(url, controller, { continuation = false } = {}) {
  const res = await fetch(url, {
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
  if (state.scanning) {
    if (continuation) restorePreviousResults('Bağlantı beklenmedik şekilde sona erdi; kalan modeller taranamadı.');
    else finishScanWithoutDone();
  }
}

function hideScanActions() {
  $('#scan-actions')?.classList.add('hidden');
  $('#scan-retry')?.classList.add('hidden');
}

function restorePreviousResults(message) {
  state.scanning = false;
  hideScanActions();
  if (state.resultsReady) {
    $('#scan').classList.add('hidden');
    const results = $('#results');
    results.classList.remove('hidden');
    renderResults();
    if (message) toast(message);
  } else {
    failScanWithRetry(message || 'Bağlantı beklenmedik şekilde sona erdi.');
  }
}

function finishScanWithoutDone() {
  state.scanning = false;
  hideScanActions();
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
  hideScanActions();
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

async function sendStopRequest() {
  const sessionId = state.scan.sessionId;
  if (!sessionId || state.scan.stopSent) return;
  state.scan.stopSent = true;
  try {
    await fetch('/api/recommend/stop', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ sessionId }),
    });
  } catch (err) {
    state.scan.stopSent = false;
    console.warn('Durdurma isteği gönderilemedi', err);
  }
}

/** Çalışan canlı taramayı güvenle durdurur; o ana kadar bulunan sonuçlar korunur. */
export function stopScan() {
  if (!state.scanning || state.scan.stopRequested) return;
  state.scan.stopRequested = true;
  const btn = $('#scan-stop');
  if (btn) {
    btn.disabled = true;
    btn.innerHTML = `${icon('clock')}<span>Durduruluyor…</span>`;
  }
  if (state.scan.sessionId) sendStopRequest();
  // Henüz aday listesi/sessionId gelmediyse candidates olayında istek gönderilir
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
  } else if (evt.stage === 'enrich' && evt.progress && evt.progress.total) {
    setProgress({
      pct: (evt.progress.done / evt.progress.total) * 100,
      text: `${evt.progress.done} / ${evt.progress.total} model`,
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
  refreshSourceHealth();
}

function onCandidates(evt) {
  state.scan.candidates = evt.total || 0;
  if (evt.sessionId) state.scan.sessionId = evt.sessionId;
  state.scan.mode = evt.mode || state.scan.mode || 'dengeli';
  state.scan.modeLabel = evt.modeLabel || null;
  state.scan.maxLive = evt.maxLive || null;
  if (state.scan.stopRequested && !state.scan.stopSent) sendStopRequest();
  const modeBit = evt.modeLabel ? `${evt.modeLabel} mod · en fazla ${fmtNum(evt.maxLive || 0)} model canlı taranacak. ` : '';
  $('#scan-message').textContent = `${evt.message || ''} ${modeBit}Şimdi fiyatlar ve teknik özellikler kontrol ediliyor…`.trim();
  setProgress({ pct: 0, text: `${fmtNum(evt.total)} aday`, indeterminate: false });
}

function onHit(evt) {
  const it = evt.item;
  if (!it || state.scan.hitIds.has(it.id)) return;
  state.scan.hitIds.add(it.id);
  state.scan.found++;
  const ticker = $('#scan-ticker');
  const row = document.createElement('div');
  row.className = 'tick-row';
  row.innerHTML = `<span class="tick-thumb">${it.image ? `<img src="${esc(it.image)}" alt="" width="30" height="30" referrerpolicy="no-referrer" loading="lazy">` : icon('display')}</span>
    <span class="tick-name">${esc(it.name)}</span>
    <span class="src-badge ${evt.source === 'live' ? 'live' : 'cache'}">${evt.source === 'live' ? 'canlı' : 'önbellek'}</span>
    <span class="tick-price">${tl(it.price)}</span>`;
  ticker.prepend(row);
  while (ticker.children.length > 5) ticker.lastElementChild.remove();
}

function onScan(evt) {
  const st = SCAN_STATUS[evt.status] || ['kontrol edildi', ''];
  const now = $('#scan-now-text');
  now.innerHTML = `${esc(evt.name)} <span class="now-status ${st[1]}">· ${esc(st[0])}</span>`;
  state.scan.done = evt.done || 0;
  state.scan.total = evt.total || 0;
  setProgress({
    pct: evt.total ? (evt.done / evt.total) * 100 : 0,
    text: `${evt.done} / ${evt.total} model`,
    indeterminate: evt.total === 0,
  });
}

function reconcileCompare() {
  if (!state.compare.size) return;
  const byId = new Map(state.items.map((it) => [String(it.id), it]));
  for (const id of [...state.compare.keys()]) {
    const it = byId.get(String(id));
    if (it) state.compare.set(String(id), it);
    else state.compare.delete(String(id));
  }
}

function onResults(evt) {
  state.items = Array.isArray(evt.items) ? evt.items : [];
  state.summary = evt.summary || null;
  state.resultsReady = true;
  state.listLimit = 24;
  if (state.summary?.sessionId) state.scan.sessionId = state.summary.sessionId;
  reconcileCompare();
  renderResults();
}

function onDone(evt) {
  if (state.scan.failed) return;
  state.scanning = false;
  hideScanActions();
  if (evt.summary) state.summary = evt.summary;
  const s = state.summary || {};
  if (s.sessionId) state.scan.sessionId = s.sessionId;
  state.scan.hasMore = !!s.hasMore;
  state.scan.remaining = s.remaining || 0;
  state.scan.stopped = !!s.stopped;
  setStage('done');
  $('.scan-card').classList.add('complete');
  setProgress({ pct: 100, text: '', indeterminate: false });

  let title;
  let message;
  const transparentBits = [];
  if (s.noPrice) transparentBits.push(`${fmtNum(s.noPrice)} modelde Akakçe'de fiyat bulunamadı`);
  if (s.outOfBudget) transparentBits.push(`${fmtNum(s.outOfBudget)} model bütçenin üzerinde`);
  if (s.belowBudget) transparentBits.push(`${fmtNum(s.belowBudget)} model bütçenin altında`);
  if (s.noSpecs) transparentBits.push(`${fmtNum(s.noSpecs)} modelde teknik özellik alınamadı`);
  if (s.errors) transparentBits.push(`${fmtNum(s.errors)} modelde veri hatası`);
  if (s.skipped || s.skippedModels) transparentBits.push(`${fmtNum(s.skipped || s.skippedModels)} aday arama sınırının dışında kaldı`);
  const transparentTail = transparentBits.length ? ` (${transparentBits.join(', ')})` : '';
  if (s.stopped) {
    title = 'Tarama durduruldu';
    message = `${s.scannedLive || 0} model canlı tarandı${s.remaining ? `, ${s.remaining} model taranmadı` : ''}. Aşağıda şu ana kadar bulunan sonuçlar var.`;
  } else if (s.hasMore) {
    title = s.eligible > 0 ? `${s.eligible} uygun telefon bulundu` : 'İlk dalga tamamlandı';
    message = `${s.modeLabel ? s.modeLabel + ' mod: ' : ''}${s.scannedLive || 0} model internetten canlı tarandı; ${s.remaining} model daha var. Daha iyi eşleşmeler için “Daha fazla model tara” düğmesini kullanabilirsin.`;
  } else if (s.eligible > 0) {
    title = `${s.eligible} uygun telefon bulundu!`;
    message = `${s.modeLabel ? s.modeLabel + ' mod: ' : ''}${s.scannedLive || 0} model internetten canlı tarandı${s.cachedHits ? `, ${s.cachedHits} model ağ hatası nedeniyle son kayıttan tamamlandı` : ''}${transparentTail}. En iyi eşleşmeler hazırlanıyor…`;
  } else if (s.budgetSuggestion?.message) {
    title = 'Uygun telefon bulunamadı';
    message = s.budgetSuggestion.message;
  } else if (s.modeSuggestion?.message) {
    title = 'Uygun telefon bulunamadı';
    message = s.modeSuggestion.message;
  } else {
    title = 'Tarama tamamlandı';
    message = `Kriterlere uyan bir model çıkmadı.${transparentTail ? ` Detay:${transparentTail.replace(/^\(|\)$/g, '')}` : ''} Önerileri birazdan göstereceğiz.`;
  }
  $('#scan-title').textContent = title;
  $('#scan-message').textContent = message;
  const now = $('#scan-now-text');
  now.textContent = s.stopped ? 'Durduruldu' : s.hasMore ? 'Dalga tamamlandı' : 'Tamamlandı';
  const seq = state.searchSeq;
  setTimeout(() => {
    if (seq !== state.searchSeq) return; // bu arada yeni bir arama başladıysa karışma
    $('#scan').classList.add('hidden');
    const results = $('#results');
    results.classList.remove('hidden');
    renderResults();
    scrollToEl(results);
    refreshSourceHealth();
  }, 520);
}

function onServerError(evt) {
  state.scan.failed = true;
  state.scanning = false;
  const message = evt.message || 'Sunucu tarafında bir hata oluştu.';
  if (state.scan.continuation && state.resultsReady) {
    restorePreviousResults(message);
    return;
  }
  failScanWithRetry(message);
}
