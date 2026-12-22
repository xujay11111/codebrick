/* Codebrick Studio — Codebrick-v4 (5×5 Cross-Embodiment Benchmark) & BrickDojo-v4 (10k+ Pure-Real Dataset) Interactive Showcase */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const IS_STATIC = Boolean(window.CODEBRICK_STATIC_MODE);
  const SHOWCASE_URL = IS_STATIC ? "./data/v42/showcase.json" : "/api/v42/showcase";

  const EMBODIMENTS = [
    { id: "panda_single_v1", short: "Panda", en: "Franka Panda (7-DoF)", zh: "Franka Panda（7 自由度单臂）", color: "#a78bfa" },
    { id: "fr3_single_v1", short: "FR3", en: "Franka Research 3 (7-DoF)", zh: "Franka Research 3（FR3 单臂）", color: "#f5ad58" },
    { id: "dual_panda_v1", short: "Dual-Panda", en: "Dual Franka Panda (14-DoF)", zh: "Dual-Panda（14 自由度双臂）", color: "#38bdf8" },
    { id: "r1lite_dual_v1", short: "R1-Lite", en: "Galaxea R1-Lite Dual (12-DoF)", zh: "Galaxea R1-Lite（人形双臂）", color: "#14b8a6" },
    { id: "so101_single_v1", short: "SO-101", en: "SO-101 Open-Source (5-DoF)", zh: "SO-101（开源 5 自由度轻型臂）", color: "#f59e0b" },
  ];
  const EMB_MAP = Object.fromEntries(EMBODIMENTS.map((e) => [e.id, e]));

  const TASKS = [
    { id: "assembly", en: "Full Assembly", zh: "完整从零拼搭", badge: "ASM", color: "#14b8a6" },
    { id: "completion", en: "Incremental Completion", zh: "零损增量补全", badge: "CMP", color: "#38bdf8" },
    { id: "clearing", en: "Obstacle Clearing", zh: "干扰障碍清理", badge: "CLR", color: "#a78bfa" },
    { id: "repair", en: "Blind Surface Repair", zh: "成对盲检修复", badge: "REP", color: "#f59e0b" },
    { id: "remodel", en: "Structural Remodel", zh: "局部拆改重构", badge: "REM", color: "#fb7185" },
  ];
  const TASK_MAP = Object.fromEntries(TASKS.map((t) => [t.id, t]));

  const state = {
    data: null,
    loading: false,
    error: null,
    subview: "benchmark",
    filters: {
      emb: "ALL",
      task: "ALL",
      size: "ALL",
      search: "",
      visual: "cad",
    },
    shownCards: 24,
    replayIdx: 0,
    stepIdx: 0,
    playTimer: null,
  };

  function isZh() {
    return window.CodebrickI18n?.getLang?.() === "zh";
  }

  function bi(en, zh) {
    return isZh() ? zh : en;
  }

  function esc(v) {
    return String(v == null ? "" : v)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmt(n) {
    const num = Number(n);
    return Number.isFinite(num) ? num.toLocaleString("en-US") : "—";
  }

  function decodeCompactGeom(geom) {
    if (!geom || !Array.isArray(geom.b)) return { baseplate_studs: [20, 20], bricks: [] };
    const plate = Array.isArray(geom.p) && geom.p.length >= 2 ? geom.p : [20, 20];
    const matNames = ["solid", "transparent", "metallic"];
    const bricks = geom.b.map((r, i) => {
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
      }
      const obj = {
        id: `b_${i + 1}`,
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
    return { baseplate_studs: plate, bricks };
  }

  function jumpToTab(tab, subview) {
    if (subview) state.subview = subview;
    const navBtn = document.querySelector(`.nav-tab[data-tab="${tab}"]`);
    if (navBtn) navBtn.click();
    if (tab === "v42" && state.data) renderAll();
  }

  function open3dBlueprint(bpId) {
    if (!bpId) return;
    const bpNav = document.querySelector('.nav-tab[data-tab="blueprints"]');
    if (window.CodebrickBlueprintsTab && typeof window.CodebrickBlueprintsTab.onActivate === "function") {
      if (bpNav) bpNav.click();
      window.CodebrickBlueprintsTab.onActivate(bpId);
    }
  }

  async function ensureLoaded() {
    if (state.data || state.loading) return state.data;
    state.loading = true;
    try {
      const resp = await fetch(SHOWCASE_URL, { cache: IS_STATIC ? "default" : "no-store" });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      state.data = await resp.json();
      state.error = null;
      paintTopBadgeAndHomeBanner();
      if ($("view-v42")?.classList.contains("active")) {
        renderAll();
      }
    } catch (err) {
      state.error = err.message || String(err);
      if ($("view-v42")?.classList.contains("active")) {
        renderAll();
      }
    } finally {
      state.loading = false;
    }
    return state.data;
  }

  function paintTopBadgeAndHomeBanner() {
    const d = state.data;
    if (!d || !d.summary) return;
    const s = d.summary;

    const pill = $("tab-v42-count");
    if (pill) {
      const kVal = (Number(s.corpus_verified_trajectories || 10800) / 1000).toFixed(1);
      pill.textContent = `${kVal}k+`;
    }

    // Upgrade FR3 card on Project Page if present without video
    const fr3Screening = document.querySelector("#embodiment-grid .emb-screening");
    if (fr3Screening) {
      const fr3Rep = (d.featured_replays || []).find((r) => r.embodiment === "fr3_single_v1");
      const finStep = fr3Rep?.steps?.[fr3Rep.steps.length - 1];
      const imgUrl = finStep?.head_url;
      const fr3Trajs = s.dataset_by_embodiment?.fr3_single_v1?.trajectories || 2996;
      if (imgUrl) {
        fr3Screening.outerHTML = `
          <div class="emb-media" style="cursor:pointer" data-v42-fr3-jump="1">
            <img src="${esc(imgUrl)}" alt="Franka Research 3 Isaac Sim 5.1 Execution" style="width:100%;height:100%;object-fit:cover;display:block">
            <div class="emb-media-hud">
              <span class="prov-pill prov-pass">${esc(bi("6-GATE VERIFIED · ISAAC 5.1", "6-GATE 物理核验 · ISAAC 5.1"))}</span>
            </div>
            <span class="emb-play-badge">${esc(bi(`${fmt(fr3Trajs)}+ TRAJS · VIEW 5×5`, `${fmt(fr3Trajs)}+ 轨迹 · 查看 5×5`))}</span>
          </div>`;
        const jumpEl = document.querySelector('[data-v42-fr3-jump="1"]');
        if (jumpEl) jumpEl.onclick = () => jumpToTab("v42", "replays");
      }
    }

    const host = $("v42-home-banner");
    if (!host) return;
    host.hidden = false;
    host.innerHTML = `
      <div class="v42-banner-inner">
        <div class="v42-banner-copy">
          <div class="v42-pill-row">
            <span class="proj-pill pill-teal"><span class="pulse-dot"></span> ${esc(bi("NEW · CODEBRICK-V4 & BRICKDOJO-10K RELEASE", "全新升级 · CODEBRICK-V4 与 BRICKDOJO-10K 双引擎发布"))}</span>
            <span class="proj-pill pill-pass">${esc(bi("100% PURE REAL LEGO & CRAFTED · DOUBLE ZERO-LEAKAGE", "100% 纯真实乐高与精修图纸 · 双重体素零泄漏"))}</span>
          </div>
          <h2>${esc(bi(
            `5 Embodiments × 5 Tasks Benchmark (${fmt(s.benchmark_questions)} Curated Tasks) & ${fmt(s.corpus_verified_trajectories)}+ 6-Gate Verified Trajectories`,
            `5 本体 × 5 题型跨具身评测基准（${fmt(s.benchmark_questions)} 道精选真图题）与 ${fmt(s.corpus_verified_trajectories)}+ 条 6-Gate 物理验证轨迹`,
          ))}</h2>
          <p>${esc(bi(
            `Expanded across Franka Panda, Franka Research 3 (FR3), Dual-Panda Bimanual, Galaxea R1-Lite Dual, and Open-Source SO-101 (5-DoF) over ${fmt(s.pure_real_blueprints_total)} pure complete real-LEGO & hand-crafted blueprints — strictly isolated with 0 Freeze-v1 held-out overlap and D4-Voxel IoU < 0.68 Benchmark↔Dataset separation.`,
            `全面覆盖 Panda、Franka Research 3 (FR3)、Dual-Panda 双臂、Galaxea R1-Lite 人形双臂与开源 5-DoF SO-101 五大机器人平台，基于 ${fmt(s.pure_real_blueprints_total)} 张 100% 纯真实乐高套装与手工精修母图（0 程序随机网格模板），严格执行 Freeze-v1 Held-Out 四层封条与 Benchmark↔Dataset D4 体素 IoU < 0.68 双重零泄漏隔离。`,
          ))}</p>
          <div class="v42-banner-actions">
            <button type="button" class="btn btn-glow btn-sm" id="v42-home-go-bm">${esc(bi("Explore 5×5 Benchmark & 3D CAD →", "探索 5×5 跨本体基准与 3D 蓝图 →"))}</button>
            <button type="button" class="btn btn-ghost btn-sm" id="v42-home-go-rep">${esc(bi("Inspect Multi-Robot Clean Replays →", "查看五本体双视角真实回放 →"))}</button>
            <button type="button" class="btn btn-ghost btn-sm" id="v42-home-go-audit">${esc(bi("6-Gate & Zero-Leakage Proof", "6-Gate 与双重零泄漏审计"))}</button>
          </div>
        </div>
        <div class="v42-banner-kpis">
          <div class="v42-mini-kpi">
            <small>${esc(bi("6-GATE TRAJECTORIES", "6-Gate 物理验证轨迹"))}</small>
            <strong>${fmt(s.corpus_verified_trajectories)}+</strong>
            <span>${esc(bi(`${fmt(s.corpus_verified_questions)} Verified Questions`, `${fmt(s.corpus_verified_questions)} 道物理验证题`))}</span>
          </div>
          <div class="v42-mini-kpi">
            <small>${esc(bi("CODEBRICK-V4 BENCHMARK", "Codebrick-v4 跨具身基准"))}</small>
            <strong>5 × 5</strong>
            <span>${esc(bi(`${fmt(s.benchmark_questions)} Tasks · ${fmt(s.benchmark_distinct_geometries)} Real Models`, `${fmt(s.benchmark_questions)} 题 · ${fmt(s.benchmark_distinct_geometries)} 张独立真图`))}</span>
          </div>
          <div class="v42-mini-kpi">
            <small>${esc(bi("PURE-REAL BLUEPRINTS", "100% 纯真图双池"))}</small>
            <strong>${fmt(s.pure_real_blueprints_total)}</strong>
            <span>${esc(bi(`1,040 Whitelist · 2,088 Dataset`, `1,040 评测白名单 · 2,088 训练池`))}</span>
          </div>
          <div class="v42-mini-kpi">
            <small>${esc(bi("CLEAN REPLAY & ISOLATION", "独立重放与零泄漏"))}</small>
            <strong>${s.independent_replay_consistency_pct}%</strong>
            <span>${esc(bi("0 Held-Out · 0 D4-Voxel Leak", "0 Held-Out · 0 体素近邻泄漏"))}</span>
          </div>
        </div>
      </div>`;
    if ($("v42-home-go-bm")) $("v42-home-go-bm").onclick = () => jumpToTab("v42", "benchmark");
    if ($("v42-home-go-rep")) $("v42-home-go-rep").onclick = () => jumpToTab("v42", "replays");
    if ($("v42-home-go-audit")) $("v42-home-go-audit").onclick = () => jumpToTab("v42", "governance");
  }

  function filteredBenchmarkCards() {
    const cards = (state.data && state.data.benchmark_cards) || [];
    const f = state.filters;
    const q = f.search.trim().toLowerCase();
    return cards.filter((c) => {
      if (f.emb !== "ALL" && c.embodiment !== f.emb) return false;
      if (f.task !== "ALL" && c.task_type !== f.task) return false;
      if (f.size !== "ALL") {
        const p = Number(c.pieces || 0);
        const bkt = p <= 8 ? "5-8" : p <= 15 ? "9-15" : p <= 25 ? "16-25" : "26+";
        if (bkt !== f.size) return false;
      }
      if (f.visual === "camera" && !c.final_frame_url) return false;
      if (q) {
        const hay = `${c.public_id} ${c.title} ${c.subtitle} ${c.source} ${c.embodiment} ${c.task_type}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }

  function renderMatrix25(s) {
    const cells = s.benchmark_cells_25 || {};
    const headCols = TASKS.map(
      (t) => `<th><span class="v42-th-badge" style="border-color:${t.color}55;color:${t.color}">${esc(t.badge)}</span><div>${esc(bi(t.en, t.zh))}</div></th>`
    ).join("");
    const rows = EMBODIMENTS.map((e) => {
      let rowSum = 0;
      const tds = TASKS.map((t) => {
        const cnt = Number(cells[`${e.id}:${t.id}`] || 0);
        rowSum += cnt;
        const active = state.filters.emb === e.id && state.filters.task === t.id;
        const pct = Math.min(100, (cnt / 20) * 100);
        const tierCls = cnt >= 20 ? "is-full" : cnt >= 8 ? "is-mid" : cnt > 0 ? "is-low" : "is-zero";
        return `
          <td>
            <button type="button" class="v42-cell-btn ${tierCls} ${active ? "is-selected" : ""}" data-cell-emb="${e.id}" data-cell-task="${t.id}" title="${esc(bi("Click to filter tasks in this cell", "点击筛选该单元格评测题"))}">
              <div class="v42-cell-top">
                <strong>${cnt}</strong><small>/ 20</small>
              </div>
              <div class="v42-cell-bar"><i style="width:${pct.toFixed(0)}%"></i></div>
            </button>
          </td>`;
      }).join("");
      return `
        <tr>
          <th class="v42-emb-row-th">
            <span class="v42-dot" style="background:${e.color}"></span>
            <div>
              <strong>${esc(e.short)}</strong>
              <small>${esc(bi(e.en, e.zh))}</small>
            </div>
          </th>
          ${tds}
          <td class="v42-row-total mono"><strong>${rowSum}</strong></td>
        </tr>`;
    }).join("");

    return `
      <div class="panel v42-matrix-panel">
        <div class="v42-sec-head">
          <div>
            <span class="sec-kicker">${esc(bi("INTERACTIVE 5×5 CROSS-EMBODIMENT MATRIX · CLICK ANY CELL TO FILTER", "交互式 5×5 跨本体评测矩阵 · 点击任意单元格直接筛题"))}</span>
            <h3>${esc(bi(
              `Codebrick-v4 Standalone Real-LEGO Benchmark (${fmt(s.benchmark_questions)} Curated Questions · ${fmt(s.benchmark_distinct_geometries)} Distinct Geometries)`,
              `Codebrick-v4 纯完整真图评测基准（已选 ${fmt(s.benchmark_questions)} 题 · 覆盖 ${fmt(s.benchmark_distinct_geometries)} 张独立几何母图）`,
            ))}</h3>
          </div>
          ${
            state.filters.emb !== "ALL" || state.filters.task !== "ALL"
              ? `<button type="button" class="btn btn-xs btn-ghost" id="v42-clear-cell">${esc(bi("Reset Cell Filter ✕", "重置单元格筛选 ✕"))}</button>`
              : `<span class="prov-pill prov-pass">${esc(bi("100% WHITELIST REAL MODELS", "100% 白名单完整真图"))}</span>`
          }
        </div>
        <div class="table-wrap">
          <table class="v42-matrix-table">
            <thead>
              <tr>
                <th>${esc(bi("Robot Embodiment", "机器人本体平台"))}</th>
                ${headCols}
                <th>${esc(bi("Total", "合计"))}</th>
              </tr>
            </thead>
            <tbody>${rows}</tbody>
          </table>
        </div>
      </div>`;
  }

  function renderBenchmarkSubview(s) {
    const list = filteredBenchmarkCards();
    const visible = list.slice(0, state.shownCards);
    const cardsHtml = visible
      .map((c, idx) => {
        const em = EMB_MAP[c.embodiment] || { short: c.embodiment, color: "#14b8a6" };
        const tk = TASK_MAP[c.task_type] || { badge: c.task_type, en: c.task_type, zh: c.task_type, color: "#38bdf8" };
        const showCam = (state.filters.visual === "camera" || (state.filters.visual === "hybrid" && c.final_frame_url)) && c.final_frame_url;
        return `
        <article class="v42-card panel">
          <div class="v42-card-stage">
            ${
              showCam
                ? `<img src="${esc(c.final_frame_url)}" alt="${esc(c.title)}" loading="lazy" class="v42-card-img">`
                : `<canvas class="v42-card-canvas" width="360" height="225" data-card-slug="${esc(c.slug)}"></canvas>`
            }
            <div class="v42-card-chips">
              <span class="v42-chip" style="border-color:${em.color}66;color:${em.color}">${esc(em.short)}</span>
              <span class="v42-chip" style="border-color:${tk.color}66;color:${tk.color}">${esc(bi(tk.en, tk.zh))}</span>
            </div>
            <span class="v42-card-id mono">${esc(c.public_id)}</span>
          </div>
          <div class="v42-card-body">
            <h4 title="${esc(c.title)}">${esc(c.title)}</h4>
            <p class="v42-card-sub">${esc(c.source)} · ${esc(bi(`${c.pieces} pcs · ${c.action_bricks} active · ${c.layers}L`, `总计 ${c.pieces} 块 · 操作 ${c.action_bricks} 块 · ${c.layers} 层`))}</p>
            <div class="v42-card-foot">
              <span class="mono text-muted">${esc(bi(`${c.color_count} colors · ${c.verified_trajectories} clean runs`, `${c.color_count} 色 · ${c.verified_trajectories} 条验证轨迹`))}</span>
              ${
                c.bp_id
                  ? `<button type="button" class="btn btn-xs btn-ghost v42-open-3d" data-bp-id="${esc(c.bp_id)}">${esc(bi("360° 3D CAD ↗", "360° 3D 蓝图 ↗"))}</button>`
                  : ""
              }
            </div>
          </div>
        </article>`;
      })
      .join("");

    return `
      ${renderMatrix25(s)}
      <div class="panel v42-filter-panel">
        <div class="filter-row">
          <input type="search" id="v42-search" class="input-search" value="${esc(state.filters.search)}" placeholder="${esc(bi("Search LEGO set #, model title, embodiment, task ID (CB4-FR3-ASM)…", "搜索乐高套装号、作品名、机器人本体、题号 (CB4-FR3-ASM)…"))}">
          <select id="v42-flt-emb" class="select-input">
            <option value="ALL">${esc(bi("All 5 Embodiments", "全部 5 大机器人本体"))}</option>
            ${EMBODIMENTS.map((e) => `<option value="${e.id}" ${state.filters.emb === e.id ? "selected" : ""}>${esc(bi(e.en, e.zh))}</option>`).join("")}
          </select>
          <select id="v42-flt-task" class="select-input">
            <option value="ALL">${esc(bi("All 5 Task Types", "全部 5 大操作题型"))}</option>
            ${TASKS.map((t) => `<option value="${t.id}" ${state.filters.task === t.id ? "selected" : ""}>${esc(bi(t.en, t.zh))}</option>`).join("")}
          </select>
          <select id="v42-flt-size" class="select-input">
            <option value="ALL">${esc(bi("All Piece Tiers", "全部块数规模"))}</option>
            <option value="5-8" ${state.filters.size === "5-8" ? "selected" : ""}>5–8 pcs</option>
            <option value="9-15" ${state.filters.size === "9-15" ? "selected" : ""}>9–15 pcs</option>
            <option value="16-25" ${state.filters.size === "16-25" ? "selected" : ""}>16–25 pcs</option>
            <option value="26+" ${state.filters.size === "26+" ? "selected" : ""}>26+ pcs</option>
          </select>
          <div class="segmented" id="v42-visual-switch">
            <button type="button" class="seg-btn ${state.filters.visual === "cad" ? "active" : ""}" data-vis="cad">${esc(bi("3D CAD Blueprint", "3D CAD 蓝图"))}</button>
            <button type="button" class="seg-btn ${state.filters.visual === "hybrid" ? "active" : ""}" data-vis="hybrid">${esc(bi("Render + CAD", "实拍 + 蓝图"))}</button>
            <button type="button" class="seg-btn ${state.filters.visual === "camera" ? "active" : ""}" data-vis="camera">${esc(bi("Isaac Camera Only", "仅物理相机实拍"))}</button>
          </div>
          <span class="filter-count mono">${esc(bi(`Showing ${visible.length} of ${list.length} tasks`, `显示 ${visible.length} / 共 ${list.length} 题`))}</span>
        </div>
      </div>
      <div class="v42-cards-grid" id="v42-cards-grid">${cardsHtml || `<div class="panel v4-loading-msg">${esc(bi("No benchmark tasks match current filter.", "当前筛选条件下暂无匹配题目。"))}</div>`}</div>
      ${
        visible.length < list.length
          ? `<div class="load-more-wrap"><button type="button" class="btn btn-ghost" id="v42-load-more">${esc(bi(`Load More Tasks (${list.length - visible.length} remaining)`, `加载更多评测题（剩余 ${list.length - visible.length} 题）`))}</button></div>`
          : ""
      }`;
  }

  function renderBarRows(entries, maxVal, colorFn) {
    const denom = Math.max(1, maxVal);
    return entries
      .map(([label, val, sub], idx) => {
        const pct = Math.min(100, (Number(val || 0) / denom) * 100);
        const col = colorFn(idx, label);
        return `
        <div class="v42-bar-row">
          <div class="v42-bar-top">
            <strong>${esc(label)}</strong>
            <span class="mono"><strong style="color:${col}">${fmt(val)}</strong>${sub ? ` <small style="color:var(--dim)">(${esc(sub)})</small>` : ""}</span>
          </div>
          <div class="v42-bar-track"><i style="width:${pct.toFixed(1)}%;background:${col}"></i></div>
        </div>`;
      })
      .join("");
  }

  function renderReplaysAndDatasetSubview(s) {
    const replays = (state.data && state.data.featured_replays) || [];
    const cur = replays[state.replayIdx] || replays[0];
    const step = cur ? cur.steps[Math.min(state.stepIdx, cur.steps.length - 1)] || cur.steps[0] : null;
    const em = cur ? EMB_MAP[cur.embodiment] || { short: cur.embodiment, en: cur.embodiment, zh: cur.embodiment, color: "#14b8a6" } : null;
    const tk = cur ? TASK_MAP[cur.task_type] || { en: cur.task_type, zh: cur.task_type, color: "#38bdf8" } : null;

    const embEntries = EMBODIMENTS.map((e) => {
      const rec = (s.dataset_by_embodiment && s.dataset_by_embodiment[e.id]) || { questions: 0, trajectories: 0 };
      return [bi(e.en, e.zh), rec.trajectories, bi(`${fmt(rec.questions)} Qs`, `${fmt(rec.questions)} 题`)];
    });
    const maxEmb = Math.max(...embEntries.map((x) => x[1]), 1);

    const taskEntries = TASKS.map((t) => {
      const rec = (s.dataset_by_task_type && s.dataset_by_task_type[t.id]) || { questions: 0, trajectories: 0 };
      return [bi(t.en, t.zh), rec.trajectories, bi(`${fmt(rec.questions)} Qs`, `${fmt(rec.questions)} 题`)];
    });
    const maxTask = Math.max(...taskEntries.map((x) => x[1]), 1);

    const provObj = s.provenance_sources || {};
    const provEntries = Object.entries(provObj)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => [k, v, `${((v / Math.max(1, s.pure_real_blueprints_total)) * 100).toFixed(1)}%`]);
    const maxProv = Math.max(...provEntries.map((x) => x[1]), 1);

    const sizeObj = s.dataset_size_buckets || {};
    const sizeEntries = Object.entries(sizeObj).map(([k, v]) => [k, v, bi("pure-isolated trajs", "纯隔离轨迹")]);
    const maxSize = Math.max(...sizeEntries.map((x) => x[1]), 1);

    return `
      ${
        cur && step
          ? `
      <div class="panel v42-replay-panel">
        <div class="v42-sec-head">
          <div>
            <span class="sec-kicker">${esc(bi("MULTI-EMBODIMENT CLEAN-REPLAY THEATER · ISAAC SIM 5.1 ZERO-PRIVILEGE VERIFICATION", "五本体双视角真实物理回放剧场 · ISAAC SIM 5.1 零特权独立验证"))}</span>
            <h3>${esc(cur.title)} <span class="mono" style="color:var(--dim);font-size:0.88em">(${esc(cur.replay_id)})</span></h3>
          </div>
          <div class="v42-replay-actions">
            <button type="button" class="btn btn-xs btn-glow" id="v42-rep-play">${esc(state.playTimer ? bi("⏸ Pause", "⏸ 暂停") : bi("▶ Auto-Step", "▶ 自动步进"))}</button>
            ${
              cur.bp_id
                ? `<button type="button" class="btn btn-xs btn-ghost v42-open-3d" data-bp-id="${esc(cur.bp_id)}">${esc(bi("Inspect 360° 3D Blueprint ↗", "打开 360° 3D 爆炸蓝图 ↗"))}</button>`
                : ""
            }
          </div>
        </div>

        <div class="v42-rep-pills">
          ${replays
            .map((r, i) => {
              const re = EMB_MAP[r.embodiment] || { short: r.embodiment, color: "#14b8a6" };
              const rt = TASK_MAP[r.task_type] || { badge: r.task_type };
              return `<button type="button" class="v42-rep-pill ${i === state.replayIdx ? "active" : ""}" data-rep-idx="${i}">
                <span class="v42-dot" style="background:${re.color}"></span>
                <strong>${esc(re.short)}</strong> · <span>${esc(rt.badge)}</span> · <small class="mono">${r.pieces}p</small>
              </button>`;
            })
            .join("")}
        </div>

        <div class="v42-cams-grid">
          <figure class="v42-cam-frame">
            <figcaption>
              <span>${esc(bi("HEAD RGB-D CAMERA / FINAL HOLD", "头部全局相机 / 终态 1.0s 保持验证"))}</span>
              <span class="mono" style="color:${em.color}">${esc(bi(em.en, em.zh))} · ${esc(bi(tk.en, tk.zh))}</span>
            </figcaption>
            <div class="v42-cam-img-wrap">
              ${step.head_url ? `<img src="${esc(step.head_url)}" alt="Head camera frame">` : `<div class="v4-loading-msg">No frame</div>`}
            </div>
          </figure>
          <figure class="v42-cam-frame">
            <figcaption>
              <span>${esc(step.is_healthy_control_right ? bi("PAIRED HEALTHY CONTROL (0.0 N ZERO-TOUCH)", "成对健康对照组（0.0 N 零接触克制）") : bi("WRIST IN-HAND CAMERA", "腕部手眼近距相机"))}</span>
              <span class="mono">${esc(step.label)}</span>
            </figcaption>
            <div class="v42-cam-img-wrap">
              ${
                step.wrist_url
                  ? `<img src="${esc(step.wrist_url)}" alt="Wrist camera frame">`
                  : step.head_url
                  ? `<img src="${esc(step.head_url)}" alt="Scene view" style="opacity:0.85">`
                  : `<div class="v4-loading-msg">—</div>`
              }
            </div>
          </figure>
        </div>

        <div class="v42-step-bar">
          ${cur.steps
            .map(
              (stObj, sIdx) => `
            <button type="button" class="v42-step-btn ${sIdx === state.stepIdx ? "active" : ""}" data-step-idx="${sIdx}">
              <small class="mono">STEP ${stObj.step_index}/${cur.steps.length}</small>
              <strong>${esc(stObj.label)}</strong>
            </button>`
            )
            .join("")}
        </div>
      </div>`
          : ""
      }

      <div class="grid-2 v42-analytics-grid">
        <article class="panel">
          <span class="sec-kicker">${esc(bi("BRICKDOJO-V4 PURE-ISOLATED TRAJECTORIES BY EMBODIMENT", "BRICKDOJO-V4 纯隔离训练集 · 五大本体分布"))}</span>
          <h3>${esc(bi("Cross-Embodiment Trajectory Balance", "跨本体物理验证轨迹分布"))}</h3>
          <div class="v42-bars-wrap">${renderBarRows(embEntries, maxEmb, (i) => EMBODIMENTS[i]?.color || "var(--teal)")}</div>
        </article>
        <article class="panel">
          <span class="sec-kicker">${esc(bi("TRAJECTORIES BY MANIPULATION PARADIGM", "五大精细操作题型轨迹分布"))}</span>
          <h3>${esc(bi("5 Task Paradigms (20 Hz Continuous IK)", "五类操作范式（20 Hz 连续笛卡尔 IK）"))}</h3>
          <div class="v42-bars-wrap">${renderBarRows(taskEntries, maxTask, (i) => TASKS[i]?.color || "var(--sky)")}</div>
        </article>
        <article class="panel">
          <span class="sec-kicker">${esc(bi("3,128 PURE-REAL BLUEPRINT PROVENANCE (0 PROCEDURAL)", "3,128 张纯真实乐高与精修图纸来源（0 程序随机模板）"))}</span>
          <h3>${esc(bi("5 Verified Real-LEGO & Hand-Crafted Sources", "五大真实乐高套装与手工精修来源"))}</h3>
          <div class="v42-bars-wrap">${renderBarRows(provEntries, maxProv, () => "var(--teal)")}</div>
        </article>
        <article class="panel">
          <span class="sec-kicker">${esc(bi("MODEL PIECE-COUNT COMPLEXITY", "完整模型积木块数复杂度分布"))}</span>
          <h3>${esc(bi("From Compact 5–8 pc Micro-Sets to 26+ pc Architectural Builds", "从 5–8 块紧凑微缩模型到 26+ 块大型真实作品"))}</h3>
          <div class="v42-bars-wrap">${renderBarRows(sizeEntries, maxSize, () => "var(--amber)")}</div>
        </article>
      </div>`;
  }

  function renderGovernanceSubview(s) {
    const ex = s.isolation_exclusions || {};
    const gates = [
      [
        bi("Gate 1 · 100% Pure Complete Real-LEGO & Hand-Crafted Pool", "Gate 1 · 100% 纯完整乐高套装与手工精修图纸准入"),
        bi(
          `All ${fmt(s.pure_real_blueprints_total)} blueprints (1,040 Benchmark Whitelist + 2,088 Dataset Pool) are verified real LEGO sets or hand-crafted micro-sets; ${fmt(ex.non_pure_3128_legacy_fragment_or_procedural || 561)} legacy procedural/fragment tasks were automatically purged.`,
          `全部 ${fmt(s.pure_real_blueprints_total)} 张图纸（1,040 评测白名单 + 2,088 纯训练池）均为真实乐高作品或手工精修微缩集；自动清除了 ${fmt(ex.non_pure_3128_legacy_fragment_or_procedural || 561)} 道早期子零件残片与程序网格旧题。`,
        ),
      ],
      [
        bi("Gate 2 · Native Stud-Contact Physics & 20 Hz Cartesian IK", "Gate 2 · 原生凸粒接触物理与 20 Hz 连续笛卡尔 IK"),
        bi(
          "Zero magic snapping or teleportation: every pick, transport, alignment, and press runs under Isaac Sim 5.1 + BrickSim contact physics and 80 N force guard.",
          "禁用任何运动学吸附或瞬移作弊：每一次抓取、搬运、对准与按压均在 Isaac Sim 5.1 + BrickSim 原生凸粒接触物理与 80 N 力控保护下闭环执行。",
        ),
      ],
      [
        bi("Gate 3 · Canonical 6D Pose (≤ 2 mm / 5°), 100% Topology & 1.0 s Hold", "Gate 3 · 6D 位姿（≤ 2 mm / 5°）、100% 连接拓扑与 1.0 s 独立保持"),
        bi(
          "Routed strictly through canonical evaluate_strict_pass() with 0 extra edges, 0 broken protected edges, and a 1.0 s unassisted gravity settle hold.",
          "统一通过 evaluate_strict_pass() 严苛判分：要求 100% 目标连接边召回、0 多余边、0 受保护边断裂，并通过松手后 1.0 秒独立重力保持测试。",
        ),
      ],
      [
        bi("Gate 4 · Paired Healthy Control Zero-Touch Restraint", "Gate 4 · 成对健康对照组零接触克制校验"),
        bi(
          "Every blind surface repair task is paired with an identical-prompt undamaged control scene requiring 0.0 N zero-contact restraint to prevent false-positive tampering.",
          "每道盲检修复题均绑定同指令健康完好对照场景，要求机器人在无故障场景下做到零误拆、零破坏克制通过。",
        ),
      ],
      [
        bi("Gate 5 · Isolated Zero-Privilege Clean Replay (95.8% Consistency)", "Gate 5 · 隔离零特权进程独立干净重放（95.8% 一致率）"),
        bi(
          "Recorded public tool trajectories are re-executed in fresh zero-privilege processes with 0.000 mm deterministic replay floor and zero teacher sidecar leakage.",
          "采集到的公开工具动作轨迹在全新零特权隔离进程中独立重放核验，确保无任何特权侧信道泄漏且物理重放稳定可靠。",
        ),
      ],
      [
        bi("Gate 6 · Double Zero-Leakage Voxel & Family Isolation", "Gate 6 · 双重体素（D4-Voxel IoU < 0.68）与家族零泄漏硬隔离"),
        bi(
          `Enforces 0 overlap against Freeze-v1 Sealed Held-Out (4-Layer HeldoutLeakageGuard) AND excludes all ${fmt((ex.in_benchmark_exact_qid || 0) + (ex.benchmark_same_geometry_or_family || 0))} Benchmark-sharing models/families/D4-Voxel neighbors from BrickDojo-v4 training data.`,
          `同时对 Freeze-v1 密封 Held-Out 执行四层封条防泄漏，并将与 Codebrick-v4 Benchmark 同题、同母图、同家族及 D4 旋转对称体素 IoU ≥ 0.68 的 ${fmt((ex.in_benchmark_exact_qid || 0) + (ex.benchmark_same_geometry_or_family || 0))} 道相关题全部从训练集中硬隔离剔除。`,
        ),
      ],
    ];

    return `
      <div class="panel v42-gov-panel">
        <div class="v42-sec-head">
          <div>
            <span class="sec-kicker">${esc(bi("CRYPTOGRAPHIC & PHYSICAL INTEGRITY AUDIT · DOUBLE ZERO-LEAKAGE VERIFIED", "物理真实性与双重零泄漏完整性审计 · 已验证通过"))}</span>
            <h3>${esc(bi("6-Gate Physical Verification & Double Zero-Leakage Protocol", "6-Gate 物理验证与双重体素零泄漏隔离协议"))}</h3>
          </div>
          <button type="button" class="btn btn-xs btn-ghost" id="v42-open-legacy-v4">${esc(bi("Open Phase-8 Static Audit Drawer →", "打开早期静态矩阵审计抽屉 →"))}</button>
        </div>
        <div class="v42-gates-grid">
          ${gates
            .map(
              ([title, desc], i) => `
            <div class="v42-gate-card">
              <div class="v42-gate-num mono">0${i + 1}</div>
              <div>
                <strong>${esc(title)}</strong>
                <p>${esc(desc)}</p>
              </div>
            </div>`
            )
            .join("")}
        </div>
      </div>`;
  }

  function paintCardCanvases() {
    if (typeof window.renderBlueprintThumb !== "function" || !state.data) return;
    const bySlug = new Map((state.data.benchmark_cards || []).map((c) => [c.slug, c]));
    document.querySelectorAll("#v42-cards-grid canvas[data-card-slug]").forEach((cv) => {
      const card = bySlug.get(cv.getAttribute("data-card-slug"));
      if (!card || !card.geom) return;
      try {
        window.renderBlueprintThumb(cv, decodeCompactGeom(card.geom));
      } catch (_) {}
    });
  }

  function stopAutoPlay() {
    if (state.playTimer) {
      clearInterval(state.playTimer);
      state.playTimer = null;
    }
  }

  function renderAll() {
    const root = $("v42-root");
    if (!root) return;
    if (state.error) {
      root.innerHTML = `<div class="panel v4-loading-msg">${esc(bi(`Failed to load V4.2 showcase: ${state.error}`, `加载 V4.2 展示数据失败：${state.error}`))}</div>`;
      return;
    }
    if (!state.data || !state.data.summary) {
      root.innerHTML = `<div class="panel v4-loading-msg">${esc(bi("Loading Codebrick-v4 & BrickDojo-10k showcase…", "正在加载 Codebrick-v4 与 BrickDojo-10k 展示数据…"))}</div>`;
      return;
    }

    const s = state.data.summary;
    let bodyHtml = "";
    if (state.subview === "benchmark") bodyHtml = renderBenchmarkSubview(s);
    else if (state.subview === "replays") bodyHtml = renderReplaysAndDatasetSubview(s);
    else bodyHtml = renderGovernanceSubview(s);

    root.innerHTML = `
      <div class="v42-hero-head panel">
        <div class="v42-hero-left">
          <div class="v42-pill-row">
            <span class="proj-pill pill-teal"><span class="pulse-dot"></span> ${esc(bi("CODEBRICK-V4 BENCHMARK · 5×5 MULTI-EMBODIMENT", "CODEBRICK-V4 跨本体评测基准 · 5×5 全矩阵"))}</span>
            <span class="proj-pill pill-pass">${esc(bi("BRICKDOJO-V4 · 10,000+ 6-GATE TRAJECTORIES", "BRICKDOJO-V4 · 10,000+ 条 6-GATE 物理轨迹"))}</span>
          </div>
          <h2>${esc(bi(
            "Cross-Embodiment Precision LEGO Manipulation Benchmark & 10k Pure-Real Trajectory Corpus",
            "跨具身精密乐高操作评测基准与万条纯真图物理验证轨迹库",
          ))}</h2>
          <p>${esc(bi(
            "Every benchmark question and training trajectory is executed in Isaac Sim 5.1 under native stud-contact physics, re-verified in an isolated zero-privilege process, and audited under double zero-leakage voxel & family guards.",
            "每一道评测题与每一条训练轨迹均在 Isaac Sim 5.1 原生凸粒接触物理下闭环执行，经零特权隔离进程独立重放核验，并通过 Freeze-v1 Held-Out 与 Benchmark↔Dataset 双重体素及家族零泄漏审计。",
          ))}</p>
        </div>
        <div class="v42-top-kpis">
          <div class="v42-mini-kpi">
            <small>${esc(bi("TOTAL 6-GATE TRAJS", "全库 6-Gate 验证轨迹"))}</small>
            <strong>${fmt(s.corpus_verified_trajectories)}+</strong>
            <span>${esc(bi(`${fmt(s.corpus_verified_questions)} Verified Qs`, `${fmt(s.corpus_verified_questions)} 道验证通过题`))}</span>
          </div>
          <div class="v42-mini-kpi">
            <small>${esc(bi("BENCHMARK (5×5)", "评测基准（5×5）"))}</small>
            <strong>${fmt(s.benchmark_questions)}</strong>
            <span>${esc(bi(`${fmt(s.benchmark_distinct_geometries)} Standalone Models`, `${fmt(s.benchmark_distinct_geometries)} 张独立完整真图`))}</span>
          </div>
          <div class="v42-mini-kpi">
            <small>${esc(bi("PURE-3128 ISOLATED SET", "100% 纯真图净隔离集"))}</small>
            <strong>${fmt(s.dataset_isolated_trajectories)}</strong>
            <span>${esc(bi(`${fmt(s.dataset_distinct_geometries)} Zero-Leak Models`, `${fmt(s.dataset_distinct_geometries)} 张零泄漏真图`))}</span>
          </div>
          <div class="v42-mini-kpi">
            <small>${esc(bi("PURE-REAL RATE", "纯真实/精修图纸率"))}</small>
            <strong>100.0%</strong>
            <span>${esc(bi("0 Procedural · 0 Held-Out Leak", "0 程序假模板 · 0 密封泄漏"))}</span>
          </div>
        </div>
      </div>

      <div class="panel v42-subnav-bar">
        <div class="segmented" role="tablist">
          <button type="button" class="seg-btn ${state.subview === "benchmark" ? "active" : ""}" data-v42-sub="benchmark">${esc(bi(`1 · 5×5 Benchmark Explorer (${fmt(s.benchmark_questions)})`, `1 · 5×5 跨本体评测题库探索 (${fmt(s.benchmark_questions)})`))}</button>
          <button type="button" class="seg-btn ${state.subview === "replays" ? "active" : ""}" data-v42-sub="replays">${esc(bi(`2 · Multi-Robot Clean Replays & 10k Analytics`, `2 · 五本体真实物理回放与万条数据全景`))}</button>
          <button type="button" class="seg-btn ${state.subview === "governance" ? "active" : ""}" data-v42-sub="governance">${esc(bi("3 · 6-Gate Physics & Double Zero-Leakage Proof", "3 · 6-Gate 物理验证与双重零泄漏证明"))}</button>
        </div>
      </div>

      ${bodyHtml}
    `;

    // Bind events
    root.querySelectorAll("[data-v42-sub]").forEach((btn) => {
      btn.onclick = () => {
        stopAutoPlay();
        state.subview = btn.getAttribute("data-v42-sub");
        renderAll();
      };
    });

    root.querySelectorAll("[data-cell-emb]").forEach((btn) => {
      btn.onclick = () => {
        const e = btn.getAttribute("data-cell-emb");
        const t = btn.getAttribute("data-cell-task");
        if (state.filters.emb === e && state.filters.task === t) {
          state.filters.emb = "ALL";
          state.filters.task = "ALL";
        } else {
          state.filters.emb = e;
          state.filters.task = t;
        }
        state.shownCards = 24;
        renderAll();
      };
    });

    if ($("v42-clear-cell")) {
      $("v42-clear-cell").onclick = () => {
        state.filters.emb = "ALL";
        state.filters.task = "ALL";
        renderAll();
      };
    }

    if ($("v42-search")) {
      $("v42-search").oninput = (ev) => {
        state.filters.search = ev.target.value || "";
        state.shownCards = 24;
        renderAll();
        const inp = $("v42-search");
        if (inp) {
          inp.focus();
          inp.setSelectionRange(inp.value.length, inp.value.length);
        }
      };
    }
    if ($("v42-flt-emb")) {
      $("v42-flt-emb").onchange = (ev) => {
        state.filters.emb = ev.target.value;
        state.shownCards = 24;
        renderAll();
      };
    }
    if ($("v42-flt-task")) {
      $("v42-flt-task").onchange = (ev) => {
        state.filters.task = ev.target.value;
        state.shownCards = 24;
        renderAll();
      };
    }
    if ($("v42-flt-size")) {
      $("v42-flt-size").onchange = (ev) => {
        state.filters.size = ev.target.value;
        state.shownCards = 24;
        renderAll();
      };
    }
    root.querySelectorAll("#v42-visual-switch [data-vis]").forEach((btn) => {
      btn.onclick = () => {
        state.filters.visual = btn.getAttribute("data-vis");
        renderAll();
      };
    });
    if ($("v42-load-more")) {
      $("v42-load-more").onclick = () => {
        state.shownCards += 24;
        renderAll();
      };
    }
    root.querySelectorAll(".v42-open-3d").forEach((btn) => {
      btn.onclick = () => open3dBlueprint(btn.getAttribute("data-bp-id"));
    });

    root.querySelectorAll("[data-rep-idx]").forEach((btn) => {
      btn.onclick = () => {
        stopAutoPlay();
        state.replayIdx = Number(btn.getAttribute("data-rep-idx")) || 0;
        state.stepIdx = 0;
        renderAll();
      };
    });
    root.querySelectorAll("[data-step-idx]").forEach((btn) => {
      btn.onclick = () => {
        stopAutoPlay();
        state.stepIdx = Number(btn.getAttribute("data-step-idx")) || 0;
        renderAll();
      };
    });
    if ($("v42-rep-play")) {
      $("v42-rep-play").onclick = () => {
        if (state.playTimer) {
          stopAutoPlay();
          renderAll();
          return;
        }
        const reps = (state.data && state.data.featured_replays) || [];
        const cur = reps[state.replayIdx];
        if (!cur || !cur.steps.length) return;
        state.playTimer = setInterval(() => {
          state.stepIdx = (state.stepIdx + 1) % cur.steps.length;
          renderAll();
        }, 1500);
        renderAll();
      };
    }
    if ($("v42-open-legacy-v4")) {
      $("v42-open-legacy-v4").onclick = () => {
        const v4View = $("view-v4");
        const v42View = $("view-v42");
        if (v4View && v42View) {
          v42View.classList.remove("active");
          v4View.classList.add("active");
          window.CodebrickV4Tab?.onActivate?.();
        }
      };
    }

    if (state.subview === "benchmark") {
      requestAnimationFrame(paintCardCanvases);
    }
  }

  function onActivate() {
    ensureLoaded().then(() => renderAll());
  }

  if (window.CodebrickI18n && typeof window.CodebrickI18n.onChange === "function") {
    window.CodebrickI18n.onChange(() => {
      paintTopBadgeAndHomeBanner();
      if ($("view-v42")?.classList.contains("active")) renderAll();
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => { ensureLoaded(); });
  } else {
    ensureLoaded();
  }

  window.CodebrickV42Showcase = {
    onActivate,
    ensureLoaded,
    renderAll,
  };
})();
