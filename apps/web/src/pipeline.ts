import { h, s, type Child } from "./dom.js";
import { relativeTime, plural } from "./format.js";
import { explain } from "./plain.js";
import type { Ctx } from "./ctx.js";
import type { Tone } from "./vocab.js";
import type { EngineEvaluation, Mission } from "./types.js";
import type { Board } from "./view-bounty-board.js";
import type { Autopilot } from "./view-autopilot.js";
import type { Brain } from "./view-brain.js";
import type { LoopData } from "./view-loop.js";
import { isLibrary, type Library } from "./view-library.js";

/**
 * The whole system, start to finish, as the records show it. One model (`buildPipeline`, pure and tested), one picture
 * (`pipelineVisual`, drawn like the Brain's neurons) and one set of stage cards (`pipelineCards`).
 *
 * Honesty rules:
 *  - Every value comes from an API reply passed in. A reply that could not be loaded makes its stage "Can't tell", never a guess.
 *  - A stage is green ("Has produced output") only when a stored record shows it produced something. Running is shown only when a
 *    record says it is running right now. Pulses travel only along a connection that is live.
 *  - What the data cannot say ("is this wired into production?") comes from the 5 Dec 2026 audit. Those lines are labelled
 *    "Known limit (audit, not live)" and kept in one place (AUDIT_NOTES) so they are easy to review and retire.
 */
export type PStatus = "running" | "working" | "idle" | "partial" | "waiting" | "not_wired" | "not_built" | "failed" | "unknown";
export const PSTATUS: Record<PStatus, { label: string; tone: Tone; symbol: string; hint: string }> = {
  running: { label: "Running now", tone: "cyan", symbol: "▶", hint: "A record says this is running right now." },
  working: { label: "Has produced output", tone: "green", symbol: "✓", hint: "A stored record shows this stage produced something. It does not mean what it produced was right." },
  idle: { label: "Ready, not running", tone: "grey", symbol: "·", hint: "Connected, but nothing is running and no output is recorded." },
  partial: { label: "Only partly in use", tone: "amber", symbol: "!", hint: "Some of it runs or produces output, but part of it is off, manual or not connected." },
  waiting: { label: "Waiting for you", tone: "violet", symbol: "⏸", hint: "Nothing is broken: a decision is waiting for the owner." },
  not_wired: { label: "Not wired in", tone: "grey", symbol: "┄", hint: "The code exists, but nothing runs it automatically." },
  not_built: { label: "Not built", tone: "grey", symbol: "○", hint: "Nothing exists for this yet." },
  failed: { label: "Failed", tone: "red", symbol: "✕", hint: "The latest record for this stage is a failure." },
  unknown: { label: "Can't tell", tone: "grey", symbol: "?", hint: "The data for this stage could not be loaded." },
};

export const AUDIT_DATE = "5 Dec 2026";
export type StageId = "discover" | "select" | "plan" | "engines" | "evidence" | "verify" | "learn" | "next";
/** Facts the live data cannot show ("is it wired into production?"), from the audit (AUDIT-2026-12-05.md). Not live: review when the system changes. */
export const AUDIT_NOTES: Record<StageId, string | null> = {
  discover: null, select: null,
  plan: "The production Brain picks engines with fixed rules. It does not change or build engines itself: a Claude session writes each candidate change.",
  engines: "Every Slither, APEX, Foundry and Weirdness run so far happened offline inside Claude sessions, not in the production workflow.",
  evidence: null,
  verify: "The Sentinel checker exists as code, but nothing runs it automatically. Reviews so far were done by hand in Claude sessions.",
  learn: "Lessons are written by a script in Claude sessions and are read only by offline runs, not by the live Brain.",
  next: "The loop only continues when a Claude session is started. Nothing starts it by itself.",
};

export interface PipelineInputs { now: number; mission: Mission | null; board: Board | null; autopilot: Autopilot | null; brain: Brain | null; evaluation: EngineEvaluation | null; loop: LoopData | null; library: Library | null }
export interface PipelineEngine { id: string; name: string; status: PStatus; line: string; last: string | null }
export interface PipelineStage {
  id: string; step: number; name: string; short: string; what: string; status: PStatus; running: boolean; now: string; last: string | null; findings: string | null;
  connection: string; audit: string | null; source: string; output: boolean; engines?: PipelineEngine[];
}
export interface PipelineEdge { from: string; to: string; live: boolean; flowing: boolean; note: string; back: boolean }
export interface PipelineModel { stages: PipelineStage[]; edges: PipelineEdge[] }

