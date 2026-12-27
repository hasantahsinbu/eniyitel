/**
 * Ağ gerektirmeyen hızlı doğrulama testleri: `npm test`
 * Eşleştirme kuralları, çipset puanları, batarya ayrıştırma ve puanlama mantığını sınar.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { matchOffers, parseVariant, priceQueries, getAkakceSourceStatus } from '../lib/akakce.js';
import { parseAkakceSearch } from '../lib/akakce.js';
import { chipsetScore, analyzeBattery, analyzeSoftware, analyzeCamera } from '../lib/features.js';
import { scorePool, resolveWeights, PROFILES } from '../lib/scoring.js';
import { isFoldableName, foldableType } from '../lib/foldables.js';
import { parseListingMarkdown, parseListingPage, parseListingPageCount, parseProductMarkdown, classifyListingKind, getGsmSourceStatus } from '../lib/gsmarena.js';
import { singleFlight } from '../lib/singleflight.js';
import { parseCriteria, interleaveTasksByBrand, stopRecommendSession, getScanSessionStats } from '../lib/pipeline.js';
import { listModels } from '../lib/models.js';
import { POLLS, POLL_CATEGORIES, applyVote, buildPollPayload } from '../lib/polls.js';
import {
  BRANDS, MIN_YEAR, MAX_PER_BRAND, SCAN_MODES, normalizeScanMode, resolveScanPlan, validateConfig,
} from '../lib/config.js';
import { getLegacyWarmerStatus, planLegacyPriceHints } from '../lib/legacy-warmer.js';
import { validatePhoneEntry } from '../lib/store.js';
import { slugifyPhoneName, phonePath, parsePhonePath } from '../lib/phone-url.js';
import {
  applySecurityHeaders, buildCsp, extractInlineScriptHashes, inlineScriptHash,
  getClientIp, getSiteUrl, hasJsonContentType, isSameOriginRequest,
} from '../lib/security.js';
import { createRateLimiter } from '../lib/rate-limit.js';
import { writeJsonAtomic, readJsonFile, flushJsonWrites, pendingJsonWrites } from '../lib/json-store.js';
import { normalizePriceHistory, appendPricePoint, summarizePriceHistory, renderPriceHistorySvg, PRICE_HISTORY_MAX, PRICE_HISTORY_SAME_PRICE_MS } from '../lib/price-history.js';
import * as Watch from '../public/js/watchlist.js';
import { buildPhoneSeo, renderPhonePage, renderPhoneNotFound, renderRobotsTxt, renderSitemapXml } from '../lib/phone-page.js';
import { listBrands, getBrandStory } from '../lib/ai-tools.js';
import {
  getAiConfig, getAiStatus, checkRateLimit, resetAiState, extractJson,
  normalizeWeights, validateParsedCriteria, parseQueryWithAi, explainPhones, chatWithAi,
  streamChatWithAi, sanitizeChatContext, pickPreselectedPhones, AiError,
  getAiProviderHealth, recordAiFeedback, getAiFeedbackSummary, getAiUsageSummary, logAiEvent,
} from '../lib/ai.js';

// Tarayıcıdaki yüzde ağırlık modelini (public/weights.js) Node içinde yükle
const wmSandbox = {};
vm.runInNewContext(fs.readFileSync(new URL('../public/weights.js', import.meta.url), 'utf8'), wmSandbox);
const WM = wmSandbox.WeightModel;
const W_ORDER = ['camera', 'battery', 'performance', 'gaming', 'display', 'charging', 'updates', 'compact', 'value', 'storage', 'water', 'audio'];

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    console.error(`  ✗ ${name}\n    ${err.message}`);
    process.exitCode = 1;
  }
}

async function testAsync(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ✓ ${name}`);
  } catch (err) {
    console.error(`  ✗ ${name}\n    ${err.message}`);
    process.exitCode = 1;
  }
}

/** Sayfa veri betiğini tarayıcıdaki gibi (fetch → JSON → init) Node VM içinde çalıştırır. */
async function loadClientData(scriptFile, jsonFile, rootKey) {
  const json = JSON.parse(fs.readFileSync(new URL('../public/data/' + jsonFile, import.meta.url), 'utf8'));
  const sandbox = {
    window: {},
    document: { readyState: 'complete', querySelector: () => null, querySelectorAll: () => [] },
    fetch: async () => ({ ok: true, status: 200, json: async () => json }),
    console: { warn: () => {}, error: () => {}, log: () => {} },
  };
  vm.runInNewContext(fs.readFileSync(new URL('../public/' + scriptFile, import.meta.url), 'utf8'), sandbox);
  await new Promise((resolve) => setTimeout(resolve, 0));
  return { data: sandbox.window[rootKey], json, sandbox };
}

const AI_ENV_KEYS = [
  'OPENROUTER_API_KEY', 'OPENROUTER_KEY', 'OPENROUTER_MODELS', 'OPENROUTER_MODEL', 'OPENROUTER_API_URL',
  'TOKENHARBOR_API_KEY', 'TOKENHARBOR_KEY', 'TOKENHARBOR_MODELS', 'TOKENHARBOR_MODEL', 'TOKENHARBOR_BASE_URL', 'TOKENHARBOR_API_URL',
  'AI_ENABLED', 'AI_RETRY_DELAY_MS', 'AI_TOTAL_TIMEOUT_MS', 'AI_REQUEST_TIMEOUT_MS',
  'AI_USAGE_DISABLED', 'AI_RATE_LIMIT_PER_10MIN', 'AI_PARSE_CACHE_MINUTES', 'AI_EXPLAIN_CACHE_HOURS',
];
function snapshotAiEnv() {
  return Object.fromEntries(AI_ENV_KEYS.map((k) => [k, process.env[k]]));
}
function restoreAiEnv(snap) {
  for (const [k, v] of Object.entries(snap)) {
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}
function setAiTestEnv(overrides = {}) {
  process.env.OPENROUTER_API_KEY = 'test-openrouter-key';
  process.env.OPENROUTER_MODELS = 'model-a:free,model-b:free';
  process.env.AI_ENABLED = '1';
  process.env.AI_RETRY_DELAY_MS = '0';
  process.env.AI_TOTAL_TIMEOUT_MS = '5000';
  process.env.AI_REQUEST_TIMEOUT_MS = '2000';
  process.env.AI_USAGE_DISABLED = '1';
  process.env.AI_RATE_LIMIT_PER_10MIN = '30';
  delete process.env.OPENROUTER_KEY;
  delete process.env.OPENROUTER_MODEL;
  delete process.env.OPENROUTER_API_URL;
  delete process.env.TOKENHARBOR_API_KEY;
  delete process.env.TOKENHARBOR_KEY;
  delete process.env.TOKENHARBOR_MODELS;
  delete process.env.TOKENHARBOR_MODEL;
  delete process.env.TOKENHARBOR_BASE_URL;
  delete process.env.TOKENHARBOR_API_URL;
  Object.assign(process.env, overrides);
}
const mockJsonResponse = (status, data) => ({
  ok: status >= 200 && status < 300,
  status,
  text: async () => JSON.stringify(data),
});
const chatCompletion = (message, usage = { prompt_tokens: 12, completion_tokens: 8 }) => ({
  choices: [{ message }],
  usage,
});
/** OpenRouter SSE akışını taklit eden yanıt; her parça `data: ...` satırı olarak okunur. */
const mockStreamResponse = (chunks, status = 200) => {
  const encoder = new TextEncoder();
  const lines = chunks.map((chunk) => `data: ${typeof chunk === 'string' ? chunk : JSON.stringify(chunk)}\n\n`);
  let index = 0;
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: (name) => (String(name).toLowerCase() === 'content-type' ? 'text/event-stream' : null) },
    body: {
      getReader: () => ({
        read: async () => {
          if (index >= lines.length) return { done: true };
          return { value: encoder.encode(lines[index++]), done: false };
        },
        cancel: async () => {},
      }),
    },
  };
};

const offer = (name, price = 30000) => ({
  name, price, offerCount: 5, url: 'https://www.akakce.com/cep-telefonu/x.html', category: 'phone',
});
const best = (model, names, opts) => matchOffers(model, names.map((n) => offer(n)), opts)?.cheapest.name || null;

console.log('\nVeri ve yapılandırma hijyeni');
test('telefon kaydı doğrulaması bozuk kayıtları reddeder, geçerli kaydı normalize eder', () => {
  for (const bad of [null, undefined, [], 'metin', { name: 'İsimsiz' }, { id: '1' }, { id: '  ', name: '  ' }]) {
    assert.throws(() => validatePhoneEntry(bad), /Geçersiz telefon kaydı/);
  }
  assert.deepEqual(validatePhoneEntry({ id: ' 11915 ', name: ' Galaxy S26 ' }), { id: '11915', name: 'Galaxy S26' });
  assert.deepEqual(validatePhoneEntry({ id: 42, specs: { name: 'Spec Adı' } }), { id: '42', name: 'Spec Adı' });
});
test('keşif alt yaş sınırı 2019 ve eski modeller aday havuzuna giriyor', () => {
  assert.equal(MIN_YEAR, 2019, 'MIN_YEAR 2019 olmalı');
  assert.ok(MAX_PER_BRAND >= 120, 'marka başına aday sınırı 2019+ listelerin tamamını kapsamalı');
  const pipeSrc = fs.readFileSync(new URL('../lib/pipeline.js', import.meta.url), 'utf8');
  assert.ok(pipeSrc.includes('legacyRank') && pipeSrc.includes('year < 2023'), '2019–2022 adayları için öncelik sırası yok');
});
test('.env.example kodda kullanılan tüm ortam değişkenlerini listeler', () => {
  const ex = fs.readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
  const keys = new Set([...ex.matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]));
  const expected = [
    'OPENROUTER_API_KEY', 'OPENROUTER_KEY', 'OPENROUTER_MODELS', 'OPENROUTER_MODEL', 'OPENROUTER_SITE_URL',
    'TOKENHARBOR_API_KEY', 'TOKENHARBOR_KEY', 'TOKENHARBOR_MODELS', 'TOKENHARBOR_MODEL', 'TOKENHARBOR_BASE_URL',
    'AI_ENABLED', 'AI_REQUEST_TIMEOUT_MS', 'AI_TOTAL_TIMEOUT_MS', 'AI_RETRY_DELAY_MS',
    'AI_PARSE_CACHE_MINUTES', 'AI_EXPLAIN_CACHE_HOURS', 'AI_RATE_LIMIT_PER_10MIN',
    'AI_USAGE_DISABLED', 'AI_USAGE_FILE', 'AI_FEEDBACK_FILE', 'AI_CIRCUIT_FAILURES', 'AI_CIRCUIT_COOLDOWN_MS',
    'PORT', 'HOST', 'DATA_DIR', 'CACHE_DIR',
    'GSM_MIN_INTERVAL', 'GSM_RETRIES', 'AKAKCE_MIN_INTERVAL', 'READER_MIN_INTERVAL', 'MAX_LIVE_ENRICH',
    'LIVE_BATCH_SIZE', 'MODELS_PAGE_SIZE', 'MODELS_HTTP_CACHE_MS', 'LEGACY_WARMER_DISABLED', 'LEGACY_WARM_LIMIT',
    'SITE_URL', 'TRUST_PROXY',
    'API_RATE_LIMIT_PER_MIN', 'HEAVY_RATE_LIMIT_PER_10MIN', 'WRITE_RATE_LIMIT_PER_MIN',
  ];
  for (const key of expected) assert.ok(keys.has(key), `.env.example eksik: ${key}`);
});

