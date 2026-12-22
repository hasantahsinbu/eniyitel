/**
 * Katlanabilir telefon modeli adlarını tanır.
 * Katalogdaki adlandırma çeşitliliğini kapsar:
 *  - Samsung Galaxy Z Fold / Z Flip / Z TriFold
 *  - Google Pixel Fold / Pixel Pro Fold
 *  - Honor Magic V / Magic V Flip
 *  - Huawei Mate X / Mate XT / Mate XTs / nova Flip
 *  - Motorola Razr / Razr Fold
 *  - Xiaomi Mix Fold / Mix Flip / Xiaomi Fold
 *  - Oppo Find N, OnePlus Open, vivo X Fold, Tecno Phantom V Fold/Flip, Infinix Zero Flip, iPhone Duo Fold...
 */
const FOLDABLE_RE = /(?:\bfold\d*\b|\bflip\d*\b|\brazr\b|\btri-?fold\b|\bmagic\s*v\d*\b|\bmate\s+x(?:ts?|s|\d+)\b|\bmix\s+(?:fold|flip)\b|\bfind\s+n\d*\b|\boneplus\s+open\b|\bphantom\s+v\s*(?:fold|flip)\b|\bx\s*fold\d*\b)/i;

export function isFoldableName(name) {
  const n = String(name || '').trim();
  return !!n && FOLDABLE_RE.test(n);
}

/** 'tri' (üçe katlanan), 'flip' (kapaklı) veya 'book' (kitap gibi açılan) */
export function foldableType(name) {
  const n = String(name || '');
  if (/tri-?fold/i.test(n) || /\bmate\s+xts?\b/i.test(n)) return 'tri';
  if (/\bfold/i.test(n)) return 'book';
  if (/\bflip\d*\b|\brazr\b/i.test(n)) return 'flip';
  if (/\bmagic\s*v|\bmate\s+x|\bfind\s+n|\boneplus\s+open\b|\bx\s*fold/i.test(n)) return 'book';
  return 'book';
}
