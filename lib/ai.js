import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR, BRANDS, BRAND_BY_SLUG } from './config.js';
import { PRIORITIES, PRIORITY_BY_KEY, PROFILES, PROFILE_BY_KEY } from './scoring.js';
import { CHAT_TOOLS, executeTool, collectPhoneRefs } from './ai-tools.js';
import { listModels } from './models.js';
import { createRateLimiter } from './rate-limit.js';
import { writeJsonAtomic } from './json-store.js';

const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_MODELS = [
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'openrouter/free',
  'google/gemma-4-31b-it:free',
  'z-ai/glm-5.3:free',
];
const TOKENHARBOR_BASE_URL = 'https://tokenharbor.ai';
const DEFAULT_TOKENHARBOR_MODELS = [
  'deepseek-v4.1-flash:free',
  'deepseek-v4-flash:free',
  'mimo-v2.6-flash:free',
  'mimo-v2.5:free',
];
const MAX_BUDGET = 100_000_000;

export class AiError extends Error {
  constructor(code, message, status = 503, extra = {}) {
    super(message);
    this.name = 'AiError';
    this.code = code;
    this.status = status;
    if (extra.upstreamStatus != null) this.upstreamStatus = extra.upstreamStatus;
    if (extra.retryAfterSec != null) this.retryAfterSec = extra.retryAfterSec;
  }
}

function envInt(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) ? n : fallback;
}

function parseModelList(value, fallback) {
  const list = String(value || '').split(',').map((m) => m.trim()).filter(Boolean);
  return list.length ? [...new Set(list)] : fallback;
}

/** Etkin AI sağlayıcıları: önce OpenRouter, hata/kesinti durumunda Token Harbor yedeği. */
export function getAiProviders() {
  const providers = [];
  const siteUrl = process.env.OPENROUTER_SITE_URL || 'http://localhost:3000';
  const openRouterKey = String(process.env.OPENROUTER_API_KEY || process.env.OPENROUTER_KEY || '').trim();
  if (openRouterKey) {
    const url = String(process.env.OPENROUTER_API_URL || OPENROUTER_URL).trim();
    providers.push({
      id: 'openrouter',
      name: 'OpenRouter',
      url,
      apiKey: openRouterKey,
      models: parseModelList(process.env.OPENROUTER_MODELS || process.env.OPENROUTER_MODEL, DEFAULT_MODELS),
      extraHeaders: { 'HTTP-Referer': siteUrl, 'X-Title': 'En Iyi Tel' },
    });
  }
  const tokenHarborKey = String(process.env.TOKENHARBOR_API_KEY || process.env.TOKENHARBOR_KEY || '').trim();
  if (tokenHarborKey) {
    const base = String(process.env.TOKENHARBOR_BASE_URL || TOKENHARBOR_BASE_URL).trim().replace(/\/+$/, '');
    const explicitUrl = String(process.env.TOKENHARBOR_API_URL || '').trim();
    const url = explicitUrl || (base.endsWith('/v1/chat/completions') ? base : `${base}/v1/chat/completions`);
    providers.push({
      id: 'tokenharbor',
      name: 'Token Harbor',
      url,
      apiKey: tokenHarborKey,
      models: parseModelList(process.env.TOKENHARBOR_MODELS || process.env.TOKENHARBOR_MODEL, DEFAULT_TOKENHARBOR_MODELS),
      extraHeaders: {},
    });
  }
  return providers;
}

export function getAiConfig() {
  const disabled = ['0', 'false', 'off', 'no'].includes(String(process.env.AI_ENABLED ?? '1').trim().toLowerCase());
  const providers = getAiProviders();
  const primary = providers[0] || null;
  return {
    enabled: !disabled && providers.length > 0,
    providers,
    apiKey: primary?.apiKey || '',
    models: primary?.models || [],
    timeoutMs: Math.max(1000, envInt('AI_REQUEST_TIMEOUT_MS', 18000)),
    totalTimeoutMs: Math.max(2000, envInt('AI_TOTAL_TIMEOUT_MS', 26000)),
    retryDelayMs: Math.max(0, envInt('AI_RETRY_DELAY_MS', 350)),
    parseCacheMs: Math.max(0, envInt('AI_PARSE_CACHE_MINUTES', 10)) * 60 * 1000,
    explainCacheMs: Math.max(0, envInt('AI_EXPLAIN_CACHE_HOURS', 24)) * 60 * 60 * 1000,
    rateLimit: Math.max(1, envInt('AI_RATE_LIMIT_PER_10MIN', 30)),
    siteUrl: process.env.OPENROUTER_SITE_URL || 'http://localhost:3000',
  };
}

export function getAiStatus() {
  const cfg = getAiConfig();
  const providers = cfg.enabled
    ? cfg.providers.map((p) => ({ id: p.id, name: p.name, model: p.models[0] || null, models: p.models }))
    : [];
  return {
    enabled: cfg.enabled,
    provider: providers[0]?.id || null,
    model: providers[0]?.model || null,
    models: providers[0]?.models || [],
    providers,
    fallbackProviders: providers.slice(1).map((p) => p.id),
    rateLimitPer10Min: cfg.rateLimit,
  };
}

/* ------------------------------------------------------------------ */
/* Önbellek, hız sınırı, kullanım kaydı                                 */
/* ------------------------------------------------------------------ */

const cacheStore = { parse: new Map(), explain: new Map() };
let usageChain = Promise.resolve();
const aiRateLimiter = createRateLimiter({ windowMs: 10 * 60 * 1000, maxBuckets: 5000 });

/* ------------------------------------------------------------------ */
/* Devre kesici (circuit breaker) + yapılandırılmış yedek günlüğü       */
/* ------------------------------------------------------------------ */

const breakerSettings = () => ({
  failures: Math.max(1, envInt('AI_CIRCUIT_FAILURES', 3)),
  cooldownMs: Math.max(5000, envInt('AI_CIRCUIT_COOLDOWN_MS', 60_000)),
});
const providerBreaker = new Map(); // providerId -> { failures, successes, opens, openUntil, lastError, lastErrorAt }

function breakerFor(providerId) {
  let st = providerBreaker.get(providerId);
  if (!st) {
    st = { failures: 0, successes: 0, opens: 0, openUntil: 0, lastError: null, lastErrorAt: 0 };
    providerBreaker.set(providerId, st);
  }
  return st;
}

/** Sağlayıcı sağlığı: kapalı/yarım açık/açık devre durumu ve hata sayıları. */
export function getAiProviderHealth() {
  const now = Date.now();
  return [...providerBreaker.entries()].map(([provider, st]) => ({
    provider,
    state: st.openUntil > now ? 'open' : st.failures > 0 ? 'half-open' : 'closed',
    failures: st.failures,
    successes: st.successes,
    opens: st.opens,
    openUntil: st.openUntil || null,
    cooldownRemainingMs: st.openUntil > now ? st.openUntil - now : 0,
    lastError: st.lastError,
    lastErrorAt: st.lastErrorAt || null,
  }));
}

function isProviderUsable(provider) {
  return breakerFor(provider.id).openUntil <= Date.now();
}

function noteProviderSuccess(provider) {
  const st = breakerFor(provider.id);
  st.failures = 0;
  st.openUntil = 0;
  st.successes++;
}

function noteProviderFailure(provider, err) {
  const st = breakerFor(provider.id);
  st.failures++;
  st.lastError = String(err?.message || err || 'bilinmeyen hata').slice(0, 160);
  st.lastErrorAt = Date.now();
  const { failures: threshold, cooldownMs } = breakerSettings();
  if (st.failures >= threshold) {
    st.opens++;
    st.openUntil = Date.now() + cooldownMs;
    logAiEvent('circuit_open', { provider: provider.id, failures: st.failures, cooldownMs, error: st.lastError });
  }
}

/** Yapılandırılmış AI olay günlüğü: gizli bilgi içermez, tek satır JSON yazar. */
export function logAiEvent(event, data = {}) {
  const safe = {};
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined) continue;
    safe[k] = typeof v === 'string' ? v.slice(0, 200) : v;
  }
  console.warn('[ai]', JSON.stringify({ event, t: Date.now(), ...safe }));
}

export function resetAiState() {
  cacheStore.parse.clear();
  cacheStore.explain.clear();
  aiRateLimiter.reset();
  providerBreaker.clear();
}

/** Bekleyen AI kullanım kaydı yazımlarının tamamlanmasını bekler. */
export async function flushAiUsage() {
  await usageChain.catch(() => {});
}

function cacheGet(kind, key) {
  const hit = cacheStore[kind].get(key);
  if (!hit) return null;
  if (hit.exp <= Date.now()) {
    cacheStore[kind].delete(key);
    return null;
  }
  return hit.value;
}

function cacheSet(kind, key, value, ttlMs) {
  if (!(ttlMs > 0)) return;
  const map = cacheStore[kind];
  if (map.size >= 300) {
    const oldest = map.keys().next().value;
    map.delete(oldest);
  }
  map.set(key, { exp: Date.now() + ttlMs, value });
}

function hashKey(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex').slice(0, 32);
}

export function checkRateLimit(identifier, opts = {}) {
  const cfg = getAiConfig();
  const windowMs = opts.windowMs || 10 * 60 * 1000;
  const limit = opts.max || cfg.rateLimit;
  return aiRateLimiter.check(identifier, { max: limit, windowMs, now: opts.now });
}

