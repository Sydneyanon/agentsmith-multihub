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
    security: { active: number; awaiting_approval: string[]; graded?: Record<string, string[]>; rule: string } };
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
const CX = 220, CY = 220, R = 158, NODE = 38, CORE = 84;
const angle = (i: number, n: number) => (-Math.PI / 2) + (i * 2 * Math.PI) / n;
const pt = (a: number, r = R) => [CX + r * Math.cos(a), CY + r * Math.sin(a)] as const;
function arc(a0: number, a1: number, r = R): string { const [x0, y0] = pt(a0, r); const [x1, y1] = pt(a1, r); return `M ${x0.toFixed(1)} ${y0.toFixed(1)} A ${r} ${r} 0 0 1 ${x1.toFixed(1)} ${y1.toFixed(1)}`; }
/** an arrowhead at angle a on the ring, pointing clockwise */
function arrow(a: number): string {
  const [x, y] = pt(a); const tx = -Math.sin(a), ty = Math.cos(a); const nx = Math.cos(a), ny = Math.sin(a);
  const p = (u: number, v: number) => `${(x + tx * u + nx * v).toFixed(1)} ${(y + ty * u + ny * v).toFixed(1)}`;
  return `M ${p(-7, -5)} L ${p(1, 0)} L ${p(-7, 5)}`;
}
/** A fixed, static mesh for the Brain core. Decoration only: it never moves and carries no data. */
function mesh(): SVGGElement {
  const g = s("g", { class: "ring-mesh", "aria-hidden": "true" }); const pts: Array<[number, number]> = [];
  for (let i = 0; i < 22; i++) { const a = i * 2.399963; const r = (CORE - 20) * Math.sqrt((i + 0.5) / 22); pts.push([CX + r * Math.cos(a), CY - 22 + r * Math.sin(a) * 0.5]); }
  pts.forEach(([x, y], i) => pts.slice(i + 1).forEach(([u, v]) => { if (Math.hypot(x - u, y - v) < 28) g.append(s("line", { x1: x.toFixed(1), y1: y.toFixed(1), x2: u.toFixed(1), y2: v.toFixed(1) })); }));
  pts.forEach(([x, y]) => g.append(s("circle", { cx: x.toFixed(1), cy: y.toFixed(1), r: 1.6 })));
  return g;
}

