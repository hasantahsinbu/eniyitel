import net from 'node:net';
import crypto from 'node:crypto';

/** CSP dışı güvenlik başlıkları (her yanıta eklenir). */
export function buildCsp({ scriptHashes = [] } = {}) {
  const scriptSrc = ["'self'", ...scriptHashes.map((h) => `'sha256-${h}'`)].join(' ');
  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    // Stil: yalnızca kendi CSS dosyalarımız; satır içi <style> engellenir.
    // style-src-attr: JS ile üretilen genişlik/boyut style özniteliklerine izin verir.
    "style-src 'self'",
    "style-src-elem 'self'",
    "style-src-attr 'unsafe-inline'",
    "font-src 'self' data:",
    "img-src 'self' data: https:",
    "connect-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
    "manifest-src 'self'",
    "media-src 'self'",
  ].join('; ');
}

export function inlineScriptHash(content) {
  return crypto.createHash('sha256').update(String(content ?? ''), 'utf8').digest('base64');
}

/** Sunucu HTML'ine gömülen JSON-LD bloklarının CSP hash'lerini üretir. */
export function extractInlineScriptHashes(html) {
  const hashes = [];
  const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(String(html || '')))) {
    const attrs = m[1] || '';
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const type = /\btype\s*=\s*["']?([^"'\s>]+)/i.exec(attrs)?.[1]?.toLowerCase() || '';
    // Yalnızca sunucunun ürettiği JSON-LD veri bloklarına izin verilir; çalıştırılabilir satır içi script hash'lenmez.
    if (type !== 'application/ld+json') continue;
    hashes.push(inlineScriptHash(m[2]));
  }
  return hashes;
}

export function isProxyTrusted() {
  return ['1', 'true', 'yes', 'on'].includes(String(process.env.TRUST_PROXY ?? '').trim().toLowerCase());
}

export function requestIsSecure(req, siteUrl = process.env.SITE_URL || '') {
  if (req?.socket?.encrypted) return true;
  if (isProxyTrusted()) {
    const proto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    if (proto === 'https') return true;
  }
  return /^https:\/\//i.test(String(siteUrl || '').trim());
}

function normalizeIp(value) {
  let s = String(value || '').trim();
  if (!s) return '';
  if (s.startsWith('[') && s.includes(']')) s = s.slice(1, s.indexOf(']'));
  else if (s.includes('.') && s.includes(':')) {
    const i = s.lastIndexOf(':');
    if (/^\d+$/.test(s.slice(i + 1))) s = s.slice(0, i);
  }
  s = s.replace(/^::ffff:/i, '');
  return net.isIP(s) ? s : '';
}

/** İstemci IP'si: X-Forwarded-For yalnızca TRUST_PROXY açıkken dikkate alınır. */
export function getClientIp(req, { trustProxy = isProxyTrusted() } = {}) {
  const remote = normalizeIp(req?.socket?.remoteAddress || '') || 'anon';
  if (!trustProxy) return remote;
  const forwarded = String(req?.headers?.['x-forwarded-for'] || '');
  for (const part of forwarded.split(',')) {
    const ip = normalizeIp(part);
    if (ip) return ip;
  }
  return remote;
}

export function getSiteUrl(req, { siteUrl = process.env.SITE_URL || '', trustProxy = isProxyTrusted(), port = process.env.PORT || 3000 } = {}) {
  const configured = String(siteUrl || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\//i.test(configured)) return configured;
  let proto = req?.socket?.encrypted ? 'https' : 'http';
  let hostRaw = req?.headers?.host;
  if (trustProxy) {
    const forwardedProto = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    if (forwardedProto === 'https' || forwardedProto === 'http') proto = forwardedProto;
    hostRaw = String(req?.headers?.['x-forwarded-host'] || hostRaw || '');
  }
  const host = String(hostRaw || `localhost:${port}`).split(',')[0].trim().replace(/[^a-zA-Z0-9.\-:\[\]]/g, '') || `localhost:${port}`;
  return `${proto}://${host}`;
}

export function hasJsonContentType(req) {
  const ct = String(req?.headers?.['content-type'] || '').split(';')[0].trim().toLowerCase();
  return ct === 'application/json' || ct.endsWith('+json');
}

function hostOf(value) {
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return '';
  }
}

/** POST isteklerinde Origin / Sec-Fetch-Site ile aynı-kaynak kontrolü (CSRF savunması). */
export function isSameOriginRequest(req, { siteUrl = process.env.SITE_URL || '', trustProxy = isProxyTrusted() } = {}) {
  const secFetch = String(req?.headers?.['sec-fetch-site'] || '').trim().toLowerCase();
  if (secFetch === 'cross-site') return false;

  const origin = String(req?.headers?.origin || '').trim();
  if (!origin) return true;
  if (origin === 'null') return false;
  const originHost = hostOf(origin);
  if (!originHost) return false;

  const allowed = new Set();
  const host = String(req?.headers?.host || '').trim().toLowerCase();
  if (host) allowed.add(host);
  if (trustProxy) {
    const fwdHost = String(req?.headers?.['x-forwarded-host'] || '').split(',')[0].trim().toLowerCase();
    if (fwdHost) allowed.add(fwdHost);
  }
  const configuredHost = hostOf(String(siteUrl || '').trim());
  if (configuredHost) allowed.add(configuredHost);
  return allowed.has(originHost);
}

export function applySecurityHeaders(req, res, { scriptHashes = [] } = {}) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('Content-Security-Policy', buildCsp({ scriptHashes }));
  if (requestIsSecure(req)) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}
