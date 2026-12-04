import { h, s, clear, type Child } from "./dom.js";
import { badge, chip, empty, kv, mono, panel } from "./components.js";
import { exactTime, relativeTime } from "./format.js";
import { livePanel } from "./live.js";
import type { Ctx } from "./ctx.js";
import type { Tone, Word } from "./vocab.js";

/**
 * Loop tab: the self-improvement loop as the committed loop ledger records it (GET /v1/loop). Read-only. The ring is drawn from the
 * server's derived health and nothing else: it moves only where a stage is actually running; idle, it is a still, connected ring; a
 * failure breaks it exactly at the failed stage or connection; a wait for the owner is Waiting, never Broken. Every state carries a
 * symbol and a word, so colour is never the only signal; under prefers-reduced-motion nothing moves.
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
    security: { active: number; awaiting_approval: string[]; rule: string } };
  improvements: LoopImprovement[]; experience: Array<{ id: string; recorded_at: string; source: string; summary: string; path: string }>;
  retrievals: Array<{ id: string; at: string; experience: string; used_by: string; decision: string; changed_decision: boolean; measured: string }>;
  weaknesses: Array<{ id: string; rank: number; title: string; component: string; evidence: string; impact: string; status: string }>;
  components: Array<{ id: string; label: string; status: Health; basis: string; evidence: string[] }>;
  priorities: Array<{ rank: number; title: string; why: string; blocked_by: string | null }>; audit: string; rule: string;
}

export const HEALTH: Record<Health, Word & { symbol: string }> = {
  working: { label: "Working", tone: "green", hint: "The latest recorded event for this stage completed.", symbol: "✓" },
  running: { label: "Running", tone: "cyan", hint: "A run of this stage started and has not finished.", symbol: "▶" },
  waiting: { label: "Waiting", tone: "violet", hint: "Waiting for a person (for example the owner's approval). Not a failure.", symbol: "⏸" },
  degraded: { label: "Degraded", tone: "amber", hint: "Partial, or started and stalled.", symbol: "!" },
  broken: { label: "Broken", tone: "red", hint: "The latest recorded event for this stage failed.", symbol: "✕" },
  unverified: { label: "Unverified", tone: "grey", hint: "No recorded evidence for this stage.", symbol: "?" },
};
const CONN: Record<LoopConnection["health"], { label: string; tone: Tone; symbol: string }> = {
  healthy: { label: "Connected", tone: "green", symbol: "─" }, broken: { label: "Broken", tone: "red", symbol: "✕" },
  waiting: { label: "Waiting", tone: "violet", symbol: "⏸" }, unverified: { label: "Not shown to connect", tone: "grey", symbol: "┄" },
};
export const OVERALL: Record<string, Word> = {
  closed: { label: "Loop closed", tone: "green", hint: "Every stage has evidence and every connection, the feedback one included, is shown to carry output." },
  waiting: { label: "Waiting for the owner", tone: "violet", hint: "Nothing is broken; something waits for a human decision." },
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
const MATURITY_LABEL: Record<string, string> = { proposed: "Proposed", tested_on_development_data: "Tested on development data", evaluated_on_unseen_data: "Evaluated on unseen data", verified: "Verified (Sentinel)", approved: "Approved", active: "Active" };
export const PIPELINE = ["proposed", "hypothesis", "building", "testing", "awaiting_sentinel", "passed", "failed", "inconclusive", "blocked", "awaiting_human_approval"] as const;

// ------------------------------------------------------------------------------------------------ ring
const CX = 160, CY = 160, R = 118;
const angle = (i: number, n: number) => (-Math.PI / 2) + (i * 2 * Math.PI) / n;
const pt = (a: number, r = R) => [CX + r * Math.cos(a), CY + r * Math.sin(a)] as const;
function arc(a0: number, a1: number, r = R): string { const [x0, y0] = pt(a0, r); const [x1, y1] = pt(a1, r); return `M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`; }

/** The ring as SVG. Exported for tests: every segment and connection carries data-health so tests read what is drawn. */
export function loopRing(d: Pick<LoopData, "stages" | "connections" | "overall" | "idle">, onSelect: (id: string) => void, selected: string | null = null): SVGSVGElement {
  const n = d.stages.length; const step = (2 * Math.PI) / n; const gap = 0.16;
  const svg = s("svg", { viewBox: "-34 -8 388 336", class: `loop-ring overall-${d.overall}${d.idle ? " is-idle" : ""}`, role: "group", "aria-label": `Self-improvement loop: ${OVERALL[d.overall]?.label ?? d.overall}` });
  svg.append(s("circle", { cx: CX, cy: CY, r: 54, class: "ring-core" }), s("text", { x: CX, y: CY - 4, class: "ring-core-text", "text-anchor": "middle" }, "Brain"),
    s("text", { x: CX, y: CY + 14, class: "ring-core-sub", "text-anchor": "middle" }, OVERALL[d.overall]?.label ?? d.overall));
  d.connections.forEach((c, i) => {
    const a = angle(i, n) + step / 2 - gap; const b = angle(i + 1, n) - step / 2 + gap; const mid = (angle(i, n) + angle(i + 1, n)) / 2;
    const g = s("g", { class: `ring-conn conn-${c.health}${c.feedback ? " conn-feedback" : ""}`, "data-conn": `${c.from}->${c.to}`, "data-health": c.health });
    // a connection is drawn as two half-links meeting at a synapse; broken: the synapse is a gap with a cross
    g.append(s("path", { d: arc(a - 0.02, mid - (c.health === "broken" ? 0.06 : 0)), class: "conn-line" }), s("path", { d: arc(mid + (c.health === "broken" ? 0.06 : 0), b + 0.02), class: "conn-line" }));
    const [sx, sy] = pt(mid);
    g.append(s("text", { x: sx, y: sy + 4, class: "conn-mark", "text-anchor": "middle" }, c.health === "broken" ? "✕" : c.health === "waiting" ? "⏸" : c.health === "unverified" ? "?" : "•"));
    // motion only along a connection that touches a RUNNING stage and is healthy: no activity is shown that is not happening
    const runningEnd = d.stages.find((x) => (x.id === c.from || x.id === c.to) && x.health === "running");
    if (c.health === "healthy" && runningEnd) g.append(s("circle", { r: 3.2, class: "conn-pulse" }, s("animateMotion", { dur: "1.6s", repeatCount: "indefinite", path: arc(a, b) })));
    g.append(s("title", {}, `${c.feedback ? "Feedback: " : ""}${CONN[c.health].label}. ${c.reason}`));
    svg.append(g);
  });
  d.stages.forEach((st, i) => {
    const a0 = angle(i, n) - step / 2 + gap; const a1 = angle(i, n) + step / 2 - gap; const [lx, ly] = pt(angle(i, n), R + 30); const [nx, ny] = pt(angle(i, n));
    const w = HEALTH[st.health];
    const g = s("g", { class: `ring-seg seg-${st.health}${selected === st.id ? " is-selected" : ""}`, "data-stage": st.id, "data-health": st.health, tabindex: 0, role: "button",
      "aria-label": `${i + 1}. ${st.label}: ${w.label}. ${st.reason}`, onclick: () => onSelect(st.id),
      onkeydown: (e: Event) => { const k = (e as KeyboardEvent).key; if (k === "Enter" || k === " ") { e.preventDefault(); onSelect(st.id); } } });
    g.append(s("path", { d: arc(a0, a1), class: "seg-arc" }), s("line", { x1: CX, y1: CY, x2: nx, y2: ny, class: "seg-synapse" }),
      s("circle", { cx: nx, cy: ny, r: 11, class: "seg-node" }), s("text", { x: nx, y: ny + 4, class: "seg-symbol", "text-anchor": "middle" }, w.symbol),
      s("text", { x: lx, y: ly + 4, class: "seg-label", "text-anchor": "middle" }, st.short));
    g.append(s("title", {}, `${st.label}: ${w.label}. ${st.reason}`));
    svg.append(g);
  });
  return svg;
}