console.log('\nPaylaşılabilir telefon sayfaları (SEO)');
const phoneFixture = (extra = {}) => ({
  id: '14934',
  name: 'Apple iPhone 18 Pro',
  maker: 'apple',
  makerName: 'Apple',
  image: 'https://fdn2.gsmarena.com/vv/bigpic/apple-iphone18-pro.jpg',
  url: 'https://www.gsmarena.com/apple_iphone_18_pro-14934.php',
  announced: 'Sep 2026',
  announcedTs: Date.UTC(2026, 8, 10),
  path: '/telefon/apple-iphone-18-pro-14934',
  brief: { displayIn: 6.3, chipset: 'Apple A20 Pro', batteryMah: 4000 },
  price: {
    bestPrice: 119999,
    storageGB: 256,
    offerCount: 12,
    cheapest: { name: 'Apple iPhone 18 Pro 256 GB', url: 'https://www.akakce.com/cep-telefonu/x.html', price: 119999 },
    variants: [{ name: 'Apple iPhone 18 Pro 256 GB', price: 119999, offerCount: 12, url: 'https://www.akakce.com/cep-telefonu/x.html' }],
    fetchedAt: Date.UTC(2026, 11, 20),
  },
  features: {
    chipset: { score: 100, label: 'Apple A20 Pro (2 nm)' },
    display: { summary: '6,3" LTPO OLED · 120Hz' },
    camera: { summary: '48 MP OIS + 48 MP 4x' },
    battery: { summary: '4000 mAh · 40W' },
    body: { summary: '199 g · IP68' },
    software: { summary: 'iOS 27 · 7 yıl güncelleme' },
    water: { ip: 'IP68', milStd: false },
    audio: { stereo: true, hasJack: false },
    memory: { expandable: false },
    has5g: true,
  },
  specs: {
    quick: {},
    sections: {
      Display: { Type: 'LTPO OLED', Size: '6.3 inches', Resolution: '1200 x 2622 pixels', Protection: 'Ceramic Shield' },
      Platform: { OS: 'iOS 27', Chipset: 'Apple A20 Pro (2 nm)' },
      'Main Camera': { Triple: '48 MP OIS + 48 MP 4x' },
      Battery: { Type: 'Li-Ion 4000 mAh', Charging: '40W wired' },
    },
    tests: { performance: 'AnTuTu 2.400.000', battery: '16 saat' },
    priceText: '€1.299',
    specsAt: Date.UTC(2026, 11, 19),
  },
  related: [
    { id: '14716', name: 'Apple iPhone 18 Pro Max', path: '/telefon/apple-iphone-18-pro-max-14716', image: 'https://fdn2.gsmarena.com/vv/bigpic/apple-iphone18-pro-max.jpg', announced: 'Sep 2026', price: 134999 },
  ],
  sources: { gsmarena: 'https://www.gsmarena.com/apple_iphone_18_pro-14934.php', akakce: 'https://www.akakce.com/cep-telefonu/x.html', specsAt: Date.UTC(2026, 11, 19), priceAt: Date.UTC(2026, 11, 20) },
  updatedAt: Date.UTC(2026, 11, 20),
  ...extra,
});
test('telefon URL yardımcıları Türkçe karakterleri sadeleştirir, kalıcı yolu çözer', () => {
  assert.equal(slugifyPhoneName('Şaşaalı Çağrı Telefonu İIı'), 'sasaali-cagri-telefonu-iii');
  assert.equal(phonePath('14934', 'Apple iPhone 18 Pro'), '/telefon/apple-iphone-18-pro-14934');
  assert.equal(phonePath(14934, '???'), '/telefon/14934');
  assert.deepEqual(parsePhonePath('/telefon/apple-iphone-18-pro-14934'), { id: '14934', requestedSlug: 'apple-iphone-18-pro' });
  assert.deepEqual(parsePhonePath('/telefon/14934/'), { id: '14934', requestedSlug: '' });
  assert.equal(parsePhonePath('/telefon/../secret'), null);
  assert.equal(parsePhonePath('/telefon/abc'), null);
  assert.equal(parsePhonePath('/telefon/14934/extra'), null);
});
test('telefon sayfası SEO meta, canonical, OG/Twitter ve JSON-LD üretir', () => {
  const data = phoneFixture();
  const seo = buildPhoneSeo(data, 'https://eniyitel.example/');
  assert.equal(seo.canonical, 'https://eniyitel.example/telefon/apple-iphone-18-pro-14934');
  assert.match(seo.title, /Apple iPhone 18 Pro Fiyatı ve Teknik Özellikleri/);
  assert.ok(seo.description.length <= 160);
  assert.ok(seo.description.includes('119.999 ₺'));
  const product = seo.jsonLd['@graph'].find((x) => x['@type'] === 'Product');
  const crumbs = seo.jsonLd['@graph'].find((x) => x['@type'] === 'BreadcrumbList');
  assert.equal(product.sku, '14934');
  assert.equal(product.offers.price, '119999');
  assert.equal(product.offers.priceCurrency, 'TRY');
  assert.equal(product.brand.name, 'Apple');
  assert.equal(crumbs.itemListElement.length, 3);
  assert.equal(crumbs.itemListElement[2].item, seo.canonical);

  const html = renderPhonePage(data, { siteUrl: 'https://eniyitel.example' });
  assert.ok(html.includes('<link rel="canonical" href="https://eniyitel.example/telefon/apple-iphone-18-pro-14934">'));
  assert.ok(html.includes('<meta property="og:type" content="product">'));
  assert.ok(html.includes('<meta property="og:url" content="https://eniyitel.example/telefon/apple-iphone-18-pro-14934">'));
  assert.ok(html.includes('<meta property="og:image" content="https://fdn2.gsmarena.com/vv/bigpic/apple-iphone18-pro.jpg">'));
  assert.ok(html.includes('<meta name="twitter:card" content="summary_large_image">'));
  assert.ok(html.includes('<meta name="robots" content="index, follow, max-image-preview:large">'));
  assert.ok(html.includes('<script type="application/ld+json">'));
  assert.ok(html.includes('id="share-btn"'));
  assert.ok(html.includes('data-share-url="https://eniyitel.example/telefon/apple-iphone-18-pro-14934"'));
  assert.ok(html.includes('href="/telefon/apple-iphone-18-pro-max-14716"'));
  assert.ok(html.includes('href="/sonuclar.html?brands=apple"'));
  assert.ok(html.includes('119.999 ₺'));
  assert.ok(html.includes('Apple A20 Pro (2 nm)'));
  assert.ok(html.includes('LTPO OLED'));
  assert.ok(html.includes('GSMArena testleri'));
  assert.ok(html.includes('/js/phone-page.js'));
  assert.ok(html.includes('/menu.js'));
  assert.ok(html.includes('id="i-share"'));
  assert.ok(html.includes('href="/asistan.html?phone=14934"'), 'telefon sayfası bağlamlı asistan bağlantısı tavermelı');
  assert.ok(html.includes('id="i-spark"'));
});
test('telefon sayfası HTML ve JSON-LD çıktısında kaçış uygular, güvensiz URL kullanmaz', () => {
  const data = phoneFixture({
    name: '<script>alert("x")</script> & "Telefon"',
    url: 'javascript:alert(1)',
    image: 'javascript:alert(2)',
    makerName: '<b>Marka</b>',
    price: null,
    sources: { gsmarena: null, akakce: 'javascript:alert(3)' },
  });
  const html = renderPhonePage(data, { siteUrl: 'https://eniyitel.example' });
  assert.equal(html.includes('<script>alert("x")</script>'), false);
  assert.equal(html.includes('javascript:alert'), false);
  assert.ok(html.includes('&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;'));
  assert.ok(html.includes('&lt;b&gt;Marka&lt;/b&gt;'));
  const jsonMatch = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html);
  assert.ok(jsonMatch, 'JSON-LD betiği bulunmalı');
  assert.equal(jsonMatch[1].includes('<'), false, 'JSON-LD içinde ham < olmamalı');
  const parsed = JSON.parse(jsonMatch[1]);
  const product = parsed['@graph'].find((x) => x['@type'] === 'Product');
  assert.equal(product.offers, undefined);
  assert.equal(product.image, undefined);
  assert.ok(html.includes('Fiyat bilgisi henüz yok'));
  assert.ok(html.includes('https://www.akakce.com/arama/?q='));
});
test('telefon bulunamadı sayfası noindex döner; robots ve sitemap doğru üretilir', () => {
  const nf = renderPhoneNotFound('https://eniyitel.example');
  assert.ok(nf.includes('<meta name="robots" content="noindex, follow">'));
  assert.ok(nf.includes('Telefon bulunamadı'));
  const robots = renderRobotsTxt('https://eniyitel.example/');
  assert.ok(robots.includes('Disallow: /api/'));
  assert.ok(robots.includes('Sitemap: https://eniyitel.example/sitemap.xml'));
  const xml = renderSitemapXml([
    { path: '/telefon/a-b-1', lastmod: Date.UTC(2026, 11, 20) },
    { path: '/telefon/a-b-1', lastmod: Date.UTC(2026, 11, 21) },
    { path: '/x?a=1&b=2' },
  ], 'https://eniyitel.example');
  assert.ok(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>'));
  assert.equal((xml.match(/<loc>https:\/\/eniyitel\.example\/telefon\/a-b-1<\/loc>/g) || []).length, 1);
  assert.ok(xml.includes('<lastmod>2026-12-20T00:00:00.000Z</lastmod>'));
  assert.ok(xml.includes('<loc>https://eniyitel.example/x?a=1&amp;b=2</loc>'));
  assert.ok(xml.includes('<loc>https://eniyitel.example/modeller.html</loc>'));
});
test('arayüz telefon sayfalarına bağlantı verir ve paylaşım düğmesi/sembolü içerir', () => {
  const renderSrc = fs.readFileSync(new URL('../public/js/render.js', import.meta.url), 'utf8');
  const appSrc = fs.readFileSync(new URL('../public/app.js', import.meta.url), 'utf8');
  const modellerSrc = fs.readFileSync(new URL('../public/modeller.js', import.meta.url), 'utf8');
  const utilSrc = fs.readFileSync(new URL('../public/js/util.js', import.meta.url), 'utf8');
  const serverSrc = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.ok(renderSrc.includes("from './util.js'") && renderSrc.includes('phonePath'));
  assert.ok(renderSrc.includes('Telefon Sayfası') && renderSrc.includes('share-phone'));
  assert.ok(appSrc.includes("action === 'share-phone'"));
  assert.ok(modellerSrc.includes('model-share') && modellerSrc.includes('Telefon Sayfası'));
  assert.ok(utilSrc.includes('shareLink'));
  for (const name of ['index.html', 'sonuclar.html', 'modeller.html']) {
    const html = fs.readFileSync(new URL('../public/' + name, import.meta.url), 'utf8');
    assert.ok(html.includes('id="i-share"'), `${name} paylaşım ikonu içermeli`);
  }
  for (const token of ['/robots.txt', '/sitemap.xml', "'/telefon/'", 'parsePhonePath', 'renderPhonePage', 'renderPhoneNotFound']) {
    assert.ok(serverSrc.includes(token), `server.js eksik: ${token}`);
  }
});

console.log('\nAkakçe model eşleştirme');
test('aynı modelin farklı depolama/renk varyantlarından en ucuzunu seçer', () => {
  const m = matchOffers('Samsung Galaxy S26 Ultra', [
    { ...offer('Samsung Galaxy S26 Ultra 256 GB 12 GB Siyah', 89999) },
    { ...offer('Samsung Galaxy S26 Ultra 256 GB 12 GB', 87999) },
    { ...offer('Samsung Galaxy S26 Ultra 512 GB 12 GB', 98999) },
  ]);
  assert.equal(m.bestPrice, 87999);
  assert.equal(m.storageGB, 256);
  assert.equal(m.ramGB, 12);
});
test('FE / Ultra / Plus gibi ekler yanlış eşleşmez', () => {
  const names = ['Samsung Galaxy S24 FE 256 GB', 'Samsung Galaxy S24 256 GB', 'Samsung Galaxy S24 Ultra 256 GB', 'Samsung Galaxy S24 Plus 256 GB'];
  assert.equal(best('Samsung Galaxy S24', names), 'Samsung Galaxy S24 256 GB');
  assert.equal(best('Samsung Galaxy S24 FE', names), 'Samsung Galaxy S24 FE 256 GB');
  assert.equal(best('Samsung Galaxy S24 Ultra', names), 'Samsung Galaxy S24 Ultra 256 GB');
  assert.equal(best('Samsung Galaxy S24+', names), 'Samsung Galaxy S24 Plus 256 GB');
});
test('"Z Fold8" ↔ "Z Fold 8" boşluk farkı ve Max ek işlenir', () => {
  const names = ['Samsung Galaxy Z Fold 8 256 GB 12 GB', 'Samsung Galaxy Z Fold 8 Ultra 256 GB 12 GB'];
  assert.equal(best('Samsung Galaxy Z Fold8 Ultra 5G', names), 'Samsung Galaxy Z Fold 8 Ultra 256 GB 12 GB');
  assert.equal(best('Samsung Galaxy Z Fold8 5G', names), 'Samsung Galaxy Z Fold 8 256 GB 12 GB');
});
test('4G/5G sürümleri karışmaz; kardeş model yoksa 5G eki zorunlu değildir', () => {
  const names = ['Samsung Galaxy A07 128 GB', 'Samsung Galaxy A07 5G 128 GB'];
  assert.equal(best('Samsung Galaxy A07 5G', names, { strictConn: true }), 'Samsung Galaxy A07 5G 128 GB');
  assert.equal(best('Samsung Galaxy A07', names), 'Samsung Galaxy A07 128 GB');
  // Kardeş model yoksa (A57 yalnızca 5G): 5G yazmayan teklif kabul edilir
  assert.equal(best('Samsung Galaxy A57 5G', ['Samsung Galaxy A57 256 GB 8 GB'], { strictConn: false }), 'Samsung Galaxy A57 256 GB 8 GB');
  assert.equal(best('Samsung Galaxy A57 5G', ['Samsung Galaxy A57 256 GB 8 GB'], { strictConn: true }), null);
});
test('"Spark Go 2" / "Reno 16 F" gibi farklı modeller ayırt edilir', () => {
  assert.equal(best('Tecno Spark Go 5G', ['Tecno Spark Go 2 128 GB', 'Tecno Spark Go 5G 128 GB']), 'Tecno Spark Go 5G 128 GB');
  assert.equal(best('Tecno Spark Go 5G', ['Tecno Spark Go 2 128 GB']), null);
  assert.equal(best('Oppo Reno16 5G', ['Oppo Reno 16 F 128 GB']), null);
  assert.equal(best('Oppo Reno16 5G', ['Oppo Reno 16 F 128 GB', 'Oppo Reno 16 256 GB']), 'Oppo Reno 16 256 GB');
  assert.equal(best('Motorola Edge 70 5G', ['Motorola Edge 70 Fusion 256 GB']), null);
  assert.equal(best('Motorola Edge 70 5G', ['Motorola Edge 70 Fusion 256 GB', 'Motorola Edge 70 256 GB Siyah']), 'Motorola Edge 70 256 GB Siyah');
  // Kısa model adı, başka bir alt markanın uzun adının içinde yakalanmaz
  assert.equal(best('Xiaomi 17 5G', ['Xiaomi Redmi 17 5G 256 GB 4 GB']), null);
  assert.equal(best('Xiaomi 17 5G', ['Xiaomi Redmi 17 5G 256 GB 4 GB', 'Xiaomi 17 5G 256 GB 12 GB']), 'Xiaomi 17 5G 256 GB 12 GB');
});
test('Apple ve Poco için marka öneki olmadan arama üretilir', () => {
  assert.deepEqual(priceQueries('Apple iPhone 18 Pro Max').slice(0, 2), ['iPhone 18 Pro Max', 'Apple iPhone 18 Pro Max']);
  assert.equal(priceQueries('Xiaomi Poco F9 Pro 5G')[0], 'Poco F9 Pro');
  assert.equal(priceQueries('Samsung Galaxy A57 5G')[0], 'Samsung Galaxy A57');
});
test('varyant ayrıştırma (GB/TB)', () => {
  assert.deepEqual(parseVariant('Samsung Galaxy S26 Ultra 1 TB 16 GB'), { storageGB: 1024, ramGB: 16 });
  assert.deepEqual(parseVariant('iPhone 18 Pro Max 256 GB'), { storageGB: 256, ramGB: null });
});
test('aksesuar ve telefon dışı sonuçlar elenir', () => {
  const offers = [
    { ...offer('Samsung Galaxy A57 Kılıf'), url: 'https://www.akakce.com/cep-telefonu/x.html' },
    { ...offer('Samsung Galaxy A57 128 GB'), url: 'https://www.akakce.com/cep-telefonu/x.html' },
  ];
  assert.equal(matchOffers('Samsung Galaxy A57 5G', offers).cheapest.name, 'Samsung Galaxy A57 128 GB');
  const acc = [{ ...offer('Samsung Galaxy A57 128 GB Ekran Koruyucu') }];
  assert.equal(matchOffers('Samsung Galaxy A57 5G', acc), null);
});

console.log('\nÖzellik çıkarımı');
test('çipset puanları mantıklı sıralanır', () => {
  const scores = [
    'Mediatek Helio G81 (12 nm)', 'Qualcomm Snapdragon 6s Gen 4 (4 nm)', 'Qualcomm Snapdragon 7s Gen 4 (4 nm)',
    'Qualcomm SM8850-1-AD Snapdragon 8 Elite Gen 5 (3 nm)', 'Apple A20 Pro (2 nm)',
  ].map((c) => chipsetScore(c).score);
  for (let i = 1; i < scores.length; i++) assert.ok(scores[i] > scores[i - 1], `beklenen artış: ${scores.join(' < ')}`);
  const multi = chipsetScore('Qualcomm SM8650-AC Snapdragon 8 Gen 3 (4 nm) - USA | Exynos 2400 (4 nm) - International');
  assert.equal(multi.label.includes('Snapdragon 8 Gen 3'), true);
});
test('şarj gücü: ters kablosuz şarj kablolu güç sanılmaz, watt yoksa yüzde/süreden tahmin edilir', () => {
  const ip = analyzeBattery({ batteryType: 'Li-Ion 5567 mAh', charging: 'Wired, PD3.2, AVS, 50% in 15 min | 25W wireless MagSafe/Qi2 | 4.5W reverse wired', testBattery: 'Active use score 19:20h' });
  assert.ok(ip.wiredW >= 35 && ip.wiredW <= 50, `tahmini kablolu güç: ${ip.wiredW}`);
  assert.equal(ip.wirelessW, 25);
  assert.equal(ip.activeUseH, 19.33);
  const rn = analyzeBattery({ batteryType: 'Si/C Li-Ion 8340 mAh - version 1 | Si/C Li-Ion 9000 mAh - version 2', charging: '67W wired, PD3.0, 50% in 34 min | 22.5W reverse wired' });
  assert.equal(rn.capacityMah, 9000);
  assert.equal(rn.wiredW, 67);
});
test('yazılım: "HIOS" iOS sanılmaz, güncelleme taahhüdü okunur', () => {
  const hios = analyzeSoftware({ os: 'Android 16, HIOS 16' });
  assert.equal(hios.isIOS, false);
  assert.equal(hios.osName, 'Android');
  const a57 = analyzeSoftware({ os: 'Android 16, upgradable to Android 17, up to 6 major OS updates' });
  assert.equal(a57.updatesYears, 6);
  const ios = analyzeSoftware({ os: 'iOS 27.3' });
  assert.equal(ios.isIOS, true);
  assert.equal(ios.updatesYears, 6);
});
test('kamera: OIS, telefoto ve video puana yansır', () => {
  const high = analyzeCamera('200 MP, f/1.4, 23mm (wide), 1/1.3", OIS | 50 MP, f/2.4, 67mm (telephoto), 5x optical zoom, OIS | 50 MP, f/1.7 (ultrawide)', null, '8K@30fps, 4K60fps', '12 MP, f/2.2, PDAF', null);
  const low = analyzeCamera('13 MP, f/2.2 (wide)', null, '1080p@30fps', '8 MP', null);
  assert.ok(high.score > low.score + 60);
  assert.equal(high.hasOis, true);
  assert.equal(high.maxZoom, 5);
  assert.equal(high.video.is8k, true);
  assert.equal(low.hasTele, false);
});

console.log('\nPuanlama');
const sample = (id, name, price, over) => ({
  id, name, maker: 'x', makerName: 'X', image: null, url: '', announced: 'Oca 2026', price: { bestPrice: price, offerCount: 10, cheapest: { url: '' }, storageGB: 256, ramGB: 8 },
  features: {
    chipset: { score: 90, label: 'Flagship' }, camera: { score: 150, summary: '50 MP OIS + 50 MP 5x', videoLabel: '8K video', hasOis: true, hasTele: true, selfieMp: 12 },
    display: { raw: 90, chip: '6.7" OLED 120Hz', refreshHz: 120, isOled: true, sizeIn: 6.7, peakNits: 2500 },
    body: { weightG: 190, ip: 'IP68', milStd: false },
    battery: { usageH: 18, capacityMah: 5000, wiredW: 65, hasWireless: true, chargingRaw: 75, wiredLabel: '65W', wirelessLabel: '15W kablosuz', hasReverse: false, measured: true, lifeLabel: '18 sa' },
    software: { updatesYears: 7, summary: 'Android 17 · 7 yıl güncelleme' }, memory: { minStorage: 256, minRam: 8, summary: '256 GB', ramSummary: '8 GB', expandable: false },
    audio: { raw: 35, summary: 'Stereo' }, compact: { raw: 30 }, water: { raw: 90, ip: 'IP68', milStd: false }, has5g: true,
    ...over,
  },
});
test('ağırlıklar temizlenir, boş ağırlık Dengeli profiline döner', () => {
  assert.deepEqual(resolveWeights({ camera: 3, battery: -1, hack: 99 }), { camera: 3 });
  assert.deepEqual(resolveWeights({}), PROFILES.find((p) => p.key === 'balanced').weights);
});
test('kamera öncelikli profilde kamerası güçlü ama pahalı model, ucuz dengeli modeli geçer', () => {
  const cameraProfile = PROFILES.find((p) => p.key === 'camera').weights;
  const flagship = sample('a', 'Flagship', 90000, {});
  const cheap = sample('b', 'Ucuz', 30000, {
    chipset: { score: 55, label: 'Mid' }, camera: { score: 85, summary: '50 MP OIS', videoLabel: '4K video', hasOis: true, hasTele: false, selfieMp: 13 },
    display: { raw: 65, chip: '6.7" OLED 120Hz', refreshHz: 120, isOled: true, sizeIn: 6.7, peakNits: 1200 },
    battery: { usageH: 15, capacityMah: 5500, wiredW: 45, hasWireless: false, chargingRaw: 45, wiredLabel: '45W', wirelessLabel: null, hasReverse: false, measured: true, lifeLabel: '15 sa' },
    software: { updatesYears: 5, summary: 'Android 16 · 5 yıl güncelleme' },
  });
  const res = scorePool([flagship, cheap], cameraProfile, { budgetMax: 100000 });
  assert.equal(res[0].name, 'Flagship');
  assert.ok(res[0].match > res[1].match);
  assert.ok(res[0].breakdown.every((b) => b.norm >= 0 && b.norm <= 100));
});
test('bütçe dostu profilde ucuz model öne geçer', () => {
  const budgetProfile = PROFILES.find((p) => p.key === 'budget').weights;
  const flagship = sample('a', 'Flagship', 90000, {});
  const cheap = sample('b', 'Ucuz', 20000, { chipset: { score: 55, label: 'Mid' }, camera: { score: 85, summary: '50 MP', videoLabel: '4K', hasOis: true, hasTele: false, selfieMp: 13 } });
  const res = scorePool([flagship, cheap], budgetProfile, {});
  assert.equal(res[0].name, 'Ucuz');
});

console.log('\nYüzde ağırlık modeli (toplam daima %100)');
const wstate = (weights, lastKey = null) => ({ weights: { ...weights }, track: { lastKey, runKey: null, runDonor: null }, manual: new Set() });
const sum = (w) => Object.values(w).reduce((s, v) => s + v, 0);
const adj = (s, key, target, opts) => WM.adjust(s.weights, s.track, W_ORDER, s.manual, key, target, opts);
const en = (s, key, pct = 10) => WM.enable(s.weights, s.track, W_ORDER, s.manual, key, pct);
const dis = (s, key) => WM.disable(s.weights, s.track, W_ORDER, s.manual, key);
const valid = (s) => {
  assert.ok(Math.abs(sum(s.weights) - 100) < 0.01, `toplam ${sum(s.weights)}`);
  assert.equal(WM.isValid(s.weights), true, `geçersiz: ${JSON.stringify(s.weights)}`);
};

test('tüm profillerin ağırlıkları en az %1 ve toplamı 100', () => {
  for (const p of PROFILES) {
    assert.ok(Math.abs(sum(p.weights) - 100) < 0.01, `${p.name} toplamı ${sum(p.weights)}`);
    assert.ok(Object.values(p.weights).every((w) => w >= 1), p.name);
  }
});
test('Dengeli profilde 12 kriterin tamamı eşit yüzdeye sahip (%100 / 12)', () => {
  const balanced = PROFILES.find((p) => p.key === 'balanced');
  assert.deepEqual(Object.keys(balanced.weights).sort(), [...W_ORDER].sort(), 'Dengeli tüm kriterleri içermeli');
  const values = Object.values(balanced.weights);
  assert.ok(values.every((w) => Math.abs(w - 100 / 12) < 1e-9), 'Dengeli ağırlıkları eşit olmalı');
  assert.ok(Math.abs(sum(balanced.weights) - 100) < 0.01);
});
test('kaydırıcı/+/− ile artırınca fark önce en son değiştirilen öncelikten düşülür (%101 olmaz)', () => {
  const s = wstate({ camera: 30, performance: 50, battery: 20 }, 'camera');
  adj(s, 'performance', 51);
  assert.deepEqual(s.weights, { camera: 29, performance: 51, battery: 20 });
  valid(s);
});
test('aynı öncelik üzerinde ardışık artışlarda tercih edilen bağışçı korunur', () => {
  const s = wstate({ camera: 30, performance: 50, battery: 20 }, 'camera');
  adj(s, 'performance', 51); // kamera 29
  adj(s, 'performance', 56); // yine kamera 24
  assert.deepEqual(s.weights, { camera: 24, performance: 56, battery: 20 });
  valid(s);
});
test('önce değiştirilen yoksa fark en yüksek paylı diğer öncelikten düşülür', () => {
  const s = wstate({ camera: 30, performance: 50, battery: 20 });
  adj(s, 'camera', 35);
  assert.deepEqual(s.weights, { camera: 35, performance: 45, battery: 20 });
  valid(s);
});
test('azaltınca fark tercih edilene (yoksa en yüksek paylıya) eklenir', () => {
  const a = wstate({ camera: 30, performance: 50, battery: 20 }, 'battery');
  adj(a, 'camera', 20);
  assert.deepEqual(a.weights, { camera: 20, performance: 50, battery: 30 });
  const b = wstate({ camera: 30, performance: 50, battery: 20 });
  adj(b, 'battery', 10);
  assert.deepEqual(b.weights, { camera: 30, performance: 60, battery: 10 });
});
test('hiçbir öncelik %100 sınırını aşamaz; diğerleri en az %1 kalır', () => {
  const s = wstate({ camera: 30, performance: 50, battery: 20 }, 'camera');
  adj(s, 'camera', 100); // en fazla 98 olabilir
  assert.deepEqual(s.weights, { camera: 98, performance: 1, battery: 1 });
  valid(s);
});
test('bütün öncelikleri makslamaya çalışmak bile toplamı 100 tutar (asla %101, %800 olmaz)', () => {
  const s = wstate({ camera: 30, performance: 50, battery: 20 });
  for (let round = 0; round < 4; round++) {
    for (const key of Object.keys(s.weights)) {
      adj(s, key, 100);
      valid(s);
    }
  }
  assert.equal(Object.values(s.weights).sort((a, b) => a - b).join(','), '1,1,98');
  const big = wstate(PROFILES[0].weights);
  for (let round = 0; round < 6; round++) for (const key of Object.keys(big.weights)) { adj(big, key, 100); valid(big); }
  assert.equal(Object.values(big.weights).filter((w) => Math.abs(w - 1) < 1e-6).length, 11);
  assert.equal(Object.values(big.weights).filter((w) => w > 1).length, 1);
});
test('yeni öncelik eklemek %10 alır; pay önce tercih edilenden, yoksa en yüksek paylıdan düşülür', () => {
  const s = wstate({ camera: 30, performance: 50, battery: 20 }, 'camera');
  en(s, 'display', 10);
  assert.deepEqual(s.weights, { camera: 20, performance: 50, battery: 20, display: 10 });
  valid(s);
  const t = wstate({ camera: 30, performance: 50, battery: 20 });
  en(t, 'display', 10);
  assert.deepEqual(t.weights, { camera: 30, performance: 40, battery: 20, display: 10 });
  valid(t);
});
test('öncelik kapatmak payını tercih edilene (yoksa en yüksek paylıya) aktarır', () => {
  const s = wstate({ camera: 30, performance: 50, battery: 20 }, 'battery');
  assert.equal(dis(s, 'performance'), true);
  assert.deepEqual(s.weights, { camera: 30, battery: 70 });
  valid(s);
  const t = wstate({ camera: 30, performance: 50, battery: 20 });
  assert.equal(dis(t, 'performance'), true);
  assert.deepEqual(t.weights, { camera: 80, battery: 20 });
  valid(t);
});
test('son kalan öncelik kapatılamaz; tek öncelik %100 kilitlidir', () => {
  const s = wstate({ camera: 100 });
  assert.equal(dis(s, 'camera'), false);
  assert.equal(adj(s, 'camera', 40), false);
  assert.deepEqual(s.weights, { camera: 100 });
  const t = wstate({ camera: 30, performance: 70 });
  assert.equal(dis(t, 'camera'), true);
  assert.deepEqual(t.weights, { performance: 100 });
  valid(t);
});
test('sayı kutusuna elle yazılan değerler sabit kalır: 30 / 50 / 20 sırayla yazılınca tam istenen çıkar', () => {
  const s = wstate({ camera: 65, battery: 20, performance: 15 });
  adj(s, 'camera', 30, { typed: true }); // kamera sabitlendi; açığa çıkan %35 sabit olmayan en yüksek paylıya (batarya) gider
  valid(s);
  assert.equal(s.weights.camera, 30);
  adj(s, 'performance', 50, { typed: true }); // performans sabitlendi; +35 sabit olmayan bataryadan düşer, kamera korunur
  valid(s);
  adj(s, 'battery', 20, { typed: true });
  valid(s);
  assert.deepEqual(s.weights, { camera: 30, performance: 50, battery: 20 });
  assert.deepEqual([...s.manual].sort(), ['battery', 'camera', 'performance']);
});
test('elle yazılan değer korunur; sonraki kaydırıcı artışı sabit olmayan önceliklerden karşılanır', () => {
  const s = wstate({ camera: 65, battery: 20, performance: 15 });
  adj(s, 'camera', 30, { typed: true }); // kamera 30 (sabit), batarya 55
  adj(s, 'performance', 50, { typed: false }); // kaydırıcı: sabit olmayan en yüksek paylı batarya 55 → 20
  assert.deepEqual(s.weights, { camera: 30, performance: 50, battery: 20 });
  valid(s);
});
test('tüm değerler elle yazıldıysa +1 artış önce en son değiştirilen sabit öncelikten düşer', () => {
  const s = wstate({ camera: 30, performance: 50, battery: 20 });
  adj(s, 'camera', 30, { typed: true });
  adj(s, 'performance', 50, { typed: true });
  adj(s, 'battery', 20, { typed: true }); // son değiştirilen: battery
  adj(s, 'performance', 51, { typed: false }); // kaydırıcı/artış: battery 20 → 19
  assert.deepEqual(s.weights, { camera: 30, performance: 51, battery: 19 });
  valid(s);
});
test('silme, ekleme, kaydırma, yazma karışık işlemlerde de toplam her adımda 100 kalır', () => {
  const s = wstate({ ...PROFILES[0].weights });
  const ops = [
    () => adj(s, 'camera', 37, { typed: true }),
    () => adj(s, 'battery', 1, { typed: false }),
    () => en(s, 'gaming', 10),
    () => adj(s, 'gaming', 100, { typed: false }),
    () => dis(s, 'performance'),
    () => en(s, 'water', 10),
    () => adj(s, 'water', 1, { typed: false }),
    () => adj(s, 'value', 40, { typed: true }),
    () => adj(s, 'updates', 250, { typed: true }),
    () => dis(s, 'camera'),
    () => adj(s, 'battery', 0, { typed: true }), // 1'e çekilir
  ];
  for (const [i, op] of ops.entries()) {
    op();
    valid(s);
  }
});
test('API ağırlıkları yüzde olarak kabul eder (0–100)', () => {
  assert.deepEqual(resolveWeights({ camera: 30, performance: 50, battery: 20 }), { camera: 30, performance: 50, battery: 20 });
  assert.equal(resolveWeights({ camera: 500 }).camera, 100);
});
test('Eşitle yalnızca seçili kriterlerin yüzdelerini eşitler', () => {
  const s = wstate({ camera: 45, performance: 35, battery: 20, gaming: 0 });
  s.manual.add('camera');
  assert.equal(WM.equalize(s.weights, W_ORDER, s.manual), 3);
  for (const k of ['camera', 'performance', 'battery']) {
    assert.ok(Math.abs(s.weights[k] - 100 / 3) < 1e-9, `${k} eşit değil: ${s.weights[k]}`);
  }
  assert.equal(s.weights.gaming, 0, 'kapalı kriter açılmamalı');
  assert.equal(s.manual.size, 0, 'elle sabitlenen değerler temizlenmeli');
  valid(s);

  const one = wstate({ camera: 100 });
  assert.equal(WM.equalize(one.weights, W_ORDER, one.manual), 1);
  assert.equal(one.weights.camera, 100);
  assert.equal(WM.equalize({}, W_ORDER), 0);
});

console.log('\nEfsaneler & menü');
const mythLoaded = await loadClientData('efsaneler.js', 'myths.json', 'EfsanelerData');
const ED = mythLoaded.data;
const htmlFiles = ['index.html', 'sonuclar.html', 'efsaneler.html', 'katlanabilir.html', 'markalar.html', 'sozluk.html', 'modeller.html'].map((name) => ({
  name,
  html: fs.readFileSync(new URL('../public/' + name, import.meta.url), 'utf8'),
}));

test('Eşitle düğmesi hem ana sayfada hem katlanabilir sayfasında var', () => {
  for (const name of ['index.html', 'katlanabilir.html']) {
    const html = htmlFiles.find((f) => f.name === name).html;
    assert.ok(html.includes('id="priorities-equalize"'), `${name}: Eşitle düğmesi yok`);
    assert.ok(html.includes('id="priorities-reset"'), `${name}: Profile sıfırla düğmesi yok`);
  }
});
test('tarama başarısız olunca otomatik yeniden denenir ve elle Yeniden Tara düğmesi var', () => {
  const html = htmlFiles.find((f) => f.name === 'sonuclar.html').html;
  assert.ok(html.includes('id="scan-retry-btn"'), 'Yeniden Tara düğmesi yok');
  assert.ok(html.includes('id="scan-retry"'), 'Yeniden Tara kapsayıcısı yok');
  const scanSource = fs.readFileSync(new URL('../public/js/scan.js', import.meta.url), 'utf8');
  assert.ok(scanSource.includes('MAX_SCAN_RETRIES'), 'Otomatik yeniden deneme sabiti yok');
  assert.ok(scanSource.includes('failScanWithRetry'), 'Yeniden deneme fonksiyonu yok');
  assert.ok(scanSource.includes('startSearch(state.lastCriteria, { retry: true })'), 'Otomatik yeniden başlatma çağrısı yok');
});
test('canlı tarama: dalga devamı, durdurma ve kaynak sağlığı arayüzleri mevcut', () => {
  const html = htmlFiles.find((f) => f.name === 'sonuclar.html').html;
  for (const id of ['scan-stop', 'scan-actions', 'scan-more-btn', 'results-more', 'source-health']) {
    assert.ok(html.includes(`id="${id}"`), `sonuclar.html eksik: #${id}`);
  }
  const scanSource = fs.readFileSync(new URL('../public/js/scan.js', import.meta.url), 'utf8');
  for (const marker of ['continueScan', 'stopScan', 'sessionId', '/api/recommend/stop', 'refreshSourceHealth', 'prepareContinuationUI']) {
    assert.ok(scanSource.includes(marker), `scan.js eksik: ${marker}`);
  }
  const serverSrc = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.ok(serverSrc.includes("'/api/recommend/stop'") && serverSrc.includes('stopRecommendSession'), 'durdurma ucu yok');
  assert.ok(serverSrc.includes('getAkakceSourceStatus') && serverSrc.includes('getGsmSourceStatus'), 'health kaynak durumu yok');
  const pipeSrc = fs.readFileSync(new URL('../lib/pipeline.js', import.meta.url), 'utf8');
  assert.ok(pipeSrc.includes('SCAN_SESSIONS') && pipeSrc.includes('options.sessionId') && pipeSrc.includes('LIVE_BATCH_SIZE'), 'oturum/dalga altyapısı yok');
  const storeSrc = fs.readFileSync(new URL('../lib/store.js', import.meta.url), 'utf8');
  assert.ok(storeSrc.includes('singleFlight') && storeSrc.includes('getInFlightStatus'), 'single-flight katmanı yok');
});

await testAsync('tekilleştirme: eşzamanlı aynı anahtar tek işte birleşir, bitince temizlenir, hata sonrası yeniden dener', async () => {
  const map = new Map();
  let calls = 0;
  let release;
  const gate = new Promise((resolve) => { release = resolve; });
  const job = () => { calls++; return gate.then(() => 'ok'); };
  const p1 = singleFlight(map, 'a', job);
  const p2 = singleFlight(map, 'a', job);
  assert.equal(p1, p2);
  assert.equal(map.size, 1);
  await Promise.resolve();
  assert.equal(calls, 1);
  release();
  assert.equal(await p1, 'ok');
  assert.equal(await p2, 'ok');
  assert.equal(map.size, 0, 'iş bitince kayıt temizlenmeli');
  await singleFlight(map, 'a', async () => { calls++; return 'again'; });
  assert.equal(calls, 2);
  assert.equal(map.size, 0);
  await assert.rejects(() => singleFlight(map, 'fail', async () => { throw new Error('boom'); }), /boom/);
  assert.equal(map.size, 0, 'hata sonrası da kayıt temizlenmeli');
});

test('aday sıralaması markalar arasında dönüşümlü ilerler', () => {
  const tasks = [
    { phone: { id: '1', maker: 'samsung' } },
    { phone: { id: '2', maker: 'samsung' } },
    { phone: { id: '3', maker: 'samsung' } },
    { phone: { id: '4', maker: 'apple' } },
    { phone: { id: '5', maker: 'apple' } },
    { phone: { id: '6', maker: 'xiaomi' } },
  ];
  assert.deepEqual(interleaveTasksByBrand(tasks).map((t) => t.phone.id), ['1', '4', '6', '2', '5', '3']);
  assert.equal(interleaveTasksByBrand([]).length, 0);
});

test('kaynak sağlığı ve tarama oturumu durumu ağsız güvenli döner', () => {
  const gs = getGsmSourceStatus();
  assert.equal(typeof gs.gsmarena.blocked, 'boolean');
  assert.equal(typeof gs.reader.blocked, 'boolean');
  assert.ok(gs.gsmarena.requests >= 0 && gs.reader.requests >= 0);
  const ak = getAkakceSourceStatus();
  assert.equal(typeof ak.cooldownRemainingMs, 'number');
  assert.ok(ak.requests >= 0 && ak.rateLimits >= 0);
  assert.equal(stopRecommendSession('olmayan-oturum'), false);
  assert.ok(getScanSessionStats().active >= 0);
});

test('efsane verisi bütünlüklü: benzersiz kimlik, geçerli kategori/sonuç, zorunlu alanlar', () => {
  assert.ok(ED && Array.isArray(ED.MYTHS), 'EfsanelerData yüklenemedi');
  assert.ok(ED.MYTHS.length >= 40, `beklenen en az 40 efsane, bulunan ${ED.MYTHS.length}`);
  const ids = new Set();
  const catKeys = new Set(ED.CATEGORIES.map((c) => c.key));
  for (const m of ED.MYTHS) {
    assert.ok(m.id && !ids.has(m.id), `kimlik benzersiz değil: ${m.id}`);
    ids.add(m.id);
    assert.ok(catKeys.has(m.category), `geçersiz kategori: ${m.id} → ${m.category}`);
    assert.ok(ED.VERDICTS[m.verdict], `geçersiz sonuç: ${m.id} → ${m.verdict}`);
    for (const field of ['question', 'short', 'detail', 'tip', 'basis']) {
      assert.ok(typeof m[field] === 'string' && m[field].trim().length > 10, `${m.id}: ${field} eksik`);
    }
    assert.ok(Array.isArray(m.tags) && m.tags.length >= 1, `${m.id}: etiket yok`);
  }
  for (const c of ED.CATEGORIES) {
    if (c.key === 'all') continue;
    const n = ED.MYTHS.filter((m) => m.category === c.key).length;
    assert.ok(n >= 4, `${c.name} kategorisinde yeterli içerik yok (${n})`);
  }
  for (const v of Object.keys(ED.VERDICTS)) {
    assert.ok(ED.MYTHS.some((m) => m.verdict === v), `${v} etiketli efsane yok`);
  }
});

test('efsane araması aksan duyarsız ve çok kelimeli çalışır; kategori/sonuç birlikte süzülür', () => {
  const sarj = ED.filterMyths(ED.MYTHS, { query: 'sarj' });
  assert.ok(sarj.length >= 5, 'şarj araması yeterli sonuç döndürmedi');
  assert.ok(sarj.some((m) => /şarj|Şarj/.test(m.question + m.short + m.detail)));
  const gece = ED.filterMyths(ED.MYTHS, { query: 'gece sarj' });
  assert.ok(gece.some((m) => m.id === 'gece-sarj'));
  const pilEfsane = ED.filterMyths(ED.MYTHS, { category: 'pil', verdict: 'efsane' });
  assert.ok(pilEfsane.length >= 3 && pilEfsane.every((m) => m.category === 'pil' && m.verdict === 'efsane'));
  assert.equal(ED.filterMyths(ED.MYTHS, { query: 'kesinlikle-olmayan-kelime-xyz' }).length, 0);
});

test('kritik telefon tartışmaları ve efsaneler kütüphanede var', () => {
  const find = (q) => ED.filterMyths(ED.MYTHS, { query: q }).map((m) => m.id);
  assert.ok(find('gece şarj').includes('gece-sarj'));
  assert.ok(find('megapiksel').includes('megapiksel'));
  assert.ok(find('5g sağlık').includes('5g-saglik'));
  assert.ok(find('ip68').includes('ip68'));
  assert.ok(find('iphone android').includes('iphone-android'));
  assert.ok(find('xiaomi çin').includes('cin-casusluk'));
  assert.ok(find('güncelleme yavaş').includes('guncelleme-yavaslatir'));
  assert.ok(find('pirinç').includes('pirinc'));
});

console.log('\nKatlanabilir telefon tespiti');
test('katlanabilir model adları tanınır; normal telefonlar karışmaz', () => {
  const foldables = [
    ['Samsung Galaxy Z Fold8 Ultra 5G', 'book'],
    ['Samsung Galaxy Z Flip8 5G', 'flip'],
    ['Samsung Galaxy Z TriFold 5G', 'tri'],
    ['Google Pixel 11 Pro Fold', 'book'],
    ['Motorola Razr 60', 'flip'],
    ['Motorola Razr Fold 5G', 'book'],
    ['Honor Magic V6 5G', 'book'],
    ['Honor Magic V Flip 2 5G', 'flip'],
    ['Huawei Mate XT 2 Ultimate 5G', 'tri'],
    ['Huawei Mate X7 5G', 'book'],
    ['Xiaomi Mix Flip 2 5G', 'flip'],
    ['Oppo Find N6 5G', 'book'],
    ['OnePlus Open', 'book'],
    ['vivo X Fold6 5G', 'book'],
    ['Tecno Phantom V Fold2', 'book'],
    ['Infinix Zero Flip', 'flip'],
    ['Apple iPhone Duo Fold', 'book'],
  ];
  for (const [name, type] of foldables) {
    assert.equal(isFoldableName(name), true, `katlanabilir sayılmalı: ${name}`);
    assert.equal(foldableType(name), type, `tür yanlış: ${name}`);
  }
  for (const name of ['Samsung Galaxy S26 Ultra', 'Apple iPhone 18 Pro', 'Xiaomi Redmi Note 15', 'Honor 600 5G', 'Google Pixel 10 Pro']) {
    assert.equal(isFoldableName(name), false, `normal telefon sayılmamalı: ${name}`);
  }
  assert.equal(parseCriteria({ foldable: '1' }).foldable, true);
  assert.equal(parseCriteria({ foldable: 'true' }).foldable, true);
  assert.equal(parseCriteria({}).foldable, false);
  const html = htmlFiles.find((f) => f.name === 'katlanabilir.html').html;
  assert.ok(html.includes('data-page="foldable"') && html.includes('id="finder-form"') && html.includes('id="priority-grid"'));
  const navSource = fs.readFileSync(new URL('../public/js/navigation.js', import.meta.url), 'utf8');
  assert.ok(navSource.includes("params.set('foldable', '1')") && navSource.includes("params.get('foldable')"));
});

console.log('\nMarka hikayeleri & özellik rehberi');
const brandLoaded = await loadClientData('markalar.js', 'brands.json', 'MarkalarData');
const MD = brandLoaded.data;
const termLoaded = await loadClientData('sozluk.js', 'terms.json', 'SozlukData');
const SD = termLoaded.data;

test('marka hikayeleri bütünlüklü: katalogdaki tüm markalar + sektörden çekilenler var', () => {
  assert.ok(MD && Array.isArray(MD.BRANDS), 'MarkalarData yüklenemedi');
  assert.ok(MD.BRANDS.length >= 45, `beklenen en az 45 marka, bulunan ${MD.BRANDS.length}`);
  const ids = new Set();
  const statusKeys = new Set(MD.STATUSES.map((s) => s.key));
  for (const b of MD.BRANDS) {
    assert.ok(b.id && !ids.has(b.id), `marka kimliği benzersiz değil: ${b.id}`);
    ids.add(b.id);
    assert.ok(statusKeys.has(b.status), `geçersiz durum: ${b.id} → ${b.status}`);
    for (const field of ['name', 'country', 'founded', 'short', 'story', 'legacy']) {
      const minLen = ['name', 'country', 'founded'].includes(field) ? 2 : 5;
      assert.ok(typeof b[field] === 'string' && b[field].trim().length >= minLen, `${b.id}: ${field} eksik`);
    }
    assert.ok(Array.isArray(b.models) && b.models.length >= 1, `${b.id}: model listesi yok`);
  }
  for (const brand of BRANDS) assert.ok(ids.has(brand.slug), `katalog markası eksik: ${brand.slug}`);
  for (const id of ['nokia', 'blackberry', 'lg', 'htc', 'siemens', 'sony-ericsson', 'palm', 'microsoft']) {
    assert.ok(ids.has(id), `tarihi marka eksik: ${id}`);
  }
  assert.ok(MD.STATUSES.some((s) => s.key === 'withdrawn') && MD.BRANDS.filter((b) => b.status === 'withdrawn').length >= 10);
});

test('marka araması ve durum filtresi çalışır', () => {
  const withdrawn = MD.filterBrands(MD.BRANDS, { status: 'withdrawn' });
  assert.ok(withdrawn.length >= 10 && withdrawn.every((b) => b.status === 'withdrawn'));
  assert.ok(withdrawn.some((b) => b.id === 'lg') && withdrawn.some((b) => b.id === 'blackberry'));
  assert.ok(MD.filterBrands(MD.BRANDS, { query: 'nokia' }).some((b) => b.id === 'nokia'));
  assert.ok(MD.filterBrands(MD.BRANDS, { query: 'samsung' }).some((b) => b.id === 'samsung'));
  assert.equal(MD.filterBrands(MD.BRANDS, { query: 'olmayan-marka-xyz' }).length, 0);
  const html = htmlFiles.find((f) => f.name === 'markalar.html').html;
  assert.ok(html.includes('id="brand-grid"') && html.includes('src="/markalar.js"'));
});

test('özellik rehberi bütünlüklü: terimler, kategoriler ve arama çalışır', () => {
  assert.ok(SD && Array.isArray(SD.TERMS), 'SozlukData yüklenemedi');
  assert.ok(SD.TERMS.length >= 55, `beklenen en az 55 terim, bulunan ${SD.TERMS.length}`);
  const ids = new Set();
  const catKeys = new Set(SD.CATEGORIES.map((c) => c.key));
  for (const t of SD.TERMS) {
    assert.ok(t.id && !ids.has(t.id), `terim kimliği benzersiz değil: ${t.id}`);
    ids.add(t.id);
    assert.ok(catKeys.has(t.category), `geçersiz kategori: ${t.id} → ${t.category}`);
    for (const field of ['term', 'short', 'detail', 'tip', 'example']) {
      const minLen = field === 'term' ? 2 : 5;
      assert.ok(typeof t[field] === 'string' && t[field].trim().length >= minLen, `${t.id}: ${field} eksik`);
    }
    assert.ok(Array.isArray(t.tags) && t.tags.length >= 1, `${t.id}: etiket yok`);
  }
  for (const c of SD.CATEGORIES) {
    if (c.key === 'all') continue;
    assert.ok(SD.TERMS.filter((t) => t.category === c.key).length >= 4, `${c.name} kategorisinde yeterli terim yok`);
  }
  for (const id of ['oled', 'yenileme-hizi', 'parlaklik-nit', 'cipset', 'ram', 'ufs', 'mp', 'ois', 'mah', 'sarj-watt', '5g', 'nfc', 'ip', 'android']) {
    assert.ok(ids.has(id), `kritik terim eksik: ${id}`);
  }
  const sarj = SD.filterTerms(SD.TERMS, { query: 'sarj' });
  assert.ok(sarj.length >= 5 && sarj.some((t) => /şarj|Şarj/.test(t.term + t.short + t.detail)));
  const ekran = SD.filterTerms(SD.TERMS, { category: 'ekran' });
  assert.ok(ekran.length >= 8 && ekran.every((t) => t.category === 'ekran'));
  assert.equal(SD.filterTerms(SD.TERMS, { query: 'olmayan-terim-xyz' }).length, 0);
  const html = htmlFiles.find((f) => f.name === 'sozluk.html').html;
  assert.ok(html.includes('id="term-grid"') && html.includes('src="/sozluk.js"'));
});

test('sayfa verileri ayrı JSON dosyalarından yüklenir; JS dosyalarında gömülü kopya yok', () => {
  assert.deepEqual(ED.MYTHS, mythLoaded.json.myths);
  assert.deepEqual(ED.CATEGORIES, mythLoaded.json.categories);
  assert.deepEqual(MD.BRANDS, brandLoaded.json.brands);
  assert.deepEqual(MD.STATUSES, brandLoaded.json.statuses);
  assert.deepEqual(SD.TERMS, termLoaded.json.terms);
  assert.deepEqual(SD.CATEGORIES, termLoaded.json.categories);
  for (const [file, marker] of [
    ['efsaneler.js', 'gece-sarj'],
    ['markalar.js', 'Güney Kore'],
    ['sozluk.js', 'OLED / AMOLED'],
  ]) {
    const src = fs.readFileSync(new URL('../public/' + file, import.meta.url), 'utf8');
    assert.equal(src.includes(marker), false, `${file} içinde gömülü veri kalmamalı`);
  }
});

test('AI araçları marka verisini JSON dosyasından okur', () => {
  const list = listBrands();
  assert.equal(list.count, brandLoaded.json.brands.length);
  const nokia = getBrandStory({ brand: 'nokia' });
  assert.equal(nokia.name, 'Nokia');
  assert.ok(nokia.story.length > 20);
});

console.log('\nTelefon modelleri (2020+) & anketler');
const catalogModels = await listModels({ since: 2020, force: true });
const allModels2010 = await listModels({ since: 2010 });
test('model kataloğu 2020 sonrası modelleri yeni tarihten eskiye listeler', () => {
  const models = catalogModels;
  assert.ok(models.length >= 500, `beklenen çok sayıda model, bulunan ${models.length}`);
  assert.ok(models.every((m) => m.announcedYear >= 2020), '2020 öncesi model sızdı');
  assert.ok(models.every((m) => m.id && m.name && m.maker && m.makerName), 'model alanları eksik');
  assert.ok(models.some((m) => m.foldable && m.foldableType), 'katlanabilir modeller işaretlenmemiş');
  assert.ok(models.some((m) => m.price > 1000), 'fiyatlı model yok');
  for (let i = 1; i < Math.min(models.length, 200); i++) {
    assert.ok((models[i - 1].announcedTs || 0) >= (models[i].announcedTs || 0), 'sıralama yeni→eski değil');
  }
  const ids = new Set(models.map((m) => m.id));
  assert.equal(ids.size, models.length, 'model kimlikleri benzersiz değil');
  const html = htmlFiles.find((f) => f.name === 'modeller.html').html;
  assert.ok(html.includes('id="model-grid"') && html.includes('id="poll-grid"') && html.includes('src="/modeller.js"'));
});

test('canlı GSMArena verisi: okuyucu listesi ayrıştırılır, ad değişikliği alias olarak korunur', () => {
  const md = [
    '* [![Image 1](https://fdn2.gsmarena.com/vv/bigpic/samsung-galaxy-z-fold8.jpg)**Galaxy Z Fold8**](https://m.gsmarena.com/samsung_galaxy_z_fold_wide_5g-14673.php)',
    '* [![Image 2](https://fdn2.gsmarena.com/vv/bigpic/samsung-galaxy-s26-ultra.jpg)**Galaxy S26 Ultra**](https://m.gsmarena.com/samsung_galaxy_s26_ultra-14500.php)',
  ].join('\n');
  const cards = parseListingMarkdown(md, 'samsung', 'Samsung');
  assert.equal(cards.length, 2);
  assert.equal(cards[0].id, '14673');
  assert.equal(cards[0].name, 'Samsung Galaxy Z Fold8');
  assert.equal(cards[0].url, 'https://www.gsmarena.com/samsung_galaxy_z_fold_wide_5g-14673.php');
  assert.equal(cards[0].kind, 'phone');
  assert.equal(cards[1].name, 'Samsung Galaxy S26 Ultra');
  assert.equal(classifyListingKind('tecno_megapad', 'Megapad'), 'tablet');
  assert.equal(classifyListingKind('infinix_xpad_20', 'Xpad 20'), 'tablet');
  assert.equal(classifyListingKind('samsung_galaxy_z_fold_wide_5g', 'Galaxy Z Fold8'), 'phone');
  const tabletMd = 'Title: HTC A101 - Full tablet specifications\n\n| Launch |\n| --- |\n| Announced | 2022, July 5 |\n';
  const tabletSpecs = parseProductMarkdown(tabletMd);
  assert.equal(tabletSpecs.name, 'HTC A101', 'ürün başlığındaki tablet eki temizlenmeli');
  assert.equal(tabletSpecs.kind, 'tablet');
  assert.equal(tabletSpecs.announced, '2022, July 5');
  const modellerSrc = fs.readFileSync(new URL('../public/modeller.js', import.meta.url), 'utf8');
  assert.ok(modellerSrc.includes('/api/models?refresh=1') && modellerSrc.includes('m.aliases'), 'canlı yenileme / alias araması istemcide yok');
  const modelsSrc = fs.readFileSync(new URL('../lib/models.js', import.meta.url), 'utf8');
  assert.ok(modelsSrc.includes('startLiveRefresh') && modelsSrc.includes('getLiveStatus'), 'canlı yenileme sunucuda yok');
  const html = htmlFiles.find((f) => f.name === 'modeller.html').html;
  assert.ok(html.includes('id="model-live-status"') && html.includes('id="model-live-refresh"'), 'canlı durum göstergesi yok');
  const detailSrc = fs.readFileSync(new URL('../lib/pipeline.js', import.meta.url), 'utf8');
  assert.ok(detailSrc.includes('DETAIL_SPECS_MAX_AGE') && detailSrc.includes('ensureSpecs'), 'detay sayfası özellikleri canlı çekmiyor');
});

test('2010\'dan beri modeller: ikonik 2010–2015 modelleri ve tüm katalog yalnızca arama anketinde', () => {
  assert.ok(allModels2010.length > catalogModels.length, '2010+ katalog 2020+ katalogdan büyük olmalı');
  assert.ok(allModels2010.some((m) => m.announcedYear === 2010), '2010 modelleri yok');
  assert.ok(allModels2010.some((m) => /iPhone 4\b/i.test(m.name)), 'iPhone 4 yok');
  assert.ok(allModels2010.some((m) => /Galaxy S III|Galaxy S3/i.test(m.name)), 'Galaxy S III yok');
  assert.ok(allModels2010.some((m) => /Nokia N8/i.test(m.name)), 'Nokia N8 yok');
  assert.ok(allModels2010.some((m) => /OnePlus One/i.test(m.name)), 'OnePlus One yok');
  assert.ok(catalogModels.every((m) => m.announcedYear >= 2020), 'normal katalog 2020 öncesini içermemeli');
  const special = POLLS.find((p) => p.id === 'en-efsane-telefon');
  assert.ok(special && special.search === true, 'En efsane telefon arama anketi yok');
  assert.equal(special.searchSince, 2010);
  assert.equal(special.featured, true, 'efsane anketi öne çıkan/tam genişlik olmalı');
  assert.equal(special.options.length, 0, 'arama anketi sabit seçenek taşımamalı');
  assert.ok(special.question.includes('efsane'));
});

test('telefon seçilen tüm anketlerde arama sistemi var; tercih/düellolar sabit seçenekli', () => {
  const searchIds = POLLS.filter((p) => p.search).map((p) => p.id);
  assert.ok(searchIds.length >= 13, `beklenen en az 13 aramalı anket, bulunan ${searchIds.length}`);
  const mustSearch = [
    'en-efsane-telefon', 'en-iyi-genel-2026', 'en-iyi-kamera', 'en-iyi-video', 'en-iyi-pil',
    'en-iyi-oyun', 'en-iyi-katlanabilir', 'en-iyi-fp', 'en-iyi-kompakt', 'en-iyi-tasarim',
    'en-iyi-yazilim', 'en-iyi-ekran', 'en-iyi-sarj',
  ];
  for (const id of mustSearch) {
    const p = POLLS.find((x) => x.id === id);
    assert.ok(p && p.search === true, `${id}: arama modu açık değil`);
  }
  const fold = POLLS.find((p) => p.id === 'en-iyi-katlanabilir');
  assert.equal(fold.searchFilter, 'foldable');
  const fixed = ['en-iyi-marka', 'iphone-vs-android', 'android-arayuz', 'duello-fold-flip', 'duello-batarya-govde'];
  for (const id of fixed) {
    const p = POLLS.find((x) => x.id === id);
    assert.ok(p && !p.search && p.options.length >= 2, `${id}: sabit seçenekli kalmalı`);
  }
});

test('anket verisi bütünlüklü: benzersiz kimlik, kategori ve en az 2 seçenek', () => {
  assert.ok(POLLS.length >= 15, `beklenen en az 15 anket, bulunan ${POLLS.length}`);
  const ids = new Set();
  const cats = new Set(POLL_CATEGORIES.map((c) => c.key));
  for (const p of POLLS) {
    assert.ok(p.id && !ids.has(p.id), `anket kimliği benzersiz değil: ${p.id}`);
    ids.add(p.id);
    assert.ok(cats.has(p.category), `geçersiz anket kategorisi: ${p.id} → ${p.category}`);
    assert.ok(p.question && p.question.length > 8, `${p.id}: soru eksik`);
    assert.ok(Array.isArray(p.options), `${p.id}: seçenek dizisi yok`);
    if (p.search) {
      assert.ok(p.searchSince >= 2010, `${p.id}: arama anketi geçerli bir başlangıç yılı taşımalı`);
      if (p.searchFilter) assert.ok(['foldable'].includes(p.searchFilter), `${p.id}: bilinmeyen arama filtresi`);
      continue;
    }
    assert.ok(p.options.length >= 2, `${p.id}: seçenekler yetersiz`);
    const optIds = new Set();
    for (const o of p.options) {
      assert.ok(o.id && !optIds.has(o.id), `${p.id}: seçenek kimliği tekrar ediyor: ${o.id}`);
      optIds.add(o.id);
      assert.ok(o.label && o.label.length > 1, `${p.id}: seçenek etiketi eksik`);
    }
  }
});

test('anket oyu eklenir, değiştirilir ve geçersiz istek reddedilir', () => {
  const pollId = POLLS.find((p) => !p.search).id;
  const [a, b] = POLLS.find((p) => p.id === pollId).options;
  let r = applyVote({}, pollId, a.id);
  assert.equal(r.ok, true);
  assert.equal(r.counts[pollId][a.id], 1);
  const second = applyVote(r.counts, pollId, b.id, a.id);
  assert.equal(second.ok, true);
  assert.equal(second.counts[pollId][a.id], 0);
  assert.equal(second.counts[pollId][b.id], 1);
  const payload = buildPollPayload(second.counts);
  assert.equal(payload.polls.find((p) => p.id === pollId).totalVotes, 1);
  assert.equal(applyVote({}, 'olmayan-anket', 'x').ok, false);
  assert.equal(applyVote({}, pollId, 'olmayan-secenek').ok, false);
});

test('efsane telefon arama anketi model seçeneğiyle oy alır ve etiket çözülür', () => {
  const pollId = 'en-efsane-telefon';
  assert.equal(applyVote({}, pollId, 'legacy-iphone-4').ok, false, 'model: öneki olmayan seçenek reddedilmeli');
  const first = applyVote({}, pollId, 'model:legacy-iphone-4');
  assert.equal(first.ok, true);
  assert.equal(first.counts[pollId]['model:legacy-iphone-4'], 1);
  const second = applyVote(first.counts, pollId, 'model:legacy-oneplus-one', 'model:legacy-iphone-4');
  assert.equal(second.ok, true);
  assert.equal(second.counts[pollId]['model:legacy-iphone-4'], 0);
  assert.equal(second.counts[pollId]['model:legacy-oneplus-one'], 1);
  const labels = { 'model:legacy-oneplus-one': 'OnePlus One' };
  const payload = buildPollPayload(second.counts, null, labels);
  const poll = payload.polls.find((p) => p.id === pollId);
  assert.equal(poll.totalVotes, 1);
  assert.deepEqual(poll.options.map((o) => [o.id, o.label, o.votes]), [['model:legacy-oneplus-one', 'OnePlus One', 1]]);
});

test('tüm sayfalarda ortak menü, yeni sekmeler ve mobil menü düğmesi var', () => {
  for (const { name, html } of htmlFiles) {
    assert.ok(html.includes('id="site-nav"'), `${name}: site-nav yok`);
    assert.ok(html.includes('id="nav-toggle"'), `${name}: nav-toggle yok`);
    assert.ok(html.includes('Bütçeye Göre Telefon'), `${name}: bütçe sekmesi yok`);
    assert.ok(html.includes('katlanabilir.html'), `${name}: Katlanabilir bağlantısı yok`);
    assert.ok(html.includes('modeller.html'), `${name}: Modeller & Anketler bağlantısı yok`);
    assert.ok(html.includes('efsaneler.html'), `${name}: Efsaneler bağlantısı yok`);
    assert.ok(html.includes('markalar.html'), `${name}: Marka Hikayeleri bağlantısı yok`);
    assert.ok(html.includes('sozluk.html'), `${name}: Özellik Rehberi bağlantısı yok`);
    assert.ok(html.includes('href="asistan.html"'), `${name}: Asistan menü bağlantısı yok`);
    assert.ok(html.includes('src="/menu.js"'), `${name}: menu.js yüklenmiyor`);
    assert.ok(html.includes('id="i-menu"'), `${name}: menü ikonu yok`);
  }
  const mythsHtml = htmlFiles.find((f) => f.name === 'efsaneler.html').html;
  assert.ok(mythsHtml.includes('id="myth-grid"') && mythsHtml.includes('src="/efsaneler.js"'));
  const serverSrc = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  for (const route of ['/efsaneler.html', '/katlanabilir.html', '/markalar.html', '/sozluk.html', '/modeller.html']) {
    assert.ok(serverSrc.includes(`rel = '${route}'`), `${route} kısa yolu yok`);
  }
  assert.ok(serverSrc.includes("pathname === '/api/models'") && serverSrc.includes("pathname === '/api/polls'") && serverSrc.includes('castVote'));
});

test('sayfalardaki ikon referansları tanımlı sembollere işaret ediyor', () => {
  for (const { name, html } of htmlFiles) {
    const defined = new Set([...html.matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]));
    const used = [...html.matchAll(/<use href="#([^"]+)"/g)].map((m) => m[1]);
    for (const id of used) assert.ok(defined.has(id), `${name}: tanımsız ikon #${id}`);
  }
});

