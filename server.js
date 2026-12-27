#!/usr/bin/env node
import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { PORT, HOST, PUBLIC_DIR, BRANDS, POPULAR_BRAND_COUNT, SITE_URL, MAX_LIVE_ENRICH, validateConfig, getCatalogInfo } from './lib/config.js';
import { PRIORITIES, PROFILES } from './lib/scoring.js';
import { parseCriteria, recommend, getPhoneDetail, stopRecommendSession, getScanSessionStats } from './lib/pipeline.js';
import { getAkakceSourceStatus } from './lib/akakce.js';
import { getGsmSourceStatus } from './lib/gsmarena.js';
import { startLegacyPriceWarm, getLegacyWarmerStatus } from './lib/legacy-warmer.js';
import { listModels, startLiveRefresh, getLiveStatus } from './lib/models.js';
import { getPollResults, castVote } from './lib/polls.js';
import {
  getAiStatus, parseQueryWithAi, explainPhones, chatWithAi, streamChatWithAi,
  checkRateLimit, flushAiUsage, AiError, recordAiFeedback, getAiFeedbackSummary, getAiUsageSummary,
  getAiProviderHealth,
} from './lib/ai.js';
import { loadEnv } from './lib/env.js';
import { getPhonePageData, renderPhonePage, renderPhoneNotFound, renderRobotsTxt, renderSitemapXml } from './lib/phone-page.js';
import { phonePath, parsePhonePath } from './lib/phone-url.js';
import * as store from './lib/store.js';
import {
  applySecurityHeaders, buildCsp, extractInlineScriptHashes, getClientIp,
  getSiteUrl as resolveSiteUrl, hasJsonContentType, isSameOriginRequest,
} from './lib/security.js';
import { createRateLimiter } from './lib/rate-limit.js';
import { flushJsonWrites } from './lib/json-store.js';

loadEnv();

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.woff2': 'font/woff2',
};

const PHONE_ID_RE = /^\d{1,12}$/;

const BUDGET_PRESETS = [
  { key: 'any', label: 'Fark etmez', min: null, max: null },
  { key: 'b1', label: "10.000 ₺'ye kadar", min: null, max: 10000 },
  { key: 'b2', label: '10.000 – 20.000 ₺', min: 10000, max: 20000 },
  { key: 'b3', label: '20.000 – 35.000 ₺', min: 20000, max: 35000 },
  { key: 'b4', label: '35.000 – 55.000 ₺', min: 35000, max: 55000 },
  { key: 'b5', label: '55.000 – 85.000 ₺', min: 55000, max: 85000 },
  { key: 'b6', label: '85.000 ₺ üzeri', min: 85000, max: null },
];

const apiRateLimiter = createRateLimiter({ windowMs: 60_000, maxBuckets: 5000 });
const heavyRateLimiter = createRateLimiter({ windowMs: 10 * 60_000, maxBuckets: 5000 });
const writeRateLimiter = createRateLimiter({ windowMs: 60_000, maxBuckets: 5000 });
const LIVE_HARD_CAP = Number.isFinite(MAX_LIVE_ENRICH) ? Math.max(200, Math.floor(MAX_LIVE_ENRICH)) : 200;

// /api/models için kısa süreli yanıt önbelleği + ETag (sayfalama destekli).
const MODELS_PAGE_SIZE = Number.isFinite(Number(process.env.MODELS_PAGE_SIZE)) && Number(process.env.MODELS_PAGE_SIZE) >= 1
  ? Math.min(500, Math.floor(Number(process.env.MODELS_PAGE_SIZE)))
  : 60;
const MODELS_HTTP_CACHE_MS = Number.isFinite(Number(process.env.MODELS_HTTP_CACHE_MS)) && Number(process.env.MODELS_HTTP_CACHE_MS) >= 0
  ? Math.floor(Number(process.env.MODELS_HTTP_CACHE_MS))
  : 15000;
const modelsHttpCache = new Map();

function pruneModelsHttpCache(now = Date.now()) {
  for (const [key, entry] of modelsHttpCache) {
    if (now - entry.at > MODELS_HTTP_CACHE_MS * 4) modelsHttpCache.delete(key);
  }
  while (modelsHttpCache.size > 80) {
    const oldest = modelsHttpCache.keys().next().value;
    if (oldest == null) break;
    modelsHttpCache.delete(oldest);
  }
}

async function getServiceWorkerVersion() {
  const swFile = path.join(PUBLIC_DIR, 'sw.js');
  const raw = await fsp.readFile(swFile, 'utf8');
  const assets = [...(raw.match(/const CORE_ASSETS = \[([\s\S]*?)\];/) || ['', ''])[1].matchAll(/'([^']+)'/g)]
    .map((m) => m[1])
    .filter((asset) => asset.startsWith('/') && asset !== '/');
  const hash = crypto.createHash('sha256');
  hash.update(raw);
  for (const asset of assets.sort()) {
    const rel = asset.slice(1);
    const file = path.normalize(path.join(PUBLIC_DIR, rel));
    if (!file.startsWith(PUBLIC_DIR + path.sep)) continue;
    try {
      const content = await fsp.readFile(file);
      hash.update(asset);
      hash.update(content);
    } catch { /* eksik varlık sürümü bozmasın */ }
  }
  return 'v-' + hash.digest('hex').slice(0, 12);
}