/** The ring as SVG. Exported for tests: every stage node and connection carries data-health so tests read what is drawn. */
export function loopRing(d: Pick<LoopData, "stages" | "connections" | "overall" | "idle"> & { efficiency?: LoopData["efficiency"] }, onSelect: (id: string) => void, selected: string | null = null): SVGSVGElement {
  const n = d.stages.length; const off = (NODE + 6) / R;
  const ov = OVERALL[d.overall];
  const svg = s("svg", { viewBox: "0 0 440 440", class: `loop-ring overall-${d.overall} tone-${ov?.tone ?? "grey"}${d.idle ? " is-idle" : ""}`, role: "group", "aria-label": `Self-improvement loop: ${ov?.label ?? d.overall}` });
  const healthy = d.connections.filter((c) => c.health === "healthy").length;
  svg.append(s("circle", { cx: CX, cy: CY, r: R, class: "ring-track" }), s("circle", { cx: CX, cy: CY, r: CORE, class: "ring-core" }), mesh(),
    s("text", { x: CX, y: CY + 30, class: "ring-core-text", "text-anchor": "middle" }, "Brain"),
    s("text", { x: CX, y: CY + 46, class: "ring-core-sub", "text-anchor": "middle" }, ov?.label ?? d.overall),
    s("text", { x: CX, y: CY + 59, class: "ring-core-sub", "text-anchor": "middle", "data-core": "operational" }, `${healthy} of ${d.connections.length} links carry output`),
    // connected is not improved: the proven security count sits under the link count, so the ring never reads as a security claim
    ...(d.efficiency ? [s("text", { x: CX, y: CY + 72, class: "ring-core-sub", "text-anchor": "middle", "data-core": "security" }, `${d.efficiency.security.active} proven security improvement${d.efficiency.security.active === 1 ? "" : "s"}`)] : []));
  d.connections.forEach((c, i) => {
    const a = angle(i, n) + off; const b = angle(i + 1, n) - off; const mid = (a + b) / 2; const cut = c.health === "broken" ? 0.07 : 0;
    const g = s("g", { class: `ring-conn conn-${c.health}${c.feedback ? " conn-feedback" : ""}`, "data-conn": `${c.from}->${c.to}`, "data-health": c.health });
    g.append(s("path", { d: arc(a, mid - cut), class: "conn-line" }), s("path", { d: arc(mid + cut, b), class: "conn-line" }));
    if (c.health !== "broken") g.append(s("path", { d: arrow(b), class: "conn-arrow" }));
    const [sx, sy] = pt(mid);
    g.append(s("text", { x: sx, y: sy + 4, class: "conn-mark", "text-anchor": "middle" }, c.health === "broken" ? "✕" : c.health === "waiting" ? "⏸" : c.health === "unverified" ? "?" : ""));
    // motion only along a healthy connection that touches a RUNNING stage: no activity is shown that is not happening
    const runningEnd = d.stages.find((x) => (x.id === c.from || x.id === c.to) && x.health === "running");
    if (c.health === "healthy" && runningEnd) g.append(s("circle", { r: 3.4, class: "conn-pulse" }, s("animateMotion", { dur: "1.6s", repeatCount: "indefinite", path: arc(a, b) })));
    g.append(s("title", {}, `${c.feedback ? "Feedback: " : ""}${CONN[c.health].label}. ${c.reason}`));
    svg.append(g);
  });
  d.stages.forEach((st, i) => {
    const [nx, ny] = pt(angle(i, n)); const w = HEALTH[st.health];
    const g = s("g", { class: `ring-seg seg-${st.health}${selected === st.id ? " is-selected" : ""}`, "data-stage": st.id, "data-health": st.health, tabindex: 0, role: "button",
      "aria-label": `${i + 1}. ${st.label}: ${w.label}. ${st.reason}`, onclick: () => onSelect(st.id),
      onkeydown: (e: Event) => { const k = (e as KeyboardEvent).key; if (k === "Enter" || k === " ") { e.preventDefault(); onSelect(st.id); } } });
    g.append(s("circle", { cx: nx, cy: ny, r: NODE, class: "seg-node" }),
      s("text", { x: nx, y: ny - 12, class: "seg-num", "text-anchor": "middle" }, String(i + 1)),
      s("text", { x: nx, y: ny + 4, class: "seg-label", "text-anchor": "middle" }, st.short),
      s("text", { x: nx, y: ny + 22, class: "seg-symbol", "text-anchor": "middle" }, w.symbol));
    g.append(s("title", {}, `${st.label}: ${w.label}. ${st.reason}`));
    svg.append(g);
  });
  return svg;
}

