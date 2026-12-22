/* Codebrick Studio — Unified Blueprint Library Tab & 3D Inspector Modal */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const IS_STATIC = Boolean(window.CODEBRICK_STATIC_MODE);
  const STORAGE_KEY = "codebrick_bp_shortlist_v1";

  const POOL_LABELS = {
    v42_whitelist: "Codebrick-v4 Whitelist (1,040)",
    v42_dataset: "BrickDojo-v4 Pure-Real (2,088)",
    crafted_microset: "Crafted Micro-Set",
    ldraw_creative: "Creative MOCs & New Sets",
    omr_hd: "Real LEGO HD",
    st2b_hd: "ST2B HD (19 Classes)",
    "10k_train": "10k Train Pool",
    casebank_v2: "Casebank-v2",
    casebank_v1: "Casebank-v1",
  };

  const SOURCE_SHORT = {
    crafted_microset: "Crafted Micro-Set",
    LDraw_OMR: "Real LEGO · OMR",
    LDraw_Forum_MOC: "Community MOC",
    LDraw_Forum_Official: "Forum New Sets",
    GitHub_LDraw_MOC: "GitHub MOC",
    st2b_hd: "ST2B HD",
    StableText2Brick: "StableText2Brick",
    procedural_compact: "Procedural",
    workbenchmark: "WorkBenchMark",
    custom_design: "Custom Design",
    freeze_v1_dev_train: "v1 Dev Train",
    "APEX-MR": "APEX-MR",
  };

  const MODE_META = {
    omr_extended: { label: "OMR HD 100%", cls: "bp-mode-exact" },
    omr_extended_core: { label: "OMR HD Core", cls: "bp-mode-dp" },
    omr_exact: { label: "OMR Exact", cls: "bp-mode-exact" },
    omr_dp_retiled: { label: "OMR DP-Retiled", cls: "bp-mode-dp" },
    omr_cuboid_core: { label: "OMR Cuboid Core", cls: "bp-mode-core" },
    exact: { label: "Exact", cls: "bp-mode-std" },
    v1_adapted: { label: "v1 Adapted", cls: "bp-mode-dp" },
    v1_original: { label: "v1 Original", cls: "bp-mode-std" },
  };

  const state = {
    loaded: false,
    loading: false,
    summary: null,
    blueprints: [],
    byId: new Map(),
    geometries: {},
    decodedCache: new Map(),
    filtered: [],
    shownCount: 36,
    shortlist: new Set(),
    filters: {
      pool: "ALL",
      source: "ALL",
      mode: "ALL",
      search: "",
      sort: "default",
      goldOnly: true,
      oracleOnly: false,
      platesOnly: false,
      r1liteOnly: false,
      so101Only: false,
      fullSetOnly: false,
      bimanualOnly: false,
      shortlistOnly: false,
    },
    openId: null,
    viewer3d: null,
    autoSpin: true,
    bound: false,
  };

  function esc(s) {
    return String(s == null ? "" : s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function tr(key, fallback, vars) {
    const api = window.CodebrickI18n;
    if (!api || typeof api.t !== "function") {
      const base = typeof fallback === "string" ? fallback : String(key);
      if (!vars) return base;
      return base.replace(/\{(\w+)\}/g, (match, name) => (vars[name] != null ? String(vars[name]) : match));
    }
    return api.t(key, fallback, vars);
  }

  function poolLabel(pool) {
    return tr("bp.pool." + pool, POOL_LABELS[pool] || pool);
  }

  function sourceLabel(src, fallback) {
    return tr("bp.src." + src, SOURCE_SHORT[src] || fallback || src);
  }

  function modeLabel(mode) {
    const meta = MODE_META[mode];
    const key = mode === "exact" ? "bp.mode.exactLabel" : "bp.mode." + mode;
    return tr(key, meta ? meta.label : mode);
  }

  function showToast(msg) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(el._t);
    el._t = setTimeout(() => { el.hidden = true; }, 2200);
  }

  function loadShortlist() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr)) state.shortlist = new Set(arr.map(String));
      }
    } catch (_) {
      state.shortlist = new Set();
    }
  }

  function saveShortlist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify([...state.shortlist]));
    } catch (_) {}
    updateShortlistBadge();
  }

  function updateShortlistBadge() {
    const n = state.shortlist.size;
    const countEl = $("bp-shortlist-count");
    if (countEl) countEl.textContent = String(n);
    const statEl = $("bp-stat-shortlist-val");
    if (statEl) statEl.textContent = String(n);
    const btnExp = $("bp-export-shortlist");
    if (btnExp) btnExp.textContent = tr("bp.export", "Export ★ ({n})", { n });
  }

  function toggleShortlist(bpId) {
    if (!bpId) return;
    if (state.shortlist.has(bpId)) {
      state.shortlist.delete(bpId);
      showToast(tr("bp.toast.remove", "Removed from shortlist ({n} saved)", { n: state.shortlist.size }));
    } else {
      state.shortlist.add(bpId);
      showToast(tr("bp.toast.add", "★ Shortlisted ({n} saved)", { n: state.shortlist.size }));
    }
    saveShortlist();
    document.querySelectorAll(`.bp-star-btn[data-bp-id="${CSS.escape(bpId)}"]`).forEach((btn) => {
      const on = state.shortlist.has(bpId);
      btn.classList.toggle("starred", on);
      btn.textContent = on ? "★" : "☆";
      btn.setAttribute("aria-pressed", on ? "true" : "false");
    });
    if (state.openId === bpId) {
      const mb = $("bpm-star");
      if (mb) {
        const on = state.shortlist.has(bpId);
        mb.classList.toggle("starred", on);
        mb.textContent = on ? tr("bpm.shortlisted", "★ Shortlisted") : tr("bpm.shortlist", "☆ Shortlist");
      }
    }
    if (state.filters.shortlistOnly) applyFilters(false);
  }

  function exportShortlistJson() {
    const ids = [...state.shortlist];
    if (!ids.length) {
      showToast(tr("bp.toast.none", "No blueprints shortlisted yet — click ☆ on any card first."));
      return;
    }
    const items = ids.map((id) => state.byId.get(id)).filter(Boolean);
    const payload = {
      schema: "codebrick-blueprint-shortlist/1",
      exported_at: new Date().toISOString(),
      count: items.length,
      ids,
      blueprints: items.map((b) => ({
        id: b.id,
        display_id: b.display_id,
        pool: b.pool,
        split: b.split,
        source: b.source,
        import_mode: b.import_mode,
        title: b.title,
        pieces: b.pieces,
        layers: b.layers,
        set_number: b.set_number,
        set_title: b.set_title,
        theme: b.theme,
        year: b.year,
        submodel: b.submodel,
        cuboid_fraction: b.cuboid_fraction,
        so101_feasible: b.so101_feasible,
        r1lite_feasible: b.r1lite_feasible,
        panda_feasible: b.panda_feasible,
        dual_feasible: b.dual_feasible,
        oracle_ready: b.oracle_ready,
        eligible_embodiments: b.eligible_embodiments || [],
        has_plates: b.has_plates,
      })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `codebrick_blueprint_shortlist_${items.length}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(tr("bp.toast.exported", "Exported {n} shortlisted blueprints", { n: items.length }));
  }

  function decodeBlueprintGeometry(bpId) {
    if (state.decodedCache.has(bpId)) return state.decodedCache.get(bpId);
    const entry = state.geometries[bpId];
    if (!entry) return { baseplate_studs: [20, 20], bricks: [] };
    const plate = Array.isArray(entry.p) && entry.p.length >= 2 ? entry.p : [20, 20];
    const rows = Array.isArray(entry.b) ? entry.b : [];
    const matNames = ["solid", "transparent", "metallic"];
    const bricks = rows.map((r, i) => {
      const [w, h, cx, cy, z0p, hp, colToken, yaw, tcode, matCode, extraParam] = r;
      let type = `${hp === 1 ? "plate" : hp === 6 ? "pillar" : "brick"}_${w}x${h}`;
      let inverted = false;
      let legL = null;
      let hasTopStud = null;
      let wedgeSide = null;
      let topStudsL = null;
      if (tcode === "t") type = `tile_${w}x${h}`;
      else if (tcode === "rp") type = `round_plate_${w}x${h}`;
      else if (tcode === "rt") type = `round_tile_${w}x${h}`;
      else if (tcode === "rb") type = `round_brick_${w}x${h}`;
      else if (tcode === "s") { type = `slope_${w}x${h}${hp === 2 ? "_h2" : ""}`; topStudsL = extraParam; }
      else if (tcode === "si") { type = `slope_inv_${w}x${h}`; inverted = true; topStudsL = extraParam; }
      else if (tcode === "ar") { type = `arch_${w}x${h}`; legL = extraParam != null ? extraParam : 1; }
      else if (tcode === "pn") { type = `panel_${w}x${h}`; hasTopStud = false; }
      else if (tcode === "wn") { type = `window_${w}x${h}`; hasTopStud = true; }
      else if (tcode === "wl") { type = `wedge_left_${w}x${h}`; wedgeSide = -1; }
      else if (tcode === "wr") { type = `wedge_right_${w}x${h}`; wedgeSide = 1; }
      else if (tcode === "ws") { type = `wedge_sym_${w}x${h}`; wedgeSide = 0; }
      else if (tcode === "jp") { type = `jumper_${w}x${h}`; }

      let color = colToken || "light_gray";
      let rgb = null;
      if (typeof colToken === "string" && colToken.startsWith("#") && colToken.length === 7) {
        rgb = [
          parseInt(colToken.slice(1, 3), 16),
          parseInt(colToken.slice(3, 5), 16),
          parseInt(colToken.slice(5, 7), 16),
        ];
        color = colToken;
      }
      const obj = {
        id: `b_${String(i + 1).padStart(2, "0")}`,
        type,
        dimensions_studs: [w, h],
        center_xy_studs: [cx, cy],
        layer: Math.floor((z0p || 0) / 3),
        z_plates: z0p || 0,
        height_plates: hp || 3,
        color,
        yaw_index: yaw || 0,
      };
      if (rgb) obj.rgb = rgb;
      if (matCode) obj.material = matNames[matCode] || "solid";
      if (topStudsL != null) obj.top_studs_L = topStudsL;
      if (inverted) obj.inverted = true;
      if (legL != null) obj.leg_L = legL;
      if (hasTopStud != null) obj.has_top_stud = hasTopStud;
      if (wedgeSide != null) obj.wedge_side = wedgeSide;
      return obj;
    });
    const out = { baseplate_studs: plate, bricks };
    state.decodedCache.set(bpId, out);
    return out;
  }

  async function ensureLoaded() {
    if (state.loaded || state.loading) return;
    state.loading = true;
    const grid = $("bp-grid");
    if (grid) {
      grid.innerHTML = `<div class="bp-loading-state">${esc(tr("bp.loading", "Loading compiled blueprints & 3D CAD geometries…"))}</div>`;
    }
    try {
      const idxUrl = IS_STATIC ? "./data/blueprints.json" : "/api/blueprints";
      const geomUrl = IS_STATIC ? "./data/blueprints_geom.json" : "/api/blueprints_geom";
      const [idxResp, geomResp] = await Promise.all([
        fetch(idxUrl, { cache: IS_STATIC ? "default" : "no-store" }),
        fetch(geomUrl, { cache: "default" }),
      ]);
      if (!idxResp.ok) throw new Error(`Index HTTP ${idxResp.status}`);
      if (!geomResp.ok) throw new Error(`Geometry HTTP ${geomResp.status}`);
      const [idxData, geomData] = await Promise.all([idxResp.json(), geomResp.json()]);

      state.summary = idxData.summary || {};
      state.blueprints = Array.isArray(idxData.blueprints) ? idxData.blueprints : [];
      state.byId = new Map(state.blueprints.map((b) => [b.id, b]));
      state.geometries = geomData.geometries || {};
      state.loaded = true;

      const tabPill = $("tab-bp-count");
      if (tabPill) tabPill.textContent = state.blueprints.length.toLocaleString("en-US");

      renderStatsStrip();
      applyFilters(true);
      if (state.pendingOpenId && state.byId.has(state.pendingOpenId)) {
        const pid = state.pendingOpenId;
        state.pendingOpenId = null;
        openModal(pid);
      }
    } catch (err) {
      if (grid) {
        grid.innerHTML = `<div class="bp-loading-state bp-error">${esc(tr("bp.loadFail", "Failed to load Blueprint Library: {msg}", { msg: err.message }))}</div>`;
      }
    } finally {
      state.loading = false;
    }
  }

  function renderStatsStrip() {
    const strip = $("bp-stats-strip");
    if (!strip || !state.summary) return;
    const s = state.summary;
    const byP = s.by_pool || {};
    const byS = s.by_source || {};
    const cards = [
      { key: "v42wl", label: tr("bp.stat.v42wl", "★ V4 WHITELIST"), val: byP.v42_whitelist || 1040, sub: tr("bp.stat.v42wlSub", "Standalone complete real models"), accent: "teal", action: () => setQuickFilter({ pool: "v42_whitelist", source: "ALL", goldOnly: false, oracleOnly: false, shortlistOnly: false }) },
      { key: "v42ds", label: tr("bp.stat.v42ds", "BRICKDOJO PURE-REAL"), val: byP.v42_dataset || 2088, sub: tr("bp.stat.v42dsSub", "Zero-leakage isolated real pool"), accent: "green", action: () => setQuickFilter({ pool: "v42_dataset", source: "ALL", goldOnly: false, oracleOnly: false, shortlistOnly: false }) },
      { key: "v3", label: tr("bp.stat.v3", "★ CASEBANK-V3"), val: byP.casebank_v3 || 0, sub: tr("bp.stat.v3sub", "300 new HD tasks · 0 ST2B"), accent: "amber", action: () => setQuickFilter({ pool: "casebank_v3", source: "ALL", goldOnly: false, oracleOnly: false, shortlistOnly: false }) },
      { key: "crafted", label: tr("bp.stat.crafted", "CRAFTED MICRO-SETS"), val: byS.crafted_microset || byP.crafted_microset || 0, sub: tr("bp.stat.craftedSub", "115 Hand-crafted real designs"), accent: "teal", action: () => setQuickFilter({ pool: "ALL", source: "crafted_microset", goldOnly: false, oracleOnly: false, shortlistOnly: false }) },
      { key: "oracle", label: tr("bp.stat.oracle", "✓ ORACLE READY"), val: s.oracle_ready_count || 0, sub: tr("bp.stat.oracleSub", "{n} Real LEGO & MOC", { n: (s.oracle_ready_omr_hd_count || 0) + (s.oracle_ready_creative_count || 0) }), accent: "green", action: () => setQuickFilter({ pool: "ALL", source: "ALL", goldOnly: false, oracleOnly: true, shortlistOnly: false }) },
      { key: "all", label: tr("bp.stat.all", "ALL PURE ARCHIVE"), val: s.total || 0, sub: tr("bp.stat.allSub", "0 procedural templates"), action: () => setQuickFilter({ pool: "ALL", source: "ALL", goldOnly: false, oracleOnly: false, shortlistOnly: false }) },
      { key: "star", label: tr("bp.stat.star", "★ SHORTLISTED"), val: state.shortlist.size, valId: "bp-stat-shortlist-val", sub: tr("bp.stat.starSub", "Saved in browser"), accent: "amber", action: () => setQuickFilter({ pool: "ALL", source: "ALL", goldOnly: false, oracleOnly: false, shortlistOnly: true }) },
    ];
    strip.innerHTML = cards
      .map(
        (c) => `
      <button type="button" class="bp-stat-card ${c.accent ? `accent-${c.accent}` : ""}" data-stat-key="${c.key}">
        <span class="bp-stat-label">${esc(c.label)}</span>
        <strong class="bp-stat-val" ${c.valId ? `id="${c.valId}"` : ""}>${Number(c.val).toLocaleString("en-US")}</strong>
        <span class="bp-stat-sub">${esc(c.sub)}</span>
      </button>`
      )
      .join("");
    cards.forEach((c) => {
      const btn = strip.querySelector(`[data-stat-key="${c.key}"]`);
      if (btn) btn.onclick = c.action;
    });
  }

  function setQuickFilter(patch) {
    Object.assign(state.filters, patch);
    syncControlsFromState();
    applyFilters(true);
  }

  function syncControlsFromState() {
    const f = state.filters;
    document.querySelectorAll("#bp-pool-switch .seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.pool === f.pool);
    });
    document.querySelectorAll("#bp-source-switch .seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.source === f.source);
    });
    if ($("bp-mode")) $("bp-mode").value = f.mode;
    if ($("bp-sort")) $("bp-sort").value = f.sort;
    if ($("bp-search")) $("bp-search").value = f.search;
    if ($("bp-flt-gold")) $("bp-flt-gold").checked = f.goldOnly;
    if ($("bp-flt-oracle")) $("bp-flt-oracle").checked = f.oracleOnly;
    if ($("bp-flt-plates")) $("bp-flt-plates").checked = f.platesOnly;
    if ($("bp-flt-r1lite")) $("bp-flt-r1lite").checked = f.r1liteOnly;
    if ($("bp-flt-so101")) $("bp-flt-so101").checked = f.so101Only;
    if ($("bp-flt-fullset")) $("bp-flt-fullset").checked = f.fullSetOnly;
    if ($("bp-flt-bimanual")) $("bp-flt-bimanual").checked = f.bimanualOnly;
    if ($("bp-flt-shortlist")) $("bp-flt-shortlist").checked = f.shortlistOnly;
  }

  function applyFilters(resetPagination = true) {
    const f = state.filters;
    const q = f.search.trim().toLowerCase();

    let list = state.blueprints.filter((b) => {
      if (f.pool === "casebank_v3") {
        if (!b.casebank_v3) return false;
      } else if (f.pool === "v42_whitelist" || f.pool === "v42_dataset") {
        if (b.v42_pool !== f.pool && b.pool !== f.pool) return false;
      } else if (f.pool !== "ALL" && b.pool !== f.pool) return false;
      if (f.source !== "ALL" && b.source !== f.source) return false;
      if (f.mode !== "ALL" && b.import_mode !== f.mode) return false;
      if (f.goldOnly && b.quality_tier !== "gold") return false;
      if (f.oracleOnly && !b.oracle_ready) return false;
      if (f.platesOnly && !b.has_plates) return false;
      if (f.r1liteOnly && !b.r1lite_feasible) return false;
      if (f.so101Only && !b.so101_feasible) return false;
      if (f.fullSetOnly && !b.is_full_set) return false;
      if (f.bimanualOnly && !b.bimanual_support) return false;
      if (f.shortlistOnly && !state.shortlist.has(b.id)) return false;
      if (q) {
        const hay = [
          b.id,
          b.display_id,
          b.title,
          b.subtitle,
          b.set_number,
          b.set_title,
          b.theme,
          b.submodel,
          b.family,
          b.source_label,
          b.import_mode,
          ...(b.case_ids || []),
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const sourceOrder = {
      LDraw_OMR: 0,
      custom_design: 1,
      StableText2Brick: 2,
      procedural_compact: 3,
      workbenchmark: 4,
      "APEX-MR": 5,
      freeze_v1_dev_train: 6,
    };
    const modeOrder = {
      omr_extended: 0,
      omr_extended_core: 1,
      omr_exact: 2,
      omr_dp_retiled: 3,
      omr_cuboid_core: 4,
      v1_adapted: 5,
      exact: 6,
      v1_original: 7,
    };
    const poolOrder = { crafted_microset: 0, ldraw_creative: 1, omr_hd: 2, st2b_hd: 3, casebank_v1: 4, casebank_v2: 5, "10k_train": 6 };

    if (f.sort === "default") {
      // Interleave ST2B-HD categories (Car, Bus, Piano, Chair, Guitar, Tower...) so page 1 showcases all 19 classes!
      const st2bByCls = new Map();
      for (const item of list) {
        if (item.pool === "st2b_hd") {
          const cls = (item.title || "").split(" · ")[0] || "Other";
          if (!st2bByCls.has(cls)) st2bByCls.set(cls, []);
          st2bByCls.get(cls).push(item);
        }
      }
      const st2bRank = new Map();
      for (const [, arr] of st2bByCls) {
        arr.sort((x, y) => ((y.quality_score || 0) - (x.quality_score || 0)) || (y.pieces - x.pieces));
        arr.forEach((it, idx) => st2bRank.set(it.id, idx));
      }
      list.sort((a, b) => {
        const qa = a.quality_tier === "gold" ? 0 : a.quality_tier === "silver" ? 1 : 2;
        const qb = b.quality_tier === "gold" ? 0 : b.quality_tier === "silver" ? 1 : 2;
        if (qa !== qb) return qa - qb;
        const pa = poolOrder[a.pool] ?? 9;
        const pb = poolOrder[b.pool] ?? 9;
        if (pa !== pb) return pa - pb;
        if (a.pool === "st2b_hd" && b.pool === "st2b_hd") {
          const ra = st2bRank.get(a.id) ?? 999;
          const rb = st2bRank.get(b.id) ?? 999;
          if (ra !== rb) return ra - rb;
        }
        if ((b.quality_score || 0) !== (a.quality_score || 0)) return (b.quality_score || 0) - (a.quality_score || 0);
        return (b.pieces - a.pieces) || a.id.localeCompare(b.id);
      });
    } else if (f.sort === "pieces-desc") {
      list.sort((a, b) => (b.pieces - a.pieces) || a.id.localeCompare(b.id));
    } else if (f.sort === "pieces-asc") {
      list.sort((a, b) => (a.pieces - b.pieces) || a.id.localeCompare(b.id));
    } else if (f.sort === "cuboid-desc") {
      list.sort((a, b) => ((b.cuboid_fraction ?? -1) - (a.cuboid_fraction ?? -1)) || (b.pieces - a.pieces));
    } else if (f.sort === "year-desc") {
      list.sort((a, b) => ((b.year ?? -1) - (a.year ?? -1)) || (b.pieces - a.pieces));
    } else if (f.sort === "id") {
      list.sort((a, b) => a.display_id.localeCompare(b.display_id));
    }

    state.filtered = list;
    if (resetPagination) state.shownCount = 36;
    renderGrid();
  }

  function renderGrid() {
    const grid = $("bp-grid");
    const countEl = $("bp-filter-count");
    const moreWrap = $("bp-load-more-wrap");
    const moreBtn = $("bp-btn-load-more");
    if (!grid) return;

    const total = state.filtered.length;
    const shown = Math.min(total, state.shownCount);
    if (countEl) {
      countEl.textContent = tr("bp.showing", "Showing {shown} of {total} blueprints", { shown: shown.toLocaleString("en-US"), total: total.toLocaleString("en-US") });
    }

    if (!total) {
      grid.innerHTML = `<div class="bp-loading-state">${esc(tr("bp.empty", "No blueprints match the active filters. Try clearing search or toggling off a chip."))}</div>`;
      if (moreWrap) moreWrap.hidden = true;
      return;
    }

    const slice = state.filtered.slice(0, shown);
    grid.innerHTML = slice.map((b) => renderCardHtml(b)).join("");

    // Render crisp isometric thumbnails and bind click handlers
    const canvases = grid.querySelectorAll("canvas.bp-card-canvas");
    canvases.forEach((canvas) => {
      const bpId = canvas.dataset.bpId;
      if (bpId && typeof window.renderBlueprintThumb === "function") {
        const bpObj = decodeBlueprintGeometry(bpId);
        window.renderBlueprintThumb(canvas, bpObj, { width: 320, height: 196 });
      }
    });

    grid.querySelectorAll(".bp-card").forEach((card) => {
      const bpId = card.dataset.bpId;
      card.addEventListener("click", (e) => {
        if (e.target.closest(".bp-star-btn")) return;
        openModal(bpId);
      });
    });

    grid.querySelectorAll(".bp-star-btn").forEach((btn) => {
      btn.addEventListener("click", (e) => {
        e.stopPropagation();
        toggleShortlist(btn.dataset.bpId);
      });
    });

    if (moreWrap && moreBtn) {
      const rem = total - shown;
      moreWrap.hidden = rem <= 0;
      if (rem > 0) {
        const step = Math.min(36, rem);
        moreBtn.textContent = tr("bp.more", "Load {step} More ({rem} remaining)", { step, rem: rem.toLocaleString("en-US") });
      }
    }
  }

  function renderCardHtml(b) {
    const starred = state.shortlist.has(b.id);
    const modeInfo =
      b.pool === "crafted_microset"
        ? { label: tr("bp.badge.hand", "Hand-Crafted HD"), cls: "bp-mode-exact" }
        : b.pool === "st2b_hd"
        ? { label: tr("bp.badge.finished", "HD Finished"), cls: "bp-mode-exact" }
        : MODE_META[b.import_mode]
        ? { label: modeLabel(b.import_mode), cls: MODE_META[b.import_mode].cls }
        : { label: b.import_mode, cls: "bp-mode-std" };
    const poolCls =
      b.pool === "crafted_microset" ? "pool-crafted"
      : b.pool === "ldraw_creative" ? "pool-hd"
      : b.pool === "omr_hd" ? "pool-hd"
      : b.pool === "st2b_hd" ? "pool-st2bhd"
      : b.pool === "casebank_v1" ? "pool-v1"
      : b.pool === "casebank_v2" ? "pool-v2" : "pool-10k";
    const poolTxt =
      b.pool === "crafted_microset" ? tr("bp.badge.crafted", "Crafted")
      : b.pool === "ldraw_creative" ? (b.source === "LDraw_Forum_MOC" || b.source === "GitHub_LDraw_MOC" ? tr("bp.badge.moc", "Community MOC") : tr("bp.badge.forumNew", "Forum New Set"))
      : b.pool === "omr_hd" ? tr("bp.badge.hd", "Real LEGO HD")
      : b.pool === "st2b_hd" ? tr("bp.badge.st2b", "ST2B HD")
      : b.pool === "casebank_v1" ? `v1 · ${b.split.replace("v1_", "")}`
      : b.pool === "casebank_v2" ? `v2 · ${b.split.replace("v2_", "")}` : tr("bp.badge.10k", "10k Train");
    const srcTxt = sourceLabel(b.source, b.source_label);

    const tags = [];
    if (b.oracle_ready) tags.push(`<span class="bp-tag tag-oracle">${esc(tr("bp.tag.oracle", "✓ Oracle"))}</span>`);
    if (b.quality_tier === "gold") tags.push(`<span class="bp-tag tag-gold">${esc(tr("bp.tag.gold", "GOLD {n}", { n: b.quality_score || "" }))}</span>`);
    if (b.has_slopes) tags.push(`<span class="bp-tag tag-so101">${esc(tr("bp.tag.slopes", "Slopes"))}</span>`);
    if (b.has_arches) tags.push(`<span class="bp-tag tag-gold">${esc(tr("bp.tag.arches", "Arches"))}</span>`);
    if (b.has_panels) tags.push(`<span class="bp-tag tag-plate">${esc(tr("bp.tag.panels", "Panels"))}</span>`);
    if (b.has_wedges) tags.push(`<span class="bp-tag tag-so101">${esc(tr("bp.tag.wedges", "Wedges"))}</span>`);
    if (b.has_jumpers) tags.push(`<span class="bp-tag tag-bi">${esc(tr("bp.tag.jumper", "Jumper"))}</span>`);
    if (b.has_rounds) tags.push(`<span class="bp-tag tag-plate">${esc(tr("bp.tag.rounds", "Rounds"))}</span>`);
    if (b.has_tiles) tags.push(`<span class="bp-tag tag-bi">${esc(tr("bp.tag.tiles", "Tiles"))}</span>`);
    if (b.has_transparent) tags.push(`<span class="bp-tag tag-plate">${esc(tr("bp.tag.glass", "Glass"))}</span>`);
    if (!b.has_slopes && !b.has_tiles && b.has_plates) tags.push(`<span class="bp-tag tag-plate">${esc(tr("bp.tag.plates", "{n} plates", { n: b.plate_count }))}</span>`);
    if (b.so101_feasible) tags.push(`<span class="bp-tag tag-so101">SO-101</span>`);
    if (b.bimanual_support) tags.push(`<span class="bp-tag tag-bi">${esc(tr("bp.tag.bimanual", "Bimanual"))}</span>`);
    if (b.cuboid_fraction != null) {
      tags.push(`<span class="bp-tag tag-cuboid">${esc(tr("bp.tag.fit", "{n}% fit", { n: Math.round(b.cuboid_fraction * 100) }))}</span>`);
    }
    if (b.source === "LDraw_OMR" && !b.is_full_set) {
      tags.push(`<span class="bp-tag tag-frag">${esc(tr("bp.tag.sub", "Sub-part"))}</span>`);
    }

    const swatches = (b.colors || [])
      .slice(0, 6)
      .map((c) => `<span class="bp-swatch" style="background:${esc(c.hex)}" title="${esc(c.name)} ×${c.count}"></span>`)
      .join("");

    return `
      <article class="bp-card" data-bp-id="${esc(b.id)}" tabindex="0" role="button" aria-label="${esc(tr("bp.cardAria", "Inspect blueprint {title}", { title: b.title }))}">
        <div class="bp-canvas-wrap">
          <canvas class="bp-card-canvas" data-bp-id="${esc(b.id)}"></canvas>
          <div class="bp-card-top-badges">
            <span class="bp-pool-badge ${poolCls}">${esc(poolTxt)}</span>
            <span class="bp-mode-badge ${modeInfo.cls}">${esc(modeInfo.label)}</span>
          </div>
          <button type="button" class="bp-star-btn ${starred ? "starred" : ""}" data-bp-id="${esc(b.id)}"
            title="${esc(tr("bp.starTitle", "Toggle shortlist"))}" aria-pressed="${starred ? "true" : "false"}">${starred ? "★" : "☆"}</button>
          <div class="bp-card-bottom-overlay">
            <span class="bp-pieces-pill mono">${esc(tr("bp.pcsLayers", "{p} pcs · {l}L", { p: b.pieces, l: b.layers }))}</span>
            <div class="bp-swatches">${swatches}</div>
          </div>
        </div>
        <div class="bp-card-body">
          <div class="bp-card-kicker">
            <span class="bp-src-label ${b.source === "LDraw_OMR" ? "src-omr" : ""}">${esc(srcTxt)}</span>
            <span class="bp-id-mini mono" title="${esc(b.display_id)}">${esc(b.display_id.length > 26 ? b.display_id.slice(0, 25) + "…" : b.display_id)}</span>
          </div>
          <h3 class="bp-card-title" title="${esc(b.title)}">${esc(b.title)}</h3>
          <p class="bp-card-sub" title="${esc(b.subtitle || "")}">${esc(b.subtitle || "—")}</p>
          ${tags.length ? `<div class="bp-card-tags">${tags.join("")}</div>` : ""}
        </div>
      </article>
    `;
  }

  /* ==================== MODAL 5: 3D BLUEPRINT INSPECTOR ==================== */
  function destroyViewer3d() {
    if (state.viewer3d) {
      try { state.viewer3d.destroy(); } catch (_) {}
      state.viewer3d = null;
    }
  }

  function openModal(bpId) {
    const b = state.byId.get(bpId);
    const modal = $("bp-modal");
    if (!b || !modal) return;

    state.openId = bpId;
    modal.hidden = false;

    const idxInFiltered = state.filtered.findIndex((x) => x.id === bpId);
    if ($("bpm-pos")) {
      $("bpm-pos").textContent = idxInFiltered >= 0 ? `${idxInFiltered + 1} / ${state.filtered.length}` : "";
    }
    if ($("bpm-kicker")) {
      $("bpm-kicker").textContent = `${poolLabel(b.pool)} · ${sourceLabel(b.source, b.source_label)} · ${b.import_mode}`;
    }
    if ($("bpm-title")) $("bpm-title").textContent = b.title;
    if ($("bpm-subtitle")) $("bpm-subtitle").textContent = b.subtitle || b.display_id;

    const starBtn = $("bpm-star");
    if (starBtn) {
      const on = state.shortlist.has(bpId);
      starBtn.classList.toggle("starred", on);
      starBtn.textContent = on ? tr("bpm.shortlisted", "★ Shortlisted") : tr("bpm.shortlist", "☆ Shortlist");
    }

    const bpGeom = decodeBlueprintGeometry(bpId);
    const bricks = bpGeom.bricks || [];
    const maxLayer = Math.max(0, ...bricks.map((x) => Math.floor(x.layer ?? 0)));

    // Layer & Explode controls
    const layerSlider = $("bpm-layer");
    const layerVal = $("bpm-layer-val");
    const explodeSlider = $("bpm-explode");
    const explodeVal = $("bpm-explode-val");
    const inspEl = $("bpm-brick-info");

    if (layerSlider) {
      layerSlider.max = String(maxLayer);
      layerSlider.value = String(maxLayer);
    }
    if (layerVal) layerVal.textContent = tr("bpm.layerPcs", "L0–L{l} ({n} pcs)", { l: maxLayer, n: bricks.length });
    if (explodeSlider) explodeSlider.value = "0";
    if (explodeVal) explodeVal.textContent = "0%";
    if (inspEl) inspEl.textContent = tr("bpm.brickHint", "Click any brick in the 3D canvas to inspect its part type, stud center, layer & color.");

    // Initialize interactive 3D CAD viewer
    destroyViewer3d();
    const canvas3d = $("bpm-canvas-3d");
    const canvas2d = $("bpm-canvas-2d");
    if (canvas3d && typeof window.CodebrickBlueprint3D === "function") {
      state.viewer3d = new window.CodebrickBlueprint3D(canvas3d, {
        autoRotate: state.autoSpin,
        rotateSpeed: 0.24,
        showHud: true,
        onBrickSelect: (brk) => {
          if (!inspEl) return;
          if (!brk) {
            inspEl.textContent = tr("bpm.brickHint", "Click any brick in the 3D canvas to inspect its part type, stud center, layer & color.");
            state.lastBrick = null;
            return;
          }
          state.lastBrick = brk;
          inspEl.innerHTML =
            `<strong>${esc(brk.type)}</strong> · ${esc(tr("bpm.wordColor", "color"))} <code>${esc(brk.colorName)}</code> · ` +
            `${esc(tr("bpm.wordStuds", "studs"))} <code>${brk.w}×${brk.h}</code> · ` +
            `<code>z=${brk.zPlates}..${brk.zPlates + brk.heightPlates}p</code> (${esc(tr("bpm.wordLayer", "Layer"))} ${brk.layer})`;
        },
      });
      state.viewer3d.setBlueprint(bpGeom);
    }

    const redraw2d = (ml) => {
      if (canvas2d && typeof window.drawTopDownBlueprint === "function") {
        window.drawTopDownBlueprint(canvas2d, bpGeom, ml, [], false);
      }
    };
    redraw2d(maxLayer);

    if (layerSlider) {
      layerSlider.oninput = () => {
        const ml = Number(layerSlider.value);
        const visCount = bricks.filter((x) => Math.floor(x.layer ?? 0) <= ml).length;
        if (layerVal) layerVal.textContent = tr("bpm.layerVis", "L0–L{l} ({a}/{b} pcs)", { l: ml, a: visCount, b: bricks.length });
        state.viewer3d?.setMaxLayer?.(ml);
        redraw2d(ml);
      };
    }
    if (explodeSlider) {
      explodeSlider.oninput = () => {
        const v = Number(explodeSlider.value) / 100;
        if (explodeVal) explodeVal.textContent = `${explodeSlider.value}%`;
        state.viewer3d?.setExploded?.(v);
      };
    }

    // Metadata panel
    renderModalMeta(b, bpGeom);
    // Part BOM panel
    renderModalBom(bricks);
  }

  function renderModalMeta(b, bpGeom) {
    const el = $("bpm-meta");
    if (!el) return;
    const rows = [
      [tr("bpm.id", "Blueprint ID"), `<code class="mono">${esc(b.display_id)}</code>`],
      [tr("bpm.poolSplit", "Pool / Split"), `${esc(poolLabel(b.pool))} · <span class="mono">${esc(b.split)}</span>`],
      [tr("bpm.source", "Source"), esc(sourceLabel(b.source, b.source_label))],
      [tr("bpm.mode", "Import Mode"), `<code class="mono">${esc(b.import_mode)}</code>`],
      [tr("bpm.dims", "Dimensions"), esc(tr("bpm.dimsVal", "{p} pcs · {l} layers · {plates} thin plates · Plate {bp}", { p: b.pieces, l: b.layers, plates: b.plate_count, bp: (bpGeom.baseplate_studs || [20, 20]).join("×") }))],
    ];
    if (b.set_number) {
      rows.push([tr("bpm.set", "Real LEGO Set"), `<strong>${esc(b.set_number)}</strong>${b.set_title ? ` — ${esc(b.set_title)}` : ""}`]);
    }
    if (b.theme || b.year) {
      rows.push([tr("bpm.theme", "Theme / Year"), `${esc(b.theme || "—")}${b.year ? ` (${b.year})` : ""}`]);
    }
    if (b.submodel) {
      rows.push([tr("bpm.submodel", "LDraw Submodel"), `<code class="mono">${esc(b.submodel)}</code> (${esc(b.is_full_set ? tr("bpm.full", "Full/Semantic") : tr("bpm.subpart", "Sub-part"))})`]);
    }
    if (b.cuboid_fraction != null) {
      const pct = (b.cuboid_fraction * 100).toFixed(1);
      const leaves = b.total_source_leaves != null ? ` (${esc(tr("bpm.leaves", "{n} source leaves", { n: b.total_source_leaves }))})` : "";
      rows.push([tr("bpm.fidelity", "Cuboid Fidelity"), `<strong>${esc(tr("bpm.retained", "{n}% retained", { n: pct }))}</strong>${leaves}`]);
    }
    if (b.family) {
      rows.push([tr("bpm.family", "Family / Category"), esc(b.family)]);
    }
    if (b.case_ids && b.case_ids.length) {
      rows.push([tr("bpm.cases", "Casebank-v1 Tasks"), b.case_ids.map((cid) => `<span class="bp-tag tag-so101 mono">${esc(cid)}</span>`).join(" ")]);
    }
    if (b.color_policy) {
      rows.push([tr("bpm.color", "Color Policy"), `<code class="mono">${esc(b.color_policy)}</code>`]);
    }
    if (b.license) {
      rows.push([tr("bpm.license", "License"), esc(b.license)]);
    }

    const mark = (flag) => (flag ? tr("common.yes", "✓") : tr("common.no", "✕"));
    const embBadges = [
      `<span class="bp-emb-pill ${b.oracle_ready ? "ok" : "no"}">${esc(tr("bpm.oracle", "Oracle Ready: {v}", { v: mark(b.oracle_ready) }))}</span>`,
      `<span class="bp-emb-pill ${b.panda_feasible ? "ok" : "no"}">${esc(tr("bpm.panda", "Panda Single: {v}", { v: mark(b.panda_feasible) }))}</span>`,
      `<span class="bp-emb-pill ${b.r1lite_feasible ? "ok" : "no"}">${esc(tr("bpm.r1", "R1-Lite: {v}", { v: mark(b.r1lite_feasible) }))}</span>`,
      `<span class="bp-emb-pill ${b.dual_feasible ? "ok" : "no"}">${esc(tr("bpm.dual", "Dual-Panda: {v}", { v: mark(b.dual_feasible) }))}</span>`,
      `<span class="bp-emb-pill ${b.so101_feasible ? "ok" : "no"}">${esc(tr("bpm.so", "SO-101: {v}", { v: mark(b.so101_feasible) }))}</span>`,
      b.bimanual_support ? `<span class="bp-emb-pill warn">${esc(tr("bpm.needBi", "Requires Bimanual Active Support"))}</span>` : "",
    ].join("");

    el.innerHTML = `
      <div class="bpm-emb-row">${embBadges}</div>
      <dl class="bpm-dl">
        ${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${v}</dd>`).join("")}
      </dl>
    `;
  }

  function renderModalBom(bricks) {
    const el = $("bpm-bom");
    if (!el) return;
    const counts = new Map();
    const colorMap = window.BRICK_COLORS || {};
    for (const b of bricks) {
      const matTag = b.material && b.material !== "solid" ? ` (${b.material})` : "";
      const key = `${b.type}|${b.color}${matTag}`;
      const hex = (typeof b.color === "string" && b.color.startsWith("#")) ? b.color : (colorMap[b.color] || "#94a3b8");
      const cur = counts.get(key) || { type: b.type, color: `${b.color}${matTag}`, hex, count: 0 };
      cur.count += 1;
      counts.set(key, cur);
    }
    const items = [...counts.values()].sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
    el.innerHTML = items
      .map(
        (it) => `
      <div class="bp-bom-item">
        <span class="bp-swatch lg" style="background:${esc(it.hex)}"></span>
        <span class="bp-bom-type mono">${esc(it.type)}</span>
        <span class="bp-bom-col">${esc(it.color)}</span>
        <strong class="bp-bom-qty mono">×${it.count}</strong>
      </div>`
      )
      .join("");
  }

  function stepModal(delta) {
    if (!state.openId || !state.filtered.length) return;
    const idx = state.filtered.findIndex((x) => x.id === state.openId);
    if (idx < 0) return;
    const nextIdx = (idx + delta + state.filtered.length) % state.filtered.length;
    openModal(state.filtered[nextIdx].id);
  }

  function closeModal() {
    const modal = $("bp-modal");
    if (modal) modal.hidden = true;
    state.openId = null;
    destroyViewer3d();
  }

  function bindEvents() {
    if (state.bound) return;
    state.bound = true;

    loadShortlist();
    updateShortlistBadge();

    document.querySelectorAll("#bp-pool-switch .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.filters.pool = btn.dataset.pool || "ALL";
        syncControlsFromState();
        applyFilters(true);
      });
    });

    document.querySelectorAll("#bp-source-switch .seg-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.filters.source = btn.dataset.source || "ALL";
        syncControlsFromState();
        applyFilters(true);
      });
    });

    if ($("bp-mode")) {
      $("bp-mode").addEventListener("change", (e) => {
        state.filters.mode = e.target.value;
        applyFilters(true);
      });
    }
    if ($("bp-sort")) {
      $("bp-sort").addEventListener("change", (e) => {
        state.filters.sort = e.target.value;
        applyFilters(true);
      });
    }
    if ($("bp-search")) {
      let t = null;
      $("bp-search").addEventListener("input", (e) => {
        clearTimeout(t);
        t = setTimeout(() => {
          state.filters.search = e.target.value;
          applyFilters(true);
        }, 120);
      });
    }

    const bindChk = (id, key) => {
      const el = $(id);
      if (!el) return;
      el.addEventListener("change", () => {
        state.filters[key] = el.checked;
        applyFilters(true);
      });
    };
    bindChk("bp-flt-gold", "goldOnly");
    bindChk("bp-flt-oracle", "oracleOnly");
    bindChk("bp-flt-plates", "platesOnly");
    bindChk("bp-flt-r1lite", "r1liteOnly");
    bindChk("bp-flt-so101", "so101Only");
    bindChk("bp-flt-fullset", "fullSetOnly");
    bindChk("bp-flt-bimanual", "bimanualOnly");
    bindChk("bp-flt-shortlist", "shortlistOnly");

    if ($("bp-btn-load-more")) {
      $("bp-btn-load-more").addEventListener("click", () => {
        state.shownCount += 36;
        renderGrid();
      });
    }
    if ($("bp-btn-reset")) {
      $("bp-btn-reset").addEventListener("click", () => {
        Object.assign(state.filters, {
          pool: "ALL",
          source: "ALL",
          mode: "ALL",
          search: "",
          sort: "default",
          goldOnly: true,
          oracleOnly: false,
          platesOnly: false,
          r1liteOnly: false,
          so101Only: false,
          fullSetOnly: false,
          bimanualOnly: false,
          shortlistOnly: false,
        });
        syncControlsFromState();
        applyFilters(true);
      });
    }
    if ($("bp-export-shortlist")) {
      $("bp-export-shortlist").addEventListener("click", exportShortlistJson);
    }

    // Modal controls
    if ($("bpm-close")) $("bpm-close").addEventListener("click", closeModal);
    if ($("bp-modal")) {
      $("bp-modal").addEventListener("click", (e) => {
        if (e.target === $("bp-modal")) closeModal();
      });
    }
    if ($("bpm-prev")) $("bpm-prev").addEventListener("click", () => stepModal(-1));
    if ($("bpm-next")) $("bpm-next").addEventListener("click", () => stepModal(1));
    if ($("bpm-star")) $("bpm-star").addEventListener("click", () => toggleShortlist(state.openId));

    document.querySelectorAll("#bpm-cam-bar button[data-cam]").forEach((btn) => {
      btn.addEventListener("click", () => {
        state.viewer3d?.setCameraPreset?.(btn.dataset.cam);
      });
    });
    if ($("bpm-spin")) {
      $("bpm-spin").addEventListener("click", () => {
        state.autoSpin = !state.autoSpin;
        $("bpm-spin").classList.toggle("btn-glow", state.autoSpin);
        $("bpm-spin").classList.toggle("btn-ghost", !state.autoSpin);
        if (state.viewer3d) {
          state.viewer3d.autoRotate = state.autoSpin;
          state.viewer3d._needsRedraw = true;
        }
      });
    }

    window.addEventListener("keydown", (e) => {
      const modal = $("bp-modal");
      if (!modal || modal.hidden) return;
      if (e.key === "Escape") {
        closeModal();
        return;
      }
      if (["INPUT", "SELECT", "TEXTAREA"].includes(document.activeElement?.tagName)) return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        stepModal(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        stepModal(1);
      } else if (e.key.toLowerCase() === "s") {
        toggleShortlist(state.openId);
      }
    });
  }

  function onActivate(openId) {
    bindEvents();
    const qs = new URLSearchParams(location.search);
    if (qs.get("pool")) {
      state.filters.pool = qs.get("pool");
      syncControlsFromState();
    }
    if (qs.get("gold") === "0") {
      state.filters.goldOnly = false;
      syncControlsFromState();
    }
    if (qs.get("oracle") === "1") {
      state.filters.oracleOnly = true;
      syncControlsFromState();
    }
    if (openId) {
      if (state.loaded && state.byId.has(openId)) openModal(openId);
      else state.pendingOpenId = openId;
    }
    ensureLoaded();
  }

  function refreshLocale() {
    updateShortlistBadge();
    if (!state.loaded) return;
    renderStatsStrip();
    renderGrid();
    if (state.openId && $("bp-modal") && !$("bp-modal").hidden) openModal(state.openId);
  }

  if (window.CodebrickI18n) window.CodebrickI18n.onChange(() => refreshLocale());

  window.CodebrickBlueprintsTab = {
    onActivate,
    openModal,
    closeModal,
    refreshLocale,
  };
})();