function envPositiveInt(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : fallback;
}

function getRateLimitSettings() {
  return {
    apiPerMin: envPositiveInt('API_RATE_LIMIT_PER_MIN', 120),
    heavyPer10Min: envPositiveInt('HEAVY_RATE_LIMIT_PER_10MIN', 60),
    writePerMin: envPositiveInt('WRITE_RATE_LIMIT_PER_MIN', 30),
  };
}

function parseBoundedNumber(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return null;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

/** Kanonik/paylaşım adresi: SITE_URL tanımlıysa o, değilse isteğin Host başlığı. */
function getSiteUrl(req) {
  return resolveSiteUrl(req, { siteUrl: SITE_URL, port: PORT });
}

function sendRateLimited(res, rate, message, { fallback = false } = {}) {
  res.setHeader('Retry-After', String(rate.retryAfterSec));
  res.setHeader('X-RateLimit-Limit', String(rate.limit));
  res.setHeader('X-RateLimit-Remaining', '0');
  json(res, 429, {
    error: message,
    code: 'rate_limited',
    retryAfterSec: rate.retryAfterSec,
    ...(fallback ? { fallback: true } : {}),
  });
}

function enforceRateLimit(req, res, limiter, prefix, opts, message, extra = {}) {
  const rate = limiter.check(prefix + getClientIp(req), opts);
  if (!rate.ok) {
    sendRateLimited(res, rate, message, extra);
    return false;
  }
  res.setHeader('X-RateLimit-Limit', String(rate.limit));
  res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
  return true;
}

function rejectUnsafePost(req, res) {
  if (!isSameOriginRequest(req)) {
    json(res, 403, {
      error: 'Bu istek farklı bir kaynaktan gönderilemez.',
      code: 'forbidden_origin',
    });
    return true;
  }
  if (!hasJsonContentType(req)) {
    json(res, 415, {
      error: 'Bu uç nokta application/json gövdesi bekler.',
      code: 'unsupported_media_type',
    });
    return true;
  }
  return false;
}

const COMPRESS_MIN_BYTES = 1024;
const COMPRESSIBLE_EXT = new Set(['.html', '.css', '.js', '.mjs', '.json', '.svg', '.txt', '.webmanifest', '.xml']);

/** Accept-Encoding başlığından desteklenen en iyi sıkıştırmayı seçer (q=0 yok sayılır). */
function negotiateEncoding(header) {
  const parts = String(header || '').toLowerCase().split(',').map((s) => s.trim()).filter(Boolean);
  const accepts = (name) => {
    for (const part of parts) {
      const [rawEnc, ...params] = part.split(';');
      if (rawEnc.trim() !== name) continue;
      const qParam = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
      if (qParam && Number(qParam.slice(2)) === 0) return false;
      return true;
    }
    return false;
  };
  if (accepts('br')) return 'br';
  if (accepts('gzip')) return 'gzip';
  return '';
}

function compressBuffer(buf, encoding) {
  if (encoding === 'br') {
    return zlib.brotliCompressSync(buf, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } });
  }
  return zlib.gzipSync(buf, { level: 6 });
}

// Sıkıştırılmış statik dosya ve JSON yanıtlarını sınırlı bellekte önbelleğe al;
// aynı içerik tekrar tekrar sıkıştırılmasın (CPU ve gecikme tasarrufu).
const staticCompressedCache = new Map();
const jsonCompressedCache = new Map();
const COMPRESS_CACHE_MAX = 120;

function cacheSetBounded(cache, key, value) {
  if (cache.has(key)) cache.delete(key);
  cache.set(key, value);
  while (cache.size > COMPRESS_CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest == null) break;
    cache.delete(oldest);
  }
}

function maybeCompress(req, res, buf) {
  if (buf.length < COMPRESS_MIN_BYTES) return { body: buf, encoding: '' };
  const encoding = negotiateEncoding(req?.headers?.['accept-encoding']);
  if (!encoding) return { body: buf, encoding: '' };
  const hash = crypto.createHash('sha1').update(buf).digest('base64');
  const cacheKey = `${encoding}:${hash}`;
  let body = jsonCompressedCache.get(cacheKey);
  if (!body) {
    body = compressBuffer(buf, encoding);
    cacheSetBounded(jsonCompressedCache, cacheKey, body);
  }
  return { body, encoding };
}

function sendHtml(req, res, status, html, extraHeaders = {}) {
  const hashes = extractInlineScriptHashes(html);
  if (hashes.length) res.setHeader('Content-Security-Policy', buildCsp({ scriptHashes: hashes }));
  const { body, encoding } = maybeCompress(req, res, Buffer.from(html, 'utf8'));
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Content-Length': body.length,
    ...(encoding ? { 'Content-Encoding': encoding, Vary: 'Accept-Encoding' } : {}),
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders,
  });
  if (req.method === 'HEAD') { res.end(); return; }
  res.end(body);
}

