import { h, type Child } from "./dom.js";
import { relativeTime } from "./format.js";
import { explain } from "./plain.js";
import type { Ctx } from "./ctx.js";
import type { Tone } from "./vocab.js";
import type { EngineEvaluation, Mission } from "./types.js";
import type { Board } from "./view-bounty-board.js";
import type { Autopilot } from "./view-autopilot.js";
import type { Brain } from "./view-brain.js";
import type { LoopData } from "./view-loop.js";
import { isLibrary, type Library } from "./view-library.js";
import { derived, I, ident, joinR, konst, live, N, nodes, pl, plainOf, R, stepNo, T, type Rich } from "./num.js";
/**
 * The whole system, start to finish, as the records show it. One model (`buildPipeline`, pure and tested) and one set of stage
 * cards (`pipelineCards`). The picture of the loop is the Brain's (brain-hero.ts), shared by the Brain and Loop tabs.
 *
 * Honesty rules:
 *  - Every value comes from an API reply passed in. A reply that could not be loaded makes its stage "Can't tell", never a guess.
 *  - A stage is green ("Has produced output") only when a stored record shows it produced something. Running is shown only when a
 *    record says it is running right now.
 *  - What the data cannot say ("is this wired into production?") comes from the 5 Dec 2026 audit. Those lines are labelled
 *    "Known limit (audit, not live)" and kept in one place (AUDIT_NOTES) so they are easy to review and retire.
 */
export type PStatus = "running" | "working" | "idle" | "partial" | "waiting" | "not_wired" | "not_built" | "failed" | "unknown";
export const PSTATUS: Record<PStatus, { label: string; tone: Tone; symbol: string; hint: string }> = {
  running: { label: "Running now", tone: "cyan", symbol: "▶", hint: "A record says this is running right now." },
  working: { label: "Has produced output", tone: "green", symbol: "✓", hint: "A stored record shows this stage produced something. It does not mean what it produced was right." },
  idle: { label: "Ready, not running", tone: "grey", symbol: "·", hint: "Connected, but nothing is running and no output is recorded." },
  partial: { label: "Only partly in use", tone: "amber", symbol: "!", hint: "Some of it runs or produces output, but part of it is off, manual or not connected." },
  waiting: { label: "Waiting for you", tone: "violet", symbol: "‖", hint: "Nothing is broken: a decision is waiting for the owner." },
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
  verify: "The independent checker exists as code, but nothing runs it automatically. Reviews so far were done by hand in Claude sessions.",
  learn: "Lessons are written by a script in Claude sessions and are read only by offline runs, not by the live Brain.",
  next: "The loop only continues when a Claude session is started. Nothing starts it by itself.",
};

export interface PipelineInputs { now: number; mission: Mission | null; board: Board | null; autopilot: Autopilot | null; brain: Brain | null; evaluation: EngineEvaluation | null; loop: LoopData | null; library: Library | null }
/** `line` and `last` are the plain text of `lineRich` and `lastRich`, whose numbers keep their sources (the cards render those) */
export interface PipelineEngine { id: string; name: string; status: PStatus; line: string; last: string | null; lineRich: Rich; lastRich: Rich | null }
/** `now`, `last` and `findings` are the plain text of `rich`, whose numbers keep their sources (the cards render `rich`) */
export interface PipelineStage {
  id: string; step: number; name: string; short: string; what: string; status: PStatus; running: boolean; now: string; last: string | null; findings: string | null;
  connection: string; audit: string | null; source: string; output: boolean; engines?: PipelineEngine[]; rich: { now: Rich; last: Rich | null; findings: Rich | null };
}
/** a stage's three lines as rich text; the plain strings are derived from them */
export const richStage = <T extends { now: Rich; last: Rich | null; findings: Rich | null }>(x: T): Omit<T, "now" | "last" | "findings"> & Pick<PipelineStage, "now" | "last" | "findings" | "rich"> =>
  ({ ...x, now: plainOf(x.now), last: x.last ? plainOf(x.last) : null, findings: x.findings ? plainOf(x.findings) : null, rich: { now: x.now, last: x.last, findings: x.findings } });export interface PipelineEdge { from: string; to: string; live: boolean; flowing: boolean; note: string; back: boolean }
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
  const B = live("GET /v1/brain", i.brain); const LP = live("GET /v1/loop", i.loop);
  const row = (status: PStatus, lineRich: Rich, lastRich: Rich | null): PipelineEngine => ({ id, name, status, line: plainOf(lineRich), last: lastRich ? plainOf(lastRich) : null, lineRich, lastRich });
  if (!comp) return row("unknown", ["The engine list could not be loaded."], loopComp?.basis ? [T(loopComp.basis, LP)] : null);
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
  const found: Rich | null = src ? R`${pl(N(src.leads, B), "suspected bug")} stored${src.reproduced ? R`, ${N(src.reproduced, B)} reproduced` : null}` : null;
  return row(status, joinR([[where[integ] ?? integ.replace(/_/g, " ")], running ? ["Running now."] : null, found], " "),
    lastAt ? [`last run in this database ${ago(lastAt, i.now)}`] : loopComp?.basis ? R`offline: ${T(loopComp.basis, LP)}` : [act === null ? "run history not readable from this API" : "no run recorded in this database"]);
}

