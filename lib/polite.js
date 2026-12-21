import { UA } from './config.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * Nazik HTTP istemcisi:
 * - İstek başlangıçlarını sabit aralıkla sıraya sokar (aynı siteye ani yüklenmeyi önler).
 * - 429 / 403 / 503 yanıtlarında tüm istekleri topluca bekletir (cooldown) ve yeniden dener.
 * - Ağ hatalarında artan bekleme süresiyle tekrar dener; 404 gibi kalıcı hataları hemen fırlatır.
 */
export class PoliteClient {
  constructor({
    minInterval = 500, jitter = 100, retries = 4, cooldownBase = 5000, cooldownMax = 45000,
    timeout = 15000, label = 'site', headers = {}, shouldAbort = null, onRateLimit = null,
  } = {}) {
    this.minInterval = minInterval;
    this.jitter = jitter;
    this.retries = retries;
    this.cooldownBase = cooldownBase;
    this.cooldownMax = cooldownMax;
    this.timeout = timeout;
    this.label = label;
    this.headers = headers;
    this.shouldAbort = shouldAbort; // true dönerse bekleyen istekler hemen vazgeçer (devre kesici)
    this.onRateLimit = onRateLimit; // 429/403/503 alındığında çağrılır
    this.nextSlot = 0;
    this.cooldownUntil = 0;
    this.gate = Promise.resolve();
    this.stats = { requests: 0, rateLimits: 0, errors: 0, skipped: 0 };
  }

  async acquire() {
    const run = async () => {
      for (;;) {
        if (this.shouldAbort && this.shouldAbort()) return;
        const wait = Math.max(this.cooldownUntil, this.nextSlot) - Date.now();
        if (wait > 0) await sleep(Math.min(wait, 250) + 5 + Math.random() * 20);
        else break;
      }
      if (this.shouldAbort && this.shouldAbort()) return;
      this.nextSlot = Date.now() + this.minInterval + Math.random() * this.jitter;
    };
    const p = this.gate.then(run, run);
    this.gate = p.catch(() => {});
    return p;
  }

  abortedError(lastErr) {
    this.stats.skipped++;
    if (lastErr) return lastErr;
    const err = new Error(`${this.label} şu an yanıt vermiyor`);
    err.status = 429;
    err.skipped = true;
    return err;
  }

  async fetchText(url, { timeout } = {}) {
    let lastErr = null;
    for (let attempt = 0; attempt <= this.retries; attempt++) {
      if (this.shouldAbort && this.shouldAbort()) throw this.abortedError(lastErr);
      await this.acquire();
      if (this.shouldAbort && this.shouldAbort()) throw this.abortedError(lastErr);
      this.stats.requests++;
      try {
        const res = await fetch(url, {
          redirect: 'follow',
          signal: AbortSignal.timeout(timeout ?? this.timeout),
          headers: {
            'User-Agent': UA,
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
            'Accept-Language': 'tr-TR,tr;q=0.9,en;q=0.8',
            ...this.headers,
          },
        });
        if (res.status === 429 || res.status === 403 || res.status === 503) {
          this.stats.rateLimits++;
          // Yanıt gövdesini tüketip bağlantıyı serbest bırak
          try { await res.arrayBuffer(); } catch { /* yoksay */ }
          if (this.onRateLimit) this.onRateLimit(res.status);
          const ra = Number(res.headers.get('retry-after'));
          const pause = Number.isFinite(ra) && ra > 0
            ? Math.min(ra * 1000, this.cooldownMax)
            : Math.min(this.cooldownBase * Math.pow(1.8, attempt), this.cooldownMax);
          this.cooldownUntil = Math.max(this.cooldownUntil, Date.now() + pause + Math.random() * 400);
          lastErr = new Error(`${this.label} HTTP ${res.status} (hız sınırı — bekleniyor)`);
          lastErr.status = res.status;
          continue;
        }
        if (!res.ok) {
          const err = new Error(`${this.label} HTTP ${res.status} (${url})`);
          err.status = res.status;
          err.permanent = true;
          throw err;
        }
        return await res.text();
      } catch (err) {
        if (err.permanent) {
          this.stats.errors++;
          throw err;
        }
        lastErr = err;
        if (attempt < this.retries) await sleep(500 + attempt * 700);
      }
    }
    this.stats.errors++;
    throw lastErr || new Error(`${this.label}: istek başarısız (${url})`);
  }
}