function sendText(req, res, status, contentType, body, cacheControl = 'no-cache') {
  const compressed = maybeCompress(req, res, Buffer.from(body, 'utf8'));
  res.writeHead(status, {
    'Content-Type': contentType,
    'Content-Length': compressed.body.length,
    ...(compressed.encoding ? { 'Content-Encoding': compressed.encoding, Vary: 'Accept-Encoding' } : {}),
    'Cache-Control': cacheControl,
    'X-Content-Type-Options': 'nosniff',
  });
  if (req.method === 'HEAD') { res.end(); return; }
  res.end(compressed.body);
}

function json(res, status, data, extraHeaders = {}) {
  const raw = Buffer.from(JSON.stringify(data), 'utf8');
  const { body, encoding } = maybeCompress(res.req, res, raw);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': body.length,
    ...(encoding ? { 'Content-Encoding': encoding, Vary: 'Accept-Encoding' } : {}),
    ...extraHeaders,
  });
  res.end(body);
}

async function serveStatic(req, res, pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    sendText(req, res, 400, 'text/plain; charset=utf-8', '400 · Geçersiz adres');
    return;
  }
  if (rel.includes('\0')) {
    sendText(req, res, 400, 'text/plain; charset=utf-8', '400 · Geçersiz adres');
    return;
  }
  if (rel === '/' || rel === '') rel = '/index.html';
  else if (rel === '/sonuclar' || rel === '/sonuclar/') rel = '/sonuclar.html'; // kısa yol
  else if (rel === '/efsaneler' || rel === '/efsaneler/') rel = '/efsaneler.html'; // kısa yol
  else if (rel === '/katlanabilir' || rel === '/katlanabilir/') rel = '/katlanabilir.html'; // kısa yol
  else if (rel === '/markalar' || rel === '/markalar/') rel = '/markalar.html'; // kısa yol
  else if (rel === '/sozluk' || rel === '/sozluk/') rel = '/sozluk.html'; // kısa yol
  else if (rel === '/ozellik-rehberi' || rel === '/ozellik-rehberi/') rel = '/sozluk.html'; // kısa yol
  else if (rel === '/modeller' || rel === '/modeller/') rel = '/modeller.html'; // kısa yol
  else if (rel === '/izleme' || rel === '/izleme/') rel = '/izleme.html'; // kısa yol
  else if (rel === '/asistan' || rel === '/asistan/') rel = '/asistan.html'; // kısa yol
  else if (rel === '/anketler' || rel === '/anketler/') rel = '/modeller.html'; // kısa yol
  else if (rel === '/index' || rel === '/index/') rel = '/index.html';
  const file = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!file.startsWith(PUBLIC_DIR + path.sep) && file !== PUBLIC_DIR) {
    sendText(req, res, 403, 'text/plain; charset=utf-8', '403 · Yasak');
    return;
  }
  let stat;
  try {
    stat = await fsp.stat(file);
    if (stat.isDirectory()) throw Object.assign(new Error('dir'), { code: 'ENOENT' });
  } catch {
    // SPA benzeri yönlendirme yok; bilinmeyen yollar 404
    sendText(req, res, 404, 'text/plain; charset=utf-8', '404 · Sayfa bulunamadı');
    return;
  }
  const ext = path.extname(file).toLowerCase();
  const isServiceWorker = rel === '/sw.js';
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': isServiceWorker
      ? 'no-cache, no-store, must-revalidate'
      : ext === '.html' || ext === '.js' || ext === '.css' || ext === '.webmanifest'
        ? 'no-cache'
        : 'public, max-age=3600',
  };
  if (isServiceWorker) headers['Service-Worker-Allowed'] = '/';
  if (isServiceWorker) {
    // Sürümü elle güncellemek yerine çekirdek varlıkların içerik hash'inden türet.
    try {
      const version = await getServiceWorkerVersion();
      const source = await fsp.readFile(file, 'utf8');
      const body = Buffer.from(source.replace(/const VERSION = '[^']*';/, `const VERSION = '${version}';`), 'utf8');
      headers['Content-Length'] = body.length;
      res.writeHead(200, headers);
      if (req.method === 'HEAD') { res.end(); return; }
      res.end(body);
      return;
    } catch {
      sendText(req, res, 500, 'text/plain; charset=utf-8', '500 · Dosya okunamadı');
      return;
    }
  }
  const encoding = stat.size >= COMPRESS_MIN_BYTES && COMPRESSIBLE_EXT.has(ext) && !isServiceWorker
    ? negotiateEncoding(req.headers['accept-encoding'])
    : '';
  if (encoding) {
    const cacheKey = `${file}|${stat.mtimeMs}|${stat.size}|${encoding}`;
    let body = staticCompressedCache.get(cacheKey);
    if (!body) {
      try {
        body = compressBuffer(await fsp.readFile(file), encoding);
      } catch {
        sendText(req, res, 500, 'text/plain; charset=utf-8', '500 · Dosya okunamadı');
        return;
      }
      cacheSetBounded(staticCompressedCache, cacheKey, body);
    }
    headers['Content-Encoding'] = encoding;
    headers.Vary = 'Accept-Encoding';
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    if (req.method === 'HEAD') { res.end(); return; }
    res.end(body);
    return;
  }
  res.writeHead(200, headers);
  if (req.method === 'HEAD') { res.end(); return; }
  fs.createReadStream(file).pipe(res);
}