// ------------------------------------------------------------------------------------------------ panels
const pct = (x: number) => `${Math.round(x * 100)}%`;
export function efficiencyPanel(e: LoopData["efficiency"]): HTMLElement {
  const op = e.operational;
  const bar = op.value === null
    ? h("div", { class: "loop-bar is-empty", role: "img", "aria-label": op.label }, h("span", { class: "loop-bar-text" }, "Not enough data"))
    : h("div", { class: "loop-bar", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(op.value * 100), "aria-label": `Loop efficiency ${pct(op.value)}` },
      h("span", { class: "loop-bar-fill", style: `width:${pct(op.value)}` }), h("span", { class: "loop-bar-text" }, `${pct(op.value)} (${op.closed} of ${op.registered})`));
  return panel("Loop efficiency (operational)", [
    bar, h("p", { class: "small" }, op.label),
    h("details", { class: "small" }, h("summary", {}, "How this is calculated"), h("p", {}, op.calculation),
      h("ul", {}, ...op.parts.map((p) => h("li", {}, mono(String(p.id)), ": ", ...(["verdict", "sentinel", "persisted", "learning_used"] as const).map((k) => chip(`${p[k] ? "✓" : "✕"} ${k.replace("_", " ")}`, p[k] ? "green" : "grey")))))),
    h("h3", {}, "Proven security improvement"),
    h("p", {}, h("strong", {}, String(e.security.active)), " active, approved security capability improvement(s). ",
      e.security.awaiting_approval.length ? h("span", {}, "Awaiting the owner's approval (not counted): ", ...e.security.awaiting_approval.map((x) => mono(x))) : "None awaiting approval."),
    h("p", { class: "muted small" }, e.security.rule, " Operational efficiency says the loop runs; it is not evidence that any engine got better."),
  ], { class: "loop-eff" });
}

