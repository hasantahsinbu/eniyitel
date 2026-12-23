/* ==========================================================================
   En İyi Tel — Telefon markalarının hikayeleri (veri + arayüz)
   Katalogdaki güncel markalar + tarihe karışmış / sektörden çekilmiş markalar.
   Veri public/data/brands.json dosyasından yüklenir; arama/filtre mantığı burada.
   ========================================================================== */
(function (root) {
  "use strict";

  // Veri public/data/brands.json dosyasından yüklenir.
  let STATUSES = [];
  let BRANDS = [];

  const TR_MAP = { "İ": "i", "I": "i", "ı": "i", "Ğ": "g", "ğ": "g", "Ü": "u", "ü": "u", "Ş": "s", "ş": "s", "Ö": "o", "ö": "o", "Ç": "c", "ç": "c" };
  function normalize(text) {
    return String(text || "")
      .replace(/[İIıĞğÜüŞşÖöÇç]/g, (c) => TR_MAP[c] || c)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .trim();
  }

  function filterBrands(list, { query = "", status = "all" } = {}) {
    const source = Array.isArray(list) ? list : BRANDS;
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return source.filter((b) => {
      if (status && status !== "all" && b.status !== status) return false;
      if (!words.length) return true;
      const hay = normalize([b.name, b.country, b.founded, b.short, b.story, b.legacy, ...(b.models || [])].join(" "));
      return words.every((w) => hay.includes(w));
    });
  }

  const Data = { STATUSES, BRANDS, normalize, filterBrands };
  root.MarkalarData = Data;
  if (typeof document === "undefined") return;

  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const icon = (name) => `<svg class="ic" aria-hidden="true"><use href="#i-${name}"/></svg>`;
  let statusByKey;
  const $ = (sel) => document.querySelector(sel);
  const $$ = (sel) => Array.from(document.querySelectorAll(sel));

  /** Marka verisini public/data/brands.json dosyasından yükler. */
  async function loadData() {
    try {
      const res = await fetch("./data/brands.json");
      if (!res.ok) throw new Error("HTTP " + res.status);
      const json = await res.json();
      STATUSES = Array.isArray(json.statuses) ? json.statuses : [];
      BRANDS = Array.isArray(json.brands) ? json.brands : [];
      Object.assign(Data, { STATUSES, BRANDS });
      root.MarkalarData = Data;
    } catch (err) {
      console.warn("[markalar] Veri yüklenemedi:", err.message);
    }
    statusByKey = new Map(STATUSES.map((s) => [s.key, s]));
  }

  function init() {
    const grid = $("#brand-grid");
    if (!grid) return;
    if (!BRANDS.length) {
      grid.innerHTML = '<p style="color:var(--muted);grid-column:1/-1">Marka verileri yüklenemedi. Sayfayı yenileyip tekrar dene.</p>';
      return;
    }

    const state = { query: "", status: "all" };
    const search = $("#brand-search");
    const clearBtn = $("#brand-clear");
    const catsWrap = $("#brand-cats");
    const countEl = $("#brand-count");
    const empty = $("#brand-empty");

    const totalEl = $("#brand-stat-total");
    const activeEl = $("#brand-stat-active");
    const withdrawnEl = $("#brand-stat-withdrawn");
    if (totalEl) totalEl.textContent = String(BRANDS.length);
    if (activeEl) activeEl.textContent = String(BRANDS.filter((b) => b.status === "active").length);
    if (withdrawnEl) withdrawnEl.textContent = String(BRANDS.filter((b) => b.status === "withdrawn").length);
    const pill = $("#nav-brand-count");
    if (pill) pill.textContent = `${BRANDS.length} marka hikayesi`;

    const countByStatus = {};
    for (const s of STATUSES) countByStatus[s.key] = s.key === "all" ? BRANDS.length : BRANDS.filter((b) => b.status === s.key).length;
    if (catsWrap) {
      catsWrap.innerHTML = STATUSES.map((s) => `<button type="button" class="chip myth-cat-chip ${s.key === "all" ? "active" : ""}" data-status="${esc(s.key)}" aria-pressed="${s.key === "all"}">
        <span>${esc(s.name)}</span><span class="chip-count">${countByStatus[s.key]}</span>
      </button>`).join("");
    }

    grid.innerHTML = BRANDS.map((b) => `<details class="info-card" id="brand-${esc(b.id)}" data-status="${esc(b.status)}">
      <summary class="info-summary">
        <span class="info-meta">
          <span class="info-cat">${icon("globe")}${esc(b.country)} · ${esc(b.founded)}</span>
          <span class="status-badge status-${esc(b.status)}">${esc(statusByKey.get(b.status)?.name || b.status)}</span>
        </span>
        <h2 class="info-title">${esc(b.name)}</h2>
        <p class="info-short">${esc(b.short)}</p>
        <span class="info-open-hint">Hikâyeyi oku ${icon("chevron")}</span>
      </summary>
      <div class="info-body">
        <p>${esc(b.story)}</p>
        <div class="info-models"><b>Öne çıkan modeller:</b> ${(b.models || []).map((m) => `<span class="mini-chip">${esc(m)}</span>`).join("")}</div>
        <div class="info-tip">${icon("star")}<span><b>Mirası:</b> ${esc(b.legacy)}</span></div>
      </div>
    </details>`).join("");

    function applyFilters() {
      const filtered = filterBrands(BRANDS, state);
      const ids = new Set(filtered.map((b) => "brand-" + b.id));
      $$(".info-card", grid).forEach((c) => { c.hidden = !ids.has(c.id); });
      if (countEl) {
        countEl.textContent = filtered.length === BRANDS.length
          ? `${BRANDS.length} marka gösteriliyor`
          : `${filtered.length} / ${BRANDS.length} marka gösteriliyor`;
      }
      if (empty) empty.classList.toggle("hidden", filtered.length > 0);
      grid.classList.toggle("hidden", filtered.length === 0);
      if (clearBtn) clearBtn.classList.toggle("hidden", !state.query);
      if (catsWrap) {
        $$(".myth-cat-chip", catsWrap).forEach((btn) => {
          const on = btn.dataset.status === state.status;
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
        const btn = e.target.closest("[data-status]");
        if (btn) { state.status = btn.dataset.status; applyFilters(); }
      });
    }
    const resetBtn = $("#brand-reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", () => {
        state.query = ""; state.status = "all";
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
