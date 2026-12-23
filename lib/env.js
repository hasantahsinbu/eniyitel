import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Bu dosyanın bulunduğu paket kök dizini (env.js'in config.js'ye bağımlı olmaması için). */
const ENV_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Basit .env yükleyici: mevcut ortam değişkenlerini ezmez. */
export function loadEnv(file = path.join(ENV_ROOT, '.env')) {
  let text;
  try {
    text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  } catch (err) {
    if (err.code !== 'ENOENT') console.warn('[env] .env okunamadı:', err.message);
    return false;
  }
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/.exec(line);
    if (!m) continue;
    let value = m[2].trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1).replace(/\\n/g, '\n');
    }
    if (process.env[m[1]] === undefined) process.env[m[1]] = value;
  }
  return true;
}
