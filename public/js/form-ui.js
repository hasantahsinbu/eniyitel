/* ==========================================================================
   En İyi Tel — ana sayfa formu: bütçe, markalar, profiller, öncelik ağırlıkları
   ========================================================================== */
import {
  $, $$, esc, icon, fmtNum, fmtShortDate, fmtWeight, weightInputValue, toast, sameWeights, EQUAL_WEIGHTS,
} from './util.js';
import { state, PAGE, FOLDABLE_MAKERS } from './state.js';

const wm = () => window.WeightModel; // public/weights.js — yüzde ağırlığı modeli (toplam daima %100)

/* ------------------------------ meta / istatistik ------------------------------ */
export function renderHeroStats(stats) {
  if (!stats) return;
  $('#stat-phones').textContent = stats.catalogPhones > 0 ? fmtNum(stats.catalogPhones) : '—';
  $('#stat-prices').textContent = stats.withPrice > 0 ? fmtNum(stats.withPrice) : '—';
}

export function renderSourceStats(meta, stats) {
  const wrap = $('#source-stats');
  if (!wrap || !stats) return;
  const tiles = [
    [fmtNum(stats.catalogPhones), 'taranan telefon kaydı'],
    [fmtNum(stats.withPrice), 'fiyat bilgisi olan model'],
    [fmtNum(stats.withSpecs), 'teknik özellikli model'],
    [fmtNum(stats.lists), 'marka listesi'],
    [stats.lastPriceAt ? fmtShortDate(stats.lastPriceAt) : '—', 'son fiyat kontrolü'],
  ];
  wrap.innerHTML = tiles.map(([v, l]) => `<div class="stat-tile"><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join('');
}

/* ------------------------------ form: bütçe ------------------------------ */
export function renderBudgetPresets() {
  const wrap = $('#budget-presets');
  wrap.innerHTML = state.presets
    .map((p) => `<button type="button" class="chip" data-preset="${esc(p.key)}">${esc(p.label)}</button>`)
    .join('');
  highlightBudgetPreset();
}

export function highlightBudgetPreset() {
  const curMin = state.min || 0;
  const curMax = state.max || null;
  $$('#budget-presets [data-preset]').forEach((btn) => {
    const p = state.presets.find((x) => x.key === btn.dataset.preset);
    const on = p && (p.min || 0) === curMin && (p.max || null) === curMax;
    btn.classList.toggle('active', !!on);
  });
  updateBudgetNote();
}

export function syncBudgetInputs() {
  $('#budget-min').value = state.min ? fmtNum(state.min) : '';
  $('#budget-max').value = state.max ? fmtNum(state.max) : '';
  highlightBudgetPreset();
}

export function updateBudgetNote() {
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
export function renderBrands() {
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
export function activeProfileKey() {
  const p = state.profiles.find((x) => sameWeights(x.weights, state.weights));
  return p ? p.key : null;
}

export function applyProfile(key, { silent = false } = {}) {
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
export function equalizePriorities() {
  const keys = activeKeysInOrder();
  if (keys.length < 2) {
    toast('Eşitlenmek için en az iki kriter seçili olmalı.');
    return;
  }
  const share = 100 / keys.length;
  const already = keys.every((k) => Math.abs((state.weights[k] || 0) - share) < 0.005);
  state.track = { lastKey: null, runKey: null, runDonor: null };
  const count = wm().equalize(state.weights, prioOrder(), state.manual);
  renderPriorities();
  toast(already
    ? `Seçili ${count} kriter zaten eşit: her biri %${fmtWeight(share)}.`
    : `Seçili ${count} kriterin yüzdesi eşitlendi: her biri %${fmtWeight(share)}.`);
}

export function renderProfiles() {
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

export const prioOrder = () => state.priorities.map((p) => p.key);
export const totalWeight = () => wm().sumWeights(state.weights);
export const activeKeysInOrder = () => wm().activeKeys(state.weights, prioOrder());
export const prioName = (key) => state.priorities.find((p) => p.key === key)?.name || key;

/**
 * Öncelik satırları: her kriter için onay kutusu, yüzde kutusu (−/+), kaydırıcı.
 * Seçili profilin yüzdeleri burada hazır gelir; toplam her zaman %100'dür.
 * Etkin bir önceliğin üst sınırı 100 − (diğer etkin öncelik sayısı)dır; herkes en az %1 kalır.
 */
export function renderPriorities() {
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
export function syncPriorityMeta() {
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
export function syncWeightRows() {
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
export function changePriorityTo(key, target, { typed = false } = {}) {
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
  wm().adjust(state.weights, state.track, prioOrder(), state.manual, key, raw, { typed });
  // Sessizce kırpıldıysa (ör. 100 yazıldı ama en fazla 94 olabiliyorsa) kullanıcıyı bilgilendir
  if (raw > maxAllowed) toast(`Diğer öncelikler en az %1 kalmalı: ${prioName(key)} en fazla %${maxAllowed} olabilir.`);
  syncWeightRows();
}

/** −/+ düğmeleri: 5'er puanlık adım (sınırlar içinde kalır, toplam yine %100). */
export function stepPriority(key, delta) {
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
export function togglePriorityOn(key) {
  wm().enable(state.weights, state.track, prioOrder(), state.manual, key, 10);
  renderPriorities();
}

/** Etkin önceliği kapatır: payı tercih edilen (yoksa en yüksek paylı) önceliğe aktarılır. */
export function togglePriorityOff(key) {
  const ok = wm().disable(state.weights, state.track, prioOrder(), state.manual, key);
  if (!ok) {
    toast('En az bir öncelik seçili kalmalı.');
    renderPriorities(); // görünümü mevcut duruma geri döndür (ör. 0 yazılan kutu 100 olsun)
    return;
  }
  renderPriorities();
}

export function cleanWeights() {
  const out = {};
  for (const p of state.priorities) {
    const n = Number(state.weights[p.key]);
    if (Number.isFinite(n) && n > 0) out[p.key] = Math.min(100, n);
  }
  return Object.keys(out).length
    ? out
    : { ...(state.profiles.find((p) => p.key === 'balanced')?.weights || EQUAL_WEIGHTS) };
}