const STALE_SWEEP_MS = 3 * 60 * 60 * 1000;
const ago = (iso: string | null | undefined, now: number): string => relativeTime(iso ?? null, new Date(now));
const latest = (xs: Array<string | null | undefined>): string | null => xs.filter((x): x is string => !!x).sort().pop() ?? null;
export const ENGINE_NAMES: Array<[string, string]> = [["structural", "Structural"], ["slither", "Slither"], ["weirdness", "Weirdness"], ["apex", "APEX"], ["foundry", "Foundry"]];

/** One engine's row. Integration comes from the engine registry the API serves; activity from this database; offline runs from the loop record. */
export function engineRow(id: string, name: string, i: PipelineInputs): PipelineEngine {
  const comp = i.evaluation?.components.find((c) => c.component.id === id);
  const loopComp = i.loop?.components.find((c) => c.id === id);
  const src = i.brain?.sources.find((x) => x.source.toLowerCase().includes(id));
  if (!comp) return { id, name, status: "unknown", line: "The engine list could not be loaded.", last: loopComp?.basis ?? null };
  const act = comp.activity_in_this_database;
  const running = !!act?.some((a) => a.status === "running");
  const lastAt = latest((act ?? []).map((a) => a.last_at));
  const integ = comp.component.integration;
  const where: Record<string, string> = {
    integrated: "Runs by itself as part of the research workflow.", optional_stage: "Optional: runs only with your approval and the pinned tools installed.",
    restricted_target: "Runs for one approved target only.", attended_only: "Only run by a person, never automatically.", development_only: "Development only: not part of the live workflow.",
  };
  let status: PStatus = integ === "integrated" ? (lastAt ? "working" : act === null ? "unknown" : "idle") : integ === "optional_stage" || integ === "restricted_target" ? "partial" : "not_wired";
  if (running) status = "running";
  const found = src ? `${plural(src.leads, "suspected bug")} stored${src.reproduced ? `, ${src.reproduced} reproduced` : ""}` : null;
  return { id, name, status, line: [where[integ] ?? integ.replace(/_/g, " "), running ? "Running now." : null, found].filter(Boolean).join(" "),
    last: lastAt ? `last run in this database ${ago(lastAt, i.now)}` : loopComp?.basis ? `offline: ${loopComp.basis}` : act === null ? "run history not readable from this API" : "no run recorded in this database" };
}

