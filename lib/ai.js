import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA_DIR, BRANDS, BRAND_BY_SLUG } from './config.js';
import { PRIORITIES, PRIORITY_BY_KEY, PROFILES, PROFILE_BY_KEY } from './scoring.js';
import { CHAT_TOOLS, executeTool, collectPhoneRefs } from './ai-tools.js';

const API_URL = 'https://openrouter.ai/api/v1/chat/completions';
const DEFAULT_MODELS = [
  'nvidia/nemotron-3-ultra-550b-a55b:free',
  'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free',
  'openrouter/free',
  'google/gemma-4-31b-it:free',
  'z-ai/glm-5.3:free',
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

export function getAiConfig() {
  const apiKey = String(process.env.OPENROUTER_API_KEY || process.env.OPENROUTER_KEY || '').trim();
  const disabled = ['0', 'false', 'off', 'no'].includes(String(process.env.AI_ENABLED ?? '1').trim().toLowerCase());
  const modelList = String(process.env.OPENROUTER_MODELS || process.env.OPENROUTER_MODEL || DEFAULT_MODELS.join(','))
    .split(',')
    .map((m) => m.trim())
    .filter(Boolean);
  const models = modelList.length ? [...new Set(modelList)] : DEFAULT_MODELS;
  return {
    enabled: !disabled && !!apiKey,
    apiKey,
    models,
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
  return {
    enabled: cfg.enabled,
    model: cfg.enabled ? cfg.models[0] || null : null,
    models: cfg.enabled ? cfg.models : [],
    rateLimitPer10Min: cfg.rateLimit,
  };
}

/* ------------------------------------------------------------------ */
/* Önbellek, hız sınırı, kullanım kaydı                                 */
/* ------------------------------------------------------------------ */

const cacheStore = { parse: new Map(), explain: new Map() };
let usageChain = Promise.resolve();
const rateBuckets = new Map();

export function resetAiState() {
  cacheStore.parse.clear();
  cacheStore.explain.clear();
  rateBuckets.clear();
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
  const id = String(identifier || 'anon');
  const now = opts.now ?? Date.now();
  let bucket = rateBuckets.get(id);
  if (!bucket || now - bucket.start >= windowMs) {
    bucket = { start: now, count: 0 };
    rateBuckets.set(id, bucket);
  }
  if (bucket.count >= limit) {
    return { ok: false, limit, retryAfterSec: Math.max(1, Math.ceil((windowMs - (now - bucket.start)) / 1000)) };
  }
  bucket.count++;
  return { ok: true, limit, remaining: limit - bucket.count };
}

/** JSON dosyasını atomik yazar: önce geçici dosyaya, sonra rename ile yerine koyar. */
async function writeJsonAtomic(file, data) {
  await fs.mkdir(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2, 8)}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(data, null, 2));
  await fs.rename(tmp, file);
}

function recordUsage(model, usage) {
  if (!usage || process.env.AI_USAGE_DISABLED === '1') return;
  const file = process.env.AI_USAGE_FILE
    ? path.resolve(process.cwd(), process.env.AI_USAGE_FILE)
    : path.join(DATA_DIR, 'ai-usage.json');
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
      const day = data[date] && typeof data[date] === 'object' ? data[date] : (data[date] = { requests: 0, promptTokens: 0, completionTokens: 0, models: {} });
      day.requests = (day.requests || 0) + 1;
      day.promptTokens = (day.promptTokens || 0) + promptTokens;
      day.completionTokens = (day.completionTokens || 0) + completionTokens;
      day.models = day.models && typeof day.models === 'object' ? day.models : {};
      const m = day.models[model] && typeof day.models[model] === 'object' ? day.models[model] : (day.models[model] = { requests: 0, promptTokens: 0, completionTokens: 0 });
      m.requests = (m.requests || 0) + 1;
      m.promptTokens = (m.promptTokens || 0) + promptTokens;
      m.completionTokens = (m.completionTokens || 0) + completionTokens;
      await writeJsonAtomic(file, data);
    })
    .catch((err) => console.error('[ai] kullanım kaydı yazılamadı:', err.message));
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