async function handleRecommend(req, res, url) {
  const params = Object.fromEntries(url.searchParams.entries());
  const criteria = parseCriteria(params);

  res.writeHead(200, {
    'Content-Type': 'application/x-ndjson; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    'X-Accel-Buffering': 'no',
    'X-Content-Type-Options': 'nosniff',
    Connection: 'keep-alive',
  });
  if (req.socket && typeof req.socket.setNoDelay === 'function') req.socket.setNoDelay(true);
  if (typeof res.flushHeaders === 'function') res.flushHeaders();

  let closed = false;
  const markClosed = () => { if (!res.writableEnded) closed = true; };
  res.on('close', markClosed);
  req.on('aborted', markClosed);
  const emit = (event) => {
    if (closed || res.writableEnded) return;
    try {
      res.write(JSON.stringify(event) + '\n');
    } catch {
      closed = true;
    }
  };

  try {
    const options = { shouldCancel: () => closed };
    if (params.live != null && params.live !== '') {
      const live = parseBoundedNumber(params.live, 1, LIVE_HARD_CAP);
      if (live != null) options.maxLive = live;
    }
    if (params.sessionId) options.sessionId = params.sessionId;
    if (params.batch != null && params.batch !== '') {
      const batch = parseBoundedNumber(params.batch, 1, 100);
      if (batch != null) options.batch = batch;
    }
    await recommend(criteria, emit, options);
  } catch (err) {
    console.error('[recommend] hata:', err);
    emit({ type: 'error', message: `Arama sırasında beklenmeyen bir hata oluştu: ${err.message}` });
  } finally {
    if (!res.writableEnded) res.end();
  }
}

function readJsonBody(req, limit = 16 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let settled = false;

    const cleanup = () => {
      req.removeListener('data', onData);
      req.removeListener('end', onEnd);
      req.removeListener('error', onError);
    };
    const fail = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      // Gövdeyi hemen yok etmek yerine kalan baytları boşaltıp 413 yanıtının
      // istemciye ulaşmasını sağla (aksi halde bağlantı sıfırlanır).
      if (!req.readableEnded) req.resume();
      reject(err);
    };
    const onData = (chunk) => {
      size += chunk.length;
      if (size > limit) {
        fail(Object.assign(new Error('too_large'), { status: 413 }));
        return;
      }
      chunks.push(chunk);
    };
    const onEnd = () => {
      if (settled) return;
      settled = true;
      cleanup();
      if (!chunks.length) { resolve({}); return; }
      try {
        const data = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        resolve(data && typeof data === 'object' ? data : {});
      } catch {
        reject(Object.assign(new Error('invalid_json'), { status: 400 }));
      }
    };
    const onError = (err) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(err);
    };
    req.on('data', onData);
    req.on('end', onEnd);
    req.on('error', onError);
  });
}