export function buildPipeline(i: PipelineInputs): PipelineModel {
  const { mission: m, board, autopilot: ap, brain: b, loop: lp, now } = i;
  const stage = (x: Omit<PipelineStage, "audit" | "step"> & { id: StageId }, step: number): PipelineStage => ({ ...x, step, audit: AUDIT_NOTES[x.id] });
  const stages: PipelineStage[] = [];

  // 1 discover: Mission scout (database, live)
  { const run = m?.scout.last_run ?? null; const sweeping = !!m?.scout.sweeping;
    const fresh = !!run && now - new Date(run.finished_at ?? run.started_at).getTime() < STALE_SWEEP_MS;
    const status: PStatus = !m ? "unknown" : sweeping ? "running" : !run ? "idle" : run.status === "failed" ? "failed" : (run.status === "succeeded" || run.status === "partial") && fresh ? "working" : "partial";
    stages.push(stage({ id: "discover", name: "Find bounties", short: "FIND", what: "Scouts bounty websites every hour and records each programme (C-Bounties).", status, running: sweeping,
      now: !m ? "Could not load the scout record." : sweeping ? "Scanning bounty websites now." : !run ? "No scan recorded yet." : `Not scanning now. Last scan ${ago(run.finished_at ?? run.started_at, now)} (${run.status}).${!fresh && run.status !== "failed" ? " That is older than the expected hourly schedule." : ""}`,
      last: run ? `Scan ${run.status} ${ago(run.finished_at ?? run.started_at, now)}` : null, findings: m ? `${m.scout.totals.programmes} programmes tracked, ${m.scout.totals.new_7d} new this week` : null,
      connection: m ? "Feeds the ranked programme list." : "Unknown.", source: "GET /v1/mission", output: !!run && run.status !== "failed" }, 1)); }

  // 2 select: board + autopilot (database, live)
  { const working = board?.items.filter((x) => x.working) ?? []; const c = ap?.control; const eligible = board?.items.filter((x) => x.eligibility.tier === "eligible" && x.has_repository).length ?? 0;
    const status: PStatus = !board ? "unknown" : working.length ? "running" : c && !c.enabled ? "waiting" : c && c.started_last_24h > 0 ? "working" : "idle";
    const top = board?.items.find((x) => x.priority !== null);
    stages.push(stage({ id: "select", name: "Pick a programme", short: "PICK", what: "Ranks programmes and chooses one to research. Only official programmes with a verified code repository qualify.", status, running: working.length > 0,
      now: !board ? "Could not load the programme list." : working.length ? `Investigating ${working.map((x) => x.project).join(", ")} now.` : c && !c.enabled ? "Nothing is picked automatically: the autopilot is off, so research starts only when you approve a pinned commit." : c ? `Autopilot is on and checks the queue hourly. Started ${c.started_last_24h} of up to ${c.daily_cap} today.` : "Autopilot state could not be loaded.",
      last: top ? `Top of the list: ${top.project}` : null, findings: board ? `${board.total} programmes ranked, ${eligible} eligible with a repository (top ${board.items.length} shown)` : null,
      connection: working.length ? "An investigation is running on the chosen target." : c?.enabled ? "Connected: the autopilot can start an investigation." : "Manual: needs your approval to start.", source: "GET /v1/bounties/board, /v1/autopilot", output: !!board && board.total > 0 }, 2)); }

  // 3 plan: Brain router (database for counts; router rule from the API)
  { const cal = b?.engine_calibration; const learned = cal?.router.learned;
    const status: PStatus = !b ? "unknown" : !cal ? "unknown" : learned ? "working" : "partial";
    const td = b?.ledger.target_decisions; const q = b?.brain_hypotheses;
    stages.push(stage({ id: "plan", name: "Brain plans", short: "PLAN", what: "The Brain decides which engines to run on the chosen target and what to check.", status, running: false,
      now: !b ? "Could not load the Brain record." : !cal ? "No engine-routing record in this release." : learned ? `Plans with a learned rule (${cal.router.version}).` : `Plans with fixed rules (${cal.router.version}). Nothing is learned from past results.`,
      last: td?.last_at ? `Last target decision ${ago(td.last_at, now)}` : null, findings: b ? [td?.recorded ? `${td.approved} targets approved, ${td.refused} refused` : null, q ? `${plural(q.generated, "question")} generated, ${q.tested} tested` : null].filter(Boolean).join("; ") || "No planning records yet" : null,
      connection: "Chooses which engines get the target.", source: "GET /v1/brain", output: !!(td?.last_at || (q && q.generated > 0)) }, 3)); }

  // 4 engines: registry + activity
  { const engines = ENGINE_NAMES.map(([id, name]) => engineRow(id, name, i));
    const inProd = engines.filter((e) => i.evaluation?.components.find((c) => c.component.id === e.id)?.component.integration === "integrated").length;
    const anyRun = engines.some((e) => e.status === "running");
    const status: PStatus = !i.evaluation ? "unknown" : anyRun ? "running" : inProd === 0 ? "not_wired" : inProd < engines.length ? "partial" : "working";
    stages.push(stage({ id: "engines", name: "Five engines", short: "ENGINES", what: "Five tools read the code looking for bugs: Structural, Slither, Weirdness, APEX and Foundry (which proves a bug with a real test).", status, running: anyRun,
      now: !i.evaluation ? "Could not load the engine list." : anyRun ? `${engines.filter((e) => e.status === "running").map((e) => e.name).join(", ")} running now.` : `${inProd} of ${engines.length} engines run by themselves in production. None is running right now.`,
      last: latest(i.evaluation?.components.flatMap((c) => c.activity_in_this_database?.map((a) => a.last_at) ?? []) ?? []) ? `Last engine run in this database ${ago(latest(i.evaluation?.components.flatMap((c) => c.activity_in_this_database?.map((a) => a.last_at) ?? []) ?? []), now)}` : null,
      findings: b ? `${plural(b.sources.reduce((a, x) => a + x.leads, 0), "suspected bug")} stored from ${plural(b.sources.length, "engine or agent")}` : null,
      connection: inProd ? "Only the engines in the research workflow feed evidence automatically." : "No engine feeds evidence automatically.", source: "GET /v1/engine/evaluation, /v1/brain", output: engines.some((e) => e.status === "working" || e.status === "running"), engines }, 4)); }

  // 5 evidence & findings (database, live)
  { const lead = b?.stages.find((x) => x.key === "lead"); const raised = lead?.records ?? 0; const repro = b?.stages.find((x) => x.key === "reproduction");
    const pending = repro?.counts["pending"] ?? 0; const sum = b?.summary;
    const status: PStatus = !b ? "unknown" : pending > 0 ? "running" : raised > 0 ? "working" : "idle";
    const lastAt = latest(b?.stages.map((x) => x.last_at) ?? []);
    stages.push(stage({ id: "evidence", name: "Evidence & findings", short: "EVIDENCE", what: "Suspected bugs (“leads”) are checked automatically, re-run as tests, then wait for your verdict.", status, running: pending > 0,
      now: !b ? "Could not load the Brain record." : pending > 0 ? `${plural(pending, "test")} queued or running.` : "No check or test is running right now.",
      last: lastAt ? `Latest record ${ago(lastAt, now)}` : null,
      findings: sum ? `${raised} suspected bugs raised · ${sum.suspects.open_leads} still open · ${sum.verified.reproduced} reproduced by a test · ${sum.verified.confirmed_by_a_person} confirmed by a person${sum.verified.confirmed_by_a_person === 0 ? " (no confirmed real bug yet)" : ""}` : null,
      connection: "Leads come from the engines; confirmed ones go to you.", source: "GET /v1/brain", output: raised > 0 }, 5)); }

  // 6 Sentinel (loop ledger: committed; audit note says not automatic)
  { const reviewed = (lp?.improvements ?? []).filter((x) => x.sentinel); const lastRev = [...reviewed].sort((a, z) => (z.history.at(-1)?.at ?? "").localeCompare(a.history.at(-1)?.at ?? ""))[0];
    const status: PStatus = !lp ? "unknown" : reviewed.length ? "partial" : "not_wired";
    stages.push(stage({ id: "verify", name: "Sentinel checks", short: "VERIFY", what: "An independent check that an engine improvement really helps and did not just pass its own tests.", status, running: false,
      now: !lp ? "Could not load the improvement record." : reviewed.length ? "Not running now. It is run by hand when an improvement has been tested." : "No review recorded.",
      last: lastRev ? `Reviewed ${lastRev.id}: ${lastRev.verdict === "pass" ? "passed its test" : lastRev.verdict === "fail" ? "failed its test" : "not graded"} (${lastRev.history.at(-1)?.at ? ago(lastRev.history.at(-1)!.at, now) : "date unknown"})` : null,
      findings: lp ? `${plural(reviewed.length, "improvement")} reviewed · ${lp.efficiency.security.active} proven security improvements` : null,
      connection: "Not an automatic gate between findings and lessons.", source: "GET /v1/loop (committed record)", output: reviewed.length > 0 }, 6)); }

  // 7 memory & lessons (loop ledger)
  { const used = lp?.retrievals.filter((r) => r.changed_decision).length ?? 0; const n = lp?.experience.length ?? 0; const lastExp = latest(lp?.experience.map((x) => x.recorded_at) ?? []);
    const status: PStatus = !lp ? "unknown" : n > 0 ? "partial" : "not_wired";
    stages.push(stage({ id: "learn", name: "Lessons saved", short: "LEARN", what: "What worked or failed is saved so later runs can decide better.", status, running: false,
      now: !lp ? "Could not load the lesson record." : n ? "Not running now." : "No lessons stored.",
      last: lastExp ? `Last lesson saved ${ago(lastExp, now)}` : null, findings: lp ? `${plural(n, "lesson")} stored · ${used} changed a later decision` : null,
      connection: used > 0 ? "A stored lesson has changed a later (offline) decision." : "No stored lesson has changed a later decision.", source: "GET /v1/loop (committed record)", output: n > 0 }, 7)); }

  // 8 next task
  { const owner = (lp?.priorities ?? []).filter((x) => /owner/i.test(x.blocked_by ?? "")); const ev = latest(lp?.stages.map((x) => x.last?.at) ?? []);
    const status: PStatus = !lp ? "unknown" : lp.overall === "running" ? "running" : lp.overall === "broken" ? "failed" : owner.length || lp.overall === "waiting" ? "waiting" : "idle";
    stages.push(stage({ id: "next", name: "Next task", short: "NEXT", what: "Picks the next improvement or target, and waits for your decisions.", status, running: lp?.overall === "running",
      now: !lp ? "Could not load the loop record." : owner.length ? `Waiting for you on ${plural(owner.length, "decision")}.` : lp.overall === "running" ? "A loop stage is running now." : "Nothing is running or waiting.",
      last: ev ? `Latest loop event ${ago(ev, now)}` : null, findings: lp?.priorities.length ? `Next up: ${lp.priorities[0]!.title}` : null,
      connection: "Feeds the next programme and the next engine change.", source: "GET /v1/loop (committed record)", output: !!ev }, 8)); }

  const by = (id: StageId) => stages.find((x) => x.id === id)!;
  const hasEng = (by("engines").engines ?? []).some((e) => i.evaluation?.components.find((c) => c.component.id === e.id)?.component.integration === "integrated");
  const e = (from: StageId, to: StageId, live: boolean, note: string, back = false): PipelineEdge => ({ from, to, live, note, back, flowing: live && (by(from).running || by(to).running) });
  const edges: PipelineEdge[] = [
    e("discover", "select", by("discover").output && by("select").status !== "unknown", by("discover").output ? "Programmes found by the scout feed the ranked list." : "No scan recorded, so nothing is passed on."),
    e("select", "plan", !!(by("select").running || ap?.control?.enabled), by("select").running || ap?.control?.enabled ? "A chosen target reaches the Brain." : "Not automatic: the autopilot is off, so a target moves on only when you approve it."),
    e("plan", "engines", hasEng && by("plan").status !== "unknown", hasEng ? "Fixed rules pass the target to the engines in the workflow." : "No engine is wired into the workflow."),
    e("engines", "evidence", by("evidence").output, by("evidence").output ? "Engines wrote stored suspected bugs." : "No stored suspected bug yet."),
    e("evidence", "verify", false, "Not automatic: findings are not sent to Sentinel by any running code (audit, not live)."),
    e("verify", "learn", by("learn").output && by("verify").output, by("verify").output ? "Reviewed results become lessons (written by a Claude session)." : "No review to learn from."),
    e("learn", "next", by("learn").output && (lp?.retrievals.some((r) => r.changed_decision) ?? false), "Lessons shaped offline planning only (audit, not live)."),
    e("next", "discover", false, "Not automatic: the next task starts when a Claude session starts (audit, not live).", true),
  ];
  return { stages, edges };
}