console.log('\nYapay zekâ katmanı (OpenRouter)');
test('AI JSON ayrıştırma ve kriter doğrulama güvenli çalışır', () => {
  assert.deepEqual(extractJson('```json\n{"a":1}\n```'), { a: 1 });
  assert.deepEqual(extractJson('Yanıt: {"min":100,"max":200} teşekkürler'), { min: 100, max: 200 });
  assert.equal(extractJson('düz metin'), null);
  assert.equal(extractJson('{bozuk'), null);

  const validated = validateParsedCriteria({
    min: '45.000 TL',
    max: 30000,
    brands: ['apple', 'bilinmeyen-marka', 'samsung', 'apple'],
    foldable: 'true',
    profile: 'camera',
    weights: null,
    interpretation: 'Kamera öncelikli telefonlar.',
    confidence: 1.4,
  });
  assert.equal(validated.criteria.min, 30000, 'min/max yer değiştirmeli');
  assert.equal(validated.criteria.max, 45000);
  assert.deepEqual(validated.criteria.brands, ['apple', 'samsung']);
  assert.equal(validated.criteria.foldable, true);
  assert.equal(validated.criteria.profile, 'camera');
  assert.equal(validated.criteria.weights.camera > validated.criteria.weights.battery, true);
  assert.equal(validated.interpretation, 'Kamera öncelikli telefonlar.');
  assert.equal(validated.confidence, 1);

  const custom = validateParsedCriteria({
    max: 40000,
    foldable: false,
    profile: null,
    weights: { camera: 60, battery: 30, gaming: 10, bilinmeyen: 99, audio: -5 },
  });
  assert.equal(Object.hasOwn(custom.criteria.weights, 'bilinmeyen'), false);
  assert.equal(Object.hasOwn(custom.criteria.weights, 'audio'), false);
  assert.ok(Math.abs(Object.values(custom.criteria.weights).reduce((s, v) => s + v, 0) - 100) < 0.01);
  assert.equal(custom.criteria.weights.camera, 60);
  assert.equal(custom.criteria.profile, null);

  const tiny = normalizeWeights({ camera: 1, battery: 1, performance: 1, gaming: 1000 });
  assert.equal(Object.values(tiny).every((v) => v >= 1), true);
  assert.ok(Math.abs(Object.values(tiny).reduce((s, v) => s + v, 0) - 100) < 0.01);

  const empty = validateParsedCriteria({});
  assert.equal(empty.criteria.profile, 'balanced');
  assert.equal(empty.criteria.max, null);
  assert.ok(Math.abs(Object.values(empty.criteria.weights).reduce((s, v) => s + v, 0) - 100) < 0.01);
});