function improvementCard(i: LoopImprovement): HTMLElement {
  return h("details", { class: "loop-imp", id: `imp-${i.id}` },
    h("summary", {}, mono(i.id), " ", i.title, " ", chip(STATE_LABEL[i.state] ?? i.state, STATE_TONE(i.state)), " ", chip(MATURITY_LABEL[i.maturity] ?? i.maturity, "grey"),
      i.security_capability ? null : chip("not a security capability", "grey")),
    kv([["Problem", i.problem], ["Hypothesis", i.hypothesis], ["Candidate", i.candidate], ["Frozen baseline", i.baseline],
      ["Preregistration", i.prereg ? h("span", {}, mono(i.prereg.path), " @ ", mono(i.prereg.commit)) : "none"],
      ["Verdict", i.verdict ?? "not graded"], ["Sentinel", i.sentinel ? h("span", {}, i.sentinel.verdict, " (", i.sentinel.reviewer, ") ", mono(i.sentinel.path)) : "not reviewed"],
      ["Owner approval", i.approval.replace(/_/g, " ")], ["Blocked by", i.blocked_by ?? "nothing"], ["Result", i.result_path ? mono(i.result_path) : "none"]]),
    Object.keys(i.metrics).length ? h("table", { class: "table small" }, h("tbody", {}, ...Object.entries(i.metrics).map(([k, v]) => h("tr", {}, h("th", {}, k.replace(/_/g, " ")), h("td", {}, String(v)))))) : null,
    h("ol", { class: "small loop-history" }, ...i.history.map((x) => h("li", {}, exactTime(x.at), " · ", chip(STATE_LABEL[x.state] ?? x.state, STATE_TONE(x.state)), " ", x.note))),
    i.notes.length ? h("ul", { class: "small" }, ...i.notes.map((n) => h("li", {}, n))) : null);
}

export function stageDetail(d: LoopData, id: string): HTMLElement {
  const st = d.stages.find((x) => x.id === id); if (!st) return h("div", {});
  const w = HEALTH[st.health]; const ins = d.connections.filter((c) => c.to === id); const outs = d.connections.filter((c) => c.from === id);
  return h("section", { class: "panel loop-detail", "aria-live": "polite", "data-detail": id },
    h("h2", {}, `${d.stages.indexOf(st) + 1}. ${st.label} `, badge(w, `${w.symbol} `)),
    h("p", {}, st.reason),
    kv([["Since", st.since ? `${exactTime(st.since)} (${relativeTime(st.since, new Date(d.now))})` : "never"], ["Latest event", st.last ? h("span", {}, mono(st.last.id), ` ${st.last.kind}: ${st.last.detail}`) : "none"],
      ...ins.map((c): [string, Child] => [`In from ${c.from}`, h("span", {}, chip(`${CONN[c.health].symbol} ${CONN[c.health].label}`, CONN[c.health].tone), " ", c.reason)]),
      ...outs.map((c): [string, Child] => [`Out to ${c.to}`, h("span", {}, chip(`${CONN[c.health].symbol} ${CONN[c.health].label}`, CONN[c.health].tone), " ", c.reason)])]),
    st.last?.evidence.length ? h("div", {}, h("h3", {}, "Evidence"), h("ul", { class: "small" }, ...st.last.evidence.map((e) => h("li", {}, mono(e))))) : h("p", { class: "muted" }, "No evidence recorded."));
}

