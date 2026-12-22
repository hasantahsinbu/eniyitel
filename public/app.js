/* ==========================================================================
   En İyi Tel — istemci uygulaması (bağımlılıksız vanilla JS)
   ========================================================================== */
(() => {
  'use strict';

  /* ------------------------------ yardımcılar ------------------------------ */
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const WM = window.WeightModel; // public/weights.js — yüzde ağırlığı modeli (toplam daima %100)
  // Dengeli profil: 12 kritere eşit pay (%100 / 12 ≈ %8,33). Meta gelene kadar yedek değerler.
  const EQUAL_WEIGHT = 100 / 12;
  const EQUAL_WEIGHTS = {
    camera: EQUAL_WEIGHT, battery: EQUAL_WEIGHT, performance: EQUAL_WEIGHT, gaming: EQUAL_WEIGHT,
    display: EQUAL_WEIGHT, charging: EQUAL_WEIGHT, updates: EQUAL_WEIGHT, compact: EQUAL_WEIGHT,
    value: EQUAL_WEIGHT, storage: EQUAL_WEIGHT, water: EQUAL_WEIGHT, audio: EQUAL_WEIGHT,
  };

  const esc = (s) =>
    String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const icon = (name, cls = '') => `<svg class="ic ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

  const tl = (n) => {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    return new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 0 }).format(Math.round(Number(n))) + ' ₺';
  };
  const fmtNum = (n, digits = 0) =>
    n == null || !Number.isFinite(Number(n)) ? '—' : new Intl.NumberFormat('tr-TR', { maximumFractionDigits: digits }).format(Number(n));
  const fmtWeight = (w) => {
    const r = Math.round(w * 100) / 100;
    return Number.isInteger(r) ? String(r) : String(r).replace('.', ',');
  };
  // type="number" girdileri ondalık ayırıcı olarak nokta bekler
  const weightInputValue = (w) => String(Math.round(Number(w) * 100) / 100);
  const fmtDate = (ts) => {
    if (!ts) return '—';
    try {
      return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
    } catch {
      return '—';
    }
  };
  const fmtShortDate = (ts) => {
    if (!ts) return '—';
    try {
      return new Intl.DateTimeFormat('tr-TR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
    } catch {
      return '—';
    }
  };

  const imgHtml = (src, alt, { eager = false } = {}) => {
    if (!src) return '';
    return `<img src="${esc(src)}" alt="${esc(alt || '')}" width="160" height="190" ${eager ? '' : 'loading="lazy"'} decoding="async" referrerpolicy="no-referrer" onerror="this.onerror=null;this.parentElement.classList.add('img-fallback');this.remove();">`;
  };

  function toast(msg, ms = 3200) {
    const el = $('#toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add('hidden'), ms);
  }

  function scrollToEl(el) {
    if (!el) return;
    try {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch {
      el.scrollIntoView();
    }
  }

  /* ------------------------------ durum ------------------------------ */
  const state = {
    meta: null,
    brands: [],
    profiles: [],
    priorities: [],
    presets: [],
    weights: {},
    track: { lastKey: null, runKey: null, runDonor: null }, // ağırlık değişim geçmişi (bağışçı/alıcı tercihi için)
    manual: new Set(), // sayı kutusuna elle yazılarak sabitlenen öncelikler; dengeleme önce diğerlerinden yapılır
    lastProfileKey: 'balanced',
    selectedBrands: new Set(),
    min: 20000,
    max: 35000,
    showAllBrands: false,
    scanning: false,
    controller: null,
    items: [],
    summary: null,
    lastCriteria: null,
    sort: 'match',
    compare: new Map(),
    detailCache: new Map(),
    resultsReady: false,
    listLimit: 24,
    searchSeq: 0,
    scanRetryCount: 0,
    scanRetryTimer: null,
    scan: { stage: 'idle', done: 0, total: 0, candidates: 0, found: 0, warnings: [], hitIds: new Set() },
    aiStatus: null,
    aiParseBusy: false,
    aiTopBusy: false,
  };

  const STAGE_ORDER = ['discover', 'enrich', 'score'];
  const STAGE_LABELS = { discover: 'Adayları topla', enrich: 'Fiyat & özellikleri çek', score: 'Puanla & sırala', done: 'Tamamlandı' };
  const STAGE_TITLES = {
    discover: 'Telefon listeleri taranıyor…',
    enrich: 'Fiyatlar ve özellikler canlı çekiliyor…',
    score: 'En iyi eşleşme hesaplanıyor…',
    done: 'Tarama tamamlandı',
  };
  const SCAN_STATUS = {
    hit: ['bütçeye uygun, listeye eklendi', 'ok'],
    'over-budget': ['bütçenin üzerinde', ''],
    'no-price': ["Akakçe'de fiyat bulunamadı", ''],
    'below-budget': ['bütçenin altında', ''],
    'no-specs': ['teknik özellikler şu an alınamadı', ''],
    error: ['veri alınamadı', ''],
  };

  const PAGE = document.body.dataset.page || 'home';
  // Katlanabilir üreten markalar (katlanabilir arama sayfasında marka çipleri buna göre süzülür)
  const FOLDABLE_MAKERS = new Set([
    'samsung', 'google', 'honor', 'huawei', 'motorola', 'xiaomi', 'oppo',
    'oneplus', 'vivo', 'tecno', 'infinix', 'apple',
  ]);
  const numParam = (v) => {
    const n = Number(String(v ?? '').replace(/[^\d.]/g, ''));
    return Number.isFinite(n) && n > 0 ? n : null;
  };

  /* ------------------------------ başlatma ------------------------------ */
  async function init() {
    const yearEl = $('#footer-year');
    if (yearEl) yearEl.textContent = String(new Date().getFullYear());
    bindGlobalEvents();

    // Varsayılan ağırlıklar (meta gelene kadar yedek; Dengeli profili: tüm kriterlere eşit pay)
    state.weights = { ...EQUAL_WEIGHTS };

    try {
      const res = await fetch('/api/meta', { headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error('meta ' + res.status);
      const meta = await res.json();
      state.meta = meta;
      state.brands = meta.brands || [];
      state.profiles = meta.profiles || [];
      state.priorities = meta.priorities || [];
      state.presets = meta.budgetPresets || [];
      state.aiStatus = meta.ai || null;
      if (PAGE === 'home' || PAGE === 'foldable') applyProfile('balanced', { silent: true });
    } catch (err) {
      console.error(err);
      toast('Sunucu verilerine ulaşılamadı. Sayfayı yenilemeyi dene.');
    }

    if (PAGE === 'results') initResults();
    else initHome();
  }

  /** Her iki sayfada ortak: modallar, detay/karşılaştırma tıklamaları, ESC. */
  function bindGlobalEvents() {
    document.addEventListener('click', (e) => {
      const closeEl = e.target.closest('[data-close]');
      if (closeEl) {
        closeModal(closeEl.closest('.modal'));
        return;
      }
      if (e.target.closest('#show-more-btn')) {
        state.listLimit += 30;
        renderList();
        return;
      }
      const actionEl = e.target.closest('[data-action]');
      if (!actionEl) return;
      const { action, id } = actionEl.dataset;
      if (action === 'detail') openDetail(id);
      else if (action === 'compare' || action === 'uncompare') toggleCompare(id);
      else if (action === 'ai-detail') requestDetailExplain(id, actionEl);
    });
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') $$('.modal:not(.hidden)').forEach(closeModal);
    });
  }

  /* ------------------------------ ANA SAYFA (index.html — arama formu) ------------------------------ */
  function initHome() {
    // "Aramayı Değiştir" ile dönüldüyse kriterleri URL'den geri yükle
    restoreCriteriaFromUrl();

    renderHeroStats(state.meta?.stats);
    renderSourceStats(state.meta, state.meta?.stats);
    renderBudgetPresets();
    syncBudgetInputs();
    renderBrands();
    renderProfiles();
    renderPriorities(); // satırları çizer + profil kartlarını ve özeti eşitler
    bindHomeEvents();
    initAiSearch();
  }

  function restoreCriteriaFromUrl() {
    const params = new URLSearchParams(location.search);
    if (![...params.keys()].length) return;
    if (params.has('min') || params.has('max')) {
      state.min = numParam(params.get('min')) || 0;
      state.max = numParam(params.get('max'));
    }
    if (params.has('brands')) {
      state.selectedBrands.clear();
      for (const slug of String(params.get('brands')).split(',').map((s) => s.trim().toLowerCase())) {
        if (state.brands.some((b) => b.slug === slug)) state.selectedBrands.add(slug);
      }
    }
    if (params.has('w')) {
      try {
        const raw = JSON.parse(params.get('w'));
        const clean = {};
        for (const p of state.priorities) {
          const n = Number(raw?.[p.key]);
          if (Number.isFinite(n) && n > 0) clean[p.key] = Math.min(100, n);
        }
        if (Object.keys(clean).length) {
          state.weights = clean;
          state.track = { lastKey: null, runKey: null, runDonor: null };
          state.manual = new Set();
        }
      } catch { /* geçersiz w: varsayılan kalır */ }
    }
    const p = params.get('p');
    if (p && state.profiles.some((x) => x.key === p)) state.lastProfileKey = p;
  }

  function bindHomeEvents() {
    $('#finder-form').addEventListener('submit', goToResultsFromForm);

    // Bütçe
    $('#budget-presets').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-preset]');
      if (!btn) return;
      const p = state.presets.find((x) => x.key === btn.dataset.preset);
      if (!p) return;
      state.min = p.min || 0;
      state.max = p.max || null;
      syncBudgetInputs();
    });
    for (const [id, key] of [['#budget-min', 'min'], ['#budget-max', 'max']]) {
      const el = $(id);
      el.addEventListener('input', () => {
        const digits = el.value.replace(/[^\d]/g, '').slice(0, 9);
        const num = digits ? Number(digits) : null;
        if (key === 'min') state.min = num || 0;
        else state.max = num;
        el.value = num ? fmtNum(num) : '';
        highlightBudgetPreset();
        updateBudgetNote();
      });
      el.addEventListener('focus', () => el.select());
    }

    // Markalar
    $('#brand-chips').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-brand]');
      if (!btn) return;
      const slug = btn.dataset.brand;
      if (!slug) state.selectedBrands.clear();
      else if (state.selectedBrands.has(slug)) state.selectedBrands.delete(slug);
      else state.selectedBrands.add(slug);
      renderBrands();
    });
    $('#brands-toggle').addEventListener('click', () => {
      state.showAllBrands = !state.showAllBrands;
      renderBrands();
    });

    // Profiller
    $('#profile-grid').addEventListener('click', (e) => {
      const card = e.target.closest('[data-profile]');
      if (card) applyProfile(card.dataset.profile);
    });

    // Öncelikler: ekle/çıkar ve −/+ düğmeleri
    $('#priority-grid').addEventListener('click', (e) => {
      const row = e.target.closest('.prio-row');
      const actEl = e.target.closest('[data-act]');
      if (!row || !actEl) return;
      const key = row.dataset.priority;
      const act = actEl.dataset.act;
      if (act === 'toggle') {
        if ((state.weights[key] || 0) > 0) togglePriorityOff(key);
        else togglePriorityOn(key);
        return;
      }
      if (act === 'dec' || act === 'inc') {
        stepPriority(key, act === 'inc' ? 5 : -5);
      }
    });
    // Öncelikler: yüzde kutusu ve kaydırıcı (yazarken odak kaybolmasın diye yerinde güncelleme)
    $('#priority-grid').addEventListener('input', (e) => {
      const row = e.target.closest('.prio-row');
      const actEl = e.target.closest('[data-act]');
      if (!row || !actEl) return;
      const key = row.dataset.priority;
      if (actEl.dataset.act === 'input') {
        const raw = String(actEl.value).trim();
        const num = Number(raw);
        // Yazarken geçici boşluk veya 0: bekle; kutudan çıkınca (change) boş/0 ise öncelik kapatılır
        if (raw === '' || !Number.isFinite(num) || num <= 0) return;
        changePriorityTo(key, num, { typed: true }); // elle yazılan değer sabitlenir
      } else if (actEl.dataset.act === 'range') {
        changePriorityTo(key, actEl.value, { typed: false });
      }
    });
    // Öncelikler: yüzde kutusundan çıkınca boş/0 ise önceliği kapat, değilse yuvarla
    $('#priority-grid').addEventListener('change', (e) => {
      const input = e.target.closest('input[data-act="input"]');
      if (!input) return;
      const row = input.closest('.prio-row');
      const key = row?.dataset.priority;
      if (!key) return;
      const raw = String(input.value).trim();
      const v = Number(raw);
      if (raw === '' || !Number.isFinite(v) || v <= 0) togglePriorityOff(key);
      else changePriorityTo(key, v, { typed: true });
    });
    $('#priorities-reset')?.addEventListener('click', () => applyProfile(state.lastProfileKey));
    $('#priorities-equalize')?.addEventListener('click', equalizePriorities);
  }

  /** Formu doğrular, kriterleri URL parametrelerine çevirip sonuçlar sayfasına (sonuclar.html) gider. */
  function goToResultsFromForm(ev) {
    if (ev) ev.preventDefault();
    let min = state.min || 0;
    let max = state.max || null;
    if (max != null && min > max) [min, max] = [max, min];
    if (max != null && max < 1000) {
      toast('En çok bütçe en az 1.000 ₺ olmalı.');
      $('#budget-max')?.focus();
      return;
    }
    const criteria = {
      min, max,
      brands: [...state.selectedBrands],
      weights: cleanWeights(),
      p: activeProfileKey() || state.lastProfileKey,
      foldable: PAGE === 'foldable' || !!state.aiParse?.criteria?.foldable,
    };
    const live = new URLSearchParams(location.search).get('live');
    if (live != null && live !== '') criteria.live = live;
    location.href = buildResultsUrl(criteria);
  }

  /** Kriterleri sonuç sayfasının URL parametrelerine çevirir: brands, min, max, w (yüzdeler), p, live. */
  function buildResultsQuery(criteria) {
    const params = new URLSearchParams();
    if (criteria.brands && criteria.brands.length) params.set('brands', criteria.brands.join(','));
    if (criteria.min > 0) params.set('min', String(criteria.min));
    if (criteria.max != null) params.set('max', String(criteria.max));
    params.set('w', JSON.stringify(criteria.weights));
    if (criteria.p) params.set('p', criteria.p);
    if (criteria.foldable) params.set('foldable', '1');
    if (criteria.live != null && criteria.live !== '') params.set('live', String(criteria.live));
    return params.toString();
  }

  function buildResultsUrl(criteria) {
    return 'sonuclar.html?' + buildResultsQuery(criteria);
  }

  function buildEditUrl(criteria) {
    return (criteria.foldable ? 'katlanabilir.html?' : 'index.html?') + buildResultsQuery(criteria) + '#bul';
  }

  /* ------------------------------ yapay zekâ (AI) ------------------------------ */
  async function postAi(path, body) {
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

  const compactObj = (obj) => Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined && v !== null && v !== ''));

  function aiCriteriaPayload(c) {
    const criteria = c || {};
    const weights = criteria.weights && Object.keys(criteria.weights).length ? criteria.weights : cleanWeights();
    const matched = state.profiles.find((p) => sameWeights(p.weights, weights));
    const profileName = criteria.profileName || matched?.name || state.profiles.find((p) => p.key === criteria.p)?.name || 'Özel seçim';
    return {
      min: criteria.min || 0,
      max: criteria.max ?? null,
      foldable: !!criteria.foldable,
      brands: Array.isArray(criteria.brands) ? criteria.brands : [],
      weights,
      profileName,
    };
  }

  function aiPhoneContextFromItem(it) {
    const hl = (label) => (it.highlights || []).find((h) => h.label === label)?.value || '';
    const raw = it.raw || {};
    const features = compactObj({
      chipset: raw.chipset?.label || hl('İşlemci'),
      display: raw.display?.raw || hl('Ekran'),
      camera: raw.camera?.summary || hl('Kamera'),
      battery: hl('Batarya'),
      software: hl('Yazılım'),
      water: hl('Dayanıklılık') && !/Belirtilmemiş/i.test(hl('Dayanıklılık')) ? hl('Dayanıklılık') : '',
      weightG: Number.isFinite(Number(raw.weightG)) ? Number(raw.weightG) : undefined,
      updatesYears: Number.isFinite(Number(raw.updatesYears)) ? Number(raw.updatesYears) : undefined,
    });
    return {
      id: String(it.id),
      name: it.name,
      price: it.price?.bestPrice ?? null,
      announced: it.announced || null,
      match: it.match,
      features,
      highlights: (it.highlights || []).slice(0, 8).map((h) => ({ label: h.label, value: h.value })),
      reasons: it.reasons || [],
      cautions: it.cautions || [],
      scores: it.scores || {},
    };
  }

  function aiPhoneContextFromDetail(it, detail) {
    const f = detail?.features || {};
    const hl = (label) => (it?.highlights || []).find((h) => h.label === label)?.value || '';
    const features = compactObj({
      chipset: f.chipset?.label || hl('İşlemci'),
      display: f.display?.chip || hl('Ekran'),
      battery: f.battery?.summary || hl('Batarya'),
      camera: f.camera?.summary || hl('Kamera'),
      video: f.camera?.videoLabel || '',
      software: f.software?.summary || hl('Yazılım'),
      water: f.water?.ip || '',
      weightG: f.body?.weightG ?? undefined,
      has5g: f.has5g,
      hasNfc: f.hasNfc,
      hasOis: f.camera?.hasOis,
      hasTele: f.camera?.hasTele,
      updatesYears: f.software?.updatesYears ?? undefined,
    });
    return {
      id: String(detail?.id || it?.id),
      name: detail?.name || it?.name || 'Telefon',
      price: detail?.price?.bestPrice ?? it?.price?.bestPrice ?? null,
      announced: detail?.announced || it?.announced || null,
      match: it?.match,
      features,
      highlights: (it?.highlights || []).slice(0, 8).map((h) => ({ label: h.label, value: h.value })),
      reasons: it?.reasons || [],
      cautions: it?.cautions || [],
      scores: it?.scores || {},
    };
  }

  function showAiStatus(text, kind = 'loading', showFallback = false) {
    const status = $('#ai-search-status');
    if (!status) return;
    status.classList.remove('hidden', 'loading', 'error', 'warn', 'ok');
    status.classList.add(kind);
    const ic = kind === 'error' || kind === 'warn' ? 'warn' : kind === 'ok' ? 'check' : 'spark';
    status.innerHTML = `<span class="ai-status-ic">${kind === 'loading' ? '<span class="ai-spinner"></span>' : icon(ic)}</span><span>${esc(text)}</span>${showFallback ? '<button type="button" class="link-btn" data-ai-goto-form>Normal aramaya git</button>' : ''}`;
  }

  /** AI'nin anladığı kriterleri mevcut forma işler (bütçe, marka, ağırlık, profil). */
  function applyAiCriteria(criteria, interpretation) {
    const c = criteria || {};
    state.min = Number(c.min) > 0 ? Number(c.min) : 0;
    state.max = c.max != null && Number(c.max) > 0 ? Number(c.max) : null;
    if (state.min && state.max && state.min > state.max) [state.min, state.max] = [state.max, state.min];
    state.selectedBrands = new Set(Array.isArray(c.brands) ? c.brands.filter((slug) => state.brands.some((b) => b.slug === slug)) : []);
    const weights = {};
    for (const p of state.priorities) {
      const n = Number(c.weights?.[p.key]);
      if (Number.isFinite(n) && n > 0) weights[p.key] = Math.min(100, n);
    }
    state.weights = Object.keys(weights).length ? weights : { ...EQUAL_WEIGHTS };
    state.track = { lastKey: null, runKey: null, runDonor: null };
    state.manual = new Set();
    const matched = state.profiles.find((p) => sameWeights(p.weights, state.weights));
    state.lastProfileKey = matched?.key || (state.profiles.some((p) => p.key === c.profile) ? c.profile : 'balanced');
    syncBudgetInputs();
    renderBrands();
    renderProfiles();
    renderPriorities();
    state.aiParse = { criteria: c, interpretation: interpretation || '' };
  }

  function renderAiPreview(criteria, interpretation, data) {
    const preview = $('#ai-search-preview');
    if (!preview) return;
    const c = criteria || {};
    const budget = criteriaBudgetText(c);
    const brandTxt = c.brands?.length
      ? c.brands.map((slug) => state.brands.find((b) => b.slug === slug)?.name || slug).join(', ')
      : (c.foldable ? 'Tüm katlanabilir markalar' : 'Fark etmez');
    const matched = state.profiles.find((p) => sameWeights(p.weights, c.weights));
    const profileTxt = matched?.name || 'Özel seçim';
    const active = Object.entries(c.weights || {}).filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]);
    const chips = [
      `<span class="crit-chip">${icon('tag')} Bütçe: <b>${esc(budget)}</b></span>`,
      ...(c.foldable ? [`<span class="crit-chip">${icon('display')} Model: <b>Katlanabilir</b></span>`] : []),
      `<span class="crit-chip">${icon('display')} Marka: <b>${esc(brandTxt)}</b></span>`,
      `<span class="crit-chip">${icon('balance')} Profil: <b>${esc(profileTxt)}</b></span>`,
      ...active.slice(0, 4).map(([key, w]) => `<span class="crit-chip weight"><b>${esc(prioName(key))}</b> %${fmtWeight(w)}</span>`),
    ];
    if (active.length > 4) chips.push(`<span class="crit-chip more">+${active.length - 4} öncelik daha</span>`);
    preview.innerHTML = `<div class="ai-preview-top">
        <span class="ai-preview-label">${icon('check')} Anladığım istek</span>
        ${data?.source === 'cache' ? '<span class="ai-cache-tag">önbellekten</span>' : ''}
      </div>
      <p class="ai-preview-interpretation">${esc(interpretation || 'Kriterler forma işlendi.')}</p>
      <div class="criteria-chips">${chips.join('')}</div>
      <div class="ai-preview-actions">
        <button type="button" class="btn-primary btn-sm" id="ai-go-results">Sonuçları Göster ${icon('arrow')}</button>
        <button type="button" class="btn-ghost btn-sm" id="ai-edit-form">Formda Düzenle</button>
        <button type="button" class="link-btn" id="ai-dismiss">Vazgeç</button>
      </div>
      <p class="ai-preview-note">Kriterler aşağıdaki forma işlendi; bütçe, marka ve öncelikleri oradan da değiştirebilirsin. Sonuçlar canlı GSMArena + Akakçe verileriyle hesaplanır.</p>`;
    preview.classList.remove('hidden');
  }

  function initAiSearch() {
    const card = $('#ai-search-card');
    if (!card) return;
    if (!state.aiStatus?.enabled) {
      card.classList.add('hidden');
      return;
    }
    card.classList.remove('hidden');
    const form = $('#ai-search-form');
    const input = $('#ai-search-input');
    form?.addEventListener('submit', (e) => {
      e.preventDefault();
      requestAiParse();
    });
    $('#ai-examples')?.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ai-example]');
      if (!btn || !input) return;
      input.value = btn.dataset.aiExample || '';
      input.focus();
      requestAiParse();
    });
    $('#ai-search-preview')?.addEventListener('click', (e) => {
      if (e.target.closest('#ai-go-results')) {
        goToResultsFromForm();
      } else if (e.target.closest('#ai-edit-form')) {
        scrollToEl($('#bul'));
        toast('Kriterler forma işlendi; buradan düzenleyebilirsin.');
      } else if (e.target.closest('#ai-dismiss')) {
        state.aiParse = null;
        $('#ai-search-preview')?.classList.add('hidden');
      }
    });
    $('#ai-search-status')?.addEventListener('click', (e) => {
      if (e.target.closest('[data-ai-goto-form]')) {
        scrollToEl($('#bul'));
        $('#budget-min')?.focus();
      }
    });
  }

  async function requestAiParse() {
    if (state.aiParseBusy) return;
    const input = $('#ai-search-input');
    const query = String(input?.value || '').replace(/\s+/g, ' ').trim();
    if (!query) {
      showAiStatus('Bir cümle yazıp tekrar dene; örneğin “40 bin liraya kadar kamerası iyi bir telefon”.', 'warn');
      input?.focus();
      return;
    }
    state.aiParseBusy = true;
    const submit = $('#ai-search-submit');
    const preview = $('#ai-search-preview');
    if (submit) submit.disabled = true;
    preview?.classList.add('hidden');
    showAiStatus('İsteğin anlaşılıyor… Ücretsiz AI modeli yanıt veriyor, birkaç saniye sürebilir.', 'loading');
    try {
      const data = await postAi('/api/ai/parse', { query });
      const criteria = data.criteria || {};
      applyAiCriteria(criteria, data.interpretation || '');
      $('#ai-search-status')?.classList.add('hidden');
      renderAiPreview(criteria, data.interpretation || '', data);
    } catch (err) {
      console.error(err);
      preview?.classList.add('hidden');
      showAiStatus((err.message || 'Yapay zekâ isteği şu an yanıt veremedi.') + ' Normal arama formu aşağıda kullanılabilir.', 'error', true);
    } finally {
      state.aiParseBusy = false;
      if (submit) submit.disabled = false;
    }
  }

  /* ------------------------------ sonuç: AI yorumu ------------------------------ */
  function initAiResults() {
    const btn = $('#ai-explain-btn');
    btn?.addEventListener('click', requestTopExplain);
    if (!state.aiStatus?.enabled) $('#ai-explain-panel')?.classList.add('hidden');
  }

  function resetAiExplainPanel() {
    state.aiTopBusy = false;
    const panel = $('#ai-explain-panel');
    const body = $('#ai-explain-body');
    const note = $('#ai-explain-note');
    const btn = $('#ai-explain-btn');
    const label = btn?.querySelector('.btn-label');
    if (body) {
      body.classList.add('hidden');
      body.innerHTML = '';
    }
    note?.classList.add('hidden');
    if (btn) btn.disabled = false;
    if (label) label.textContent = 'Yorumu Oluştur';
    panel?.classList.add('hidden');
  }

  function aiSummaryHtml(s, phoneMap) {
    const p = phoneMap.get(String(s.id));
    const name = p?.name || s.id;
    const pros = Array.isArray(s.pros) && s.pros.length
      ? `<div class="ai-sum-list ai-pros"><span>Artılar</span><ul>${s.pros.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`
      : '';
    const cons = Array.isArray(s.cons) && s.cons.length
      ? `<div class="ai-sum-list ai-cons"><span>Dikkat</span><ul>${s.cons.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>`
      : '';
    return `<article class="ai-sum-card">
      <div class="ai-sum-head">
        <b>${esc(name)}</b>
        ${p?.price ? `<span class="ai-sum-price">${tl(p.price)}</span>` : ''}
      </div>
      <p class="ai-sum-text">${esc(s.summary)}</p>
      ${pros}${cons}
    </article>`;
  }

  async function requestTopExplain() {
    if (!state.aiStatus?.enabled || state.aiTopBusy) return;
    const top = [...state.items].sort((a, b) => a.rank - b.rank).slice(0, 3);
    if (!top.length) return;
    const btn = $('#ai-explain-btn');
    const body = $('#ai-explain-body');
    const note = $('#ai-explain-note');
    const label = btn?.querySelector('.btn-label');
    state.aiTopBusy = true;
    if (btn) btn.disabled = true;
    if (label) label.textContent = 'Yorum hazırlanıyor…';
    body?.classList.remove('hidden');
    note?.classList.add('hidden');
    if (body) body.innerHTML = '<div class="ai-explain-loading"><span class="ai-spinner"></span><span>Ücretsiz AI modeli yanıt hazırlıyor…</span></div>';
    try {
      const data = await postAi('/api/ai/explain', {
        phones: top.map(aiPhoneContextFromItem),
        criteria: aiCriteriaPayload(state.lastCriteria),
      });
      const phoneMap = new Map(top.map((it) => [String(it.id), { name: it.name, price: it.price?.bestPrice }]));
      if (body) body.innerHTML = `<div class="ai-sum-grid">${(data.summaries || []).map((s) => aiSummaryHtml(s, phoneMap)).join('')}</div>`;
      if (note) {
        note.textContent = `AI yorumu${data.model ? ' · ' + data.model : ''}${data.source === 'cache' ? ' · önbellekten' : ''}. Yalnızca bu sayfadaki puanlar ve kaynak veriler kullanıldı; teknik özellikler GSMArena, fiyatlar Akakçe kaynaklıdır.`;
        note.classList.remove('hidden');
      }
      if (label) label.textContent = 'Yeniden Oluştur';
    } catch (err) {
      console.error(err);
      if (body) body.innerHTML = `<div class="ai-error">${icon('warn')}<span>${esc(err.message || 'AI yorumu şu an oluşturulamadı. Normal sonuçlar etkilenmedi.')}</span></div>`;
      if (label) label.textContent = 'Tekrar Dene';
    } finally {
      state.aiTopBusy = false;
      if (btn) btn.disabled = false;
    }
  }

  async function requestDetailExplain(id, btn) {
    if (!state.aiStatus?.enabled) return;
    id = String(id || '');
    const box = document.querySelector(`[data-ai-detail-result="${id}"]`);
    if (!box || box.dataset.busy === '1') return;
    box.dataset.busy = '1';
    const label = btn?.querySelector('span');
    if (btn) btn.disabled = true;
    if (label) label.textContent = 'Yorum hazırlanıyor…';
    box.innerHTML = '<div class="ai-explain-loading"><span class="ai-spinner"></span><span>Ücretsiz AI modeli yanıt hazırlıyor…</span></div>';
    try {
      const item = state.items.find((x) => String(x.id) === id) || state.compare.get(id) || null;
      let detail = null;
      try { detail = await loadDetail(id); } catch { /* detay önbelleği yoksa elimizdeki bağlamla devam et */ }
      const phone = aiPhoneContextFromDetail(item, detail);
      const data = await postAi('/api/ai/explain', {
        phones: [phone],
        criteria: aiCriteriaPayload(state.lastCriteria),
      });
      const phoneMap = new Map([[String(id), { name: detail?.name || item?.name || id, price: detail?.price?.bestPrice ?? item?.price?.bestPrice }]]);
      box.innerHTML = `<div class="ai-sum-grid single">${(data.summaries || []).map((s) => aiSummaryHtml(s, phoneMap)).join('')}</div>
        <p class="ai-source-note">AI yorumu${data.model ? ' · ' + data.model : ''}. GSMArena/Akakçe verileri ve puanlara dayanır; satın almadan önce özellikleri doğrula.</p>`;
    } catch (err) {
      console.error(err);
      box.innerHTML = `<div class="ai-error">${icon('warn')}<span>${esc(err.message || 'AI yorumu alınamadı.')}</span></div>`;
    } finally {
      delete box.dataset.busy;
      if (btn) btn.disabled = false;
      if (label) label.textContent = 'Bu telefon için yorum al';
    }
  }

  /* ------------------------------ SONUÇ SAYFASI (sonuclar.html) ------------------------------ */
  function parseCriteriaFromUrl() {
    const params = new URLSearchParams(location.search);
    const brandSlugs = String(params.get('brands') || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    const brands = brandSlugs.filter((slug) => state.brands.some((b) => b.slug === slug));
    let min = numParam(params.get('min')) || 0;
    let max = numParam(params.get('max'));
    if (min && max && min > max) [min, max] = [max, min];
    const live = params.get('live');
    const foldableFlag = String(params.get('foldable') || '').toLowerCase();
    const foldable = foldableFlag === '1' || foldableFlag === 'true';

    let weights = {};
    if (params.get('w')) {
      try {
        const raw = JSON.parse(params.get('w'));
        for (const p of state.priorities) {
          const n = Number(raw?.[p.key]);
          if (Number.isFinite(n) && n > 0) weights[p.key] = Math.min(100, n);
        }
      } catch { weights = {}; }
    }
    if (!Object.keys(weights).length) {
      const prof = state.profiles.find((x) => x.key === params.get('p')) || state.profiles.find((x) => x.key === 'balanced') || state.profiles[0];
      if (prof) weights = { ...prof.weights };
    }
    if (!Object.keys(weights).length) weights = { ...state.weights };

    const matched = state.profiles.find((x) => sameWeights(x.weights, weights)) || null;
    return {
      brands, min, max, weights, live, foldable,
      p: matched?.key || params.get('p') || null,
      profileName: matched ? matched.name : 'Özel seçim',
      custom: !matched,
    };
  }

  function initResults() {
    const criteria = parseCriteriaFromUrl();
    state.lastCriteria = criteria;
    state.weights = { ...criteria.weights };
    renderCriteriaBar(criteria);
    bindResultsEvents();
    initAiResults();
    startSearch(criteria);
  }

  function criteriaBudgetText(c) {
    if (c.max == null) return c.min ? `${tl(c.min)} ve üzeri` : 'Sınır yok';
    return c.min ? `${tl(c.min)} – ${tl(c.max)}` : `${tl(c.max)}’ye kadar`;
  }

  /** Sonuç sayfasının üstündeki "aranan kriterler" çubuğu + düzenleme bağlantıları. */
  function renderCriteriaBar(c) {
    const wrap = $('#criteria-chips');
    if (!wrap) return;
    const chips = [];
    chips.push(`<span class="crit-chip">${icon('tag')} Bütçe: <b>${esc(criteriaBudgetText(c))}</b></span>`);
    if (c.foldable) chips.push(`<span class="crit-chip">${icon('display')} Model: <b>Katlanabilir</b></span>`);
    const brandTxt = c.brands.length
      ? (c.brands.length <= 3 ? c.brands.map((s) => state.brands.find((b) => b.slug === s)?.name || s).join(', ') : `${c.brands.length} marka`)
      : c.foldable ? 'Tüm katlanabilir markalar' : 'Tüm popüler markalar';
    chips.push(`<span class="crit-chip">${icon('display')} Marka: <b>${esc(brandTxt)}</b></span>`);
    chips.push(`<span class="crit-chip">${icon('balance')} Profil: <b>${esc(c.profileName)}</b></span>`);
    const entries = Object.entries(c.weights).filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]);
    for (const [key, w] of entries.slice(0, 4)) {
      chips.push(`<span class="crit-chip weight"><b>${esc(prioName(key))}</b> %${fmtWeight(w)}</span>`);
    }
    if (entries.length > 4) chips.push(`<span class="crit-chip more">+${entries.length - 4} öncelik daha</span>`);
    wrap.innerHTML = chips.join('');
    const edit = $('#edit-search-btn');
    if (edit) edit.href = buildEditUrl(c);
    const fresh = $('#new-search-btn');
    if (fresh) fresh.href = c.foldable ? 'katlanabilir.html#bul' : 'index.html#bul';
    if (c.foldable) {
      $$('#site-nav a').forEach((a) => {
        const on = a.getAttribute('href') === 'katlanabilir.html';
        a.classList.toggle('active', on);
        if (on) a.setAttribute('aria-current', 'page');
        else a.removeAttribute('aria-current');
      });
    }
    document.title = (c.foldable ? 'Katlanabilir Telefon Sonuçları' : 'Sonuçlar') + ' — En İyi Tel';
  }

  function bindResultsEvents() {
    $('#sort-select')?.addEventListener('change', (e) => {
      state.sort = e.target.value;
      renderList();
    });
    $('#empty-widen')?.addEventListener('click', () => {
      const c = state.lastCriteria || {};
      const next = { ...c, min: 0, max: c.max ? Math.ceil((c.max * 1.25) / 1000) * 1000 : null };
      location.href = buildResultsUrl(next);
    });
    $('#empty-clear')?.addEventListener('click', () => {
      const c = state.lastCriteria || {};
      location.href = buildResultsUrl({ ...c, brands: [] });
    });
    $('#compare-open')?.addEventListener('click', openCompareModal);
    $('#compare-clear')?.addEventListener('click', () => {
      state.compare.clear();
      syncCompareButtons();
      updateCompareBar();
    });
    $('#scan-retry-btn')?.addEventListener('click', () => {
      if (state.scanning) return;
      startSearch(state.lastCriteria || parseCriteriaFromUrl());
    });
  }

  /* ------------------------------ meta / istatistik ------------------------------ */
  function renderHeroStats(stats) {
    if (!stats) return;
    $('#stat-phones').textContent = stats.catalogPhones > 0 ? fmtNum(stats.catalogPhones) : '—';
    $('#stat-prices').textContent = stats.withPrice > 0 ? fmtNum(stats.withPrice) : '—';
  }

  function renderSourceStats(meta, stats) {
    const wrap = $('#source-stats');
    if (!wrap || !stats) return;
    const tiles = [
      [fmtNum(stats.catalogPhones), 'taranan telefon kaydı'],
      [fmtNum(stats.withPrice), 'canlı fiyatlı model'],
      [fmtNum(stats.withSpecs), 'teknik özellikli model'],
      [fmtNum(stats.lists), 'marka listesi'],
      [stats.lastPriceAt ? fmtShortDate(stats.lastPriceAt) : '—', 'son fiyat kontrolü'],
    ];
    wrap.innerHTML = tiles.map(([v, l]) => `<div class="stat-tile"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('');
  }

  /* ------------------------------ form: bütçe ------------------------------ */
  function renderBudgetPresets() {
    const wrap = $('#budget-presets');
    wrap.innerHTML = state.presets
      .map((p) => `<button type="button" class="chip" data-preset="${esc(p.key)}">${esc(p.label)}</button>`)
      .join('');
    highlightBudgetPreset();
  }

  function highlightBudgetPreset() {
    const curMin = state.min || 0;
    const curMax = state.max || null;
    $$('#budget-presets [data-preset]').forEach((btn) => {
      const p = state.presets.find((x) => x.key === btn.dataset.preset);
      const on = p && (p.min || 0) === curMin && (p.max || null) === curMax;
      btn.classList.toggle('active', !!on);
    });
    updateBudgetNote();
  }

  function syncBudgetInputs() {
    $('#budget-min').value = state.min ? fmtNum(state.min) : '';
    $('#budget-max').value = state.max ? fmtNum(state.max) : '';
    highlightBudgetPreset();
  }

  function updateBudgetNote() {
    const note = $('#budget-note');
    if (!note) return;
    const span = note.querySelector('span');
    if (state.max != null && state.min > state.max) {
      note.classList.add('warn');
      span.textContent = 'En az değeri en çok değerinden büyük; aramada otomatik yer değiştirilir.';
    } else if (state.max == null) {
      note.classList.remove('warn');
      span.textContent = 'Üst sınır yok: bütçene uyan tüm telefonlar listelenir.';
    } else {
      note.classList.remove('warn');
      span.textContent = 'Fiyatlar Akakçe’deki en düşük satıcı teklifine göre canlı kontrol edilir.';
    }
  }

  /* ------------------------------ form: markalar ------------------------------ */
  function renderBrands() {
    const wrap = $('#brand-chips');
    const foldablePage = PAGE === 'foldable';
    const sourceBrands = foldablePage ? state.brands.filter((b) => FOLDABLE_MAKERS.has(b.slug)) : state.brands;
    const popular = foldablePage ? sourceBrands.length : (state.meta?.popularBrandCount || 14);
    const list = sourceBrands.filter((b, i) => state.showAllBrands || i < popular || state.selectedBrands.has(b.slug));
    const allActive = state.selectedBrands.size === 0;
    wrap.innerHTML =
      `<button type="button" class="chip ${allActive ? 'active' : ''}" data-brand="" title="${foldablePage ? 'Tüm katlanabilir üreticileri' : 'Popüler markaların tamamı'}">Tümü</button>` +
      list
        .map(
          (b) =>
            `<button type="button" class="chip ${state.selectedBrands.has(b.slug) ? 'active' : ''}" data-brand="${esc(b.slug)}" aria-pressed="${state.selectedBrands.has(b.slug)}"><span class="brand-initial">${esc(b.name.charAt(0))}</span>${esc(b.name)}</button>`
        )
        .join('');
    const toggle = $('#brands-toggle');
    if (toggle) {
      toggle.classList.toggle('hidden', foldablePage);
      toggle.textContent = state.showAllBrands ? 'Daha az göster' : `Tüm markalar (${sourceBrands.length || ''})`;
      toggle.setAttribute('aria-expanded', String(state.showAllBrands));
    }
  }

  /* ------------------------------ form: profil & öncelikler ------------------------------ */
  const sameWeights = (a, b) => {
    const ka = Object.keys(a).filter((k) => a[k] > 0);
    const kb = Object.keys(b).filter((k) => b[k] > 0);
    if (ka.length !== kb.length) return false;
    return ka.every((k) => Math.abs((a[k] || 0) - (b[k] || 0)) < 0.001);
  };

  function activeProfileKey() {
    const p = state.profiles.find((x) => sameWeights(x.weights, state.weights));
    return p ? p.key : null;
  }

  function applyProfile(key, { silent = false } = {}) {
    const p = state.profiles.find((x) => x.key === key) || state.profiles[0];
    if (!p) return;
    state.lastProfileKey = p.key;
    // Dengeli: tüm kriterler seçili olmalı ve eşit pay almalı (%100 / kriter sayısı)
    if (p.key === 'balanced' && state.priorities.length) {
      const share = 100 / state.priorities.length;
      state.weights = Object.fromEntries(state.priorities.map((x) => [x.key, share]));
    } else {
      state.weights = { ...p.weights };
    }
    state.track = { lastKey: null, runKey: null, runDonor: null };
    state.manual = new Set();
    if (!silent) {
      renderProfiles();
      renderPriorities();
    }
  }

  /** Seçili (etkin) tüm kriterlerin yüzdesini eşitler: her biri %100 / seçili sayısı. */
  function equalizePriorities() {
    const keys = activeKeysInOrder();
    if (keys.length < 2) {
      toast('Eşitlenmek için en az iki kriter seçili olmalı.');
      return;
    }
    const share = 100 / keys.length;
    const already = keys.every((k) => Math.abs((state.weights[k] || 0) - share) < 0.005);
    state.track = { lastKey: null, runKey: null, runDonor: null };
    const count = WM.equalize(state.weights, prioOrder(), state.manual);
    renderPriorities();
    toast(already
      ? `Seçili ${count} kriter zaten eşit: her biri %${fmtWeight(share)}.`
      : `Seçili ${count} kriterin yüzdesi eşitlendi: her biri %${fmtWeight(share)}.`);
  }

  function renderProfiles() {
    const wrap = $('#profile-grid');
    const activeKey = activeProfileKey();
    wrap.innerHTML = state.profiles
      .map((p) => {
        const on = p.key === activeKey;
        return `<button type="button" class="profile-card ${on ? 'active' : ''}" data-profile="${esc(p.key)}" role="radio" aria-checked="${on}">
          <span class="p-icon">${icon(p.icon)}</span>
          <span class="p-check">${icon('check')}</span>
          <b>${esc(p.name)}</b>
          <small>${esc(p.desc || '')}</small>
        </button>`;
      })
      .join('');
  }

  const prioOrder = () => state.priorities.map((p) => p.key);
  const totalWeight = () => WM.sumWeights(state.weights);
  const activeKeysInOrder = () => WM.activeKeys(state.weights, prioOrder());
  const prioName = (key) => state.priorities.find((p) => p.key === key)?.name || key;

  /**
   * Öncelik satırları: her kriter için onay kutusu, yüzde kutusu (−/+), kaydırıcı.
   * Seçili profilin yüzdeleri burada hazır gelir; toplam her zaman %100'dür.
   * Etkin bir önceliğin üst sınırı 100 − (diğer etkin öncelik sayısı)dır; herkes en az %1 kalır.
   */
  function renderPriorities() {
    const wrap = $('#priority-grid');
    const n = activeKeysInOrder().length;
    const maxAllowed = n > 1 ? 100 - (n - 1) : 100;
    const minAllowed = n > 1 ? 1 : 100;
    wrap.innerHTML = state.priorities
      .map((p) => {
        const w = state.weights[p.key] || 0;
        const on = w > 0;
        const locked = on && n === 1; // tek öncelik: ağırlığı %100 olarak kilitli
        const tab = on && !locked ? '0' : '-1';
        const dis = locked ? 'disabled' : '';
        const lockTitle = locked ? 'Tek öncelikte ağırlık %100 olarak kalır; değiştirmek için başka bir öncelik ekle' : '';
        return `<div class="prio-row ${on ? 'active' : ''}" data-priority="${esc(p.key)}">
          <button type="button" class="prio-toggle" data-act="toggle" aria-pressed="${on}" title="${esc(p.desc || p.name)}">
            <span class="prio-check">${icon('check')}</span>
            <span class="prio-icon">${icon(p.icon)}</span>
            <span class="prio-name"><b>${esc(p.name)}</b><small>${esc(p.desc || '')}</small></span>
          </button>
          <input type="range" class="prio-slider" name="prio-range-${esc(p.key)}" min="${on ? minAllowed : 1}" max="${on ? maxAllowed : 100}" step="0.01" value="${on ? weightInputValue(w) : 0}" data-act="range" aria-label="${esc(p.name)} ağırlık kaydırıcısı" tabindex="${tab}" ${dis}>
          <div class="prio-control">
            <button type="button" class="step-btn" data-act="dec" aria-label="${esc(p.name)} yüzdesini azalt" title="${esc(lockTitle || '−5')}" tabindex="${tab}" ${dis}>−</button>
            <label class="pct-field" title="${esc(lockTitle)}"><input type="number" name="prio-input-${esc(p.key)}" inputmode="decimal" min="${on ? minAllowed : 0}" max="${on ? maxAllowed : 100}" step="0.01" value="${on ? weightInputValue(w) : 0}" data-act="input" aria-label="${esc(p.name)} yüzdesi" tabindex="${tab}" ${dis}><span>%</span></label>
            <button type="button" class="step-btn" data-act="inc" aria-label="${esc(p.name)} yüzdesini artır" title="${esc(lockTitle || '+5')}" tabindex="${tab}" ${dis}>+</button>
          </div>
        </div>`;
      })
      .join('');
    syncPriorityMeta();
  }

  /** Profil kartları, "Özel seçim" etiketi ve toplam yüzde göstergesini mevcut ağırlıklara göre eşitler. */
  function syncPriorityMeta() {
    const activeKey = activeProfileKey();
    $$('#profile-grid .profile-card').forEach((card) => {
      const on = card.dataset.profile === activeKey;
      card.classList.toggle('active', on);
      card.setAttribute('aria-checked', String(on));
    });
    const custom = activeKey === null;
    $('#custom-tag').classList.toggle('hidden', !custom);
    $('#priorities-reset').classList.toggle('hidden', !custom);

    const total = totalWeight();
    const n = activeKeysInOrder().length;
    $('#prio-summary').classList.toggle('warn', Math.abs(total - 100) > 0.01);
    $('#prio-total-value').textContent = `%${fmtWeight(total)}`;
    $('#prio-total-fill').style.width = `${Math.max(0, Math.min(100, total))}%`;
    $('#prio-note').textContent = n <= 1
      ? 'Tek öncelik seçili olduğu için ağırlığı %100’dür. Başka bir öncelik eklersen paylaşım otomatik dengelenir.'
      : 'Toplam her zaman %100 kalır: kaydırıcı ve +/− ile artırdığında fark önce en son değiştirdiğin öncelikten (o yoksa en yüksek paylıdan) düşülür. Kutuya elle yazdığın yüzdeler sabit kalır; dengeleme diğer önceliklerden yapılır.';
  }

  /** Etkin satırların yüzde kutusu ve kaydırıcısını mevcut ağırlıklarla eşitler (tam yeniden çizim yapmaz). */
  function syncWeightRows() {
    for (const p of state.priorities) {
      const row = $(`.prio-row[data-priority="${p.key}"]`);
      if (!row) continue;
      const w = state.weights[p.key];
      if (!(w > 0)) continue;
      const num = row.querySelector('input[data-act="input"]');
      const range = row.querySelector('input[data-act="range"]');
      if (num) num.value = weightInputValue(w);
      if (range) range.value = weightInputValue(w);
    }
    syncPriorityMeta();
  }

  /**
   * key'in yüzdesini hedefe çeker; farkı WeightModel kurallarıyla diğer önceliklere dağıtır.
   * Toplam her zaman %100 kalır. typed=true → sayı kutusuna elle yazıldı (değer sabitlenir).
   */
  function changePriorityTo(key, target, { typed = false } = {}) {
    const raw = Math.round(Number(target) * 100) / 100;
    if (!Number.isFinite(raw)) return;
    const current = state.weights[key] || 0;
    // Görünen iki ondalık değerle aynı sayı yazıldıysa (ör. Dengeli'de 8,33) dağılımı bozma
    if (Math.abs(raw - current) < 0.005) {
      if (typed) state.manual.add(key);
      syncWeightRows();
      return;
    }
    const n = activeKeysInOrder().length;
    const maxAllowed = n > 1 ? 100 - (n - 1) : 100;
    WM.adjust(state.weights, state.track, prioOrder(), state.manual, key, raw, { typed });
    // Sessizce kırpıldıysa (ör. 100 yazıldı ama en fazla 94 olabiliyorsa) kullanıcıyı bilgilendir
    if (raw > maxAllowed) toast(`Diğer öncelikler en az %1 kalmalı: ${prioName(key)} en fazla %${maxAllowed} olabilir.`);
    syncWeightRows();
  }

  /** −/+ düğmeleri: 5'er puanlık adım (sınırlar içinde kalır, toplam yine %100). */
  function stepPriority(key, delta) {
    const cur = state.weights[key] || 0;
    if (!(cur > 0)) return;
    const n = activeKeysInOrder().length;
    if (n <= 1) { toast('Tek öncelik seçiliyken ağırlığı %100 olarak kalır.'); return; }
    const maxAllowed = 100 - (n - 1);
    const target = Math.max(1, Math.min(maxAllowed, cur + delta));
    if (target === cur) {
      toast(delta > 0
        ? `${prioName(key)} en fazla %${maxAllowed} olabilir; diğer öncelikler en az %1 kalmalı.`
        : `${prioName(key)} en az %1 olabilir; tamamen kaldırmak için kutucuğunu boşalt.`);
      return;
    }
    changePriorityTo(key, target, { typed: false });
  }

  /** Pasif önceliği etkinleştirir: varsayılan %10 pay diğerlerinden (önce tercih edilenden) düşülür. */
  function togglePriorityOn(key) {
    WM.enable(state.weights, state.track, prioOrder(), state.manual, key, 10);
    renderPriorities();
  }

  /** Etkin önceliği kapatır: payı tercih edilen (yoksa en yüksek paylı) önceliğe aktarılır. */
  function togglePriorityOff(key) {
    const ok = WM.disable(state.weights, state.track, prioOrder(), state.manual, key);
    if (!ok) {
      toast('En az bir öncelik seçili kalmalı.');
      renderPriorities(); // görünümü mevcut duruma geri döndür (ör. 0 yazılan kutu 100 olsun)
      return;
    }
    renderPriorities();
  }

  function cleanWeights() {
    const out = {};
    for (const p of state.priorities) {
      const n = Number(state.weights[p.key]);
      if (Number.isFinite(n) && n > 0) out[p.key] = Math.min(100, n);
    }
    return Object.keys(out).length
      ? out
      : { ...(state.profiles.find((p) => p.key === 'balanced')?.weights || EQUAL_WEIGHTS) };
  }

  /* ------------------------------ arama akışı (sonuç sayfası) ------------------------------ */
  // Tarama başarısız olursa kısa aralıklarla otomatik yeniden dene (toplam 1 + 3 deneme)
  const MAX_SCAN_RETRIES = 3;
  const SCAN_RETRY_DELAYS = [800, 1800, 3200];

  function resetScanUI() {
    state.scan = { stage: 'idle', done: 0, total: 0, candidates: 0, found: 0, warnings: [], hitIds: new Set() };
    $('.scan-card').classList.remove('complete');
    $$('#scan-steps li').forEach((li) => li.classList.remove('active', 'done'));
    const bar = $('#scan-bar');
    bar.classList.remove('indeterminate');
    bar.style.width = '0%';
    $('#scan-title').textContent = 'Telefonlar taranıyor…';
    $('#scan-message').textContent = 'Bağlanıyor…';
    $('#scan-step-label').textContent = 'Adım 1 / 3 · Adayları topla';
    $('#scan-counter').textContent = '';
    $('#scan-now-text').textContent = 'Hazırlanıyor…';
    $('#scan-ticker').innerHTML = '';
    $('#scan-warnings').classList.add('hidden');
    $('#scan-warnings').innerHTML = '';
    $('#scan-retry')?.classList.add('hidden');
  }

  /** Sonuç sayfası açılır açılmaz URL'deki kriterlerle canlı taramayı başlatır. */
  async function startSearch(criteria, { retry = false } = {}) {
    if (state.scanning) return;
    if (!retry) {
      if (state.scanRetryTimer) {
        clearTimeout(state.scanRetryTimer);
        state.scanRetryTimer = null;
      }
      state.scanRetryCount = 0;
    }
    const c = criteria || state.lastCriteria || parseCriteriaFromUrl();
    state.lastCriteria = c;
    state.weights = { ...c.weights };

    // sıfırla
    const seq = ++state.searchSeq;
    state.scanning = true;
    state.items = [];
    state.summary = null;
    state.resultsReady = false;
    state.compare.clear();
    state.sort = 'match';
    const sortSel = $('#sort-select');
    if (sortSel) sortSel.value = 'match';
    updateCompareBar();
    resetScanUI();
    resetAiExplainPanel();
    $('#results').classList.add('hidden');
    $('#scan').classList.remove('hidden');

    const params = new URLSearchParams();
    if (c.brands.length) params.set('brands', c.brands.join(','));
    if (c.min > 0) params.set('min', String(c.min));
    if (c.max != null) params.set('max', String(c.max));
    params.set('w', JSON.stringify(c.weights));
    if (c.foldable) params.set('foldable', '1');
    if (c.live != null && c.live !== '') params.set('live', String(c.live));

    if (state.controller) state.controller.abort();
    const controller = new AbortController();
    state.controller = controller;

    try {
      const res = await fetch('/api/recommend?' + params.toString(), {
        signal: controller.signal,
        headers: { Accept: 'application/x-ndjson' },
      });
      if (!res.ok || !res.body) throw new Error('Sunucu yanıtı: ' + res.status);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        let idx;
        while ((idx = buf.indexOf('\n')) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line) continue;
          try {
            handleEvent(JSON.parse(line));
          } catch (err) {
            console.warn('Olay ayrıştırılamadı', err);
          }
        }
      }
      if (buf.trim()) {
        try { handleEvent(JSON.parse(buf)); } catch { /* yoksay */ }
      }
      if (state.scanning) finishScanWithoutDone();
    } catch (err) {
      if (err.name === 'AbortError') return;
      console.error(err);
      state.scanning = false;
      failScanWithRetry('Sunucuya ulaşılamadı ya da bağlantı koptu.');
    }
  }

  function finishScanWithoutDone() {
    state.scanning = false;
    if (state.resultsReady) {
      $('#scan').classList.add('hidden');
      $('#results').classList.remove('hidden');
      renderResults();
      scrollToEl($('#results'));
    } else {
      failScanWithRetry('Bağlantı beklenmedik şekilde sona erdi.');
    }
  }

  function failScan(message, { showRetry = false } = {}) {
    $('#scan-title').textContent = 'Tarama tamamlanamadı';
    $('#scan-message').textContent = message;
    $$('#scan-steps li').forEach((li) => li.classList.remove('active'));
    $('#scan-bar').classList.remove('indeterminate');
    $('#scan-bar').style.width = '0%';
    $('#scan-counter').textContent = '';
    const retryBox = $('#scan-retry');
    if (retryBox) retryBox.classList.toggle('hidden', !showRetry);
    toast(message);
  }

  /** Başarısız taramayı kısa bir gecikmeyle otomatik yeniden başlatır; denemeler bitince elle tekrar düğmesi gösterir. */
  function failScanWithRetry(message) {
    if (state.scanRetryCount >= MAX_SCAN_RETRIES) {
      failScan(`${message} Otomatik yeniden denemeler tükendi; aşağıdaki “Yeniden Tara” düğmesine basabilirsin.`, { showRetry: true });
      return;
    }
    const delay = SCAN_RETRY_DELAYS[state.scanRetryCount] ?? 3200;
    state.scanRetryCount++;
    const attempt = state.scanRetryCount;
    const totalAttempts = MAX_SCAN_RETRIES + 1;
    const seq = state.searchSeq;
    // Açık kalan eski akış varsa kapat; yeni deneme temiz başlasın
    try { state.controller?.abort(); } catch { /* yoksay */ }
    const seconds = Math.max(1, Math.round(delay / 1000));
    failScan(`${message} ${seconds} saniye içinde otomatik olarak yeniden taranıyor… (deneme ${attempt + 1}/${totalAttempts})`);
    clearTimeout(state.scanRetryTimer);
    state.scanRetryTimer = setTimeout(() => {
      state.scanRetryTimer = null;
      if (seq !== state.searchSeq) return; // bu arada başka arama başladıysa karışma
      startSearch(state.lastCriteria, { retry: true });
    }, delay);
  }

  function handleEvent(evt) {
    switch (evt.type) {
      case 'status': onStatus(evt); break;
      case 'warn': onWarn(evt); break;
      case 'candidates': onCandidates(evt); break;
      case 'hit': onHit(evt); break;
      case 'scan': onScan(evt); break;
      case 'results': onResults(evt); break;
      case 'done': onDone(evt); break;
      case 'error': onServerError(evt); break;
      default: break;
    }
  }

  function setStage(stage) {
    const idx = stage === 'done' ? 3 : Math.max(0, STAGE_ORDER.indexOf(stage));
    $$('#scan-steps li').forEach((li, i) => {
      li.classList.toggle('done', i < idx);
      li.classList.toggle('active', stage !== 'done' && i === idx);
    });
    const stepNo = stage === 'done' ? 3 : Math.min(3, idx + 1);
    $('#scan-step-label').textContent = `Adım ${stepNo} / 3 · ${STAGE_LABELS[stage] || ''}`;
    $('#scan-title').textContent = STAGE_TITLES[stage] || 'Telefonlar taranıyor…';
  }

  function setProgress({ pct, text, indeterminate }) {
    const bar = $('#scan-bar');
    bar.classList.toggle('indeterminate', !!indeterminate);
    if (!indeterminate) bar.style.width = `${Math.max(0, Math.min(100, pct || 0))}%`;
    if (text != null) $('#scan-counter').textContent = text;
  }

  function onStatus(evt) {
    if (evt.stage && evt.stage !== state.scan.stage) {
      state.scan.stage = evt.stage;
      setStage(evt.stage);
      if (evt.stage === 'enrich') setProgress({ pct: 0, text: '', indeterminate: true });
      if (evt.stage === 'score') setProgress({ pct: 100, text: '', indeterminate: false });
    }
    if (evt.message) $('#scan-message').textContent = evt.message;
    if (evt.stage === 'discover' && evt.progress && evt.progress.total) {
      setProgress({
        pct: (evt.progress.done / evt.progress.total) * 100,
        text: `${evt.progress.done} / ${evt.progress.total} marka`,
        indeterminate: false,
      });
    }
  }

  function onWarn(evt) {
    const msg = String(evt.message || '').trim();
    if (!msg) return;
    if (!state.scan.warnings.includes(msg)) state.scan.warnings.push(msg);
    const box = $('#scan-warnings');
    const shown = state.scan.warnings.slice(-2);
    const extra = state.scan.warnings.length - shown.length;
    box.innerHTML =
      shown.map((m) => `<div>${icon('warn')} ${esc(m)}</div>`).join('') +
      (extra > 0 ? `<div>+${extra} uyarı daha</div>` : '');
    box.classList.remove('hidden');
  }

  function onCandidates(evt) {
    state.scan.candidates = evt.total || 0;
    $('#scan-message').textContent = `${evt.message || ''} Şimdi fiyatlar ve teknik özellikler kontrol ediliyor…`.trim();
    setProgress({ pct: 100, text: `${fmtNum(evt.total)} aday`, indeterminate: false });
  }

  function onHit(evt) {
    const it = evt.item;
    if (!it || state.scan.hitIds.has(it.id)) return;
    state.scan.hitIds.add(it.id);
    state.scan.found++;
    const ticker = $('#scan-ticker');
    const row = document.createElement('div');
    row.className = 'tick-row';
    row.innerHTML = `<span class="tick-thumb">${it.image ? `<img src="${esc(it.image)}" alt="" width="30" height="30" referrerpolicy="no-referrer" loading="lazy" onerror="this.remove()">` : icon('display')}</span>
      <span class="tick-name">${esc(it.name)}</span>
      <span class="src-badge ${evt.source === 'live' ? 'live' : 'cache'}">${evt.source === 'live' ? 'canlı' : 'önbellek'}</span>
      <span class="tick-price">${tl(it.price)}</span>`;
    ticker.prepend(row);
    while (ticker.children.length > 5) ticker.lastElementChild.remove();
  }

  function onScan(evt) {
    const st = SCAN_STATUS[evt.status] || ['kontrol edildi', ''];
    const now = $('#scan-now-text');
    now.innerHTML = `${esc(evt.name)} <span class="now-status ${st[1]}">— ${esc(st[0])}</span>`;
    setProgress({
      pct: evt.total ? (evt.done / evt.total) * 100 : 0,
      text: `${evt.done} / ${evt.total} model`,
      indeterminate: evt.total === 0,
    });
  }

  function onResults(evt) {
    state.items = Array.isArray(evt.items) ? evt.items : [];
    state.summary = evt.summary || null;
    state.resultsReady = true;
    state.listLimit = 24;
    renderResults();
  }

  function onDone(evt) {
    state.scanning = false;
    if (evt.summary) state.summary = evt.summary;
    const s = state.summary || {};
    setStage('done');
    $('.scan-card').classList.add('complete');
    setProgress({ pct: 100, text: '', indeterminate: false });
    $('#scan-title').textContent = s.eligible > 0 ? `${s.eligible} uygun telefon bulundu!` : 'Tarama tamamlandı';
    $('#scan-message').textContent = s.eligible > 0
      ? `${s.scannedLive || 0} model canlı tarandı, ${s.fromCache || 0} model önbellekten geldi. En iyi eşleşmeler hazırlanıyor…`
      : 'Kriterlere uyan bir model çıkmadı; önerileri birazdan göstereceğiz.';
    const now = $('#scan-now-text');
    now.textContent = 'Tamamlandı';
    const seq = state.searchSeq;
    setTimeout(() => {
      if (seq !== state.searchSeq) return; // bu arada yeni bir arama başladıysa karışma
      $('#scan').classList.add('hidden');
      const results = $('#results');
      results.classList.remove('hidden');
      renderResults();
      scrollToEl(results);
    }, 520);
  }

  function onServerError(evt) {
    state.scanning = false;
    failScanWithRetry(evt.message || 'Sunucu tarafında bir hata oluştu.');
  }

  /* ------------------------------ sonuçlar ------------------------------ */
  function hlValue(it, label) {
    const h = (it.highlights || []).find((x) => x.label === label);
    return h ? h.value : '—';
  }
  function hlIcon(it, label) {
    const h = (it.highlights || []).find((x) => x.label === label);
    return h ? h.icon : 'star';
  }

  function ringSvg(pct, cls = '') {
    const r = 30;
    const c = 2 * Math.PI * r;
    const val = Math.max(0, Math.min(100, Number(pct) || 0));
    const off = c * (1 - val / 100);
    return `<div class="match-ring ${cls}" title="Kriterlerine uyum puanı: %${val}">
      <svg viewBox="0 0 70 70" aria-hidden="true">
        <defs><linearGradient id="ringGrad" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d4ff5c"/><stop offset="1" stop-color="#4fe3c1"/></linearGradient></defs>
        <circle class="ring-bg" cx="35" cy="35" r="${r}"/>
        <circle class="ring-val" cx="35" cy="35" r="${r}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${off.toFixed(1)}"/>
      </svg>
      <div class="ring-text"><b>${val}</b><span>uyum</span></div>
    </div>`;
  }

  function isCompared(id) {
    return state.compare.has(String(id));
  }

  function compareBtn(id, variant = 'ghost') {
    const on = isCompared(id);
    if (variant === 'icon') {
      return `<button type="button" class="icon-btn btn-compare ${on ? 'active' : ''}" data-action="compare" data-id="${esc(id)}" title="${on ? 'Karşılaştırmadan çıkar' : 'Karşılaştırmaya ekle'}" aria-label="${on ? 'Karşılaştırmadan çıkar' : 'Karşılaştırmaya ekle'}" aria-pressed="${on}">${icon('compare')}</button>`;
    }
    return `<button type="button" class="btn-ghost btn-sm btn-compare ${on ? 'active' : ''}" data-action="compare" data-id="${esc(id)}" aria-pressed="${on}">${icon('compare')} ${on ? 'Karşılaştırmada' : 'Karşılaştır'}</button>`;
  }

  function priceLink(it) {
    return it.price?.cheapest?.url || `https://www.akakce.com/arama/?q=${encodeURIComponent(it.name)}`;
  }

  function renderWinner(it) {
    const brandLine = [it.makerName, it.announced].filter(Boolean).join(' · ');
    const highlights = (it.highlights || []).slice(0, 6)
      .map((h) => `<div class="hl"><div class="hl-top">${icon(h.icon)}<span>${esc(h.label)}</span></div><b>${esc(h.value)}</b></div>`)
      .join('');
    const reasons = (it.reasons || []).map((r) => `<li><span class="ck">${icon('check')}</span><span>${esc(r)}</span></li>`).join('');
    const cautions = (it.cautions || []).map((c) => `<span class="caution">${icon('warn')}${esc(c)}</span>`).join('');
    const priceNote = [
      it.price?.storageGB ? `${it.price.storageGB} GB` : null,
      it.price?.offerCount ? `${it.price.offerCount} satıcı teklifi` : null,
      'Akakçe en düşük fiyat',
    ].filter(Boolean).join(' · ');

    return `<article class="winner-card" data-id="${esc(it.id)}">
      <div class="winner-badge">${icon('trophy')} En İyi Eşleşme</div>
      <div class="winner-top">
        <div class="winner-media">${imgHtml(it.image, it.name, { eager: true }) || `<div class="placeholder">${icon('display')}</div>`}</div>
        <div class="winner-info">
          <div class="winner-title-row">
            <div>
              <div class="winner-brand">${esc(brandLine)}</div>
              <h2 class="winner-name">${esc(it.name)}</h2>
            </div>
            ${ringSvg(it.match)}
          </div>
          <div class="price-row">
            <span class="price">${tl(it.price?.bestPrice)}</span>
            <span class="price-note"><span class="store-dot"></span>${esc(priceNote)}</span>
          </div>
          <div class="highlights">${highlights}</div>
          ${reasons ? `<div class="why"><h3>Neden bu telefon?</h3><ul>${reasons}</ul></div>` : ''}
          ${cautions ? `<div class="cautions">${cautions}</div>` : ''}
          <div class="card-actions">
            <button type="button" class="btn-primary btn-sm" data-action="detail" data-id="${esc(it.id)}">Detayları İncele ${icon('arrow')}</button>
            <a class="btn-ghost btn-sm btn-accent-ghost" href="${esc(priceLink(it))}" target="_blank" rel="noopener">${icon('external')} Akakçe'de Fiyatları Gör</a>
            ${compareBtn(it.id)}
          </div>
        </div>
      </div>
    </article>`;
  }

  function renderRunner(it) {
    const brandLine = [it.makerName, it.announced].filter(Boolean).join(' · ');
    const chips = [
      hlValue(it, 'Ekran'),
      hlValue(it, 'İşlemci'),
      hlValue(it, 'Batarya'),
    ].filter((x) => x && x !== '—').map((x) => `<span class="mini-chip">${esc(x)}</span>`).join('');
    return `<article class="runner-card" data-id="${esc(it.id)}">
      <div class="runner-head">
        <span class="rank-pill">#${it.rank}. sıra</span>
        ${ringSvg(it.match, 'xs')}
      </div>
      <div class="runner-body">
        <div class="runner-media">${imgHtml(it.image, it.name) || `<div class="placeholder">${icon('display')}</div>`}</div>
        <div class="runner-info">
          <div class="winner-brand">${esc(brandLine)}</div>
          <h2 class="runner-name">${esc(it.name)}</h2>
          <div class="runner-price">${tl(it.price?.bestPrice)}<small>Akakçe en düşük</small></div>
        </div>
      </div>
      <div class="runner-chips">${chips}</div>
      <div class="runner-actions">
        <button type="button" class="btn-ghost btn-sm" data-action="detail" data-id="${esc(it.id)}">${icon('info')} Detaylar</button>
        ${compareBtn(it.id, 'icon')}
        <a class="icon-link" href="${esc(priceLink(it))}" target="_blank" rel="noopener" title="Akakçe'de fiyatları gör" aria-label="Akakçe'de fiyatları gör">${icon('external')}</a>
      </div>
    </article>`;
  }

  /** Sonuç sayfasındaki özet satırı (kriterler üstteki çubukta; burada tarama istatistikleri var). */
  function resultsSubtitle() {
    const s = state.summary;
    if (!s) return '';
    const secs = Math.max(0.1, (s.elapsedMs || 0) / 1000);
    const parts = [
      `<b>${fmtNum(s.eligible)}</b> uygun model`,
      `${fmtNum(s.totalCandidates)} aday tarandı`,
      `${fmtNum(s.scannedLive || 0)} canlı sorgu`,
      `${secs.toFixed(1).replace('.', ',')} sn`,
    ];
    const updated = state.items.map((i) => i.price?.fetchedAt).filter(Boolean);
    const lastUpdate = updated.length ? Math.max(...updated) : s.timestamp;
    return `${parts.join(' <span class="sep">·</span> ')} <span class="sep">·</span> fiyatlar ${esc(fmtDate(lastUpdate))} itibarıyla`;
  }

  function renderResults() {
    const { items, summary } = state;
    $('#results-sub').innerHTML = resultsSubtitle();

    const podium = $('#podium');
    const empty = $('#empty-state');
    const all = $('#all-results');
    const aiPanel = $('#ai-explain-panel');

    if (!items.length) {
      podium.innerHTML = '';
      podium.classList.add('hidden');
      all.classList.add('hidden');
      aiPanel?.classList.add('hidden');
      empty.classList.remove('hidden');
      const c = state.lastCriteria || {};
      const s = summary || {};
      const range = c.max != null ? (c.min ? `${tl(c.min)} – ${tl(c.max)}` : `${tl(c.max)}’ye kadar`) : 'fark etmez';
      $('#empty-text').textContent = `Seçtiğin kriterlere uyan bir telefon bulunamadı (bütçe: ${range})${s.totalCandidates ? `. ${s.totalCandidates} aday tarandı` : ''}. Bütçeyi genişletmeyi ya da marka seçimini kaldırmayı dene.`;
      $('#empty-widen').classList.toggle('hidden', c.max == null);
      $('#empty-clear').classList.toggle('hidden', !(c.brands && c.brands.length));
      updateCompareBar();
      return;
    }

    empty.classList.add('hidden');
    podium.classList.remove('hidden');
    all.classList.remove('hidden');
    if (aiPanel) aiPanel.classList.toggle('hidden', !state.aiStatus?.enabled);

    const top = items.slice(0, 3);
    podium.className = 'podium' + (top.length === 1 ? ' solo' : top.length === 2 ? ' duo' : '');
    let html = renderWinner(top[0]);
    if (top.length > 1) {
      html += `<div class="runner-col">${top.slice(1).map(renderRunner).join('')}</div>`;
    }
    podium.innerHTML = html;

    renderList();
    renderInlineCompare();
    updateCompareBar();
  }

  function sortedItems() {
    const items = [...state.items];
    const sc = (it, k) => it.scores?.[k] ?? 0;
    switch (state.sort) {
      case 'price-asc': return items.sort((a, b) => a.price.bestPrice - b.price.bestPrice);
      case 'price-desc': return items.sort((a, b) => b.price.bestPrice - a.price.bestPrice);
      case 'value': return items.sort((a, b) => sc(b, 'value') - sc(a, 'value') || b.match - a.match);
      case 'performance': return items.sort((a, b) => sc(b, 'performance') - sc(a, 'performance') || b.match - a.match);
      case 'camera': return items.sort((a, b) => sc(b, 'camera') - sc(a, 'camera') || b.match - a.match);
      case 'battery': return items.sort((a, b) => sc(b, 'battery') - sc(a, 'battery') || b.match - a.match);
      case 'display': return items.sort((a, b) => sc(b, 'display') - sc(a, 'display') || b.match - a.match);
      case 'new': return items.sort((a, b) => (b.announcedTs || 0) - (a.announcedTs || 0));
      default: return items.sort((a, b) => a.rank - b.rank);
    }
  }

  function renderList() {
    const wrap = $('#result-list');
    const items = sortedItems();
    $('#result-count').textContent = String(state.items.length);
    const shown = items.slice(0, state.listLimit);
    const rest = items.length - shown.length;
    wrap.innerHTML = shown
      .map((it) => {
        const chips = [
          hlValue(it, 'Ekran'),
          hlValue(it, 'İşlemci'),
          hlValue(it, 'Batarya'),
          (hlValue(it, 'Kamera') || '').split(' + ')[0],
        ].filter((x) => x && x !== '—');
        const on = isCompared(it.id);
        return `<article class="result-row ${it.rank <= 3 ? 'top3' : ''}" data-id="${esc(it.id)}">
          <div class="rank">#${it.rank}</div>
          <div class="thumb">${imgHtml(it.image, it.name) || icon('display')}</div>
          <div class="row-main">
            <div class="row-title"><h4>${esc(it.name)}</h4><span class="brand-tag">${esc(it.makerName)}</span></div>
            <div class="row-chips">${chips.map((c) => `<span class="mini-chip">${esc(c)}</span>`).join('')}</div>
            <div class="match-bar" title="Kriterlerine uyum puanı"><div class="bar"><i style="width:${it.match}%"></i></div><span>%${it.match} uyum</span></div>
          </div>
          <div class="row-price"><b>${tl(it.price?.bestPrice)}</b><small>${it.price?.offerCount ? `${it.price.offerCount} teklif` : ''}</small></div>
          <div class="row-actions">
            <button type="button" class="icon-btn btn-compare ${on ? 'active' : ''}" data-action="compare" data-id="${esc(it.id)}" title="${on ? 'Karşılaştırmadan çıkar' : 'Karşılaştırmaya ekle'}" aria-label="Karşılaştırmaya ekle" aria-pressed="${on}">${icon('compare')}</button>
            <button type="button" class="icon-btn" data-action="detail" data-id="${esc(it.id)}" title="Detayları incele" aria-label="Detayları incele">${icon('info')}</button>
            <a class="icon-btn" href="${esc(priceLink(it))}" target="_blank" rel="noopener" title="Akakçe'de fiyatları gör" aria-label="Akakçe'de fiyatları gör">${icon('external')}</a>
          </div>
        </article>`;
      })
      .join('') +
      (rest > 0
        ? `<div class="show-more-wrap"><button type="button" class="btn-ghost" id="show-more-btn">Daha fazla göster (${rest} model daha)</button></div>`
        : '');
  }

  /* ------------------------------ karşılaştırma ------------------------------ */
  function syncCompareButtons() {
    $$('.btn-compare').forEach((btn) => {
      const on = isCompared(btn.dataset.id);
      btn.classList.toggle('active', on);
      btn.setAttribute('aria-pressed', String(on));
      if (btn.classList.contains('btn-ghost')) {
        btn.innerHTML = `${icon('compare')} ${on ? 'Karşılaştırmada' : 'Karşılaştır'}`;
      } else {
        const label = on ? 'Karşılaştırmadan çıkar' : 'Karşılaştırmaya ekle';
        btn.title = label;
        btn.setAttribute('aria-label', label);
      }
    });
  }

  function toggleCompare(id) {
    id = String(id);
    if (state.compare.has(id)) {
      state.compare.delete(id);
    } else {
      if (state.compare.size >= 3) {
        toast('En fazla 3 telefonu karşılaştırabilirsin.');
        return;
      }
      const it = state.items.find((x) => String(x.id) === id);
      if (!it) return;
      state.compare.set(id, it);
    }
    syncCompareButtons();
    updateCompareBar();
  }

  function updateCompareBar() {
    const bar = $('#compare-bar');
    const shown = state.resultsReady && state.compare.size > 0 && !$('#results').classList.contains('hidden');
    const show = shown && !state.scanning;
    bar.classList.toggle('hidden', !show);
    document.body.classList.toggle('has-compare', show);
    if (!show) return;

    const picks = [...state.compare.values()];
    $('#compare-picked').innerHTML =
      (picks.length === 1 ? '<span class="hint">Karşılaştırmak için en az 2 telefon seç:</span>' : '') +
      picks
        .map(
          (it) =>
            `<span class="picked-item">${it.image ? `<img src="${esc(it.image)}" alt="" width="24" height="24" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}<span>${esc(it.name)}</span><button type="button" data-action="uncompare" data-id="${esc(it.id)}" aria-label="${esc(it.name)} seçimini kaldır">${icon('x')}</button></span>`
        )
        .join('');
    const openBtn = $('#compare-open');
    openBtn.disabled = picks.length < 2;
    openBtn.innerHTML = `${icon('compare')} Karşılaştır${picks.length >= 2 ? ` (${picks.length})` : ''}`;
  }

  function cmpScoreCell(val) {
    const v = Math.max(0, Math.min(100, Number(val) || 0));
    return `<div class="cmp-score"><div class="bar"><i style="width:${v}%"></i></div><span>${v}</span></div>`;
  }

  function compareTableHtml(list) {
    if (!list.length) return '';
    const c = state.lastCriteria || {};
    const budgetTxt = c.max != null ? (c.min ? `${tl(c.min)} – ${tl(c.max)}` : `${tl(c.max)}’ye kadar`) : 'Sınır yok';
    const activeWeights = Object.entries(c.weights || {}).filter(([, w]) => w > 0).sort((a, b) => b[1] - a[1]);
    const prName = (k) => state.priorities.find((p) => p.key === k)?.name || k;

    const head = `<thead><tr><th>Karşılaştırma<span style="display:block;font-weight:500;color:var(--dim);font-size:.72rem;margin-top:2px">Bütçe: ${esc(budgetTxt)}</span></th>${list
      .map(
        (it) =>
          `<th><div class="cmp-prod"><span class="cmp-thumb">${imgHtml(it.image, it.name) || ''}</span><div><span class="cmp-rank">${it.rank === 1 ? '🏆 En iyi eşleşme' : `#${it.rank}. sıra`}</span><b>${esc(it.name)}</b><small>${esc(it.makerName)}${it.announced ? ` · ${esc(it.announced)}` : ''}</small></div></div></th>`
      )
      .join('')}</tr></thead>`;

    // Puan satırları (aktif öncelikler)
    const maxWeight = activeWeights[0]?.[1] || 1;
    const scoreRows = activeWeights
      .map(([key, w]) => {
        const cells = list
          .map((it) => {
            const n = it.scores?.[key] ?? 0;
            const b = (it.breakdown || []).find((x) => x.key === key);
            return `<td>${cmpScoreCell(n)}${b?.label ? `<small style="display:block;color:var(--muted);font-size:.74rem;margin-top:3px;line-height:1.4">${esc(b.label)}</small>` : ''}</td>`;
          })
          .join('');
        return `<tr><th>${esc(prName(key))} <span class="w-pill">%${fmtWeight(w)}</span></th>${cells}</tr>`;
      })
      .join('');

    const specRow = (label, fn) => {
      const cells = list
        .map((it) => {
          const { html, best } = fn(it);
          return `<td class="${best ? 'cmp-best' : ''}">${html}</td>`;
        })
        .join('');
      return `<tr><th>${esc(label)}</th>${cells}</tr>`;
    };

    const prices = list.map((it) => it.price?.bestPrice ?? Infinity);
    const minPrice = Math.min(...prices);
    const maxMatch = Math.max(...list.map((it) => it.match));

    const rows =
      specRow('Uyum puanı', (it) => ({ html: cmpScoreCell(it.match), best: it.match === maxMatch && list.length > 1 })) +
      specRow('Fiyat', (it) => ({
        html: `<b style="font-family:var(--font-display);font-size:1rem">${tl(it.price?.bestPrice)}</b><small style="display:block;color:var(--muted);font-size:.74rem">${it.price?.storageGB ? `${it.price.storageGB} GB · ` : ''}${it.price?.offerCount || 0} teklif</small>`,
        best: list.length > 1 && it.price?.bestPrice === minPrice,
      })) +
      specRow('Ekran', (it) => ({ html: esc(hlValue(it, 'Ekran')) })) +
      specRow('İşlemci', (it) => ({ html: esc(hlValue(it, 'İşlemci')) })) +
      specRow('Kamera', (it) => ({ html: esc(hlValue(it, 'Kamera')) })) +
      specRow('Batarya', (it) => ({ html: esc(hlValue(it, 'Batarya')) })) +
      specRow('Şarj', (it) => ({ html: esc(hlValue(it, 'Şarj')) })) +
      specRow('Ağırlık', (it) => ({ html: esc(hlValue(it, 'Ağırlık')) })) +
      specRow('Dayanıklılık', (it) => ({ html: esc(hlValue(it, 'Dayanıklılık')) })) +
      specRow('Yazılım', (it) => ({ html: esc(hlValue(it, 'Yazılım')) })) +
      specRow('Depolama', (it) => ({ html: esc(hlValue(it, 'Depolama')) })) +
      specRow('Öne çıkanlar', (it) => ({
        html: (it.reasons || []).slice(0, 3).map((r) => `<div style="margin-bottom:4px">${esc(r)}</div>`).join(''),
      })) +
      specRow('Dikkat', (it) => ({
        html: (it.cautions || []).length ? it.cautions.map((r) => `<div style="margin-bottom:4px;color:#ffd699">${esc(r)}</div>`).join('') : '<span style="color:var(--muted)">Belirgin bir eksik yok</span>',
      }));

    return `<table class="cmp-table">${head}<tbody>${scoreRows}${rows}</tbody></table>`;
  }

  function renderInlineCompare() {
    const box = $('#compare-inline');
    const body = $('#compare-inline-body');
    if (state.items.length < 2) {
      box.classList.add('hidden');
      body.innerHTML = '';
      return;
    }
    box.classList.remove('hidden');
    body.innerHTML = compareTableHtml(state.items.slice(0, 3));
  }

  function openCompareModal() {
    const list = [...state.compare.values()].sort((a, b) => a.rank - b.rank);
    if (list.length < 2) return;
    $('#compare-body').innerHTML = `
      <div class="cmp-modal-head">
        <h3 id="compare-title">Telefon karşılaştırma</h3>
        <p>${list.length} telefon, seçtiğin önceliklere göre yan yana. Yeşil değerler o satırdaki en iyi sonucu gösterir.</p>
      </div>
      <div class="compare-scroll" style="padding:0">${compareTableHtml(list)}</div>`;
    openModal('compare-modal');
  }

  /* ------------------------------ modallar ------------------------------ */
  function openModal(id) {
    const m = $('#' + id);
    if (!m) return;
    m.classList.remove('hidden');
    document.body.style.overflow = 'hidden';
    const body = $('.modal-body', m);
    if (body) body.scrollTop = 0;
  }

  function closeModal(m) {
    if (!m) return;
    m.classList.add('hidden');
    if (!$$('.modal:not(.hidden)').length) document.body.style.overflow = '';
  }

  async function loadDetail(id) {
    if (state.detailCache.has(id)) return state.detailCache.get(id);
    const res = await fetch('/api/phone/' + encodeURIComponent(id), { headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error('Detay alınamadı (' + res.status + ')');
    const data = await res.json();
    state.detailCache.set(id, data);
    return data;
  }

  function detailSkeleton() {
    return `<div class="dm-loading">
      <div style="display:flex;gap:18px;align-items:center">
        <div class="sk" style="width:170px;height:190px;border-radius:20px"></div>
        <div style="flex:1"><div class="sk" style="height:14px;width:32%;margin-bottom:10px"></div><div class="sk" style="height:26px;width:70%;margin-bottom:12px"></div><div class="sk" style="height:22px;width:40%"></div></div>
      </div>
      <div class="sk" style="height:12px;width:100%"></div><div class="sk" style="height:12px;width:86%"></div><div class="sk" style="height:12px;width:64%"></div>
      <div class="sk" style="height:150px;width:100%;margin-top:8px"></div>
    </div>`;
  }

  async function openDetail(id) {
    id = String(id);
    const item = state.items.find((x) => String(x.id) === id) || state.compare.get(id);
    const body = $('#detail-body');
    body.innerHTML = detailSkeleton();
    openModal('detail-modal');
    try {
      const detail = await loadDetail(id);
      body.innerHTML = renderDetail(item, detail);
    } catch (err) {
      console.error(err);
      body.innerHTML = `<div class="empty" style="border-style:solid"><div class="empty-icon">${icon('warn')}</div><h3>Detaylar yüklenemedi</h3><p>${esc(err.message)}</p><button type="button" class="btn-primary btn-sm" data-action="detail" data-id="${esc(id)}">Tekrar dene</button></div>`;
    }
  }

  const DETAIL_GROUPS = [
    ['Ekran', ['Display']],
    ['Performans', ['Platform']],
    ['Kamera', ['Main Camera', 'Selfie camera']],
    ['Batarya', ['Battery']],
    ['Bellek', ['Memory']],
    ['Gövde & Tasarım', ['Body']],
    ['Bağlantı', ['Comms']],
    ['Ses', ['Sound']],
    ['Özellikler', ['Features']],
    ['Genel', ['Launch', 'Misc']],
  ];

  function specValue(v) {
    return esc(String(v).replace(/\s*\|\s*/g, ' · '));
  }

  // GSMArena satır başlıklarının Türkçe karşılıkları
  const SPEC_LABEL_TR = {
    'Technology': 'Teknoloji', 'Speed': 'Hız', 'Announced': 'Duyuruldu', 'Status': 'Durum', 'Dimensions': 'Boyutlar',
    'Weight': 'Ağırlık', 'Build': 'Yapı', 'SIM': 'SIM', 'Other': 'Diğer', 'Type': 'Tür', 'Size': 'Boyut',
    'Resolution': 'Çözünürlük', 'Protection': 'Koruma', 'OS': 'İşletim sistemi', 'Chipset': 'Yonga seti',
    'CPU': 'İşlemci (CPU)', 'GPU': 'Grafik (GPU)', 'Card slot': 'Kart yuvası', 'Internal': 'Dahili depolama',
    'Features': 'Özellikler', 'Video': 'Video', 'Loudspeaker': 'Hoparlör', '3.5mm jack': '3.5 mm kulaklık girişi',
    'WLAN': 'Wi-Fi', 'Bluetooth': 'Bluetooth', 'Positioning': 'Konumlandırma', 'GPS': 'GPS', 'NFC': 'NFC',
    'Radio': 'FM radyo', 'USB': 'USB', 'Sensors': 'Sensörler', 'Charging': 'Şarj', 'Colors': 'Renkler',
    'Models': 'Model kodları', 'Price': 'Çıkış fiyatı', 'Performance': 'Performans', 'Display': 'Ekran',
    'Battery': 'Batarya', 'Triple': 'üçlü kamera', 'Quad': 'dörtlü kamera', 'Dual': 'çift kamera',
    'Single': 'tek kamera', 'Penta': 'beşli kamera',
  };
  const trSpecLabel = (label) => SPEC_LABEL_TR[label] || label;

  function renderDetail(item, detail) {
    if (!detail) return '';
    const f = detail.features || item?.features;
    const p = detail.price || item?.price || {};
    const highlights = item?.highlights || [];
    const reasons = item?.reasons || [];
    const cautions = item?.cautions || [];
    const breakdown = item?.breakdown || [];
    const brandLine = [detail.makerName || item?.makerName, detail.announced || item?.announced].filter(Boolean).join(' · ');
    const akakceUrl = p.cheapest?.url || `https://www.akakce.com/arama/?q=${encodeURIComponent(detail.name)}`;
    const gsmUrl = detail.url;

    const pills = [];
    if (f) {
      if (f.has5g) pills.push('5G');
      if (f.hasNfc) pills.push('NFC');
      if (f.audio?.stereo) pills.push('Stereo hoparlör');
      if (f.audio?.hasJack) pills.push('3.5 mm giriş');
      if (f.memory?.expandable) pills.push('microSD');
      if (f.water?.ip) pills.push(f.water.ip + (f.water.milStd ? ' + MIL-STD' : ''));
    }

    // Başlık
    let html = `<div class="dm-head">
      <div class="dm-media">${imgHtml(detail.image || item?.image, detail.name, { eager: true }) || `<div class="placeholder">${icon('display')}</div>`}</div>
      <div class="dm-info">
        <div class="dm-brand">${esc(brandLine)}</div>
        <h3 class="dm-name" id="detail-title">${esc(detail.name)}</h3>
        <div class="dm-price-row">
          <span class="dm-price">${tl(p.bestPrice)}</span>
          <span class="price-note"><span class="store-dot"></span>${esc([p.storageGB ? `${p.storageGB} GB` : null, p.offerCount ? `${p.offerCount} satıcı teklifi` : null, 'Akakçe en düşük fiyat'].filter(Boolean).join(' · '))}</span>
        </div>
        <div class="dm-actions">
          <a class="btn-primary btn-sm" href="${esc(akakceUrl)}" target="_blank" rel="noopener">${icon('external')} Akakçe'de Fiyatları Gör</a>
          ${gsmUrl ? `<a class="btn-ghost btn-sm" href="${esc(gsmUrl)}" target="_blank" rel="noopener">${icon('globe')} GSMArena'da İncele</a>` : ''}
          ${compareBtn(detail.id || item?.id, 'ghost')}
        </div>
        ${pills.length ? `<div class="dm-pills">${pills.map((x) => `<span class="mini-chip">${esc(x)}</span>`).join('')}</div>` : ''}
      </div>
    </div>`;

    // Yapay zekâ yorumu (isteğe bağlı, kaynak verilere dayalı)
    if (state.aiStatus?.enabled) {
      const aiId = String(detail.id || item?.id || '');
      html += `<div class="dm-section ai-detail-section">
        <div class="ai-detail-head">
          <h4>Yapay zekâ yorumu</h4>
          <button type="button" class="btn-ghost btn-sm" data-action="ai-detail" data-id="${esc(aiId)}">
            ${icon('spark')} <span>Bu telefon için yorum al</span>
          </button>
        </div>
        <div class="ai-detail-result" data-ai-detail-result="${esc(aiId)}"></div>
      </div>`;
    }

    // Neden bu? + puan kırılımı
    if (reasons.length || breakdown.length) {
      html += `<div class="dm-grid-2">
        <div class="dm-section dm-why">
          <h4>Neden bu telefon?</h4>
          <ul>${reasons.map((r) => `<li><span class="ck">${icon('check')}</span><span>${esc(r)}</span></li>`).join('')}</ul>
          ${cautions.length ? `<div class="cautions" style="margin-top:12px">${cautions.map((c) => `<span class="caution">${icon('warn')}${esc(c)}</span>`).join('')}</div>` : ''}
        </div>
        <div class="dm-section">
          <h4>Puan kırılımı <span style="text-transform:none;letter-spacing:0;font-weight:600">(0–100 kalite ölçeği)</span></h4>
          ${breakdown.map((b) => `<div class="bd-row">
            <div class="bd-name">${esc(b.name)} <span class="w-pill">%${fmtWeight(b.weight)}</span>${b.label ? `<small>${esc(b.label)}</small>` : ''}</div>
            <div class="bd-track"><i style="width:${Math.max(0, Math.min(100, b.norm))}%"></i></div>
            <div class="bd-val">${b.norm}</div>
          </div>`).join('')}
        </div>
      </div>`;
    }

    // Öne çıkan özellikler
    if (highlights.length) {
      html += `<div class="dm-section">
        <h4>Öne çıkan özellikler</h4>
        <div class="highlights" style="grid-template-columns:repeat(auto-fill,minmax(190px,1fr))">
          ${highlights.map((h) => `<div class="hl"><div class="hl-top">${icon(h.icon)}<span>${esc(h.label)}</span></div><b>${esc(h.value)}</b></div>`).join('')}
        </div>
      </div>`;
    }

    // Fiyat teklifleri
    const variants = p.variants || [];
    if (variants.length) {
      html += `<div class="dm-section">
        <h4>Fiyat teklifleri <span style="text-transform:none;letter-spacing:0;font-weight:600">(Akakçe · ${p.fetchedAt ? fmtShortDate(p.fetchedAt) : 'canlı'})</span></h4>
        ${variants.slice(0, 6).map((v) => `<a class="offer-row" href="${esc(v.url)}" target="_blank" rel="noopener">
          <span class="o-name">${esc(v.name)}</span>
          <span class="o-count">${v.offerCount ? `${v.offerCount} teklif` : ''}</span>
          <span class="o-price">${tl(v.price)}</span>
          ${icon('external')}
        </a>`).join('')}
      </div>`;
    }

    // GSMArena testleri
    const tests = detail.specs?.tests || {};
    const testTiles = [];
    if (tests.performance) testTiles.push(['Performans (AnTuTu / GeekBench)', tests.performance]);
    if (tests.display) testTiles.push(['Ekran parlaklığı (ölçülen)', tests.display]);
    if (tests.loudspeaker) testTiles.push(['Hoparlör ses seviyesi', tests.loudspeaker]);
    if (tests.battery) testTiles.push(['Batarya testi', tests.battery]);
    if (detail.specs?.priceText) testTiles.push(['Avrupa / ABD çıkış fiyatı', detail.specs.priceText]);
    if (testTiles.length) {
      html += `<div class="dm-section">
        <h4>GSMArena testleri</h4>
        <div class="test-grid">${testTiles.map(([l, v]) => `<div class="test-tile"><small>${esc(l)}</small><b>${specValue(v)}</b></div>`).join('')}</div>
      </div>`;
    }

    // Teknik özellikler
    const sections = detail.specs?.sections || {};
    const groupsHtml = [];
    const pushGroup = (title, rows) => {
      const visible = rows.filter(([label, value]) => value && !/^sar/i.test(label) && String(value).trim() !== '-');
      if (!visible.length) return;
      groupsHtml.push(`<div class="spec-group"><h5>${esc(title)}</h5><table class="spec-table">${visible
        .map(([label, value]) => `<tr><td>${esc(label)}</td><td>${specValue(value)}</td></tr>`)
        .join('')}</table></div>`);
    };
    // Bağlantı grubunu Network (yalnız Technology/Speed) + Comms birleşik göster
    const netRows = sections.Network ? Object.entries(sections.Network).filter(([k]) => /Technology|Speed/i.test(k)).map(([k, v]) => [trSpecLabel(k), v]) : [];
    const commsRows = sections.Comms ? Object.entries(sections.Comms).filter(([k]) => !/bands/i.test(k)).map(([k, v]) => [trSpecLabel(k), v]) : [];
    pushGroup('Bağlantı', [...netRows, ...commsRows]);
    for (const [title, secs] of DETAIL_GROUPS) {
      if (title === 'Bağlantı') continue;
      const rows = [];
      for (const sec of secs) {
        if (!sections[sec]) continue;
        for (const [label, value] of Object.entries(sections[sec])) {
          const isCam = sec === 'Main Camera' || sec === 'Selfie camera';
          const lbl = isCam ? `${sec === 'Selfie camera' ? 'Ön' : 'Arka'} ${trSpecLabel(label)}` : trSpecLabel(label);
          rows.push([lbl, value]);
        }
      }
      pushGroup(title, rows);
    }
    if (groupsHtml.length) {
      html += `<div class="dm-section">
        <h4>Teknik özellikler <span style="text-transform:none;letter-spacing:0;font-weight:600">(GSMArena${detail.specs?.specsAt ? ' · ' + fmtShortDate(detail.specs.specsAt) : ''})</span></h4>
        ${groupsHtml.join('')}
      </div>`;
    }

    html += `<p style="margin:18px 0 0;color:var(--dim);font-size:.76rem;line-height:1.5">Kaynaklar: GSMArena (teknik özellikler) ve Akakçe (fiyatlar). Fiyatlar bilgilendirme amaçlıdır; satın alma işlemi satıcıda tamamlanır.</p>`;
    return html;
  }

  /* ------------------------------ başlat ------------------------------ */
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