/** Everything the pipeline reads, fetched in parallel. A failed read becomes null so its stage says "Can't tell"; it never throws. */
export async function loadPipelineInputs(ctx: Ctx, preloaded: Partial<Pick<PipelineInputs, "mission" | "board" | "autopilot">> = {}): Promise<PipelineInputs> {
  const q = <T>(p: Promise<T>): Promise<T | null> => p.then((v) => v, () => null);
  const [mission, board, autopilot, brain, evaluation, loop, lib] = await Promise.all([
    preloaded.mission !== undefined ? Promise.resolve(preloaded.mission) : q(ctx.api.get<Mission>("/v1/mission")),
    preloaded.board !== undefined ? Promise.resolve(preloaded.board) : q(ctx.api.get<Board>("/v1/bounties/board")),
    preloaded.autopilot !== undefined ? Promise.resolve(preloaded.autopilot) : q(ctx.api.get<Autopilot>("/v1/autopilot")),
    q(ctx.api.get<Brain>("/v1/brain")), q(ctx.api.get<EngineEvaluation>("/v1/engine/evaluation")), q(ctx.api.get<LoopData>("/v1/loop")), q(ctx.api.get<unknown>("/v1/brain/library")),
  ]);
  const ok = <T>(x: T | null, f: (x: T) => boolean): T | null => (x && f(x) ? x : null);
  return { now: Date.now(), mission: ok(mission, (x) => !!x.scout && Array.isArray(x.scout.sources)), board: ok(board, (x) => Array.isArray(x.items)), autopilot: ok(autopilot, (x) => typeof x.installed === "boolean"),
    brain: ok(brain, (x) => Array.isArray(x.stages) && x.stages.length === 5 && !!x.summary), evaluation: ok(evaluation, (x) => Array.isArray(x.components)), loop: ok(loop, (x) => Array.isArray(x.stages) && !!x.efficiency),
    library: lib && isLibrary(lib) ? lib : null };
}

