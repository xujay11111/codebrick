/* Codebrick Studio — Read-Only V4 Audit, 5×4 Matrix & Dev Pilot Tab (On-Demand) */
(() => {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const IS_STATIC = Boolean(window.CODEBRICK_STATIC_MODE);

  const V4_ROUTES = Object.freeze({
    overview: "/api/v4/overview",
    pilot: "/api/v4/pilot_questions",
    mothers: "/api/v4/blueprints",
    acceptance: "/api/v4/acceptance",
    comparisons: "/api/v4/comparisons",
  });
  const V4_STATIC_ROUTES = Object.freeze({
    overview: "./data/v4/overview.json",
    comparisons: "./data/v4/comparisons.json",
  });

  const TASKS = ["assembly", "completion", "remodel", "clearing", "repair"];
  const EMBODIMENTS = [
    ["panda_single_v1", "Panda-1"],
    ["dual_panda_v1", "Dual-P"],
    ["r1lite_dual_v1", "R1-Lite"],
    ["so101_single_v1", "SO-101"],
  ];

  const FORBIDDEN_SPLITS = new Set(["heldout", "quarantined", "val"]);

  const state = {
    activated: false,
    activePanel: "pilot",
    overview: null,
    pilot: null,
    mothers: null,
    acceptance: null,
    comparisons: null,
    loading: {},
    errors: {},
    pqFilters: {
      search: "",
      mother: "ALL",
      task: "ALL",
      emb: "ALL",
      gate: "ALL",
      overlap: "ALL",
      grouped: true,
    },
    mFilters: {
      search: "",
      split: "ALL",
      disp: "ALL",
      lic: "ALL",
      analyzableOnly: true,
      pilotOnly: false,
      limit: 30,
    },
    accFilters: {
      search: "",
      status: "ALL",
      cat: "ALL",
    },
  };

  function isZh() {
    return window.CodebrickI18n?.getLang?.() === "zh";
  }

  function bi(en, zh) {
    return isZh() ? zh : en;
  }

  function esc(val) {
    return String(val ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function fmtInt(n) {
    const num = Number(n);
    return Number.isFinite(num) ? num.toLocaleString("en-US") : "—";
  }

  function renderProvenanceBannerHtml(ovSum, trainEligCnt) {
    if (!ovSum || !ovSum.audit_present) {
      return `
      <div class="v4-r1lite-alert panel v4-prov-banner">
        <div class="v4-r1lite-head">
          <strong>${esc(bi("Provenance: Unknown (Audit Missing)", "来源提示：未知（缺重叠审计）"))}</strong>
          <span class="v4-badge v4-badge-slate mono">${esc(bi(`Consumption: Unknown · Trainable: ${fmtInt(trainEligCnt ?? 0)}`, `实际训练消费: 未知 · 训练准入: ${fmtInt(trainEligCnt ?? 0)}`))}</span>
        </div>
        <div class="v4-stage-desc">${esc(bi("Training manifest provenance audit is absent; actual consumption is unknown and neither trained status nor independent evaluation is inferred.", "缺少训练清单重叠审计，来源与实际训练消费均未知；不推断为已训练或独立评测，保留物理结果与训练准入分离。"))}</div>
      </div>`;
    }
    const tot = ovSum.mothers_total ?? 20;
    const st = ovSum.in_vlm_static_skills_train ?? 0;
    const mt = ovSum.in_vlm_multiturn_stage2_3_train ?? 0;
    const so = ovSum.static_only_manifest_mothers ?? Math.max(0, st - mt);
    const bl = ovSum.blocklist_restricted_only_mothers ?? 0;
    return `
      <div class="v4-r1lite-alert panel v4-prov-banner">
        <div class="v4-r1lite-head">
          <strong>${esc(bi(
            `Static Train Manifest Provenance: ${st}/${tot} Static Skill Hit (${mt}/${tot} Multi-Turn S2/S3 · ${so}/${tot} Static-Only) · ${bl} Blocklist-Restricted (≠ Independent)`,
            `静态训练清单来源提示：${st}/${tot} 静态技能清单命中（其中 ${mt}/${tot} 多轮清单 · ${so}/${tot} 仅静态）；${bl} 题未命中编译清单但受保留名单限制（不等于独立）`,
          ))}</strong>
          <span class="v4-badge v4-badge-amber mono">${esc(bi(`Actual Consumption: Unknown · Trainable: ${fmtInt(trainEligCnt ?? 0)}`, `实际训练消费: 未知 · 训练准入: ${fmtInt(trainEligCnt ?? 0)}`))}</span>
        </div>
        <div class="v4-stage-desc">${esc(bi(
          "Compiled manifest hit ≠ actual model training consumption or independent evaluation; physical pass/fail and training_eligible remain strictly separated.",
          "静态训练清单命中不代表实际模型训练消费，也不代表独立评测；物理结果与训练准入资格保持严格分离。",
        ))}</div>
      </div>`;
  }

  function renderOverlapBadgeHtml(ov) {
    if (!ov || !ov.audit_present || ov.provenance_status === "unknown") {
      return `<span class="v4-badge v4-badge-slate" title="${esc(bi("Overlap audit unavailable; provenance and actual training consumption unknown.", "缺少审计，来源与实际训练消费均未知。"))}">${esc(bi("Provenance: Unknown · Consumption: Unknown", "来源: 未知 · 消费: 未知"))}</span>`;
    }
    if (ov.provenance_status === "blocklist_restricted_not_compiled_train") {
      return `<span class="v4-badge v4-badge-amber" title="${esc(bi("Unhit in local compiled VLM train manifests, but hits v2/v3 dev blocklist (not independent).", "未命中本地编译 VLM 训练清单，但受 v2/v3 dev 保留名单限制（不等于独立）。"))}">${esc(bi("Manifest: Unhit · Blocklist-Restricted (≠ Independent)", "清单未命中 · 保留名单限制(≠独立)"))}</span><span class="v4-badge v4-badge-dim">${esc(bi("Consumption: Unknown", "消费: 未知"))}</span>`;
    }
    if (ov.provenance_status === "vlm_static_and_multiturn_manifest") {
      return `<span class="v4-badge v4-badge-amber" title="${esc(bi("Static skill + multi-turn S2/S3 train manifest hit; actual consumption unknown; not inferred as trained.", "命中静态技能+多轮 S2/S3 训练清单；实际训练消费未知，不推断模型已训练。"))}">${esc(bi("Manifest: Static + Multi-Turn", "清单: 静态+多轮"))}</span><span class="v4-badge v4-badge-dim">${esc(bi("Consumption: Unknown", "消费: 未知"))}</span>`;
    }
    return `<span class="v4-badge v4-badge-amber" title="${esc(bi("Static skill train manifest hit only (no multi-turn manifest hit); actual consumption unknown.", "仅静态技能训练清单命中（未命中多轮清单）；实际训练消费未知。"))}">${esc(bi("Manifest: Static-Only", "清单: 仅静态"))}</span><span class="v4-badge v4-badge-dim">${esc(bi("Consumption: Unknown", "消费: 未知"))}</span>`;
  }

  async function fetchStrictV4(routeKey) {
    const url = IS_STATIC ? V4_STATIC_ROUTES[routeKey] : V4_ROUTES[routeKey];
    if (IS_STATIC && !url) {
      return { _staticOmitted: true, routeKey };
    }
    if (!url) throw new Error(`Unknown V4 route key: ${routeKey}`);
    const resp = await fetch(url, { cache: IS_STATIC ? "default" : "no-store" });
    const text = await resp.text();
    let parsed = null;
    try {
      parsed = JSON.parse(text);
    } catch (_) {
      parsed = null;
    }
    if (!resp.ok) {
      const code = parsed?.error || `HTTP_${resp.status}`;
      throw new Error(`${code} (${url})`);
    }
    if (!parsed || typeof parsed !== "object") {
      throw new Error(`Invalid JSON payload from ${url}`);
    }
    return parsed;
  }

  function renderErrorBanner() {
    const el = $("v4-error-banner");
    if (!el) return;
    const activeErr = state.errors.overview || state.errors[state.activePanel];
    if (!activeErr) {
      el.hidden = true;
      el.innerHTML = "";
      return;
    }
    el.hidden = false;
    el.innerHTML = `
      <div class="v4-err-row">
        <div>
          <strong>${esc(bi("V4 API Load Error", "V4 接口加载失败"))}</strong>
          <span class="mono">${esc(activeErr)}</span>
        </div>
        <button type="button" class="btn btn-xs btn-ghost" id="v4-retry-btn">${esc(bi("Retry", "重试"))}</button>
      </div>
    `;
    const btn = $("v4-retry-btn");
    if (btn) {
      btn.onclick = () => {
        state.errors = {};
        loadOverviewAndPanel(state.activePanel, true);
      };
    }
  }

  function renderKpis() {
    const grid = $("v4-kpi-grid");
    if (!grid) return;
    const ov = state.overview;
    if (!ov) {
      grid.innerHTML = `<div class="panel v4-loading-msg">${esc(bi("Loading V4 summary…", "正在加载 V4 汇总…"))}</div>`;
      return;
    }
    const m = ov.mothers || {};
    const rs = ov.restricted_summary || {};
    const qd = (ov.logical_questions || {}).dev_pilot || {};
    const qm = (ov.logical_questions || {}).static_matrix || {};
    const cm = (ov.conditions || {}).static_matrix || {};
    const ex = ov.execution || {};
    const el = ov.eligibility || {};

    const pilotExec = ex.dev_pilot || {};
    const pilotExecutedCnt = pilotExec.executed_tasks ?? 0;
    const pilotVerifiedCnt = pilotExec.executed_verified_tasks ?? el.physical_verified ?? 0;
    const pilotRejectedCnt = pilotExec.executed_rejected_tasks ?? 0;
    const pilotUnknownCnt = pilotExec.executed_unknown_tasks ?? 0;
    const pilotUnexecutedCnt = pilotExec.unexecuted_tasks ?? 100;
    const pilotExecMain = pilotExecutedCnt > 0
      ? ((pilotRejectedCnt > 0 || pilotUnknownCnt > 0)
        ? bi(
          `Pilot: ${fmtInt(pilotExecutedCnt)} Executed (${fmtInt(pilotVerifiedCnt)} Verified · ${fmtInt(pilotRejectedCnt)} Rejected · ${fmtInt(pilotUnknownCnt)} Unknown) / ${fmtInt(pilotUnexecutedCnt)} Unexecuted`,
          `试点: ${fmtInt(pilotExecutedCnt)} 已执行（通过 ${fmtInt(pilotVerifiedCnt)} · 拒绝 ${fmtInt(pilotRejectedCnt)} · 未知 ${fmtInt(pilotUnknownCnt)}）/ ${fmtInt(pilotUnexecutedCnt)} 未执行`,
        )
        : bi(`Pilot: ${fmtInt(pilotExecutedCnt)} Executed / ${fmtInt(pilotUnexecutedCnt)} Unexecuted`, `试点: ${fmtInt(pilotExecutedCnt)} 已执行 / ${fmtInt(pilotUnexecutedCnt)} 未执行`))
      : bi(`Pilot: Unexecuted (${fmtInt(pilotUnexecutedCnt)})`, `试点: 未执行 (${fmtInt(pilotUnexecutedCnt)})`);

    const cards = [
      {
        kicker: bi("1 · MOTHERS", "1 · 母图数"),
        main: `${fmtInt(m.public_index_count)} / ${fmtInt(m.total_registered)}`,
        sub: bi(
          `Analyzable ${fmtInt(m.analyzable_count)} · Restricted agg ${fmtInt(rs.total_restricted_blueprints)} (heldout ${fmtInt(rs.by_bucket?.heldout)})`,
          `可分析 ${fmtInt(m.analyzable_count)} · 受限汇总 ${fmtInt(rs.total_restricted_blueprints)} (heldout ${fmtInt(rs.by_bucket?.heldout)})`,
        ),
        cls: "",
      },
      {
        kicker: bi("2 · LOGICAL QUESTIONS", "2 · 唯一逻辑题"),
        main: `${fmtInt(qd.unique_logical_question_ids)}`,
        sub: bi(
          `${fmtInt(qd.mother_blueprints)} dev mothers · 40 controls · Matrix pairs ${fmtInt(qm.derivable_mother_task_pairs)}`,
          `${fmtInt(qd.mother_blueprints)} 张试点母图 · 40 健康对照 · 矩阵可派生对 ${fmtInt(qm.derivable_mother_task_pairs)}`,
        ),
        cls: "v4-kpi-teal",
      },
      {
        kicker: bi("3 · CONDITIONS", "3 · 条件网格"),
        main: `${fmtInt(cm.total_cells)}`,
        sub: bi(
          `Derivable ${fmtInt(cm.derivable)} · Inapp ${fmtInt(cm.static_inapplicable)} · Unknown ${fmtInt(cm.unknown_unchecked)}`,
          `可派生 ${fmtInt(cm.derivable)} · 不适配 ${fmtInt(cm.static_inapplicable)} · 未知 ${fmtInt(cm.unknown_unchecked)}`,
        ),
        cls: "",
      },
      {
        kicker: bi("4 · EXECUTION (UNEXECUTED ≠ FAIL)", "4 · 执行态（未执行与未知不记失败）"),
        main: pilotExecMain,
        sub: bi(
          `Legacy v2 (${fmtInt(ex.dev_acceptance_v2?.total_audited)}): Acc ${fmtInt(ex.dev_acceptance_v2?.accepted)} / Rej ${fmtInt(ex.dev_acceptance_v2?.rejected)} / Unk ${fmtInt(ex.dev_acceptance_v2?.unknown)}${pilotExec.historical_attempts_total != null ? ` · Hist attempts ${fmtInt(pilotExec.historical_attempts_total)}` : ""}`,
          `旧回执 v2 (${fmtInt(ex.dev_acceptance_v2?.total_audited)}): 通过 ${fmtInt(ex.dev_acceptance_v2?.accepted)} / 拒绝 ${fmtInt(ex.dev_acceptance_v2?.rejected)} / 未知 ${fmtInt(ex.dev_acceptance_v2?.unknown)}${pilotExec.historical_attempts_total != null ? ` · 历史尝试 ${fmtInt(pilotExec.historical_attempts_total)}` : ""}`,
        ),
        cls: "v4-kpi-amber",
      },
      {
        kicker: bi("5 · REAL ELIGIBILITY", "5 · 真实物理与训练资格"),
        main: `${fmtInt(el.physical_verified)} / ${fmtInt(el.training_eligible)}`,
        sub: bi(
          `Physical Verified: ${fmtInt(el.physical_verified)} · Trainable: ${fmtInt(el.training_eligible)} · Split Locked: ${el.split_locked ? "Yes" : "No"}`,
          `物理验证: ${fmtInt(el.physical_verified)} · 训练准入: ${fmtInt(el.training_eligible)} · 划分锁定: ${el.split_locked ? "是" : "否"}`,
        ),
        cls: "v4-kpi-dim",
      },
    ];

    grid.innerHTML = cards
      .map(
        (c) => `
      <div class="v4-kpi-card panel ${esc(c.cls)}">
        <div class="v4-kpi-kicker mono">${esc(c.kicker)}</div>
        <div class="v4-kpi-val">${esc(c.main)}</div>
        <div class="v4-kpi-sub">${esc(c.sub)}</div>
      </div>`
      )
      .join("");

    const pill = $("tab-v4-count");
    if (pill && qd.unique_logical_question_ids != null) {
      pill.textContent = String(qd.unique_logical_question_ids);
    }
    const physPill = $("v4-iso-physical-pill");
    if (physPill) {
      physPill.textContent = bi(
        `PHYSICAL: ${fmtInt(el.physical_verified ?? 0)} VERIFIED · TRAIN: ${fmtInt(el.training_eligible ?? 0)}`,
        `物理验证: ${fmtInt(el.physical_verified ?? 0)} 通过 · 训练: ${fmtInt(el.training_eligible ?? 0)}`,
      );
    }
  }

  function stabilitySummary(ex) {
    if (ex?.independent_stability_verified_tasks == null) return "";
    const single = ex.single_pass_pending_independent_validation_tasks ?? 0;
    const multiple = ex.multiple_pass_pending_independent_validation_tasks ?? 0;
    const stable = ex.independent_stability_verified_tasks;
    return bi(
      `Single pass: ${single} · Multiple passes awaiting validation: ${multiple} · Independent stability: ${stable}. Requires a preregistered batch with matching policy and executor versions.`,
      `单次通过: ${single} · 多次通过待复核: ${multiple} · 独立稳定性: ${stable}。须有预先登记且策略与执行器版本一致的验证批次。`,
    );
  }

  function renderPilotPanel() {
    const pq = state.pilot;
    const strip = $("v4-stage-strip");
    const container = $("v4-pilot-container");
    if (!strip || !container) return;

    if (!pq || pq._staticOmitted) {
      const ovPilot = (state.overview?.logical_questions || {}).dev_pilot || {};
      if (pq?._staticOmitted && state.overview) {
        const sbO = ovPilot.stage_breakdown_non_overlapping || {};
        const dlO = ovPilot.dual_layout_summary || {};
        const sgO = ovPilot.so101_repair_guard_summary || {};
        const qCnt = ovPilot.unique_logical_questions ?? 100;
        const hCnt = (state.overview?.conditions || {}).dev_pilot?.healthy_controls ?? 40;
        const rCov = ovPilot.derived_copy_overlays?.remodel_copy_verified ?? 20;
        const exPilotO = (state.overview?.execution || {}).dev_pilot || {};
        const eligO = state.overview?.eligibility || {};
        const physO = sbO.physical_verified_total ?? eligO.physical_verified ?? 0;
        const execO = sbO.physical_executed_total ?? exPilotO.executed_tasks ?? 0;
        const rejO = sbO.physical_rejected_total ?? exPilotO.executed_rejected_tasks ?? 0;
        const unkO = sbO.physical_unknown_total ?? exPilotO.executed_unknown_tasks ?? 0;
        const rejStrictO = sbO.physical_rejected_strict_fail_total ?? exPilotO.rejected_with_evidence_tasks ?? 0;
        const rejEvO = sbO.physical_rejected_evidence_insufficient_total ?? exPilotO.rejected_evidence_insufficient_tasks ?? 0;
        const unexO = sbO.physical_unexecuted_total ?? exPilotO.unexecuted_tasks ?? (qCnt - execO);
        const trainO = sbO.training_eligible_total ?? eligO.training_eligible ?? 0;
        const blockedO = dlO.blocked_slots ?? 0;
        const priorO = dlO.prior_baseline_adaptable_slots ?? dlO.adaptable_slots;
        const recheckDescEn = dlO.recheck_applied
          ? `Baseline ${priorO}/${dlO.slots_audited} -> ${dlO.adaptable_slots}/${dlO.slots_audited} CPU (+${dlO.newly_unblocked_slots ?? 0} recheck, ${blockedO} blocked) · Orthogonal remodel SHA fix ${rCov}/20.`
          : `Blocked R1-Lite count: ${blockedO} · Orthogonal remodel SHA fix ${rCov}/20.`;
        const recheckDescZh = dlO.recheck_applied
          ? `基线 ${priorO}/${dlO.slots_audited} -> 当前 ${dlO.adaptable_slots}/${dlO.slots_audited} CPU (+${dlO.newly_unblocked_slots ?? 0} 复核解锁, ${blockedO} 阻塞) · 改建副本 SHA ${rCov}/20。`
          : `待通过 R1-Lite 数量: ${blockedO} · 改建副本 SHA ${rCov}/20。`;
        strip.innerHTML = `
          <div class="v4-stage-card panel">
            <div class="v4-stage-tag mono">${esc(bi("STAGE 1 · ROUND-1 MATERIALIZATION", "阶段 1 · 首轮原包对齐"))}</div>
            <div class="v4-stage-num">${esc(sbO.round1_initial_aligned)} / ${esc(qCnt)}</div>
            <div class="v4-stage-desc">${esc(bi(`${sbO.round1_pending_adaptation} pending initial adaptation.`, `${sbO.round1_pending_adaptation} 题首轮标为待适配。`))}</div>
          </div>
          <div class="v4-stage-card panel v4-stage-accent">
            <div class="v4-stage-tag mono">${esc(bi("STAGE 2 · CPU ADAPTATION & GUARD OVERLAY", "阶段 2 · CPU 适配与守卫层"))}</div>
            <div class="v4-stage-num">${esc(sbO.cpu_adapted_total)} / ${esc(qCnt)} <span class="v4-stage-sub mono">(${esc(dlO.adaptable_slots)}/${esc(dlO.slots_audited)} dual + ${esc(sgO.pairs_count)}/6 SO-101 guard)</span></div>
            <div class="v4-stage-desc">${esc(bi(recheckDescEn, recheckDescZh))}</div>
          </div>
          <div class="v4-stage-card panel">
            <div class="v4-stage-tag mono">${esc(bi("STAGE 3 · REAL PHYSICAL QUALIFICATION", "阶段 3 · 实际物理与训练资格"))}</div>
            <div class="v4-stage-num">${esc(physO)} / ${esc(qCnt)}</div>
            <div class="v4-stage-desc">${esc(bi(
              `Executed: ${execO} (Verified: ${physO} · Rejected: ${rejO} [Strict Fail: ${rejStrictO}, Evidence Insuff: ${rejEvO}] · Unknown: ${unkO}) · Unexecuted: ${unexO} · Trainable: ${trainO} · Controls: ${hCnt}`,
              `已执行: ${execO}（通过: ${physO} · 拒绝: ${rejO} [严格失败: ${rejStrictO}, 证据不足: ${rejEvO}] · 未知: ${unkO}）· 未执行: ${unexO} · 训练准入: ${trainO} · 对照: ${hCnt}`,
            ))}</div>
            ${stabilitySummary(exPilotO) ? `<div class="v4-stage-desc">${esc(stabilitySummary(exPilotO))}</div>` : ""}
          </div>
          ${renderProvenanceBannerHtml(ovPilot.training_overlap_summary, trainO)}
        `;
        container.innerHTML = `<div class="panel v4-seg-banner"><strong>${esc(bi("Public Static Summary Mode", "公开静态汇总模式"))}</strong><p>${esc(bi("Per-item dev pilot rows and slot IDs are omitted by default in static exports; verified aggregate totals appear above.", "公开静态导出默认不包含逐题 dev 明细，仅展示上方经核实的公开聚合汇总。"))}</p></div>`;
        return;
      }
      strip.innerHTML = "";
      container.innerHTML = `<div class="panel v4-loading-msg">${esc(
        state.loading.pilot
          ? bi("Loading dev pilot questions…", "正在加载 dev 试点逻辑题…")
          : bi("Pilot questions not loaded yet.", "试点逻辑题尚未加载。"),
      )}</div>`;
      return;
    }

    const sb = pq.stage_breakdown_non_overlapping || {};
    const dl = pq.dual_layout_summary || {};
    const sg = pq.so101_repair_guard_summary || {};
    const pending11 = pq.pending_r1lite_tasks || [];
    const newlyUnblocked = pq.newly_unblocked_r1lite_tasks || [];
    const byEmb = dl.by_embodiment || {};
    const pandaEmb = byEmb.dual_panda_v1 || {};
    const r1Emb = byEmb.r1lite_dual_v1 || {};
    const pandaOk = pandaEmb.adaptable ?? 26;
    const pandaTotal = pandaEmb.slots ?? 26;
    const r1Ok = r1Emb.adaptable ?? 0;
    const r1Total = r1Emb.slots ?? 37;
    const priorBase = dl.prior_baseline_adaptable_slots ?? dl.adaptable_slots ?? 52;
    const remodelOv = state.overview?.logical_questions?.dev_pilot?.derived_copy_overlays?.remodel_copy_verified ?? 20;
    const ovExPilot = state.overview?.execution?.dev_pilot || {};
    const ovElig = state.overview?.eligibility || {};
    const physVerifiedCnt = sb.physical_verified_total ?? ovElig.physical_verified ?? 0;
    const physExecutedCnt = sb.physical_executed_total ?? ovExPilot.executed_tasks ?? 0;
    const physRejectedCnt = sb.physical_rejected_total ?? ovExPilot.executed_rejected_tasks ?? 0;
    const physUnknownCnt = sb.physical_unknown_total ?? ovExPilot.executed_unknown_tasks ?? 0;
    const rejStrictCnt = sb.physical_rejected_strict_fail_total ?? ovExPilot.rejected_with_evidence_tasks ?? 0;
    const rejEvInsuffCnt = sb.physical_rejected_evidence_insufficient_total ?? ovExPilot.rejected_evidence_insufficient_tasks ?? 0;
    const physUnexecutedCnt = sb.physical_unexecuted_total ?? ovExPilot.unexecuted_tasks ?? (pq.logical_question_count - physExecutedCnt);
    const trainEligCnt = sb.training_eligible_total ?? ovElig.training_eligible ?? 0;

    let r1BannerHtml = "";
    let r1TargetGate = "blocked_r1lite";
    if (pending11.length > 0) {
      r1BannerHtml = `
      <div class="v4-r1lite-alert panel">
        <div class="v4-r1lite-head">
          <strong>${esc(bi(`Blocked R1-Lite Tasks (${pending11.length})`, `待通过 R1-Lite 阻塞题 (${pending11.length})`))}</strong>
          <button type="button" class="btn btn-xs btn-ghost" id="v4-btn-show-r1lite">${esc(bi(`Filter Only These ${pending11.length}`, `仅筛选这 ${pending11.length} 题`))}</button>
        </div>
        <div class="v4-r1lite-chips">
          ${pending11
            .map(
              (t) =>
                `<span class="v4-chip v4-chip-danger mono" title="${esc((t.gap_reasons || []).join(", "))}">${esc(t.slot_id)}|${esc(t.task_type)}</span>`
            )
            .join("")}
        </div>
      </div>`;
    } else if (newlyUnblocked.length > 0) {
      r1TargetGate = "newly_unblocked";
      r1BannerHtml = `
      <div class="v4-r1lite-alert panel">
        <div class="v4-r1lite-head">
          <strong>${esc(bi(`R1-Lite Re-Check Unblocked (${newlyUnblocked.length}) · Prior Baseline ${priorBase}/${dl.slots_audited} -> Current ${dl.adaptable_slots}/${dl.slots_audited} CPU`, `R1-Lite 复核已解锁 (${newlyUnblocked.length}) · 历史基线 ${priorBase}/${dl.slots_audited} -> 当前 ${dl.adaptable_slots}/${dl.slots_audited} CPU`))}</strong>
          <button type="button" class="btn btn-xs btn-ghost" id="v4-btn-show-r1lite">${esc(bi(`Filter These ${newlyUnblocked.length}`, `仅筛选这 ${newlyUnblocked.length} 题`))}</button>
        </div>
        <div class="v4-r1lite-chips">
          ${newlyUnblocked
            .map(
              (t) =>
                `<span class="v4-chip v4-badge-pass mono" title="${esc((t.prior_gap_reasons || []).join(", "))}">${esc(t.slot_id)}|${esc(t.task_type)}</span>`
            )
            .join("")}
        </div>
      </div>`;
    }

    strip.innerHTML = `
      <div class="v4-stage-card panel">
        <div class="v4-stage-tag mono">${esc(bi("STAGE 1 · ROUND-1 MATERIALIZATION", "阶段 1 · 首轮原包对齐"))}</div>
        <div class="v4-stage-num">${esc(sb.round1_initial_aligned)} / ${esc(pq.logical_question_count)}</div>
        <div class="v4-stage-desc">${esc(
          bi(
            `Panda 26 + SO-101 assembly 5 aligned; ${sb.round1_pending_adaptation} pending initial adaptation.`,
            `单 Panda 26 + SO-101 装配 5 题已对齐；其余 ${sb.round1_pending_adaptation} 题首轮标为待适配。`,
          ),
        )}</div>
      </div>
      <div class="v4-stage-card panel v4-stage-accent">
        <div class="v4-stage-tag mono">${esc(bi("STAGE 2 · CPU ADAPTATION & GUARD OVERLAY", "阶段 2 · CPU 适配与守卫层"))}</div>
        <div class="v4-stage-num">${esc(sb.cpu_adapted_total)} / ${esc(pq.logical_question_count)} <span class="v4-stage-sub mono">(${esc(dl.adaptable_slots)}/${esc(dl.slots_audited)} dual + ${esc(sg.pairs_count)}/6 SO-101 guard)</span></div>
        <div class="v4-stage-desc">${esc(
          bi(
            dl.recheck_applied
              ? `Dual-Panda ${pandaOk}/${pandaTotal} · R1-Lite ${r1Ok}/${r1Total} (baseline ${priorBase}/${dl.slots_audited} -> ${dl.adaptable_slots}/${dl.slots_audited}, +${newlyUnblocked.length} rechecked, ${pending11.length} blocked) · Remodel SHA fix ${remodelOv}/20.`
              : `Dual-Panda ${pandaOk}/${pandaTotal} · R1-Lite ${r1Ok}/${r1Total} (${pending11.length} blocked) · Orthogonal remodel SHA fix ${remodelOv}/20 (not double-counted).`,
            dl.recheck_applied
              ? `Dual-Panda ${pandaOk}/${pandaTotal} · R1-Lite ${r1Ok}/${r1Total}（基线 ${priorBase}/${dl.slots_audited} -> 当前 ${dl.adaptable_slots}/${dl.slots_audited}，复核解锁 ${newlyUnblocked.length}，阻塞 ${pending11.length}）· 改建副本 SHA 修复 ${remodelOv}/20。`
              : `Dual-Panda ${pandaOk}/${pandaTotal} · R1-Lite ${r1Ok}/${r1Total}（${pending11.length} 题阻塞）· 改建副本正交 SHA 修复 ${remodelOv}/20（不重复加和）。`,
          ),
        )}</div>
      </div>
      <div class="v4-stage-card panel">
        <div class="v4-stage-tag mono">${esc(bi("STAGE 3 · REAL PHYSICAL QUALIFICATION", "阶段 3 · 实际物理与训练资格"))}</div>
        <div class="v4-stage-num">${esc(physVerifiedCnt)} / ${esc(pq.logical_question_count)}</div>
        <div class="v4-stage-desc">${esc(
          bi(
            `Executed: ${physExecutedCnt} (Verified: ${physVerifiedCnt} · Rejected: ${physRejectedCnt} [Strict Fail: ${rejStrictCnt}, Evidence Insuff: ${rejEvInsuffCnt}] · Unknown: ${physUnknownCnt}) · Unexecuted: ${physUnexecutedCnt} · Trainable: ${trainEligCnt} · Controls: ${pq.healthy_control_count}`,
            `已执行: ${physExecutedCnt}（通过: ${physVerifiedCnt} · 拒绝: ${physRejectedCnt} [严格失败: ${rejStrictCnt}, 证据不足: ${rejEvInsuffCnt}] · 未知: ${physUnknownCnt}）· 未执行: ${physUnexecutedCnt} · 训练准入: ${trainEligCnt} · 对照副包: ${pq.healthy_control_count}`,
          ),
        )}</div>
        ${stabilitySummary(ovExPilot) ? `<div class="v4-stage-desc">${esc(stabilitySummary(ovExPilot))}</div>` : ""}
      </div>
      ${r1BannerHtml}
      ${renderProvenanceBannerHtml(pq.training_overlap_summary || state.overview?.logical_questions?.dev_pilot?.training_overlap_summary, trainEligCnt)}
    `;
    const r1Btn = $("v4-btn-show-r1lite");
    if (r1Btn) {
      r1Btn.onclick = () => {
        state.pqFilters.gate = r1TargetGate;
        if ($("v4-pq-gate")) $("v4-pq-gate").value = r1TargetGate;
        renderPilotQuestionsList();
      };
    }

    // Populate 20 mother slot dropdown once
    const mSel = $("v4-pq-mother");
    if (mSel && mSel.options.length <= 1) {
      const seenSlots = new Map();
      for (const q of pq.questions || []) {
        if (!seenSlots.has(q.slot_id)) {
          seenSlots.set(q.slot_id, `${q.slot_id} · ${q.catalog_id.slice(0, 12)}`);
        }
      }
      for (const [sid, lbl] of Array.from(seenSlots.entries()).sort()) {
        const opt = document.createElement("option");
        opt.value = sid;
        opt.textContent = lbl;
        mSel.appendChild(opt);
      }
    }

    renderPilotQuestionsList();
  }

  function matchesPqGate(q, gate) {
    if (gate === "ALL") return true;
    if (gate === "executed") return q.execution_status !== "unexecuted";
    if (gate === "physical_verified") return Boolean(q.eligibility?.physical_verified);
    if (gate === "executed_rejected") return q.execution_status === "executed_rejected";
    if (gate === "rejected_strict_fail") return q.physical_execution?.rejection_kind === "strict_fail_with_evidence";
    if (gate === "rejected_evidence_insufficient") return q.physical_execution?.rejection_kind === "evidence_insufficient_replay_skipped";
    if (gate === "executed_unknown") return q.execution_status === "executed_unknown";
    if (gate === "unexecuted") return q.execution_status === "unexecuted";
    if (gate === "blocked_r1lite") return q.planned_embodiment === "r1lite_dual_v1" && !q.cpu_adaptation?.cpu_adaptable;
    if (gate === "newly_unblocked") return Boolean(q.cpu_adaptation?.newly_unblocked);
    if (gate === "cpu_ready") return Boolean(q.cpu_adaptation?.cpu_adaptable);
    if (gate === "dual_layout") return q.dual_layout != null;
    if (gate === "so101_guard") return q.so101_repair_guard != null;
    if (gate === "remodel_copy") return Boolean(q.cpu_adaptation?.remodel_copy_verified);
    if (gate === "round1_pending") return !q.round1_layout?.aligned;
    return true;
  }

  function matchesPqOverlap(q, overlap) {
    if (overlap === "ALL") return true;
    const ov = q.training_overlap;
    if (overlap === "audit_unknown") {
      return !ov || !ov.audit_present || ov.provenance_status === "unknown";
    }
    if (!ov || !ov.audit_present) return false;
    if (overlap === "static_manifest_hit") return Boolean(ov.static_skill_train_hit);
    if (overlap === "multiturn_manifest_hit") return Boolean(ov.multiturn_train_hit);
    if (overlap === "static_only_manifest") return Boolean(ov.static_skill_train_hit && !ov.multiturn_train_hit);
    if (overlap === "blocklist_restricted") return Boolean(ov.hits_v2_v3_dev_blocklist_only && !ov.static_skill_train_hit);
    return true;
  }

  function renderPilotQuestionsList() {
    const pq = state.pilot;
    const container = $("v4-pilot-container");
    const countEl = $("v4-pq-count");
    if (!pq || !container) return;

    const f = state.pqFilters;
    const needle = f.search.trim().toLowerCase();
    const safeQuestions = (pq.questions || []).filter((q) => !FORBIDDEN_SPLITS.has(String(q.split || "")));
    const filtered = safeQuestions.filter((q) => {
      if (f.mother !== "ALL" && q.slot_id !== f.mother) return false;
      if (f.task !== "ALL" && q.task_type !== f.task) return false;
      if (f.emb !== "ALL" && q.planned_embodiment !== f.emb) return false;
      if (!matchesPqGate(q, f.gate)) return false;
      if (!matchesPqOverlap(q, f.overlap)) return false;
      if (needle) {
        const hay = [
          q.logical_question_id,
          q.slot_id,
          q.catalog_id,
          q.family_id,
          q.task_type,
          q.planned_embodiment,
          q.cpu_adaptation?.status,
          ...(q.cpu_adaptation?.gap_reasons || []),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    if (countEl) {
      countEl.textContent = bi(
        `${filtered.length} / ${safeQuestions.length} unique questions`,
        `${filtered.length} / ${safeQuestions.length} 唯一逻辑题`,
      );
    }

    if (!filtered.length) {
      container.innerHTML = `<div class="panel v4-empty-msg">${esc(bi("No pilot questions match the current filters.", "没有符合筛选条件的试点逻辑题。"))}</div>`;
      return;
    }

    const renderQuestionRow = (q) => {
      const cpuOk = Boolean(q.cpu_adaptation?.cpu_adaptable);
      const cpuCls = cpuOk ? "v4-badge-pass" : "v4-badge-danger";
      const r1Cls = q.round1_layout?.aligned ? "v4-badge-pass" : "v4-badge-slate";
      const gaps = q.cpu_adaptation?.gap_reasons || [];
      const copies = q.derived_copies || [];
      const warn = q.dual_layout?.cum_ik_warning || q.dual_layout_recheck?.cum_ik_warning;
      const recheckUnblocked = Boolean(q.cpu_adaptation?.newly_unblocked);
      const physVerified = Boolean(q.eligibility?.physical_verified);
      const trainEligible = Boolean(q.eligibility?.training_eligible);
      const execCls = q.execution_status === "executed_verified"
        ? "v4-badge-pass"
        : q.execution_status === "executed_rejected"
          ? "v4-badge-danger"
          : q.execution_status === "executed_unknown"
            ? "v4-badge-amber"
            : "v4-badge-slate";
      const physEx = q.physical_execution;
      let physExecPillHtml = "";
      if (physEx) {
        const retryNote = (physEx.attempt_count > 1 || physEx.retry_index > 0)
          ? ` · retry=${physEx.retry_index} (${physEx.attempt_count} attempts)`
          : "";
        const ctrlNote = (physEx.requires_healthy_control && physEx.control_verified)
          ? ` · ctrl_verified`
          : (physEx.requires_healthy_control && physEx.control_skipped)
            ? ` · ctrl_skipped`
            : "";
        const attNullNote = (physEx.attempt_id == null || physEx.attempt_id_observed === false)
          ? ` · attempt_id=null`
          : "";
        if (physEx.acceptance_status === "Verified") {
          const stabilityNote = physEx.stability_status === "pending_independent_validation"
            ? ` · ${physEx.verified_attempt_count === 1 ? bi("single verified pass", "单次验证通过") : bi("multiple verified passes", "多次验证通过")} · ${bi("independent validation pending", "待独立验证")}`
            : "";
          physExecPillHtml = `<div class="v4-q-copies"><span class="v4-copy-pill mono">verified · replay_verified · ${esc(physEx.total_steps)} steps · ${esc(physEx.decoded_image_frames)} frames · ${esc(physEx.execution_mode)}${esc(retryNote)}${esc(ctrlNote)}${esc(stabilityNote)}</span></div>`;
        } else if (physEx.acceptance_status === "Unknown") {
          physExecPillHtml = `<div class="v4-q-copies"><span class="v4-copy-pill mono">acceptance_unknown · replay_skipped${esc(ctrlNote)}${esc(attNullNote)} · ${bi("Stop reason", "停止原因")} ${esc(physEx.stop_reason || "—")} · ${bi("Raw receipt status", "原始回执状态")} ${esc(physEx.attempt_status || "—")} · ${esc((physEx.failure_categories || []).join(", "))}${esc(retryNote)}</span></div>`;
        } else if (physEx.rejection_kind === "strict_fail_with_evidence") {
          physExecPillHtml = `<div class="v4-q-copies"><span class="v4-copy-pill mono">strict_fail · evidence_complete · ${esc(physEx.total_steps)} steps · ${esc(physEx.decoded_image_frames)} frames · ${esc((physEx.conflict_reasons || []).join(", ") || "strict_rejected")}${esc(retryNote)}${esc(ctrlNote)}</span></div>`;
        } else {
          physExecPillHtml = `<div class="v4-q-copies"><span class="v4-copy-pill mono">evidence_insufficient · replay_skipped${esc(ctrlNote)}${esc(attNullNote)} · ${bi("Stop reason", "停止原因")} ${esc(physEx.stop_reason || "—")} · ${bi("Raw receipt status", "原始回执状态")} ${esc(physEx.attempt_status || "—")} · ${esc((physEx.failure_categories || []).join(", "))}${esc(retryNote)}</span></div>`;
        }
      }

      return `
        <div class="v4-q-row">
          <div class="v4-q-main">
            <code class="v4-q-id">${esc(q.logical_question_id)}</code>
            <span class="v4-badge">${esc(q.task_type)}</span>
            <span class="v4-badge v4-badge-sky">${esc(q.planned_embodiment)}</span>
            ${recheckUnblocked ? `<span class="v4-badge v4-badge-pass">${esc(bi("Recheck Unblocked", "复核已解锁"))}</span>` : ""}
            ${q.healthy_packet_present ? `<span class="v4-badge">${esc(bi("+Healthy Ctrl", "+健康对照"))}</span>` : ""}
            ${!f.grouped ? renderOverlapBadgeHtml(q.training_overlap) : ""}
          </div>
          <div class="v4-q-stages">
            <span class="v4-badge ${r1Cls}" title="${esc(q.round1_layout?.status)}">${esc(bi("R1:", "首轮:"))} ${esc(q.round1_layout?.aligned ? bi("Aligned", "对齐") : bi("Pending", "待适配"))}</span>
            <span class="v4-badge ${cpuCls}" title="${esc(q.cpu_adaptation?.status)}">${esc(bi("CPU:", "CPU:"))} ${esc(q.cpu_adaptation?.status || "—")}</span>
            <span class="v4-badge ${execCls}">${esc(bi("Exec:", "执行:"))} ${esc(q.execution_status)}</span>
            <span class="v4-badge ${physVerified ? "v4-badge-pass" : q.execution_status === "executed_rejected" ? "v4-badge-danger" : q.execution_status === "executed_unknown" ? "v4-badge-amber" : "v4-badge-dim"}">${esc(bi("Phys:", "物理:"))} ${physVerified ? esc(bi("Verified", "已验证")) : q.execution_status === "executed_rejected" ? esc(physEx?.rejection_kind === "strict_fail_with_evidence" ? bi("Rejected (Strict)", "拒绝(严格)") : bi("Rejected (No Replay)", "拒绝(缺证据)")) : q.execution_status === "executed_unknown" ? esc(bi("Unknown (Undetermined)", "未知(未定)")) : "0"}</span>
            <span class="v4-badge v4-badge-dim">${esc(bi("Train:", "训练:"))} ${trainEligible ? "1" : "0"}</span>
          </div>
          ${physExecPillHtml}
          ${
            copies.length
              ? `<div class="v4-q-copies">${copies
                  .map(
                    (c) =>
                      `<span class="v4-copy-pill mono">${esc(c.kind)}${
                        c.guard_passed === true ? ":ok" : c.strict_sha_gate_passed === true ? ":sha_ok" : c.adaptable === false ? ":blocked" : ""
                      }</span>`
                  )
                  .join("")}</div>`
              : ""
          }
          ${warn ? `<div class="v4-q-warn mono">${esc(bi("IK warning:", "IK 告警:"))} ${esc(warn)}</div>` : ""}
          ${gaps.length ? `<div class="v4-q-gaps mono">${esc(gaps.join(" · "))}</div>` : ""}
        </div>
      `;
    };

    if (!f.grouped) {
      container.innerHTML = `<div class="panel v4-q-list">${filtered.map(renderQuestionRow).join("")}</div>`;
      return;
    }

    const groups = new Map();
    for (const q of filtered) {
      if (!groups.has(q.slot_id)) {
        groups.set(q.slot_id, {
          slot_id: q.slot_id,
          catalog_id: q.catalog_id,
          family_id: q.family_id,
          items: [],
        });
      }
      groups.get(q.slot_id).items.push(q);
    }

    container.innerHTML = Array.from(groups.values())
      .map((g) => {
        const readyCnt = g.items.filter((i) => i.cpu_adaptation?.cpu_adaptable).length;
        const blockedCnt = g.items.length - readyCnt;
        return `
        <article class="panel v4-mother-group">
          <header class="v4-mg-head">
            <div>
              <strong class="mono">${esc(g.slot_id)}</strong>
              <code class="v4-mg-cid">${esc(g.catalog_id)}</code>
              <span class="v4-mg-fam">${esc(g.family_id)}</span>
            </div>
            <div class="v4-mg-counts mono">
              <span>${esc(bi(`${g.items.length} questions`, `${g.items.length} 题`))}</span>
              <span class="v4-badge v4-badge-pass">${esc(bi(`CPU ${readyCnt}`, `CPU就绪 ${readyCnt}`))}</span>
              ${blockedCnt ? `<span class="v4-badge v4-badge-danger">${esc(bi(`Blocked ${blockedCnt}`, `阻塞 ${blockedCnt}`))}</span>` : ""}
              ${renderOverlapBadgeHtml(g.items[0]?.training_overlap)}
            </div>
          </header>
          <div class="v4-q-list">${g.items.map(renderQuestionRow).join("")}</div>
        </article>`;
      })
      .join("");
  }

  function renderMothersPanel() {
    const doc = state.mothers;
    const restrictedEl = $("v4-restricted-bar");
    const grid = $("v4-mothers-grid");
    const countEl = $("v4-m-count");
    const moreWrap = $("v4-m-more-wrap");
    if (!restrictedEl || !grid) return;

    if (!doc || doc._staticOmitted) {
      if (doc?._staticOmitted && state.overview) {
        const rsO = state.overview.restricted_summary || {};
        restrictedEl.innerHTML = `
          <div>
            <strong>${esc(bi("Restricted & Sealed Isolation Summary", "受限与封存数据隔离汇总"))}</strong>
            <span>${esc(bi(`${fmtInt(rsO.total_restricted_blueprints)} restricted mothers withheld (heldout ${fmtInt(rsO.by_bucket?.heldout)}, quarantined ${fmtInt(rsO.by_bucket?.quarantined_pool)}, val ${fmtInt(rsO.by_bucket?.val_reserved)}).`, `共 ${fmtInt(rsO.total_restricted_blueprints)} 张受限母图已隔离（heldout ${fmtInt(rsO.by_bucket?.heldout)}、隔离池 ${fmtInt(rsO.by_bucket?.quarantined_pool)}、val ${fmtInt(rsO.by_bucket?.val_reserved)}）。`))}</span>
          </div>
        `;
        grid.innerHTML = `<div class="panel v4-seg-banner" style="grid-column:1/-1"><strong>${esc(bi("Public Static Summary Mode", "公开静态汇总模式"))}</strong><p>${esc(bi("Per-blueprint rows and dev/heldout details are omitted in public static exports.", "公开静态导出默认仅提供汇总统计，不包含逐图与 dev 明细。"))}</p></div>`;
        if (moreWrap) moreWrap.hidden = true;
        return;
      }
      restrictedEl.innerHTML = "";
      grid.innerHTML = `<div class="panel v4-loading-msg">${esc(
        state.loading.mothers
          ? bi("Loading 5,087 public mothers & 5×4 matrix…", "正在按需加载 5,087 张公开母图与 5×4 矩阵…")
          : bi("Click to load mothers index.", "切换标签页后加载母图索引。"),
      )}</div>`;
      if (moreWrap) moreWrap.hidden = true;
      return;
    }

    const rs = doc.restricted_summary || {};
    restrictedEl.innerHTML = `
      <div>
        <strong>${esc(bi("Restricted & Sealed Isolation Summary", "受限与封存数据隔离汇总"))}</strong>
        <span>${esc(
          bi(
            `${fmtInt(rs.total_restricted_blueprints)} mothers (${fmtInt(rs.matrix_cells_isolated)} matrix cells) withheld as aggregate counts only — heldout: ${fmtInt(rs.by_bucket?.heldout)}, val_reserved: ${fmtInt(rs.by_bucket?.val_reserved)}, quarantined: ${fmtInt(rs.by_bucket?.quarantined_pool)}, isolated: ${fmtInt(rs.by_bucket?.quality_or_leakage_isolated)}. Exported rows: ${fmtInt(rs.individual_records_exported)}.`,
            `共 ${fmtInt(rs.total_restricted_blueprints)} 张受限母图（${fmtInt(rs.matrix_cells_isolated)} 格矩阵）仅以汇总呈现，零逐条导出 — heldout: ${fmtInt(rs.by_bucket?.heldout)}、val: ${fmtInt(rs.by_bucket?.val_reserved)}、隔离池: ${fmtInt(rs.by_bucket?.quarantined_pool)}、质量隔离: ${fmtInt(rs.by_bucket?.quality_or_leakage_isolated)}。`,
          ),
        )}</span>
      </div>
    `;

    const f = state.mFilters;
    const needle = f.search.trim().toLowerCase();
    const safeMothers = (doc.mothers || []).filter((m) => !FORBIDDEN_SPLITS.has(String(m.split || "")));
    const filtered = safeMothers.filter((m) => {
      if (f.analyzableOnly && !m.analyzable) return false;
      if (f.pilotOnly && !m.in_dev_pilot) return false;
      if (f.split !== "ALL" && m.split !== f.split) return false;
      if (f.disp !== "ALL" && m.disposition !== f.disp) return false;
      if (f.lic !== "ALL" && m.license_class !== f.lic) return false;
      if (needle) {
        const hay = [
          m.catalog_id,
          m.family_id,
          m.source,
          m.split,
          m.disposition,
          ...(m.static_failure_reasons || []),
        ]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    if (countEl) {
      countEl.textContent = bi(
        `${fmtInt(filtered.length)} / ${fmtInt(safeMothers.length)} public mothers`,
        `${fmtInt(filtered.length)} / ${fmtInt(safeMothers.length)} 张公开母图`,
      );
    }

    const shown = filtered.slice(0, f.limit);
    if (moreWrap) moreWrap.hidden = shown.length >= filtered.length;

    if (!shown.length) {
      grid.innerHTML = `<div class="panel v4-empty-msg">${esc(bi("No public mothers match your filter.", "没有匹配的公开母图。"))}</div>`;
      return;
    }

    const cellChar = (st) => {
      if (st === "derivable") return { cls: "mcell-ok", txt: "✓" };
      if (st === "static_inapplicable") return { cls: "mcell-no", txt: "✕" };
      if (st === "unchecked") return { cls: "mcell-unk", txt: "?" };
      return { cls: "mcell-na", txt: "·" };
    };

    grid.innerHTML = shown
      .map((m) => {
        const mat = m.matrix_5x4 || {};
        const matrixRows = TASKS.map((t) => {
          const tMap = mat[t] || {};
          const tds = EMBODIMENTS.map(([ek]) => {
            const c = cellChar(tMap[ek]);
            return `<td class="${c.cls}" title="${esc(`${t} × ${ek}: ${tMap[ek] || "unprobed"}`)}">${c.txt}</td>`;
          }).join("");
          return `<tr><th>${esc(t.slice(0, 4))}</th>${tds}</tr>`;
        }).join("");

        return `
          <article class="panel v4-m-card">
            <div class="v4-m-top">
              <code class="v4-m-cid">${esc(m.catalog_id)}</code>
              <span class="v4-badge">${esc(m.split)}</span>
              <span class="v4-badge ${m.disposition === "retain" ? "v4-badge-pass" : "v4-badge-slate"}">${esc(m.disposition)}</span>
              ${m.in_dev_pilot ? `<span class="v4-badge v4-badge-teal">${esc(bi(`Pilot (${m.pilot_task_count})`, `试点 (${m.pilot_task_count})`))}</span>` : ""}
            </div>
            <div class="v4-m-meta">
              <span>${esc(m.source)}</span> ·
              <span class="mono">${esc(m.family_id)}</span> ·
              <span>${esc(m.pieces)} pcs</span> ·
              <span>${esc(m.license_class)}</span>
            </div>
            <table class="v4-matrix-tbl" aria-label="5x4 matrix">
              <thead><tr><th></th>${EMBODIMENTS.map(([, lbl]) => `<th>${esc(lbl)}</th>`).join("")}</tr></thead>
              <tbody>${matrixRows}</tbody>
            </table>
            ${
              (m.static_failure_reasons || []).length
                ? `<div class="v4-m-reasons mono">${esc(m.static_failure_reasons.slice(0, 4).join(" · "))}</div>`
                : ""
            }
          </article>
        `;
      })
      .join("");
  }

  function renderAcceptancePanel() {
    const acc = state.acceptance;
    const splitEl = $("v4-qual-split");
    const tbody = $("v4-acc-tbody");
    const countEl = $("v4-acc-count");
    if (!splitEl || !tbody) return;

    if (!acc || acc._staticOmitted) {
      if (acc?._staticOmitted && state.overview) {
        const ovS = state.overview || {};
        const accSum = (ovS.execution || {}).dev_acceptance_v2 || {};
        const pilotEx = (ovS.execution || {}).dev_pilot || {};
        const elig = ovS.eligibility || {};
        const totalPilotQ = (ovS.logical_questions || {}).dev_pilot?.unique_logical_questions ?? 100;
        const v4Ver = elig.v4_question_verified ?? elig.physical_verified ?? 0;
        const execCnt = pilotEx.executed_tasks ?? 0;
        const rejCnt = pilotEx.executed_rejected_tasks ?? 0;
        const unkCnt = pilotEx.executed_unknown_tasks ?? 0;
        const rejStrict = pilotEx.rejected_with_evidence_tasks ?? 0;
        const rejEv = pilotEx.rejected_evidence_insufficient_tasks ?? 0;
        const unexCnt = pilotEx.unexecuted_tasks ?? totalPilotQ;
        splitEl.innerHTML = `
          <div class="panel v4-qual-card">
            <div class="v4-stage-tag mono">${esc(bi("NEW V4 DEV PILOT QUALIFICATION", "V4 新试点资格状态"))}</div>
            <div class="v4-stage-num">${esc(bi(`${v4Ver} / ${totalPilotQ} Verified`, `${v4Ver} / ${totalPilotQ} 物理已验证`))}</div>
            <div class="v4-stage-desc">${esc(bi(`Execution: ${execCnt} Executed (${v4Ver} Verified · ${rejCnt} Rejected [Strict: ${rejStrict}, Ev-Insuff: ${rejEv}] · ${unkCnt} Unknown) / ${unexCnt} Unexecuted · Physical: ${elig.physical_verified ?? 0} · Trainable: ${elig.training_eligible ?? 0}`, `执行态: ${execCnt} 已执行（通过 ${v4Ver} · 拒绝 ${rejCnt} [严格失败: ${rejStrict}, 证据不足: ${rejEv}] · 未知 ${unkCnt}）/ ${unexCnt} 未执行 · 物理验证: ${elig.physical_verified ?? 0} · 训练准入: ${elig.training_eligible ?? 0}`))}</div>
          </div>
          <div class="panel v4-qual-card">
            <div class="v4-stage-tag mono">${esc(bi("LEGACY DEV_ACCEPTANCE_V2 (AGGREGATE ONLY)", "历史 dev_acceptance_v2（仅汇总）"))}</div>
            <div class="v4-stage-num">${esc(accSum.accepted)} ${esc(bi("Accepted", "通过"))} / ${esc(accSum.rejected)} ${esc(bi("Rejected", "拒绝"))} / ${esc(accSum.unknown)} ${esc(bi("Unknown", "未知"))}</div>
            <div class="v4-stage-desc">${esc(bi(`Total audited: ${accSum.total_audited} (per-case dev receipts omitted in public static export).`, `共审计 ${accSum.total_audited} 题（公开静态导出不包含逐题明细）。`))}</div>
          </div>
        `;
        tbody.innerHTML = `<tr><td colspan="7" class="v4-loading-msg">${esc(bi("Per-case dev acceptance rows are omitted by default in public static mode.", "公开静态模式下默认不导出逐条 dev 验收明细。"))}</td></tr>`;
        return;
      }
      splitEl.innerHTML = "";
      tbody.innerHTML = `<tr><td colspan="7" class="v4-loading-msg">${esc(
        state.loading.acceptance
          ? bi("Loading dev acceptance v2…", "正在按需加载 dev 验收记录…")
          : bi("Not loaded yet.", "尚未加载。"),
      )}</td></tr>`;
      return;
    }

    const sum = acc.summary || {};
    const ov = state.overview || {};
    const pilotEx = (ov.execution || {}).dev_pilot || {};
    const elig = ov.eligibility || {};
    const totalPilotQ = (ov.logical_questions || {}).dev_pilot?.unique_logical_questions ?? 100;
    const v4Ver = elig.v4_question_verified ?? elig.physical_verified ?? 0;
    const execCnt = pilotEx.executed_tasks ?? 0;
    const rejCnt = pilotEx.executed_rejected_tasks ?? 0;
    const unkCnt = pilotEx.executed_unknown_tasks ?? 0;
    const rejStrict = pilotEx.rejected_with_evidence_tasks ?? 0;
    const rejEv = pilotEx.rejected_evidence_insufficient_tasks ?? 0;
    const unexCnt = pilotEx.unexecuted_tasks ?? totalPilotQ;

    splitEl.innerHTML = `
      <div class="panel v4-qual-card">
        <div class="v4-stage-tag mono">${esc(bi("NEW V4 DEV PILOT QUALIFICATION", "V4 新试点资格状态"))}</div>
        <div class="v4-stage-num">${esc(bi(`${v4Ver} / ${totalPilotQ} Verified`, `${v4Ver} / ${totalPilotQ} 物理已验证`))}</div>
        <div class="v4-stage-desc">${esc(
          bi(
            `Execution: ${execCnt} Executed (${v4Ver} Verified · ${rejCnt} Rejected [Strict: ${rejStrict}, Ev-Insuff: ${rejEv}] · ${unkCnt} Unknown) / ${unexCnt} Unexecuted · Physical Verified: ${elig.physical_verified ?? 0} · Training Eligible: ${elig.training_eligible ?? 0}`,
            `执行态: ${execCnt} 已执行（通过 ${v4Ver} · 拒绝 ${rejCnt} [严格失败: ${rejStrict}, 证据不足: ${rejEv}] · 未知 ${unkCnt}）/ ${unexCnt} 未执行 · 物理验证: ${elig.physical_verified ?? 0} · 训练准入: ${elig.training_eligible ?? 0}`,
          ),
        )}</div>
      </div>
      <div class="panel v4-qual-card">
        <div class="v4-stage-tag mono">${esc(bi("LEGACY DEV_ACCEPTANCE_V2 (HISTORICAL AUDIT)", "历史 dev_acceptance_v2 审计"))}</div>
        <div class="v4-stage-num">${esc(sum.accepted)} ${esc(bi("Accepted", "通过"))} / ${esc(sum.rejected)} ${esc(bi("Rejected", "拒绝"))} / ${esc(sum.unknown)} ${esc(bi("Unknown", "未知"))}</div>
        <div class="v4-stage-desc">${esc(
          bi(
            `Total audited: ${sum.total_audited} · Historical engineering_passed=${sum.engineering_passed_historical_only} (all lack complete V4 evidence; Unknown is never folded into Rejected).`,
            `共审计 ${sum.total_audited} 题 · 旧工程成功=${sum.engineering_passed_historical_only}（均缺完整 V4 证据；Unknown 绝不合并入拒绝）。`,
          ),
        )}</div>
      </div>
    `;

    const f = state.accFilters;
    const needle = f.search.trim().toLowerCase();
    const safeCases = (acc.cases || []).filter((c) => !FORBIDDEN_SPLITS.has(String(c.split || "")));
    const filtered = safeCases.filter((c) => {
      if (f.status !== "ALL" && c.acceptance_status !== f.status) return false;
      if (f.cat !== "ALL" && c.category !== f.cat) return false;
      if (needle) {
        const hay = [c.case_id, c.category, c.embodiment, c.source_audit_state, ...(c.conflict_reasons || [])]
          .join(" ")
          .toLowerCase();
        if (!hay.includes(needle)) return false;
      }
      return true;
    });

    if (countEl) {
      countEl.textContent = bi(`${filtered.length} / ${safeCases.length} audited cases`, `${filtered.length} / ${safeCases.length} 条已审计`);
    }

    const statusBadge = (s) => {
      if (s === "Accepted") return "v4-badge-pass";
      if (s === "Rejected") return "v4-badge-danger";
      return "v4-badge-amber";
    };

    tbody.innerHTML = filtered
      .map(
        (c) => `
      <tr>
        <td class="mono">${esc(c.case_id)}</td>
        <td>${esc(c.category || "—")} · <span class="mono">${esc(c.embodiment || "—")}</span></td>
        <td class="mono">${esc(c.source_audit_state)}</td>
        <td><span class="v4-badge ${statusBadge(c.acceptance_status)}">${esc(c.acceptance_status)}</span></td>
        <td>${c.engineering_passed ? "✓" : "—"}</td>
        <td class="mono">${esc(c.missing_runtime_fields_count)}</td>
        <td class="mono">${c.training_eligible ? "true" : "false"}</td>
      </tr>`
      )
      .join("");
  }

  function renderComparisonsPanel() {
    const body = $("v4-comparisons-body");
    if (!body) return;
    const cmp = state.comparisons;
    if (!cmp) {
      body.innerHTML = `<div class="panel v4-loading-msg">${esc(
        state.loading.comparisons
          ? bi("Loading segregated Historical & TCP comparisons…", "正在按需加载历史与 TCP 独立对照…")
          : bi("Not loaded yet.", "尚未加载。"),
      )}</div>`;
      return;
    }
    const hist = cmp.historical_reference || {};
    const tcp = cmp.tcp_counterfactual_comparison || {};
    const vpHist = cmp.v4_pilot_attempt_history || null;
    const roundSummary = vpHist?.execution_round_summary || {};
    const p1140 = tcp.primary_1140_totals?.after_probe_status_counts ?? tcp.primary_1140_totals ?? {};

    const vpCardHtml = vpHist
      ? `
        <div class="panel v4-qual-card">
          <div class="v4-stage-tag mono">${esc(bi("DEV PILOT ATTEMPT HISTORY (SEGREGATED)", "DEV 试点历史尝试（按最新题汇总）"))}</div>
          <div class="v4-stage-num">${esc(fmtInt(vpHist.total_attempts))} ${esc(bi("Pilot Attempts", "次历史尝试"))} → ${esc(fmtInt(vpHist.unique_logical_questions))} ${esc(bi("Latest", "最新题"))}</div>
          <div class="v4-stage-desc">${esc(
            bi(
              `Latest: ${fmtInt(vpHist.latest_verified_questions)} Verified · ${fmtInt(vpHist.latest_rejected_questions)} Rejected · ${fmtInt(vpHist.latest_unknown_questions ?? 0)} Unknown · History attempts: ${fmtInt(vpHist.verified_attempts)} Ver / ${fmtInt(vpHist.rejected_attempts)} Rej / ${fmtInt(vpHist.unknown_attempts ?? 0)} Unk · Policy: ${vpHist.latest_retry_policy || "latest_retry_index_wins"}`,
              `最新汇总: ${fmtInt(vpHist.latest_verified_questions)} 通过 · ${fmtInt(vpHist.latest_rejected_questions)} 拒绝 · ${fmtInt(vpHist.latest_unknown_questions ?? 0)} 未知 · 历史尝试: ${fmtInt(vpHist.verified_attempts)} 通过 / ${fmtInt(vpHist.rejected_attempts)} 拒绝 / ${fmtInt(vpHist.unknown_attempts ?? 0)} 未知 · 策略: 最新 retry 优先`,
            ),
          )}</div>
        </div>`
      : "";

    const vpListHtml = (vpHist && Array.isArray(vpHist.attempts) && vpHist.attempts.length)
      ? `<div class="panel v4-q-list" style="margin-top:12px">${vpHist.attempts.map((a) => `
        <div class="v4-q-row">
          <div class="v4-q-main">
            <code class="v4-q-id">${esc(a.logical_question_id)}</code>
            <span class="v4-badge mono">retry=${esc(a.retry_index)}</span>
            ${a.execution_round === "panda_round4" ? `<span class="v4-badge v4-badge-sky">Panda R4</span>` : a.execution_round === "panda_round5" ? `<span class="v4-badge v4-badge-sky">Panda R5</span>` : ""}
            <span class="v4-badge ${a.acceptance_status === "Verified" ? "v4-badge-pass" : a.acceptance_status === "Unknown" ? "v4-badge-amber" : "v4-badge-danger"}">${esc(a.acceptance_status)}</span>
            ${a.is_latest ? `<span class="v4-badge v4-badge-sky">${esc(bi("Latest", "最新"))}</span>` : `<span class="v4-badge v4-badge-dim">${esc(bi("Prior Attempt", "历史尝试"))}</span>`}
            ${a.control_verified ? `<span class="v4-badge v4-badge-pass">${esc(bi("Ctrl Verified", "对照已验证"))}</span>` : a.control_skipped ? `<span class="v4-badge v4-badge-slate">${esc(bi("Ctrl Skipped", "对照跳过"))}</span>` : ""}
            ${a.attempt_id == null ? `<span class="v4-badge v4-badge-dim">attempt_id=null</span>` : ""}
          </div>
        </div>`).join("")}</div>`
      : "";
    const roundSummaryHtml = ["panda_round4", "panda_round5"]
      .filter((round) => roundSummary[round])
      .map((round) => {
        const r = roundSummary[round];
        const label = round === "panda_round4" ? "Panda R4" : "Panda R5";
        return `${label}: ${fmtInt(r.attempt_count)} attempts (${fmtInt(r.verified)} Verified · ${fmtInt(r.rejected)} Rejected)`;
      })
      .join(" · ");

    body.innerHTML = `
      <div class="panel v4-seg-banner">
        <strong>${esc(bi("Segregated Reference Only (mixed_with_main_tables = false)", "独立对照面板（绝不混入主表）"))}</strong>
        <p>${esc(tcp.comparison_note || bi("Historical receipts and TCP counterfactual counts are displayed here strictly separated from V4 canonical totals.", "历史回执与 TCP 反事实对照严格独立展示，不混入 V4 主表。"))}</p>
      </div>
      ${roundSummaryHtml ? `<div class="panel v4-seg-banner"><strong>${esc(bi("Panda dev receipts through round 5", "Panda dev 回执截至第五轮"))}</strong><p>${esc(roundSummaryHtml)}</p></div>` : ""}
      <div class="v4-qual-split">
        ${vpCardHtml}
        <div class="panel v4-qual-card">
          <div class="v4-stage-tag mono">${esc(bi("PHASE 0 · HISTORICAL RECEIPT AUDIT", "Phase 0 · 历史回执审计"))}</div>
          <div class="v4-stage-num">${esc(fmtInt(hist.total_audited_scenario_attempts))} ${esc(bi("Historical Attempts", "条历史尝试"))}</div>
          <div class="v4-stage-desc">${esc(
            bi(
              `Scoring: ${hist.scoring_version || "—"} · Verdict: ${hist.reuse_verdict || "reference_only"} · Heldout Accessed: ${Boolean(hist.heldout_accessed)}`,
              `评分版本: ${hist.scoring_version || "—"} · 复用判定: ${hist.reuse_verdict || "仅作参考"} · 访问 heldout: ${Boolean(hist.heldout_accessed)}`,
            ),
          )}</div>
        </div>
        <div class="panel v4-qual-card">
          <div class="v4-stage-tag mono">${esc(bi("PHASE 3 · TCP COUNTERFACTUAL PILOT (1,140 CELLS)", "Phase 3 · TCP 静态对照试点 (1,140 格)"))}</div>
          <div class="v4-stage-num">${esc(fmtInt(tcp.total_cells))} ${esc(bi("Pilot Cells", "对照格"))}</div>
          <div class="v4-stage-desc">${esc(
            bi(
              `Derivable: ${fmtInt(p1140.derivable ?? p1140.pass)} · Static Only: ${Boolean(tcp.static_only)} · Physics Verified: ${Boolean(tcp.physics_verified)}`,
              `静态通过: ${fmtInt(p1140.derivable ?? p1140.pass)} · 仅静态: ${Boolean(tcp.static_only)} · 物理验证: ${Boolean(tcp.physics_verified)}`,
            ),
          )}</div>
        </div>
      </div>
      ${vpListHtml}
    `;
  }

  function renderActivePanel() {
    renderErrorBanner();
    renderKpis();
    for (const p of ["pilot", "mothers", "acceptance", "comparisons"]) {
      const el = $(`v4-panel-${p}`);
      if (el) {
        const on = p === state.activePanel;
        el.hidden = !on;
        el.classList.toggle("active", on);
      }
    }
    document.querySelectorAll("#v4-subtab-bar .seg-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.v4Panel === state.activePanel);
    });
    if (state.activePanel === "pilot") renderPilotPanel();
    else if (state.activePanel === "mothers") renderMothersPanel();
    else if (state.activePanel === "acceptance") renderAcceptancePanel();
    else if (state.activePanel === "comparisons") renderComparisonsPanel();
  }

  async function ensureLoaded(key, force = false) {
    if (state[key] && !force) return;
    if (state.loading[key]) return;
    state.loading[key] = true;
    delete state.errors[key];
    renderActivePanel();
    try {
      state[key] = await fetchStrictV4(key);
    } catch (err) {
      state.errors[key] = err?.message || String(err);
    } finally {
      state.loading[key] = false;
      renderActivePanel();
    }
  }

  async function loadOverviewAndPanel(panel, force = false) {
    await Promise.all([ensureLoaded("overview", force), ensureLoaded(panel, force)]);
  }

  function bindEvents() {
    const subBar = $("v4-subtab-bar");
    if (subBar && subBar.dataset.bound !== "1") {
      subBar.dataset.bound = "1";
      subBar.addEventListener("click", (ev) => {
        const btn = ev.target.closest("[data-v4-panel]");
        if (!btn) return;
        state.activePanel = btn.dataset.v4Panel;
        renderActivePanel();
        ensureLoaded(state.activePanel, false);
      });
    }

    const bindVal = (id, obj, key, fn, prop = "value") => {
      const el = $(id);
      if (!el || el.dataset.v4Bound === "1") return;
      el.dataset.v4Bound = "1";
      const evt = prop === "checked" || el.tagName === "SELECT" ? "change" : "input";
      el.addEventListener(evt, () => {
        obj[key] = el[prop];
        if (obj === state.mFilters && key !== "limit") state.mFilters.limit = 30;
        fn();
      });
    };

    bindVal("v4-pq-search", state.pqFilters, "search", renderPilotQuestionsList);
    bindVal("v4-pq-mother", state.pqFilters, "mother", renderPilotQuestionsList);
    bindVal("v4-pq-task", state.pqFilters, "task", renderPilotQuestionsList);
    bindVal("v4-pq-emb", state.pqFilters, "emb", renderPilotQuestionsList);
    bindVal("v4-pq-gate", state.pqFilters, "gate", renderPilotQuestionsList);
    bindVal("v4-pq-overlap", state.pqFilters, "overlap", renderPilotQuestionsList);
    bindVal("v4-pq-grouped", state.pqFilters, "grouped", renderPilotQuestionsList, "checked");

    bindVal("v4-m-search", state.mFilters, "search", renderMothersPanel);
    bindVal("v4-m-split", state.mFilters, "split", renderMothersPanel);
    bindVal("v4-m-disp", state.mFilters, "disp", renderMothersPanel);
    bindVal("v4-m-lic", state.mFilters, "lic", renderMothersPanel);
    bindVal("v4-m-analyzable", state.mFilters, "analyzableOnly", renderMothersPanel, "checked");
    bindVal("v4-m-pilot-only", state.mFilters, "pilotOnly", renderMothersPanel, "checked");

    const moreBtn = $("v4-m-more-btn");
    if (moreBtn && moreBtn.dataset.v4Bound !== "1") {
      moreBtn.dataset.v4Bound = "1";
      moreBtn.addEventListener("click", () => {
        state.mFilters.limit += 30;
        renderMothersPanel();
      });
    }

    bindVal("v4-acc-search", state.accFilters, "search", renderAcceptancePanel);
    bindVal("v4-acc-status", state.accFilters, "status", renderAcceptancePanel);
    bindVal("v4-acc-cat", state.accFilters, "cat", renderAcceptancePanel);
  }

  function onActivate() {
    bindEvents();
    state.activated = true;
    loadOverviewAndPanel(state.activePanel, false);
  }

  function refreshLocalized() {
    if (!state.activated) return;
    renderActivePanel();
  }

  window.CodebrickV4Tab = {
    onActivate,
    refreshLocalized,
  };
})();
