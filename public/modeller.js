/* ==========================================================================
   En İyi Tel — Tüm telefon modelleri (2020+) + topluluk anketleri
   ========================================================================== */
(() => {
  'use strict';

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const icon = (name, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  const tl = (n) => {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(Math.round(Number(n))) + ' ₺';
  };
  const fmtNum = (n) => (n == null || !Number.isFinite(Number(n)) ? '—' : new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(Number(n)));
  const TR_MAP = { 'İ': 'i', 'I': 'i', 'ı': 'i', 'Ğ': 'g', 'ğ': 'g', 'Ü': 'u', 'ü': 'u', 'Ş': 's', 'ş': 's', 'Ö': 'o', 'ö': 'o', 'Ç': 'c', 'ç': 'c' };
  const normalize = (s) => String(s || '').replace(/[İIıĞğÜüŞşÖöÇç]/g, (c) => TR_MAP[c] || c).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

  function toast(msg, ms = 3200) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add('hidden'), ms);
  }

  async function shareModelLink(url, title, button) {
    if (!url) return;
    if (typeof navigator.share === 'function') {
      try { await navigator.share({ title, url }); return; }
      catch (err) { if (err?.name === 'AbortError') return; }
    }
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(url); copied = true; }
    } catch { /* pano izni yoksa yedek yöntem */ }
    if (!copied) {
      const ta = document.createElement('textarea');
      ta.value = url; ta.setAttribute('readonly', ''); ta.style.position = 'fixed'; ta.style.top = '-1000px';
      document.body.appendChild(ta); ta.select();
      try { copied = document.execCommand('copy'); } catch { copied = false; }
      ta.remove();
    }
    if (copied) {
      toast('Bağlantı kopyalandı.');
      const span = button?.querySelector('span');
      if (span) { const orig = span.textContent; span.textContent = 'Kopyalandı'; setTimeout(() => { span.textContent = orig; }, 2200); }
    } else {
      toast('Bağlantı kopyalanamadı; adres çubuğundaki adresi paylaşabilirsin.');
    }
  }

  const VOTE_KEY = 'eniyitel_poll_votes_v1';
  function loadVoted() {
    try { return JSON.parse(localStorage.getItem(VOTE_KEY) || '{}') || {}; } catch { return {}; }
  }
  function saveVoted(v) {
    try { localStorage.setItem(VOTE_KEY, JSON.stringify(v)); } catch { /* depolama kapalı olabilir */ }
  }

  const state = {
    models: [],
    filtered: [],
    query: '',
    brand: 'all',
    year: 'all',
    sort: 'newest',
    limit: 48,
    polls: [],
    pollCategories: [],
    pollCat: 'all',
    legendModels: [],
    pollQueries: {},
    voted: loadVoted(),
    pendingPolls: new Set(),
    liveTimer: null,
    modelsSig: null,
    chat: {
      messages: [], history: [], busy: false, pending: null,
      context: null, contextDismissed: false,
    },
    chatAvailable: false,
  };

  const CHAT_WELCOME = 'Merhaba! Telefon modelleri, teknik özellikler, fiyatlar, karşılaştırmalar, marka tarihi ve anket sonuçları hakkında sorabilirsin.';

  /* ------------------------------ başlatma ------------------------------ */
  async function init() {
    bindModelEvents();
    bindPollEvents();
    bindModalEvents();
    bindChatEvents();
    const yearEl = $('#footer-year');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());

    const [modelsData, pollsData, aiStatus] = await Promise.all([
      fetchAllModels('/api/models'),
      fetchJson('/api/polls'),
      fetchJson('/api/ai/status'),
    ]);
    initAiChat(aiStatus);
    refreshChatContext();

    if (modelsData && Array.isArray(modelsData.models)) {
      applyModelsPayload(modelsData, { fromLive: false });
    } else {
      $('#model-count').textContent = 'Modeller yüklenemedi.';
      $('#model-grid').innerHTML = `<div class="empty" style="grid-column:1/-1"><h2>Model listesi yüklenemedi</h2><p>Sunucuya ulaşılamadı. Sayfayı yenilemeyi dene.</p></div>`;
    }

    if (pollsData && Array.isArray(pollsData.polls)) {
      state.polls = pollsData.polls;
      state.pollCategories = pollsData.categories || [{ key: 'all', name: 'Tümü' }];
      // Eski sabit seçenekli oylardan kalan yerel kayıtları temizle (artık model:... biçimi kullanılıyor)
      let cleaned = false;
      for (const p of state.polls) {
        if (p.search && state.voted[p.id] && !String(state.voted[p.id]).startsWith('model:')) {
          delete state.voted[p.id];
          cleaned = true;
        }
      }
      if (cleaned) saveVoted(state.voted);
      const searchPolls = state.polls.filter((p) => p.search);
      if (searchPolls.length) {
        const minSince = Math.min(...searchPolls.map((p) => Number(p.searchSince) || 2010));
        const allData = await fetchAllModels(`/api/models?since=${minSince}`);
        state.legendModels = allData && Array.isArray(allData.models) ? allData.models : state.models;
      }
      setupPollFilters();
      applyPollFilters();
    } else {
      $('#poll-count').textContent = 'Anketler yüklenemedi.';
      $('#poll-grid').innerHTML = `<div class="empty" style="grid-column:1/-1"><h2>Anketler yüklenemedi</h2><p>Sunucuya ulaşılamadı. Sayfayı yenilemeyi dene.</p></div>`;
    }
  }

  async function fetchJson(url, options) {
    try {
      const res = await fetch(url, options);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return await res.json();
    } catch (err) {
      console.error('[modeller]', url, err.message);
      return null;
    }
  }

  /** /api/models sayfalamasını takip edip tüm modelleri toplar (sayfa başına 200 kayıt). */
  async function fetchAllModels(params = '') {
    const sep = params.includes('?') ? '&' : '?';
    let offset = 0;
    let combined = null;
    for (let page = 0; page < 30; page++) {
      const data = await fetchJson(`${params}${sep}limit=200&offset=${offset}`);
      if (!data || !Array.isArray(data.models)) return combined;
      if (!combined) combined = { ...data, models: [] };
      else combined.live = data.live || combined.live;
      combined.models = combined.models.concat(data.models);
      combined.total = data.total ?? combined.models.length;
      combined.hasMore = !!data.hasMore;
      if (!data.hasMore) break;
      offset = Number(data.nextOffset) || offset + data.models.length;
    }
    combined.count = combined.models.length;
    return combined;
  }

  function modelsSignature(models) {
    const head = models.slice(0, 4).map((m) => `${m.id}:${m.name}:${m.price ?? ''}`).join(',');
    const tail = models.length ? `${models[models.length - 1].id}:${models[models.length - 1].name}` : '';
    return `${models.length}|${head}|${tail}`;
  }

  function applyModelsPayload(data, { fromLive = false } = {}) {
    if (!data || !Array.isArray(data.models)) return false;
    const sig = modelsSignature(data.models);
    const unchanged = sig === state.modelsSig;
    updateLiveStatus(data.live);
    scheduleLivePoll(data.live);
    // Canlı güncellemede katalog içeriği aynıysa kartları gereksiz yere yeniden çizme
    if (fromLive && unchanged) return true;
    state.modelsSig = sig;
    state.models = data.models;
    setupModelFilters();
    if (state.brand !== 'all' && !state.models.some((m) => m.maker === state.brand)) state.brand = 'all';
    if (state.year !== 'all' && !state.models.some((m) => String(m.announcedYear) === String(state.year))) state.year = 'all';
    applyModelFilters({ resetLimit: !fromLive });
    return true;
  }

  function updateLiveStatus(live) {
    const status = $('#model-live-status');
    if (!status) return;
    const refreshing = !!live?.refreshing;
    status.classList.toggle('refreshing', refreshing);
    if (refreshing) {
      status.innerHTML = `<span class="pulse"></span> Canlı GSMArena verileri güncelleniyor…`;
    } else if (live?.lastRefreshDoneAt || live?.lastRefreshStartedAt) {
      const ts = live.lastRefreshDoneAt || live.lastRefreshStartedAt;
      let time = '';
      try {
        time = new Intl.DateTimeFormat('tr-TR', { hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
      } catch { time = ''; }
      status.innerHTML = `${icon('globe')} Canlı veri${time ? ` · son güncelleme ${time}` : ''}`;
    } else {
      status.innerHTML = `${icon('globe')} Canlı katalog`;
    }
  }

  function scheduleLivePoll(live) {
    if (!live?.refreshing) {
      if (state.liveTimer) { clearTimeout(state.liveTimer); state.liveTimer = null; }
      return;
    }
    if (state.liveTimer) return;
    state.liveTimer = setTimeout(async () => {
      state.liveTimer = null;
      const data = await fetchAllModels('/api/models');
      if (data) applyModelsPayload(data, { fromLive: true });
      await refreshSearchModels();
      scheduleLivePoll(data?.live || { refreshing: false });
    }, 3500);
  }

  async function refreshSearchModels() {
    const searchPolls = state.polls.filter((p) => p.search);
    if (!searchPolls.length) return;
    const minSince = Math.min(...searchPolls.map((p) => Number(p.searchSince) || 2010));
    const data = await fetchAllModels(`/api/models?since=${minSince}`);
    if (!data || !Array.isArray(data.models)) return;
    state.legendModels = data.models;
    // Açık arama kutuları varsa sonuç listelerini canlı katalogla tazele
    document.querySelectorAll('[data-poll-search]').forEach((input) => {
      if (!input.value) return;
      const poll = state.polls.find((p) => p.id === input.dataset.pollSearch);
      const box = document.querySelector(`[data-poll-results="${input.dataset.pollSearch}"]`);
      if (poll && box) box.innerHTML = searchResultsHtml(poll, input.value);
    });
  }

  /* ------------------------------ modeller: filtreler ------------------------------ */
  function setupModelFilters() {
    const totalEl = $('#model-stat-total');
    const brandStatEl = $('#model-stat-brands');
    const brandCounts = new Map();
    const yearCounts = new Map();
    for (const m of state.models) {
      brandCounts.set(m.maker, { name: m.makerName || m.maker, count: 0 });
      brandCounts.get(m.maker).count++;
      yearCounts.set(m.announcedYear, (yearCounts.get(m.announcedYear) || 0) + 1);
    }
    if (totalEl) totalEl.textContent = fmtNum(state.models.length);
    if (brandStatEl) brandStatEl.textContent = fmtNum(brandCounts.size);
    const pill = $('#nav-model-count');
    if (pill) pill.textContent = `${fmtNum(state.models.length)} model`;

    const brandSel = $('#model-brand');
    if (brandSel) {
      const brands = [...brandCounts.entries()].sort((a, b) => b[1].count - a[1].count || a[1].name.localeCompare(b[1].name, 'tr'));
      brandSel.innerHTML = `<option value="all">Tüm markalar (${state.models.length})</option>` +
        brands.map(([slug, b]) => `<option value="${esc(slug)}">${esc(b.name)} (${b.count})</option>`).join('');
    }

    const yearsWrap = $('#model-years');
    if (yearsWrap) {
      const years = [...yearCounts.entries()].sort((a, b) => b[0] - a[0]);
      state.years = years;
      yearsWrap.innerHTML = `<button type="button" class="chip myth-cat-chip active" data-year="all" aria-pressed="true"><span>Tüm yıllar</span><span class="chip-count">${state.models.length}</span></button>` +
        years.map(([y, n]) => `<button type="button" class="chip myth-cat-chip" data-year="${y}" aria-pressed="false"><span>${y}</span><span class="chip-count">${n}</span></button>`).join('');
    }
  }

  function modelHaystack(m) {
    return normalize([
      m.name, m.shortName, ...(Array.isArray(m.aliases) ? m.aliases : []),
      m.makerName, m.maker, m.announced, m.announcedYear, m.chipset, m.foldable ? 'katlanabilir foldable fold flip' : '',
      m.batteryMah ? `${m.batteryMah} mah` : '', m.hasSpecs ? 'özellikli' : '', m.price ? 'fiyatlı' : '',
    ].join(' '));
  }

  function applyModelFilters({ resetLimit = true } = {}) {
    const words = normalize(state.query).split(/\s+/).filter(Boolean);
    const list = state.models.filter((m) => {
      if (state.brand !== 'all' && m.maker !== state.brand) return false;
      if (state.year !== 'all' && String(m.announcedYear) !== String(state.year)) return false;
      if (words.length) {
        const hay = modelHaystack(m);
        if (!words.every((w) => hay.includes(w))) return false;
      }
      return true;
    });

    list.sort((a, b) => {
      switch (state.sort) {
        case 'oldest': return (a.announcedTs || 0) - (b.announcedTs || 0) || a.name.localeCompare(b.name, 'tr');
        case 'price-asc': return (a.price ?? Infinity) - (b.price ?? Infinity) || a.name.localeCompare(b.name, 'tr');
        case 'price-desc': return (b.price ?? -Infinity) - (a.price ?? -Infinity) || a.name.localeCompare(b.name, 'tr');
        case 'name': return a.name.localeCompare(b.name, 'tr');
        default: return (b.announcedTs || 0) - (a.announcedTs || 0) || a.name.localeCompare(b.name, 'tr');
      }
    });

    state.filtered = list;
    if (resetLimit) state.limit = 48;
    renderModels();
    syncModelControls();
  }

  function syncModelControls() {
    const clear = $('#model-clear');
    if (clear) clear.classList.toggle('hidden', !state.query);
    const yearsWrap = $('#model-years');
    if (yearsWrap) {
      $$('[data-year]', yearsWrap).forEach((btn) => {
        const on = btn.dataset.year === String(state.year);
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', String(on));
      });
    }
    const brandSel = $('#model-brand');
    if (brandSel) brandSel.value = state.brand;
    const sortSel = $('#model-sort');
    if (sortSel) sortSel.value = state.sort;
  }

  function watchButton(item, variant = 'icon') {
    const api = window.EnIyiTelWatch;
    if (api && typeof api.buildWatchButton === 'function') return api.buildWatchButton(item, { variant });
    const attrs = [
      'data-action="watch"',
      `data-id="${esc(String(item.id || '').replace(/[^\d]/g, ''))}"`,
      `data-name="${esc(item.name || '')}"`,
      `data-maker="${esc(item.makerName || '')}"`,
      `data-image="${esc(item.image || '')}"`,
      `data-path="${esc(item.path || '')}"`,
      item.price ? `data-price="${esc(item.price)}"` : '',
      item.offerCount ? `data-offer-count="${esc(item.offerCount)}"` : '',
    ].filter(Boolean).join(' ');
    if (variant === 'icon') {
      return `<button type="button" class="icon-btn btn-watch" ${attrs} title="İzlemeye ekle" aria-label="${esc(item.name || 'Telefon')} · İzlemeye ekle" aria-pressed="false">${icon('watch')}</button>`;
    }
    return `<button type="button" class="btn-ghost btn-sm btn-watch" ${attrs} aria-pressed="false">${icon('watch')} <span data-watch-label>İzlemeye Ekle</span></button>`;
  }

  function modelCard(m) {
    const chips = [];
    if (m.chipset) chips.push(m.chipset);
    if (m.displayIn) chips.push(`${String(m.displayIn).replace('.', ',')}″ ekran`);
    if (m.batteryMah) chips.push(`${fmtNum(m.batteryMah)} mAh`);
    if (m.foldable && m.foldableType) {
      const typeLabel = { book: 'Kitap gibi', flip: 'Kapaklı', tri: 'TriFold' }[m.foldableType] || 'Katlanabilir';
      chips.push(typeLabel);
    }
    const buyUrl = m.priceUrl || `https://www.akakce.com/arama/?q=${encodeURIComponent(m.name)}`;
    const pageHref = m.path || `/telefon/${encodeURIComponent(m.id)}`;
    const img = m.image
      ? `<img src="${esc(m.image)}" alt="${esc(m.name)}" width="160" height="190" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
      : `<div class="placeholder">${icon('display')}</div>`;
    const priceHtml = m.price
      ? `<b>${tl(m.price)}</b><small>Akakçe en düşük${m.offerCount ? ` · ${fmtNum(m.offerCount)} teklif` : ''}</small>`
      : `<span class="model-no-price">Fiyat önbellekte yok</span><small>Akakçe'de arayabilirsin</small>`;

    return `<article class="model-card" data-id="${esc(m.id)}">
      <div class="model-media">${img}</div>
      <div class="model-info">
        <div class="model-meta">
          <span class="brand-tag">${esc(m.makerName || m.maker)}</span>
          <span class="model-year">${esc(m.announced || m.announcedYear || '')}</span>
          ${m.foldable ? `<span class="model-badge foldable">${icon('display')} Katlanabilir</span>` : ''}
        </div>
        <h3 class="model-name"><a href="${esc(pageHref)}">${esc(m.name)}</a></h3>
        ${chips.length ? `<div class="model-specs">${chips.slice(0, 4).map((c) => `<span class="mini-chip">${esc(c)}</span>`).join('')}</div>` : ''}
        <div class="model-foot">
          <div class="model-price">${priceHtml}</div>
          <div class="model-actions">
            <button type="button" class="btn-ghost btn-sm" data-action="model-detail" data-id="${esc(m.id)}">${icon('info')} Detay</button>
            ${watchButton({ id: m.id, name: m.name, makerName: m.makerName || m.maker, image: m.image, path: pageHref, price: m.price, offerCount: m.offerCount }, 'icon')}
            <a class="icon-btn" href="${esc(pageHref)}" title="Telefon sayfasını aç" aria-label="${esc(m.name)} telefon sayfasını aç">${icon('arrow')}</a>
            <a class="icon-btn" href="${esc(buyUrl)}" target="_blank" rel="noopener" title="Akakçe'de fiyat ara" aria-label="${esc(m.name)} için Akakçe'de ara">${icon('external')}</a>
          </div>
        </div>
      </div>
    </article>`;
  }

  function renderModels() {
    const grid = $('#model-grid');
    const count = $('#model-count');
    const empty = $('#model-empty');
    const moreWrap = $('#model-more-wrap');
    const moreBtn = $('#model-more');
    if (!grid) return;

    const total = state.models.length;
    const shown = state.filtered.slice(0, state.limit);
    if (count) {
      count.textContent = state.filtered.length === total
        ? `${fmtNum(total)} model gösteriliyor`
        : `${fmtNum(state.filtered.length)} / ${fmtNum(total)} model gösteriliyor`;
    }
    if (!state.filtered.length) {
      grid.innerHTML = '';
      grid.classList.add('hidden');
      empty?.classList.remove('hidden');
      moreWrap?.classList.add('hidden');
      return;
    }
    empty?.classList.add('hidden');
    grid.classList.remove('hidden');
    grid.innerHTML = shown.map(modelCard).join('');
    const rest = state.filtered.length - shown.length;
    if (moreWrap && moreBtn) {
      moreWrap.classList.toggle('hidden', rest <= 0);
      if (rest > 0) moreBtn.textContent = `Daha fazla model göster (${fmtNum(rest)} model daha)`;
    }
  }

  function bindModelEvents() {
    const search = $('#model-search');
    const clear = $('#model-clear');
    if (search) {
      search.addEventListener('input', () => { state.query = search.value; applyModelFilters(); });
      search.addEventListener('keydown', (e) => {
        if (e.key === 'Escape' && search.value) { search.value = ''; state.query = ''; applyModelFilters(); }
      });
    }
    if (clear) {
      clear.addEventListener('click', () => {
        if (search) { search.value = ''; search.focus(); }
        state.query = '';
        applyModelFilters();
      });
    }
    $('#model-brand')?.addEventListener('change', (e) => { state.brand = e.target.value; applyModelFilters(); });
    $('#model-sort')?.addEventListener('change', (e) => { state.sort = e.target.value; applyModelFilters(); });
    $('#model-years')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-year]');
      if (!btn) return;
      state.year = btn.dataset.year;
      applyModelFilters();
    });
    $('#model-reset')?.addEventListener('click', () => {
      state.query = ''; state.brand = 'all'; state.year = 'all'; state.sort = 'newest';
      if (search) search.value = '';
      applyModelFilters();
    });
    $('#model-more')?.addEventListener('click', () => {
      state.limit += 48;
      renderModels();
    });
    $('#model-grid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-action="model-detail"]');
      if (btn) openModelDetail(btn.dataset.id);
    });
    $('#model-live-refresh')?.addEventListener('click', async () => {
      toast('Canlı GSMArena verileri yenileniyor…');
      const data = await fetchAllModels('/api/models?refresh=1');
      if (data) applyModelsPayload(data, { fromLive: true });
      await refreshSearchModels();
      scheduleLivePoll(data?.live || { refreshing: false });
    });
  }

  /* ------------------------------ model detay modalı ------------------------------ */
  const SPEC_LABELS = {
    Technology: 'Teknoloji', Speed: 'Hız', Announced: 'Duyuruldu', Status: 'Durum', Dimensions: 'Boyutlar',
    Weight: 'Ağırlık', Build: 'Yapı', SIM: 'SIM', Type: 'Tür', Size: 'Boyut', Resolution: 'Çözünürlük',
    Protection: 'Koruma', OS: 'İşletim sistemi', Chipset: 'Yonga seti', CPU: 'İşlemci (CPU)', GPU: 'Grafik (GPU)',
    'Card slot': 'Kart yuvası', Internal: 'Dahili depolama', Features: 'Özellikler', Video: 'Video',
    Loudspeaker: 'Hoparlör', '3.5mm jack': '3.5 mm giriş', WLAN: 'Wi-Fi', Bluetooth: 'Bluetooth',
    Positioning: 'Konumlandırma', NFC: 'NFC', Radio: 'FM radyo', USB: 'USB', Sensors: 'Sensörler',
    Charging: 'Şarj', Colors: 'Renkler', Price: 'Çıkış fiyatı', Display: 'Ekran', Battery: 'Batarya',
  };
  const trLabel = (l) => SPEC_LABELS[l] || l;

  function openModal(id) {
    if (window.EnIyiTelModal) window.EnIyiTelModal.openModal(id);
  }
  function closeModal(m) {
    if (window.EnIyiTelModal && m) window.EnIyiTelModal.closeModal(m);
  }
  function bindModalEvents() {
    document.addEventListener('click', (e) => {
      const closeEl = e.target.closest('[data-close]');
      if (closeEl) { closeModal(closeEl.closest('.modal')); return; }
      const shareEl = e.target.closest('[data-action="model-share"]');
      if (shareEl) {
        shareModelLink(shareEl.dataset.shareUrl || location.href,
          shareEl.dataset.shareTitle ? `${shareEl.dataset.shareTitle} · En İyi Tel` : document.title, shareEl);
      }
    });
  }

  async function openModelDetail(id) {
    id = String(id);
    const m = state.models.find((x) => x.id === id);
    const body = $('#model-body');
    if (!body) return;
    body.innerHTML = `<div class="dm-loading"><div class="sk" style="height:220px;width:100%"></div><div class="sk" style="height:14px;width:64%"></div><div class="sk" style="height:14px;width:42%"></div></div>`;
    openModal('model-modal');
    const detail = await fetchJson('/api/phone/' + encodeURIComponent(id));
    if (detail) body.innerHTML = renderModelModal(detail, m);
    else body.innerHTML = renderModelFallback(m || { id, name: 'Telefon' });
  }

  function renderModelFallback(m) {
    const buyUrl = m.priceUrl || `https://www.akakce.com/arama/?q=${encodeURIComponent(m.name)}`;
    const pageHref = m.path || `/telefon/${encodeURIComponent(m.id)}`;
    return `<div class="dm-head">
      <div class="dm-media">${m.image ? `<img src="${esc(m.image)}" alt="${esc(m.name)}" width="160" height="190" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : `<div class="placeholder">${icon('display')}</div>`}</div>
      <div class="dm-info">
        <div class="dm-brand">${esc([m.makerName, m.announced || m.announcedYear].filter(Boolean).join(' · '))}</div>
        <h3 class="dm-name" id="model-title">${esc(m.name)}</h3>
        <div class="dm-actions">
          <a class="btn-primary btn-sm" href="${esc(buyUrl)}" target="_blank" rel="noopener">${icon('external')} Akakçe'de Ara</a>
          ${m.url ? `<a class="btn-ghost btn-sm" href="${esc(m.url)}" target="_blank" rel="noopener">${icon('globe')} GSMArena'da İncele</a>` : ''}
          <a class="btn-ghost btn-sm" href="${esc(pageHref)}">${icon('arrow')} Telefon Sayfası</a>
          ${watchButton({ id: m.id, name: m.name, makerName: m.makerName || m.maker, image: m.image, path: pageHref, price: m.price, offerCount: m.offerCount }, 'ghost')}
        </div>
      </div>
    </div>
    <div class="dm-section"><h4>Teknik özellikler</h4><p style="margin:0;color:var(--muted);font-size:.88rem;line-height:1.65">Bu modelin ayrıntılı teknik özellikleri henüz önbellekte yok. Tam özellikler için GSMArena sayfasına bakabilirsin.</p></div>`;
  }

  function renderModelModal(d, m) {
    const f = d.features || {};
    const p = d.price || {};
    const name = d.name || m?.name || 'Telefon';
    const img = d.image || m?.image;
    const pageHref = d.path || m?.path || `/telefon/${encodeURIComponent(d.id || m?.id || '')}`;
    const akakceUrl = p.cheapest?.url || `https://www.akakce.com/arama/?q=${encodeURIComponent(name)}`;
    const highlights = [];
    if (f.chipset?.label) highlights.push({ icon: 'chip', label: 'İşlemci', value: f.chipset.label });
    if (f.display?.chip) highlights.push({ icon: 'display', label: 'Ekran', value: f.display.chip });
    if (f.battery?.summary) highlights.push({ icon: 'battery', label: 'Batarya', value: f.battery.summary });
    if (f.camera?.summary) highlights.push({ icon: 'camera', label: 'Kamera', value: f.camera.summary });
    if (f.software?.summary) highlights.push({ icon: 'refresh', label: 'Yazılım', value: f.software.summary });
    if (f.water?.ip) highlights.push({ icon: 'shield', label: 'Dayanıklılık', value: f.water.ip + (f.water.milStd ? ' + MIL-STD' : '') });

    const pills = [];
    if (m?.foldable) pills.push(m.foldableType === 'flip' ? 'Kapaklı (Flip)' : m.foldableType === 'tri' ? 'Üçe katlanan' : 'Katlanabilir (Fold)');
    if (f.has5g) pills.push('5G');
    if (f.hasNfc) pills.push('NFC');
    if (f.audio?.stereo) pills.push('Stereo hoparlör');
    if (f.audio?.hasJack) pills.push('3.5 mm giriş');
    if (f.memory?.expandable) pills.push('microSD');
    if (f.water?.ip) pills.push(f.water.ip);

    let html = `<div class="dm-head">
      <div class="dm-media">${img ? `<img src="${esc(img)}" alt="${esc(name)}" width="160" height="190" loading="lazy" decoding="async" referrerpolicy="no-referrer">` : `<div class="placeholder">${icon('display')}</div>`}</div>
      <div class="dm-info">
        <div class="dm-brand">${esc([d.makerName || m?.makerName, d.announced || m?.announced].filter(Boolean).join(' · '))}</div>
        <h3 class="dm-name" id="model-title">${esc(name)}</h3>
        <div class="dm-price-row">
          <span class="dm-price">${p.bestPrice ? tl(p.bestPrice) : 'Fiyat önbellekte yok'}</span>
          ${p.bestPrice ? `<span class="price-note"><span class="store-dot"></span>${esc([p.storageGB ? `${p.storageGB} GB` : null, p.offerCount ? `${p.offerCount} satıcı teklifi` : null, 'Akakçe en düşük'].filter(Boolean).join(' · '))}</span>` : ''}
        </div>
        <div class="dm-actions">
          <a class="btn-primary btn-sm" href="${esc(akakceUrl)}" target="_blank" rel="noopener">${icon('external')} Akakçe'de Fiyatları Gör</a>
          ${d.url || m?.url ? `<a class="btn-ghost btn-sm" href="${esc(d.url || m.url)}" target="_blank" rel="noopener">${icon('globe')} GSMArena'da İncele</a>` : ''}
          <a class="btn-ghost btn-sm" href="${esc(pageHref)}">${icon('arrow')} Telefon Sayfası</a>
          <button type="button" class="btn-ghost btn-sm" data-action="model-share" data-share-url="${esc(location.origin + pageHref)}" data-share-title="${esc(name)}">${icon('share')} <span>Paylaş</span></button>
          ${watchButton({ id: d.id || m?.id, name, makerName: d.makerName || m?.makerName, image: d.image || m?.image, path: pageHref, price: p.bestPrice ?? null, offerCount: p.offerCount ?? 0 }, 'ghost')}
        </div>
        ${pills.length ? `<div class="dm-pills">${pills.map((x) => `<span class="mini-chip">${esc(x)}</span>`).join('')}</div>` : ''}
      </div>
    </div>`;

    if (highlights.length) {
      html += `<div class="dm-section">
        <h4>Öne çıkan özellikler</h4>
        <div class="highlights" style="grid-template-columns:repeat(auto-fill,minmax(190px,1fr))">
          ${highlights.map((h) => `<div class="hl"><div class="hl-top">${icon(h.icon)}<span>${esc(h.label)}</span></div><b>${esc(h.value)}</b></div>`).join('')}
        </div>
      </div>`;
    }

    const sections = d.specs?.sections || {};
    const groupDefs = [
      ['Ekran', ['Display']],
      ['Performans', ['Platform']],
      ['Arka kamera', ['Main Camera']],
      ['Ön kamera', ['Selfie camera']],
      ['Batarya', ['Battery']],
      ['Bellek', ['Memory']],
      ['Gövde & tasarım', ['Body']],
      ['Bağlantı', ['Comms', 'Network']],
      ['Ses', ['Sound']],
      ['Özellikler', ['Features']],
      ['Genel', ['Launch', 'Misc']],
    ];
    const groups = [];
    for (const [title, secs] of groupDefs) {
      const rows = [];
      for (const sec of secs) {
        if (!sections[sec]) continue;
        for (const [label, value] of Object.entries(sections[sec])) {
          if (!value || String(value).trim() === '-' || /^sar/i.test(label) || /bands/i.test(label)) continue;
          rows.push([trLabel(label), String(value)]);
        }
      }
      if (rows.length) groups.push([title, rows]);
    }
    if (groups.length) {
      html += `<div class="dm-section">
        <h4>Teknik özellikler <span style="text-transform:none;letter-spacing:0;font-weight:600">(GSMArena)</span></h4>
        <details class="model-spec-details">
          <summary>Özellik tablosunu aç ${icon('chevron')}</summary>
          ${groups.map(([title, rows]) => `<div class="spec-group"><h5>${esc(title)}</h5><table class="spec-table">${rows.map(([l, v]) => `<tr><td>${esc(l)}</td><td>${esc(v.replace(/\s*\|\s*/g, ' · '))}</td></tr>`).join('')}</table></div>`).join('')}
        </details>
      </div>`;
    } else {
      html += `<div class="dm-section"><h4>Teknik özellikler</h4><p style="margin:0;color:var(--muted);font-size:.88rem;line-height:1.65">Bu modelin ayrıntılı teknik özellik tablosu henüz önbellekte yok; GSMArena bağlantısından inceleyebilirsin.</p></div>`;
    }

    html += `<p style="margin:18px 0 0;color:var(--dim);font-size:.76rem;line-height:1.5">Kaynaklar: GSMArena (teknik özellikler) ve Akakçe (fiyatlar). Fiyatlar bilgilendirme amaçlıdır.</p>`;
    return html;
  }

  /* ------------------------------ anketler ------------------------------ */
  function setupPollFilters() {
    const totalEl = $('#poll-stat-total');
    if (totalEl) totalEl.textContent = fmtNum(state.polls.length);
    const catsWrap = $('#poll-cats');
    if (!catsWrap) return;
    const counts = {};
    for (const c of state.pollCategories) counts[c.key] = c.key === 'all' ? state.polls.length : state.polls.filter((p) => p.category === c.key).length;
    catsWrap.innerHTML = state.pollCategories
      .filter((c) => c.key === 'all' || counts[c.key] > 0)
      .map((c) => `<button type="button" class="chip myth-cat-chip ${c.key === 'all' ? 'active' : ''}" data-poll-cat="${esc(c.key)}" aria-pressed="${c.key === 'all'}">
        <span>${esc(c.name)}</span><span class="chip-count">${counts[c.key]}</span>
      </button>`).join('');
  }

  const POLL_ICONS = {
    genel: 'star', efsane: 'star', kamera: 'camera', performans: 'chip', pil: 'battery',
    katlanabilir: 'display', 'fiyat-performans': 'tag', tasarim: 'star', marka: 'star', duello: 'trophy',
  };
  const searchKey = (s) => normalize(s)
    .replace(/\biii\b/g, '3').replace(/\bii\b/g, '2')
    .replace(/\biv\b/g, '4').replace(/\bvi\b/g, '6');

  function pollOptionHtml(poll, o) {
    const total = poll.totalVotes || 0;
    const pct = total > 0 ? Math.round((o.votes / total) * 100) : 0;
    const votedId = state.voted[poll.id];
    const isVoted = votedId === o.id;
    const disabled = state.pendingPolls.has(poll.id) ? 'disabled' : '';
    return `<button type="button" class="poll-option ${isVoted ? 'voted' : ''}" data-poll="${esc(poll.id)}" data-option="${esc(o.id)}" aria-pressed="${isVoted}" ${disabled}>
      <span class="poll-option-top">
        <span class="poll-option-label">${isVoted ? icon('check') : ''}${esc(o.label)}</span>
        <span class="poll-option-pct">${total > 0 ? `%${pct}` : '—'}</span>
      </span>
      <span class="poll-bar" aria-hidden="true"><i style="width:${total > 0 ? pct : 0}%"></i></span>
      <span class="poll-option-votes">${total > 0 ? `${fmtNum(o.votes)} oy` : 'Henüz oy yok'}</span>
    </button>`;
  }

  function pollSearchHint(poll) {
    if (poll.searchHint) return poll.searchHint;
    if (poll.searchFilter === 'foldable') return 'Sadece katlanabilir modellerde ara: en az 2 harf yaz; örneğin “Z Fold”, “Razr”, “Magic V”...';
    return '2020 ve sonrası telefonlarda ara: en az 2 harf yaz; örneğin “iPhone 18”, “Galaxy S26”, “Redmi Note”...';
  }

  function searchLegendModels(poll, query) {
    const q = searchKey(query);
    const words = q.split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    const since = Number(poll.searchSince) || 2020;
    const list = state.legendModels.filter((m) => {
      if ((m.announcedYear || 0) < since) return false;
      if (poll.searchFilter === 'foldable' && !m.foldable) return false;
      const hay = searchKey([m.name, m.shortName, ...(Array.isArray(m.aliases) ? m.aliases : []), m.makerName, m.announcedYear, m.chipset].filter(Boolean).join(' '));
      const compact = hay.replace(/ /g, '');
      return words.every((w) => hay.includes(w) || compact.includes(w));
    });
    list.sort((a, b) => (b.announcedTs || 0) - (a.announcedTs || 0) || a.name.localeCompare(b.name, 'tr'));
    return list.slice(0, 16);
  }

  function searchResultsHtml(poll, query) {
    const raw = String(query || '').trim();
    if (searchKey(raw).length < 2) {
      return `<p class="poll-search-hint">${icon('search')} ${esc(pollSearchHint(poll))}</p>`;
    }
    const found = searchLegendModels(poll, raw);
    if (!found.length) {
      return `<p class="poll-search-hint">${icon('warn')} “${esc(raw)}” için ${poll.searchFilter === 'foldable' ? 'katlanabilir ' : ''}model bulunamadı. Farklı bir isim dene.</p>`;
    }
    return `<div class="poll-search-head">${found.length} sonuç${found.length >= 16 ? ' (ilk 16)' : ''} · seçmek için tıkla</div>` +
      found.map((m) => `<button type="button" class="poll-search-item" data-poll="${esc(poll.id)}" data-option="model:${esc(m.id)}">
        <span class="poll-search-name">${esc(m.name)}</span>
        <span class="poll-search-meta">${esc([m.makerName, m.announcedYear, m.foldable ? 'Katlanabilir' : null].filter(Boolean).join(' · '))}</span>
      </button>`).join('');
  }

  function votedLabelFor(poll) {
    const votedId = state.voted[poll.id];
    if (!votedId) return null;
    return poll.options?.find((o) => o.id === votedId)?.label
      || state.legendModels.find((m) => 'model:' + m.id === votedId)?.name
      || null;
  }

  function renderOpenPollResults(poll) {
    const options = poll.options || [];
    if (!options.length) {
      const msg = poll.category === 'efsane'
        ? 'Henüz oy yok. İlk efsane telefonu sen seç!'
        : 'Henüz oy yok. Yukarıdan model arayıp ilk oyu sen ver!';
      return `<p class="poll-open-empty">${icon('star')} ${msg}</p>`;
    }
    return `<div class="poll-options" role="group" aria-label="${esc(poll.question)}">${options.map((o) => pollOptionHtml(poll, o)).join('')}</div>`;
  }

  function pollCardHtml(poll) {
    const cat = state.pollCategories.find((c) => c.key === poll.category);
    const total = poll.totalVotes || 0;
    const votedLabel = votedLabelFor(poll);
    if (poll.search) {
      const q = state.pollQueries[poll.id] || '';
      const placeholder = poll.searchPlaceholder || (poll.searchFilter === 'foldable'
        ? 'Katlanabilir ara: Galaxy Z Fold, Razr, Magic V...'
        : 'Telefon ara: iPhone 18, Galaxy S26, Redmi Note...');
      const resultsTitle = poll.category === 'efsane' ? 'Şu ana kadar oy alan efsaneler' : 'Şu ana kadar oy alan modeller';
      return `<article class="poll-card poll-card-search${poll.featured ? ' poll-card-wide' : ''}" data-poll-id="${esc(poll.id)}" data-cat="${esc(poll.category)}">
        <div class="poll-head">
          <span class="poll-cat">${icon(POLL_ICONS[poll.category] || 'star')}${esc(cat?.name || poll.category)}</span>
          <span class="poll-total">${total > 0 ? `${fmtNum(total)} oy` : 'İlk oyu sen ver'}</span>
        </div>
        <h3 class="poll-q">${esc(poll.question)}</h3>
        <p class="poll-desc">${esc(poll.desc || '')}</p>
        <label class="poll-search-wrap">
          ${icon('search')}
          <input type="search" class="poll-search-input" id="poll-search-${esc(poll.id)}" name="poll-search-${esc(poll.id)}" data-poll-search="${esc(poll.id)}" value="${esc(q)}" placeholder="${esc(placeholder)}" aria-label="Telefon ara ve oy ver" autocomplete="off">
        </label>
        <div class="poll-search-results" data-poll-results="${esc(poll.id)}">${searchResultsHtml(poll, q)}</div>
        <div class="poll-open-results">
          <div class="poll-open-title">${icon('trophy')} ${esc(resultsTitle)}</div>
          ${renderOpenPollResults(poll)}
        </div>
        <p class="poll-foot">${votedLabel ? `${icon('check')} Senin oyun: <b>${esc(votedLabel)}</b>` : 'Yukarıdan arayıp bir telefon seçerek oy ver.'}</p>
      </article>`;
    }
    return `<article class="poll-card" data-poll-id="${esc(poll.id)}" data-cat="${esc(poll.category)}">
      <div class="poll-head">
        <span class="poll-cat">${icon(POLL_ICONS[poll.category] || 'star')}${esc(cat?.name || poll.category)}</span>
        <span class="poll-total">${total > 0 ? `${fmtNum(total)} oy` : 'İlk oyu sen ver'}</span>
      </div>
      <h3 class="poll-q">${esc(poll.question)}</h3>
      <p class="poll-desc">${esc(poll.desc || '')}</p>
      <div class="poll-options" role="group" aria-label="${esc(poll.question)}">
        ${poll.options.map((o) => pollOptionHtml(poll, o)).join('')}
      </div>
      <p class="poll-foot">${votedLabel ? `${icon('check')} Senin oyun: <b>${esc(votedLabel)}</b>` : 'Bir seçeneğe tıkla ve oyunu gönder.'}</p>
    </article>`;
  }

  function applyPollFilters() {
    const grid = $('#poll-grid');
    const count = $('#poll-count');
    const empty = $('#poll-empty');
    if (!grid) return;
    const list = state.polls.filter((p) => state.pollCat === 'all' || p.category === state.pollCat);
    if (count) {
      count.textContent = list.length === state.polls.length
        ? `${fmtNum(state.polls.length)} anket gösteriliyor`
        : `${fmtNum(list.length)} / ${fmtNum(state.polls.length)} anket gösteriliyor`;
    }
    const catsWrap = $('#poll-cats');
    if (catsWrap) {
      $$('[data-poll-cat]', catsWrap).forEach((btn) => {
        const on = btn.dataset.pollCat === String(state.pollCat);
        btn.classList.toggle('active', on);
        btn.setAttribute('aria-pressed', String(on));
      });
    }
    if (!list.length) {
      grid.innerHTML = '';
      grid.classList.add('hidden');
      empty?.classList.remove('hidden');
      return;
    }
    empty?.classList.add('hidden');
    grid.classList.remove('hidden');
    grid.innerHTML = list.map(pollCardHtml).join('');
  }

  function updatePollCard(poll) {
    const el = document.querySelector(`.poll-card[data-poll-id="${poll.id}"]`);
    if (el) el.outerHTML = pollCardHtml(poll);
  }

  async function vote(pollId, optionId) {
    const poll = state.polls.find((p) => p.id === pollId);
    if (!poll || state.pendingPolls.has(pollId)) return;
    const prev = state.voted[pollId] || null;
    if (prev === optionId) {
      toast('Bu ankete bu seçenekle zaten oy verdin. Başka bir seçeneğe tıklayarak değiştirebilirsin.');
      return;
    }
    state.pendingPolls.add(pollId);
    updatePollCard(poll);
    try {
      const res = await fetch(`/api/polls/${encodeURIComponent(pollId)}/vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ optionId, previousOptionId: prev || undefined }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data || !data.ok) throw new Error(data?.error || 'Sunucu hatası');
      const idx = state.polls.findIndex((p) => p.id === pollId);
      if (idx >= 0) state.polls[idx] = data.poll;
      state.voted[pollId] = optionId;
      saveVoted(state.voted);
      state.pendingPolls.delete(pollId);
      updatePollCard(state.polls[idx] || poll);
      toast('Oyun kaydedildi.');
    } catch (err) {
      console.error(err);
      state.pendingPolls.delete(pollId);
      updatePollCard(poll);
      toast('Oy kaydedilemedi: ' + (err.message || 'bağlantı hatası'));
    }
  }

  /* ------------------------------ yapay zekâ asistanı ------------------------------ */
  function fmtChatText(s) {
    return esc(s)
      .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
      .replace(/^#{1,3}\s*(.+)$/gm, '<b>$1</b>')
      .replace(/^\s*[-*]\s+/gm, '• ')
      .replace(/\r?\n/g, '<br>');
  }

  const CHAT_WATCH_KEY = 'eniyitel_watchlist_v1';
  const cleanChatId = (v) => String(v ?? '').replace(/[^\d]/g, '').slice(0, 24);

  function readChatWatchlist() {
    try {
      const arr = JSON.parse(localStorage.getItem(CHAT_WATCH_KEY) || '[]');
      return Array.isArray(arr) ? arr : [];
    } catch { return []; }
  }

  function chatContextPayload() {
    const ctx = state.chat.context;
    if (!ctx) return undefined;
    const payload = { page: 'models' };
    if (ctx.phoneId) payload.phoneId = ctx.phoneId;
    if (Array.isArray(ctx.watchlistIds) && ctx.watchlistIds.length) payload.watchlistIds = ctx.watchlistIds;
    if (ctx.criteria) payload.criteria = ctx.criteria;
    return payload;
  }

  function parseChatCriteriaFromUrl() {
    let params;
    try { params = new URLSearchParams(location.search); } catch { return null; }
    const keys = ['min', 'max', 'brands', 'foldable', 'w', 'p', 'profileName'];
    if (!keys.some((k) => params.has(k))) return null;
    const toBudget = (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
    };
    let min = toBudget(params.get('min')) || 0;
    let max = toBudget(params.get('max'));
    if (min && max && min > max) [min, max] = [max, min];
    const brands = String(params.get('brands') || '')
      .split(',')
      .map((s) => s.trim().toLowerCase())
      .filter((s) => /^[a-z0-9-]{1,40}$/.test(s))
      .slice(0, 12);
    const foldable = ['1', 'true'].includes(String(params.get('foldable') || '').toLowerCase());
    let weights = {};
    if (params.get('w')) {
      try {
        const raw = JSON.parse(params.get('w'));
        if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
          for (const [key, value] of Object.entries(raw)) {
            const n = Number(value);
            if (/^[a-z][a-zA-Z0-9]{1,24}$/.test(key) && Number.isFinite(n) && n > 0 && n <= 100) weights[key] = n;
          }
        }
      } catch { weights = {}; }
    }
    if (!min && !max && !brands.length && !foldable && !Object.keys(weights).length) return null;
    const profileName = params.get('profileName')
      ? String(params.get('profileName')).slice(0, 60)
      : null;
    return {
      min,
      max,
      foldable,
      brands,
      ...(Object.keys(weights).length ? { weights } : {}),
      ...(profileName ? { profileName } : {}),
    };
  }

  function chatCriteriaText(c) {
    if (!c) return '';
    const bits = [];
    if (c.min && c.max) bits.push(`${tl(c.min)}–${tl(c.max)}`);
    else if (c.max != null) bits.push(`${tl(c.max)}’ye kadar`);
    else if (c.min > 0) bits.push(`${tl(c.min)} ve üzeri`);
    if (c.foldable) bits.push('Katlanabilir');
    if (Array.isArray(c.brands) && c.brands.length) {
      bits.push(c.brands.length <= 2 ? c.brands.join(', ') : `${c.brands.length} marka`);
    }
    if (c.profileName) bits.push(c.profileName);
    return bits.join(' · ') || 'Arama kriterleri';
  }

  function renderChatContext() {
    const el = $('#ai-chat-context');
    if (!el) return;
    const ctx = state.chatAvailable ? state.chat.context : null;
    if (!ctx || (!ctx.phoneId && !(ctx.watchlistIds || []).length && !ctx.criteria)) {
      el.classList.add('hidden');
      el.innerHTML = '';
      return;
    }
    const chips = [];
    if (ctx.phoneId) {
      chips.push(`<span class="ai-context-chip">${icon('display')} ${esc(ctx.phoneName || `Telefon #${ctx.phoneId}`)}</span>`);
    }
    if ((ctx.watchlistIds || []).length) {
      chips.push(`<span class="ai-context-chip">${icon('watch')} İzleme listesi · ${ctx.watchlistIds.length} telefon</span>`);
    }
    if (ctx.criteria) {
      chips.push(`<span class="ai-context-chip">${icon('search')} ${esc(chatCriteriaText(ctx.criteria))}</span>`);
    }
    el.innerHTML = `<span class="ai-context-label">${icon('info')} Bağlam</span>${chips.join('')}<button type="button" class="link-btn" id="ai-context-clear">Bağlamı temizle</button>`;
    el.classList.remove('hidden');
  }

  async function refreshChatContext() {
    if (state.chat.contextDismissed) {
      state.chat.context = null;
      renderChatContext();
      return;
    }
    let phoneId = null;
    try { phoneId = cleanChatId(new URLSearchParams(location.search).get('phone')) || null; } catch { /* adres okunamadı */ }
    const criteria = parseChatCriteriaFromUrl();
    const entries = readChatWatchlist();
    const watchlistIds = [];
    let phoneName = null;
    for (const item of entries) {
      const id = cleanChatId(item?.id);
      if (!id) continue;
      if (!watchlistIds.includes(id)) watchlistIds.push(id);
      if (phoneId && id === phoneId && item?.name) phoneName = String(item.name).slice(0, 120);
      if (watchlistIds.length >= 12) break;
    }
    if (phoneId && !phoneName) {
      try {
        const data = await fetchJson(`/api/phones?ids=${encodeURIComponent(phoneId)}`);
        const found = Array.isArray(data?.items) ? data.items.find((x) => String(x.id) === phoneId) : null;
        if (found?.name) phoneName = String(found.name);
      } catch { /* ad bulunamazsa kimlikle gösterilir */ }
    }
    if (state.chat.contextDismissed) return;
    state.chat.context = phoneId || watchlistIds.length || criteria
      ? { phoneId, phoneName, watchlistIds, criteria }
      : null;
    renderChatContext();
  }

  function initAiChat(status) {
    state.chatAvailable = !!status?.enabled;
    const modelEl = $('#ai-chat-model');
    if (modelEl) {
      modelEl.textContent = state.chatAvailable
        ? (status.models?.length > 1 ? 'Ücretsiz modeller · yedekli · canlı akış' : `Ücretsiz model${status.model ? ' · ' + status.model : ''} · canlı akış`)
        : 'Şu an kapalı';
    }
    if (!state.chatAvailable) {
      const log = $('#ai-chat-log');
      if (log) {
        log.innerHTML = `<div class="ai-chat-msg assistant error">
          <div class="ai-chat-avatar">${icon('warn')}</div>
          <div class="ai-chat-bubble"><div class="ai-error">${icon('warn')}<span>Yapay zekâ asistanı şu an kullanılamıyor. Model listesi, anketler ve diğer sayfalar çalışmaya devam ediyor.</span></div></div>
        </div>`;
      }
    } else {
      renderChat();
    }
    renderChatContext();
    updateChatControls();
  }

  function updateChatControls() {
    const disabled = state.chat.busy || !state.chatAvailable;
    const send = $('#ai-chat-send');
    const input = $('#ai-chat-input');
    const reset = $('#ai-chat-reset');
    if (send) send.disabled = disabled;
    if (input) input.disabled = disabled;
    reset?.classList.toggle('hidden', state.chat.busy || !state.chat.messages.length);
  }

  function chatPreselectHtml(m) {
    const list = Array.isArray(m.preselect) ? m.preselect : [];
    if (!list.length) return '';
    const cards = list.map((p) => {
      const price = p.price ? tl(p.price) : null;
      return `<div class="ai-preselect-card">
        <div class="ai-preselect-info">
          <b>${esc(p.name || 'Telefon')}</b>
          <small>${esc([p.makerName, price].filter(Boolean).join(' · ') || 'Fiyat bilgisi önbellekte yok')}</small>
        </div>
        <div class="ai-preselect-actions">
          <button type="button" class="ai-phone-chip" data-chat-phone="${esc(p.id)}">${icon('display')} Detay</button>
          ${watchButton({ id: p.id, name: p.name || 'Telefon', makerName: p.makerName || '', price: p.price ?? null }, 'icon')}
        </div>
      </div>`;
    }).join('');
    return `<div class="ai-preselect" aria-label="AI ön seçimi">
      <div class="ai-preselect-head">
        <span class="ai-badge">${icon('spark')} AI ön seçimi</span>
        <span>Yanıttaki kaynaklardan öne çıkanlar</span>
      </div>
      <div class="ai-preselect-grid">${cards}</div>
    </div>`;
  }

  function renderChat() {
    const log = $('#ai-chat-log');
    if (!log) return;
    const parts = [];
    if (state.chatAvailable) {
      parts.push(`<div class="ai-chat-msg assistant welcome">
        <div class="ai-chat-avatar">${icon('spark')}</div>
        <div class="ai-chat-bubble">${fmtChatText(CHAT_WELCOME)}</div>
      </div>`);
    }
    for (const m of state.chat.messages) {
      if (m.role === 'user') {
        parts.push(`<div class="ai-chat-msg user"><div class="ai-chat-bubble">${esc(m.content).replace(/\n/g, '<br>')}</div></div>`);
        continue;
      }
      if (m.error) {
        parts.push(`<div class="ai-chat-msg assistant error">
          <div class="ai-chat-avatar">${icon('warn')}</div>
          <div class="ai-chat-bubble"><div class="ai-error">${icon('warn')}<span>${esc(m.content)}</span></div></div>
        </div>`);
        continue;
      }
      const preselect = chatPreselectHtml(m);
      const preselectedIds = new Set((Array.isArray(m.preselect) ? m.preselect : []).map((p) => String(p.id)));
      const restPhones = (Array.isArray(m.phones) ? m.phones : []).filter((p) => !preselectedIds.has(String(p.id)));
      const phones = restPhones.length
        ? `<div class="ai-chat-phones">${restPhones.map((p) => `<button type="button" class="ai-phone-chip" data-chat-phone="${esc(p.id)}">${icon('display')} ${esc(p.name)}${p.price ? ` · ${tl(p.price)}` : ''}</button>`).join('')}</div>`
        : '';
      const ctxBits = [];
      if (m.contextUsed?.phoneId) ctxBits.push('telefon');
      if (m.contextUsed?.watchlistCount > 0) ctxBits.push('izleme listesi');
      if (m.contextUsed?.hasCriteria) ctxBits.push('arama kriterleri');
      const meta = m.used
        ? `<div class="ai-chat-meta">${icon('globe')} GSMArena + Akakçe verilerine dayanır${ctxBits.length ? ` · bağlam: ${esc(ctxBits.join(', '))}` : ''}${m.model ? ` · ${esc(m.model)}` : ''}</div>`
        : '';
      parts.push(`<div class="ai-chat-msg assistant">
        <div class="ai-chat-avatar">${icon('spark')}</div>
        <div class="ai-chat-bubble">${fmtChatText(m.content)}${preselect}${phones}${meta}</div>
      </div>`);
    }
    if (state.chat.pending) {
      const p = state.chat.pending;
      const hasText = !!p.content;
      parts.push(`<div class="ai-chat-msg assistant streaming">
        <div class="ai-chat-avatar">${icon('spark')}</div>
        <div class="ai-chat-bubble">
          <div class="ai-chat-stream-status${hasText ? ' hidden' : ''}" id="ai-chat-stream-status">
            <span class="ai-spinner"></span><span data-stream-status>${esc(p.status || 'Katalog ve kaynaklar kontrol ediliyor…')}</span>
          </div>
          <div class="ai-chat-stream-text${hasText ? '' : ' hidden'}" id="ai-chat-stream-text">${hasText ? fmtChatText(p.content) : ''}<span class="ai-cursor" aria-hidden="true"></span></div>
        </div>
      </div>`);
    }
    log.innerHTML = parts.join('');
    log.scrollTop = log.scrollHeight;
  }

  function updateStreamingUi() {
    const p = state.chat.pending;
    if (!p) return;
    const statusEl = $('#ai-chat-stream-status');
    const textEl = $('#ai-chat-stream-text');
    if (!statusEl || !textEl) {
      renderChat();
      return;
    }
    const hasText = !!p.content;
    statusEl.classList.toggle('hidden', hasText);
    textEl.classList.toggle('hidden', !hasText);
    const statusSpan = statusEl.querySelector('[data-stream-status]');
    if (statusSpan) statusSpan.textContent = p.status || 'Katalog ve kaynaklar kontrol ediliyor…';
    textEl.innerHTML = hasText ? fmtChatText(p.content) + '<span class="ai-cursor" aria-hidden="true"></span>' : '';
    const log = $('#ai-chat-log');
    if (log) log.scrollTop = log.scrollHeight;
  }

  function applyChatResult(data) {
    state.chat.history.push({ role: 'assistant', content: data.answer });
    if (state.chat.history.length > 8) state.chat.history = state.chat.history.slice(-8);
    state.chat.messages.push({
      role: 'assistant',
      content: data.answer,
      phones: Array.isArray(data.phones) ? data.phones : [],
      preselect: Array.isArray(data.preselect) ? data.preselect : [],
      model: data.model || null,
      used: Array.isArray(data.toolsUsed) && data.toolsUsed.length > 0,
      contextUsed: data.contextUsed || null,
    });
  }

  async function readNdjsonStream(res, onEvent) {
    const parseLine = (line) => {
      const s = String(line || '').trim();
      if (!s) return;
      try { onEvent(JSON.parse(s)); } catch { /* bozuk satırı atla */ }
    };
    if (!res.body || typeof res.body.getReader !== 'function') {
      const text = await res.text();
      for (const line of text.split('\n')) parseLine(line);
      return;
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      let idx;
      while ((idx = buffer.indexOf('\n')) >= 0) {
        parseLine(buffer.slice(0, idx));
        buffer = buffer.slice(idx + 1);
      }
    }
    buffer += decoder.decode();
    if (buffer.trim()) parseLine(buffer);
  }

  async function requestChatJson(payload) {
    const res = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.answer) throw new Error(data?.error || 'Asistan şu an yanıt veremiyor. Biraz sonra tekrar dene.');
    return data;
  }

  async function sendChatMessage(raw) {
    const text = String(raw ?? '').trim().slice(0, 500);
    if (!text || state.chat.busy) return;
    if (!state.chatAvailable) {
      toast('Yapay zekâ asistanı şu an kullanılamıyor.');
      return;
    }
    const input = $('#ai-chat-input');
    state.chat.busy = true;
    state.chat.messages.push({ role: 'user', content: text });
    state.chat.history.push({ role: 'user', content: text });
    if (state.chat.history.length > 8) state.chat.history = state.chat.history.slice(-8);
    if (input) {
      input.value = '';
      input.style.height = 'auto';
    }
    state.chat.pending = { content: '', status: 'Katalog ve kaynaklar kontrol ediliyor…' };
    renderChat();
    updateChatControls();
    try {
      const payload = { messages: state.chat.history.slice(-8) };
      const context = chatContextPayload();
      if (context) payload.context = context;

      let doneResult = null;
      let streamError = null;
      const handleEvent = (ev) => {
        if (!ev || typeof ev !== 'object') return;
        if (ev.type === 'delta' && typeof ev.text === 'string') {
          state.chat.pending.content += ev.text;
          updateStreamingUi();
        } else if (ev.type === 'reset') {
          state.chat.pending.content = '';
          updateStreamingUi();
        } else if (ev.type === 'status' && ev.message) {
          state.chat.pending.status = String(ev.message);
          updateStreamingUi();
        } else if (ev.type === 'done' && ev.result) {
          doneResult = ev.result;
        } else if (ev.type === 'error') {
          streamError = new Error(ev.error || 'Asistan şu an yanıt veremiyor. Biraz sonra tekrar dene.');
        }
      };

      const res = await fetch('/api/ai/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/x-ndjson' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        if ([404, 405, 501].includes(res.status)) {
          doneResult = await requestChatJson(payload);
        } else {
          throw new Error(data?.error || 'Asistan şu an yanıt veremiyor. Biraz sonra tekrar dene.');
        }
      } else {
        const ctype = String(res.headers?.get?.('content-type') || '');
        if (ctype.includes('ndjson')) {
          await readNdjsonStream(res, handleEvent);
        } else {
          const rawText = await res.text();
          let data = null;
          try { data = JSON.parse(rawText); } catch { data = null; }
          if (data?.answer) {
            doneResult = data;
          } else {
            for (const line of rawText.split('\n')) {
              const s = line.trim();
              if (!s) continue;
              try { handleEvent(JSON.parse(s)); } catch { /* bozuk satırı atla */ }
            }
          }
        }
      }
      if (streamError) throw streamError;
      if (!doneResult?.answer) throw new Error('Asistan şu an yanıt veremiyor. Biraz sonra tekrar dene.');
      state.chat.pending = null;
      applyChatResult(doneResult);
    } catch (err) {
      console.error('[ai-chat]', err);
      // Başarısız turu API geçmişinden çıkar; kullanıcının mesajı ekranda kalır
      const last = state.chat.history[state.chat.history.length - 1];
      if (last && last.role === 'user' && last.content === text) state.chat.history.pop();
      state.chat.messages.push({ role: 'assistant', content: err.message || 'Bağlantı hatası. Biraz sonra tekrar dene.', error: true });
    } finally {
      state.chat.busy = false;
      state.chat.pending = null;
      renderChat();
      updateChatControls();
      const log = $('#ai-chat-log');
      if (log) log.scrollTop = log.scrollHeight;
    }
  }

  function bindChatEvents() {
    const form = $('#ai-chat-form');
    const input = $('#ai-chat-input');
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      sendChatMessage(input?.value);
    });
    input?.addEventListener('input', () => {
      input.style.height = 'auto';
      input.style.height = Math.min(input.scrollHeight, 150) + 'px';
    });
    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendChatMessage(input.value);
      }
    });
    $('#ai-chat-reset')?.addEventListener('click', () => {
      if (state.chat.busy) return;
      state.chat.messages = [];
      state.chat.history = [];
      renderChat();
      updateChatControls();
    });
    $('#ai-chat-context')?.addEventListener('click', (e) => {
      if (!e.target.closest('#ai-context-clear')) return;
      state.chat.contextDismissed = true;
      state.chat.context = null;
      try {
        const url = new URL(location.href);
        for (const key of ['phone', 'min', 'max', 'brands', 'foldable', 'w', 'p', 'profileName']) {
          url.searchParams.delete(key);
        }
        history.replaceState(null, '', url.pathname + url.search + url.hash);
      } catch { /* adres güncellenemediyse bağlam yine de temizlendi */ }
      renderChatContext();
      toast('Sohbet bağlamı temizlendi.');
    });
    document.addEventListener('watchlist:change', () => {
      refreshChatContext();
    });
    $('#ai-chat-log')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-chat-phone]');
      if (btn) openModelDetail(btn.dataset.chatPhone);
    });
  }

  function bindPollEvents() {
    $('#poll-cats')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-poll-cat]');
      if (!btn) return;
      state.pollCat = btn.dataset.pollCat;
      applyPollFilters();
    });
    $('#poll-grid')?.addEventListener('click', (e) => {
      const btn = e.target.closest('.poll-option, .poll-search-item');
      if (!btn || !btn.dataset.poll || !btn.dataset.option) return;
      vote(btn.dataset.poll, btn.dataset.option);
    });
    $('#poll-grid')?.addEventListener('input', (e) => {
      const input = e.target.closest('[data-poll-search]');
      if (!input) return;
      const pollId = input.dataset.pollSearch;
      const poll = state.polls.find((p) => p.id === pollId);
      if (!poll) return;
      state.pollQueries[pollId] = input.value;
      const box = document.querySelector(`[data-poll-results="${pollId}"]`);
      if (box) box.innerHTML = searchResultsHtml(poll, input.value);
    });
    $('#poll-reset')?.addEventListener('click', () => {
      state.pollCat = 'all';
      applyPollFilters();
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