// ------------------------------------------------------------------------------------------------ the picture (drawn like the Brain's neurons)
const TONE_CSS: Record<Tone, string> = { cyan: "#3ad6f0", green: "#3be38a", amber: "#ffad3a", red: "#ff3f8e", grey: "#5d6a9c", violet: "#9a88ff" };
export const toneColor = (t: Tone): string => TONE_CSS[t];
function rng(seed: number): () => number { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
interface Pt { x: number; y: number }

/** Where node `i` of `n` sits: a snake across `cols` columns, so the last node sits under the first and the loop closes with one short curve. */
export function layout(n: number, cols: number): { pts: Pt[]; w: number; h: number } {
  const gx = cols === 4 ? 240 : 190, gy = cols === 4 ? 215 : 205, x0 = cols === 4 ? 140 : 105, y0 = 105; const rows = Math.ceil(n / cols);
  const pts = Array.from({ length: n }, (_, i) => { const r = Math.floor(i / cols); const c = i % cols; return { x: x0 + (r % 2 ? cols - 1 - c : c) * gx, y: y0 + r * gy }; });
  return { pts, w: x0 * 2 + (cols - 1) * gx, h: y0 + (rows - 1) * gy + 95 };
}
const arrowAt = (a: Pt, b: Pt, ctrl: Pt): string => { // arrowhead at b, pointing along the end of the curve
  const dx = b.x - ctrl.x, dy = b.y - ctrl.y; const l = Math.hypot(dx, dy) || 1; const ux = dx / l, uy = dy / l; const p = (u: number, v: number) => `${(b.x - ux * u - uy * v).toFixed(1)} ${(b.y - uy * u + ux * v).toFixed(1)}`;
  return `M ${p(10, 5)} L ${p(0, 0)} L ${p(10, -5)}`;
};
const NODE_R = 17;
/** A glowing node with a small cluster of neurons around it, like a region of the Brain. */
function neuronCluster(st: PipelineStage, p: Pt, tone: Tone, idx: number): SVGGElement {
  const col = TONE_CSS[tone]; const g = s("g", { class: "pl-cluster" }); const r = rng(idx * 97 + 11); const n = 15; const pts: Pt[] = [];
  for (let k = 0; k < n; k++) { const a = r() * Math.PI * 2; const d = 24 + 20 * Math.sqrt(r()); pts.push({ x: p.x + Math.cos(a) * d, y: p.y + Math.sin(a) * d * 0.85 }); }
  pts.forEach((a, i) => pts.slice(i + 1).forEach((b) => { if (Math.hypot(a.x - b.x, a.y - b.y) < 24) g.append(s("line", { x1: a.x.toFixed(1), y1: a.y.toFixed(1), x2: b.x.toFixed(1), y2: b.y.toFixed(1), class: "pl-synapse", stroke: col })); }));
  pts.forEach((a) => g.append(s("circle", { cx: a.x.toFixed(1), cy: a.y.toFixed(1), r: 1.9, fill: col, class: "pl-dot" })));
  void st; return g;
}
export interface VisualOpts { cols?: number; selected?: string | null; onSelect?: (id: string) => void; compact?: boolean }
/** The pipeline picture. Each node and link carries data-status / data-live so tests (and screen readers) read what is drawn. */
export function pipelineVisual(model: PipelineModel, opts: VisualOpts = {}): SVGSVGElement {
  const cols = opts.cols ?? 4; const L = layout(model.stages.length, cols); const idx = new Map(model.stages.map((x, i) => [x.id, i] as const));
  const svg = s("svg", { viewBox: `0 0 ${L.w} ${L.h}`, class: "pipeline-visual", role: "group", "aria-label": "The system from finding a bounty to the next task. Each step shows whether it is running, has produced output, or is not wired in." });
  const defs = s("defs", {}, s("filter", { id: "plGlow", x: "-80%", y: "-80%", width: "260%", height: "260%" }, s("feGaussianBlur", { stdDeviation: 4, result: "b" }), s("feMerge", {}, s("feMergeNode", { in: "b" }), s("feMergeNode", { in: "SourceGraphic" }))));
  svg.append(defs);
  // links first, so nodes sit on top
  model.edges.forEach((e) => {
    const a = L.pts[idx.get(e.from)!]!; const b = L.pts[idx.get(e.to)!]!; const src = model.stages[idx.get(e.from)!]!; const tone = e.live ? PSTATUS[src.status].tone : "grey";
    const dx = b.x - a.x, dy = b.y - a.y; const d = Math.hypot(dx, dy) || 1; const ux = dx / d, uy = dy / d; const gap = NODE_R + 30;
    const s0 = { x: a.x + ux * gap, y: a.y + uy * gap }; const e0 = { x: b.x - ux * (gap + 4), y: b.y - uy * (gap + 4) };
    const bend = e.back ? (cols === 4 ? -70 : -85) : 0;
    const ctrl = e.back ? { x: Math.min(a.x, b.x) + bend, y: (a.y + b.y) / 2 } : { x: (s0.x + e0.x) / 2 - uy * 12, y: (s0.y + e0.y) / 2 + ux * 12 };
    const path = e.back ? `M ${a.x - 10} ${a.y - gap + 4 + (a.y > b.y ? 2 * gap - 8 : 0)} Q ${ctrl.x} ${ctrl.y} ${b.x - 10} ${b.y + gap - 4 + (a.y > b.y ? 0 : 0)}` : `M ${s0.x.toFixed(1)} ${s0.y.toFixed(1)} Q ${ctrl.x.toFixed(1)} ${ctrl.y.toFixed(1)} ${e0.x.toFixed(1)} ${e0.y.toFixed(1)}`;
    const g = s("g", { class: `pl-link ${e.live ? "is-live" : "is-dashed"}`, "data-link": `${e.from}->${e.to}`, "data-live": String(e.live), "data-flowing": String(e.flowing) });
    g.append(s("path", { d: path, class: "pl-line", stroke: TONE_CSS[tone], "stroke-dasharray": e.live ? "" : "4 6" }));
    if (e.back) { const end = { x: b.x - 10, y: b.y + gap - 4 }; g.append(s("path", { d: arrowAt(end, end, { x: end.x - 6, y: end.y + 14 }), class: "pl-arrow", stroke: TONE_CSS[tone] })); }
    else g.append(s("path", { d: arrowAt(s0, e0, ctrl), class: "pl-arrow", stroke: TONE_CSS[tone] }));
    // motion only along a live link that touches a stage that is running right now
    if (e.flowing) g.append(s("circle", { r: 3.6, class: "pl-pulse", fill: "#fff" }, s("animateMotion", { dur: "1.8s", repeatCount: "indefinite", path })));
    g.append(s("title", {}, `${e.live ? "Connected" : "Not connected"}: ${e.note}`));
    svg.append(g);
  });
  model.stages.forEach((st, i) => {
    const p = L.pts[i]!; const w = PSTATUS[st.status]; const col = TONE_CSS[w.tone]; const quiet = st.status === "not_wired" || st.status === "not_built" || st.status === "unknown";
    const g = s("g", { class: `pl-node st-${st.status}${opts.selected === st.id ? " is-selected" : ""}`, "data-stage": st.id, "data-status": st.status, tabindex: 0, role: "button",
      "aria-label": `${st.step}. ${st.name}: ${w.label}. ${st.now}`, onclick: () => opts.onSelect?.(st.id), onkeydown: (e: Event) => { const k = (e as KeyboardEvent).key; if (k === "Enter" || k === " ") { e.preventDefault(); opts.onSelect?.(st.id); } } });
    g.append(s("circle", { cx: p.x, cy: p.y, r: 46, class: "pl-halo", fill: col, opacity: quiet ? 0.04 : 0.13 }), neuronCluster(st, p, w.tone, i),
      s("circle", { cx: p.x, cy: p.y, r: NODE_R, class: "pl-core", fill: quiet ? "#0b1238" : col, stroke: col, "stroke-dasharray": quiet ? "3 3" : "", filter: quiet ? "" : "url(#plGlow)" }),
      s("text", { x: p.x, y: p.y + 5, class: "pl-num", "text-anchor": "middle" }, String(st.step)),
      s("text", { x: p.x, y: p.y + 66, class: "pl-name", "text-anchor": "middle" }, st.short),
      s("text", { x: p.x, y: p.y + 83, class: "pl-state", "text-anchor": "middle", fill: col }, `${w.symbol} ${w.label}`));
    if (st.engines) st.engines.forEach((en, k) => { const ex = p.x + (k - 2) * 32; const ey = p.y - 66; const ec = TONE_CSS[PSTATUS[en.status].tone]; const equiet = en.status === "not_wired" || en.status === "unknown";
      g.append(s("g", { class: "pl-engine", "data-engine": en.id, "data-status": en.status }, s("circle", { cx: ex, cy: ey, r: 8, fill: equiet ? "#0b1238" : ec, stroke: ec, "stroke-dasharray": equiet ? "2 2" : "", class: "pl-eng-dot" }),
        s("text", { x: ex, y: ey - 13, class: "pl-eng-t", "text-anchor": "middle" }, en.name.slice(0, 3).toUpperCase()), s("title", {}, `${en.name}: ${PSTATUS[en.status].label}. ${en.line}`))); });
    g.append(s("title", {}, `${st.name}: ${w.label}. ${st.now}`));
    svg.append(g);
  });
  return svg;
}

export const pipelineLegend = (): HTMLElement => h("ul", { class: "pl-legend", "aria-label": "What the colours and symbols mean" },
  ...(["running", "working", "partial", "waiting", "not_wired", "unknown"] as PStatus[]).map((k) => h("li", { class: `tone-${PSTATUS[k].tone}`, title: PSTATUS[k].hint }, h("span", { class: "pl-sym", "aria-hidden": "true" }, PSTATUS[k].symbol), ` ${PSTATUS[k].label}`)),
  h("li", { class: "tone-grey" }, h("span", { class: "pl-sym", "aria-hidden": "true" }, "┄"), " dashed link = not connected / manual"));

const row = (k: string, v: Child): HTMLElement => h("div", { class: "pl-row" }, h("dt", {}, k), h("dd", {}, v));
/** One concise card per stage: what it is, whether it is running now, its last real output, its findings and whether it is connected. */
export function stageCard(st: PipelineStage, now: number, selected = false): HTMLElement {
  const w = PSTATUS[st.status];
  return h("article", { class: `pl-card tone-${w.tone}${selected ? " is-selected" : ""}`, id: `pl-step-${st.id}`, "data-card": st.id, "data-status": st.status },
    h("header", {}, h("h3", {}, h("span", { class: "pl-card-n" }, String(st.step)), ` ${st.name}`), h("span", { class: `badge tone-${w.tone}`, title: w.hint }, `${w.symbol} ${w.label}`)),
    h("p", { class: "small pl-what" }, ...explain(st.what)),
    h("dl", { class: "pl-dl" },
      row("Right now", st.now), row("Last real output", st.last ?? "none recorded"), row("Findings", st.findings ?? "not available"), row("Connected?", st.connection)),
    st.engines ? h("ul", { class: "pl-engines" }, ...st.engines.map((en) => h("li", { "data-engine": en.id, class: `tone-${PSTATUS[en.status].tone}` },
      h("span", { class: `badge tone-${PSTATUS[en.status].tone}`, title: PSTATUS[en.status].hint }, `${PSTATUS[en.status].symbol} ${en.name}`), h("span", { class: "small" }, " ", ...explain(en.line)), h("span", { class: "small muted" }, en.last ? ` · ${en.last}` : "")))) : null,
    st.audit ? h("p", { class: "small pl-audit" }, h("strong", {}, `Known limit (audit ${AUDIT_DATE}, not live): `), ...explain(st.audit)) : null,
    h("p", { class: "small muted pl-src" }, `Data: ${st.source}`));
}
export const pipelineCards = (model: PipelineModel, now: number, selected: string | null = null): HTMLElement => h("div", { class: "pl-cards" }, ...model.stages.map((x) => stageCard(x, now, selected === x.id)));