test('AI durumu anahtar/yapılandırmaya göre açılıp kapanır', () => {
  const snap = snapshotAiEnv();
  try {
    setAiTestEnv({ OPENROUTER_API_KEY: '' });
    assert.equal(getAiStatus().enabled, false);
    setAiTestEnv({ OPENROUTER_MODELS: 'a:free, b:free, a:free' });
    const cfg = getAiConfig();
    assert.equal(cfg.enabled, true);
    assert.deepEqual(cfg.models, ['a:free', 'b:free']);
    assert.equal(getAiStatus().model, 'a:free');
    assert.equal(getAiStatus().provider, 'openrouter');
    assert.deepEqual(getAiStatus().fallbackProviders, []);
    setAiTestEnv({
      TOKENHARBOR_API_KEY: 'test-th-key',
      TOKENHARBOR_MODELS: 'th-a:free, th-b:free',
    });
    const both = getAiStatus();
    assert.equal(both.provider, 'openrouter');
    assert.deepEqual(both.providers.map((p) => p.id), ['openrouter', 'tokenharbor']);
    assert.deepEqual(both.fallbackProviders, ['tokenharbor']);
    assert.deepEqual(both.providers[1].models, ['th-a:free', 'th-b:free']);
    process.env.OPENROUTER_API_KEY = '';
    const onlyTh = getAiStatus();
    assert.equal(onlyTh.enabled, true);
    assert.equal(onlyTh.provider, 'tokenharbor');
    assert.equal(onlyTh.model, 'th-a:free');
    setAiTestEnv({ AI_ENABLED: '0', TOKENHARBOR_API_KEY: 'test-th-key' });
    assert.equal(getAiStatus().enabled, false);
  } finally {
    restoreAiEnv(snap);
  }
});

test('AI hız sınırı pencere içinde uygulanır ve süre sonunda sıfırlanır', () => {
  const snap = snapshotAiEnv();
  try {
    setAiTestEnv({ AI_RATE_LIMIT_PER_10MIN: '2' });
    resetAiState();
    const t0 = 1_000_000;
    assert.equal(checkRateLimit('ip-test', { now: t0 }).ok, true);
    assert.equal(checkRateLimit('ip-test', { now: t0 + 10 }).ok, true);
    const blocked = checkRateLimit('ip-test', { now: t0 + 20 });
    assert.equal(blocked.ok, false);
    assert.ok(blocked.retryAfterSec > 0);
    assert.equal(checkRateLimit('ip-test', { now: t0 + 10 * 60 * 1000 }).ok, true);
  } finally {
    resetAiState();
    restoreAiEnv(snap);
  }
});

await testAsync('AI doğal dil araması: bozuk/429 model atlanır, geçerli yanıt önbelleğe alınır', async () => {
  const snap = snapshotAiEnv();
  const originalFetch = globalThis.fetch;
  try {
    setAiTestEnv({ OPENROUTER_MODELS: 'bozuk:free, gecersiz:free, calisan:free' });
    resetAiState();
    const calls = [];
    globalThis.fetch = async (url, opts) => {
      const body = JSON.parse(opts.body);
      calls.push(body.model);
      assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
      assert.equal(opts.headers.Authorization, 'Bearer test-openrouter-key');
      if (body.model === 'bozuk:free') {
        return mockJsonResponse(429, { error: { message: 'temporarily rate-limited upstream' } });
      }
      if (body.model === 'gecersiz:free') return mockJsonResponse(200, chatCompletion({ content: 'geçerli JSON değil' }));
      return mockJsonResponse(200, chatCompletion({
        content: '```json\n{"min":null,"max":45000,"brands":["samsung"],"foldable":false,"profile":null,"weights":{"camera":60,"battery":40},"interpretation":"45.000 ₺ altı kamera ve batarya öncelikli.","confidence":0.9}\n```',
      }));
    };
    const first = await parseQueryWithAi('45 bin lira altı kamera ve batarya önemli');
    assert.equal(first.source, 'ai');
    assert.equal(first.model, 'calisan:free');
    assert.equal(first.criteria.max, 45000);
    assert.deepEqual(first.criteria.brands, ['samsung']);
    assert.equal(first.criteria.weights.camera, 60);
    assert.match(first.interpretation, /45\.000/);
    assert.ok(calls.filter((m) => m === 'bozuk:free').length >= 2, '429 model tekrar denenmeli');
    assert.ok(calls.includes('gecersiz:free'), 'geçersiz JSON dönen model atlanmalı');
    assert.ok(calls.includes('calisan:free'));

    const countBefore = calls.length;
    const second = await parseQueryWithAi('45 bin lira altı kamera ve batarya önemli');
    assert.equal(second.source, 'cache');
    assert.equal(calls.length, countBefore, 'önbellek isteği dışarıya çıkmamalı');
    assert.notEqual(second.criteria, first.criteria, 'önbellek kopyası döndürülmeli');
  } finally {
    globalThis.fetch = originalFetch;
    resetAiState();
    restoreAiEnv(snap);
  }
});

await testAsync('AI açıklaması: bilinmeyen alanlar dışarı sızmaz, yanıt doğrulanır ve cache döner', async () => {
  const snap = snapshotAiEnv();
  const originalFetch = globalThis.fetch;
  try {
    setAiTestEnv({ OPENROUTER_MODELS: 'aciklama:free' });
    resetAiState();
    let requests = 0;
    let seenBody = '';
    globalThis.fetch = async (url, opts) => {
      requests++;
      seenBody = opts.body;
      return mockJsonResponse(200, chatCompletion({
        content: JSON.stringify({
          summaries: [
            { id: '101', summary: 'Kısa ve dengeli bir seçenek.', pros: ['a', 'b', 'c', 'fazla'], cons: ['x', 'y', 'z'], gizli: 'atılmalı' },
            { id: '102', summary: 'Bataryası güçlü.', pros: [], cons: [] },
            { id: 'sahte', summary: 'İstenmeyen telefon.' },
          ],
        }),
      }));
    };
    const result = await explainPhones({
      phones: [
        { id: '101', name: 'Test Telefonu A', price: 30000, features: { chipset: 'Test Chip', secretField: 'SIZMAMALI' } },
        { id: '102', name: 'Test Telefonu B', price: 35000, features: { battery: '5000 mAh' } },
      ],
      criteria: { max: 40000, weights: { camera: 50, battery: 50 } },
    });
    assert.equal(result.model, 'aciklama:free');
    assert.equal(result.summaries.length, 2);
    assert.deepEqual(result.summaries.map((s) => s.id), ['101', '102']);
    assert.equal(result.summaries[0].pros.length, 3);
    assert.equal(result.summaries[0].cons.length, 2);
    assert.equal(seenBody.includes('SIZMAMALI'), false, 'izyolojik olmayan alanlar AI isteğine girmemeli');
    assert.equal(seenBody.includes('secretField'), false);

    const cached = await explainPhones({
      phones: [
        { id: '101', name: 'Test Telefonu A', price: 30000, features: { chipset: 'Test Chip', secretField: 'SIZMAMALI' } },
        { id: '102', name: 'Test Telefonu B', price: 35000, features: { battery: '5000 mAh' } },
      ],
      criteria: { max: 40000, weights: { camera: 50, battery: 50 } },
    });
    assert.equal(cached.source, 'cache');
    assert.equal(requests, 1);
  } finally {
    globalThis.fetch = originalFetch;
    resetAiState();
    restoreAiEnv(snap);
  }
});