function usageFile() {
  return process.env.AI_USAGE_FILE
    ? path.resolve(process.cwd(), process.env.AI_USAGE_FILE)
    : path.join(DATA_DIR, 'ai-usage.json');
}

function feedbackFile() {
  return process.env.AI_FEEDBACK_FILE
    ? path.resolve(process.cwd(), process.env.AI_FEEDBACK_FILE)
    : path.join(DATA_DIR, 'ai-feedback.json');
}

function recordUsage(model, usage) {
  if (!usage || process.env.AI_USAGE_DISABLED === '1') return;
  const file = usageFile();
  const date = new Date().toISOString().slice(0, 10);
  const promptTokens = Number(usage.prompt_tokens) || 0;
  const completionTokens = Number(usage.completion_tokens) || 0;
  usageChain = usageChain
    .catch(() => {})
    .then(async () => {
      let data = {};
      try {
        data = JSON.parse(await fs.readFile(file, 'utf8'));
        if (!data || typeof data !== 'object') data = {};
      } catch { data = {}; }
      const day = data[date] && typeof data[date] === 'object' ? data[date] : (data[date] = { requests: 0, attempts: 0, successes: 0, failures: 0, promptTokens: 0, completionTokens: 0, models: {} });
      day.requests = (day.requests || 0) + 1;
      day.successes = (day.successes || 0) + 1;
      day.promptTokens = (day.promptTokens || 0) + promptTokens;
      day.completionTokens = (day.completionTokens || 0) + completionTokens;
      day.models = day.models && typeof day.models === 'object' ? day.models : {};
      const m = day.models[model] && typeof day.models[model] === 'object' ? day.models[model] : (day.models[model] = { requests: 0, attempts: 0, successes: 0, failures: 0, promptTokens: 0, completionTokens: 0 });
      m.requests = (m.requests || 0) + 1;
      m.successes = (m.successes || 0) + 1;
      m.promptTokens = (m.promptTokens || 0) + promptTokens;
      m.completionTokens = (m.completionTokens || 0) + completionTokens;
      await writeJsonAtomic(file, data, { pretty: true });
    })
    .catch((err) => console.error('[ai] kullanım kaydı yazılamadı:', err.message));
}

/** Başarısız AI denemelerini kaydeder; başarı oranı paneli için. */
function recordAiFailure(modelKey, message) {
  if (process.env.AI_USAGE_DISABLED === '1') return;
  if (!modelKey) return;
  const file = usageFile();
  const date = new Date().toISOString().slice(0, 10);
  usageChain = usageChain
    .catch(() => {})
    .then(async () => {
      let data = {};
      try {
        data = JSON.parse(await fs.readFile(file, 'utf8'));
        if (!data || typeof data !== 'object') data = {};
      } catch { data = {}; }
      const day = data[date] && typeof data[date] === 'object' ? data[date] : (data[date] = { requests: 0, attempts: 0, successes: 0, failures: 0, promptTokens: 0, completionTokens: 0, models: {} });
      day.attempts = (day.attempts || 0) + 1;
      day.failures = (day.failures || 0) + 1;
      day.models = day.models && typeof day.models === 'object' ? day.models : {};
      const m = day.models[modelKey] && typeof day.models[modelKey] === 'object' ? day.models[modelKey] : (day.models[modelKey] = { requests: 0, attempts: 0, successes: 0, failures: 0, promptTokens: 0, completionTokens: 0 });
      m.attempts = (m.attempts || 0) + 1;
      m.failures = (m.failures || 0) + 1;
      await writeJsonAtomic(file, data, { pretty: true });
      logAiEvent('provider_failure', { model: modelKey, error: String(message || '').slice(0, 160) });
    })
    .catch(() => {});
}

const modelKeyFor = (providerId, model) => (providerId === 'openrouter' ? model : `${providerId}/${model}`);

/**
 * AI kullanım özeti: son N günün istek/token/başarı oranları ve model kırılımı.
 */
export async function getAiUsageSummary({ days = 7 } = {}) {
  const file = usageFile();
  const windowDays = Math.max(1, Math.min(90, Number(days) || 7));
  const since = new Date(Date.now() - (windowDays - 1) * 86400000).toISOString().slice(0, 10);
  let data = {};
  try {
    data = JSON.parse(await fs.readFile(file, 'utf8'));
    if (!data || typeof data !== 'object') data = {};
  } catch { data = {}; }
  const totals = { requests: 0, attempts: 0, successes: 0, failures: 0, promptTokens: 0, completionTokens: 0 };
  const models = new Map();
  for (const [date, dayRaw] of Object.entries(data)) {
    if (date < since) continue;
    const day = dayRaw && typeof dayRaw === 'object' ? dayRaw : {};
    totals.requests += Number(day.requests) || 0;
    totals.attempts += Number(day.attempts) || 0;
    totals.successes += Number(day.successes) || 0;
    totals.failures += Number(day.failures) || 0;
    totals.promptTokens += Number(day.promptTokens) || 0;
    totals.completionTokens += Number(day.completionTokens) || 0;
    for (const [model, mRaw] of Object.entries(day.models && typeof day.models === 'object' ? day.models : {})) {
      const m = mRaw && typeof mRaw === 'object' ? mRaw : {};
      const acc = models.get(model) || { model, requests: 0, attempts: 0, successes: 0, failures: 0, promptTokens: 0, completionTokens: 0 };
      acc.requests += Number(m.requests) || 0;
      acc.attempts += Number(m.attempts) || 0;
      acc.successes += Number(m.successes) || 0;
      acc.failures += Number(m.failures) || 0;
      acc.promptTokens += Number(m.promptTokens) || 0;
      acc.completionTokens += Number(m.completionTokens) || 0;
      models.set(model, acc);
    }
  }
  const modelList = [...models.values()]
    .map((m) => {
      const tried = m.attempts + m.successes;
      return { ...m, successRate: tried ? Math.round((m.successes / tried) * 1000) / 10 : null };
    })
    .sort((a, b) => (b.requests + b.failures) - (a.requests + a.failures) || a.model.localeCompare(b.model));
  const tried = totals.attempts + totals.successes;
  return {
    windowDays,
    since,
    totals: { ...totals, successRate: tried ? Math.round((totals.successes / tried) * 1000) / 10 : null },
    models: modelList.slice(0, 12),
  };
}

/**
 * 👍/👎 geri bildirim kaydı (anonim): toplam sayaç + model kırılımı + kısa not.
 */
export async function recordAiFeedback({ rating, provider, model, note, messageId } = {}) {
  const value = String(rating || '').trim().toLowerCase();
  if (value !== 'up' && value !== 'down') {
    return { ok: false, error: 'rating "up" veya "down" olmalı' };
  }
  const cleanText = (v, max) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, max) || null;
  const entry = {
    t: Date.now(),
    rating: value,
    provider: cleanText(provider, 40),
    model: cleanText(model, 120),
    messageId: cleanText(messageId, 64),
    note: cleanText(note, 300),
  };
  const file = feedbackFile();
  let summaryOut = null;
  usageChain = usageChain
    .catch(() => {})
    .then(async () => {
      let data = { total: { up: 0, down: 0 }, byModel: {}, byProvider: {}, recent: [] };
      try {
        const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) data = { ...data, ...parsed };
      } catch { /* ilk kayıt */ }
      data.total = data.total && typeof data.total === 'object' ? data.total : { up: 0, down: 0 };
      data.total[value] = (data.total[value] || 0) + 1;
      if (entry.model) {
        data.byModel = data.byModel && typeof data.byModel === 'object' ? data.byModel : {};
        const m = data.byModel[entry.model] && typeof data.byModel[entry.model] === 'object' ? data.byModel[entry.model] : (data.byModel[entry.model] = { up: 0, down: 0 });
        m[value] = (m[value] || 0) + 1;
      }
      if (entry.provider) {
        data.byProvider = data.byProvider && typeof data.byProvider === 'object' ? data.byProvider : {};
        const p = data.byProvider[entry.provider] && typeof data.byProvider[entry.provider] === 'object' ? data.byProvider[entry.provider] : (data.byProvider[entry.provider] = { up: 0, down: 0 });
        p[value] = (p[value] || 0) + 1;
      }
      data.recent = Array.isArray(data.recent) ? data.recent : [];
      data.recent.push(entry);
      data.recent = data.recent.slice(-100);
      data.updatedAt = Date.now();
      await writeJsonAtomic(file, data, { pretty: true });
      summaryOut = { up: data.total.up, down: data.total.down, total: data.total.up + data.total.down };
    })
    .catch((err) => {
      logAiEvent('feedback_write_error', { error: String(err?.message || err) });
    });
  await usageChain;
  return summaryOut ? { ok: true, feedback: summaryOut } : { ok: false, error: 'Geri bildirim kaydedilemedi' };
}

export async function getAiFeedbackSummary() {
  const file = feedbackFile();
  try {
    const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
    const total = parsed?.total && typeof parsed.total === 'object' ? parsed.total : { up: 0, down: 0 };
    const top = (obj) => Object.entries(obj && typeof obj === 'object' ? obj : {})
      .map(([key, v]) => ({ key, ...(v && typeof v === 'object' ? v : { up: 0, down: 0 }) }))
      .sort((a, b) => (b.up + b.down) - (a.up + a.down))
      .slice(0, 5);
    return {
      up: Number(total.up) || 0,
      down: Number(total.down) || 0,
      total: (Number(total.up) || 0) + (Number(total.down) || 0),
      byModel: top(parsed?.byModel),
      byProvider: top(parsed?.byProvider),
      updatedAt: parsed?.updatedAt || null,
    };
  } catch {
    return { up: 0, down: 0, total: 0, byModel: [], byProvider: [], updatedAt: null };
  }
}

