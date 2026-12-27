/* ==========================================================================
   En İyi Tel — bağımsız telefon asistanı sayfası
   ========================================================================== */
import { $, esc, icon, tl, fmtNum, toast } from './util.js';
import { buildWatchButton } from './watchlist.js';

const CHAT_WELCOME = 'Merhaba! Telefon modelleri, teknik özellikler, fiyatlar, karşılaştırmalar, marka tarihi ve anket sonuçları hakkında sorabilirsin.';
const CHAT_WATCH_KEY = 'eniyitel_watchlist_v1';
const cleanChatId = (v) => String(v ?? '').replace(/[^\d]/g, '').slice(0, 24);

const state = {
  chat: {
    messages: [],
    history: [],
    busy: false,
    pending: null,
    context: null,
    contextDismissed: false,
  },
  chatAvailable: false,
  usage: null,
};

async function fetchJson(url, options) {
  try {
    const res = await fetch(url, options);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
  } catch (err) {
    console.error('[asistan]', url, err.message);
    return null;
  }
}

function fmtChatText(s) {
  return esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/^#{1,3}\s*(.+)$/gm, '<b>$1</b>')
    .replace(/^\s*[-*]\s+/gm, '• ')
    .replace(/\r?\n/g, '<br>');
}

function readChatWatchlist() {
  try {
    const arr = JSON.parse(localStorage.getItem(CHAT_WATCH_KEY) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function chatContextPayload() {
  const ctx = state.chat.context;
  if (!ctx) return undefined;
  const payload = { page: 'assistant' };
  if (ctx.phoneId) payload.phoneId = ctx.phoneId;
  if (Array.isArray(ctx.watchlistIds) && ctx.watchlistIds.length) payload.watchlistIds = ctx.watchlistIds;
  if (ctx.criteria) payload.criteria = ctx.criteria;
  return payload;
}

function parseChatCriteriaFromUrl() {
  let params;
  try { params = new URLSearchParams(location.search); } catch { return null; }
  const keys = ['min', 'max', 'brands', 'foldable', 'w', 'p', 'profileName'];
  if (!keys.some((k) => params.has(k))) return null;
  const toBudget = (v) => {
    const n = Number(v);
    return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
  };
  let min = toBudget(params.get('min')) || 0;
  let max = toBudget(params.get('max'));
  if (min && max && min > max) [min, max] = [max, min];
  const brands = String(params.get('brands') || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter((s) => /^[a-z0-9-]{1,40}$/.test(s))
    .slice(0, 12);
  const foldable = ['1', 'true'].includes(String(params.get('foldable') || '').toLowerCase());
  let weights = {};
  if (params.get('w')) {
    try {
      const raw = JSON.parse(params.get('w'));
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        for (const [key, value] of Object.entries(raw)) {
          const n = Number(value);
          if (/^[a-z][a-zA-Z0-9]{1,24}$/.test(key) && Number.isFinite(n) && n > 0 && n <= 100) weights[key] = n;
        }
      }
    } catch { weights = {}; }
  }
  if (!min && !max && !brands.length && !foldable && !Object.keys(weights).length) return null;
  const profileName = params.get('profileName') ? String(params.get('profileName')).slice(0, 60) : null;
  return {
    min,
    max,
    foldable,
    brands,
    ...(Object.keys(weights).length ? { weights } : {}),
    ...(profileName ? { profileName } : {}),
  };
}

function chatCriteriaText(c) {
  if (!c) return '';
  const bits = [];
  if (c.min && c.max) bits.push(`${tl(c.min)}–${tl(c.max)}`);
  else if (c.max != null) bits.push(`${tl(c.max)}’ye kadar`);
  else if (c.min > 0) bits.push(`${tl(c.min)} ve üzeri`);
  if (c.foldable) bits.push('Katlanabilir');
  if (Array.isArray(c.brands) && c.brands.length) {
    bits.push(c.brands.length <= 2 ? c.brands.join(', ') : `${c.brands.length} marka`);
  }
  if (c.profileName) bits.push(c.profileName);
  return bits.join(' · ') || 'Arama kriterleri';
}

function renderChatContext() {
  const el = $('#ai-chat-context');
  if (!el) return;
  const ctx = state.chatAvailable ? state.chat.context : null;
  if (!ctx || (!ctx.phoneId && !(ctx.watchlistIds || []).length && !ctx.criteria)) {
    el.classList.add('hidden');
    el.innerHTML = '';
    return;
  }
  const chips = [];
  if (ctx.phoneId) {
    chips.push(`<span class="ai-context-chip">${icon('display')} ${esc(ctx.phoneName || `Telefon #${ctx.phoneId}`)}</span>`);
  }
  if ((ctx.watchlistIds || []).length) {
    chips.push(`<span class="ai-context-chip">${icon('watch')} İzleme listesi · ${ctx.watchlistIds.length} telefon</span>`);
  }
  if (ctx.criteria) {
    chips.push(`<span class="ai-context-chip">${icon('search')} ${esc(chatCriteriaText(ctx.criteria))}</span>`);
  }
  el.innerHTML = `<span class="ai-context-label">${icon('info')} Bağlam</span>${chips.join('')}<button type="button" class="link-btn" id="ai-context-clear">Bağlamı temizle</button>`;
  el.classList.remove('hidden');
}

async function refreshChatContext() {
  if (state.chat.contextDismissed) {
    state.chat.context = null;
    renderChatContext();
    return;
  }
  let phoneId = null;
  try { phoneId = cleanChatId(new URLSearchParams(location.search).get('phone')) || null; } catch { /* adres okunamadı */ }
  const criteria = parseChatCriteriaFromUrl();
  const entries = readChatWatchlist();
  const watchlistIds = [];
  let phoneName = null;
  for (const item of entries) {
    const id = cleanChatId(item?.id);
    if (!id) continue;
    if (!watchlistIds.includes(id)) watchlistIds.push(id);
    if (phoneId && id === phoneId && item?.name) phoneName = String(item.name).slice(0, 120);
    if (watchlistIds.length >= 12) break;
  }
  if (phoneId && !phoneName) {
    try {
      const data = await fetchJson(`/api/phones?ids=${encodeURIComponent(phoneId)}`);
      const found = Array.isArray(data?.items) ? data.items.find((x) => String(x.id) === phoneId) : null;
      if (found?.name) phoneName = String(found.name);
    } catch { /* ad bulunamazsa kimlikle gösterilir */ }
  }
  if (state.chat.contextDismissed) return;
  state.chat.context = phoneId || watchlistIds.length || criteria
    ? { phoneId, phoneName, watchlistIds, criteria }
    : null;
  renderChatContext();
}

function initAiChat(status) {
  state.chatAvailable = !!status?.enabled;
  const modelEl = $('#ai-chat-model');
  if (modelEl) {
    modelEl.textContent = state.chatAvailable
      ? (status.models?.length > 1 ? 'Ücretsiz modeller · yedekli · canlı akış' : `Ücretsiz model${status.model ? ' · ' + status.model : ''} · canlı akış`)
      : 'Şu an kapalı';
  }
  if (!state.chatAvailable) {
    const log = $('#ai-chat-log');
    if (log) {
      log.innerHTML = `<div class="ai-chat-msg assistant error">
        <div class="ai-chat-avatar">${icon('warn')}</div>
        <div class="ai-chat-bubble"><div class="ai-error">${icon('warn')}<span>Yapay zekâ asistanı şu an kullanılamıyor. Telefon arama, modeller ve diğer sayfalar çalışmaya devam ediyor.</span></div></div>
      </div>`;
    }
  } else {
    renderChat();
  }
  renderChatContext();
  updateChatControls();
}

function updateChatControls() {
  const disabled = state.chat.busy || !state.chatAvailable;
  const send = $('#ai-chat-send');
  const input = $('#ai-chat-input');
  const reset = $('#ai-chat-reset');
  if (send) send.disabled = disabled;
  if (input) input.disabled = disabled;
  reset?.classList.toggle('hidden', state.chat.busy || !state.chat.messages.length);
}

function chatPreselectHtml(m) {
  const list = Array.isArray(m.preselect) ? m.preselect : [];
  if (!list.length) return '';
  const cards = list.map((p) => {
    const price = p.price ? tl(p.price) : null;
    return `<div class="ai-preselect-card">
      <div class="ai-preselect-info">
        <b>${esc(p.name || 'Telefon')}</b>
        <small>${esc([p.makerName, price].filter(Boolean).join(' · ') || 'Fiyat bilgisi önbellekte yok')}</small>
      </div>
      <div class="ai-preselect-actions">
        <button type="button" class="ai-phone-chip" data-chat-phone="${esc(p.id)}">${icon('display')} Detay</button>
        ${buildWatchButton({ id: p.id, name: p.name || 'Telefon', makerName: p.makerName || '', price: p.price ?? null }, { variant: 'icon' })}
      </div>
    </div>`;
  }).join('');
  return `<div class="ai-preselect" aria-label="AI ön seçimi">
    <div class="ai-preselect-head">
      <span class="ai-badge">${icon('spark')} AI ön seçimi</span>
      <span>Yanıttaki kaynaklardan öne çıkanlar</span>
    </div>
    <div class="ai-preselect-grid">${cards}</div>
  </div>`;
}

function renderChat() {
  const log = $('#ai-chat-log');
  if (!log) return;
  const parts = [];
  if (state.chatAvailable) {
    parts.push(`<div class="ai-chat-msg assistant welcome">
      <div class="ai-chat-avatar">${icon('spark')}</div>
      <div class="ai-chat-bubble">${fmtChatText(CHAT_WELCOME)}</div>
    </div>`);
  }
  for (const m of state.chat.messages) {
    if (m.role === 'user') {
      parts.push(`<div class="ai-chat-msg user"><div class="ai-chat-bubble">${esc(m.content).replace(/\n/g, '<br>')}</div></div>`);
      continue;
    }
    if (m.error) {
      parts.push(`<div class="ai-chat-msg assistant error">
        <div class="ai-chat-avatar">${icon('warn')}</div>
        <div class="ai-chat-bubble"><div class="ai-error">${icon('warn')}<span>${esc(m.content)}</span></div></div>
      </div>`);
      continue;
    }
    const preselect = chatPreselectHtml(m);
    const preselectedIds = new Set((Array.isArray(m.preselect) ? m.preselect : []).map((p) => String(p.id)));
    const restPhones = (Array.isArray(m.phones) ? m.phones : []).filter((p) => !preselectedIds.has(String(p.id)));
    const phones = restPhones.length
      ? `<div class="ai-chat-phones">${restPhones.map((p) => `<button type="button" class="ai-phone-chip" data-chat-phone="${esc(p.id)}">${icon('display')} ${esc(p.name)}${p.price ? ` · ${tl(p.price)}` : ''}</button>`).join('')}</div>`
      : '';
    const ctxBits = [];
    if (m.contextUsed?.phoneId) ctxBits.push('telefon');
    if (m.contextUsed?.watchlistCount > 0) ctxBits.push('izleme listesi');
    if (m.contextUsed?.hasCriteria) ctxBits.push('arama kriterleri');
    const providerBit = m.provider ? ` · ${esc(m.provider)}` : '';
    const meta = m.used
      ? `<div class="ai-chat-meta">${icon('globe')} GSMArena + Akakçe verilerine dayanır${ctxBits.length ? ` · bağlam: ${esc(ctxBits.join(', '))}` : ''}${m.model ? ` · ${esc(m.model)}${providerBit}` : ''}</div>`
      : '';
    const fbIndex = state.chat.messages.indexOf(m);
    const feedback = `
      <div class="ai-chat-feedback" data-feedback-for="${fbIndex}">
        <span>Yanıt faydalı mıydı?</span>
        <button type="button" class="fb-btn ${m.feedback === 'up' ? 'active' : ''}" data-chat-feedback="up" data-index="${fbIndex}" aria-pressed="${m.feedback === 'up'}" title="Faydalı" aria-label="Bu yanıtı beğendim">👍</button>
        <button type="button" class="fb-btn ${m.feedback === 'down' ? 'active' : ''}" data-chat-feedback="down" data-index="${fbIndex}" aria-pressed="${m.feedback === 'down'}" title="Faydalı değil" aria-label="Bu yanıtı beğenmedim">👎</button>
      </div>`;
    parts.push(`<div class="ai-chat-msg assistant">
      <div class="ai-chat-avatar">${icon('spark')}</div>
      <div class="ai-chat-bubble">${fmtChatText(m.content)}${preselect}${phones}${meta}${feedback}</div>
    </div>`);
  }
  if (state.chat.pending) {
    const p = state.chat.pending;
    const hasText = !!p.content;
    parts.push(`<div class="ai-chat-msg assistant streaming">
      <div class="ai-chat-avatar">${icon('spark')}</div>
      <div class="ai-chat-bubble">
        <div class="ai-chat-stream-status${hasText ? ' hidden' : ''}" id="ai-chat-stream-status">
          <span class="ai-spinner"></span><span data-stream-status>${esc(p.status || 'Katalog ve kaynaklar kontrol ediliyor…')}</span>
        </div>
        <div class="ai-chat-stream-text${hasText ? '' : ' hidden'}" id="ai-chat-stream-text">${hasText ? fmtChatText(p.content) : ''}<span class="ai-cursor" aria-hidden="true"></span></div>
      </div>
    </div>`);
  }
  log.innerHTML = parts.join('');
  log.scrollTop = log.scrollHeight;
}

function updateStreamingUi() {
  const p = state.chat.pending;
  if (!p) return;
  const statusEl = $('#ai-chat-stream-status');
  const textEl = $('#ai-chat-stream-text');
  if (!statusEl || !textEl) {
    renderChat();
    return;
  }
  const hasText = !!p.content;
  statusEl.classList.toggle('hidden', hasText);
  textEl.classList.toggle('hidden', !hasText);
  const statusSpan = statusEl.querySelector('[data-stream-status]');
  if (statusSpan) statusSpan.textContent = p.status || 'Katalog ve kaynaklar kontrol ediliyor…';
  textEl.innerHTML = hasText ? fmtChatText(p.content) + '<span class="ai-cursor" aria-hidden="true"></span>' : '';
  const log = $('#ai-chat-log');
  if (log) log.scrollTop = log.scrollHeight;
}

function applyChatResult(data) {
  state.chat.history.push({ role: 'assistant', content: data.answer });
  if (state.chat.history.length > 8) state.chat.history = state.chat.history.slice(-8);
  state.chat.messages.push({
    role: 'assistant',
    content: data.answer,
    phones: Array.isArray(data.phones) ? data.phones : [],
    preselect: Array.isArray(data.preselect) ? data.preselect : [],
    model: data.model || null,
    provider: data.provider || null,
    used: Array.isArray(data.toolsUsed) && data.toolsUsed.length > 0,
    contextUsed: data.contextUsed || null,
    feedback: null,
  });
}

/* ------------------------------ geri bildirim & kalite paneli ------------------------------ */

async function sendFeedback(index, rating) {
  const msg = state.chat.messages[index];
  if (!msg || msg.feedback === rating) return;
  const payload = {
    rating,
    provider: msg.provider || null,
    model: msg.model || null,
    note: null,
    messageId: `m${index}`,
  };
  msg.feedback = rating;
  renderChat();
  try {
    const res = await fetch('/api/ai/feedback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    toast(rating === 'up' ? 'Teşekkürler! Yanıtı beğendiğini kaydettik.' : 'Geri bildirimin kaydedildi; yanıtları iyileştireceğiz.');
  } catch (err) {
    console.error('[asistan] geri bildirim', err);
    msg.feedback = null;
    renderChat();
    toast('Geri bildirim gönderilemedi.');
  }
}

function renderUsagePanel() {
  const el = $('#ai-usage-panel');
  if (!el) return;
  const u = state.usage;
  if (!u || (!u.status?.enabled && !u.feedback?.total)) {
    el.classList.add('hidden');
    el.innerHTML = '';
    return;
  }
  const parts = [];
  const totals = u.usage?.totals;
  if (totals) {
    const tried = (totals.attempts || 0) + (totals.successes || 0);
    parts.push(`<span class="ai-usage-chip">${icon('spark')} <b>${totals.successes || 0}</b> yanıt${tried ? ` · %${totals.successRate ?? 100} başarı` : ''}</span>`);
    if (totals.promptTokens || totals.completionTokens) {
      parts.push(`<span class="ai-usage-chip">${icon('chart')} ${fmtCompactTokens((totals.promptTokens || 0) + (totals.completionTokens || 0))} token</span>`);
    }
  }
  if (u.feedback?.total) {
    parts.push(`<span class="ai-usage-chip">${icon('check')} 👍 ${u.feedback.up}</span>`);
    parts.push(`<span class="ai-usage-chip">${icon('x')} 👎 ${u.feedback.down}</span>`);
  }
  const health = Array.isArray(u.providers) ? u.providers : [];
  for (const h of health) {
    if (h.state === 'closed') continue;
    parts.push(`<span class="ai-usage-chip warn">${icon('warn')} ${esc(h.provider)} ${h.state === 'open' ? 'geçici beklemede' : 'kontrol ediliyor'}</span>`);
  }
  const models = Array.isArray(u.usage?.models) ? u.usage.models.slice(0, 4) : [];
  const modelRows = models.map((m) => {
    const rate = m.successRate == null ? '—' : `%${fmtNum(m.successRate, 1)}`;
    const tried = (m.attempts || 0) + (m.successes || 0);
    return `<li><span class="ai-usage-model">${esc(m.model)}</span><span class="ai-usage-rate">${rate} · ${tried} deneme</span></li>`;
  }).join('');
  el.innerHTML = `
    <div class="ai-usage-head">
      <h2>Asistan kalite paneli</h2>
      <span>Son 7 gün · anonim kullanım özeti</span>
    </div>
    <div class="ai-usage-chips">${parts.join('')}</div>
    ${modelRows ? `<ul class="ai-usage-models">${modelRows}</ul>` : ''}
  `;
  el.classList.remove('hidden');
}

function fmtCompactTokens(n) {
  const v = Number(n) || 0;
  if (v >= 1_000_000) return `${fmtNum(v / 1_000_000, 1)}M`;
  if (v >= 1000) return `${fmtNum(v / 1000, 1)}B`;
  return fmtNum(v);
}

async function loadUsageSummary() {
  const data = await fetchJson('/api/ai/usage');
  if (data) state.usage = data;
  renderUsagePanel();
}

async function readNdjsonStream(res, onEvent) {
  const parseLine = (line) => {
    const s = String(line || '').trim();
    if (!s) return;
    try { onEvent(JSON.parse(s)); } catch { /* bozuk satırı atla */ }
  };
  if (!res.body || typeof res.body.getReader !== 'function') {
    const text = await res.text();
    for (const line of text.split('\n')) parseLine(line);
    return;
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let idx;
    while ((idx = buffer.indexOf('\n')) >= 0) {
      parseLine(buffer.slice(0, idx));
      buffer = buffer.slice(idx + 1);
    }
  }
  buffer += decoder.decode();
  if (buffer.trim()) parseLine(buffer);
}

async function requestChatJson(payload) {
  const res = await fetch('/api/ai/chat', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.answer) throw new Error(data?.error || 'Asistan şu an yanıt veremiyor. Biraz sonra tekrar dene.');
  return data;
}

async function sendChatMessage(raw) {
  const text = String(raw ?? '').trim().slice(0, 500);
  if (!text || state.chat.busy) return;
  if (!state.chatAvailable) {
    toast('Yapay zekâ asistanı şu an kullanılamıyor.');
    return;
  }
  const input = $('#ai-chat-input');
  state.chat.busy = true;
  state.chat.messages.push({ role: 'user', content: text });
  state.chat.history.push({ role: 'user', content: text });
  if (state.chat.history.length > 8) state.chat.history = state.chat.history.slice(-8);
  if (input) {
    input.value = '';
    input.style.height = 'auto';
  }
  state.chat.pending = { content: '', status: 'Katalog ve kaynaklar kontrol ediliyor…' };
  renderChat();
  updateChatControls();
  try {
    const payload = { messages: state.chat.history.slice(-8) };
    const context = chatContextPayload();
    if (context) payload.context = context;

    let doneResult = null;
    let streamError = null;
    const handleEvent = (ev) => {
      if (!ev || typeof ev !== 'object') return;
      if (ev.type === 'delta' && typeof ev.text === 'string') {
        state.chat.pending.content += ev.text;
        updateStreamingUi();
      } else if (ev.type === 'reset') {
        state.chat.pending.content = '';
        updateStreamingUi();
      } else if (ev.type === 'status' && ev.message) {
        state.chat.pending.status = String(ev.message);
        updateStreamingUi();
      } else if (ev.type === 'done' && ev.result) {
        doneResult = ev.result;
      } else if (ev.type === 'error') {
        streamError = new Error(ev.error || 'Asistan şu an yanıt veremiyor. Biraz sonra tekrar dene.');
      }
    };

    const res = await fetch('/api/ai/chat/stream', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => null);
      if ([404, 405, 501].includes(res.status)) {
        doneResult = await requestChatJson(payload);
      } else {
        throw new Error(data?.error || 'Asistan şu an yanıt veremiyor. Biraz sonra tekrar dene.');
      }
    } else {
      const ctype = String(res.headers?.get?.('content-type') || '');
      if (ctype.includes('ndjson')) {
        await readNdjsonStream(res, handleEvent);
      } else {
        const rawText = await res.text();
        let data = null;
        try { data = JSON.parse(rawText); } catch { data = null; }
        if (data?.answer) {
          doneResult = data;
        } else {
          for (const line of rawText.split('\n')) {
            const s = line.trim();
            if (!s) continue;
            try { handleEvent(JSON.parse(s)); } catch { /* bozuk satırı atla */ }
          }
        }
      }
    }
    if (streamError) throw streamError;
    if (!doneResult?.answer) throw new Error('Asistan şu an yanıt veremiyor. Biraz sonra tekrar dene.');
    state.chat.pending = null;
    applyChatResult(doneResult);
  } catch (err) {
    console.error('[ai-chat]', err);
    const last = state.chat.history[state.chat.history.length - 1];
    if (last && last.role === 'user' && last.content === text) state.chat.history.pop();
    state.chat.messages.push({ role: 'assistant', content: err.message || 'Bağlantı hatası. Biraz sonra tekrar dene.', error: true });
  } finally {
    state.chat.busy = false;
    state.chat.pending = null;
    renderChat();
    updateChatControls();
    const log = $('#ai-chat-log');
    if (log) log.scrollTop = log.scrollHeight;
  }
}

function bindChatEvents() {
  const form = $('#ai-chat-form');
  const input = $('#ai-chat-input');
  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    sendChatMessage(input?.value);
  });
  input?.addEventListener('input', () => {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 150) + 'px';
  });
  input?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendChatMessage(input.value);
    }
  });
  $('#ai-chat-reset')?.addEventListener('click', () => {
    if (state.chat.busy) return;
    state.chat.messages = [];
    state.chat.history = [];
    renderChat();
    updateChatControls();
  });
  $('#ai-chat-context')?.addEventListener('click', (e) => {
    if (!e.target.closest('#ai-context-clear')) return;
    state.chat.contextDismissed = true;
    state.chat.context = null;
    try {
      const url = new URL(location.href);
      for (const key of ['phone', 'min', 'max', 'brands', 'foldable', 'w', 'p', 'profileName']) {
        url.searchParams.delete(key);
      }
      history.replaceState(null, '', url.pathname + url.search + url.hash);
    } catch { /* adres güncellenemediyse bağlam yine de temizlendi */ }
    renderChatContext();
    toast('Sohbet bağlamı temizlendi.');
  });
  document.addEventListener('watchlist:change', () => {
    refreshChatContext();
  });
  $('#ai-chat-log')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-chat-phone]');
    if (btn) {
      const id = cleanChatId(btn.dataset.chatPhone);
      if (id) location.href = '/telefon/' + encodeURIComponent(id);
      return;
    }
    const fb = e.target.closest('[data-chat-feedback]');
    if (fb) {
      const idx = Number(fb.dataset.index);
      if (Number.isInteger(idx) && idx >= 0) sendFeedback(idx, fb.dataset.chatFeedback);
    }
  });
}

async function init() {
  bindChatEvents();
  const status = await fetchJson('/api/ai/status');
  initAiChat(status);
  await refreshChatContext();
  loadUsageSummary(); // kalite paneli arka planda yüklenir
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
