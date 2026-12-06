import { h, s, clear, type Child } from "./dom.js";
import { badge, chip, empty, kv, mono, panel } from "./components.js";
import { exactTime, relativeTime } from "./format.js";
import { livePanel } from "./live.js";
import { explain, blurb, verdictText } from "./plain.js";
import { buildPipeline, loadPipelineInputs, pipelineCards, richStage, type PipelineInputs, type PipelineModel, type PipelineStage, type PStatus } from "./pipeline.js";
import { brainHero, type BrainHero } from "./brain-hero.js";
import { isForge, type Forge } from "./view-brain.js";
import { detailsFold, isScoreboard, overviewTop, type Scoreboard } from "./overview.js";
import type { Ctx } from "./ctx.js";
import type { Tone, Word } from "./vocab.js";
import { derived, live, N, nodes, num, R, recText, stepNo, T, type Source } from "./num.js";
/**
 * Loop page. The top is shared with the Brain tab (overview.ts): a one-line status, "What needs you?" when something does, the
 * living brain picture (brain-hero.ts, the whole loop in one picture) and three question cards. Everything else is folded under
 * "Details": the whole system as text cards (pipeline.ts), the 8-step improvement loop as the committed loop ledger records it
 * (GET /v1/loop) and the full record. Read-only. Colour is never the only signal: every state carries a symbol and a word.
 */

export type Health = "working" | "running" | "waiting" | "degraded" | "broken" | "unverified";
export interface LoopStage { id: string; label: string; short: string; health: Health; since: string | null; reason: string; last: { id: string; at: string; detail: string; evidence: string[]; kind: string } | null }
export interface LoopConnection { from: string; to: string; health: "healthy" | "broken" | "waiting" | "unverified"; reason: string; feedback: boolean }
export interface LoopImprovement { id: string; title: string; target: string; problem: string; hypothesis: string; candidate: string; baseline: string; prereg: { path: string; commit: string } | null;
  state: string; maturity: string; verdict: string | null; security_capability: boolean; metrics: Record<string, unknown>; result_path: string | null;
  sentinel: { verdict: string; path: string; reviewer: string } | null; approval: string; blocked_by: string | null; history: Array<{ at: string; state: string; note: string }>; notes: string[] }
export interface LoopData {
  generated_at: string; now: string; stale: boolean; age_hours: number; overall: string; idle: boolean; broken_at: { stages: string[]; connections: string[] };
  stages: LoopStage[]; connections: LoopConnection[];
  efficiency: { operational: { registered: number; closed: number; value: number | null; enough_data: boolean; label: string; calculation: string; parts: Array<Record<string, unknown>> };
    security: { active: number; awaiting_approval: string[]; graded?: Record<string, string[]>; rule: string } };
  improvements: LoopImprovement[]; experience: Array<{ id: string; recorded_at: string; source: string; summary: string; path: string }>;
  retrievals: Array<{ id: string; at: string; experience: string; used_by: string; decision: string; changed_decision: boolean; measured: string }>;
  weaknesses: Array<{ id: string; rank: number; title: string; component: string; evidence: string; impact: string; status: string }>;
  components: Array<{ id: string; label: string; status: Health; basis: string; evidence: string[] }>;
  priorities: Array<{ rank: number; title: string; why: string; blocked_by: string | null }>; audit: string; rule: string;
}