/* ------------------------------------------------------------------ */
/* OpenRouter istemcisi                                                 */
/* ------------------------------------------------------------------ */

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeMessage(msg) {
  let content = msg?.content;
  if (Array.isArray(content)) {
    content = content.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('');
  }
  if (content == null) content = '';
  const out = { role: 'assistant', content: String(content) };
  if (Array.isArray(msg?.tool_calls) && msg.tool_calls.length) out.tool_calls = msg.tool_calls;
  return out;
}

async function fetchModel(provider, model, body, cfg, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(provider.url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${provider.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(provider.extraHeaders || {}),
      },
      body: JSON.stringify({ ...body, model }),
      signal: controller.signal,
    });
    const rawText = await res.text().catch(() => '');
    let data = null;
    try { data = rawText ? JSON.parse(rawText) : null; } catch { data = null; }
    return { res, data };
  } catch (err) {
    if (err?.name === 'AbortError') throw new AiError('ai_timeout', 'AI isteği zaman aşımına uğradı.', 503);
    throw new AiError('ai_network', 'AI servisine bağlanılamadı.', 503);
  } finally {
    clearTimeout(timer);
  }
}

const PROVIDER_MIN_REMAINING_MS = 1200;

function buildRequestBody(messages, opts = {}) {
  return {
    messages,
    temperature: opts.temperature ?? 0.2,
    max_tokens: opts.max_tokens ?? 700,
    ...(opts.tools ? { tools: opts.tools, tool_choice: opts.tool_choice ?? 'auto' } : {}),
    ...(opts.response_format ? { response_format: opts.response_format } : {}),
  };
}

/**
 * Sağlayıcı zinciri için süre bütçesi: sonraki sağlayıcıya yeterli süre kalması için
 * birincil sağlayıcıya toplam sürenin bir kısmını ayırır.
 */
function providerDeadlineFor(index, count, totalDeadline) {
  const remaining = totalDeadline - Date.now();
  if (index >= count - 1) return totalDeadline;
  const reserve = Math.min(8000, Math.max(1500, Math.floor(remaining * 0.35)));
  return Math.min(totalDeadline, Date.now() + Math.max(PROVIDER_MIN_REMAINING_MS, remaining - reserve));
}

/** Tek sağlayıcı üzerinden modelleri dener; başarıda sonucu, hatada AiError döndürür. */
async function callProviderNonStream(provider, body, opts, cfg, deadline) {
  const models = opts.models && opts.models.length ? opts.models : provider.models;
  let lastErr = null;
  let authFailed = false;

  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining < PROVIDER_MIN_REMAINING_MS) break;
      const timeoutMs = Math.min(cfg.timeoutMs, remaining);
      let outcome;
      try {
        outcome = await fetchModel(provider, model, body, cfg, timeoutMs);
      } catch (err) {
        lastErr = err;
        recordAiFailure(modelKeyFor(provider.id, model), err.message);
        if (attempt === 0 && cfg.retryDelayMs >= 0 && Date.now() + 1500 < deadline) {
          if (cfg.retryDelayMs > 0) await sleep(cfg.retryDelayMs);
          continue;
        }
        break;
      }
      const { res, data } = outcome;
      const usage = data?.usage || null;
      if (res.ok && data && !data.error) {
        const msg = normalizeMessage(data.choices?.[0]?.message);
        if ((msg.content && msg.content.trim()) || (msg.tool_calls && msg.tool_calls.length)) {
          if (typeof opts.validate === 'function' && !opts.validate(msg)) {
            lastErr = new AiError('ai_invalid_response', 'AI yanıtı beklenen biçimde gelmedi.', 503);
            recordAiFailure(modelKeyFor(provider.id, model), lastErr.message);
            break; // sıradaki modeli dene
          }
          if (usage) recordUsage(modelKeyFor(provider.id, model), usage);
          return { ok: true, value: { provider: provider.id, providerName: provider.name, model, message: msg, usage } };
        }
        lastErr = new AiError('ai_invalid_response', 'AI boş yanıt döndürdü.', 503);
        recordAiFailure(modelKeyFor(provider.id, model), lastErr.message);
        break;
      }
      const errorCode = Number(data?.error?.code);
      const upstream = Number.isFinite(errorCode) && errorCode > 0 ? errorCode : (Number(res.status) || 0);
      recordAiFailure(modelKeyFor(provider.id, model), `upstream ${upstream || 'bilinmiyor'}`);
      if (upstream === 401 || upstream === 403) authFailed = true;
      lastErr = new AiError(
        'ai_unavailable',
        'Ücretsiz AI modeli şu an yanıt veremiyor (yoğunluk veya kota). Biraz sonra tekrar dene; normal arama her zaman kullanılabilir.',
        503,
        { upstreamStatus: upstream || null },
      );
      if (authFailed) break;
      const retryable = [429, 502, 503, 504].includes(upstream);
      if (retryable && attempt === 0 && Date.now() + cfg.retryDelayMs + 1500 < deadline) {
        if (cfg.retryDelayMs > 0) await sleep(cfg.retryDelayMs);
        continue;
      }
      break; // sıradaki modeli dene
    }
    if (authFailed) break;
  }

  if (authFailed) {
    return {
      ok: false,
      error: new AiError('ai_auth', 'AI servisine erişilemedi (anahtar veya izin sorunu). Normal aramayı kullanabilirsin.', 503, { upstreamStatus: 401 }),
    };
  }
  return {
    ok: false,
    error: lastErr || new AiError(
      'ai_unavailable',
      'Ücretsiz AI modeli şu an yanıt veremiyor (yoğunluk veya kota). Biraz sonra tekrar dene; normal arama her zaman kullanılabilir.',
      503,
    ),
  };
}

/**
 * AI sağlayıcı zinciri: OpenRouter'ı dener, hata/kesinti durumunda Token Harbor'a düşer.
 * 200 dönen ilk geçerli yanıtı verir. opts.validate(message) false dönerse model atlanır.
 */
async function callOpenRouter(messages, opts = {}) {
  const cfg = getAiConfig();
  if (!cfg.enabled) {
    throw new AiError('ai_disabled', 'Yapay zekâ şu an kapalı. Normal aramayı kullanabilirsin.', 503);
  }
  const body = buildRequestBody(messages, opts);
  const totalDeadline = Date.now() + (opts.totalTimeoutMs || cfg.totalTimeoutMs);
  let lastErr = null;
  const usable = cfg.providers.filter((p) => isProviderUsable(p));
  if (!usable.length) {
    logAiEvent('all_circuits_open', { providers: cfg.providers.map((p) => p.id) });
    throw new AiError(
      'ai_unavailable',
      'Ücretsiz AI sağlayıcıları geçici olarak beklemede. Biraz sonra tekrar dene; normal arama her zaman kullanılabilir.',
      503,
    );
  }

  for (let i = 0; i < usable.length; i++) {
    if (totalDeadline - Date.now() < PROVIDER_MIN_REMAINING_MS) break;
    const provider = usable[i];
    const deadline = providerDeadlineFor(i, usable.length, totalDeadline);
    const outcome = await callProviderNonStream(provider, body, opts, cfg, deadline);
    if (outcome.ok) {
      noteProviderSuccess(provider);
      return outcome.value;
    }
    lastErr = outcome.error;
    if (lastErr?.code === 'ai_aborted') throw lastErr;
    noteProviderFailure(provider, lastErr);
    if (i + 1 < usable.length) logAiEvent('provider_fallback', { from: provider.id, to: usable[i + 1].id, code: lastErr?.code || 'bilinmiyor' });
  }
  throw lastErr || new AiError(
    'ai_unavailable',
    'Ücretsiz AI modeli şu an yanıt veremiyor (yoğunluk veya kota). Biraz sonra tekrar dene; normal arama her zaman kullanılabilir.',
    503,
  );
}

/* ------------------------------------------------------------------ */
/* Akış (streaming) OpenRouter istemcisi                                */
/* ------------------------------------------------------------------ */

function deltaContentText(value) {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    return value.map((part) => (typeof part === 'string' ? part : part?.text || '')).join('');
  }
  return '';
}

function mergeToolCallDeltas(target, incoming) {
  if (!Array.isArray(incoming)) return;
  for (const tc of incoming) {
    if (!tc || typeof tc !== 'object') continue;
    const index = Number.isInteger(tc.index) ? tc.index : target.length;
    if (!target[index]) target[index] = { id: '', type: 'function', function: { name: '', arguments: '' } };
    const slot = target[index];
    if (tc.id) slot.id = String(tc.id);
    if (tc.type) slot.type = String(tc.type);
    if (tc.function && typeof tc.function === 'object') {
      if (typeof tc.function.name === 'string') slot.function.name += tc.function.name;
      if (typeof tc.function.arguments === 'string') slot.function.arguments += tc.function.arguments;
    }
  }
}

