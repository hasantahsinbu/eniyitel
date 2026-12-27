/**
 * Tarayıcı E2E testleri: gerçek Chromium'u CDP üzerinden sürer; ana sayfa, sonuç,
 * asistan, modeller ve izleme sayfalarını mobil (390px) ve masaüstü genişlikte kontrol eder.
 * Çalıştırma: `npm run test:e2e`  (chromium/chrome kurulu olmalı)
 */
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const PORT = Number(process.env.E2E_PORT || 3199);
const BASE = `http://127.0.0.1:${PORT}`;

/* ------------------------- yardımcılar ------------------------- */

function findChromium() {
  const candidates = [process.env.CHROME_BIN, 'chromium-browser', 'chromium', 'google-chrome', 'chrome'].filter(Boolean);
  for (const bin of candidates) {
    try {
      const res = spawnSync(bin, ['--version'], { encoding: 'utf8' });
      if (!res.error && res.status === 0) return bin;
    } catch {
      continue;
    }
  }
  return null;
}

function waitDevtoolsLine(child) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Chromium DevTools uç noktası zaman aşımı')), 30000);
    const onData = (buf) => {
      const m = /DevTools listening on (ws:\/\/\S+)/.exec(String(buf));
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    };
    child.stderr.on('data', onData);
    child.on('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Chromium erken kapandı (kod ${code})`));
    });
  });
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.events = [];
    ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || 'CDP hatası'));
        else resolve(msg.result);
        return;
      }
      if (msg.method) this.events.push(msg);
    });
  }

  send(method, params = {}) {
    const id = ++this.id;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async waitForEvent(method, timeoutMs = 20000) {
    const existing = this.events.find((e) => e.method === method);
    if (existing) return existing;
    const t0 = Date.now();
    while (Date.now() - t0 < timeoutMs) {
      const found = this.events.find((e) => e.method === method);
      if (found) return found;
      await new Promise((r) => setTimeout(r, 50));
    }
    throw new Error(`CDP olayı gelmedi: ${method}`);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------- dış ağı kes ------------------------- */

const originalFetch = globalThis.fetch;
globalThis.fetch = async (url, opts) => {
  const target = String(url);
  if (/gsmarena\.com|r\.jina\.ai|akakce\.com/i.test(target)) {
    return new Response('blocked-by-e2e-stub', { status: 403 });
  }
  if (/openrouter\.ai|tokenharbor\.ai/i.test(target)) {
    return new Response(JSON.stringify({
      choices: [{ message: { role: 'assistant', content: '{"min":null,"max":30000,"brands":[],"foldable":false,"profile":null,"weights":null,"interpretation":"stub","confidence":0.5}' } }],
      usage: { prompt_tokens: 1, completion_tokens: 1 },
    }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  return originalFetch(url, opts);
};

process.env.PORT = String(PORT);
process.env.HOST = '127.0.0.1';
process.env.LEGACY_WARMER_DISABLED = '1';
await import('../server.js');
await sleep(400);

/* ------------------------- chromium başlat ------------------------- */

const chromeBin = findChromium();
if (!chromeBin) {
  console.error('  ✗ chromium bulunamadı; CHROME_BIN ile yol verilebilir.');
  process.exit(1);
}
const userDir = fs.mkdtempSync(path.join(os.tmpdir(), 'eniyitel-e2e-'));
const child = spawn(chromeBin, [
  '--headless=new',
  '--no-sandbox',
  '--disable-gpu',
  '--disable-dev-shm-usage',
  `--remote-debugging-port=0`,
  `--user-data-dir=${userDir}`,
  'about:blank',
], { stdio: ['ignore', 'ignore', 'pipe'] });

let wsBrowser;
try {
  const browserWs = await waitDevtoolsLine(child);
  const httpPort = Number(/:(\d+)\/devtools/.exec(browserWs)?.[1] || new URL(browserWs.replace('ws://', 'http://')).port);
  const targets = await (await fetch(`http://127.0.0.1:${httpPort}/json/list`)).json();
  const page = targets.find((t) => t.type === 'page');
  assert.ok(page, 'CDP sayfa hedefi yok');
  wsBrowser = page.webSocketDebuggerUrl;
} catch (err) {
  console.error(`  ✗ chromium başlatılamadı: ${err.message}`);
  child.kill('SIGKILL');
  process.exit(1);
}

const ws = new WebSocket(wsBrowser);
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve, { once: true });
  ws.addEventListener('error', reject, { once: true });
});
const cdp = new Cdp(ws);
await cdp.send('Page.enable');
await cdp.send('Runtime.enable');

const PAGES = [
  { url: '/', mustContain: '#finder-form', label: 'ana sayfa' },
  { url: `/sonuclar.html?min=10000&max=20000&mode=hizli&w=${encodeURIComponent(JSON.stringify({ value: 100 }))}`, mustContain: '#criteria-chips', label: 'sonuç sayfası' },
  { url: '/asistan.html', mustContain: '#ai-chat-form', label: 'asistan' },
  { url: '/modeller.html', mustContain: '#model-grid', label: 'modeller' },
  { url: '/izleme.html', mustContain: '#watch-grid', label: 'izleme listesi' },
];

let passed = 0;
function ok(name) {
  passed++;
  console.log(`  ✓ ${name}`);
}
function fail(name, err) {
  process.exitCode = 1;
  console.error(`  ✗ ${name}\n    ${err.message}`);
}

for (const width of [390, 1280]) {
  const label = width === 390 ? 'mobil 390px' : 'masaüstü 1280px';
  await cdp.send('Emulation.setDeviceMetricsOverride', {
    width, height: width === 390 ? 844 : 900, deviceScaleFactor: 1, mobile: width === 390,
  });
  for (const target of PAGES) {
    const name = `${target.label} · ${label}`;
    try {
      const nav = cdp.send('Page.navigate', { url: BASE + target.url });
      await cdp.waitForEvent('Page.loadEventFired');
      await nav;
      await sleep(900);
      const evalRes = await cdp.send('Runtime.evaluate', {
        expression: `(() => ({
          title: document.title,
          has: !!document.querySelector(${JSON.stringify(target.mustContain)}),
          overflowX: document.documentElement.scrollWidth - window.innerWidth,
          errors: 0,
        }))()`,
        returnByValue: true,
      });
      const v = evalRes.result.value;
      assert.equal(v.has, true, `${target.mustContain} bulunamadı`);
      assert.ok(v.overflowX <= 1, `yatay taşma: ${v.overflowX}px`);
      ok(name);
    } catch (err) {
      fail(name, err);
    }
  }
}

// Konsol hatası denetimi (son sayfa gezinmeleri üzerinden)
await cdp.send('Runtime.evaluate', { expression: '1', returnByValue: true });
const consoleErrors = cdp.events.filter((e) => e.method === 'Runtime.exceptionThrown'
  || (e.method === 'Runtime.consoleAPICalled' && e.params?.type === 'error'));
try {
  assert.equal(consoleErrors.length, 0, `tarayıcı konsolunda ${consoleErrors.length} hata: ${consoleErrors.slice(0, 3).map((e) => {
    const d = e.params?.exceptionDetails;
    return JSON.stringify({
      text: d?.text || e.params?.args?.[0]?.value || e.params?.args?.[0]?.description || '',
      desc: d?.exception?.description || d?.exception?.value || '',
      url: d?.url || d?.scriptId || e.params?.stackTrace?.callFrames?.[0]?.url || '',
    });
  }).join(' | ')}`);
  ok('tarayıcı konsolu hatasız');
} catch (err) {
  fail('tarayıcı konsolu hatasız', err);
}

ws.close();
child.kill('SIGKILL');
fs.rmSync(userDir, { recursive: true, force: true });
console.log(`\n${passed} E2E kontrolü geçti${process.exitCode ? ' — bazı kontroller başarısız!' : '.'}`);
setTimeout(() => process.exit(process.exitCode || 0), 100).unref();