async function handleRequest(req, res) {
  let url;
  try {
    url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  } catch {
    json(res, 400, { error: 'Geçersiz istek adresi', code: 'bad_request' });
    return;
  }
  const { pathname } = url;
  const settings = getRateLimitSettings();

  if (pathname.startsWith('/api/')) {
    if (!enforceRateLimit(req, res, apiRateLimiter, 'api:', { max: settings.apiPerMin },
      'Çok fazla istek gönderildi. Biraz bekleyip tekrar dene.')) return;
    if (req.method === 'GET' || req.method === 'HEAD') {
      // /api/phone/:id için ağır kota, kimlik doğrulandıktan sonra ilgili rotada uygulanır.
      const heavy = pathname === '/api/recommend' ||
        (pathname === '/api/models' && url.searchParams.get('refresh') === '1');
      if (heavy && !enforceRateLimit(req, res, heavyRateLimiter, 'heavy:', { max: settings.heavyPer10Min },
        'Çok fazla canlı arama veya güncelleme isteği gönderildi. Biraz bekleyip tekrar dene.')) return;
    }
  }

  // Yapay zekâ uçları: tarayıcıdan gelen istekler sunucudaki OpenRouter istemcisine gider
  const aiMatch = /^\/api\/ai\/(parse|explain|chat\/stream|chat)$/.exec(pathname);
  if (aiMatch && req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    json(res, 405, { error: 'Yalnızca POST destekleniyor', code: 'method_not_allowed' });
    return;
  }
  if (req.method === 'POST' && aiMatch) {
    if (rejectUnsafePost(req, res)) return;
    const action = aiMatch[1];
    let body;
    try {
      body = await readJsonBody(req, action === 'explain' ? 64 * 1024 : 24 * 1024);
    } catch (err) {
      json(res, err.status || 400, {
        error: err.status === 413 ? 'İstek çok büyük' : 'Geçersiz JSON',
        code: err.status === 413 ? 'too_large' : 'invalid_json',
        fallback: true,
      });
      return;
    }
    // Gövde doğrulamasından sonra AI kotası tüketilir; boş/geçersiz istekler kota düşmez.
    const validInput = (() => {
      if (action === 'parse') {
        const q = String(body.query ?? '').replace(/\s+/g, ' ').trim();
        return q.length > 0 && q.length <= 500;
      }
      if (action === 'explain') {
        return (Array.isArray(body.phones) && body.phones.length > 0) || Boolean(body.phoneId);
      }
      return Array.isArray(body.messages) && body.messages.some((m) => m && m.role === 'user' && String(m.content ?? '').trim());
    })();
    if (validInput) {
      const ip = getClientIp(req);
      const rate = checkRateLimit('ai:' + ip);
      if (!rate.ok) {
        sendRateLimited(res, rate,
          'Çok fazla yapay zekâ isteği gönderildi. Biraz bekleyip tekrar dene; normal arama her zaman kullanılabilir.',
          { fallback: true });
        return;
      }
      res.setHeader('X-RateLimit-Limit', String(rate.limit));
      res.setHeader('X-RateLimit-Remaining', String(rate.remaining));
    }
    if (action === 'chat/stream') {
      if (!getAiStatus().enabled) {
        json(res, 503, {
          error: 'Yapay zekâ şu an kapalı. Normal aramayı kullanabilirsin.',
          code: 'ai_disabled',
          fallback: true,
        });
        return;
      }
      res.writeHead(200, {
        'Content-Type': 'application/x-ndjson; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
        'X-Content-Type-Options': 'nosniff',
        Connection: 'keep-alive',
      });
      if (req.socket && typeof req.socket.setNoDelay === 'function') req.socket.setNoDelay(true);
      if (typeof res.flushHeaders === 'function') res.flushHeaders();

      let closed = false;
      const abort = new AbortController();
      const markClosed = () => {
        if (!closed && !res.writableEnded) {
          closed = true;
          abort.abort();
        }
      };
      res.on('close', markClosed);
      req.on('aborted', markClosed);
      const emit = (event) => {
        if (closed || res.writableEnded) return;
        try {
          res.write(JSON.stringify(event) + '\n');
        } catch {
          closed = true;
        }
      };

      try {
        await streamChatWithAi(body, emit, { signal: abort.signal, shouldCancel: () => closed });
      } catch (err) {
        if (!closed) {
          if (err instanceof AiError) {
            if (err.code !== 'ai_aborted') {
              const payload = { type: 'error', error: err.message, code: err.code, fallback: true };
              if (err.upstreamStatus != null) payload.upstreamStatus = err.upstreamStatus;
              if (err.retryAfterSec != null) payload.retryAfterSec = err.retryAfterSec;
              emit(payload);
            }
          } else {
            console.error('[ai] chat/stream hatası:', err);
            emit({ type: 'error', error: 'Yapay zekâ isteği işlenemedi. Normal aramayı kullanabilirsin.', code: 'ai_error', fallback: true });
          }
        }
      } finally {
        if (!res.writableEnded) res.end();
      }
      return;
    }

    try {
      let result;
      if (action === 'parse') result = await parseQueryWithAi(body.query);
      else if (action === 'explain') result = await explainPhones(body);
      else result = await chatWithAi(body);
      json(res, 200, result);
    } catch (err) {
      if (err instanceof AiError) {
        const payload = { error: err.message, code: err.code, fallback: true };
        if (err.upstreamStatus != null) payload.upstreamStatus = err.upstreamStatus;
        if (err.retryAfterSec != null) payload.retryAfterSec = err.retryAfterSec;
        json(res, err.status || 503, payload);
      } else {
        console.error('[ai]', action, 'hatası:', err);
        json(res, 500, { error: 'Yapay zekâ isteği işlenemedi. Normal aramayı kullanabilirsin.', code: 'ai_error', fallback: true });
      }
    }
    return;
  }

  // Anket oyu gönderme (POST) dışında yalnızca GET/HEAD desteklenir
  const voteMatch = /^\/api\/polls\/([a-z0-9-]+)\/vote$/.exec(pathname);
  if (req.method === 'POST' && voteMatch) {
    if (rejectUnsafePost(req, res)) return;
    if (!enforceRateLimit(req, res, writeRateLimiter, 'write:', { max: settings.writePerMin },
      'Çok fazla oy/yazma isteği gönderildi. Biraz bekleyip tekrar dene.')) return;
    try {
      const body = await readJsonBody(req);
      const optionId = String(body.optionId || '');
      if (!optionId) { json(res, 400, { error: 'optionId gerekli' }); return; }
      // Önceki oy istemciden değil, sunucunun oy veren kaydından belirlenir.
      const result = await castVote(voteMatch[1], optionId, { voterId: getClientIp(req) });
      if (!result.ok) {
        json(res, result.error === 'not_found' ? 404 : 400, {
          error: result.error === 'not_found' ? 'Anket bulunamadı' : 'Geçersiz seçenek',
        });
        return;
      }
      json(res, 200, result);
    } catch (err) {
      json(res, err.status || 400, { error: err.status === 413 ? 'İstek çok büyük' : 'Geçersiz JSON' });
    }
    return;
  }

  // AI yanıt geri bildirimi (👍/👎) — anonim sayaç + isteğe bağlı kısa not
  if (req.method === 'POST' && pathname === '/api/ai/feedback') {
    if (rejectUnsafePost(req, res)) return;
    if (!enforceRateLimit(req, res, writeRateLimiter, 'write:', { max: settings.writePerMin },
      'Çok fazla geri bildirim gönderildi. Biraz bekleyip tekrar dene.')) return;
    let body;
    try {
      body = await readJsonBody(req, 4 * 1024);
    } catch (err) {
      json(res, err.status || 400, { error: err.status === 413 ? 'İstek çok büyük' : 'Geçersiz JSON' });
      return;
    }
    const summary = await recordAiFeedback({
      rating: body.rating,
      provider: body.provider,
      model: body.model,
      note: body.note,
      messageId: body.messageId,
    });
    if (!summary.ok) {
      json(res, 400, { error: summary.error || 'Geçersiz geri bildirim' });
      return;
    }
    json(res, 200, { ok: true, feedback: summary.feedback });
    return;
  }

  // Belirli bir markanın (veya tümünün) katalog listesini kontrollü biçimde yenile
  if (req.method === 'POST' && pathname === '/api/models/refresh') {
    if (rejectUnsafePost(req, res)) return;
    if (!enforceRateLimit(req, res, heavyRateLimiter, 'heavy:', { max: settings.heavyPer10Min },
      'Çok fazla katalog yenileme isteği gönderildi. Biraz bekleyip tekrar dene.')) return;
    let body;
    try {
      body = await readJsonBody(req, 4 * 1024);
    } catch (err) {
      json(res, err.status || 400, { error: err.status === 413 ? 'İstek çok büyük' : 'Geçersiz JSON' });
      return;
    }
    const slug = String(body.brand || '').trim().toLowerCase();
    if (slug && !BRANDS.some((b) => b.slug === slug)) {
      json(res, 400, { error: 'Bilinmeyen marka', code: 'invalid_brand' });
      return;
    }
    const result = startLiveRefresh({ force: true, slugs: slug ? [slug] : null });
    json(res, 202, { ok: true, brand: slug || null, ...result });
    return;
  }

  // Çalışan dalga taramasını güvenle durdur (sonuçlar kısmi olarak döner)
  if (req.method === 'POST' && pathname === '/api/recommend/stop') {
    if (rejectUnsafePost(req, res)) return;
    if (!enforceRateLimit(req, res, writeRateLimiter, 'write:', { max: settings.writePerMin },
      'Çok fazla oy/yazma isteği gönderildi. Biraz bekleyip tekrar dene.')) return;
    let body;
    try {
      body = await readJsonBody(req, 4 * 1024);
    } catch (err) {
      json(res, err.status || 400, { error: err.status === 413 ? 'İstek çok büyük' : 'Geçersiz JSON' });
      return;
    }
    const sessionId = String(body.sessionId || '').trim();
    if (!sessionId) { json(res, 400, { error: 'sessionId gerekli' }); return; }
    const stopped = stopRecommendSession(sessionId);
    json(res, 200, { ok: true, stopped });
    return;
  }

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    json(res, 405, { error: 'Yalnızca GET destekleniyor' });
    return;
  }

  if (pathname === '/api/meta') {
    const stats = await store.getStats();
    json(res, 200, {
      app: 'En İyi Tel',
      brands: BRANDS.map((b) => ({ slug: b.slug, name: b.name, core: !!b.core })),
      popularBrandCount: POPULAR_BRAND_COUNT,
      coreBrandCount: BRANDS.filter((b) => b.core).length,
      priorities: PRIORITIES,
      profiles: PROFILES,
      budgetPresets: BUDGET_PRESETS,
      stats,
      ai: getAiStatus(),
      sources: [
        { key: 'gsmarena', name: 'GSMArena', role: 'Güncel model listeleri ve teknik özellikler', url: 'https://www.gsmarena.com/' },
        { key: 'akakce', name: 'Akakçe', role: 'Canlı Türkiye fiyatları ve satıcı teklifleri', url: 'https://www.akakce.com/' },
      ],
    });
    return;
  }

  if (pathname === '/api/ai/status') {
    const aiStatus = getAiStatus();
    json(res, 200, {
      ...aiStatus,
      health: getAiProviderHealth(),
      fallback: aiStatus.fallbackProviders.length ? aiStatus.fallbackProviders.join(',') : 'normal',
    });
    return;
  }

  if (pathname === '/api/ai/usage') {
    const [usage, feedback] = await Promise.all([getAiUsageSummary(), getAiFeedbackSummary()]);
    json(res, 200, {
      usage,
      feedback,
      providers: getAiProviderHealth(),
      status: getAiStatus(),
    });
    return;
  }

  if (pathname === '/api/recommend') {
    await handleRecommend(req, res, url);
    return;
  }

  if (pathname === '/api/models') {
    try {
      const rawSince = url.searchParams.get('since');
      const parsedSince = Number(rawSince);
      const since = rawSince != null && Number.isFinite(parsedSince) ? Math.max(2010, parsedSince) : 2020;
      const refresh = url.searchParams.get('refresh') === '1';
      const brandSlug = String(url.searchParams.get('brand') || '').replace(/[^a-z0-9-]/g, '');
      if (refresh || brandSlug) startLiveRefresh({ force: refresh, slugs: brandSlug ? [brandSlug] : null });
      const rawLimit = url.searchParams.get('limit');
      const rawOffset = url.searchParams.get('offset');
      const limit = rawLimit != null && rawLimit !== ''
        ? parseBoundedNumber(rawLimit, 1, 500) || MODELS_PAGE_SIZE
        : MODELS_PAGE_SIZE;
      const offset = rawOffset != null && rawOffset !== ''
        ? parseBoundedNumber(rawOffset, 0, 1_000_000) || 0
        : 0;
      const cacheNow = Date.now();
      const cacheKey = `${since}|${limit}|${offset}`;
      let cached = modelsHttpCache.get(cacheKey);
      const stamp = cached && cacheNow - cached.at < MODELS_HTTP_CACHE_MS;
      if (!stamp) {
        const models = await listModels({ since });
        const total = models.length;
        const page = models.slice(offset, offset + limit);
        const withPaths = page.map((m) => ({ ...m, path: phonePath(m.id, m.name) }));
        const stable = JSON.stringify({ since, total, count: withPaths.length, models: withPaths });
        const etag = '"' + crypto.createHash('sha256').update(stable).digest('hex').slice(0, 24) + '"';
        cached = {
          at: cacheNow,
          base: {
            since, count: withPaths.length, total, limit, offset,
            hasMore: offset + withPaths.length < total,
            nextOffset: offset + withPaths.length < total ? offset + withPaths.length : null,
            models: withPaths,
          },
          etag,
        };
        modelsHttpCache.set(cacheKey, cached);
        pruneModelsHttpCache(cacheNow);
      }
      const extraHeaders = {
        ETag: cached.etag,
        'Cache-Control': 'public, max-age=15, stale-while-revalidate=30',
      };
      if (String(req.headers['if-none-match'] || '').split(',').map((s) => s.trim()).includes(cached.etag)) {
        res.writeHead(304, extraHeaders);
        if (req.method === 'HEAD') { res.end(); return; }
        res.end();
        return;
      }
      const payload = { ...cached.base, live: getLiveStatus() };
      const raw = Buffer.from(JSON.stringify(payload), 'utf8');
      const { body, encoding } = maybeCompress(req, res, raw);
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Content-Length': body.length,
        ...(encoding ? { 'Content-Encoding': encoding, Vary: 'Accept-Encoding' } : {}),
        ...extraHeaders,
      });
      if (req.method === 'HEAD') { res.end(); return; }
      res.end(body);
    } catch (err) {
      json(res, 500, { error: err.message });
    }
    return;
  }

  if (pathname === '/api/polls') {
    try {
      json(res, 200, await getPollResults());
    } catch (err) {
      json(res, 500, { error: err.message });
    }
    return;
  }

  // İzleme listesi için önbellekteki telefon özetleri (canlı istek tetiklemez; güncelleme /api/phone/:id ile yapılır)
  if (pathname === '/api/phones') {
    try {
      const ids = [...new Set(
        String(url.searchParams.get('ids') || '')
          .split(',')
          .map((x) => x.trim())
          .filter((x) => PHONE_ID_RE.test(x)),
      )].slice(0, 30);
      const items = [];
      const missing = [];
      for (const id of ids) {
        const data = await getPhonePageData(id);
        if (!data) { missing.push(id); continue; }
        items.push({
          id: data.id,
          name: data.name,
          maker: data.maker,
          makerName: data.makerName,
          image: data.image,
          path: data.path,
          price: data.price,
          priceHistory: data.priceHistory,
          updatedAt: data.updatedAt || null,
        });
      }
      json(res, 200, { items, missing });
    } catch (err) {
      json(res, 500, { error: err.message });
    }
    return;
  }

  if (pathname.startsWith('/api/phone/')) {
    const id = pathname.slice('/api/phone/'.length);
    if (!PHONE_ID_RE.test(id)) {
      json(res, 400, { error: 'Geçersiz telefon kimliği', code: 'invalid_phone_id' });
      return;
    }
    if (!enforceRateLimit(req, res, heavyRateLimiter, 'heavy:', { max: settings.heavyPer10Min },
      'Çok fazla canlı arama veya güncelleme isteği gönderildi. Biraz bekleyip tekrar dene.')) return;
    try {
      const detail = await getPhoneDetail(id);
      if (!detail) { json(res, 404, { error: 'Telefon bulunamadı' }); return; }
      json(res, 200, detail);
    } catch (err) {
      json(res, 500, { error: err.message });
    }
    return;
  }

  if (pathname === '/api/health') {
    const gs = getGsmSourceStatus();
    const akakceRaw = getAkakceSourceStatus();
    const akakce = {
      state: akakceRaw.cooldownRemainingMs > 0 ? 'cooldown' : 'ok',
      ...akakceRaw,
    };
    const gsmState = gs.gsmarena.blocked && gs.reader.blocked
      ? 'cooldown'
      : gs.gsmarena.blocked ? 'reader-fallback' : 'ok';
    const configCheck = validateConfig();
    const degraded = gsmState !== 'ok' || akakce.state !== 'ok' || !configCheck.ok;
    json(res, 200, {
      ok: true,
      status: degraded ? 'degraded' : 'ok',
      time: Date.now(),
      uptimeSec: Math.round(process.uptime()),
      sources: {
        gsmarena: { state: gs.gsmarena.blocked ? 'cooldown' : 'ok', ...gs.gsmarena },
        reader: { state: gs.reader.blocked ? 'cooldown' : 'ok', ...gs.reader },
        // Uçtan uca GSMArena durumu: doğrudan erişim engelliyse okuyucu yedeği devrede
        gsmarenaEffective: gsmState,
        akakce,
      },
      inFlight: store.getInFlightStatus(),
      scanSessions: getScanSessionStats(),
      liveModels: getLiveStatus(),
      legacyPriceWarm: getLegacyWarmerStatus(),
      hotCache: store.getHotCacheStatus(),
      ai: { ...getAiStatus(), providerHealth: getAiProviderHealth() },
      config: {
        ok: configCheck.ok,
        issues: configCheck.issues,
        warnings: configCheck.warnings,
        settings: configCheck.settings,
        catalog: getCatalogInfo(),
      },
    });
    return;
  }

  if (pathname.startsWith('/api/')) {
    json(res, 404, { error: 'Bilinmeyen API yolu' });
    return;
  }

  const siteUrl = getSiteUrl(req);

  // Arama motorları için robots.txt ve dinamik sitemap.xml
  if (pathname === '/robots.txt') {
    sendText(req, res, 200, 'text/plain; charset=utf-8', renderRobotsTxt(siteUrl), 'public, max-age=3600');
    return;
  }
  if (pathname === '/sitemap.xml') {
    let models = [];
    try {
      models = await listModels({ since: 2010 });
    } catch {
      models = [];
    }
    const entries = models.map((m) => ({ path: phonePath(m.id, m.name), lastmod: m.priceAt || null }));
    sendText(req, res, 200, 'application/xml; charset=utf-8', renderSitemapXml(entries, siteUrl), 'public, max-age=1800');
    return;
  }

  // Telefon dizini modeller sayfasına gider
  if (pathname === '/telefon' || pathname === '/telefon/') {
    res.writeHead(301, { Location: '/modeller.html', 'Cache-Control': 'public, max-age=3600' });
    res.end();
    return;
  }

  // Paylaşılabilir, sunucu tarafında render edilen telefon sayfaları
  if (pathname.startsWith('/telefon/')) {
    const parsed = parsePhonePath(pathname);
    if (!parsed) {
      sendHtml(req, res, 404, renderPhoneNotFound(siteUrl), { 'Cache-Control': 'no-cache' });
      return;
    }
    const phone = await getPhonePageData(parsed.id);
    if (!phone) {
      sendHtml(req, res, 404, renderPhoneNotFound(siteUrl), { 'Cache-Control': 'no-cache' });
      return;
    }
    const canonicalPath = phonePath(phone.id, phone.name);
    let decodedPath = pathname;
    try { decodedPath = decodeURIComponent(pathname); } catch { /* normalize edilemediyse yolu karşılaştır */ }
    if (decodedPath !== canonicalPath) {
      res.writeHead(301, { Location: canonicalPath, 'Cache-Control': 'public, max-age=3600' });
      res.end();
      return;
    }
    sendHtml(req, res, 200, renderPhonePage(phone, { siteUrl }), {
      'Cache-Control': 'public, max-age=300',
    });
    return;
  }

  await serveStatic(req, res, pathname);
}