await testAsync('AI sohbeti yalnızca okuma araçlarıyla çalışır ve araç döngüsünü tamamlar', async () => {
  const snap = snapshotAiEnv();
  const originalFetch = globalThis.fetch;
  try {
    setAiTestEnv({ OPENROUTER_MODELS: 'sohbet:free' });
    resetAiState();
    const bodies = [];
    globalThis.fetch = async (url, opts) => {
      const body = JSON.parse(opts.body);
      bodies.push(body);
      if (bodies.length === 1) {
        return mockJsonResponse(200, chatCompletion({
          content: '',
          tool_calls: [{
            id: 'call_1',
            type: 'function',
            function: { name: 'get_brand_story', arguments: JSON.stringify({ brand: 'nokia' }) },
          }],
        }));
      }
      return mockJsonResponse(200, chatCompletion({
        content: 'Nokia 1865’te kurulan Finlandiyalı bir telekomünikasyon şirketidir. (Site verileri)',
      }));
    };
    const result = await chatWithAi({ messages: [{ role: 'user', content: 'Nokia kısaca nedir?' }] });
    assert.match(result.answer, /Nokia/);
    assert.equal(result.model, 'sohbet:free');
    assert.deepEqual(result.toolsUsed, ['get_brand_story']);
    assert.equal(bodies.length, 2, 'araç çağrısı + son yanıt için 2 tur gerekir');
    const toolNames = (bodies[0].tools || []).map((t) => t.function.name);
    assert.ok(toolNames.includes('search_phones'));
    assert.ok(toolNames.includes('compare_phones'));
    assert.equal(toolNames.some((n) => /vote|write|delete|update/i.test(n)), false, 'yazma aracı olmamalı');
    assert.ok(toolNames.every((n) => ['search_phones', 'get_phone_detail', 'compare_phones', 'list_brands', 'get_brand_story', 'get_poll_results'].includes(n)));
    const toolMsg = bodies[1].messages.find((m) => m.role === 'tool');
    assert.ok(toolMsg && /Nokia/.test(toolMsg.content), 'araç sonucu modele geri beslenmeli');

    await assert.rejects(() => chatWithAi({ messages: [] }), (err) => err instanceof AiError && err.status === 400);
  } finally {
    globalThis.fetch = originalFetch;
    resetAiState();
    restoreAiEnv(snap);
  }
});

test('AI sohbet bağlamı temizlenir ve ön seçim yanıtta geçen telefonları öne alır', () => {
  const ctx = sanitizeChatContext({
    page: '../kötü',
    phoneId: ' 14934abc',
    watchlistIds: ['14934', '14934', 'x', '14716'],
    criteria: {
      min: 0, max: '40000', brands: ['apple', 'sahte-marka'], foldable: false,
      weights: { camera: 60, battery: 40 }, profileName: 'Özel seçim',
    },
  });
  assert.equal(ctx.page, null);
  assert.equal(ctx.phoneId, '14934');
  assert.deepEqual(ctx.watchlistIds, ['14934', '14716']);
  assert.equal(ctx.criteria.max, 40000);
  assert.deepEqual(ctx.criteria.brands, ['apple']);
  assert.equal(ctx.criteria.weights.camera, 60);
  const empty = sanitizeChatContext({ phoneId: 'abc', watchlistIds: ['x'], criteria: { brands: ['yok'] } });
  assert.deepEqual(empty, { page: null, phoneId: null, watchlistIds: [], criteria: null });

  const phones = [
    { id: '1', name: 'Apple iPhone 18 Pro', price: 90000 },
    { id: '2', name: 'Samsung Galaxy S26', price: 50000 },
    { id: '3', name: 'Nokia X', price: 10000 },
    { id: '4', name: 'Diğer Model' },
  ];
  const picked = pickPreselectedPhones(phones, 'Samsung Galaxy S26 fiyatına göre öne çıkıyor.');
  assert.equal(picked.length, 3);
  assert.equal(picked[0].id, '2');
  assert.deepEqual(pickPreselectedPhones(null, 'x'), []);
  assert.deepEqual(pickPreselectedPhones([], 'x'), []);
});

await testAsync('AI sohbeti akış hâlinde ilerler, bağlamı kullanır ve ön seçim döndürür', async () => {
  const snap = snapshotAiEnv();
  const originalFetch = globalThis.fetch;
  try {
    setAiTestEnv({ OPENROUTER_MODELS: 'akis:free' });
    resetAiState();
    const bodies = [];
    let selectedName = null;
    globalThis.fetch = async (url, opts) => {
      const body = JSON.parse(opts.body);
      bodies.push(body);
      assert.equal(url, 'https://openrouter.ai/api/v1/chat/completions');
      assert.equal(body.stream, true);
      assert.equal(opts.headers.Accept, 'text/event-stream');
      if (body.messages.some((m) => m.role === 'tool')) {
        const toolMsg = body.messages.find((m) => m.role === 'tool');
        const toolData = JSON.parse(toolMsg.content);
        selectedName = toolData.results?.[0]?.name || 'Apple iPhone';
        return mockStreamResponse([
          { choices: [{ delta: { content: 'Öne çıkan seçenek: ' } }] },
          { choices: [{ delta: { content: selectedName + '.' } }] },
          { usage: { prompt_tokens: 20, completion_tokens: 7 } },
          '[DONE]',
        ]);
      }
      return mockStreamResponse([
        { choices: [{ delta: { tool_calls: [{ index: 0, id: 'call_s', type: 'function', function: { name: 'search_phones', arguments: '{"query":"iPhone",' } }] } }] },
        { choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: '"limit":2}' } }] } }] },
        { choices: [{ delta: {}, finish_reason: 'tool_calls' }] },
        { usage: { prompt_tokens: 10, completion_tokens: 3 } },
        '[DONE]',
      ]);
    };
    const events = [];
    const result = await streamChatWithAi({
      messages: [{ role: 'user', content: 'iPhone önerir misin?' }],
      context: {
        page: 'models',
        phoneId: '14934',
        watchlistIds: ['14934'],
        criteria: { max: 40000, brands: ['apple'], weights: { camera: 60, battery: 40 }, profileName: 'Özel seçim' },
      },
    }, (ev) => events.push(ev));
    assert.equal(bodies.length, 2, 'araç çağrısı + final yanıt için iki akış isteği gerekir');
    assert.equal(result.source, 'ai');
    assert.equal(result.model, 'akis:free');
    assert.match(result.answer, /Öne çıkan seçenek:/);
    assert.ok(selectedName && result.answer.includes(selectedName));
    assert.ok(result.preselect.length > 0, 'ön seçim listesi dönmeli');
    assert.equal(result.preselect[0].name, selectedName);
    assert.deepEqual(result.toolsUsed, ['search_phones']);
    assert.equal(result.contextUsed.phoneId, '14934');
    assert.equal(result.contextUsed.watchlistCount, 1);
    assert.equal(result.contextUsed.hasCriteria, true);
    const systemPrompt = bodies[0].messages[0].content;
    assert.ok(systemPrompt.includes('Kullanıcı bağlamı'));
    assert.ok(systemPrompt.includes('14934'));
    assert.ok(systemPrompt.includes('Kullanıcının izleme listesi'));
    assert.ok(systemPrompt.includes('Kullanıcının arama kriterleri'));
    assert.equal(events[0].type, 'start');
    assert.ok(events.some((e) => e.type === 'status' && e.tool === 'search_phones'));
    assert.ok(events.some((e) => e.type === 'delta' && /Öne çıkan/.test(e.text || '')));
    const done = events.find((e) => e.type === 'done');
    assert.ok(done && done.result.answer === result.answer);
  } finally {
    globalThis.fetch = originalFetch;
    resetAiState();
    restoreAiEnv(snap);
  }
});

test('Faz 4 arayüz bağlantıları: akış ucu, bağlam çubuğu, ön seçim ve Asistana Sor girişleri', () => {
  const serverSrc = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.ok(serverSrc.includes('chat\\/stream') || serverSrc.includes('chat/stream'));
  assert.ok(serverSrc.includes('application/x-ndjson'));
  assert.ok(serverSrc.includes('X-Accel-Buffering'));
  assert.ok(serverSrc.includes('streamChatWithAi'));
  const modellerHtml = fs.readFileSync(new URL('../public/modeller.html', import.meta.url), 'utf8');
  assert.ok(modellerHtml.includes('id="ai-chat-context"'));
  const modellerSrc = fs.readFileSync(new URL('../public/modeller.js', import.meta.url), 'utf8');
  for (const needle of ['/api/ai/chat/stream', 'parseChatCriteriaFromUrl', 'chatContextPayload', 'ai-preselect', 'watchlistIds', "watchlist:change"]) {
    assert.ok(modellerSrc.includes(needle), `modeller.js eksik: ${needle}`);
  }
  const sonuclar = fs.readFileSync(new URL('../public/sonuclar.html', import.meta.url), 'utf8');
  assert.ok(sonuclar.includes('id="ask-assistant-btn"'));
  const resultsSrc = fs.readFileSync(new URL('../public/js/results-page.js', import.meta.url), 'utf8');
  assert.ok(resultsSrc.includes('ask-assistant-btn') && resultsSrc.includes('profileName='));
  assert.ok(resultsSrc.includes('buildResultsQuery'), 'results-page.js buildResultsQuery içe aktarmalı');
  const izleme = fs.readFileSync(new URL('../public/izleme.html', import.meta.url), 'utf8');
  assert.ok(izleme.includes('href="/asistan.html"'));
  const asistanHtml = fs.readFileSync(new URL('../public/asistan.html', import.meta.url), 'utf8');
  assert.ok(asistanHtml.includes('<a href="asistan.html" class="nav-link active" aria-current="page">Asistan</a>'), 'asistan menüde aktif olmalı');
  for (const needle of ['id="ai-chat-log"', 'id="ai-chat-context"', 'id="ai-chat-form"', 'src="/js/asistan-page.js"', 'src="/js/watchlist-global.js"']) {
    assert.ok(asistanHtml.includes(needle), `asistan.html eksik: ${needle}`);
  }
  const asistanSrc = fs.readFileSync(new URL('../public/js/asistan-page.js', import.meta.url), 'utf8');
  for (const needle of ['/api/ai/chat/stream', 'parseChatCriteriaFromUrl', 'chatContextPayload', 'ai-preselect', 'watchlistIds', "watchlist:change", '/api/ai/status']) {
    assert.ok(asistanSrc.includes(needle), `asistan-page.js eksik: ${needle}`);
  }
  assert.ok(resultsSrc.includes('/asistan.html?'));
  const css = fs.readFileSync(new URL('../public/styles.css', import.meta.url), 'utf8');
  assert.ok(css.includes('.ai-cursor') && css.includes('.ai-preselect') && css.includes('.ai-chat-context'));
});

await testAsync('AI ağ hatası/erişim hatası kullanıcıya Türkçe ve yedekli hata döndürür', async () => {
  const snap = snapshotAiEnv();
  const originalFetch = globalThis.fetch;
  try {
    setAiTestEnv({ OPENROUTER_MODELS: 'hata:free' });
    resetAiState();
    globalThis.fetch = async () => mockJsonResponse(401, { error: { message: 'invalid key' } });
    await assert.rejects(
      () => parseQueryWithAi('kamera önemli'),
      (err) => err instanceof AiError && err.code === 'ai_auth' && /Normal aramayı kullanabilirsin/.test(err.message),
    );
    globalThis.fetch = async () => { throw new Error('network down'); };
    await assert.rejects(
      () => parseQueryWithAi('batarya önemli'),
      (err) => err instanceof AiError && err.code === 'ai_network' && err.status === 503,
    );
    assert.equal(getAiConfig().enabled, true);
  } finally {
    globalThis.fetch = originalFetch;
    resetAiState();
    restoreAiEnv(snap);
  }
});


await testAsync('AI sağlayıcı yedeği: OpenRouter hata verince Token Harbor tüm özelliklerde devreye girer', async () => {
  const snap = snapshotAiEnv();
  const originalFetch = globalThis.fetch;
  try {
    setAiTestEnv({
      OPENROUTER_API_KEY: 'or-key',
      OPENROUTER_MODELS: 'or-model:free',
      TOKENHARBOR_API_KEY: 'th-key',
      TOKENHARBOR_MODELS: 'th-model:free',
      TOKENHARBOR_BASE_URL: 'https://th.test',
    });
    resetAiState();
    const calls = [];
    globalThis.fetch = async (url, opts) => {
      const body = JSON.parse(opts.body);
      calls.push({ url, model: body.model, auth: opts.headers.Authorization, stream: !!body.stream });
      if (String(url).includes('openrouter.ai')) {
        return mockJsonResponse(429, { error: { message: 'temporarily rate-limited upstream' } });
      }
      assert.equal(url, 'https://th.test/v1/chat/completions');
      assert.equal(opts.headers.Authorization, 'Bearer th-key');
      if (body.stream) {
        return mockStreamResponse([
          { choices: [{ delta: { content: 'Token Harbor ' } }] },
          { choices: [{ delta: { content: 'akış yanıtı.' } }] },
          { usage: { prompt_tokens: 8, completion_tokens: 4 } },
          '[DONE]',
        ]);
      }
      const system = String(body.messages?.[0]?.content || '');
      if (system.includes('arama asistanısın')) {
        return mockJsonResponse(200, chatCompletion({
          content: '{"min":null,"max":45000,"brands":["samsung"],"foldable":false,"profile":null,"weights":null,"interpretation":"45.000 ₺ altı Samsung.","confidence":0.9}',
        }));
      }
      if (system.includes('yorumcususun')) {
        return mockJsonResponse(200, chatCompletion({
          content: JSON.stringify({ summaries: [{ id: '101', summary: 'Token Harbor yorumu.', pros: ['güçlü'], cons: [] }] }),
        }));
      }
      return mockJsonResponse(200, chatCompletion({ content: 'Token Harbor sohbet yanıtı.' }));
    };

    const parsed = await parseQueryWithAi('45 bin altı Samsung');
    assert.equal(parsed.provider, 'tokenharbor');
    assert.equal(parsed.model, 'th-model:free');
    assert.equal(parsed.criteria.max, 45000);
    assert.equal(calls[0].url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.ok(calls.some((c) => c.url === 'https://th.test/v1/chat/completions' && c.model === 'th-model:free'));

    const explained = await explainPhones({ phones: [{ id: '101', name: 'Test Telefonu' }], criteria: { max: 40000 } });
    assert.equal(explained.provider, 'tokenharbor');
    assert.equal(explained.model, 'th-model:free');
    assert.equal(explained.summaries[0].id, '101');

    const chatted = await chatWithAi({ messages: [{ role: 'user', content: 'Merhaba' }] });
    assert.equal(chatted.provider, 'tokenharbor');
    assert.equal(chatted.model, 'th-model:free');
    assert.equal(chatted.answer, 'Token Harbor sohbet yanıtı.');

    const events = [];
    const streamed = await streamChatWithAi({ messages: [{ role: 'user', content: 'Merhaba' }] }, (ev) => events.push(ev));
    assert.equal(streamed.provider, 'tokenharbor');
    assert.equal(streamed.model, 'th-model:free');
    assert.equal(streamed.answer, 'Token Harbor akış yanıtı.');
    assert.ok(events.some((e) => e.type === 'done' && e.result.provider === 'tokenharbor'));
    const thCalls = calls.filter((c) => c.url === 'https://th.test/v1/chat/completions');
    assert.equal(thCalls.length, 4, 'parse + explain + chat + akış Token Harbor üzerinden tamamlanmalı');
  } finally {
    globalThis.fetch = originalFetch;
    resetAiState();
    restoreAiEnv(snap);
  }
});

await testAsync('AI akışında OpenRouter yarım yanıt verip hata verirse reset yayınlanıp Token Harbor yedeğine geçilir', async () => {
  const snap = snapshotAiEnv();
  const originalFetch = globalThis.fetch;
  try {
    setAiTestEnv({
      OPENROUTER_API_KEY: 'or-key',
      OPENROUTER_MODELS: 'or-stream:free',
      TOKENHARBOR_API_KEY: 'th-key',
      TOKENHARBOR_MODELS: 'th-stream:free',
      TOKENHARBOR_BASE_URL: 'https://th.test',
    });
    resetAiState();
    const seen = [];
    globalThis.fetch = async (url, opts) => {
      const body = JSON.parse(opts.body);
      seen.push({ url, model: body.model, auth: opts.headers.Authorization });
      if (String(url).includes('openrouter.ai')) {
        return mockStreamResponse([
          { choices: [{ delta: { content: 'Yarım yanıt' } }] },
          { error: { code: 429, message: 'rate limited' } },
          '[DONE]',
        ]);
      }
      assert.equal(url, 'https://th.test/v1/chat/completions');
      assert.equal(opts.headers.Authorization, 'Bearer th-key');
      return mockStreamResponse([
        { choices: [{ delta: { content: 'Tam yanıt' } }] },
        '[DONE]',
      ]);
    };
    const events = [];
    const result = await streamChatWithAi({ messages: [{ role: 'user', content: 'Selam' }] }, (ev) => events.push(ev));
    assert.equal(result.provider, 'tokenharbor');
    assert.equal(result.model, 'th-stream:free');
    assert.equal(result.answer, 'Tam yanıt');
    assert.ok(events.some((e) => e.type === 'delta' && e.text === 'Yarım yanıt'));
    assert.ok(events.some((e) => e.type === 'reset'));
    assert.ok(events.some((e) => e.type === 'delta' && e.text === 'Tam yanıt'));
    assert.equal(seen[0].url, 'https://openrouter.ai/api/v1/chat/completions');
    assert.equal(seen[1].url, 'https://th.test/v1/chat/completions');
    assert.equal(seen[1].model, 'th-stream:free');
  } finally {
    globalThis.fetch = originalFetch;
    resetAiState();
    restoreAiEnv(snap);
  }
});

console.log('\nFiyat geçmişi & izleme listesi');

test('fiyat geçmişi normalizasyonu geçersizleri atar, sıralar, tekilleştirir ve sınırlar', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const t = 1_700_000_000_000;
  const raw = [
    { t: t + 3000, price: 90000, offerCount: 5 },
    { t: t + 1000, price: 100000 },
    { t: t + 2000, price: 0 },
    { t: 'x', price: 50000 },
    { t: t + 3000, price: 88000, offerCount: 9 },
    { t: t + 4000, price: 999 },
    null,
  ];
  const out = normalizePriceHistory(raw);
  assert.deepEqual(out, [
    { t: t + 1000, price: 100000, offerCount: 0 },
    { t: t + 3000, price: 88000, offerCount: 9 },
  ]);
  assert.equal(normalizePriceHistory([{ t: t + DAY, price: 90000 }, { t, price: 100000 }], 1).length, 1);
  assert.equal(normalizePriceHistory('bozuk').length, 0);
});

test('fiyat geçmişine ekleme aynı fiyatı 24 saat içinde tekilleştirir, günlük süreklilikte nokta açar', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const HOUR = 60 * 60 * 1000;
  const t = 1_700_000_000_000;

  const seeded = appendPricePoint([], { t: t + DAY, price: 90000, offerCount: 4 }, {
    previousPrice: 95000, previousAt: t, previousOfferCount: 2,
  });
  assert.equal(seeded.length, 2);
  assert.deepEqual(seeded[0], { t, price: 95000, offerCount: 2 });
  assert.deepEqual(seeded[1], { t: t + DAY, price: 90000, offerCount: 4 });

  let h = [{ t, price: 90000, offerCount: 2 }];
  h = appendPricePoint(h, { t: t + 2 * HOUR, price: 90000, offerCount: 6 });
  assert.equal(h.length, 1);
  assert.equal(h[0].offerCount, 6);
  assert.ok(PRICE_HISTORY_SAME_PRICE_MS === DAY);

  h = appendPricePoint(h, { t: t + DAY + HOUR, price: 90000, offerCount: 3 });
  assert.equal(h.length, 2);
  assert.equal(h[1].t, t + DAY + HOUR);

  h = appendPricePoint(h, { t: t + DAY + 2 * HOUR, price: 85000, offerCount: 7 });
  assert.equal(h.length, 3);
  assert.equal(h[2].price, 85000);

  let capped = [];
  for (let i = 0; i < 8; i++) {
    capped = appendPricePoint(capped, { t: t + i * 2 * DAY, price: 90000 + i * 1000, offerCount: 1 }, { maxPoints: 3 });
  }
  assert.equal(capped.length, 3);
  assert.equal(capped[0].price, 95000);
  assert.equal(capped[2].price, 97000);
  assert.equal(PRICE_HISTORY_MAX, 180);
});

test('fiyat geçmişi özeti güncel/en düşük/en yüksek/ortalama ve yön hesaplar', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const t = 1_700_000_000_000;
  const empty = summarizePriceHistory([]);
  assert.equal(empty.count, 0);
  assert.equal(empty.current, null);
  assert.equal(empty.direction, 'flat');

  const summary = summarizePriceHistory([
    { t, price: 100000, offerCount: 3 },
    { t: t + DAY, price: 90000, offerCount: 5 },
    { t: t + 2 * DAY, price: 95000, offerCount: 4 },
  ], { currentPrice: 95000, currentAt: t + 2 * DAY });
  assert.equal(summary.count, 3);
  assert.equal(summary.current, 95000);
  assert.equal(summary.first.price, 100000);
  assert.equal(summary.lowest.price, 90000);
  assert.equal(summary.highest.price, 100000);
  assert.equal(summary.average, 95000);
  assert.equal(summary.change, -5000);
  assert.equal(summary.direction, 'down');
  assert.equal(summary.changePct, -5);
  assert.equal(summary.spanDays, 2);
  assert.equal(summary.updatedAt, t + 2 * DAY);

  const appended = summarizePriceHistory([{ t, price: 100000 }], { currentPrice: 105000, currentAt: t + DAY });
  assert.equal(appended.count, 2);
  assert.equal(appended.direction, 'up');
  assert.equal(appended.change, 5000);
  assert.equal(summarizePriceHistory([], { currentPrice: 89000, currentAt: t }).direction, 'flat');
});