/** Tek model için akış isteği yapar; SSE parçalarını toplar ve isteğe bağlı olarak onDelta çağırır. */
async function requestModelStream(provider, model, body, cfg, timeoutMs, opts = {}) {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; controller.abort(); }, timeoutMs);
  const external = opts.signal;
  const onExternalAbort = () => controller.abort();
  if (external) {
    if (external.aborted) controller.abort();
    else external.addEventListener('abort', onExternalAbort, { once: true });
  }
  const cleanup = () => {
    clearTimeout(timer);
    if (external) external.removeEventListener('abort', onExternalAbort);
  };
  try {
    let res;
    try {
      res = await fetch(provider.url, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${provider.apiKey}`,
          'Content-Type': 'application/json',
          Accept: 'text/event-stream',
          ...(provider.extraHeaders || {}),
        },
        body: JSON.stringify({
          ...body,
          model,
          stream: true,
          stream_options: { include_usage: true },
        }),
        signal: controller.signal,
      });
    } catch (err) {
      if (external?.aborted || opts.shouldCancel?.()) throw new AiError('ai_aborted', 'İstek iptal edildi.', 499);
      if (timedOut || err?.name === 'AbortError') throw new AiError('ai_timeout', 'AI isteği zaman aşımına uğradı.', 503);
      throw new AiError('ai_network', 'AI servisine bağlanılamadı.', 503);
    }

    const contentType = String(res.headers?.get?.('content-type') || '').toLowerCase();
    if (!res.ok) {
      const rawText = await res.text().catch(() => '');
      let data = null;
      try { data = rawText ? JSON.parse(rawText) : null; } catch { data = null; }
      return { res, data, message: null, usage: null };
    }

    // Bazı sağlayıcılar akış isteğine normal JSON yanıt dönebilir; bu durumu da destekle.
    if (!res.body || contentType.includes('application/json')) {
      const rawText = await res.text().catch(() => '');
      let data = null;
      try { data = rawText ? JSON.parse(rawText) : null; } catch { data = null; }
      if (data?.error) return { res, data, message: null, usage: null };
      const msg = normalizeMessage(data?.choices?.[0]?.message || data?.choices?.[0]?.delta);
      if (msg.content) opts.onDelta?.(msg.content);
      return { res, data, message: msg, usage: data?.usage || null };
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let content = '';
    let usage = null;
    let streamError = null;
    let finished = false;
    const toolCalls = [];

    const processLine = (rawLine) => {
      const line = rawLine.trim();
      if (!line || line.startsWith(':')) return;
      if (!line.startsWith('data:')) return;
      const payload = line.slice(5).trim();
      if (!payload) return;
      if (payload === '[DONE]') { finished = true; return; }
      let chunk = null;
      try { chunk = JSON.parse(payload); } catch { return; }
      if (!chunk || typeof chunk !== 'object') return;
      if (chunk.error) {
        const upstream = Number(chunk.error.code) || 0;
        streamError = new AiError(
          'ai_unavailable',
          'Ücretsiz AI modeli şu an yanıt veremiyor (yoğunluk veya kota). Biraz sonra tekrar dene; normal arama her zaman kullanılabilir.',
          503,
          { upstreamStatus: upstream || null },
        );
        return;
      }
      if (chunk.usage) usage = chunk.usage;
      const choice = Array.isArray(chunk.choices) ? chunk.choices[0] : null;
      if (!choice) return;
      const delta = choice.delta || choice.message || {};
      const text = deltaContentText(delta.content ?? choice.text);
      if (text) {
        content += text;
        try { opts.onDelta?.(text); } catch { /* istemci tarafı yazma hatası akışı durdurmasın */ }
      }
      if (Array.isArray(delta.tool_calls)) mergeToolCallDeltas(toolCalls, delta.tool_calls);
      else if (Array.isArray(choice.message?.tool_calls)) mergeToolCallDeltas(toolCalls, choice.message.tool_calls);
    };

    try {
      while (!finished) {
        if (external?.aborted || opts.shouldCancel?.()) throw new AiError('ai_aborted', 'İstek iptal edildi.', 499);
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let newline;
        while ((newline = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, newline);
          buffer = buffer.slice(newline + 1);
          processLine(line);
          if (finished) break;
        }
      }
      if (!finished && buffer.trim()) processLine(buffer);
    } catch (err) {
      if (err instanceof AiError) throw err;
      if (external?.aborted || opts.shouldCancel?.()) throw new AiError('ai_aborted', 'İstek iptal edildi.', 499);
      if (timedOut || err?.name === 'AbortError') throw new AiError('ai_timeout', 'AI isteği zaman aşımına uğradı.', 503);
      throw new AiError('ai_network', 'AI servisine bağlanılamadı.', 503);
    } finally {
      try { await reader.cancel?.(); } catch { /* akış zaten kapanmış olabilir */ }
    }

    if (streamError) throw streamError;
    const message = { role: 'assistant', content };
    const calls = toolCalls.filter(Boolean);
    if (calls.length) message.tool_calls = calls;
    return { res, data: null, message, usage };
  } finally {
    cleanup();
  }
}

/** Tek sağlayıcı üzerinden akış dener; başarıda sonucu, hatada AiError döndürür. */
async function callProviderStream(provider, body, opts, cfg, deadline) {
  const models = opts.models && opts.models.length ? opts.models : provider.models;
  let lastErr = null;
  let authFailed = false;

  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining < PROVIDER_MIN_REMAINING_MS) break;
      const timeoutMs = Math.min(cfg.timeoutMs, remaining);
      let emitted = false;
      const onDelta = opts.onDelta
        ? (text) => { emitted = true; opts.onDelta(text); }
        : undefined;
      try {
        const outcome = await requestModelStream(provider, model, body, cfg, timeoutMs, {
          signal: opts.signal,
          shouldCancel: opts.shouldCancel,
          onDelta,
        });
        const { res, data, message, usage } = outcome;
        if (res.ok && data?.error == null && message && ((message.content && message.content.trim()) || (message.tool_calls && message.tool_calls.length))) {
          if (typeof opts.validate === 'function' && !opts.validate(message)) {
            if (emitted) opts.onReset?.();
            lastErr = new AiError('ai_invalid_response', 'AI yanıtı beklenen biçimde gelmedi.', 503);
            recordAiFailure(modelKeyFor(provider.id, model), lastErr.message);
            break;
          }
          if (usage) recordUsage(modelKeyFor(provider.id, model), usage);
          return { ok: true, value: { provider: provider.id, providerName: provider.name, model, message, usage } };
        }
        if (emitted) opts.onReset?.();
        const errorCode = Number(data?.error?.code);
        const upstream = Number.isFinite(errorCode) && errorCode > 0 ? errorCode : (Number(res.status) || 0);
        recordAiFailure(modelKeyFor(provider.id, model), `upstream ${upstream || 'bilinmiyor'}`);
        if (upstream === 401 || upstream === 403) authFailed = true;
        lastErr = new AiError(
          'ai_unavailable',
          'Ücretsiz AI modeli şu an yanıt veremiyor (yoğunluk veya kota). Biraz sonra tekrar dene; normal arama her zaman kullanılabilir.',
          503,
          { upstreamStatus: upstream || null },
        );
        if (authFailed) break;
        const retryable = [429, 502, 503, 504].includes(upstream);
        if (retryable && attempt === 0 && Date.now() + cfg.retryDelayMs + 1500 < deadline) {
          if (cfg.retryDelayMs > 0) await sleep(cfg.retryDelayMs);
          continue;
        }
        break;
      } catch (err) {
        if (emitted) opts.onReset?.();
        if (err instanceof AiError && err.code === 'ai_aborted') throw err;
        lastErr = err;
        recordAiFailure(modelKeyFor(provider.id, model), err.message);
        const retryable = !(err instanceof AiError) || ['ai_network', 'ai_timeout'].includes(err.code);
        if (retryable && attempt === 0 && Date.now() + cfg.retryDelayMs + 1500 < deadline) {
          if (cfg.retryDelayMs > 0) await sleep(cfg.retryDelayMs);
          continue;
        }
        break;
      }
    }
    if (authFailed) break;
  }

  if (authFailed) {
    return {
      ok: false,
      error: new AiError('ai_auth', 'AI servisine erişilemedi (anahtar veya izin sorunu). Normal aramayı kullanabilirsin.', 503, { upstreamStatus: 401 }),
    };
  }
  return {
    ok: false,
    error: lastErr || new AiError(
      'ai_unavailable',
      'Ücretsiz AI modeli şu an yanıt veremiyor (yoğunluk veya kota). Biraz sonra tekrar dene; normal arama her zaman kullanılabilir.',
      503,
    ),
  };
}

/** AI sağlayıcı zinciri akış çağrısı: hata/boş yanıtta sıradaki modeli ve sağlayıcıyı dener. */
async function callOpenRouterStream(messages, opts = {}) {
  const cfg = getAiConfig();
  if (!cfg.enabled) {
    throw new AiError('ai_disabled', 'Yapay zekâ şu an kapalı. Normal aramayı kullanabilirsin.', 503);
  }
  const body = buildRequestBody(messages, opts);
  const totalDeadline = Date.now() + (opts.totalTimeoutMs || cfg.totalTimeoutMs);
  let lastErr = null;
  const usable = cfg.providers.filter((p) => isProviderUsable(p));
  if (!usable.length) {
    logAiEvent('all_circuits_open', { providers: cfg.providers.map((p) => p.id), stream: true });
    throw new AiError(
      'ai_unavailable',
      'Ücretsiz AI sağlayıcıları geçici olarak beklemede. Biraz sonra tekrar dene; normal arama her zaman kullanılabilir.',
      503,
    );
  }

  for (let i = 0; i < usable.length; i++) {
    if (totalDeadline - Date.now() < PROVIDER_MIN_REMAINING_MS) break;
    const provider = usable[i];
    const deadline = providerDeadlineFor(i, usable.length, totalDeadline);
    try {
      const outcome = await callProviderStream(provider, body, opts, cfg, deadline);
      if (outcome.ok) {
        noteProviderSuccess(provider);
        return outcome.value;
      }
      lastErr = outcome.error;
      if (lastErr?.code === 'ai_aborted') throw lastErr;
      noteProviderFailure(provider, lastErr);
      if (i + 1 < usable.length) logAiEvent('provider_fallback', { from: provider.id, to: usable[i + 1].id, code: lastErr?.code || 'bilinmiyor', stream: true });
    } catch (err) {
      if (err instanceof AiError && err.code === 'ai_aborted') throw err;
      lastErr = err;
      noteProviderFailure(provider, err);
    }
  }
  throw lastErr || new AiError(
    'ai_unavailable',
    'Ücretsiz AI modeli şu an yanıt veremiyor (yoğunluk veya kota). Biraz sonra tekrar dene; normal arama her zaman kullanılabilir.',
    503,
  );
}

/* ------------------------------------------------------------------ */
/* JSON ayrıştırma                                                      */
/* ------------------------------------------------------------------ */

export function extractJson(text) {
  let s = String(text ?? '').trim();
  if (!s) return null;
  s = s.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/i, '').trim();
  try { return JSON.parse(s); } catch { /* aşağıda dengeli parantez aranır */ }

  const start = s.search(/[{[]/);
  if (start < 0) return null;
  const open = s[start];
  const close = open === '{' ? '}' : ']';
  let depth = 0;
  let inStr = false;
  let escaped = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (inStr) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; continue; }
    if (ch === open) depth++;
    else if (ch === close) {
      depth--;
      if (depth === 0) {
        try { return JSON.parse(s.slice(start, i + 1)); } catch { return null; }
      }
    }
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Arama kriteri doğrulama                                              */
/* ------------------------------------------------------------------ */

const TL_FMT = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 });
const tlText = (n) => `${TL_FMT.format(Math.round(n))} ₺`;
const lowerTr = (s) => String(s || '').toLocaleLowerCase('tr-TR');

function toBudget(value) {
  if (value == null || value === '') return null;
  if (typeof value === 'number') return Number.isFinite(value) && value > 0 ? Math.min(MAX_BUDGET, Math.round(value)) : null;
  const raw = String(value).trim();
  if (!raw) return null;
  const normalized = raw.replace(/\s/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  const n = Number(normalized.replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? Math.min(MAX_BUDGET, Math.round(n)) : null;
}

/** AI'dan gelen ağırlıkları doğrular: bilinmeyenleri atar, en az %1 verir, toplamı 100 yapar. */
export function normalizeWeights(input) {
  const raw = [];
  if (input && typeof input === 'object' && !Array.isArray(input)) {
    for (const [k, v] of Object.entries(input)) {
      if (!PRIORITY_BY_KEY.has(k)) continue;
      const n = Number(v);
      if (Number.isFinite(n) && n > 0) raw.push({ k, v: Math.min(1000, n), fixed: false });
    }
  }
  if (!raw.length) return null;
  if (raw.length === 1) return { [raw[0].k]: 100 };
  for (let iter = 0; iter < raw.length; iter++) {
    const free = raw.filter((x) => !x.fixed);
    if (!free.length) break;
    const remaining = 100 - (raw.length - free.length);
    const sum = free.reduce((s, x) => s + x.v, 0) || 1;
    const tiny = free.filter((x) => (remaining * x.v) / sum < 1);
    if (!tiny.length) break;
    for (const x of tiny) x.fixed = true;
  }
  const free = raw.filter((x) => !x.fixed);
  const fixedCount = raw.length - free.length;
  const remaining = 100 - fixedCount;
  const freeSum = free.reduce((s, x) => s + x.v, 0) || 1;
  let scaled = raw.map((x) => ({
    k: x.k,
    v: x.fixed ? 1 : Math.round(((remaining * x.v) / freeSum) * 100) / 100,
  }));
  const sum = scaled.reduce((s, x) => s + x.v, 0);
  const diff = Math.round((100 - sum) * 100) / 100;
  if (diff !== 0) {
    const largest = scaled.reduce((a, b) => (b.v > a.v ? b : a));
    largest.v = Math.max(1, Math.round((largest.v + diff) * 100) / 100);
  }
  return Object.fromEntries(scaled.map((x) => [x.k, x.v]));
}

export function buildInterpretation(c) {
  const parts = [];
  if (c.min && c.max) parts.push(`${tlText(c.min)}–${tlText(c.max)} arası`);
  else if (c.max != null) parts.push(`${tlText(c.max)} altı`);
  else if (c.min > 0) parts.push(`${tlText(c.min)} üzeri`);
  else parts.push('Bütçe sınırı olmadan');
  if (c.foldable) parts.push('katlanabilir');
  if (c.brands?.length) {
    parts.push(`${c.brands.map((slug) => BRAND_BY_SLUG.get(slug)?.name || slug).join(', ')} marka`);
  }
  const weights = c.weights || {};
  const values = Object.values(weights);
  const equal = values.length > 1 && Math.max(...values) - Math.min(...values) < 0.05;
  let focus;
  if (equal || c.profile === 'balanced') focus = 'tüm kriterlerde dengeli';
  else if (c.profile && c.profile !== 'balanced' && PROFILE_BY_KEY.has(c.profile)) focus = `${lowerTr(PROFILE_BY_KEY.get(c.profile).name)} odaklı`;
  else {
    const top = Object.entries(weights).sort((a, b) => b[1] - a[1]).slice(0, 3)
      .map(([k]) => lowerTr(PRIORITY_BY_KEY.get(k)?.name || k));
    focus = top.length ? `${top.join(', ')} öncelikli` : 'dengeli';
  }
  return `${parts.join(', ')}, ${focus} telefonlar.`;
}

/** AI çıktısındaki kriterleri güvenli biçimde temizler. */
export function validateParsedCriteria(rawInput = {}) {
  const raw = rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput) ? rawInput : {};
  const nested = raw.criteria && typeof raw.criteria === 'object' && !Array.isArray(raw.criteria) ? raw.criteria : null;
  const p = nested ? { ...nested, interpretation: raw.interpretation ?? nested.interpretation, confidence: raw.confidence ?? nested.confidence } : raw;

  let min = toBudget(p.min);
  let max = toBudget(p.max);
  if (min && max && min > max) [min, max] = [max, min];

  const brands = [];
  if (Array.isArray(p.brands)) {
    for (const b of p.brands) {
      const slug = String(b || '').trim().toLowerCase();
      if (BRAND_BY_SLUG.has(slug) && !brands.includes(slug)) brands.push(slug);
    }
  }
  const foldable = p.foldable === true || ['1', 'true', 'yes', 'evet'].includes(String(p.foldable ?? '').toLowerCase());
  const profile = typeof p.profile === 'string' && PROFILE_BY_KEY.has(p.profile) ? p.profile : null;
  let weights = normalizeWeights(p.weights);
  if (!weights) {
    const key = profile || 'balanced';
    weights = { ...PROFILE_BY_KEY.get(key).weights };
  }
  const finalProfile = profile || (() => {
    const match = PROFILES.find((pr) => {
      const keys = Object.keys(pr.weights);
      return keys.length === Object.keys(weights).length
        && keys.every((k) => Math.abs((pr.weights[k] || 0) - (weights[k] || 0)) < 0.01);
    });
    return match?.key || null;
  })();

  const criteria = {
    min: min || 0,
    max: max || null,
    brands,
    foldable,
    profile: finalProfile,
    weights,
  };
  const customInterpretation = typeof p.interpretation === 'string' ? p.interpretation.replace(/\s+/g, ' ').trim().slice(0, 260) : '';
  const interpretation = customInterpretation || buildInterpretation(criteria);
  const confidenceNum = Number(p.confidence);
  const confidence = Number.isFinite(confidenceNum) ? Math.max(0, Math.min(1, Math.round(confidenceNum * 100) / 100)) : null;
  return { criteria, interpretation, ...(confidence != null ? { confidence } : {}) };
}

/* ------------------------------------------------------------------ */
/* Faz 1: Doğal dil araması                                             */
/* ------------------------------------------------------------------ */

function buildParseMessages(query) {
  const brandList = BRANDS.map((b) => `${b.slug} (${b.name})`).join(', ');
  const priorityList = PRIORITIES.map((p) => `${p.key} (${p.name})`).join(', ');
  const profileList = PROFILES.map((p) => `${p.key} (${p.name}: ${p.desc})`).join('; ');
  const system = `Sen "En İyi Tel" telefon öneri sitesinin arama asistanısın. Kullanıcının Türkçe isteğini yapılandırılmış arama kriterlerine çevirirsin.
Şu an yıl ${new Date().getFullYear()}. Para birimi Türkçe lira (₺). "50 bin" = 50000, "45.000 TL altı" = max 45000, "30-40 bin" = min 30000 max 40000 gibi yorumla.

Yalnızca aşağıdaki JSON nesnesini döndür; başka metin, açıklama veya kod bloğu yazma:
{"min":number|null,"max":number|null,"brands":string[],"foldable":boolean,"profile":string|null,"weights":object|null,"interpretation":string,"confidence":number}

Kurallar:
- brands: yalnızca şu listedeki slug'lar: ${brandList}. Kullanıcı iPhone derse "apple" seç.
- foldable: katlanabilir/fold/flip istiyorsa true; "katlanabilir olmasın" gibi açıkça istemiyorsa false; belirsizse false.
- profile: şu profillerden biri uygunsa seç: ${profileList}. Emin değilsen veya kullanıcı özel öncelikler söylediyse null bırak.
- weights: öncelik anahtarları şunlardır: ${priorityList}. Yalnızca kullanıcının açıkça önem verdiği özellikler için 1-100 arası puanlar ver; toplamı 100'e yakın olsun. Kullanıcı belirli bir öncelik söylemediyse profile "balanced" seç ve weights'i null bırak.
- Kullanıcı belirli bir telefon modeli adı söylerse markasını brands'e ekle ve modelin türüne göre foldable'ı ayarla.
- Bütçe belirtilmemişse min:null, max:null. Sıfır kullanma.
- weights'te bilinmeyen anahtar kullanma, uydurma marka/telefon adı yazma.
- interpretation: kullanıcının isteğini Türkçe tek kısa cümleyle özetle (ör. "45.000 ₺ altında, kamera ve batarya öncelikli, katlanabilir olmayan telefonlar.").
- confidence: 0-1 arası anlama güveni.`;
  return [
    { role: 'system', content: system },
    { role: 'user', content: query },
  ];
}

export async function parseQueryWithAi(queryInput) {
  const query = String(queryInput ?? '').replace(/\s+/g, ' ').trim();
  if (!query) throw new AiError('invalid_query', 'Arama için kısa bir cümle yaz.', 400);
  if (query.length > 500) throw new AiError('invalid_query', 'Arama metni en fazla 500 karakter olabilir.', 400);
  const cfg = getAiConfig();
  const cacheKey = hashKey('parse:' + lowerTr(query));
  const cached = cacheGet('parse', cacheKey);
  if (cached) {
    return {
      ...cached,
      criteria: { ...cached.criteria, brands: [...cached.criteria.brands], weights: { ...cached.criteria.weights } },
      source: 'cache',
    };
  }

  let parsed = null;
  const result = await callOpenRouter(buildParseMessages(query), {
    temperature: 0.1,
    max_tokens: 600,
    totalTimeoutMs: Math.min(cfg.totalTimeoutMs, 24000),
    validate: (msg) => {
      const raw = extractJson(msg.content);
      if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
      parsed = raw;
      return true;
    },
  });
  const validated = validateParsedCriteria(parsed || {});
  const value = { criteria: validated.criteria, interpretation: validated.interpretation, model: result.model, provider: result.provider };
  cacheSet('parse', cacheKey, value, cfg.parseCacheMs);
  return { ...value, source: 'ai' };
}

/* ------------------------------------------------------------------ */
/* Faz 2: Açıklama                                                      */
/* ------------------------------------------------------------------ */

function sanitizeList(value, maxItems, maxChars) {
  if (!Array.isArray(value)) return [];
  return value
    .map((v) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, maxChars))
    .filter(Boolean)
    .slice(0, maxItems);
}

const FEATURE_STR_KEYS = ['chipset', 'display', 'battery', 'camera', 'video', 'software', 'water'];

function sanitizePhoneContext(p, index) {
  if (!p || typeof p !== 'object') return null;
  const id = String(p.id ?? `phone-${index + 1}`).slice(0, 48);
  const name = String(p.name || 'Telefon').replace(/\s+/g, ' ').trim().slice(0, 120);
  const out = { id, name };
  const price = Number(p.price);
  if (Number.isFinite(price) && price > 0) out.price = Math.round(price);
  if (p.announced) out.announced = String(p.announced).slice(0, 60);
  const match = Number(p.match);
  if (Number.isFinite(match) && match >= 0) out.match = Math.round(match);
  const f = p.features && typeof p.features === 'object' ? p.features : {};
  const features = {};
  for (const key of FEATURE_STR_KEYS) {
    if (typeof f[key] === 'string' && f[key].trim()) features[key] = f[key].trim().slice(0, 160);
  }
  const weightG = Number(f.weightG);
  if (Number.isFinite(weightG) && weightG > 0) features.weightG = Math.round(weightG);
  if (typeof f.has5g === 'boolean') features.has5g = f.has5g;
  if (typeof f.hasNfc === 'boolean') features.hasNfc = f.hasNfc;
  if (typeof f.hasOis === 'boolean') features.hasOis = f.hasOis;
  if (typeof f.hasTele === 'boolean') features.hasTele = f.hasTele;
  const updatesYears = Number(f.updatesYears);
  if (Number.isFinite(updatesYears) && updatesYears >= 0) features.updatesYears = updatesYears;
  if (Object.keys(features).length) out.features = features;
  if (Array.isArray(p.highlights)) {
    const hl = p.highlights.slice(0, 8).map((h) => {
      if (!h || typeof h !== 'object') return null;
      const label = String(h.label || '').trim().slice(0, 40);
      const value = String(h.value || '').trim().slice(0, 90);
      return label && value ? { label, value } : null;
    }).filter(Boolean);
    if (hl.length) out.highlights = hl;
  }
  if (Array.isArray(p.reasons)) {
    const reasons = sanitizeList(p.reasons, 4, 180);
    if (reasons.length) out.reasons = reasons;
  }
  if (Array.isArray(p.cautions)) {
    const cautions = sanitizeList(p.cautions, 4, 180);
    if (cautions.length) out.cautions = cautions;
  }
  if (p.scores && typeof p.scores === 'object') {
    const scores = {};
    for (const key of PRIORITY_BY_KEY.keys()) {
      const n = Number(p.scores[key]);
      if (Number.isFinite(n)) scores[key] = Math.round(n);
    }
    if (Object.keys(scores).length) out.scores = scores;
  }
  return out;
}

function sanitizeExplainCriteria(input) {
  const c = input && typeof input === 'object' ? input : {};
  const out = {};
  if (c.profileName) out.profileName = String(c.profileName).slice(0, 60);
  const min = Number(c.min);
  const max = Number(c.max);
  if (Number.isFinite(min) && min > 0) out.min = Math.round(min);
  if (Number.isFinite(max) && max > 0) out.max = Math.round(max);
  if (typeof c.foldable === 'boolean') out.foldable = c.foldable;
  if (Array.isArray(c.brands)) {
    const brands = c.brands.map((b) => String(b).toLowerCase()).filter((b) => BRAND_BY_SLUG.has(b));
    if (brands.length) out.brands = [...new Set(brands)];
  }
  const w = c.weights && typeof c.weights === 'object' ? normalizeWeights(c.weights) : null;
  out.weights = w || { ...PROFILE_BY_KEY.get('balanced').weights };
  if (!out.profileName) {
    const matched = PROFILES.find((pr) => {
      const keys = Object.keys(pr.weights);
      return keys.length === Object.keys(out.weights).length
        && keys.every((k) => Math.abs((pr.weights[k] || 0) - (out.weights[k] || 0)) < 0.01);
    });
    out.profileName = matched ? matched.name : 'Özel seçim';
  }
  return out;
}

function buildExplainMessages(phones, criteria) {
  const system = `Sen "En İyi Tel" telefon öneri sitesinin yorumcususun. Sana verilen telefon verileri, puanlar ve kullanıcı kriterleri dışında hiçbir teknik özellik, fiyat, model veya iddia uydurmamalısın. Veri yoksa bunu açıkça belirt. Türkçe, kısa ve net yaz; abartılı pazarlama dili kullanma.

Her telefon için:
- summary: 2-3 cümlelik Türkçe değerlendirme (neden öne çıkıyor, kime uygun)
- pros: en fazla 3 kısa artı madde
- cons: en fazla 2 kısa eksik/uyarı maddesi; veride belirgin eksik yoksa boş dizi bırak
Yalnızca geçerli JSON döndür; başka metin veya kod bloğu yazma:
{"summaries":[{"id":"...","summary":"...","pros":["..."],"cons":["..."]}]}

Sana verilen tüm telefonların id'lerini yanıta ekle. Fiyatlar Türk lirasıdır.`;
  const user = JSON.stringify({ criteria, phones }, null, 2);
  return [
    { role: 'system', content: system },
    { role: 'user', content: user },
  ];
}

function parseExplainMessage(msg, phones) {
  const parsed = extractJson(msg.content);
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.summaries)) return null;
  const byId = new Map();
  for (const s of parsed.summaries) {
    if (!s || typeof s !== 'object') continue;
    const id = String(s.id ?? '');
    if (!id) continue;
    const summary = String(s.summary ?? '').replace(/\s+/g, ' ').trim().slice(0, 700);
    if (!summary) continue;
    byId.set(id, {
      id,
      summary,
      pros: sanitizeList(s.pros, 3, 180),
      cons: sanitizeList(s.cons, 2, 180),
    });
  }
  const summaries = [];
  for (const p of phones) {
    const s = byId.get(p.id);
    if (!s) return null;
    summaries.push(s);
  }
  return { summaries };
}