export const HEALTH: Record<Health, Word & { symbol: string }> = {
  working: { label: "Last step done", tone: "green", hint: "The latest recorded event for this step completed. It does not mean the step found anything.", symbol: "✓" },
  running: { label: "Running", tone: "cyan", hint: "A run of this stage started and has not finished.", symbol: "▶" },
  waiting: { label: "Waiting for you", tone: "violet", hint: "Waiting for a person (for example the owner's approval). Not a failure.", symbol: "‖" },
  degraded: { label: "Degraded", tone: "amber", hint: "Partial, or started and stalled.", symbol: "!" },
  broken: { label: "Broken", tone: "red", hint: "The latest recorded event for this stage failed.", symbol: "✕" },
  unverified: { label: "Unverified", tone: "grey", hint: "No recorded evidence for this stage.", symbol: "?" },
};
const CONN: Record<LoopConnection["health"], { label: string; tone: Tone; symbol: string }> = {
  healthy: { label: "Connected", tone: "green", symbol: "─" }, broken: { label: "Broken", tone: "red", symbol: "✕" },
  waiting: { label: "Waiting", tone: "violet", symbol: "‖" }, unverified: { label: "No hand-off recorded", tone: "grey", symbol: "┄" },
};
export const OVERALL: Record<string, Word> = {
  closed: { label: "Every step has a record", tone: "green", hint: "Every step has a recorded event and every hand-off is recorded. That says the process ran, not that bug finding improved." },
  waiting: { label: "Waiting for you", tone: "violet", hint: "Nothing is broken; something waits for a human decision." },
  broken: { label: "Broken", tone: "red", hint: "A stage or connection failed: see where the ring is cut." },
  running: { label: "Running", tone: "cyan", hint: "A stage is running now." },
  degraded: { label: "Degraded", tone: "amber", hint: "A stage is partial or stalled." },
  open: { label: "Open", tone: "amber", hint: "No failure, but at least one connection has no recorded hand-off." },
  unverified: { label: "Unverified", tone: "grey", hint: "At least one stage has no recorded evidence." },
};
const STATE_LABEL: Record<string, string> = { proposed: "Proposed", hypothesis: "Hypothesis", building: "Building", testing: "Testing", awaiting_sentinel: "Awaiting Sentinel",
  passed: "Passed", failed: "Failed", inconclusive: "Inconclusive", blocked: "Blocked", awaiting_human_approval: "Awaiting human approval", approved: "Approved", active: "Active", rejected: "Rejected" };
const STATE_TONE = (st: string): Tone => (st === "failed" || st === "rejected" ? "red" : st === "blocked" || st === "inconclusive" ? "amber" : st === "awaiting_human_approval" ? "violet" : st === "passed" || st === "active" || st === "approved" ? "green" : "cyan");
export const MATURITY = ["proposed", "tested_on_development_data", "evaluated_on_unseen_data", "verified", "approved", "active"] as const;
const MATURITY_LABEL: Record<string, string> = { proposed: "Proposed", tested_on_development_data: "Tested on practice examples", evaluated_on_unseen_data: "Tested on unseen examples", verified: "Re-checked by Sentinel", approved: "Approved", active: "Active" };
export const PIPELINE = ["proposed", "hypothesis", "building", "testing", "awaiting_sentinel", "passed", "failed", "inconclusive", "blocked", "awaiting_human_approval"] as const;