test('fiyat geçmişi SVG grafiği iki noktadan itibaren üretilir, etiketi kaçışlar', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const t = 1_700_000_000_000;
  assert.equal(renderPriceHistorySvg([]), '');
  assert.equal(renderPriceHistorySvg([{ t, price: 90000 }]), '');
  const summary = summarizePriceHistory([
    { t, price: 100000 },
    { t: t + 2 * DAY, price: 95000 },
    { t: t + 4 * DAY, price: 98000 },
  ]);
  const svg = renderPriceHistorySvg(summary, { label: 'A"<b>x</b>' });
  assert.ok(svg.startsWith('<svg class="price-chart"'));
  assert.ok(svg.includes('data-price-chart'));
  assert.ok(svg.includes('role="img"'));
  assert.ok(svg.includes('class="ph-line"'));
  assert.ok(svg.includes('class="ph-dot ph-dot-last"'));
  assert.ok(svg.includes('<title>'));
  assert.ok(svg.includes('aria-label="A&quot;&lt;b&gt;x&lt;/b&gt;"'));
  assert.equal(svg.includes('<b>x</b>'), false);
  assert.equal((svg.match(/<circle class="ph-dot/g) || []).length, 3);
  assert.ok(svg.includes('100.000 ₺') && svg.includes('98.000 ₺'));
});

test('telefon sayfası fiyat geçmişi grafiği, istatistikleri ve izleme düğmesini basar', () => {
  const DAY = 24 * 60 * 60 * 1000;
  const t = Date.UTC(2026, 11, 15);
  const base = phoneFixture();
  const summary = summarizePriceHistory([
    { t, price: 129999, offerCount: 6 },
    { t: t + 2 * DAY, price: 119999, offerCount: 12 },
    { t: t + 4 * DAY, price: 124999, offerCount: 9 },
  ], { currentPrice: base.price.bestPrice, currentAt: base.price.fetchedAt });
  const history = { ...summary, svg: renderPriceHistorySvg(summary) };
  const html = renderPhonePage({ ...base, priceHistory: history }, { siteUrl: 'https://eniyitel.example' });
  assert.ok(html.includes('id="fiyat-gecmisi"'));
  assert.ok(html.includes('Fiyat geçmişi'));
  assert.ok(html.includes('data-price-chart'));
  assert.ok(html.includes('En düşük'));
  assert.ok(html.includes('Ortalama'));
  assert.ok(html.includes('119.999 ₺'));
  assert.ok(html.includes('İlk kayda göre'));
  assert.ok(html.includes('data-action="watch"'));
  assert.ok(html.includes('data-watch-label'));
  assert.ok(html.includes('data-id="14934"'));
  assert.ok(html.includes('/js/watchlist-global.js'));
  assert.ok(html.includes('href="/izleme.html"'));
  assert.ok(html.includes('İzleme Listem'));
  assert.ok(html.includes('id="i-watch"') && html.includes('id="i-chart"'));
  assert.ok(html.includes('data-watch-count'));

  const noHistory = renderPhonePage(base, { siteUrl: 'https://eniyitel.example' });
  assert.equal(noHistory.includes('id="fiyat-gecmisi"'), false);
});

test('izleme listesi yardımcıları localStorage ekle/çıkar/güncelle/sınır ve bozuk veriyi yönetir', () => {
  const map = new Map();
  const fakeStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: fakeStorage, configurable: true, writable: true });
  try {
    assert.deepEqual(Watch.loadWatchlist(), []);
    assert.equal(Watch.watchlistCount(), 0);

    fakeStorage.setItem(Watch.WATCHLIST_STORAGE_KEY, JSON.stringify([
      { id: '14934', name: 'Apple iPhone 18 Pro', price: 119999, offerCount: 12 },
      { id: '14934', name: 'Kopya' },
      { id: 'abc', name: 'Geçersiz' },
      null,
    ]));
    const loaded = Watch.loadWatchlist();
    assert.equal(loaded.length, 1);
    assert.equal(loaded[0].name, 'Apple iPhone 18 Pro');
    assert.equal(loaded[0].price, 119999);
    assert.equal(loaded[0].offerCount, 12);
    assert.equal(loaded[0].path, '/telefon/apple-iphone-18-pro-14934');

    fakeStorage.setItem(Watch.WATCHLIST_STORAGE_KEY, '{bozuk json');
    assert.deepEqual(Watch.loadWatchlist(), []);

    const added = Watch.addToWatchlist({
      id: '14934', name: 'Apple iPhone 18 Pro', makerName: 'Apple',
      image: 'https://fdn2.gsmarena.com/vv/bigpic/x.jpg', price: '119999', offerCount: '12',
    });
    assert.equal(added.ok, true);
    assert.equal(added.watched, true);
    assert.equal(added.added, true);
    assert.equal(Watch.watchlistCount(), 1);
    assert.equal(Watch.isWatched('14934'), true);

    const again = Watch.addToWatchlist({ id: '14934', name: 'Apple iPhone 18 Pro' });
    assert.equal(again.ok, true);
    assert.equal(again.added, false);
    assert.equal(Watch.watchlistCount(), 1);

    const before = Watch.loadWatchlist()[0];
    assert.equal(Watch.updateWatchlistItem('14934', { price: 110000 }), true);
    const after = Watch.loadWatchlist()[0];
    assert.equal(after.price, 110000);
    assert.equal(after.name, before.name);
    assert.equal(after.addedAt, before.addedAt);

    const removed = Watch.toggleWatchlist({ id: '14934', name: 'Apple iPhone 18 Pro' });
    assert.equal(removed.watched, false);
    assert.equal(Watch.watchlistCount(), 0);

    Watch.addToWatchlist({ id: '123', name: 'Test', image: 'javascript:alert(1)', path: '/guvenli' });
    const safe = Watch.loadWatchlist()[0];
    assert.equal(safe.image, '');
    assert.equal(safe.path, '/guvenli');

    for (let i = 0; i < Watch.WATCHLIST_MAX + 3; i++) {
      Watch.addToWatchlist({ id: String(1000 + i), name: 'Telefon ' + i });
    }
    assert.equal(Watch.watchlistCount(), Watch.WATCHLIST_MAX);
    const overflow = Watch.addToWatchlist({ id: '999999', name: 'Fazla Telefon' });
    assert.equal(overflow.ok, false);
    assert.equal(overflow.limit, true);

    const activeBtn = Watch.buildWatchButton({ id: '1000', name: 'Telefon 0' }, { variant: 'mini' });
    assert.ok(activeBtn.includes('btn-watch active'));
    assert.ok(activeBtn.includes('data-action="watch"'));
    assert.ok(activeBtn.includes('aria-pressed="true"'));
    assert.ok(activeBtn.includes('İzlemede'));
    assert.ok(activeBtn.includes('aria-label="İzlemede · Telefon 0 · İzleme listesinden çıkar"'), 'görünen etiket erişilebilir adda olmalı');
    assert.ok(activeBtn.includes('data-id="1000"'));
    const passiveBtn = Watch.buildWatchButton({ id: '555', name: 'Yeni' }, { variant: 'icon' });
    assert.ok(passiveBtn.includes('icon-btn btn-watch'));
    assert.ok(passiveBtn.includes('aria-pressed="false"'));
    const passiveTextBtn = Watch.buildWatchButton({ id: '556', name: 'Yeni 2' }, { variant: 'mini' });
    assert.ok(passiveTextBtn.includes('aria-label="İzlemeye Ekle · Yeni 2 · İzlemeye ekle"'));
    assert.equal(Watch.buildWatchButton({ id: '' }), '');
  } finally {
    if (prev) Object.defineProperty(globalThis, 'localStorage', prev);
    else delete globalThis.localStorage;
  }
});

test('izleme sayfası, ortak düğme bağlantısı ve API rotası eksiksizdir', () => {
  const izleme = fs.readFileSync(new URL('../public/izleme.html', import.meta.url), 'utf8');
  for (const token of [
    'id="watch-grid"', 'id="watch-empty"', 'id="watch-refresh-all"', 'id="watch-clear"',
    '/js/watchlist-page.js', '/js/watchlist-global.js', 'id="i-watch"', 'id="i-chart"',
    'data-watch-count', 'noindex, follow',
  ]) {
    assert.ok(izleme.includes(token), `izleme.html eksik: ${token}`);
  }
  for (const name of ['index.html', 'sonuclar.html', 'efsaneler.html', 'katlanabilir.html', 'markalar.html', 'sozluk.html', 'modeller.html']) {
    const html = fs.readFileSync(new URL('../public/' + name, import.meta.url), 'utf8');
    for (const token of ['href="izleme.html"', 'data-watch-count', 'id="i-watch"', 'id="i-chart"', '/js/watchlist-global.js']) {
      assert.ok(html.includes(token), `${name} eksik: ${token}`);
    }
  }
  const renderSrc = fs.readFileSync(new URL('../public/js/render.js', import.meta.url), 'utf8');
  assert.ok(renderSrc.includes("from './watchlist.js'"));
  assert.ok(renderSrc.includes('buildWatchButton'));
  assert.ok(renderSrc.includes('renderDetailHistory'));
  assert.ok(renderSrc.includes('price-history-section'));
  const modellerSrc = fs.readFileSync(new URL('../public/modeller.js', import.meta.url), 'utf8');
  assert.ok(modellerSrc.includes('function watchButton'));
  assert.ok(modellerSrc.includes('data-action="watch"'));
  assert.ok(modellerSrc.includes('watchButton({ id: m.id'));
  const pageSrc = fs.readFileSync(new URL('../public/js/watchlist-page.js', import.meta.url), 'utf8');
  assert.ok(pageSrc.includes('/api/phones?ids='));
  assert.ok(pageSrc.includes('/api/phone/'));
  assert.ok(pageSrc.includes('updateWatchlistItem'));
  const serverSrc = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.ok(serverSrc.includes("pathname === '/api/phones'"));
  assert.ok(serverSrc.includes("rel = '/izleme.html'"));
  const watchSrc = fs.readFileSync(new URL('../public/js/watchlist-global.js', import.meta.url), 'utf8');
  assert.ok(watchSrc.includes('initWatchlistGlobal'));
});

console.log('\nGüvenlik başlıkları, CSP ve istek sıkılaştırma');
test('güvenlik başlıkları katı CSP, çerçeve/referrer/permissions politikaları üretir', () => {
  const prevSite = process.env.SITE_URL;
  const prevTrust = process.env.TRUST_PROXY;
  process.env.SITE_URL = 'http://localhost:3000';
  process.env.TRUST_PROXY = '0';
  const parseCsp = (csp) => Object.fromEntries(csp.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
    const [k, ...rest] = d.split(/\s+/);
    return [k, rest.join(' ')];
  }));
  try {
    const headers = {};
    applySecurityHeaders({ headers: { host: 'localhost:3000' }, socket: {} }, { setHeader: (k, v) => { headers[k.toLowerCase()] = v; } });
    assert.equal(headers['x-content-type-options'], 'nosniff');
    assert.equal(headers['x-frame-options'], 'DENY');
    assert.equal(headers['referrer-policy'], 'strict-origin-when-cross-origin');
    assert.ok(headers['permissions-policy'].includes('camera=()'));
    assert.equal(headers['cross-origin-opener-policy'], 'same-origin');
    assert.equal(headers['cross-origin-resource-policy'], 'same-origin');
    assert.equal(headers['strict-transport-security'], undefined, 'HTTP isteğine HSTS eklenmemeli');
    const directives = parseCsp(headers['content-security-policy']);
    assert.equal(directives['default-src'], "'self'");
    assert.equal(directives['script-src'], "'self'");
    assert.equal(directives['script-src'].includes('unsafe-inline'), false);
    assert.equal(directives['style-src'], "'self'");
    assert.equal(directives['style-src-attr'], "'unsafe-inline'");
    assert.equal(directives['font-src'], "'self' data:");
    assert.equal(directives['img-src'], "'self' data: https:");
    assert.equal(directives['connect-src'], "'self'");
    assert.equal(directives['object-src'], "'none'");
    assert.equal(directives['frame-ancestors'], "'none'");
    assert.equal(directives['base-uri'], "'self'");
    assert.equal(directives['form-action'], "'self'");

    process.env.SITE_URL = 'https://eniyitel.example';
    const html = renderPhonePage(phoneFixture(), { siteUrl: 'https://eniyitel.example' });
    const hashes = extractInlineScriptHashes(html);
    assert.equal(hashes.length, 1, 'telefon sayfasındaki JSON-LD tek satır içi betik olmalı');
    const headers2 = {};
    applySecurityHeaders(
      { headers: { host: 'eniyitel.example' }, socket: {} },
      { setHeader: (k, v) => { headers2[k.toLowerCase()] = v; } },
      { scriptHashes: hashes },
    );
    assert.equal(headers2['strict-transport-security'], 'max-age=31536000; includeSubDomains');
    const scriptSrc2 = parseCsp(headers2['content-security-policy'])['script-src'];
    const jsonLdText = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1];
    assert.ok(scriptSrc2.includes(`'sha256-${inlineScriptHash(jsonLdText)}'`));
    assert.equal(scriptSrc2.includes('unsafe-inline'), false);
  } finally {
    if (prevSite === undefined) delete process.env.SITE_URL;
    else process.env.SITE_URL = prevSite;
    if (prevTrust === undefined) delete process.env.TRUST_PROXY;
    else process.env.TRUST_PROXY = prevTrust;
  }
});
test('CSP hash çıkarımı yalnızca satır içi JSON-LD betiğini kapsar', () => {
  const content = '{"@type":"Product","name":"A & B"}';
  const html = `<script src="/app.js"></script><script type="application/ld+json">${content}</script><script>alert(1)</script>`;
  const hashes = extractInlineScriptHashes(html);
  assert.deepEqual(hashes, [inlineScriptHash(content)]);
  const scriptSrc = buildCsp({ scriptHashes: hashes }).split(';').find((d) => d.trim().startsWith('script-src'));
  assert.ok(scriptSrc.includes(`'sha256-${inlineScriptHash(content)}'`));
  assert.equal(scriptSrc.includes('unsafe-inline'), false);
  assert.deepEqual(extractInlineScriptHashes('<script src="/only-external.js"></script>'), []);
});
test('istemci IP ve kanonik adres yalnızca TRUST_PROXY açıkken yönlendirme başlıklarına güvenir', () => {
  const req = {
    headers: {
      'x-forwarded-for': '203.0.113.9, 10.0.0.1',
      'x-forwarded-proto': 'https',
      'x-forwarded-host': 'proxy.example',
      host: 'internal.example',
    },
    socket: { remoteAddress: '::ffff:192.168.1.5' },
  };
  assert.equal(getClientIp(req, { trustProxy: false }), '192.168.1.5');
  assert.equal(getClientIp(req, { trustProxy: true }), '203.0.113.9');
  assert.equal(
    getClientIp({ headers: { 'x-forwarded-for': 'bozuk' }, socket: { remoteAddress: '10.0.0.2' } }, { trustProxy: true }),
    '10.0.0.2',
  );
  assert.equal(getSiteUrl(req, { trustProxy: false, siteUrl: '', port: 3000 }), 'http://internal.example');
  assert.equal(getSiteUrl(req, { trustProxy: true, siteUrl: '', port: 3000 }), 'https://proxy.example');
  assert.equal(getSiteUrl(req, { trustProxy: true, siteUrl: 'https://eniyitel.example/', port: 3000 }), 'https://eniyitel.example');
});
test('POST istekleri JSON içerik türü ve aynı kaynak denetiminden geçer', () => {
  assert.equal(hasJsonContentType({ headers: { 'content-type': 'application/json; charset=utf-8' } }), true);
  assert.equal(hasJsonContentType({ headers: { 'content-type': 'application/ld+json' } }), true);
  assert.equal(hasJsonContentType({ headers: { 'content-type': 'text/plain' } }), false);
  assert.equal(hasJsonContentType({ headers: {} }), false);
  const opts = { trustProxy: false, siteUrl: '' };
  assert.equal(isSameOriginRequest({ headers: { host: 'localhost:3000', origin: 'http://localhost:3000', 'sec-fetch-site': 'same-origin' } }, opts), true);
  assert.equal(isSameOriginRequest({ headers: { host: 'localhost:3000', origin: 'https://evil.example' } }, opts), false);
  assert.equal(isSameOriginRequest({ headers: { host: 'localhost:3000', origin: 'null' } }, opts), false);
  assert.equal(isSameOriginRequest({ headers: { host: 'localhost:3000', origin: 'http://localhost:3000', 'sec-fetch-site': 'cross-site' } }, opts), false);
  assert.equal(isSameOriginRequest({ headers: { host: 'localhost:3000' } }, opts), true);
  assert.equal(isSameOriginRequest({ headers: { host: 'localhost:3000', origin: 'https://eniyitel.example' } }, { trustProxy: false, siteUrl: 'https://eniyitel.example' }), true);
  const proxied = { headers: { host: 'internal:3000', origin: 'https://proxy.example', 'x-forwarded-host': 'proxy.example' } };
  assert.equal(isSameOriginRequest(proxied, { trustProxy: true, siteUrl: '' }), true);
  assert.equal(isSameOriginRequest(proxied, { trustProxy: false, siteUrl: '' }), false);
});
test('bellek içi hız sınırlayıcı pencere, sıfırlama ve kova sınırını uygular', () => {
  const limiter = createRateLimiter({ windowMs: 1000, max: 2, maxBuckets: 2 });
  const a1 = limiter.check('a', { now: 100 });
  const a2 = limiter.check('a', { now: 200 });
  const a3 = limiter.check('a', { now: 300 });
  assert.equal(a1.ok, true);
  assert.equal(a1.remaining, 1);
  assert.equal(a2.ok, true);
  assert.equal(a2.remaining, 0);
  assert.equal(a3.ok, false);
  assert.equal(a3.limit, 2);
  assert.equal(a3.retryAfterSec, 1);
  assert.equal(limiter.check('a', { now: 1100 }).ok, true, 'pencere dolunca sıfırlanmalı');
  limiter.check('b', { now: 1200 });
  limiter.check('c', { now: 1300 });
  assert.equal(limiter.size(), 2, 'kova sayısı sınırı aşmamalı');
  limiter.sweep(5000);
  assert.equal(limiter.size(), 0);
  limiter.check('x', { now: 0 });
  limiter.reset();
  assert.equal(limiter.size(), 0);
});

console.log('\nKalıcılık (atomik JSON yazımı)');
await testAsync('atomik JSON yazımı eşzamanlı yazımları sıralar, geçici dosya bırakmaz ve bozuk dosyada geri döner', async () => {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'eniyitel-json-'));
  try {
    const file = path.join(dir, 'nested', 'state.json');
    assert.deepEqual(await readJsonFile(file, { yok: true }), { yok: true });
    const writes = [];
    for (let i = 0; i < 20; i++) {
      writes.push(writeJsonAtomic(file, { i, items: Array.from({ length: 25 }, (_, k) => ({ k, i })) }));
    }
    await Promise.all(writes);
    await flushJsonWrites();
    assert.equal(pendingJsonWrites(), 0);
    const data = await readJsonFile(file);
    assert.equal(data.i, 19);
    assert.equal(data.items.length, 25);
    assert.equal(data.items[24].i, 19);
    assert.deepEqual(fs.readdirSync(dir), ['nested'], 'kök klasörde geçici dosya kalmamalı');
    assert.deepEqual(fs.readdirSync(path.join(dir, 'nested')), ['state.json']);

    await fs.promises.writeFile(file, '{bozuk');
    const fallback = { ok: false };
    assert.deepEqual(await readJsonFile(file, fallback, { quiet: true }), fallback);
    await assert.rejects(() => writeJsonAtomic(file, undefined), /serileştirilemedi/);
    assert.deepEqual(fs.readdirSync(path.join(dir, 'nested')), ['state.json'], 'başarısız yazım geçici dosya bırakmamalı');
  } finally {
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
});

console.log('\nÇevrimdışı deterministik fikstürler');
const fixturePath = (name) => new URL('./fixtures/' + name, import.meta.url);
test('GSMArena HTML marka listesi fikstürü kartları ve sayfalama sayısını ayrıştırır', () => {
  const html = fs.readFileSync(fixturePath('gsmarena-listing.html'), 'utf8');
  const cards = parseListingPage(html, 'samsung');
  assert.equal(cards.length, 3);
  assert.equal(cards[0].id, '14500');
  assert.equal(cards[0].name, 'Samsung Galaxy S26 Ultra');
  assert.equal(cards[0].kind, 'phone');
  assert.equal(cards[0].announced, 'Feb 2026');
  assert.equal(cards[0].announcedYear, 2026);
  assert.equal(cards[0].brief.displayIn, 6.9);
  assert.equal(cards[0].brief.chipset, 'Snapdragon 8 Elite Gen 5');
  assert.equal(cards[0].brief.batteryMah, 5000);
  assert.equal(cards[0].brief.storage, '256 GB');
  assert.equal(cards[0].brief.ram, '12 GB');
  assert.equal(cards[0].image, 'https://fdn2.gsmarena.com/vv/bigpic/samsung-galaxy-s26-ultra.jpg');
  assert.equal(cards[1].id, '14673');
  assert.equal(cards[1].name, 'Samsung Galaxy Z Fold8');
  assert.equal(cards[2].id, '14700');
  assert.equal(cards[2].kind, 'tablet');
  assert.equal(parseListingPageCount(html), 3);
});
test('GSMArena okuyucu ve ürün markdown fikstürleri ayrıştırılır', () => {
  const listing = parseListingMarkdown(fs.readFileSync(fixturePath('gsmarena-listing.md'), 'utf8'), 'samsung', 'Samsung');
  assert.equal(listing.length, 3);
  assert.equal(listing[0].id, '14673');
  assert.equal(listing[0].name, 'Samsung Galaxy Z Fold8');
  assert.equal(listing[0].kind, 'phone');
  assert.equal(listing[0].url, 'https://www.gsmarena.com/samsung_galaxy_z_fold_wide_5g-14673.php');
  assert.equal(listing[1].id, '14500');
  assert.equal(listing[1].name, 'Samsung Galaxy S26 Ultra');
  assert.equal(listing[2].kind, 'tablet');

  const specs = parseProductMarkdown(fs.readFileSync(fixturePath('gsmarena-product.md'), 'utf8'));
  assert.equal(specs.name, 'Samsung Galaxy S26 Ultra');
  assert.equal(specs.kind, 'phone');
  assert.equal(specs.announced, '2026, February 10');
  assert.equal(specs.weight, '218 g');
  assert.equal(specs.displayType, 'LTPO OLED, 120Hz, HDR10+');
  assert.equal(specs.os, 'Android 17, up to 7 major Android upgrades');
  assert.equal(specs.chipset, 'Qualcomm SM8850-AC Snapdragon 8 Elite Gen 5 (3 nm)');
  assert.equal(specs.batteryType, 'Li-Ion 5000 mAh');
  assert.equal(specs.charging, '65W wired, 50% in 20 min');
  assert.equal(specs.tests.battery, 'Active use score 18:30h');
  assert.equal(JSON.stringify(specs).includes('Bu satır'), false, 'başlık sonrası yorum tablosu alınmamalı');
});
test('Akakçe arama HTML fikstürü teklifleri, kategoriyi ve en ucuz eşleşmeyi üretir', () => {
  const offers = parseAkakceSearch(fs.readFileSync(fixturePath('akakce-search.html'), 'utf8'));
  assert.equal(offers.length, 3);
  assert.deepEqual(offers[0], {
    name: 'Samsung Galaxy A57 128 GB 8 GB',
    price: 21999,
    offerCount: 42,
    url: 'https://www.akakce.com/cep-telefonu/samsung-galaxy-a57-128-gb-8-gb-p-1001.html',
    image: 'https://cdn.akakce.com/samsung-galaxy-a57.jpg',
    category: 'phone',
  });
  assert.equal(offers[1].price, 25999);
  assert.equal(offers[1].url, 'https://www.akakce.com/cep-telefonu/samsung-galaxy-a57-256-gb-p-1002.html');
  assert.equal(offers[2].category, 'other');
  const matched = matchOffers('Samsung Galaxy A57', offers);
  assert.equal(matched.bestPrice, 21999);
  assert.equal(matched.offerCount, 42);
  assert.equal(matched.cheapest.name, 'Samsung Galaxy A57 128 GB 8 GB');
});
test('telefon kaydı JSON fikstürü doğrulanır ve gizli bilgi taşımaz', () => {
  const entry = JSON.parse(fs.readFileSync(fixturePath('phone-entry.json'), 'utf8'));
  assert.deepEqual(validatePhoneEntry(entry), { id: '14934', name: 'Apple iPhone 18 Pro' });
  assert.equal(entry.price.bestPrice, 119999);
  assert.equal(entry.price.variants.length, 1);
  assert.equal(entry.specs.chipset, 'Apple A20 Pro (2 nm)');
  assert.equal(/sk-or-|api[_-]?key/i.test(JSON.stringify(entry)), false);
});