// ------------------------------------------------------------------------------------------------ panels
/** security candidates graded on unseen data, by verdict: attempts, shown apart from the proven count and never added to it */
function gradedLine(g: Record<string, string[]> | undefined): HTMLElement | null {
  if (!g) return null; const all = Object.values(g).flat(); if (!all.length) return null;
  const tone: Record<string, Tone> = { pass: "green", fail: "red", insufficient: "grey", inconclusive: "grey" };
  return h("p", { class: "small loop-graded", "data-graded": String(all.length) }, `Security candidates graded on unseen data: ${all.length}. `,
    ...Object.entries(g).filter(([, ids]) => ids.length).map(([v, ids]) => chip(`${ids.length} ${v}`, tone[v] ?? "grey")),
    " Graded is not proven: a pass still needs Sentinel and your approval.");
}
const pct = (x: number) => `${Math.round(x * 100)}%`;
export function efficiencyPanel(e: LoopData["efficiency"]): HTMLElement {
  const op = e.operational;
  const bar = op.value === null
    ? h("div", { class: "loop-bar is-empty", role: "img", "aria-label": op.label }, h("span", { class: "loop-bar-text" }, "Not enough data"))
    : h("div", { class: "loop-bar", role: "progressbar", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(op.value * 100), "aria-label": `Loop efficiency ${pct(op.value)}` },
      h("span", { class: "loop-bar-fill", style: `width:${pct(op.value)}` }), h("span", { class: "loop-bar-text" }, `${pct(op.value)} (${op.closed} of ${op.registered})`));
  return panel("Loop efficiency", [
    bar, h("p", { class: "small" }, op.label),
    h("p", { class: "loop-sec" }, h("span", {}, "Proven security improvement"), h("strong", {}, String(e.security.active))),
    h("p", { class: "small muted" }, e.security.awaiting_approval.length ? h("span", {}, "Awaiting your approval, not counted: ", ...e.security.awaiting_approval.map((x) => mono(x))) : "None awaiting approval."),
    gradedLine(e.security.graded),
    h("details", { class: "small" }, h("summary", {}, "How these are calculated"), h("p", {}, "Operational: ", op.calculation),
      h("ul", {}, ...op.parts.map((p) => h("li", {}, mono(String(p.id)), ": ", ...(["verdict", "sentinel", "persisted", "learning_used"] as const).map((k) => chip(`${p[k] ? "✓" : "✕"} ${k.replace("_", " ")}`, p[k] ? "green" : "grey"))))),
      h("p", {}, "Security: ", e.security.rule, " Operational efficiency says the loop runs; it is not evidence that any engine got better.")),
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

const OVERALL_SYMBOL: Record<string, string> = { closed: "✓", waiting: "⏸", broken: "✕", running: "▶", degraded: "!", open: "┄", unverified: "?" };
/** open the full record and jump to an improvement card */
const openImp = (e: Event) => { const a = e.currentTarget as HTMLAnchorElement; const more = a.closest(".loop")?.querySelector<HTMLDetailsElement>(".loop-more");
  if (more) more.open = true; const card = a.closest(".loop")?.querySelector<HTMLDetailsElement>(a.getAttribute("href")!); if (card) { card.open = true; } };
const FOCUS: Health[] = ["broken", "running", "degraded", "waiting"];
const latestAt = (i: LoopImprovement) => i.history.reduce((m, x) => (x.at > m ? x.at : m), "");
function card(title: string, body: Child[], cls = ""): HTMLElement {
  return h("section", { class: `panel loop-card ${cls}`.trim() }, h("h2", { class: "loop-card-title" }, title), ...body);
}

export function renderLoopData(d: LoopData, selected: string | null, select: (id: string) => void): HTMLElement {
  const ov = OVERALL[d.overall] ?? { label: d.overall, tone: "grey" as Tone, hint: "" };
  const now = new Date(d.now);
  const byState = (st: string) => d.improvements.filter((i) => i.state === st);
  const focus = selected ?? FOCUS.map((hh) => d.stages.find((x) => x.health === hh)?.id).find(Boolean) ?? null;
  const lastEvent = d.stages.map((x) => x.last ? { ...x.last, stage: x.label } : null).filter(Boolean).sort((p, q) => (q!.at > p!.at ? 1 : -1))[0] ?? null;
  const reviewed = d.improvements.filter((i) => i.sentinel).sort((p, q) => (latestAt(q) > latestAt(p) ? 1 : -1))[0] ?? null;
  const counts = (Object.keys(HEALTH) as Health[]).map((hh) => [hh, d.stages.filter((x) => x.health === hh).length] as const);
  const healthyLinks = d.connections.filter((c) => c.health === "healthy").length;
  const used = d.retrievals.filter((r) => r.changed_decision);
  const cycles = [...d.improvements].sort((p, q) => (latestAt(q) > latestAt(p) ? 1 : -1));

  const left = h("div", { class: "loop-col" },
    card("Loop status", [h("p", { class: "loop-big" }, badge(ov, OVERALL_SYMBOL[d.overall] ?? "")),
      h("p", { class: "small" }, ov.hint), h("p", { class: "small muted" }, d.idle ? "Idle: nothing is running, so nothing moves." : "A stage is running now.",
        d.broken_at.stages.length || d.broken_at.connections.length ? ` Broken at: ${[...d.broken_at.stages, ...d.broken_at.connections].join(", ")}.` : "")], "loop-status"),
    card("Latest recorded event", lastEvent ? [h("p", {}, h("strong", {}, lastEvent.stage), " ", chip(lastEvent.kind, lastEvent.kind === "failed" ? "red" : lastEvent.kind === "waiting" ? "violet" : "grey")),
      h("p", { class: "small" }, lastEvent.detail), h("p", { class: "small muted" }, `${exactTime(lastEvent.at)} (${relativeTime(lastEvent.at, now)})`)] : [h("p", { class: "muted" }, "No event recorded.")]),
    card("Last Sentinel-reviewed improvement", reviewed ? [h("p", {}, mono(reviewed.id), " ", chip(reviewed.verdict ? reviewed.verdict.toUpperCase() : "not graded", reviewed.verdict === "pass" ? "green" : reviewed.verdict === "fail" ? "red" : "amber")),
      h("p", { class: "small" }, reviewed.title), h("p", { class: "small muted" }, `Sentinel: ${reviewed.sentinel!.verdict}. Owner: ${reviewed.approval.replace(/_/g, " ")}.`)] : [h("p", { class: "muted" }, "None reviewed yet.")]),
    efficiencyPanel(d.efficiency));

  const right = h("div", { class: "loop-col" },
    card("Loop health", [h("p", { class: "small" }, h("strong", {}, `${counts.find(([k]) => k === "working")![1]} of ${d.stages.length}`), " stages working · ",
      h("strong", {}, `${healthyLinks} of ${d.connections.length}`), " links carry output"),
      h("ul", { class: "loop-counts" }, ...counts.map(([hh, k]) => h("li", { class: `tone-${HEALTH[hh].tone}${k ? "" : " is-zero"}`, title: HEALTH[hh].hint },
        h("span", { class: "loop-sym", "aria-hidden": "true" }, HEALTH[hh].symbol), h("span", {}, HEALTH[hh].label), h("strong", {}, String(k)))))]),
    card("Improvement cycles", [cycles.length ? h("ul", { class: "loop-cycles" }, ...cycles.map((i) => h("li", {},
      h("a", { href: `#imp-${i.id}`, class: "mono", onclick: openImp }, i.id), h("span", { class: "small loop-cycle-title" }, i.title),
      chip(i.verdict ? i.verdict.toUpperCase() : "not graded", i.verdict === "pass" ? "green" : i.verdict === "fail" ? "red" : "grey"),
      chip(STATE_LABEL[i.state] ?? i.state, STATE_TONE(i.state))))) : h("p", { class: "muted" }, "No cycle registered."),
      h("p", { class: "small muted" }, d.efficiency.operational.enough_data ? "" : `No trend is drawn until ${d.efficiency.operational.registered < 3 ? 3 : d.efficiency.operational.registered} cycles are registered: ${d.efficiency.operational.registered} so far.`)]));

  return h("div", { class: "loop" },
    d.stale ? h("p", { class: "callout callout-warn", role: "alert" }, `Stale: the loop ledger was last written ${exactTime(d.generated_at)} (${d.age_hours} h ago). The ring shows that moment, not now.`) : null,
    h("div", { class: "loop-dash" }, left,
      h("div", { class: "loop-centre" },
        h("figure", { class: "loop-figure" }, loopRing(d, select, selected), h("figcaption", { class: "small muted" }, "Select a stage for its evidence. Motion appears only where a stage is running.")),
        focus ? stageDetail(d, focus) : card("Current stage", [h("p", { class: "muted" }, "Nothing is running, waiting or broken. Select a stage for its evidence.")])),
      right),
    h("div", { class: "loop-bottom" },
      card("Learning applied", [h("p", {}, h("strong", {}, String(d.experience.length)), " stored lessons · ", h("strong", {}, String(used.length)), " changed a later decision"),
        used.length ? h("ul", { class: "small" }, ...used.slice(0, 3).map((r) => h("li", {}, mono(r.experience), " → ", mono(r.used_by), `: ${r.measured}`)))
          : h("p", { class: "muted small" }, "No stored lesson has changed a later decision: the feedback link stays unproven.")]),
      card("Top weaknesses", [d.weaknesses.length ? h("ol", { class: "small loop-weak" }, ...d.weaknesses.slice(0, 3).map((w) => h("li", {}, h("strong", {}, w.title), " ", chip(w.status, w.status === "open" ? "amber" : "grey"))))
        : h("p", { class: "muted" }, "None recorded.")])),
    h("details", { class: "loop-more" }, h("summary", {}, "Full record: components, pipeline, improvements, learning, priorities"),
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
      panel("Next priorities", [h("ol", {}, ...d.priorities.map((p) => h("li", {}, h("strong", {}, p.title), ` ${p.why}`, p.blocked_by ? h("span", {}, " ", chip(`blocked: ${p.blocked_by}`, "amber")) : null)))])),
    h("p", { class: "muted small" }, d.rule, " Audit: ", mono(d.audit)));
}

export function renderLoop(ctx: Ctx): HTMLElement {
  let selected: string | null = null; let last: LoopData | null = null; const holder = h("div", {});
  const draw = () => { if (!last) return; clear(holder); holder.append(renderLoopData(last, selected, (id) => { selected = selected === id ? null : id; draw(); })); };
  const live = livePanel(() => ctx.api.get<LoopData>("/v1/loop"), (d) => { last = d; draw(); return holder; }, { generatedAt: (d) => d.now });
  return h("div", { class: "view" }, h("div", { class: "view-head" }, h("h1", {}, "Loop"),
    h("p", { class: "muted" }, "The self-improvement loop as the records show it: what ran, what was learned, what was tested, what waits for you. Read-only.")), live);
}