const server = http.createServer((req, res) => {
  applySecurityHeaders(req, res);
  handleRequest(req, res).catch((err) => {
    console.error('[server] hata:', err);
    if (!res.headersSent) json(res, 500, { error: 'Sunucu hatası' });
    else if (!res.writableEnded) res.end();
  });
});

// Yavaş/yapışkan bağlantılara karşı sunucu zaman aşımları (akış yanıtlarını etkilemez).
server.requestTimeout = 30_000;
server.headersTimeout = 15_000;
server.keepAliveTimeout = 5_000;
server.maxHeadersCount = 100;

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n  ${signal} alındı, bekleyen yazımlar kaydedilip kapatılıyor...`);
  const force = setTimeout(() => process.exit(1), 5_000);
  if (typeof force.unref === 'function') force.unref();
  try {
    await new Promise((resolve) => {
      server.close(resolve);
      if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections();
    });
    await Promise.allSettled([flushJsonWrites(), flushAiUsage()]);
  } finally {
    clearTimeout(force);
    process.exit(0);
  }
}
process.on('SIGTERM', () => { shutdown('SIGTERM'); });
process.on('SIGINT', () => { shutdown('SIGINT'); });

server.listen(PORT, HOST, () => {
  console.log('');
  console.log('  En İyi Tel · telefon öneri sitesi');
  console.log(`  Yerel:  http://localhost:${PORT}`);
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      if (a.family === 'IPv4' && !a.internal) console.log(`  Ağ:     http://${a.address}:${PORT}  (${name})`);
    }
  }
  console.log('');
  // Katalog marka listelerini açılışta ve periyodik olarak internetten canlı tazele (arka planda, nazik aralıklarla)
  startLiveRefresh();
  const liveTimer = setInterval(() => startLiveRefresh(), 10 * 60 * 1000);
  if (typeof liveTimer.unref === 'function') liveTimer.unref();
  // 2019–2022 modellerinin fiyat ipuçlarını arka planda nazikçe doldur (kaynaklar beklemedeyse çalışmaz)
  startLegacyPriceWarm();
  const legacyTimer = setInterval(() => startLegacyPriceWarm(), 15 * 60 * 1000);
  if (typeof legacyTimer.unref === 'function') legacyTimer.unref();
});
