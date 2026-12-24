/* ==========================================================================
   En İyi Tel — ortak yardımcılar (DOM seçicileri, biçimlendirme, HTML parçaları)
   ========================================================================== */
export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

// Dengeli profil: 12 kritere eşit pay (%100 / 12 ≈ %8,33). Meta gelene kadar yedek değerler.
const EQUAL_WEIGHT = 100 / 12;
export const EQUAL_WEIGHTS = {
  camera: EQUAL_WEIGHT, battery: EQUAL_WEIGHT, performance: EQUAL_WEIGHT, gaming: EQUAL_WEIGHT,
  display: EQUAL_WEIGHT, charging: EQUAL_WEIGHT, updates: EQUAL_WEIGHT, compact: EQUAL_WEIGHT,
  value: EQUAL_WEIGHT, storage: EQUAL_WEIGHT, water: EQUAL_WEIGHT, audio: EQUAL_WEIGHT,
};

export const esc = (s) =>
  String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const icon = (name, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

export const tl = (n) => {
  if (n == null || !Number.isFinite(Number(n))) return '—';
  return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(Math.round(Number(n))) + ' ₺';
};
export const fmtNum = (n, digits = 0) =>
  n == null || !Number.isFinite(Number(n)) ? '—' : new Intl.NumberFormat('tr-TR', { maximumFractionDigits: digits }).format(Number(n));
export const fmtWeight = (w) => {
  const r = Math.round(w * 100) / 100;
  return Number.isInteger(r) ? String(r) : String(r).replace('.', ',');
};
// type="number" girdileri ondalık ayırıcı olarak nokta bekler
export const weightInputValue = (w) => String(Math.round(Number(w) * 100) / 100);
export const fmtDate = (ts) => {
  if (!ts) return '—';
  try {
    return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
  } catch {
    return '—';
  }
};
export const fmtShortDate = (ts) => {
  if (!ts) return '—';
  try {
    return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
  } catch {
    return '—';
  }
};

export const imgHtml = (src, alt, { eager = false } = {}) => {
  if (!src) return '';
  return `<img src="${esc(src)}" alt="${esc(alt || '')}" width="160" height="190" ${eager ? '' : 'loading="lazy"'} decoding="async" referrerpolicy="no-referrer" onerror="this.onerror=null;this.parentElement.classList.add('img-fallback');this.remove();">`;
};

export function toast(msg, ms = 3200) {
  const el = $('#toast');
  if (!el) {
    if (typeof console !== 'undefined') console.info(msg);
    return;
  }
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(toast._t);
  toast._t = setTimeout(() => el.classList.add('hidden'), ms);
}

export function scrollToEl(el) {
  if (!el) return;
  try {
    el.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch {
    el.scrollIntoView();
  }
}

export const numParam = (v) => {
  const n = Number(String(v ?? '').replace(/[^\d.]/g, ''));
  return Number.isFinite(n) && n > 0 ? n : null;
};

export const sameWeights = (a, b) => {
  const ka = Object.keys(a).filter((k) => a[k] > 0);
  const kb = Object.keys(b).filter((k) => b[k] > 0);
  if (ka.length !== kb.length) return false;
  return ka.every((k) => Math.abs((a[k] || 0) - (b[k] || 0)) < 0.001);
};

/* ------------------------------ telefon sayfası & paylaşım ------------------------------ */
const TR_SLUG_MAP = {
  'İ': 'i', 'I': 'i', 'ı': 'i', 'Ğ': 'g', 'ğ': 'g', 'Ü': 'u', 'ü': 'u',
  'Ş': 's', 'ş': 's', 'Ö': 'o', 'ö': 'o', 'Ç': 'c', 'ç': 'c',
};
export function slugifyPhoneName(name) {
  return String(name || '')
    .replace(/[İIıĞğÜüŞşÖöÇç]/g, (c) => TR_SLUG_MAP[c] || c)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
    .replace(/-+$/g, '');
}
export function phonePath(id, name) {
  const key = String(id ?? '').replace(/[^\d]/g, '');
  const slug = slugifyPhoneName(name);
  return `/telefon/${slug ? slug + '-' : ''}${key}`;
}

/** Web Share API varsa paylaşır, yoksa bağlantıyı panoya kopyalar. */
export async function shareLink({ url, title = 'En İyi Tel', text = '', button = null } = {}) {
  if (!url) return 'failed';
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      await navigator.share({ title, text, url });
      return 'shared';
    } catch (err) {
      if (err?.name === 'AbortError') return 'cancelled';
    }
  }
  let copied = false;
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      copied = true;
    }
  } catch { /* pano izni yoksa aşağıdaki yedek yöntemi dene */ }
  if (!copied) {
    const ta = document.createElement('textarea');
    ta.value = url;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.top = '-1000px';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try { copied = document.execCommand('copy'); } catch { copied = false; }
    ta.remove();
  }
  if (copied) {
    toast('Bağlantı kopyalandı.');
    const span = button?.querySelector?.('span');
    if (button && span) {
      const orig = span.textContent;
      span.textContent = 'Kopyalandı';
      setTimeout(() => { span.textContent = orig; }, 2200);
    }
    return 'copied';
  }
  toast('Bağlantı kopyalanamadı; adres çubuğundaki adresi paylaşabilirsin.');
  return 'failed';
}
