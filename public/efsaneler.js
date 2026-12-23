/* ==========================================================================
   En İyi Tel — Efsaneler, kavgalar ve tartışmalar veri + arayüz mantığı
   Veri public/data/myths.json dosyasından yüklenir; arama/filtre mantığı burada.
   ========================================================================== */
(function (root) {
  'use strict';

  // Veri public/data/myths.json dosyasından yüklenir.
  let CATEGORIES = [];
  let VERDICTS = {};
  let MYTHS = [];

  const TR_MAP = { "İ": "i", "I": "i", "ı": "i", "Ğ": "g", "ğ": "g", "Ü": "u", "ü": "u", "Ş": "s", "ş": "s", "Ö": "o", "ö": "o", "Ç": "c", "ç": "c" };

  function normalize(text) {
    return String(text || "")
      .replace(/[İIıĞğÜüŞşÖöÇç]/g, (c) => TR_MAP[c] || c)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  /** Saf filtre fonksiyonu: sorgu (çok kelimeli, aksan duyarsız), kategori ve sonuç etiketi. */
  function filterMyths(list, { query = "", category = "all", verdict = "all" } = {}) {
    const source = Array.isArray(list) ? list : MYTHS;
    const q = normalize(query);
    const words = q ? q.split(/\s+/).filter(Boolean) : [];
    return source.filter((m) => {
      if (category && category !== "all" && m.category !== category) return false;
      if (verdict && verdict !== "all" && m.verdict !== verdict) return false;
      if (!words.length) return true;
      const hay = normalize([
        m.question, m.short, m.detail, m.tip, m.basis,
        ...(m.tags || []),
      ].join(" "));
      return words.every((w) => hay.includes(w));
    });
  }

  const Data = { CATEGORIES, VERDICTS, MYTHS, normalize, filterMyths };
  root.EfsanelerData = Data;
  if (typeof document === "undefined") return;

  /* ------------------------------ Arayüz ------------------------------ */
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const icon = (name) => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  let catByKey;
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  /** Efsane verisini public/data/myths.json dosyasından yükler. */
  async function loadData() {
    try {
      const res = await fetch("./data/myths.json");
      if (!res.ok) throw new Error("HTTP " + res.status);
      const json = await res.json();
      CATEGORIES = Array.isArray(json.categories) ? json.categories : [];
      VERDICTS = json.verdicts && typeof json.verdicts === "object" ? json.verdicts : {};
      MYTHS = Array.isArray(json.myths) ? json.myths : [];
      Object.assign(Data, { CATEGORIES, VERDICTS, MYTHS });
      root.EfsanelerData = Data;
    } catch (err) {
      console.warn("[efsaneler] Veri yüklenemedi:", err.message);
    }
    catByKey = new Map(CATEGORIES.map((c) => [c.key, c]));
  }

  function init() {
    const grid = $("#myth-grid");
    if (!grid) return;
    if (!MYTHS.length) {
      grid.innerHTML = '<p style="color:var(--muted);grid-column:1/-1">Efsane verileri yüklenemedi. Sayfayı yenileyip tekrar dene.</p>';
      return;
    }

    const state = { query: "", category: "all", verdict: "all" };
    const search = $("#myth-search");
    const clearBtn = $("#myth-clear");
    const catsWrap = $("#myth-cats");
    const verdictSel = $("#myth-verdict");
    const countEl = $("#myth-count");
    const empty = $("#myth-empty");
    const cards = new Map();

    // İstatistikler
    const catCount = CATEGORIES.length - 1;
    const totalEl = $("#myth-stat-total");
    const catEl = $("#myth-stat-cats");
    const verdictEl = $("#myth-stat-verdicts");
    if (totalEl) totalEl.textContent = String(MYTHS.length);
    if (catEl) catEl.textContent = String(catCount);
    if (verdictEl) verdictEl.textContent = String(Object.keys(VERDICTS).length);
    const pill = $("#nav-myth-count");
    if (pill) pill.textContent = `${MYTHS.length} efsane`;

    // Kategori çipleri
    const countByCat = {};
    for (const c of CATEGORIES) countByCat[c.key] = c.key === "all" ? MYTHS.length : MYTHS.filter((m) => m.category === c.key).length;
    if (catsWrap) {
      catsWrap.innerHTML = CATEGORIES.map((c) => `<button type="button" class="chip myth-cat-chip ${c.key === "all" ? "active" : ""}" data-cat="${esc(c.key)}" aria-pressed="${c.key === "all"}">
        ${icon(c.icon)}<span>${esc(c.name)}</span><span class="chip-count">${countByCat[c.key]}</span>
      </button>`).join("");
    }

    // Sonuç filtresi
    if (verdictSel) {
      verdictSel.innerHTML = `<option value="all">Tüm sonuçlar</option>` +
        Object.entries(VERDICTS).map(([k, v]) => `<option value="${k}">${esc(v.label)}</option>`).join("");
    }

    // Kartlar
    grid.innerHTML = MYTHS.map((m) => {
      const cat = catByKey.get(m.category) || { name: m.category, icon: "info" };
      const verdict = VERDICTS[m.verdict] || { label: m.verdict };
      return `<details class="myth-card" id="myth-${esc(m.id)}" data-cat="${esc(m.category)}" data-verdict="${esc(m.verdict)}">
        <summary class="myth-summary">
          <span class="myth-meta">
            <span class="myth-cat">${icon(cat.icon)}${esc(cat.name)}</span>
            <span class="verdict verdict-${esc(m.verdict)}">${esc(verdict.label)}</span>
          </span>
          <h2 class="myth-q">${esc(m.question)}</h2>
          <p class="myth-short">${esc(m.short)}</p>
          <span class="myth-open-hint">Detayı oku ${icon("chevron")}</span>
        </summary>
        <div class="myth-body">
          <p>${esc(m.detail)}</p>
          ${m.tip ? `<div class="myth-tip">${icon("check")}<span><b>Pratik tavsiye:</b> ${esc(m.tip)}</span></div>` : ""}
          ${m.basis ? `<p class="myth-basis">${icon("info")}<span><b>Dayanak:</b> ${esc(m.basis)}</span></p>` : ""}
        </div>
      </details>`;
    }).join("");
    $$(".myth-card", grid).forEach((el) => cards.set(el.dataset.cat + "|" + el.dataset.verdict + "|" + el.id, el));

    function applyFilters() {
      const filtered = filterMyths(MYTHS, state);
      const ids = new Set(filtered.map((m) => "myth-" + m.id));
      for (const el of cards.values()) el.hidden = !ids.has(el.id);
      if (countEl) {
        const total = MYTHS.length;
        countEl.textContent = filtered.length === total
          ? `${total} efsane gösteriliyor`
          : `${filtered.length} / ${total} efsane gösteriliyor`;
      }
      if (empty) empty.classList.toggle("hidden", filtered.length > 0);
      grid.classList.toggle("hidden", filtered.length === 0);
      if (clearBtn) clearBtn.classList.toggle("hidden", !state.query);
      if (catsWrap) {
        $$(".myth-cat-chip", catsWrap).forEach((btn) => {
          const on = btn.dataset.cat === state.category;
          btn.classList.toggle("active", on);
          btn.setAttribute("aria-pressed", String(on));
        });
      }
    }

    function setCategory(key) {
      state.category = key;
      applyFilters();
    }

    if (search) {
      search.addEventListener("input", () => {
        state.query = search.value;
        applyFilters();
      });
      search.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && search.value) {
          search.value = "";
          state.query = "";
          applyFilters();
        }
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        if (search) {
          search.value = "";
          search.focus();
        }
        state.query = "";
        applyFilters();
      });
    }
    if (catsWrap) {
      catsWrap.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-cat]");
        if (btn) setCategory(btn.dataset.cat);
      });
    }
    if (verdictSel) {
      verdictSel.addEventListener("change", () => {
        state.verdict = verdictSel.value;
        applyFilters();
      });
    }
    const resetBtn = $("#myth-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        state.query = "";
        state.category = "all";
        state.verdict = "all";
        if (search) search.value = "";
        if (verdictSel) verdictSel.value = "all";
        applyFilters();
      });
    }

    applyFilters();

    // Doğrudan bir efsaneye bağlantı (#myth-id) gelindiyse aç ve kaydır
    if (location.hash) {
      const target = document.getElementById(location.hash.slice(1));
      if (target && target.classList.contains("myth-card")) {
        target.open = true;
        const scroll = () => target.scrollIntoView({ block: "start" });
        if (typeof requestAnimationFrame === "function") requestAnimationFrame(scroll);
        else scroll();
      }
    }
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", () => loadData().then(init));
  else loadData().then(init);
})(typeof window !== "undefined" ? window : globalThis);