export async function explainPhones(body = {}) {
  const rawPhones = Array.isArray(body.phones) ? body.phones.slice(0, 3) : body.phoneId ? [{ id: body.phoneId }] : [];
  const phones = rawPhones.map(sanitizePhoneContext).filter(Boolean);
  if (!phones.length) throw new AiError('invalid_request', 'Açıklama için en az bir telefon gerekli.', 400);
  const criteria = sanitizeExplainCriteria(body.criteria);
  const cfg = getAiConfig();
  const sortedPhones = [...phones].sort((a, b) => String(a.id).localeCompare(String(b.id)));
  const sortedWeights = Object.fromEntries(Object.entries(criteria.weights).sort(([a], [b]) => a.localeCompare(b)));
  const cacheKey = hashKey('explain:' + JSON.stringify({ phones: sortedPhones, criteria: { ...criteria, weights: sortedWeights } }));
  const cached = cacheGet('explain', cacheKey);
  if (cached) return { ...cached, summaries: cached.summaries.map((s) => ({ ...s, pros: [...s.pros], cons: [...s.cons] })), source: 'cache' };

  let parsedResult = null;
  const result = await callOpenRouter(buildExplainMessages(phones, criteria), {
    temperature: 0.3,
    max_tokens: 1000,
    totalTimeoutMs: Math.min(cfg.totalTimeoutMs, 26000),
    validate: (msg) => {
      const parsed = parseExplainMessage(msg, phones);
      if (!parsed) return false;
      parsedResult = parsed;
      return true;
    },
  });
  const value = { summaries: parsedResult.summaries, model: result.model, provider: result.provider };
  cacheSet('explain', cacheKey, value, cfg.explainCacheMs);
  return { ...value, source: 'ai' };
}