async function fetchModel(model, body, cfg, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        'HTTP-Referer': cfg.siteUrl,
        'X-Title': 'En Iyi Tel',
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

/**
 * OpenRouter üzerinden sıradaki modelleri dener. 200 dönen ilk geçerli yanıtı verir.
 * opts.validate(message) false dönerse model atlanır.
 */
async function callOpenRouter(messages, opts = {}) {
  const cfg = getAiConfig();
  if (!cfg.enabled) {
    throw new AiError('ai_disabled', 'Yapay zekâ şu an kapalı. Normal aramayı kullanabilirsin.', 503);
  }
  const models = opts.models && opts.models.length ? opts.models : cfg.models;
  const deadline = Date.now() + (opts.totalTimeoutMs || cfg.totalTimeoutMs);
  const body = {
    messages,
    temperature: opts.temperature ?? 0.2,
    max_tokens: opts.max_tokens ?? 700,
    ...(opts.tools ? { tools: opts.tools, tool_choice: opts.tool_choice ?? 'auto' } : {}),
    ...(opts.response_format ? { response_format: opts.response_format } : {}),
  };
  let lastErr = null;
  let authFailed = false;

  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      const remaining = deadline - Date.now();
      if (remaining < 1200) break;
      const timeoutMs = Math.min(cfg.timeoutMs, remaining);
      let outcome;
      try {
        outcome = await fetchModel(model, body, cfg, timeoutMs);
      } catch (err) {
        lastErr = err;
        if (attempt === 0 && cfg.retryDelayMs >= 0 && Date.now() + 1500 < deadline) {
          if (cfg.retryDelayMs > 0) await sleep(cfg.retryDelayMs);
          continue;
        }
        break;
      }
      const { res, data } = outcome;
      const usage = data?.usage || null;
      if (res.ok && data && !data.error) {
        if (usage) recordUsage(model, usage);
        const msg = normalizeMessage(data.choices?.[0]?.message);
        if ((msg.content && msg.content.trim()) || (msg.tool_calls && msg.tool_calls.length)) {
          if (typeof opts.validate === 'function' && !opts.validate(msg)) {
            lastErr = new AiError('ai_invalid_response', 'AI yanıtı beklenen biçimde gelmedi.', 503);
            break; // sıradaki modeli dene
          }
          return { model, message: msg, usage };
        }
        lastErr = new AiError('ai_invalid_response', 'AI boş yanıt döndürdü.', 503);
        break;
      }
      const errorCode = Number(data?.error?.code);
      const upstream = Number.isFinite(errorCode) && errorCode > 0 ? errorCode : (Number(res.status) || 0);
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
    throw new AiError('ai_auth', 'AI servisine erişilemedi (anahtar veya izin sorunu). Normal aramayı kullanabilirsin.', 503, { upstreamStatus: 401 });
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
  const value = { criteria: validated.criteria, interpretation: validated.interpretation, model: result.model };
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
  const value = { summaries: parsedResult.summaries, model: result.model };
  cacheSet('explain', cacheKey, value, cfg.explainCacheMs);
  return { ...value, source: 'ai' };
}

/* ------------------------------------------------------------------ */
/* Faz 3: Araç kullanan sohbet asistanı                                 */
/* ------------------------------------------------------------------ */

function buildChatSystemPrompt() {
  return `Sen "En İyi Tel" telefon öneri sitesinin yapay zekâ asistanısın. Türkçe, kısa ve net yanıt verirsin.

Kurallar:
- Telefon modelleri, fiyatlar, teknik özellikler, karşılaştırmalar, marka hikâyeleri ve anket sonuçları için MUTLAKA sana verilen araçları kullan. Araç sonuçları dışındaki bilgileri uydurma; bir telefon veya özellik veride yoksa "veride yok" de.
- Fiyatlar Akakçe'den (arama/detayda canlı, listede son kayıt), teknik özellikler GSMArena'dan gelir; yanıtlarında bunu gerektiğinde belirt.
- Bir modelin detayını bilmiyorsan önce search_phones ile kimliğini bul, sonra gerekirse get_phone_detail çağır. Karşılaştırmada compare_phones kullan.
- Kullanıcıya telefon önerirken 2-3 seçenek ve kısa gerekçe ver; fiyatı bilinmiyorsa bunu söyle.
- Gereksiz uzun yazma; madde işaretleri kullanabilirsin. Telefon adlarını tam yaz.
- Kullanıcının sorusu telefonlarla ilgili değilse kibarca telefon konusunda yardımcı olabileceğini söyle.`;
}

function sanitizeChatMessages(input) {
  if (!Array.isArray(input)) return [];
  return input
    .filter((m) => m && (m.role === 'user' || m.role === 'assistant'))
    .map((m) => ({ role: m.role, content: String(m.content ?? '').replace(/\r/g, '').trim().slice(0, 1500) }))
    .filter((m) => m.content)
    .slice(-8);
}

export async function chatWithAi(body = {}) {
  const history = sanitizeChatMessages(body.messages);
  if (!history.some((m) => m.role === 'user')) {
    throw new AiError('invalid_request', 'Sohbet için bir mesaj yaz.', 400);
  }
  const messages = [{ role: 'system', content: buildChatSystemPrompt() }, ...history];
  const phones = new Map();
  const toolsUsed = [];
  let answer = '';
  let modelUsed = null;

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
    if (!calls.length) {
      answer = String(msg.content || '').trim();
      break;
    }
    messages.push({ role: 'assistant', content: msg.content || '', tool_calls: calls });
    for (const call of calls) {
      const name = String(call?.function?.name || '');
      let args = {};
      let argsOk = true;
      const rawArgs = call?.function?.arguments;
      if (rawArgs && typeof rawArgs === 'string') {
        try {
          const parsed = JSON.parse(rawArgs);
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) args = parsed;
          else argsOk = false;
        } catch { argsOk = false; }
      }
      const toolResult = argsOk
        ? await executeTool(name, args).catch((err) => ({ error: `Araç çalıştırılamadı: ${err.message}` }))
        : { error: 'Araç argümanları geçerli JSON değil' };
      toolsUsed.push(name || 'bilinmeyen');
      for (const ref of collectPhoneRefs(name, toolResult)) {
        if (ref?.id && ref?.name && !phones.has(String(ref.id))) phones.set(String(ref.id), ref);
      }
      messages.push({
        role: 'tool',
        tool_call_id: call?.id || `call_${round}_${toolsUsed.length}`,
        content: JSON.stringify(toolResult),
      });
    }
  }

  if (!answer) {
    throw new AiError('ai_incomplete', 'AI yanıtı tamamlayamadı. Biraz sonra tekrar dene.', 503);
  }
  return {
    answer,
    model: modelUsed,
    toolsUsed: [...new Set(toolsUsed)],
    phones: [...phones.values()].slice(0, 6),
    source: 'ai',
  };
}