// ------------------------------------------------------------------------------------------------ panels
/** the loop record's source (GET /v1/loop, the committed ledger as the API serves it) */
export const loopSrc = (d: unknown): Source => live("GET /v1/loop", d);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const monoId = (t: string): HTMLElement => h("code", { class: "mono", "data-ident": "" }, t);
const chipOf = (tone: Tone, ...kids: Child[]): HTMLElement => h("span", { class: `badge tone-${tone}` }, ...kids);
/** security candidates graded on unseen data, by verdict: attempts, shown apart from the proven count and never added to it */
function gradedLine(g: Record<string, string[]> | undefined, src: Source): HTMLElement | null {
  if (!g) return null; const all = Object.values(g).flat(); if (!all.length) return null;
  const tone: Record<string, Tone> = { pass: "green", fail: "red", insufficient: "grey", inconclusive: "grey" };
  return h("p", { class: "small loop-graded", "data-graded": String(all.length) }, "Security candidates graded on unseen data: ", num(all.length, derived(src, "count of efficiency.security.graded ids")), ". ",
    ...Object.entries(g).filter(([, ids]) => ids.length).map(([v, ids]) => chipOf(tone[v] ?? "grey", num(ids.length, derived(src, `count of efficiency.security.graded.${v}`)), ` ${v}`)),
    " Graded is not proven: a pass still needs Sentinel and your approval.");
}
export function efficiencyPanel(e: LoopData["efficiency"], src: Source = loopSrc(null)): HTMLElement {
  const op = e.operational;
  const bar = op.value === null
    ? h("div", { class: "loop-bar is-empty", role: "img", "aria-label": op.label }, h("span", { class: "loop-bar-text" }, "Not enough data"))
    : h("div", { class: "loop-bar", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(op.value * 100), "aria-label": `Process completion ${pct(op.value)}` },
      h("span", { class: "loop-bar-fill", style: `width:${pct(op.value)}` }), h("span", { class: "loop-bar-text" }, num(op.value, src, "pct"), " (", num(op.closed, src), " of ", num(op.registered, src), ")"));
  return panel("Process completion (not bug finding)", [
    bar, h("p", { class: "small" }, "Share of improvement attempts that went through every record-keeping step (a result, an independent review, saved, a lesson used). A failed attempt still counts as complete, so this is not a success rate and not evidence that bug finding got better."), h("p", { class: "small muted" }, recText(op.label, src)),
    h("p", { class: "loop-sec" }, h("span", {}, "Proven bug-finding improvements"), h("strong", {}, num(e.security.active, src))),
    h("p", { class: "small muted" }, e.security.awaiting_approval.length ? h("span", {}, "Awaiting your approval, not counted: ", ...e.security.awaiting_approval.map((x) => monoId(x))) : "None awaiting approval."),
    gradedLine(e.security.graded, src),
    h("details", { class: "small" }, h("summary", {}, "How these are calculated"), h("p", {}, "Operational: ", recText(op.calculation, src)),
      h("ul", {}, ...op.parts.map((p) => h("li", {}, monoId(typeof p.id === "string" ? p.id : JSON.stringify(p.id)), ": ", ...(["verdict", "sentinel", "persisted", "learning_used"] as const).map((k) => chip(`${p[k] ? "✓" : "✕"} ${k.replace("_", " ")}`, p[k] ? "green" : "grey"))))),
      h("p", {}, "Security: ", recText(e.security.rule, src), " Process completion says the loop runs; it is not evidence that any engine got better.")),
  ], { class: "loop-eff" });
}

/** a metric value as the record holds it: a number through num(), anything else as the record's text */
const metricValue = (v: unknown, src: Source): HTMLElement => (typeof v === "number" ? num(v, src, "exact") : recText(typeof v === "string" ? v : JSON.stringify(v) ?? "", src));
function improvementCard(i: LoopImprovement, src: Source): HTMLElement {
  return h("details", { class: "loop-imp", id: `imp-${i.id}` },
    h("summary", {}, h("small", { class: "code-tag", "data-ident": "" }, i.id), " ", recText(explain(i.title), src), " ", chip(STATE_LABEL[i.state] ?? i.state, STATE_TONE(i.state)), " ", chip(MATURITY_LABEL[i.maturity] ?? i.maturity, "grey"),
      i.security_capability ? null : chip("not a bug-finding change", "grey")),
    kv([["Problem", recText(i.problem, src)], ["Hypothesis", recText(i.hypothesis, src)], ["Candidate", recText(i.candidate, src)], ["Frozen baseline", recText(i.baseline, src)],
      ["Preregistration", i.prereg ? h("span", {}, monoId(i.prereg.path), " @ ", monoId(i.prereg.commit)) : "none"],
      ["Verdict", i.verdict ?? "not graded"], ["Sentinel", i.sentinel ? h("span", {}, recText(i.sentinel.verdict, src), " (", recText(i.sentinel.reviewer, src), ") ", monoId(i.sentinel.path)) : "not reviewed"],
      ["Owner approval", i.approval.replace(/_/g, " ")], ["Blocked by", i.blocked_by ? recText(i.blocked_by, src) : "nothing"], ["Result", i.result_path ? monoId(i.result_path) : "none"]]),
    Object.keys(i.metrics).length ? h("table", { class: "table small" }, h("tbody", {}, ...Object.entries(i.metrics).map(([k, v]) => h("tr", {}, h("th", {}, k.replace(/_/g, " ")), h("td", {}, metricValue(v, src)))))) : null,
    h("ol", { class: "small loop-history" }, ...i.history.map((x) => h("li", {}, exactTime(x.at), " · ", chip(STATE_LABEL[x.state] ?? x.state, STATE_TONE(x.state)), " ", recText(x.note, src)))),
    i.notes.length ? h("ul", { class: "small" }, ...i.notes.map((n) => h("li", {}, recText(n, src)))) : null);
}


