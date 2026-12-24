/**
 * Telefon sayfaları için okunabilir, kalıcı URL yardımcıları.
 * Kanonik biçim: /telefon/{slug}-{id} (ör. /telefon/samsung-galaxy-s25-ultra-14220)
 */
const TR_SLUG_MAP = {
  'İ': 'i', 'I': 'i', 'ı': 'i',
  'Ğ': 'g', 'ğ': 'g',
  'Ü': 'u', 'ü': 'u',
  'Ş': 's', 'ş': 's',
  'Ö': 'o', 'ö': 'o',
  'Ç': 'c', 'ç': 'c',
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

/**
 * /telefon/{slug}-{id} veya /telefon/{id} yolunu çözümler.
 * Dönüş: { id, requestedSlug } ya da null.
 */
export function parsePhonePath(pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(String(pathname || ''));
  } catch {
    return null;
  }
  const m = /^\/telefon\/(?:([a-z0-9-]*)-)?(\d+)\/?$/i.exec(decoded);
  if (!m) return null;
  return { id: m[2], requestedSlug: m[1] || '' };
}
