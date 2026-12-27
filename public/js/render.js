/* ==========================================================================
   En İyi Tel — sonuç çizimi, karşılaştırma, detay modalı
   ========================================================================== */
import {
  $, $$, esc, icon, tl, fmtNum, fmtDate, fmtShortDate, fmtWeight, imgHtml, toast, phonePath,
} from './util.js';
import { state } from './state.js';
import { loadDetail } from './api.js';
import { buildWatchButton } from './watchlist.js';
import { openModal, closeModal } from './modal.js';

export { openModal, closeModal };

/* ------------------------------ sonuçlar ------------------------------ */
function hlValue(it, label) {
  const h = (it.highlights || []).find((x) => x.label === label);
  return h ? h.value : '—';
}

function matchScoreHtml(pct, cls = '') {
  const val = Math.max(0, Math.min(100, Number(pct) || 0));
  return `<div class="match-score ${cls}" title="Kriterlerine uyum puanı: %${val}"><span>Uyum</span><b>%${val}</b></div>`;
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

function pageLink(it) {
  return it.path || phonePath(it.id, it.name);
}

function watchItem(it) {
  return {
    id: it.id,
    name: it.name,
    makerName: it.makerName || it.maker,
    image: it.image,
    path: pageLink(it),
    price: it.price?.bestPrice ?? null,
    offerCount: it.price?.offerCount ?? 0,
  };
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
            <h2 class="winner-name"><a href="${esc(pageLink(it))}">${esc(it.name)}</a></h2>
          </div>
          ${matchScoreHtml(it.match)}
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
          <a class="btn-ghost btn-sm" href="${esc(pageLink(it))}">${icon('info')} Telefon Sayfası</a>
          <a class="btn-ghost btn-sm btn-accent-ghost" href="${esc(priceLink(it))}" target="_blank" rel="noopener">${icon('external')} Akakçe'de Fiyatları Gör</a>
          ${buildWatchButton(watchItem(it), { variant: 'mini', label: 'İzlemeye Ekle', activeLabel: 'İzlemede' })}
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
      ${matchScoreHtml(it.match, 'xs')}
    </div>
    <div class="runner-body">
      <div class="runner-media">${imgHtml(it.image, it.name) || `<div class="placeholder">${icon('display')}</div>`}</div>
      <div class="runner-info">
        <div class="winner-brand">${esc(brandLine)}</div>
        <h2 class="runner-name"><a href="${esc(pageLink(it))}">${esc(it.name)}</a></h2>
        <div class="runner-price">${tl(it.price?.bestPrice)}<small>Akakçe en düşük</small></div>
      </div>
    </div>
    <div class="runner-chips">${chips}</div>
    <div class="runner-actions">
      <button type="button" class="btn-ghost btn-sm" data-action="detail" data-id="${esc(it.id)}">${icon('info')} Detaylar</button>
      <a class="icon-link" href="${esc(pageLink(it))}" title="Telefon sayfasını aç" aria-label="${esc(it.name)} telefon sayfasını aç">${icon('arrow')}</a>
      ${buildWatchButton(watchItem(it), { variant: 'icon' })}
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
  ];
  if (s.modeLabel) parts.push(`${esc(s.modeLabel)} mod`);
  if (s.noPrice) parts.push(`${fmtNum(s.noPrice)} modelde fiyat yok`);
  if (s.outOfBudget) parts.push(`${fmtNum(s.outOfBudget)} model bütçe dışı`);
  if (s.skipped || s.skippedModels) parts.push(`${fmtNum(s.skipped || s.skippedModels)} aday atlandı`);
  parts.push(`${secs.toFixed(1).replace('.', ',')} sn`);
  const updated = state.items.map((i) => i.price?.fetchedAt).filter(Boolean);
  const lastUpdate = updated.length ? Math.max(...updated) : s.timestamp;
  return `${parts.join(' <span class="sep">·</span> ')} <span class="sep">·</span> fiyatlar ${esc(fmtDate(lastUpdate))} itibarıyla`;
}

function renderMoreBar() {
  const box = $('#results-more');
  if (!box) return;
  const s = state.summary || {};
  const show = !!s.hasMore && !state.scanning && !!state.scan.sessionId;
  box.classList.toggle('hidden', !show);
  if (!show) return;
  const remaining = Math.max(0, Number(s.remaining) || 0);
  const next = Math.max(1, Math.min(Number(s.nextBatch) || Number(s.batchSize) || 15, remaining || 15));
  const title = $('#results-more-title');
  const text = $('#results-more-text');
  const label = $('#scan-more-label');
  if (title) title.textContent = s.stopped ? 'Tarama durduruldu' : 'Daha fazla model taranabilir';
  if (text) {
    const parts = [s.stopped ? 'Tarama senin isteğinle durduruldu' : null];
    parts.push(`${fmtNum(s.scannedLive || 0)} model canlı tarandı`);
    parts.push(`${fmtNum(remaining)} model kaldı`);
    if (s.skipped) parts.push(`${fmtNum(s.skipped)} aday arama sınırının dışında`);
    if (s.noPrice) parts.push(`${fmtNum(s.noPrice)} modelde fiyat bulunamadı`);
    if (s.outOfBudget) parts.push(`${fmtNum(s.outOfBudget)} model bütçe dışı`);
    text.textContent = parts.filter(Boolean).join(' · ');
  }
  if (label) label.textContent = `Daha fazla model tara (+${fmtNum(next)})`;
}