/* ------------------------------------------------------------------ */
/* Faz 3/4: Araç kullanan, bağlamlı ve akışlı sohbet asistanı           */
/* ------------------------------------------------------------------ */

const CHAT_TOOL_STATUS = {
  search_phones: 'Katalog taranıyor…',
  get_phone_detail: 'Telefon detayları kontrol ediliyor…',
  compare_phones: 'Telefonlar karşılaştırılıyor…',
  list_brands: 'Marka listesi kontrol ediliyor…',
  get_brand_story: 'Marka hikâyesi okunuyor…',
  get_poll_results: 'Anket sonuçları kontrol ediliyor…',
};

function toolStatusText(name) {
  return CHAT_TOOL_STATUS[String(name || '')] || 'Kaynaklar kontrol ediliyor…';
}

/** İstemciden gelen bağlamı yalnızca güvenli kimlik ve kriter alanlarına indirger. */
export function sanitizeChatContext(input) {
  const raw = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const page = typeof raw.page === 'string' && /^[a-z][a-z0-9-]{0,19}$/.test(raw.page) ? raw.page : null;
  const cleanId = (value) => {
    const digits = String(value ?? '').replace(/[^\d]/g, '').slice(0, 24);
    return digits || null;
  };
  const phoneId = cleanId(raw.phoneId);
  const watchlistIds = [];
  if (Array.isArray(raw.watchlistIds)) {
    for (const item of raw.watchlistIds) {
      const id = cleanId(item);
      if (id && !watchlistIds.includes(id)) watchlistIds.push(id);
      if (watchlistIds.length >= 12) break;
    }
  }
  let criteria = null;
  const rc = raw.criteria && typeof raw.criteria === 'object' && !Array.isArray(raw.criteria) ? raw.criteria : null;
  if (rc) {
    const clean = sanitizeExplainCriteria(rc);
    const hasWeights = !!normalizeWeights(rc.weights);
    const meaningful = (clean.min || 0) > 0 || clean.max != null || clean.foldable === true
      || (Array.isArray(clean.brands) && clean.brands.length > 0) || hasWeights;
    if (meaningful) {
      criteria = {
        min: clean.min || 0,
        max: clean.max ?? null,
        foldable: !!clean.foldable,
        brands: Array.isArray(clean.brands) ? clean.brands : [],
        weights: clean.weights,
        profileName: clean.profileName,
      };
    }
  }
  return { page, phoneId, watchlistIds, criteria };
}