console.log('\nCSP uyumu ve sunucu sertleştirme denetimi');
test('sayfalar ve betikler CSP uyumlu: satır içi script/olay işleyicisi yok, görsel yedeği ortak betikte', () => {
  const walk = (dirUrl) => fs.readdirSync(dirUrl, { withFileTypes: true }).flatMap((entry) => {
    const child = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dirUrl);
    return entry.isDirectory() ? walk(child) : [child];
  });
  const files = walk(new URL('../public/', import.meta.url)).filter((u) => /\.(?:html|js|mjs)$/.test(u.pathname));
  assert.ok(files.length > 10);
  const inlineHandlerRe = /\son(?:error|load|click|submit|change|input|focus|blur|keydown|keyup|mouseover|mouseout)\s*=/i;
  for (const url of files) {
    const src = fs.readFileSync(url, 'utf8');
    assert.equal(inlineHandlerRe.test(src), false, `satır içi olay işleyicisi: ${url.pathname}`);
    assert.equal(/\bjavascript:/i.test(src), false, `javascript: adresi: ${url.pathname}`);
    if (url.pathname.endsWith('.html')) {
      for (const m of src.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)) {
        assert.ok(/\bsrc\s*=/.test(m[1]), `dış betik olmayan script: ${url.pathname}`);
      }
      assert.ok(src.includes('src="/menu.js"'), `menu.js yok: ${url.pathname}`);
    }
  }
  const menu = fs.readFileSync(new URL('../public/menu.js', import.meta.url), 'utf8');
  assert.ok(menu.includes("document.addEventListener('error'"));
  assert.ok(menu.includes('img-fallback'));
  const html = renderPhonePage(phoneFixture(), { siteUrl: 'https://eniyitel.example' });
  assert.equal(inlineHandlerRe.test(html), false, 'telefon sayfasında satır içi olay işleyicisi olmamalı');
  assert.ok(html.includes('<script src="/menu.js" defer></script>'));
  assert.ok(html.includes('<script type="application/ld+json">'));
  const serverSrc = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  for (const token of [
    'applySecurityHeaders(req, res)', 'extractInlineScriptHashes(html)', 'requestTimeout =', 'headersTimeout =',
    'flushJsonWrites()', 'flushAiUsage()', 'rejectUnsafePost(req, res)', 'getClientIp(req)',
    'API_RATE_LIMIT_PER_MIN', 'HEAVY_RATE_LIMIT_PER_10MIN', 'WRITE_RATE_LIMIT_PER_MIN',
  ]) {
    assert.ok(serverSrc.includes(token), `server.js eksik: ${token}`);
  }
});


console.log('\nFaz 6 — PWA, tema ve erişilebilirlik');
const publicFile = (rel) => fs.readFileSync(new URL('../public/' + rel, import.meta.url));
const pngInfo = (buf) => ({
  signature: buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  width: buf.readUInt32BE(16),
  height: buf.readUInt32BE(20),
});

test('PWA manifesti, ikon dosyaları ve çevrimdışı sayfa bütünlüğü', () => {
  const manifest = JSON.parse(publicFile('manifest.webmanifest').toString('utf8'));
  assert.equal(manifest.id, '/');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.scope, '/');
  assert.equal(manifest.display, 'standalone');
  assert.equal(manifest.lang, 'tr');
  assert.ok(manifest.name.includes('En İyi Tel') && manifest.short_name.length <= 12);
  assert.ok(manifest.description.length > 20);
  const icons = new Map(manifest.icons.map((x) => [x.src, x]));
  assert.deepEqual([...icons.keys()].sort(), ['/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png']);
  for (const [src, icon] of icons) {
    const info = pngInfo(publicFile(src.slice(1)));
    const [w, h] = icon.sizes.split('x').map(Number);
    assert.ok(info.signature, `${src}: PNG imzası yok`);
    assert.equal(info.width, w, `${src}: genişlik`);
    assert.equal(info.height, h, `${src}: yükseklik`);
    assert.equal(icon.type, 'image/png');
  }
  assert.equal(icons.get('/icons/icon-maskable-512.png').purpose, 'maskable');
  const apple = pngInfo(publicFile('icons/apple-touch-icon.png'));
  assert.ok(apple.signature && apple.width === 180 && apple.height === 180);
  const offline = publicFile('offline.html').toString('utf8');
  for (const token of [
    '<html lang="tr">', '<link rel="manifest" href="/manifest.webmanifest">', '<script src="/theme-init.js"></script>',
    '<main id="main-content" tabindex="-1"', 'class="skip-link" href="#main-content"', 'id="theme-toggle"',
    'src="/menu.js"', 'id="i-wifi-off"', 'id="i-sun"', 'id="i-moon"', 'id="i-auto"',
  ]) {
    assert.ok(offline.includes(token), `offline.html eksik: ${token}`);
  }
  assert.ok(offline.indexOf('/theme-init.js') < offline.indexOf('/styles.css'), 'offline.html tema betiği CSS öncesi olmalı');
  for (const script of ['index.html', 'efsaneler.html', 'markalar.html', 'sozluk.html', 'modeller.html', 'izleme.html']) {
    assert.ok(publicFile(script).toString('utf8').includes('/manifest.webmanifest'), `${script}: manifest bağlantısı yok`);
  }
});

test('service worker uygulama kabuğunu önbelleğe alır; API, sw.js ve GET dışı istekleri dışlar', () => {
  const sw = publicFile('sw.js').toString('utf8');
  const listMatch = sw.match(/const CORE_ASSETS = \[([\s\S]*?)\];/);
  assert.ok(listMatch, 'CORE_ASSETS bulunamadı');
  const assets = [...listMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  assert.ok(assets.length >= 30, `çekirdek varlık sayısı az: ${assets.length}`);
  for (const asset of assets) {
    assert.ok(asset.startsWith('/'), `göreli varlık: ${asset}`);
    assert.equal(asset.startsWith('/api/'), false, `API önbelleğe alınmamalı: ${asset}`);
    assert.notEqual(asset, '/sw.js');
    const rel = asset === '/' ? 'index.html' : asset.slice(1);
    assert.ok(fs.existsSync(new URL('../public/' + rel, import.meta.url)), `CORE_ASSETS eksik dosya: ${asset}`);
  }
  for (const required of ['/offline.html', '/theme-init.js', '/js/modal.js', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/icon-maskable-512.png', '/efsaneler.js', '/markalar.js', '/sozluk.js']) {
    assert.ok(assets.includes(required), `CORE_ASSETS eksik: ${required}`);
  }
  for (const token of [
    "self.addEventListener('install'", 'cache.addAll', 'self.skipWaiting()',
    "self.addEventListener('activate'", 'caches.keys()', "key.startsWith('eniyitel-core-')", 'caches.delete(key)', 'self.clients.claim()',
    'isCacheableResponse', "response.type === 'basic'", "request.method !== 'GET'", 'url.origin !== self.location.origin',
    "url.pathname.startsWith('/api/')", "url.pathname === '/sw.js'", "request.mode === 'navigate'",
    'handleNavigation', 'handleStatic', 'offlineFallback', 'caches.match(OFFLINE_URL)', 'ignoreSearch: true',
    "self.addEventListener('fetch'", 'event.respondWith', 'SKIP_WAITING',
  ]) {
    assert.ok(sw.includes(token), `sw.js eksik: ${token}`);
  }
  const methodGuard = sw.indexOf("request.method !== 'GET'");
  const apiGuard = sw.indexOf("url.pathname.startsWith('/api/')");
  const respond = sw.indexOf('event.respondWith(');
  assert.ok(methodGuard > 0 && apiGuard > methodGuard && respond > apiGuard, 'fetch koruma kontrolleri respondWith öncesinde olmalı');
});

test('server.js manifest ve service worker için MIME/önbellek başlıkları üretir', () => {
  const serverSrc = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.ok(serverSrc.includes("'.webmanifest': 'application/manifest+json; charset=utf-8'"));
  assert.ok(serverSrc.includes("const isServiceWorker = rel === '/sw.js';"));
  assert.ok(serverSrc.includes("headers['Service-Worker-Allowed'] = '/';"));
  assert.ok(serverSrc.includes("'no-cache, no-store, must-revalidate'"));
  assert.ok(serverSrc.includes("ext === '.webmanifest'"));
  assert.ok(serverSrc.includes("'public, max-age=3600'"));
});

function bootTheme(initialStored = null, systemLight = false) {
  const store = new Map();
  if (initialStored !== null) store.set('eniyitel-theme', initialStored);
  const attrs = {};
  const meta = { content: '#070a10', setAttribute(k, v) { if (k === 'content') this.content = String(v); } };
  const root = { style: {}, setAttribute(k, v) { attrs[k] = String(v); } };
  let matches = !!systemLight;
  let changeListener = null;
  const media = {
    get matches() { return matches; },
    addEventListener(type, fn) { if (type === 'change') changeListener = fn; },
  };
  const winListeners = {};
  const events = [];
  const document = {
    documentElement: root,
    querySelector: (sel) => (/theme-color/.test(sel) ? meta : null),
    dispatchEvent: (ev) => events.push(ev),
  };
  const window = {
    matchMedia: (q) => { assert.ok(q.includes('prefers-color-scheme')); return media; },
    addEventListener: (type, fn) => { winListeners[type] = fn; },
  };
  const localStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
  };
  const sandbox = {
    window, document, localStorage, console,
    CustomEvent: class { constructor(type, init) { this.type = type; this.detail = init && init.detail; } },
  };
  vm.runInNewContext(publicFile('theme-init.js').toString('utf8'), sandbox);
  return {
    api: window.EnIyiTelTheme, attrs, meta, root, events, store, winListeners,
    setSystem(isLight) { matches = !!isLight; if (changeListener) changeListener({ matches }); },
  };
}

test('theme-init.js tercihi yükler, döngü yapar, sistem değişimini ve sekmeler arası depolamayı izler', () => {
  const t = bootTheme('light', false);
  assert.equal(t.attrs['data-theme-pref'], 'light');
  assert.equal(t.attrs['data-theme'], 'light');
  assert.equal(t.meta.content, '#f4f6fa');
  assert.equal(t.root.style.colorScheme, 'light');
  assert.deepEqual(JSON.parse(JSON.stringify(t.api.getState())), { preference: 'light', resolved: 'light' });
  assert.equal(t.events.at(-1).type, 'eniyitel:themechange');

  const dark = t.api.cycle();
  assert.equal(dark.preference, 'dark');
  assert.equal(dark.resolved, 'dark');
  assert.equal(t.store.get('eniyitel-theme'), 'dark');
  assert.equal(t.meta.content, '#070a10');

  const sys = t.api.cycle();
  assert.equal(sys.preference, 'system');
  assert.equal(t.store.get('eniyitel-theme'), 'system');
  assert.equal(t.attrs['data-theme'], 'dark');

  t.setSystem(true);
  assert.equal(t.attrs['data-theme'], 'light');
  assert.equal(t.meta.content, '#f4f6fa');
  t.setSystem(false);
  assert.equal(t.attrs['data-theme'], 'dark');

  t.winListeners.storage({ key: 'eniyitel-theme', newValue: 'light' });
  assert.equal(t.attrs['data-theme-pref'], 'light');
  assert.equal(t.attrs['data-theme'], 'light');
  t.winListeners.storage({ key: 'baska-anahtar', newValue: 'dark' });
  assert.equal(t.attrs['data-theme-pref'], 'light');

  const fallback = bootTheme('gecersiz-deger', true);
  assert.equal(fallback.attrs['data-theme-pref'], 'system');
  assert.equal(fallback.attrs['data-theme'], 'light');
  assert.equal(fallback.api.setPreference('dark').resolved, 'dark');
  assert.equal(fallback.store.get('eniyitel-theme'), 'dark');
});

test('tüm statik sayfalar ve SSR telefon şablonları PWA, tema ve erişilebilirlik işaretlerini taşır', () => {
  const pages = [
    'index.html', 'sonuclar.html', 'efsaneler.html', 'katlanabilir.html',
    'markalar.html', 'sozluk.html', 'modeller.html', 'izleme.html', 'offline.html', 'asistan.html',
  ];
  for (const name of pages) {
    const html = publicFile(name).toString('utf8');
    for (const token of [
      '<meta name="theme-color" content="#070a10">', '<meta name="color-scheme" content="dark light">',
      '<link rel="manifest" href="/manifest.webmanifest">',
      '<link rel="icon" href="/icons/icon-192.png" type="image/png" sizes="192x192">',
      '<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">',
      '<script src="/theme-init.js"></script>',
      '<a class="skip-link" href="#main-content">İçeriğe geç</a>',
      '<main id="main-content" tabindex="-1"', 'id="theme-toggle"', 'data-theme-toggle',
      'class="ic theme-icon theme-icon-system"', 'class="ic theme-icon theme-icon-light"', 'class="ic theme-icon theme-icon-dark"',
      'id="i-sun"', 'id="i-moon"', 'id="i-auto"',
    ]) {
      assert.ok(html.includes(token), `${name} eksik: ${token}`);
    }
    assert.ok(html.indexOf('/theme-init.js') < html.indexOf('href="/styles.css"'), `${name}: theme-init.css öncesinde olmalı`);
    const defined = new Set([...html.matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]));
    for (const m of html.matchAll(/<use href="#([^"]+)"/g)) assert.ok(defined.has(m[1]), `${name}: tanımsız ikon #${m[1]}`);
  }
  const phoneHtml = renderPhonePage(phoneFixture(), { siteUrl: 'https://eniyitel.example' });
  const notFoundHtml = renderPhoneNotFound('https://eniyitel.example/');
  for (const [label, html] of [['telefon', phoneHtml], ['bulunamadı', notFoundHtml]]) {
    for (const token of [
      '<link rel="manifest" href="/manifest.webmanifest">', '<script src="/theme-init.js"></script>',
      '<a class="skip-link" href="#main-content">İçeriğe geç</a>', '<main id="main-content" tabindex="-1"',
      'id="theme-toggle"', 'class="ic theme-icon theme-icon-light"', 'id="i-sun"', 'id="i-moon"', 'id="i-auto"',
    ]) {
      assert.ok(html.includes(token), `SSR ${label} eksik: ${token}`);
    }
    assert.ok(html.indexOf('/theme-init.js') < html.indexOf('href="/styles.css"'), `SSR ${label}: theme-init.css öncesinde olmalı`);
  }
});

test('stil dosyası açık tema, odak halkası, içeriğe geç bağlantısı ve hareket azaltma kurallarını içerir', () => {
  const css = publicFile('styles.css').toString('utf8');
  for (const token of [
    '[data-theme="light"]', '--bg: #f4f6fa', '--text: #0f172a', '--ink-rgb: 15 23 42',
    '--accent-fill: #b4ec3c', '--chart-dot-stroke: #ffffff',
    '.skip-link', '.skip-link:focus', 'transform: translateY(0)', '.sr-only',
    '.theme-toggle', 'html[data-theme-pref="light"] .theme-icon-light', 'html[data-theme-pref="dark"] .theme-icon-dark',
    ':focus-visible', 'outline: 2px solid var(--accent)', '@media (prefers-reduced-motion: reduce)',
    'animation-duration: 0.01ms !important', 'scroll-behavior: auto !important',
  ]) {
    assert.ok(css.includes(token), `styles.css eksik: ${token}`);
  }
  assert.equal(css.includes('outline: none'), false, 'styles.css içinde outline: none kalmamalı');
  assert.equal(/--([a-z0-9-]+):\s*var\(--\1\)/.test(css), false, 'CSS değişkeni kendine referans vermemeli');
  assert.equal(css.includes('background-clip: text'), false, 'gradyan metin kullanılmamalı');
  assert.equal(css.includes('.grad'), false, 'kullanılmayan gradyan metin sınıfı kalmamalı');
  assert.equal(css.includes('backdrop-filter'), false, 'buzlu cam paneller kullanılmamalı');
  assert.equal(css.includes('.eyebrow'), false, 'büyük harfli üst etiket sınıfı kullanılmamalı');
  assert.equal(css.includes('.how-no'), false, 'dekoratif adım numarası kalmamalı');
  assert.equal(css.includes('text-transform: uppercase'), false, 'tamamı büyük harf etiket kalmamalı');
  assert.equal(css.includes('border-left'), false, 'kart sol kenarlık deseni kullanılmamalı');
  assert.equal(css.includes('Sora'), false, 'Sora fontu kullanılmamalı');
  assert.equal(css.includes('Manrope'), false, 'Manrope fontu kullanılmamalı');
  assert.equal(css.includes('.match-ring'), false, 'dairesel skor rozeti kullanılmamalı');
  assert.ok(css.includes('.match-score'), 'doğrusal uyum puanı stili tanımlı olmalı');
  assert.ok(css.includes('--muted: #b8c5d6'), 'koyu tema ikincil metin kontrastı yükseltilmeli');
  assert.ok(css.includes('[data-theme="light"] .modal-backdrop'), 'açık tema modal örtüsü tanımlı olmalı');
  assert.ok(css.includes('background: var(--bg);'), 'başlık zemini tema değişkenini kullanmalı');
  const renderSrc = publicFile('js/render.js').toString('utf8');
  assert.ok(renderSrc.includes('matchScoreHtml'));
  assert.equal(renderSrc.includes('🏆'), false, 'karşılaştırmada emoji ikon kullanılmamalı');
  for (const page of ['index.html', 'sonuclar.html', 'efsaneler.html', 'katlanabilir.html', 'markalar.html', 'sozluk.html', 'modeller.html', 'izleme.html']) {
    const pageHtml = publicFile(page).toString('utf8');
    // Faz 7: fontlar artık kendi sunucumuzdan /fonts.css ile yüklenir (Google Fonts yok)
    assert.ok(pageHtml.includes('href="/fonts.css"'), `${page}: yeni fontlar yüklenmeli`);
    assert.equal(pageHtml.includes('fonts.googleapis.com'), false, `${page}: Google Fonts bağlantısı kalmamalı`);
    assert.equal(/family=(?:Sora|Manrope)/.test(pageHtml), false, `${page}: eski font kalmamalı`);
  }
});

test('modal betiği odak tuzağı, ilk odak, Escape ve odak geri vermeyi uygular; sayfalar bunu ortak kullanır', () => {
  const modal = publicFile('js/modal.js').toString('utf8');
  for (const token of [
    'FOCUSABLE_SELECTOR', 'initModalA11y', 'focusFirst', 'getFocusable',
    "event.key === 'Escape'", "event.key !== 'Tab'", 'event.shiftKey',
    'restoreFocusTo', "setAttribute('aria-hidden', 'true')", "removeAttribute('aria-hidden')",
    "document.addEventListener('keydown'", "document.addEventListener('focusin'",
    'window.EnIyiTelModal', 'openModal', 'closeModal',
  ]) {
    assert.ok(modal.includes(token), `modal.js eksik: ${token}`);
  }
  const render = publicFile('js/render.js').toString('utf8');
  assert.ok(render.includes("import { openModal, closeModal } from './modal.js'"));
  assert.ok(render.includes('export { openModal, closeModal }'));
  assert.equal(render.includes('export function openModal'), false, 'render.js eski modal tanımı kalmamalı');
  const app = publicFile('app.js').toString('utf8');
  assert.equal(app.includes("e.key === 'Escape'"), false, 'app.js ayrı Escape kapatması kullanmamalı');
  const modeller = publicFile('modeller.js').toString('utf8');
  assert.ok(modeller.includes('window.EnIyiTelModal.openModal'));
  assert.ok(modeller.includes('window.EnIyiTelModal.closeModal'));
  assert.equal(modeller.includes('.modal:not(.hidden)'), false, 'modeller.js ayrı modal kapatma döngüsü kullanmamalı');
  assert.ok(publicFile('modeller.html').toString('utf8').includes('<script type="module" src="/js/modal.js"></script>'));
  const menu = publicFile('menu.js').toString('utf8');
  for (const token of ['initThemeToggle', 'registerServiceWorker', 'eniyitel:themechange', "navigator.serviceWorker.register('/sw.js'", 'initSkipLink']) {
    assert.ok(menu.includes(token), `menu.js eksik: ${token}`);
  }
});