// ------------------------------------------------------------------------------------------------ the engine-improvement loop, drawn like the pipeline
const CHAIN_STATUS: Record<Health, PStatus> = { working: "working", running: "running", waiting: "waiting", degraded: "partial", broken: "failed", unverified: "unknown" };
/** The eight ledger stages as a PipelineModel (the same shape as the system pipeline), listed as text under Details. */
export function loopChain(d: Pick<LoopData, "stages" | "connections">, now: number): PipelineModel {
  const src = loopSrc(d);
  const stages: PipelineStage[] = d.stages.map((st, i) => ({ ...richStage({ id: st.id, step: i + 1, name: st.label, short: st.short.toUpperCase(), what: "", status: CHAIN_STATUS[st.health], running: st.health === "running", now: [T(st.reason, src)],
    last: st.last ? R`${T(st.last.detail, src)} (${relativeTime(st.last.at, new Date(now))})` : null, findings: null, connection: "", source: "GET /v1/loop", output: !!st.last }), audit: null }));
  const edges = d.connections.map((c) => ({ from: c.from, to: c.to, live: c.health === "healthy", note: c.reason, back: c.feedback,
    flowing: c.health === "healthy" && stages.some((x) => (x.id === c.from || x.id === c.to) && x.running) }));
  return { stages, edges };
}

export function stageDetail(d: LoopData, id: string): HTMLElement {
  const st = d.stages.find((x) => x.id === id); if (!st) return h("div", {});
  const src = loopSrc(d);
  const w = HEALTH[st.health]; const ins = d.connections.filter((c) => c.to === id); const outs = d.connections.filter((c) => c.from === id);
  return h("section", { class: "panel loop-detail", "aria-live": "polite", "data-detail": id },
    h("h2", {}, stepNo(d.stages.indexOf(st) + 1, 0, "."), ` ${st.label} `, badge(w, `${w.symbol} `)),
    h("p", {}, recText(explain(st.reason), src)),
    kv([["Since", st.since ? `${exactTime(st.since)} (${relativeTime(st.since, new Date(d.now))})` : "never"], ["Latest event", st.last ? h("span", {}, monoId(st.last.id), ` ${st.last.kind}: `, recText(explain(st.last.detail), src)) : "none"],
      ...ins.map((c): [string, Child] => [`In from ${c.from}`, h("span", {}, chip(`${CONN[c.health].symbol} ${CONN[c.health].label}`, CONN[c.health].tone), " ", recText(c.reason, src))]),
      ...outs.map((c): [string, Child] => [`Out to ${c.to}`, h("span", {}, chip(`${CONN[c.health].symbol} ${CONN[c.health].label}`, CONN[c.health].tone), " ", recText(c.reason, src))])]),
    st.last?.evidence.length ? h("div", {}, h("h3", {}, "Evidence"), h("ul", { class: "small" }, ...st.last.evidence.map((e) => h("li", {}, monoId(e))))) : h("p", { class: "muted" }, "No evidence recorded."));
}

/** open the full record and jump to an improvement card */
const latestAt = (i: LoopImprovement) => i.history.reduce((m, x) => (x.at > m ? x.at : m), "");