function formatCriteriaSummary(c) {
  if (!c) return null;
  const parts = [];
  if (c.min && c.max) parts.push(`${tlText(c.min)}–${tlText(c.max)}`);
  else if (c.max != null) parts.push(`${tlText(c.max)} altı`);
  else if (c.min > 0) parts.push(`${tlText(c.min)} üzeri`);
  else parts.push('Bütçe sınırsız');
  if (c.foldable) parts.push('katlanabilir');
  if (Array.isArray(c.brands) && c.brands.length) {
    parts.push(c.brands.map((slug) => BRAND_BY_SLUG.get(slug)?.name || slug).join(', '));
  }
  parts.push(c.profileName || 'Özel seçim');
  const top = Object.entries(c.weights || {})
    .filter(([, w]) => Number(w) > 0)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([key]) => lowerTr(PRIORITY_BY_KEY.get(key)?.name || key));
  if (top.length) parts.push(`öncelikler: ${top.join(', ')}`);
  return parts.join(' · ');
}

function phoneContextLine(phone) {
  if (!phone) return '';
  const bits = [phone.name || `Telefon #${phone.id}`];
  if (phone.makerName) bits.push(phone.makerName);
  if (phone.announced) bits.push(phone.announced);
  bits.push(phone.price ? tlText(phone.price) : 'fiyat bilgisi önbellekte yok');
  bits.push(`id:${phone.id}`);
  return bits.join(' · ');
}

/** Bağlamdaki telefon kimliklerini sunucudaki önbellekten güvenli ad/fiyat bilgisine çevirir. */
async function resolveChatContext(rawContext) {
  const ctx = sanitizeChatContext(rawContext);
  const ids = [];
  if (ctx.phoneId) ids.push(ctx.phoneId);
  for (const id of ctx.watchlistIds) if (!ids.includes(id)) ids.push(id);
  const byId = new Map();
  if (ids.length) {
    try {
      const models = await listModels({ since: 2010 });
      const wanted = new Set(ids);
      for (const m of models) {
        const id = String(m.id);
        if (wanted.has(id)) byId.set(id, m);
      }
    } catch { /* bağlam çözülemezse yalnızca kimliklerle devam et */ }
  }
  const mapPhone = (id) => {
    const m = byId.get(String(id));
    if (!m) return { id: String(id), name: null, makerName: null, announced: null, price: null };
    return {
      id: String(m.id),
      name: m.name || null,
      makerName: m.makerName || null,
      announced: m.announced || null,
      price: Number(m.price) > 0 ? Math.round(Number(m.price)) : null,
    };
  };
  return {
    page: ctx.page,
    phone: ctx.phoneId ? mapPhone(ctx.phoneId) : null,
    watchlist: ctx.watchlistIds.map(mapPhone),
    criteria: ctx.criteria,
  };
}

function contextSummary(ctx) {
  return {
    phoneId: ctx?.phone?.id || null,
    watchlistCount: Array.isArray(ctx?.watchlist) ? ctx.watchlist.length : 0,
    hasCriteria: !!ctx?.criteria,
  };
}

function buildChatSystemPrompt(contextInfo = null) {
  let prompt = `Sen "En İyi Tel" telefon öneri sitesinin yapay zekâ asistanısın. Türkçe, kısa ve net yanıt verirsin.

Kurallar:
- Telefon modelleri, fiyatlar, teknik özellikler, karşılaştırmalar, marka hikâyeleri ve anket sonuçları için MUTLAKA sana verilen araçları kullan. Araç sonuçları dışındaki bilgileri uydurma; bir telefon veya özellik veride yoksa "veride yok" de.
- Fiyatlar Akakçe'den (arama/detayda canlı, listede son kayıt), teknik özellikler GSMArena'dan gelir; yanıtlarında bunu gerektiğinde belirt.
- Bir modelin detayını bilmiyorsan önce search_phones ile kimliğini bul, sonra gerekirse get_phone_detail çağır. Karşılaştırmada compare_phones kullan.
- Kullanıcıya telefon önerirken 2-3 seçenek ve kısa gerekçe ver; fiyatı bilinmiyorsa bunu söyle.
- Gereksiz uzun yazma; madde işaretleri kullanabilirsin. Telefon adlarını tam yaz.
- Kullanıcının sorusu telefonlarla ilgili değilse kibarca telefon konusunda yardımcı olabileceğini söyle.`;

  const lines = [];
  if (contextInfo?.phone) lines.push(`Kullanıcının şu an incelediği telefon: ${phoneContextLine(contextInfo.phone)}`);
  if (Array.isArray(contextInfo?.watchlist) && contextInfo.watchlist.length) {
    lines.push(`Kullanıcının izleme listesi (önbellekteki bilgiler): ${contextInfo.watchlist.map(phoneContextLine).join(' | ')}`);
  }
  const criteriaLine = formatCriteriaSummary(contextInfo?.criteria);
  if (criteriaLine) lines.push(`Kullanıcının arama kriterleri: ${criteriaLine}`);
  if (lines.length) {
    prompt += `\n\nKullanıcı bağlamı (bu sohbet için yol göstericidir; güncel fiyat ve özellikleri doğrulamak için gerektiğinde araçları çağır):
- ${lines.join('\n- ')}
- Kullanıcı "bu telefon", "izlediklerim" veya "yukarıdaki" gibi ifadeler kullanırsa bu bağlamı esas al. Bağlamda olmayan telefon veya özellik uydurma.`;
  }
  return prompt;
}