export function buildPipeline(i: PipelineInputs): PipelineModel {
  const { mission: m, board, autopilot: ap, brain: b, loop: lp, now } = i;
  const M = live("GET /v1/mission", m); const BD = live("GET /v1/bounties/board", board); const AP = live("GET /v1/autopilot", ap);
  const B = live("GET /v1/brain", b); const EV = live("GET /v1/engine/evaluation", i.evaluation); const LP = live("GET /v1/loop", lp);
  type Draft = Omit<PipelineStage, "audit" | "step" | "now" | "last" | "findings" | "rich"> & { id: StageId; now: Rich; last: Rich | null; findings: Rich | null };
  const stage = (x: Draft, step: number): PipelineStage => ({ ...richStage(x), step, audit: AUDIT_NOTES[x.id] });
  const stages: PipelineStage[] = [];

  // 1 discover: Mission scout (database, live)
  { const run = m?.scout.last_run ?? null; const sweeping = !!m?.scout.sweeping;
    const fresh = !!run && now - new Date(run.finished_at ?? run.started_at).getTime() < STALE_SWEEP_MS;
    const status: PStatus = !m ? "unknown" : sweeping ? "running" : !run ? "idle" : run.status === "failed" ? "failed" : (run.status === "succeeded" || run.status === "partial") && fresh ? "working" : "partial";
    stages.push(stage({ id: "discover", name: "Find bounties", short: "FIND", what: "Scouts bounty websites every hour and records each programme (C-Bounties).", status, running: sweeping,
      now: [!m ? "Could not load the scout record." : sweeping ? "Scanning bounty websites now." : !run ? "No scan recorded yet." : `Not scanning now. Last scan ${ago(run.finished_at ?? run.started_at, now)} (${run.status}).${!fresh && run.status !== "failed" ? " That is older than the expected hourly schedule." : ""}`],
      last: run ? [`Scan ${run.status} ${ago(run.finished_at ?? run.started_at, now)}`] : null, findings: m ? R`${N(m.scout.totals.programmes, M)} programmes tracked, ${N(m.scout.totals.new_7d, M)} new this week` : null,
      connection: m ? "Feeds the ranked programme list." : "Unknown.", source: "GET /v1/mission", output: !!run && run.status !== "failed" }, 1)); }

  // 2 select: board + autopilot (database, live)
  { const working = board?.items.filter((x) => x.working) ?? []; const c = ap?.control; const eligible = board?.items.filter((x) => x.eligibility.tier === "eligible" && x.has_repository).length ?? 0;
    const status: PStatus = !board ? "unknown" : working.length ? "running" : c && !c.enabled ? "waiting" : c && c.started_last_24h > 0 ? "working" : "idle";
    const top = board?.items.find((x) => x.priority !== null);
    stages.push(stage({ id: "select", name: "Pick a programme", short: "PICK", what: "Ranks programmes and chooses one to research. Only official programmes with a verified code repository qualify.", status, running: working.length > 0,
      now: !board ? ["Could not load the programme list."] : working.length ? R`Investigating ${T(working.map((x) => x.project).join(", "), BD)} now.` : c && !c.enabled ? ["Nothing is picked automatically: the autopilot is off, so research starts only when you approve a pinned commit."] : c ? R`Autopilot is on and checks the queue hourly. Started ${N(c.started_last_24h, AP)} of up to ${N(c.daily_cap, AP)} today.` : ["Autopilot state could not be loaded."],
      last: top ? R`Top of the list: ${T(top.project, BD)}` : null, findings: board ? R`${N(board.total, BD)} programmes ranked, ${N(eligible, derived(BD, "count of items eligible with a repository"))} eligible with a repository (top ${N(board.items.length, derived(BD, "count of items returned"))} shown)` : null,
      connection: working.length ? "An investigation is running on the chosen target." : c?.enabled ? "Connected: the autopilot can start an investigation." : "Manual: needs your approval to start.", source: "GET /v1/bounties/board, /v1/autopilot", output: !!board && board.total > 0 }, 2)); }

  // 3 plan: Brain router (database for counts; router rule from the API)
  { const cal = b?.engine_calibration; const learned = cal?.router.learned;
    const status: PStatus = !b ? "unknown" : !cal ? "unknown" : learned ? "working" : "partial";
    const td = b?.ledger.target_decisions; const q = b?.brain_hypotheses;
    const found = joinR([td?.recorded ? R`${N(td.approved, B)} targets approved, ${N(td.refused, B)} refused` : null, q ? R`${pl(N(q.generated, B), "question")} generated, ${N(q.tested, B)} tested` : null], "; ");
    stages.push(stage({ id: "plan", name: "Brain plans", short: "PLAN", what: "The Brain decides which engines to run on the chosen target and what to check.", status, running: false,
      now: !b ? ["Could not load the Brain record."] : !cal ? ["No engine-routing record in this release."] : learned ? R`Plans with a learned rule (${I(cal.router.version)}).` : R`Plans with fixed rules (${I(cal.router.version)}). Nothing is learned from past results.`,
      last: td?.last_at ? [`Last target decision ${ago(td.last_at, now)}`] : null, findings: b ? (found.length ? found : ["No planning records yet"]) : null,
      connection: "Chooses which engines get the target.", source: "GET /v1/brain", output: !!(td?.last_at || (q && q.generated > 0)) }, 3)); }

  // 4 engines: registry + activity
  { const engines = ENGINE_NAMES.map(([id, name]) => engineRow(id, name, i));
    const inProd = engines.filter((e) => i.evaluation?.components.find((c) => c.component.id === e.id)?.component.integration === "integrated").length;
    const anyRun = engines.some((e) => e.status === "running");
    const status: PStatus = !i.evaluation ? "unknown" : anyRun ? "running" : inProd === 0 ? "not_wired" : inProd < engines.length ? "partial" : "working";
    const lastRun = latest(i.evaluation?.components.flatMap((c) => c.activity_in_this_database?.map((a) => a.last_at) ?? []) ?? []);
    stages.push(stage({ id: "engines", name: "Five engines", short: "ENGINES", what: "Five tools read the code looking for bugs: Structural, Slither, Weirdness, APEX and Foundry (which proves a bug with a real test).", status, running: anyRun,
      now: !i.evaluation ? ["Could not load the engine list."] : anyRun ? [`${engines.filter((e) => e.status === "running").map((e) => e.name).join(", ")} running now.`]
        : R`${N(inProd, derived(EV, "count of the five engines whose integration is integrated"))} of ${N(engines.length, konst("ENGINE_NAMES", "apps/web/src/pipeline.ts"))} engines run by themselves in production. None is running right now.`,
      last: lastRun ? [`Last engine run in this database ${ago(lastRun, now)}`] : null,
      findings: b ? R`${pl(N(b.sources.reduce((a, x) => a + x.leads, 0), derived(B, "sum of sources[].leads")), "suspected bug")} stored from ${pl(N(b.sources.length, derived(B, "count of sources")), "engine or agent")}` : null,
      connection: inProd ? "Only the engines in the research workflow feed evidence automatically." : "No engine feeds evidence automatically.", source: "GET /v1/engine/evaluation, /v1/brain", output: engines.some((e) => e.status === "working" || e.status === "running"), engines }, 4)); }

  // 5 evidence & findings (database, live)
  { const lead = b?.stages.find((x) => x.key === "lead"); const raised = lead?.records ?? 0; const repro = b?.stages.find((x) => x.key === "reproduction");
    const pending = repro?.counts["pending"] ?? 0; const sum = b?.summary;
    const status: PStatus = !b ? "unknown" : pending > 0 ? "running" : raised > 0 ? "working" : "idle";
    const lastAt = latest(b?.stages.map((x) => x.last_at) ?? []);
    stages.push(stage({ id: "evidence", name: "Evidence & findings", short: "EVIDENCE", what: "Suspected bugs (“leads”) are checked automatically, re-run as tests, then wait for your verdict.", status, running: pending > 0,
      now: !b ? ["Could not load the Brain record."] : pending > 0 ? R`${pl(N(pending, B), "test")} queued or running.` : ["No check or test is running right now."],
      last: lastAt ? [`Latest record ${ago(lastAt, now)}`] : null,
      findings: sum ? R`${N(raised, B)} suspected bugs raised · ${N(sum.suspects.open_leads, B)} still open · ${N(sum.verified.reproduced, B)} reproduced by a test · ${N(sum.verified.confirmed_by_a_person, B)} confirmed by a person${sum.verified.confirmed_by_a_person === 0 ? " (no confirmed real bug yet)" : ""}` : null,
      connection: "Leads come from the engines; confirmed ones go to you.", source: "GET /v1/brain", output: raised > 0 }, 5)); }

  // 6 Sentinel (loop ledger: committed; audit note says not automatic)
  { const reviewed = (lp?.improvements ?? []).filter((x) => x.sentinel); const lastRev = [...reviewed].sort((a, z) => (z.history.at(-1)?.at ?? "").localeCompare(a.history.at(-1)?.at ?? ""))[0];
    const status: PStatus = !lp ? "unknown" : reviewed.length ? "partial" : "not_wired";
    stages.push(stage({ id: "verify", name: "Measured", short: "VERIFY", what: "An independent check that an engine improvement really helps and did not just pass its own tests.", status, running: false,
      now: [!lp ? "Could not load the improvement record." : reviewed.length ? "Not running now. It is run by hand when an improvement has been tested." : "No review recorded."],
      last: lastRev ? R`Reviewed ${I(lastRev.id)}: ${lastRev.verdict === "pass" ? "passed its test" : lastRev.verdict === "fail" ? "failed its test" : "not graded"} (${lastRev.history.at(-1)?.at ? ago(lastRev.history.at(-1)!.at, now) : "date unknown"})` : null,
      findings: lp ? R`${pl(N(reviewed.length, derived(LP, "count of improvements with an independent review")), "improvement")} reviewed · ${N(lp.efficiency.security.active, LP)} proven security improvements` : null,
      connection: "Not an automatic gate between findings and lessons.", source: "GET /v1/loop (committed record)", output: reviewed.length > 0 }, 6)); }

  // 7 memory & lessons (loop ledger)
  { const used = lp?.retrievals.filter((r) => r.changed_decision).length ?? 0; const n = lp?.experience.length ?? 0; const lastExp = latest(lp?.experience.map((x) => x.recorded_at) ?? []);
    const status: PStatus = !lp ? "unknown" : n > 0 ? "partial" : "not_wired";
    stages.push(stage({ id: "learn", name: "Lessons saved", short: "LEARN", what: "What worked or failed is saved so later runs can decide better.", status, running: false,
      now: [!lp ? "Could not load the lesson record." : n ? "Not running now." : "No lessons stored."],
      last: lastExp ? [`Last lesson saved ${ago(lastExp, now)}`] : null, findings: lp ? R`${pl(N(n, derived(LP, "count of experience records")), "lesson")} stored · ${N(used, derived(LP, "count of retrievals that changed a decision"))} changed a later decision` : null,
      connection: used > 0 ? "A stored lesson has changed a later (offline) decision." : "No stored lesson has changed a later decision.", source: "GET /v1/loop (committed record)", output: n > 0 }, 7)); }

  // 8 next task
  { const owner = (lp?.priorities ?? []).filter((x) => /owner/i.test(x.blocked_by ?? "")); const ev = latest(lp?.stages.map((x) => x.last?.at) ?? []);
    const status: PStatus = !lp ? "unknown" : lp.overall === "running" ? "running" : lp.overall === "broken" ? "failed" : owner.length || lp.overall === "waiting" ? "waiting" : "idle";
    stages.push(stage({ id: "next", name: "Next task", short: "NEXT", what: "Picks the next improvement or target, and waits for your decisions.", status, running: lp?.overall === "running",
      now: !lp ? ["Could not load the loop record."] : owner.length ? R`Waiting for you on ${pl(N(owner.length, derived(LP, "count of priorities blocked by the owner")), "decision")}.` : [lp.overall === "running" ? "A loop stage is running now." : "Nothing is running or waiting."],
      last: ev ? [`Latest loop event ${ago(ev, now)}`] : null, findings: lp?.priorities.length ? R`Next up: ${T(lp.priorities[0]!.title, LP)}` : null,
      connection: "Feeds the next programme and the next engine change.", source: "GET /v1/loop (committed record)", output: !!ev }, 8)); }
  const by = (id: StageId) => stages.find((x) => x.id === id)!;
  const hasEng = (by("engines").engines ?? []).some((e) => i.evaluation?.components.find((c) => c.component.id === e.id)?.component.integration === "integrated");
  const e = (from: StageId, to: StageId, live: boolean, note: string, back = false): PipelineEdge => ({ from, to, live, note, back, flowing: live && (by(from).running || by(to).running) });
  const edges: PipelineEdge[] = [
    e("discover", "select", by("discover").output && by("select").status !== "unknown", by("discover").output ? "Programmes found by the scout feed the ranked list." : "No scan recorded, so nothing is passed on."),
    e("select", "plan", !!(by("select").running || ap?.control?.enabled), by("select").running || ap?.control?.enabled ? "A chosen target reaches the Brain." : "Not automatic: the autopilot is off, so a target moves on only when you approve it."),
    e("plan", "engines", hasEng && by("plan").status !== "unknown", hasEng ? "Fixed rules pass the target to the engines in the workflow." : "No engine is wired into the workflow."),
    e("engines", "evidence", by("evidence").output, by("evidence").output ? "Engines wrote stored suspected bugs." : "No stored suspected bug yet."),
    e("evidence", "verify", false, "Not automatic: findings are not sent to the independent check by any running code (audit, not live)."),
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

const row = (k: string, ...v: Child[]): HTMLElement => h("div", { class: "pl-row" }, h("dt", {}, k), h("dd", {}, ...v));
/** One concise card per stage: what it is, whether it is running now, its last real output, its findings and whether it is connected. */
export function stageCard(st: PipelineStage, now: number, selected = false): HTMLElement {
  const w = PSTATUS[st.status]; void now;
  return h("article", { class: `pl-card tone-${w.tone}${selected ? " is-selected" : ""}`, id: `pl-step-${st.id}`, "data-card": st.id, "data-status": st.status },
    h("header", {}, h("h3", {}, h("span", { class: "pl-card-n" }, stepNo(st.step)), ` ${st.name}`), h("span", { class: `badge tone-${w.tone}`, title: w.hint }, `${w.symbol} ${w.label}`)),
    h("p", { class: "small pl-what" }, ...explain(st.what)),
    h("dl", { class: "pl-dl" },
      row("Right now", ...nodes(st.rich.now)), row("Last real output", ...(st.rich.last ? nodes(st.rich.last) : ["none recorded"])), row("Findings", ...(st.rich.findings ? nodes(st.rich.findings) : ["not available"])), row("Connected?", st.connection)),
    st.engines ? h("ul", { class: "pl-engines" }, ...st.engines.map((en) => h("li", { "data-engine": en.id, class: `tone-${PSTATUS[en.status].tone}` },
      h("span", { class: `badge tone-${PSTATUS[en.status].tone}`, title: PSTATUS[en.status].hint }, `${PSTATUS[en.status].symbol} ${en.name}`), h("span", { class: "small" }, " ", ...nodes(en.lineRich, explain)), h("span", { class: "small muted" }, ...(en.lastRich ? [" · ", ...nodes(en.lastRich)] : [""]))))) : null,
    st.audit ? h("p", { class: "small pl-audit" }, h("strong", {}, `Known limit (audit ${AUDIT_DATE}, not live): `), ...explain(st.audit)) : null,
    h("p", { class: "small muted pl-src" }, "Data: ", ident(st.source)));
}
export const pipelineCards = (model: PipelineModel, now: number, selected: string | null = null): HTMLElement => h("div", { class: "pl-cards" }, ...model.stages.map((x) => stageCard(x, now, selected === x.id)));