/** The record-keeping detail kept from the earlier page, behind one fold. Text is plain English with codes shrunk. */
export function fullRecord(d: LoopData): HTMLElement {
  const src = loopSrc(d); const byState = (st: string) => d.improvements.filter((i) => i.state === st);
  return h("details", { class: "loop-more" }, h("summary", {}, "Full record: components, experiments in detail, lessons, priorities"),
    panel("Parts of the system (from the loop record)", [h("div", { class: "loop-comps" }, ...d.components.map((c) => h("div", { class: "loop-comp", "data-component": c.id },
      h("strong", {}, c.label), " ", badge(HEALTH[c.status], `${HEALTH[c.status].symbol} `), h("p", { class: "small" }, recText(explain(c.basis), src)))))]),
    efficiencyPanel(d.efficiency, src),
    panel("Experiments by stage", [h("div", { class: "loop-pipe" }, ...PIPELINE.map((st) => h("div", { class: "loop-pipe-col", "data-state": st },
      h("h3", {}, STATE_LABEL[st]), ...byState(st).map((i) => h("span", { class: "loop-pipe-item", "data-ident": "" }, i.id)), byState(st).length ? null : h("span", { class: "muted small" }, "none"))))]),
    panel("Experiments in detail", d.improvements.length ? d.improvements.map((i) => improvementCard(i, src)) : [empty("No experiments recorded", "The loop record holds none.")]),
    panel("Biggest weaknesses (ranked)", [h("ol", {}, ...d.weaknesses.map((w) => h("li", {}, h("strong", {}, recText(explain(w.title), src)), " ", chipOf("grey", recText(w.component, src)), " ", chip(w.status, w.status === "open" ? "amber" : "grey"),
      h("p", { class: "small" }, recText(explain(w.impact), src)), h("p", { class: "small muted" }, "Evidence: ", recText(explain(w.evidence), src)))))]),
    panel("Lessons stored and where they were used", [
      h("ul", { class: "small" }, ...d.experience.map((x) => h("li", {}, monoId(x.id), " (", recText(x.source, src), `, ${exactTime(x.recorded_at)}): `, recText(explain(x.summary), src), " ", monoId(x.path)))),
      d.retrievals.length ? h("ul", { class: "small" }, ...d.retrievals.map((r) => h("li", {}, monoId(r.id), ` ${exactTime(r.at)}: `, monoId(r.experience), " used by ", monoId(r.used_by), ": ", recText(explain(`${r.decision}. ${r.measured}`), src), " ", chip(r.changed_decision ? "changed the decision" : "no change", r.changed_decision ? "green" : "grey"))))
        : h("p", { class: "muted" }, "No stored lesson has been used by a later investigation yet.")]),
    panel("Next priorities", [h("ol", {}, ...d.priorities.map((p) => h("li", {}, h("strong", {}, recText(explain(p.title), src)), " ", recText(explain(p.why), src), p.blocked_by ? h("span", {}, " ", chipOf("amber", "waiting on: ", recText(p.blocked_by, src))) : null)))]));
}

/** The 8-step improvement loop as a plain list: each step's state as a symbol and a word; a step opens its evidence. */
export function chainList(d: LoopData, chainSel: string | null, chainSelect: (id: string) => void): HTMLElement {
  const src = loopSrc(d);
  return h("ol", { class: "loop-steps" }, ...d.stages.map((st) => { const w = HEALTH[st.health];
    return h("li", { "data-step": st.id }, h("button", { type: "button", class: `btn-link${chainSel === st.id ? " is-selected" : ""}`, "aria-expanded": chainSel === st.id ? "true" : "false", onclick: () => chainSelect(st.id) },
      h("strong", {}, recText(st.label, src)), " ", h("span", { class: `badge tone-${w.tone}`, title: w.hint }, `${w.symbol} ${w.label}`)), h("span", { class: "small muted" }, " ", recText(explain(st.reason), src))); }));
}

