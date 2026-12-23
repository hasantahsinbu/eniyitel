/* ==========================================================================
   En İyi Tel — sunucu API çağrıları
   ========================================================================== */
import { state } from './state.js';

export async function postAi(path, body) {
  let res;
  try {
    res = await fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error('Sunucuya bağlanılamadı. İnternet bağlantını kontrol edip tekrar dene; normal arama her zaman kullanılabilir.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) {
    const err = new Error(data?.error || 'Yapay zekâ şu an yanıt veremedi. Normal aramayı kullanabilirsin.');
    err.status = res.status;
    err.code = data?.code || null;
    throw err;
  }
  return data;
}

export async function loadDetail(id) {
  if (state.detailCache.has(id)) return state.detailCache.get(id);
  const res = await fetch('/api/phone/' + encodeURIComponent(id), { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('Detay alınamadı (' + res.status + ')');
  const data = await res.json();
  state.detailCache.set(id, data);
  return data;
}

/** Sunucu sağlık/kaynak durumu (küçük ve gizli bilgi içermez). */
export async function fetchHealth() {
  const res = await fetch('/api/health', { headers: { Accept: 'application/json' }, cache: 'no-store' });
  if (!res.ok) throw new Error('Sağlık bilgisi alınamadı (' + res.status + ')');
  return res.json();
}