export function renderResults() {
  const { items, summary } = state;
  $('#results-sub').innerHTML = resultsSubtitle();
  renderMoreBar();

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
    const details = [];
    if (s.scannedLive != null && s.totalCandidates) details.push(`${fmtNum(s.scannedLive)} model canlı tarandı`);
    if (s.noPrice) details.push(`${fmtNum(s.noPrice)} modelde Akakçe'de fiyat bulunamadı`);
    if (s.outOfBudget) details.push(`${fmtNum(s.outOfBudget)} model bütçenin üzerinde`);
    if (s.belowBudget) details.push(`${fmtNum(s.belowBudget)} model bütçenin altında`);
    if (s.errors) details.push(`${fmtNum(s.errors)} modelde veri hatası`);
    const detailTxt = details.length ? ` ${details.join('; ')}.` : '';
    if (s.budgetSuggestion?.message) {
      $('#empty-text').textContent = `${s.budgetSuggestion.message}${details.length ? ` (${details.join(', ')})` : ''}`;
      const widen = $('#empty-widen');
      if (widen) {
        widen.classList.remove('hidden');
        widen.textContent = `Bütçeyi ${tl(s.budgetSuggestion.suggestedMax)} yap ve tekrar dene`;
      }
    } else {
      $('#empty-text').textContent = `Seçtiğin kriterlere uyan bir telefon bulunamadı (bütçe: ${range}).${detailTxt} Bütçeyi genişletmeyi ya da marka seçimini kaldırmayı dene.`;
      const widen = $('#empty-widen');
      if (widen) widen.textContent = 'Bütçeyi %25 genişlet ve tekrar dene';
      $('#empty-widen').classList.toggle('hidden', c.max == null);
    }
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

export function renderList() {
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
          <div class="row-title"><h4><a href="${esc(pageLink(it))}">${esc(it.name)}</a></h4><span class="brand-tag">${esc(it.makerName)}</span></div>
          <div class="row-chips">${chips.map((c) => `<span class="mini-chip">${esc(c)}</span>`).join('')}</div>
          <div class="match-bar" title="Kriterlerine uyum puanı"><div class="bar"><i style="width:${it.match}%"></i></div><span>%${it.match} uyum</span></div>
        </div>
        <div class="row-price"><b>${tl(it.price?.bestPrice)}</b><small>${it.price?.offerCount ? `${it.price.offerCount} teklif` : ''}</small></div>
        <div class="row-actions">
          <button type="button" class="icon-btn btn-compare ${on ? 'active' : ''}" data-action="compare" data-id="${esc(it.id)}" title="${on ? 'Karşılaştırmadan çıkar' : 'Karşılaştırmaya ekle'}" aria-label="Karşılaştırmaya ekle" aria-pressed="${on}">${icon('compare')}</button>
          ${buildWatchButton(watchItem(it), { variant: 'icon' })}
          <button type="button" class="icon-btn" data-action="detail" data-id="${esc(it.id)}" title="Detayları incele" aria-label="Detayları incele">${icon('info')}</button>
          <a class="icon-btn" href="${esc(pageLink(it))}" title="Telefon sayfasını aç" aria-label="${esc(it.name)} telefon sayfasını aç">${icon('arrow')}</a>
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
export function syncCompareButtons() {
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

export function toggleCompare(id) {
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

export function updateCompareBar() {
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
          `<span class="picked-item">${it.image ? `<img src="${esc(it.image)}" alt="" width="24" height="24" referrerpolicy="no-referrer">` : ''}<span>${esc(it.name)}</span><button type="button" data-action="uncompare" data-id="${esc(it.id)}" aria-label="${esc(it.name)} seçimini kaldır">${icon('x')}</button></span>`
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
        `<th><div class="cmp-prod"><span class="cmp-thumb">${imgHtml(it.image, it.name) || ''}</span><div><span class="cmp-rank">${it.rank === 1 ? `${icon('trophy')} En iyi eşleşme` : `#${it.rank}. sıra`}</span><b>${esc(it.name)}</b><small>${esc(it.makerName)}${it.announced ? ` · ${esc(it.announced)}` : ''}</small></div></div></th>`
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
  void maxWeight;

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

export function openCompareModal() {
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

export async function openDetail(id) {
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

function renderDetailHistory(history) {
  if (!history || !history.count || history.current == null) return '';
  const dir = history.direction || 'flat';
  const changeLabel = dir === 'flat'
    ? 'Değişim yok'
    : `${dir === 'down' ? '↓' : '↑'} ${tl(Math.abs(history.change))} (${fmtNum(Math.abs(history.changePct || 0), 1)}%)`;
  const recent = (history.points || []).slice(-6).reverse();
  const chart = history.svg ? `<div class="ph-chart-wrap">${history.svg}</div>` : '';
  const low30 = history.low30Price != null ? tl(history.low30Price) : null;
  const change30 = history.low30Price != null
    ? `${history.change30 < 0 ? '↓' : history.change30 > 0 ? '↑' : '·'} ${tl(Math.abs(history.change30))} (${fmtNum(Math.abs(history.change30Pct || 0), 1)}%)`
    : null;
  const recentHtml = recent.length
    ? `<div class="ph-table-wrap"><table class="ph-table"><thead><tr><th scope="col">Tarih</th><th scope="col">En düşük fiyat</th><th scope="col">Teklif</th></tr></thead><tbody>${recent.map((pt) => `<tr><td>${esc(fmtShortDate(pt.t))}</td><td><b>${esc(tl(pt.price))}</b></td><td>${pt.offerCount ? `${fmtNum(pt.offerCount)} teklif` : '—'}</td></tr>`).join('')}</tbody></table></div>`
    : '';
  return `<div class="dm-section price-history-section">
    <h4>${icon('chart')} Fiyat geçmişi <span style="text-transform:none;letter-spacing:0;font-weight:600">(Akakçe · ${fmtNum(history.count)} kayıt${history.spanDays ? ` · son ${fmtNum(history.spanDays)} gün` : ''})</span></h4>
    ${history.is30DayLow ? `<div class="watch-badges"><span class="watch-badge low">${icon('chart')} Son 30 günün en düşük fiyatı</span></div>` : ''}
    <div class="ph-stats">
      <div class="ph-stat"><small>Güncel</small><b>${esc(tl(history.current))}</b><span>${esc(fmtShortDate(history.updatedAt || history.last?.t) || '')}</span></div>
      <div class="ph-stat"><small>En düşük</small><b>${esc(tl(history.lowest?.price))}</b><span>${esc(fmtShortDate(history.lowest?.t) || '')}</span></div>
      <div class="ph-stat"><small>En yüksek</small><b>${esc(tl(history.highest?.price))}</b><span>${esc(fmtShortDate(history.highest?.t) || '')}</span></div>
      ${low30 ? `<div class="ph-stat"><small>30 gün en düşük</small><b>${esc(low30)}</b><span>${history.is30DayLow ? 'şu an en düşük' : 'son 30 gün'}</span></div>` : ''}
      <div class="ph-stat"><small>Ortalama</small><b>${esc(tl(history.average))}</b><span>${fmtNum(history.count)} nokta</span></div>
      <div class="ph-stat ph-change ${esc(dir)}"><small>İlk kayda göre</small><b>${esc(changeLabel)}</b><span>${esc(fmtShortDate(history.first?.t) || '')} → ${esc(fmtShortDate(history.updatedAt || history.last?.t) || '')}</span></div>
      ${change30 ? `<div class="ph-stat ph-change ${history.change30 < 0 ? 'down' : history.change30 > 0 ? 'up' : 'flat'}"><small>30 gün değişim</small><b>${esc(change30)}</b><span>son 30 gün</span></div>` : ''}
    </div>
    ${chart || `<p class="phone-empty-note">Grafik için en az iki farklı fiyat kaydı gerekir. Fiyat her güncellendiğinde geçmiş burada birikir.</p>`}
    ${recentHtml}
  </div>`;
}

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
        <a class="btn-ghost btn-sm" href="${esc(detail.path || phonePath(detail.id || item?.id, detail.name))}">${icon('arrow')} Telefon Sayfası</a>
        <button type="button" class="btn-ghost btn-sm" data-action="share-phone" data-share-url="${esc(location.origin + (detail.path || phonePath(detail.id || item?.id, detail.name)))}" data-share-title="${esc(detail.name)}">${icon('share')} <span>Paylaş</span></button>
        ${buildWatchButton({
          id: detail.id || item?.id,
          name: detail.name,
          makerName: detail.makerName || item?.makerName,
          image: detail.image || item?.image,
          path: detail.path || item?.path,
          price: p.bestPrice ?? null,
          offerCount: p.offerCount ?? 0,
        }, { variant: 'mini' })}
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

  // Fiyat geçmişi
  html += renderDetailHistory(detail.priceHistory);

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