export function renderLoopBody(inp: PipelineInputs & { scoreboard?: Scoreboard | null }, selected: string | null, select: (id: string) => void, chainSel: string | null = null, chainSelect: (id: string) => void = () => undefined, forge: Forge | null = null, hero?: BrainHero): HTMLElement {
  const model = buildPipeline(inp); const d = inp.loop; void select; const src = loopSrc(d);
  return h("div", { class: "loop" },
    d?.stale ? h("p", { class: "callout callout-warn", role: "alert" }, ...nodes(R`Stale: the loop record was last written ${exactTime(d.generated_at)} (${N(d.age_hours, src)} h ago). The parts of this page that come from it show that moment, not now.`)) : null,
    overviewTop({ ...inp, forge }, hero ?? brainHero()),
    detailsFold(
      h("h2", { class: "sec-h" }, "The whole system, start to finish"),
      h("p", { class: "muted small" }, "One card per step: whether it is running now, its last real output, and whether it is really connected."),
      pipelineCards(model, inp.now, selected),
      d ? h("section", { class: "loop-chain" }, h("h2", { class: "sec-h" }, "How engine improvements are made (the ", num(d.stages.length, derived(src, "count of loop stages")), "-step loop, run by Claude's sessions)"),
        h("p", { class: "small muted" }, "A step shows done only if its latest recorded event completed. That means the step ran, not that bug finding improved. ", ...explain(OVERALL[d.overall]?.hint ?? "")),
        chainList(d, chainSel, chainSelect),
        chainSel ? stageDetail(d, chainSel) : h("p", { class: "muted small" }, "Select a step for its evidence.")) : null,
      d ? fullRecord(d) : null,
      h("p", { class: "muted small" }, "Read-only. The experiment and lesson records come from the committed loop record (they change when a new version is released); the pipeline's live parts come from the database. ", d ? h("span", {}, "Audit: ", monoId(d.audit)) : null)));
}
/** Kept for callers and tests that hold only the loop reply: the page body with the other sources unavailable. */
export function renderLoopData(d: LoopData, selected: string | null, select: (id: string) => void): HTMLElement {
  return renderLoopBody({ now: new Date(d.now).getTime(), mission: null, board: null, autopilot: null, brain: null, evaluation: null, loop: d, library: null }, selected, select);
}

export function renderLoop(ctx: Ctx): HTMLElement {
  let selected: string | null = null; let chainSel: string | null = null; let last: { inp: PipelineInputs & { scoreboard?: Scoreboard | null }; forge: Forge | null } | null = null; const holder = h("div", {});
  let hero: BrainHero | null = null; // one picture per visit: a refresh updates it in place
  const draw = () => { if (!last) return; // a selection redraws the body: keep what the user opened (keyed by summary text, as the live refresh does)
    const open = new Map([...holder.querySelectorAll("details")].map((d) => [d.querySelector("summary")?.textContent ?? "", d.open] as const)); clear(holder);
    holder.append(renderLoopBody(last.inp, selected, (id) => { selected = selected === id ? null : id; draw(); }, chainSel, (id) => { chainSel = chainSel === id ? null : id; draw(); }, last.forge, hero ??= brainHero()));
    for (const d of holder.querySelectorAll("details")) { const o = open.get(d.querySelector("summary")?.textContent ?? ""); if (o !== undefined) d.open = o; } };
  const load = async () => { const [inp, forge, scoreboard] = await Promise.all([loadPipelineInputs(ctx), ctx.api.get<unknown>("/v1/brain/forge").then((x) => (isForge(x) ? x : null), () => null),
    ctx.api.get<unknown>("/v1/engine/scoreboard").then((x) => (isScoreboard(x) ? x : null), () => null)]); return { inp: { ...inp, scoreboard }, forge }; };
  const live = livePanel(load, (d) => { last = d; draw(); return holder; }, { generatedAt: (d) => d.inp.mission?.generated_at ?? d.inp.loop?.now ?? null });
  return h("div", { class: "view" }, h("div", { class: "view-head" }, h("h1", {}, "Loop"), blurb("loop")), live);
}