test('sonuç raporu düzeltmeleri kaynakta korunuyor (413, sıkıştırma, kota, anket, SW, AI)', () => {
  const serverSrc = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  for (const token of [
    'negotiateEncoding', "'Content-Encoding'", 'COMPRESS_MIN_BYTES', 'brotliCompressSync', 'gzipSync', 'staticCompressedCache', 'jsonCompressedCache',
    'PHONE_ID_RE', "'Yalnızca POST destekleniyor'", 'if (!req.readableEnded) req.resume();',
    'voterId: getClientIp(req)', 'parseBoundedNumber(params.live, 1, LIVE_HARD_CAP)',
  ]) assert.ok(serverSrc.includes(token), `server.js düzeltme eksik: ${token}`);
  assert.equal(serverSrc.includes('req.destroy();\n        return;'), false, 'gövde limitinde soket hemen yok edilmemeli');
  const storeSrc = fs.readFileSync(new URL('../lib/store.js', import.meta.url), 'utf8');
  for (const token of ['STATS_TTL', 'statsCache', 'invalidateStatsCache', 'statsInFlight']) assert.ok(storeSrc.includes(token), `store.js eksik: ${token}`);
  const pollsSrc = fs.readFileSync(new URL('../lib/polls.js', import.meta.url), 'utf8');
  for (const token of ['voterVotes', 'previousOptionId = voterKey', 'unchanged: true']) assert.ok(pollsSrc.includes(token), `polls.js eksik: ${token}`);
  const pipelineSrc = fs.readFileSync(new URL('../lib/pipeline.js', import.meta.url), 'utf8');
  for (const token of ['export async function getPhoneDetail(id, { live = true } = {})', 'if (session.active) active++', 'Math.max(1, Math.floor(options.maxLive))']) {
    assert.ok(pipelineSrc.includes(token), `pipeline.js eksik: ${token}`);
  }
  const aiToolsSrc = fs.readFileSync(new URL('../lib/ai-tools.js', import.meta.url), 'utf8');
  assert.equal((aiToolsSrc.match(/getPhoneDetail\(id, \{ live: false \}\)/g) || []).length, 2, 'AI araçları önbellek-only detay kullanmalı');
  const aiSrc = fs.readFileSync(new URL('../lib/ai.js', import.meta.url), 'utf8');
  for (const token of ['MAX_CHAT_DETAIL_LOOKUPS', 'toolBudget.detailLookups']) assert.ok(aiSrc.includes(token), `ai.js eksik: ${token}`);
  const sw = publicFile('sw.js').toString('utf8');
  for (const token of ['RUNTIME_MAX_ENTRIES', 'trimRuntimeCache', 'putRuntimeCache', 'navigationCacheKey', 'no-store']) {
    assert.ok(sw.includes(token), `sw.js eksik: ${token}`);
  }
  const watchSrc = publicFile('js/watchlist.js').toString('utf8');
  assert.ok(watchSrc.includes('const ariaLabel = `${visible} · ${clean.name} · ${action}`'));
  const indexHtml = publicFile('index.html').toString('utf8');
  assert.equal(indexHtml.includes('ai-search-card hidden'), false, 'AI arama kartı ilk boyamada görünür olmalı (CLS)');
  // Faz 7: Google Fonts yerine kendi barındırdığımız font CSS'i kullanılır
  assert.ok(indexHtml.includes('href="/fonts.css"'), 'index.html kendi font CSS’ini yüklemeli');
  assert.equal(indexHtml.includes('fonts.googleapis.com'), false, 'index.html Google Fonts’a bağlanmamalı');
  const fontsCss = publicFile('fonts.css').toString('utf8');
  assert.ok(fontsCss.includes("@font-face") && fontsCss.includes('url("/fonts/'), 'fonts.css @font-face kuralları içermeli');
  for (const font of ['plus-jakarta-sans-latin.woff2', 'public-sans-latin.woff2']) {
    assert.ok(fs.existsSync(new URL('../public/fonts/' + font, import.meta.url)), `eksik font dosyası: ${font}`);
    assert.ok(fontsCss.includes(font), `fonts.css fontu referans etmeli: ${font}`);
  }
});

/* ------------------------------------------------------------------ */
/* Faz 1–2: tarama modları, şeffaflık, arka plan fiyat doldurma         */
/* ------------------------------------------------------------------ */

test('tarama modları tanımlıdır; mod + marka sayısına göre canlı plan hesaplanır', () => {
  assert.deepEqual(Object.keys(SCAN_MODES).sort(), ['dengeli', 'genis', 'hizli']);
  assert.equal(normalizeScanMode('HIZLI'), 'hizli');
  assert.equal(normalizeScanMode('geniş'), 'genis');
  assert.equal(normalizeScanMode('bilinmeyen'), 'dengeli');

  const tek = resolveScanPlan('hizli', 1);
  assert.equal(tek.mode, 'hizli');
  assert.ok(tek.maxLive >= SCAN_MODES.hizli.minLive && tek.maxLive <= SCAN_MODES.hizli.maxLive);

  const cokMarka = resolveScanPlan('genis', 35);
  assert.equal(cokMarka.maxLive, SCAN_MODES.genis.maxLive);
  assert.ok(cokMarka.batch <= 30);

  const azMarka = resolveScanPlan('genis', 2);
  assert.ok(azMarka.maxLive < cokMarka.maxLive, 'az markada boşuna geniş plan yapılmamalı');

  const capped = resolveScanPlan('genis', 35, { maxLiveCap: 90 });
  assert.equal(capped.maxLive, 90, 'MAX_LIVE_ENRICH üst sınırı korunmalı');
});

test('kriter çözümleme mode/allBrands parametrelerini taşır', () => {
  const c = parseCriteria({ mode: 'GENIS', allBrands: '1', brands: 'samsung, bilinmeyen' });
  assert.equal(c.mode, 'genis');
  assert.equal(c.allBrands, true);
  assert.deepEqual(c.brands, ['samsung']);
  const varsayilan = parseCriteria({});
  assert.equal(varsayilan.mode, 'dengeli');
  assert.equal(varsayilan.allBrands, false);
});

test('tarama özeti şeffaf istatistik alanları içerir (kaynak kontrolü)', () => {
  const src = fs.readFileSync(new URL('../lib/pipeline.js', import.meta.url), 'utf8');
  for (const token of [
    'lowestOutOfBudget', 'highestBelowBudget', 'buildBudgetSuggestion', 'budgetSuggestion',
    'modeSuggestion', 'skippedModels', 'modeLabel',
  ]) {
    assert.ok(src.includes(token), `pipeline.js eksik: ${token}`);
  }
  const scanSrc = publicFile('js/scan.js').toString('utf8');
  for (const token of ['noPrice', 'outOfBudget', 'budgetSuggestion?.message', 'modeSuggestion?.message']) {
    assert.ok(scanSrc.includes(token), `scan.js eksik: ${token}`);
  }
});

test('arka plan fiyat doldurucu planlar ve durum raporlar (ağsız)', async () => {
  const st = getLegacyWarmerStatus();
  for (const key of ['running', 'runs', 'scanned', 'found', 'missed', 'errors', 'queued', 'minYear', 'maxYear']) {
    assert.ok(Object.hasOwn(st, key), `warmer durumu eksik: ${key}`);
  }
  assert.equal(st.minYear, 2019);
  assert.equal(st.maxYear, 2022);
  const rows = await planLegacyPriceHints({ limit: 3 });
  assert.ok(Array.isArray(rows));
  assert.ok(rows.length <= 3);
  for (const row of rows) {
    assert.ok(row.id && row.name);
    assert.ok(row.year >= 2019 && row.year <= 2022);
  }
  const serverSrc = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.ok(serverSrc.includes('startLegacyPriceWarm'), 'sunucu açılışında arka plan doldurucu yok');
  assert.ok(serverSrc.includes('getLegacyWarmerStatus'), 'health warmer durumu raporlamıyor');
});

test('yapılandırma doğrulaması geçersiz ortam değerlerini raporlar', () => {
  const ok = validateConfig({ PORT: '3000', HOST: '0.0.0.0' });
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.issues, []);
  assert.equal(ok.settings.port, 3000);
  const bad = validateConfig({ PORT: 'abc', MAX_LIVE_ENRICH: '999999', SITE_URL: 'not-a-url' });
  assert.equal(bad.ok, false);
  assert.ok(bad.issues.length >= 2);
  assert.equal(bad.settings.port, 3000, 'geçersiz PORT güvenli varsayılana dönmeli');
  assert.equal(bad.settings.maxLiveEnrich, 70);
  const healthSrc = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.ok(healthSrc.includes('validateConfig'), 'health yapılandırma doğrulaması kullanmalı');
  assert.ok(healthSrc.includes('getCatalogInfo'));
});

/* ------------------------------------------------------------------ */
/* Faz 3: devre kesici, geri bildirim, kullanım paneli                  */
/* ------------------------------------------------------------------ */

await testAsync('AI devre kesici: arızalı sağlayıcı soğumaya girer, istekler yedeğe düşer', async () => {
  const snap = snapshotAiEnv();
  const originalFetch = globalThis.fetch;
  try {
    setAiTestEnv({
      OPENROUTER_MODELS: 'kirik:free',
      TOKENHARBOR_API_KEY: 'test-th-key',
      TOKENHARBOR_MODELS: 'yedek:free',
      AI_CIRCUIT_FAILURES: '2',
      AI_CIRCUIT_COOLDOWN_MS: '60000',
      AI_REQUEST_TIMEOUT_MS: '800',
      AI_TOTAL_TIMEOUT_MS: '30000',
    });
    resetAiState();
    const orCalls = [];
    globalThis.fetch = async (url, opts) => {
      const body = JSON.parse(opts.body);
      if (String(url).includes('openrouter')) {
        orCalls.push(body.model);
        return mockJsonResponse(429, { error: { message: 'temporarily rate-limited upstream' } });
      }
      return mockJsonResponse(200, chatCompletion({
        content: '```json\n{"min":null,"max":25000,"brands":[],"foldable":false,"profile":null,"weights":{"value":100},"interpretation":"25.000 ₺ altı dengeli seçenek.","confidence":0.8}\n```',
      }));
    };
    const first = await parseQueryWithAi('25 bin liraya kadar telefon');
    assert.equal(first.source, 'ai');
    assert.equal(first.provider, 'tokenharbor', 'başarısız sağlayıcıdan yedeğe düşülmeli');
    let open = getAiProviderHealth().find((h) => h.provider === 'openrouter');
    assert.equal(open.state, 'half-open', 'tek isteklik arıza devreyi hemen kapatmaz');

    orCalls.length = 0;
    // İkinci istek: yarım açık devre tekrar denenir, yine düşer -> devre tam açık
    await parseQueryWithAi('30 bin liraya kadar telefon');
    assert.ok(orCalls.length >= 1, 'yarım açık devre bir kez denenmeli');
    open = getAiProviderHealth().find((h) => h.provider === 'openrouter');
    assert.equal(open.state, 'open');
    assert.ok(open.cooldownRemainingMs > 0);

    orCalls.length = 0;
    await parseQueryWithAi('35 bin liraya kadar telefon');
    assert.equal(orCalls.length, 0, 'açık devre yeni istek denememeli');
  } finally {
    globalThis.fetch = originalFetch;
    resetAiState();
    restoreAiEnv(snap);
  }
});

await testAsync('AI geri bildirimi ve kullanım özeti kaydedilip okunur', async () => {
  const snap = snapshotAiEnv();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'eniyitel-ai-'));
  try {
    setAiTestEnv({
      AI_USAGE_FILE: path.join(tmp, 'usage.json'),
      AI_FEEDBACK_FILE: path.join(tmp, 'feedback.json'),
    });
    const fb1 = await recordAiFeedback({ rating: 'up', provider: 'tokenharbor', model: 'yedek:free', note: 'güzel yanıt' });
    assert.equal(fb1.ok, true);
    assert.equal(fb1.feedback.up, 1);
    const bad = await recordAiFeedback({ rating: 'yanlis' });
    assert.equal(bad.ok, false);
    await recordAiFeedback({ rating: 'down', provider: 'openrouter', model: 'a:free' });
    const fbSummary = await getAiFeedbackSummary();
    assert.equal(fbSummary.up, 1);
    assert.equal(fbSummary.down, 1);
    assert.equal(fbSummary.total, 2);
    assert.ok(fbSummary.byModel.some((m) => m.key === 'yedek:free' && m.up === 1));

    // Başarı/hata sayaçları: dosyaya elle yaz, özet doğru toplamalı
    fs.writeFileSync(path.join(tmp, 'usage.json'), JSON.stringify({
      [new Date().toISOString().slice(0, 10)]: {
        requests: 3, attempts: 2, successes: 3, failures: 2, promptTokens: 100, completionTokens: 50,
        models: {
          'tokenharbor/yedek:free': { requests: 2, attempts: 2, successes: 2, failures: 2, promptTokens: 80, completionTokens: 40 },
          'a:free': { requests: 1, attempts: 0, successes: 1, failures: 0, promptTokens: 20, completionTokens: 10 },
        },
      },
    }));
    const usage = await getAiUsageSummary({ days: 7 });
    assert.equal(usage.totals.successes, 3);
    assert.equal(usage.totals.failures, 2);
    assert.equal(usage.totals.successRate, 60);
    assert.ok(usage.models.some((m) => m.model === 'tokenharbor/yedek:free' && m.successRate === 50));

    const serverSrc = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
    for (const token of ["'/api/ai/feedback'", "recordAiFeedback", "getAiFeedbackSummary", "getAiUsageSummary", "getAiProviderHealth"]) {
      assert.ok(serverSrc.includes(token), `server.js AI panel ucu eksik: ${token}`);
    }
    const pageSrc = publicFile('js/asistan-page.js').toString('utf8');
    for (const token of ['data-chat-feedback', "sendFeedback", '/api/ai/usage', 'ai-usage-panel']) {
      assert.ok(pageSrc.includes(token), `asistan-page.js eksik: ${token}`);
    }
  } finally {
    restoreAiEnv(snap);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('yapılandırılmış AI olay günlüğü gizli bilgi taşımaz ve JSON yazar', () => {
  const logs = [];
  const originalWarn = console.warn;
  console.warn = (...args) => logs.push(args.join(' '));
  try {
    logAiEvent('provider_fallback', { from: 'openrouter', to: 'tokenharbor', code: 'ai_unavailable' });
  } finally {
    console.warn = originalWarn;
  }
  assert.equal(logs.length, 1);
  const line = logs[0];
  assert.ok(line.startsWith('[ai] {'));
  const parsed = JSON.parse(line.slice('[ai] '.length));
  assert.equal(parsed.event, 'provider_fallback');
  assert.equal(parsed.from, 'openrouter');
});

/* ------------------------------------------------------------------ */
/* Faz 4: izleme listesi hedef fiyat + 30 gün rozetleri                 */
/* ------------------------------------------------------------------ */

test('izleme listesi hedef fiyat alanını saklar ve temizler', () => {
  const map = new Map();
  const fakeStorage = {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
    clear: () => { map.clear(); },
  };
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { value: fakeStorage, configurable: true, writable: true });
  try {
    const base = { id: '123', name: 'Test Telefon', price: 25000 };
    const withTarget = Watch.normalizeWatchItem({ ...base, targetPrice: '22000' });
    assert.equal(withTarget.targetPrice, 22000);
    const invalid = Watch.normalizeWatchItem({ ...base, targetPrice: 'abc' });
    assert.equal(invalid.targetPrice, null);
    const low = Watch.normalizeWatchItem({ ...base, targetPrice: 500 });
    assert.equal(low.targetPrice, null, '1000 ₺ altı hedef fiyat kabul edilmez');

    const list = [{ ...base, targetPrice: 20000, addedAt: 1 }];
    assert.ok(Watch.saveWatchlist(list));
    assert.equal(Watch.updateWatchlistItem('123', { targetPrice: 18000 }), true);
    assert.equal(Watch.loadWatchlist()[0].targetPrice, 18000);
    assert.equal(Watch.updateWatchlistItem('123', { targetPrice: null }), true);
    assert.equal(Watch.loadWatchlist()[0].targetPrice, null);
    assert.equal(Watch.updateWatchlistItem('123', { targetPrice: 15000 }), true);
    assert.equal(Watch.loadWatchlist()[0].targetPrice, 15000);
    Watch.saveWatchlist([]);
  } finally {
    if (prev) Object.defineProperty(globalThis, 'localStorage', prev);
    else delete globalThis.localStorage;
  }
});

test('fiyat geçmişi özeti 30 günlük pencere ve en düşük rozetini üretir', () => {
  const now = Date.now();
  const day = 86400000;
  const points = [
    { t: now - 40 * day, price: 30000, offerCount: 5 },
    { t: now - 20 * day, price: 28000, offerCount: 4 },
    { t: now - 10 * day, price: 31000, offerCount: 6 },
    { t: now - 2 * day, price: 27000, offerCount: 3 },
  ];
  const s = summarizePriceHistory(points, { currentPrice: 26500, currentAt: now });
  assert.equal(s.low30Price, 26500, 'güncel fiyat 30 gün penceresine dahildir');
  assert.equal(s.is30DayLow, true, '26500 güncel fiyat 30 günün en düşüğü olmalı');
  assert.ok(Number.isFinite(s.change30Pct));
  assert.ok(s.windowDays === 30);

  const rising = summarizePriceHistory([
    { t: now - 40 * day, price: 20000 },
    { t: now - 2 * day, price: 30000 },
  ], { currentPrice: 31000, currentAt: now });
  assert.equal(rising.is30DayLow, false);

  const empty = summarizePriceHistory([], { currentPrice: null });
  assert.equal(empty.is30DayLow, false);
  assert.equal(empty.low30Price, null);

  const watchPageSrc = publicFile('js/watchlist-page.js').toString('utf8');
  for (const token of ['is30DayLow', 'low30Price', 'change30Pct', 'data-watch-target', 'targetPrice', 'Notification', 'watch-progress-fill', 'sendPriceNotification']) {
    assert.ok(watchPageSrc.includes(token), `watchlist-page.js eksik: ${token}`);
  }
  const renderSrc = publicFile('js/render.js').toString('utf8');
  assert.ok(renderSrc.includes('is30DayLow') && renderSrc.includes('30 gün en düşük'), 'detay fiyat geçmişinde 30 gün rozeti yok');
  const phoneSrc = fs.readFileSync(new URL('../lib/phone-page.js', import.meta.url), 'utf8');
  assert.ok(phoneSrc.includes('is30DayLow') && phoneSrc.includes('30 gün değişim'), 'SSR telefon sayfası 30 gün özeti yok');
});

/* ------------------------------------------------------------------ */
/* Faz 5–6: /api/models sayfalama, SW sürümü, kontrollü yenileme         */
/* ------------------------------------------------------------------ */

test('server.js /api/models sayfalama + ETag + kısa önbellek kullanır', () => {
  const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  for (const token of [
    'MODELS_PAGE_SIZE', 'MODELS_HTTP_CACHE_MS', 'modelsHttpCache', 'if-none-match', 'ETag',
    'hasMore', 'nextOffset', "'/api/models/refresh'", 'stale-while-revalidate',
  ]) {
    assert.ok(src.includes(token), `server.js models ucu eksik: ${token}`);
  }
  const modellerSrc = publicFile('modeller.js').toString('utf8');
  assert.ok(modellerSrc.includes('fetchAllModels'), 'modeller.js sayfalanmış kataloğu birleştirmeli');
});

test('service worker sürümü içerik hash’inden üretilir', () => {
  const src = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  for (const token of ['getServiceWorkerVersion', "createHash('sha256')", "replace(/const VERSION = '[^']*';/"]) {
    assert.ok(src.includes(token), `server.js SW sürüm üretimi eksik: ${token}`);
  }
  const sw = publicFile('sw.js').toString('utf8');
  assert.ok(/const VERSION = 'v\d+'|const VERSION = 'v-[0-9a-f]+'/.test(sw), 'sw.js VERSION yer tutucusu olmalı');
  const listMatch = sw.match(/const CORE_ASSETS = \[([\s\S]*?)\];/);
  const assets = [...listMatch[1].matchAll(/'([^']+)'/g)].map((m) => m[1]);
  for (const required of ['/js/watchlist-page.js', '/fonts.css']) {
    assert.ok(assets.includes(required), `CORE_ASSETS eksik: ${required}`);
  }
  assert.ok(sw.includes("self.addEventListener('notificationclick'"), 'sw.js bildirim tıklaması yönetilmeli');
});

test('sıcak bellek önbelleği LRU durum raporlar', async () => {
  const store = await import('../lib/store.js');
  const st = store.getHotCacheStatus();
  for (const key of ['phoneMem', 'phoneMemMax', 'listMem', 'hits', 'misses', 'evictions', 'hitRate']) {
    assert.ok(Object.hasOwn(st, key), `hot cache durumu eksik: ${key}`);
  }
  assert.ok(st.phoneMem <= st.phoneMemMax);
  const healthSrc = fs.readFileSync(new URL('../server.js', import.meta.url), 'utf8');
  assert.ok(healthSrc.includes('getHotCacheStatus'), 'health sıcak önbellek durumunu raporlamalı');
  assert.ok(healthSrc.includes('legacyPriceWarm'), 'health arka plan doldurucuyu raporlamalı');
  assert.ok(healthSrc.includes('providerHealth'), 'health AI sağlayıcı durumunu raporlamalı');
});

console.log(`\n${passed} test geçti${process.exitCode ? ' — bazı testler başarısız!' : '.'}\n`);