export function renderLoopData(d: LoopData, selected: string | null, select: (id: string) => void): HTMLElement {
  const ov = OVERALL[d.overall] ?? { label: d.overall, tone: "grey" as Tone, hint: "" };
  const byState = (st: string) => d.improvements.filter((i) => i.state === st);
  return h("div", { class: "loop" },
    d.stale ? h("p", { class: "callout callout-warn", role: "alert" }, `Stale: the loop ledger was last written ${exactTime(d.generated_at)} (${d.age_hours} h ago). The ring shows that moment, not now.`) : null,
    h("div", { class: "loop-top" },
      h("figure", { class: "loop-figure" }, loopRing(d, select, selected),
        h("figcaption", { class: "small" }, badge(ov), " ", d.idle ? "Idle: nothing is running, so nothing moves." : "A stage is running.",
          d.broken_at.stages.length || d.broken_at.connections.length ? ` Broken at: ${[...d.broken_at.stages, ...d.broken_at.connections].join(", ")}.` : "",
          h("span", { class: "muted" }, " Select a stage for its evidence."))),
      h("div", { class: "loop-side" }, selected ? stageDetail(d, selected) : h("section", { class: "panel" }, h("h2", {}, "Stages"),
        h("ol", { class: "loop-legend" }, ...d.stages.map((st) => h("li", {}, h("button", { class: "linklike", type: "button", onclick: () => select(st.id) }, st.label), " ", badge(HEALTH[st.health], `${HEALTH[st.health].symbol} `))))),
        efficiencyPanel(d.efficiency))),
    panel("Components", [h("div", { class: "loop-comps" }, ...d.components.map((c) => h("div", { class: "loop-comp", "data-component": c.id },
      h("strong", {}, c.label), " ", badge(HEALTH[c.status], `${HEALTH[c.status].symbol} `), h("p", { class: "small" }, c.basis))))]),
    panel("Improvement pipeline", [h("div", { class: "loop-pipe" }, ...PIPELINE.map((st) => h("div", { class: "loop-pipe-col", "data-state": st },
      h("h3", {}, STATE_LABEL[st]), ...byState(st).map((i) => h("a", { href: `#imp-${i.id}`, class: "loop-pipe-item" }, i.id)), byState(st).length ? null : h("span", { class: "muted small" }, "none"))))]),
    panel("Improvements (history, inspectable)", d.improvements.length ? d.improvements.map(improvementCard) : [empty("No improvements recorded", "The ledger holds none.")]),
    panel("Weaknesses and bottlenecks (ranked)", [h("ol", {}, ...d.weaknesses.map((w) => h("li", {}, h("strong", {}, w.title), " ", chip(w.component, "grey"), " ", chip(w.status, w.status === "open" ? "amber" : "grey"),
      h("p", { class: "small" }, w.impact), h("p", { class: "small muted" }, "Evidence: ", w.evidence))))]),
    panel("Learning: stored experience and where it was used", [
      h("ul", { class: "small" }, ...d.experience.map((x) => h("li", {}, mono(x.id), ` (${x.source}, ${exactTime(x.recorded_at)}): ${x.summary} `, mono(x.path)))),
      d.retrievals.length ? h("ul", { class: "small" }, ...d.retrievals.map((r) => h("li", {}, mono(r.id), ` ${exactTime(r.at)}: `, mono(r.experience), " used by ", mono(r.used_by), `: ${r.decision}. ${r.measured} `, chip(r.changed_decision ? "changed the decision" : "no change", r.changed_decision ? "green" : "grey"))))
        : h("p", { class: "muted" }, "No stored lesson has been retrieved by a later investigation yet: the feedback connection stays unproven.")]),
    panel("Next priorities", [h("ol", {}, ...d.priorities.map((p) => h("li", {}, h("strong", {}, p.title), ` ${p.why}`, p.blocked_by ? h("span", {}, " ", chip(`blocked: ${p.blocked_by}`, "amber")) : null)))]),
    h("p", { class: "muted small" }, d.rule, " Audit: ", mono(d.audit)));
}

export function renderLoop(ctx: Ctx): HTMLElement {
  let selected: string | null = null; let last: LoopData | null = null; const holder = h("div", {});
  const draw = () => { if (!last) return; clear(holder); holder.append(renderLoopData(last, selected, (id) => { selected = selected === id ? null : id; draw(); })); };
  const live = livePanel(() => ctx.api.get<LoopData>("/v1/loop"), (d) => { last = d; draw(); return holder; }, { generatedAt: (d) => d.now });
  return h("div", { class: "view" }, h("div", { class: "view-head" }, h("h1", {}, "Loop"),
    h("p", { class: "muted" }, "The self-improvement loop as the records show it: what ran, what was learned, what was tested, what waits for you. Read-only.")), live);
}
