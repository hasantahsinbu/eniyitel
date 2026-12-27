/**
 * Ağsahte (mocked-network) bütünleme testleri: gerçek HTTP sunucusunu kısa ömürlü
 * bir portta başlatır, dış ağ isteklerini sahte yanıtlarla keser ve uçları sınar.
 * Çalıştırma: `npm run test:integration`
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';

const PORT = Number(process.env.INTEGRATION_PORT || 3123);
const BASE = `http://127.0.0.1:${PORT}`;

// Dış ağ istekleri (GSMArena / Akakçe / AI sağlayıcıları) sahte yanıtlarla kesilir;
// sunucu başlamadan önce global fetch değiştirilir.
const upstreamCalls = [];
const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, opts = {}) => {
  const target = String(url);
  upstreamCalls.push(target);
  if (/gsmarena\.com|r\.jina\.ai/i.test(target)) {
    return new Response('Turnstile check', { status: 403 });
  }
  if (/akakce\.com/i.test(target)) {
    return new Response('<html><body>bulunamadi</body></html>', { status: 200, headers: { 'content-type': 'text/html' } });
  }
  if (/openrouter\.ai|tokenharbor\.ai/i.test(target)) {
    const body = JSON.parse(opts.body || '{}');
    return new Response(JSON.stringify({
      choices: [{ message: { role: 'assistant', content: '{"min":null,"max":30000,"brands":[],"foldable":false,"profile":null,"weights":null,"interpretation":"30.000 ₺ altı telefonlar.","confidence":0.7}' } }],
      usage: { prompt_tokens: 5, completion_tokens: 5 },
      model: body.model,
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  return originalFetch(url, opts);
};

process.env.PORT = String(PORT);
process.env.HOST = '127.0.0.1';
process.env.LEGACY_WARMER_DISABLED = '1';
const tmpData = fs.mkdtempSync(path.join(os.tmpdir(), 'eniyitel-int-'));
// Gerçek katalog verisini koru; yalnızca çalışma zamanı yazımlarını geçici klasöre al.
process.env.AI_USAGE_FILE = path.join(tmpData, 'usage.json');
process.env.AI_FEEDBACK_FILE = path.join(tmpData, 'feedback.json');

let passed = 0;
function test(name, fn) {
  try {
    const out = fn();
    if (out && typeof out.then === 'function') {
      return out.then(() => {
        passed++;
        console.log(`  ✓ ${name}`);
      }, (err) => {
        console.error(`  ✗ ${name}\n    ${err.message}`);
        process.exitCode = 1;
      });
    }
    passed++;
    console.log(`  ✓ ${name}`);
    return Promise.resolve();
  } catch (err) {
    console.error(`  ✗ ${name}\n    ${err.message}`);
    process.exitCode = 1;
    return Promise.resolve();
  }
}

const get = async (pathname, headers = {}) => {
  const res = await fetch(BASE + pathname, { headers });
  return res;
};

await import('../server.js');
// Sunucu dinlemeye başlaması için kısa bekleme
await new Promise((resolve) => setTimeout(resolve, 300));

await test('GET /api/health yapılandırma, sıcak önbellek ve warmer durumunu raporlar', async () => {
  const res = await get('/api/health');
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.ok, true);
  assert.ok(data.config && Object.hasOwn(data.config, 'ok'));
  assert.ok(data.hotCache && Object.hasOwn(data.hotCache, 'phoneMemMax'));
  assert.ok(data.legacyPriceWarm && data.legacyPriceWarm.minYear === 2019);
  assert.ok(data.ai && Object.hasOwn(data.ai, 'providerHealth'));
  assert.ok(data.sources && data.sources.akakce);
});

await test('GET /api/models sayfalanır, ETag üretir ve 304 döner', async () => {
  const res1 = await get('/api/models?limit=5&offset=0');
  assert.equal(res1.status, 200);
  const data1 = await res1.json();
  assert.ok(Array.isArray(data1.models));
  assert.equal(data1.models.length, Math.min(5, data1.total));
  assert.equal(data1.limit, 5);
  assert.equal(data1.offset, 0);
  assert.equal(data1.hasMore, data1.offset + data1.models.length < data1.total);
  const etag = res1.headers.get('etag');
  assert.ok(etag && etag.startsWith('"'));
  if (data1.hasMore) {
    const res2 = await get(`/api/models?limit=5&offset=${data1.nextOffset}`);
    const data2 = await res2.json();
    assert.equal(data2.offset, data1.nextOffset);
    assert.notDeepEqual(data2.models.map((m) => m.id), data1.models.map((m) => m.id));
  }
  const res304 = await get('/api/models?limit=5&offset=0', { 'if-none-match': etag });
  assert.equal(res304.status, 304);
  const body304 = await res304.text();
  assert.equal(body304, '');
});

await test('GET /sw.js içerik hash sürümü taşır ve no-store başlığı verir', async () => {
  const res = await fetch(BASE + '/sw.js');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('cache-control') || '', /no-store/);
  const body = await res.text();
  const version = /const VERSION = '([^']+)'/.exec(body)[1];
  assert.match(version, /^v-[0-9a-f]{12}$/);
  assert.ok(body.includes('/js/watchlist-page.js'));
  assert.ok(body.includes("self.addEventListener('notificationclick'"));
});

await test('GET /fonts.css kendi font CSS’ini sunar', async () => {
  const res = await fetch(BASE + '/fonts.css');
  assert.equal(res.status, 200);
  const body = await res.text();
  assert.ok(body.includes('@font-face'));
  assert.ok(body.includes('/fonts/plus-jakarta-sans-latin.woff2'));
  const fontRes = await fetch(BASE + '/fonts/plus-jakarta-sans-latin.woff2');
  assert.equal(fontRes.status, 200);
  const buf = Buffer.from(await fontRes.arrayBuffer());
  assert.equal(buf.slice(0, 4).toString('ascii'), 'wOF2');
});

await test('CSP başlığı Google Fonts içermez, style attr izni ayrıdır', async () => {
  const res = await fetch(BASE + '/index.html');
  assert.equal(res.status, 200);
  const csp = res.headers.get('content-security-policy') || '';
  assert.ok(csp.includes("style-src 'self'"));
  assert.ok(csp.includes("style-src-attr 'unsafe-inline'"));
  assert.equal(csp.includes('fonts.googleapis.com'), false);
  const html = await res.text();
  assert.ok(html.includes('href="/fonts.css"'));
  assert.equal(html.includes('fonts.googleapis.com'), false);
});

await test('POST /api/ai/feedback sayaçları kaydeder, /api/ai/usage özetler', async () => {
  const post = async (payload) => fetch(BASE + '/api/ai/feedback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: BASE, Referer: BASE + '/' },
    body: JSON.stringify(payload),
  });
  const ok1 = await post({ rating: 'up', provider: 'tokenharbor', model: 'mock:free', note: 'test' });
  assert.equal(ok1.status, 200);
  const ok2 = await post({ rating: 'down', model: 'mock:free' });
  assert.equal(ok2.status, 200);
  const bad = await post({ rating: 'yanlis' });
  assert.equal(bad.status, 400);

  const usageRes = await get('/api/ai/usage');
  assert.equal(usageRes.status, 200);
  const usage = await usageRes.json();
  assert.equal(usage.feedback.up, 1);
  assert.equal(usage.feedback.down, 1);
  assert.ok(usage.usage && Object.hasOwn(usage.usage, 'totals'));
  assert.ok(Array.isArray(usage.providers));
  assert.equal(usage.status.provider, 'openrouter');
});

await test('POST /api/models/refresh marka doğrulaması yapar', async () => {
  const bad = await fetch(BASE + '/api/models/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: BASE, Referer: BASE + '/' },
    body: JSON.stringify({ brand: 'yok-boyle-marka' }),
  });
  assert.equal(bad.status, 400);
  const ok = await fetch(BASE + '/api/models/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: BASE, Referer: BASE + '/' },
    body: JSON.stringify({ brand: 'samsung' }),
  });
  assert.equal(ok.status, 202);
  const data = await ok.json();
  assert.equal(data.ok, true);
  assert.equal(data.brand, 'samsung');
});

await test('AI parse ucu mock ağ üzerinden yanıt döner', async () => {
  const res = await fetch(BASE + '/api/ai/parse', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: BASE, Referer: BASE + '/' },
    body: JSON.stringify({ query: '30 bin liraya kadar telefon' }),
  });
  assert.equal(res.status, 200);
  const data = await res.json();
  assert.equal(data.source, 'ai');
  assert.ok(data.provider);
  assert.equal(data.criteria.max, 30000);
});

console.log(`\n${passed} bütünleme testi geçti${process.exitCode ? ' — bazı testler başlıksız!' : '.'}`);
// Sunucu import ile başlatıldı; testleri bitirmek için temiz çık.
setTimeout(() => process.exit(process.exitCode || 0), 150).unref();