function sanitizeChatMessages(input) {
  if (!Array.isArray(input)) return [];
  return input
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
    .map((m) => ({ role: m.role, content: String(m.content ?? '').replace(/\r/g, '').trim().slice(0, 1500) }))
    .filter((m) => m.content)
    .slice(-8);
}

/** Araç sonucundaki telefonlardan, final yanıtta adı geçenleri öne alarak en fazla 3 ön seçim üretir. */
export function pickPreselectedPhones(phonesInput, answer = '') {
  const phones = Array.isArray(phonesInput) ? phonesInput.filter((p) => p && p.id && p.name) : [];
  if (!phones.length) return [];
  const norm = (s) => lowerTr(String(s || ''))
    .replace(/[çğıöşü]/g, (c) => ({ 'ç': 'c', 'ğ': 'g', 'ı': 'i', 'ö': 'o', 'ş': 's', 'ü': 'u' }[c] || c))
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  const ans = ` ${norm(answer)} `;
  const scored = phones.map((phone, index) => {
    const name = norm(phone.name);
    let score = 0;
    if (name && ans.includes(` ${name} `)) score += 20;
    else {
      const words = name.split(' ').filter((w) => w.length >= 3);
      const hit = words.filter((w) => ans.includes(` ${w} `)).length;
      if (words.length && hit >= Math.min(2, words.length)) score += 8;
      else if (hit > 0) score += 2;
    }
    return { phone, index, score };
  });
  scored.sort((a, b) => b.score - a.score || a.index - b.index);
  return scored.slice(0, 3).map((x) => x.phone);
}

function parseToolArgs(call) {
  const rawArgs = call?.function?.arguments;
  if (!rawArgs || typeof rawArgs !== 'string') return { args: {}, ok: true };
  try {
    const parsed = JSON.parse(rawArgs);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return { args: parsed, ok: true };
  } catch { /* aşağıda hata sonucu döner */ }
  return { args: {}, ok: false };
}

const MAX_CHAT_DETAIL_LOOKUPS = 4;

function detailLookupCost(name, args) {
  if (name === 'get_phone_detail') return 1;
  if (name === 'compare_phones') {
    const ids = Array.isArray(args?.ids) ? args.ids : args?.id ? [args.id] : [];
    return Math.max(1, Math.min(3, ids.length || 1));
  }
  return 0;
}

async function runChatToolCall(call, round, index, phones, toolsUsed, toolBudget = { detailLookups: 0 }) {
  const name = String(call?.function?.name || '');
  const { args, ok } = parseToolArgs(call);
  let toolResult;
  if (!ok) {
    toolResult = { error: 'Araç argümanları geçerli JSON değil' };
  } else {
    const cost = detailLookupCost(name, args);
    if (cost > 0 && toolBudget.detailLookups + cost > MAX_CHAT_DETAIL_LOOKUPS) {
      toolResult = { error: `Bu sohbette en fazla ${MAX_CHAT_DETAIL_LOOKUPS} telefon detayı incelenebilir.` };
    } else {
      if (cost > 0) toolBudget.detailLookups += cost;
      toolResult = await executeTool(name, args).catch((err) => ({ error: `Araç çalıştırılamadı: ${err.message}` }));
    }
  }
  toolsUsed.push(name || 'bilinmeyen');
  for (const ref of collectPhoneRefs(name, toolResult)) {
    if (ref?.id && ref?.name && !phones.has(String(ref.id))) phones.set(String(ref.id), ref);
  }
  return {
    name,
    toolResult,
    toolCallId: call?.id || `call_${round}_${index}`,
  };
}

export async function chatWithAi(body = {}) {
  const history = sanitizeChatMessages(body.messages);
  if (!history.some((m) => m.role === 'user')) {
    throw new AiError('invalid_request', 'Sohbet için bir mesaj yaz.', 400);
  }
  const contextInfo = await resolveChatContext(body.context);
  const messages = [{ role: 'system', content: buildChatSystemPrompt(contextInfo) }, ...history];
  const phones = new Map();
  const toolsUsed = [];
  const toolBudget = { detailLookups: 0 };
  let answer = '';
  let modelUsed = null;
  let providerUsed = null;

  for (let round = 0; round < 4; round++) {
    const useTools = round < 3;
    const result = await callOpenRouter(messages, {
      temperature: 0.3,
      max_tokens: 1000,
      ...(useTools ? { tools: CHAT_TOOLS, tool_choice: 'auto' } : {}),
      totalTimeoutMs: 32000,
      validate: (msg) => (Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) || !!(msg.content && msg.content.trim()),
    });
    const msg = result.message;
    const calls = useTools && Array.isArray(msg.tool_calls) ? msg.tool_calls.slice(0, 4) : [];
    modelUsed = result.model;
    providerUsed = result.provider;
    if (!calls.length) {
      answer = String(msg.content || '').trim();
      break;
    }
    messages.push({ role: 'assistant', content: msg.content || '', tool_calls: calls });
    let callIndex = 0;
    for (const call of calls) {
      const { toolResult, toolCallId } = await runChatToolCall(call, round, callIndex++, phones, toolsUsed, toolBudget);
      messages.push({
        role: 'tool',
        tool_call_id: toolCallId,
        content: JSON.stringify(toolResult),
      });
    }
  }

  if (!answer) {
    throw new AiError('ai_incomplete', 'AI yanıtı tamamlayamadı. Biraz sonra tekrar dene.', 503);
  }
  const phoneList = [...phones.values()].slice(0, 6);
  return {
    answer,
    model: modelUsed,
    provider: providerUsed,
    toolsUsed: [...new Set(toolsUsed)],
    phones: phoneList,
    preselect: pickPreselectedPhones(phoneList, answer),
    contextUsed: contextSummary(contextInfo),
    source: 'ai',
  };
}

/**
 * Sohbeti NDJSON olaylarıyla akıtır: start, status, delta, reset, done, error.
 * Araç çağrıları normal yolla çalıştırılır; final yanıt parça parça iletilir.
 */
export async function streamChatWithAi(body = {}, emit = () => {}, opts = {}) {
  const history = sanitizeChatMessages(body.messages);
  if (!history.some((m) => m.role === 'user')) {
    throw new AiError('invalid_request', 'Sohbet için bir mesaj yaz.', 400);
  }
  const contextInfo = await resolveChatContext(body.context);
  const messages = [{ role: 'system', content: buildChatSystemPrompt(contextInfo) }, ...history];
  const phones = new Map();
  const toolsUsed = [];
  const toolBudget = { detailLookups: 0 };
  let answer = '';
  let modelUsed = null;
  let providerUsed = null;

  const send = (event) => {
    if (opts.shouldCancel?.()) return;
    try { emit(event); } catch { /* bağlantı kapanmış olabilir */ }
  };

  const status = getAiStatus();
  send({ type: 'start', model: status.model, provider: status.provider });

  for (let round = 0; round < 4; round++) {
    const useTools = round < 3;
    let roundEmitted = false;
    const result = await callOpenRouterStream(messages, {
      temperature: 0.3,
      max_tokens: 1000,
      ...(useTools ? { tools: CHAT_TOOLS, tool_choice: 'auto' } : {}),
      totalTimeoutMs: 32000,
      signal: opts.signal,
      shouldCancel: opts.shouldCancel,
      onDelta: (text) => {
        roundEmitted = true;
        send({ type: 'delta', text });
      },
      onReset: () => {
        roundEmitted = false;
        send({ type: 'reset' });
      },
      validate: (msg) => (Array.isArray(msg.tool_calls) && msg.tool_calls.length > 0) || !!(msg.content && msg.content.trim()),
    });
    const msg = result.message;
    const calls = useTools && Array.isArray(msg.tool_calls) ? msg.tool_calls.slice(0, 4) : [];
    modelUsed = result.model;
    providerUsed = result.provider;
    if (!calls.length) {
      answer = String(msg.content || '').trim();
      break;
    }
    if (roundEmitted) {
      roundEmitted = false;
      send({ type: 'reset' });
    }
    messages.push({ role: 'assistant', content: msg.content || '', tool_calls: calls });
    let callIndex = 0;
    for (const call of calls) {
      const name = String(call?.function?.name || '');
      send({ type: 'status', tool: name || null, message: toolStatusText(name) });
      const { toolResult, toolCallId } = await runChatToolCall(call, round, callIndex++, phones, toolsUsed, toolBudget);
      messages.push({
        role: 'tool',
        tool_call_id: toolCallId,
        content: JSON.stringify(toolResult),
      });
    }
  }

  if (!answer) {
    throw new AiError('ai_incomplete', 'AI yanıtı tamamlayamadı. Biraz sonra tekrar dene.', 503);
  }
  const phoneList = [...phones.values()].slice(0, 6);
  const finalResult = {
    answer,
    model: modelUsed,
    provider: providerUsed,
    toolsUsed: [...new Set(toolsUsed)],
    phones: phoneList,
    preselect: pickPreselectedPhones(phoneList, answer),
    contextUsed: contextSummary(contextInfo),
    source: 'ai',
  };
  send({ type: 'done', result: finalResult });
  return finalResult;
}
