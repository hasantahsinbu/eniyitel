import fsp from 'node:fs/promises';
import path from 'node:path';

/**
 * Kalıcı JSON yazımı:
 * - Aynı dosyaya yazımlar sıraya alınır (son yazan kazanır, yarım kalan yazım olmaz).
 * - Önce aynı klasörde geçici dosyaya yazılır, fsync ile diske aktarılır, sonra rename edilir.
 * - Hata hâlinde geçici dosya temizlenir; hedef dosya bozulmaz.
 */
const chains = new Map();
let tmpCounter = 0;

export function serializeJson(data, { pretty = false } = {}) {
  const text = JSON.stringify(data, null, pretty ? 2 : 0);
  if (text === undefined) throw new Error('JSON verisi serileştirilemedi');
  return text;
}

export function writeJsonAtomic(file, data, { pretty = false } = {}) {
  const target = path.resolve(file);
  let body;
  try {
    body = serializeJson(data, { pretty });
  } catch (err) {
    return Promise.reject(err);
  }

  const prev = chains.get(target) || Promise.resolve();
  const next = prev.catch(() => {}).then(async () => {
    await fsp.mkdir(path.dirname(target), { recursive: true });
    const tmp = `${target}.${process.pid}.${++tmpCounter}.${Math.random().toString(36).slice(2, 8)}.tmp`;
    let handle = null;
    try {
      handle = await fsp.open(tmp, 'w', 0o600);
      await handle.writeFile(body, 'utf8');
      try { await handle.sync(); } catch { /* bazı dosya sistemlerinde fsync desteklenmeyebilir */ }
      await handle.close();
      handle = null;
      await fsp.rename(tmp, target);
    } catch (err) {
      if (handle) await handle.close().catch(() => {});
      await fsp.unlink(tmp).catch(() => {});
      throw err;
    }
  });

  chains.set(target, next);
  next.finally(() => {
    if (chains.get(target) === next) chains.delete(target);
  }).catch(() => {});
  return next;
}

/** Dosyayı okur; yoksa veya bozuksa geri dönüş değerini döndürür. */
export async function readJsonFile(file, fallback = null, { quiet = false, label = '[json-store]' } = {}) {
  try {
    return JSON.parse(await fsp.readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return fallback;
    if (!quiet) console.error(label, 'okunamadı', file, err.message);
    return fallback;
  }
}

/** Bekleyen tüm atomik yazımların bitmesini bekler (zarif kapanış ve testler için). */
export async function flushJsonWrites() {
  const pending = [...chains.values()];
  if (!pending.length) return;
  await Promise.allSettled(pending);
  if (chains.size) await flushJsonWrites();
}

export function pendingJsonWrites() {
  return chains.size;
}
