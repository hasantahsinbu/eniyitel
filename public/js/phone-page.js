/* ==========================================================================
   En İyi Tel — paylaşılabilir telefon sayfası (paylaş, canlı güncelle)
   ========================================================================== */
import { $, toast, shareLink } from './util.js';

function initShare() {
  const btn = $('#share-btn');
  if (!btn) return;
  btn.addEventListener('click', () => {
    const url = btn.dataset.shareUrl || location.href;
    const title = btn.dataset.shareTitle ? `${btn.dataset.shareTitle} — En İyi Tel` : document.title;
    shareLink({ url, title, button: btn });
  });
}

function initRefresh() {
  const btn = $('#phone-refresh-btn');
  if (!btn) return;
  const label = btn.querySelector('span');
  const orig = label?.textContent || 'Fiyatı Güncelle';
  btn.addEventListener('click', async () => {
    if (btn.disabled) return;
    const id = btn.dataset.id;
    if (!id) return;
    btn.disabled = true;
    if (label) label.textContent = 'Güncelleniyor…';
    try {
      const res = await fetch('/api/phone/' + encodeURIComponent(id), {
        headers: { Accept: 'application/json' },
        cache: 'no-store',
      });
      if (!res.ok) throw new Error('Sunucu yanıtı: ' + res.status);
      await res.json();
      toast('Güncel fiyat ve özellikler alındı; sayfa yenileniyor…', 1500);
      // Zaman damgalı adres, 5 dakikalık HTML önbelleğini atlayıp taze kaydı gösterir.
      const fresh = new URL(location.href);
      fresh.searchParams.set('guncel', String(Date.now()));
      setTimeout(() => location.replace(fresh.href), 450);
    } catch (err) {
      console.error(err);
      toast('Güncel veri alınamadı. İnternet bağlantını kontrol edip tekrar dene.');
      btn.disabled = false;
      if (label) label.textContent = orig;
    }
  });
}

function init() {
  initShare();
  initRefresh();
  const yearEl = $('#footer-year');
  if (yearEl) yearEl.textContent = String(new Date().getFullYear());
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
