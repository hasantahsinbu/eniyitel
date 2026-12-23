/* ==========================================================================
   En İyi Tel — Telefon özellikleri sözlüğü / "bu ne demek?" rehberi
   Veri public/data/terms.json dosyasından yüklenir; arama/filtre mantığı burada.
   ========================================================================== */
(function (root) {
  "use strict";

  // Veri public/data/terms.json dosyasından yüklenir.
  let CATEGORIES = [];
  let TERMS = [];

  const TR_MAP = { "İ": "i", "I": "i", "ı": "i", "Ğ": "g", "ğ": "g", "Ü": "u", "ü": "u", "Ş": "s", "ş": "s", "Ö": "o", "ö": "o", "Ç": "c", "ç": "c" };
  function normalize(text) {
    return String(text || "")
      .replace(/[İIıĞğÜüŞşÖöÇç]/g, (c) => TR_MAP[c] || c)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function filterTerms(list, { query = "", category = "all" } = {}) {
    const source = Array.isArray(list) ? list : TERMS;
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return source.filter((t) => {
      if (category && category !== "all" && t.category !== category) return false;
      if (!words.length) return true;
      const hay = normalize([t.term, t.short, t.detail, t.tip, t.example, ...(t.tags || [])].join(" "));
      return words.every((w) => hay.includes(w));
    });
  }

  const Data = { CATEGORIES, TERMS, normalize, filterTerms };
  root.SozlukData = Data;
  if (typeof document === "undefined") return;

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const icon = (name) => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  let catByKey;
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  /** Terim verisini public/data/terms.json dosyasından yükler. */
  async function loadData() {
    try {
      const res = await fetch("./data/terms.json");
      if (!res.ok) throw new Error("HTTP " + res.status);
      const json = await res.json();
      CATEGORIES = Array.isArray(json.categories) ? json.categories : [];
      TERMS = Array.isArray(json.terms) ? json.terms : [];
      Object.assign(Data, { CATEGORIES, TERMS });
      root.SozlukData = Data;
    } catch (err) {
      console.warn("[sozluk] Veri yüklenemedi:", err.message);
    }
    catByKey = new Map(CATEGORIES.map((c) => [c.key, c]));
  }

  function init() {
    const grid = $("#term-grid");
    if (!grid) return;
    if (!TERMS.length) {
      grid.innerHTML = '<p style="color:var(--muted);grid-column:1/-1">Terim verileri yüklenemedi. Sayfayı yenileyip tekrar dene.</p>';
      return;
    }

    const state = { query: "", category: "all" };
    const search = $("#term-search");
    const clearBtn = $("#term-clear");
    const catsWrap = $("#term-cats");
    const countEl = $("#term-count");
    const empty = $("#term-empty");

    const totalEl = $("#term-stat-total");
    const catEl = $("#term-stat-cats");
    if (totalEl) totalEl.textContent = String(TERMS.length);
    if (catEl) catEl.textContent = String(CATEGORIES.length - 1);
    const pill = $("#nav-term-count");
    if (pill) pill.textContent = `${TERMS.length} terim`;

    const countByCat = {};
    for (const c of CATEGORIES) countByCat[c.key] = c.key === "all" ? TERMS.length : TERMS.filter((t) => t.category === c.key).length;
    if (catsWrap) {
      catsWrap.innerHTML = CATEGORIES.map((c) => `<button type="button" class="chip myth-cat-chip ${c.key === "all" ? "active" : ""}" data-cat="${esc(c.key)}" aria-pressed="${c.key === "all"}">
        ${icon(c.icon)}<span>${esc(c.name)}</span><span class="chip-count">${countByCat[c.key]}</span>
      </button>`).join("");
    }

    grid.innerHTML = TERMS.map((t) => {
      const cat = catByKey.get(t.category) || { name: t.category, icon: "info" };
      return `<details class="info-card" id="term-${esc(t.id)}" data-cat="${esc(t.category)}">
        <summary class="info-summary">
          <span class="info-meta">
            <span class="info-cat">${icon(cat.icon)}${esc(cat.name)}</span>
            <span class="info-kind">Terim</span>
          </span>
          <h2 class="info-title">${esc(t.term)}</h2>
          <p class="info-short">${esc(t.short)}</p>
          <span class="info-open-hint">Ayrıntılı oku ${icon("chevron")}</span>
        </summary>
        <div class="info-body">
          <p>${esc(t.detail)}</p>
          <div class="info-tip">${icon("check")}<span><b>Neye bakmalısın?</b> ${esc(t.tip)}</span></div>
          ${t.example ? `<p class="info-basis">${icon("info")}<span><b>Örnek:</b> ${esc(t.example)}</span></p>` : ""}
        </div>
      </details>`;
    }).join("");

    function applyFilters() {
      const filtered = filterTerms(TERMS, state);
      const ids = new Set(filtered.map((t) => "term-" + t.id));
      $$(".info-card", grid).forEach((c) => { c.hidden = !ids.has(c.id); });
      if (countEl) {
        countEl.textContent = filtered.length === TERMS.length
          ? `${TERMS.length} terim gösteriliyor`
          : `${filtered.length} / ${TERMS.length} terim gösteriliyor`;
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

    if (search) {
      search.addEventListener("input", () => { state.query = search.value; applyFilters(); });
      search.addEventListener("keydown", (e) => {
        if (e.key === "Escape" && search.value) { search.value = ""; state.query = ""; applyFilters(); }
      });
    }
    if (clearBtn) {
      clearBtn.addEventListener("click", () => { if (search) { search.value = ""; search.focus(); } state.query = ""; applyFilters(); });
    }
    if (catsWrap) {
      catsWrap.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-cat]");
        if (btn) { state.category = btn.dataset.cat; applyFilters(); }
      });
    }
    const resetBtn = $("#term-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        state.query = ""; state.category = "all";
        if (search) search.value = "";
        applyFilters();
      });
    }

    applyFilters();

    if (location.hash) {
      const target = document.getElementById(location.hash.slice(1));
      if (target && target.classList.contains("info-card")) {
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
