import { h, s } from "./dom.js";
import { badge } from "./components.js";
import { exactTime, plural, relativeTime } from "./format.js";
import { livePanel } from "./live.js";
import type { Ctx } from "./ctx.js";
import type { EngineEvaluation } from "./types.js";
import { type Word, word } from "./vocab.js";
import { headline, INTEGRATION, MACHINE_STATE, valueText } from "./view-engines.js";
import { isAutopilot, ruleText, type Autopilot } from "./view-autopilot.js";

/**
 * AgentSmith Brain: the truth loop as the records show it (GET /v1/brain), read-only.
 *
 *   Lead -> Challenge -> Reproduction -> Adjudication -> Experience -> (back to Lead)
 *
 * Rules of this page: every number is a count of stored rows; a stage with no rows stays dark; a pulse on a connection stands for a
 * record written in the last 24 hours and for nothing else, so a quiet day is a still picture. Operating is not the same as being
 * right: each stage shows its status and, separately, whether its quality has been measured. Engine performance is Sentinel's
 * (the same registry, linked here, not copied), and there is no overall score.
 */
export type StageKey = "lead" | "challenge" | "reproduction" | "adjudication" | "experience";
export interface BrainItem { kind: string | null; id: string; at: string | null; run_id?: string | null; lead_id?: string | null; outcome: string | null; text: string; source?: string; repository?: string | null; evidence?: number }
export interface BrainStage { key: StageKey; index: number; title: string; subtitle: string; status: string; status_rule: string; records: number; fired_24h: number; last_at: string | null;
  counts: Record<string, number>; quality: { measured: boolean; sample: number; text: string }; items: BrainItem[] }
export interface BrainFlow { from: StageKey; to: StageKey; fired_24h: number; ever: number; note?: string }
export interface Brain {
  version: string; generated_at: string; window_hours: number;
  summary: {
    knows: { targets_analysed: number; contracts: number; functions: number };
    suspects: { open_leads: number; unchallenged: number; unresolved: number; survived_challenge: number };
    verified: { total: number; reproduced: number; confirmed_by_a_person: number };
    wrong: { total: number; refuted_by_a_check: number; false_positives: number; withdrawn: number; non_production_leads_excluded: number; missed_vulnerabilities: number | null; missed_note: string };
    learned: { lessons: number; fed_back: number };
  };
  standings: Record<string, number>; stages: BrainStage[]; flow: BrainFlow[];
  sources: Array<{ source: string; kind: string; leads: number; refuted: number; false_positive: number; open: number; reproduced: number; confirmed: number }>;
  ledger: { target_decisions: { recorded: boolean; approved: number; refused: number; last_at: string | null }; predictions_recorded: number; note: string };
  progress: Array<{ day: string; leads: number; challenged: number; wrong: number; survived_challenge: number; reproduced: number; confirmed: number; lessons: number }>;
  links: { sentinel: string; review: string };
}

export const STAGE_STATUS: Record<string, Word> = {
  active: { label: "Active", tone: "green", hint: "Records were written in the last 7 days." },
  idle: { label: "Idle", tone: "cyan", hint: "Records exist; none in the last 7 days." },
  limited: { label: "Limited", tone: "amber", hint: "Only deterministic validators challenge leads; no blinded independent review is recorded." },
  pending: { label: "Pending", tone: "violet", hint: "A reproduction step is queued or running." },
  no_records: { label: "No records", tone: "grey", hint: "Nothing is stored for this stage." },
  not_operational: { label: "Not operational", tone: "grey", hint: "No reproduction has ever been recorded." },
  awaiting_outcomes: { label: "Awaiting outcomes", tone: "grey", hint: "No human verdict is recorded." },
  not_learning: { label: "Not yet learning", tone: "grey", hint: "No lesson is stored and nothing is fed back." },
};
const DARK = new Set(["no_records", "not_operational", "awaiting_outcomes", "not_learning"]);
const COUNT_LABEL: Record<string, string> = {
  leads: "leads stored", with_evidence: "with cited code evidence", runs: "investigations with leads", sources: "engines or agents that produced them", non_production_excluded: "non-production leads excluded before storage",
  evaluations: "challenge evaluations", leads_challenged: "leads challenged", passed: "passed (a validator supports)", refuted: "refuted", unresolved: "unresolved", not_challenged: "not challenged yet", blinded_independent_reviews: "blinded independent reviews",
  attempts: "reproduction steps recorded", leads_tested: "leads tested in Foundry", reproduced: "reproduced (test supports)", refuted_by_test: "refuted by a test", failed_or_inconclusive: "failed or inconclusive", steps_failed: "steps that failed", pending: "pending",
  human_reviews: "human reviews", confirmed: "confirmed", false_positives: "false positives", withdrawn: "withdrawn", awaiting_a_person: "leads waiting for a person",
  lessons: "lessons stored", available_for_calibration: "usable for calibration", adjudicated_outcomes_to_learn_from: "adjudicated outcomes available to learn from",
};
const OUTCOME_TONE: Record<string, string> = { supports: "green", confirmed: "green", reproduced: "green", survived_challenge: "cyan", succeeded: "green", weakens: "red", contradicts: "red", refuted: "red", rejects: "red", false_positive: "red", failed: "red",
  withdrawn: "grey", unchallenged: "grey", inconclusive: "amber", unresolved: "amber", needs_more_evidence: "amber", queued: "violet", running: "violet" };
const words = (k: string) => k.replace(/_/g, " ");
const reducedMotion = (): boolean => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function isBrain(b: unknown): b is Brain {
  return !!b && typeof b === "object" && Array.isArray((b as Brain).stages) && (b as Brain).stages.length === 5 && Array.isArray((b as Brain).flow) && !!(b as Brain).summary;
}

/** Number of pulses drawn on a connection: one per record of the last 24 hours, at most `cap` (the label still gives the true count). */
export const pulses = (fired: number, cap = 6): number => Math.max(0, Math.min(cap, Math.floor(fired)));

const CX = 200, CY = 214, R = 134, NODE = 34;
const pos = (i: number): [number, number] => { const a = ((-90 + 72 * i) * Math.PI) / 180; return [CX + R * Math.cos(a), CY + R * Math.sin(a)]; };

/** The loop: five neurons on a ring. Lit when the stage has records, dark when it has none; motion only for records of the last 24 hours. */
export function loopDiagram(b: Brain, selected: StageKey | null, animate = !reducedMotion()): SVGElement {
  const g: Array<SVGElement> = [];
  b.flow.forEach((f, i) => {
    const [x1, y1] = pos(i), [x2, y2] = pos((i + 1) % 5); const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
    const d = `M ${(x1 + ux * (NODE + 4)).toFixed(1)} ${(y1 + uy * (NODE + 4)).toFixed(1)} L ${(x2 - ux * (NODE + 8)).toFixed(1)} ${(y2 - uy * (NODE + 8)).toFixed(1)}`;
    const n = pulses(f.fired_24h); const state = f.ever > 0 ? (n > 0 ? "firing" : "lit") : "dark";
    const edge = s("g", { class: `bn-edge bn-${state}${i === 4 ? " bn-feedback" : ""}`, "data-edge": `${f.from}-${f.to}`, "data-pulses": n },
      s("title", {}, `${f.from} → ${f.to}: ${f.ever} recorded, ${f.fired_24h} in the last ${b.window_hours} hours${f.note ? `. ${f.note}` : ""}`),
      s("path", { d, class: "bn-axon", "marker-end": `url(#bn-arrow-${state})` }));
    if (animate) for (let k = 0; k < n; k++) edge.append(s("circle", { r: 3.2, class: "bn-pulse" }, s("animateMotion", { dur: "2.4s", begin: `${(k * 2.4 / n).toFixed(2)}s`, repeatCount: "indefinite", path: d })));
    g.push(edge);
  });
  b.stages.forEach((st, i) => {
    const [x, y] = pos(i); const dark = DARK.has(st.status); const w = word(STAGE_STATUS, st.status); const fire = pulses(st.fired_24h, 8);
    const above = i === 0; const ly = above ? y - NODE - 22 : y + NODE + 15;
    const node = s("a", { class: `bn-node tone-${w.tone} ${dark ? "bn-dark" : fire ? "bn-firing" : "bn-lit"}${selected === st.key ? " is-selected" : ""}`, href: `#/brain/${st.key}`, "data-stage": st.key, "data-fired": st.fired_24h,
      "aria-label": `${st.title}: ${w.label}, ${st.records} recorded, ${st.fired_24h} in the last ${b.window_hours} hours` },
      !dark && fire && animate ? s("circle", { cx: x, cy: y, r: NODE, class: "bn-halo" }, s("animate", { attributeName: "r", values: `${NODE};${NODE + 13};${NODE}`, dur: "2.4s", repeatCount: "indefinite" }),
        s("animate", { attributeName: "opacity", values: ".55;0;.55", dur: "2.4s", repeatCount: "indefinite" })) : null,
      s("circle", { cx: x, cy: y, r: NODE, class: "bn-soma" }),
      s("text", { x, y: y - 13, class: "bn-idx" }, String(st.index).padStart(2, "0")),
      s("text", { x, y: y + 9, class: "bn-num" }, String(st.records)),
      s("text", { x, y: y + 22, class: "bn-unit" }, st.fired_24h ? `+${st.fired_24h} today` : "recorded"),
      s("text", { x, y: ly, class: "bn-title" }, st.title.toUpperCase()),
      s("text", { x, y: ly + 12, class: "bn-status" }, w.label));
    // dendrites: one spark per record of the last 24 hours (at most 8)
    for (let k = 0; k < fire; k++) { const a = (k / 8) * 2 * Math.PI - Math.PI / 2; const sx = x + (NODE + 7) * Math.cos(a), sy = y + (NODE + 7) * Math.sin(a);
      node.append(s("circle", { cx: sx.toFixed(1), cy: sy.toFixed(1), r: 2.2, class: "bn-spark" }, animate ? s("animate", { attributeName: "opacity", values: "1;.15;1", dur: "1.6s", begin: `${(k * 0.2).toFixed(1)}s`, repeatCount: "indefinite" }) : null)); }
    g.push(node);
  });
  const fired = b.stages.reduce((a, st) => a + st.fired_24h, 0);
  const marker = (state: string) => s("marker", { id: `bn-arrow-${state}`, viewBox: "0 0 8 8", refX: 6, refY: 4, markerWidth: 7, markerHeight: 7, orient: "auto" }, s("path", { d: "M 0 0 L 8 4 L 0 8 z", class: `bn-arrowhead bn-${state}` }));
  return s("svg", { class: "bn-loop", viewBox: "0 0 400 420", role: "img", "aria-label": `Truth loop: ${fired} records written in the last ${b.window_hours} hours` },
    s("defs", {}, marker("dark"), marker("lit"), marker("firing")), ...g,
    s("text", { x: CX, y: CY - 6, class: "bn-centre-num" }, fired ? String(fired) : "QUIET"),
    s("text", { x: CX, y: CY + 12, class: "bn-centre" }, fired ? `${fired === 1 ? "record" : "records"} · last ${b.window_hours} h` : `nothing recorded · last ${b.window_hours} h`),
    s("text", { x: CX, y: CY + 26, class: "bn-centre bn-centre-dim" }, b.flow[4]!.ever > 0 ? "feedback recorded" : "no feedback path yet"));
}

/** What the system knows, suspects, has verified, got wrong and has learned. Zero is a count; "not measured" is said in words. */
export function fiveAnswers(b: Brain): HTMLElement {
  const m = b.summary; const cell = (tone: string, label: string, value: string, note: string) => h("div", { class: `bn-ans tone-${tone}` }, h("span", { class: "bn-ans-l" }, label), h("b", {}, value), h("small", {}, note));
  return h("div", { class: "bn-answers" },
    cell("cyan", "KNOWS", String(m.knows.targets_analysed), `${plural(m.knows.targets_analysed, "target")} analysed · ${m.knows.contracts} contracts · ${m.knows.functions} functions modelled`),
    cell("amber", "SUSPECTS", String(m.suspects.open_leads), `open ${m.suspects.open_leads === 1 ? "lead" : "leads"}: ${m.suspects.unchallenged} unchallenged · ${m.suspects.unresolved} unresolved · ${m.suspects.survived_challenge} passed a challenge, unverified`),
    cell("green", "HAS VERIFIED", String(m.verified.total), `${m.verified.reproduced} reproduced in Foundry · ${m.verified.confirmed_by_a_person} confirmed by a person`),
    cell("red", "GOT WRONG", String(m.wrong.total), `${m.wrong.refuted_by_a_check} refuted by a check · ${m.wrong.false_positives} false ${m.wrong.false_positives === 1 ? "positive" : "positives"} · ${m.wrong.withdrawn} withdrawn · misses: ${m.wrong.missed_vulnerabilities === null ? "not measured" : m.wrong.missed_vulnerabilities}`),
    cell("violet", "HAS LEARNED", String(m.learned.lessons), `${plural(m.learned.lessons, "lesson")} stored · ${m.learned.fed_back} fed back into research`));
}

export function stageCard(st: BrainStage, selected: boolean): HTMLElement {
  const w = word(STAGE_STATUS, st.status); const top = Object.entries(st.counts).slice(0, 4);
  return h("a", { class: `bn-card tone-${w.tone}${DARK.has(st.status) ? " bn-dark" : ""}${selected ? " is-selected" : ""}`, href: `#/brain/${st.key}`, "aria-current": selected ? "true" : null },
    h("div", { class: "bn-card-top" }, h("span", { class: "bn-card-idx" }, `${String(st.index).padStart(2, "0")} · ${st.title.toUpperCase()}`), badge(w)),
    h("div", { class: "bn-card-sub" }, st.subtitle),
    h("dl", { class: "bn-dl" }, ...top.flatMap(([k, v]) => [h("dt", {}, COUNT_LABEL[k] ?? words(k)), h("dd", {}, String(v))])),
    h("p", { class: `bn-quality ${st.quality.measured ? "is-measured" : ""}` }, h("b", {}, st.quality.measured ? "QUALITY · MEASURED " : "QUALITY · NOT MEASURED "), st.quality.text),
    h("span", { class: "bn-more" }, st.last_at ? `last record ${relativeTime(st.last_at)} · evidence ▸` : "no record yet · details ▸"));
}

export function stageDetail(st: BrainStage): HTMLElement {
  const w = word(STAGE_STATUS, st.status);
  return h("section", { class: "bn-detail", id: "bn-detail", "aria-label": `${st.title} records` },
    h("div", { class: "bn-card-top" }, h("h2", {}, `${String(st.index).padStart(2, "0")} · ${st.title} · the records`), badge(w)),
    h("p", { class: "small muted" }, `Status rule: ${st.status_rule}.`),
    h("dl", { class: "bn-dl bn-dl-wide" }, ...Object.entries(st.counts).flatMap(([k, v]) => [h("dt", {}, COUNT_LABEL[k] ?? words(k)), h("dd", {}, String(v))])),
    h("p", { class: `bn-quality ${st.quality.measured ? "is-measured" : ""}` }, h("b", {}, st.quality.measured ? `QUALITY · MEASURED on ${st.quality.sample} ` : "QUALITY · NOT MEASURED "), st.quality.text),
    st.items.length ? h("ul", { class: "bn-items" }, ...st.items.map((i) => { const body = [
        h("span", { class: `bn-out tone-${OUTCOME_TONE[i.outcome ?? ""] ?? "grey"}` }, i.outcome ? words(i.outcome) : "recorded"),
        h("span", { class: "bn-text" }, i.text || "(no text)"),
        h("span", { class: "bn-meta" }, [i.kind ? words(i.kind) : null, i.source, i.repository, i.evidence !== undefined ? plural(i.evidence, "evidence span") : null, i.at ? exactTime(i.at) : null].filter(Boolean).join(" · "))];
        return h("li", {}, i.run_id ? h("a", { href: `#/mission/run/${i.run_id}`, title: "Open the investigation this record belongs to" }, ...body) : h("div", {}, ...body)); }))
      : h("p", { class: "bn-none" }, `No ${st.title.toLowerCase()} record is stored. This list fills only from real records.`),
    st.items.length >= 40 ? h("p", { class: "small muted" }, "Showing the 40 most recent records.") : null);
}

export function progressTable(b: Brain): HTMLElement {
  if (!b.progress.length) return h("p", { class: "bn-none" }, "No lead was stored in the last 30 days, so there is no trend to show.");
  const cols: Array<[keyof Brain["progress"][number], string]> = [["leads", "Leads"], ["challenged", "Challenged"], ["wrong", "Wrong"], ["survived_challenge", "Passed"], ["reproduced", "Reproduced"], ["confirmed", "Confirmed"], ["lessons", "Lessons"]];
  return h("div", { class: "bn-scroll" }, h("table", { class: "bn-table" },
    h("thead", {}, h("tr", {}, h("th", {}, "Day (UTC)"), ...cols.map(([, l]) => h("th", {}, l)))),
    h("tbody", {}, ...b.progress.map((p) => h("tr", {}, h("th", {}, p.day), ...cols.map(([k]) => h("td", { class: p[k] ? "" : "zero" }, String(p[k]))))))),
    h("p", { class: "small muted" }, "Each row is the leads stored that day and where they stand now. A trend needs more than a few days of records; none is drawn until there are."));
}

export function sourcesTable(b: Brain): HTMLElement {
  if (!b.sources.length) return h("p", { class: "bn-none" }, "No engine or agent has produced a stored lead.");
  return h("div", { class: "bn-scroll" }, h("table", { class: "bn-table" },
    h("thead", {}, h("tr", {}, ...["Source of leads", "Leads", "Refuted", "False +", "Open", "Reproduced", "Confirmed"].map((l) => h("th", {}, l)))),
    h("tbody", {}, ...b.sources.map((r) => h("tr", {}, h("th", {}, r.source, h("small", {}, ` ${words(r.kind)}`)), ...[r.leads, r.refuted, r.false_positive, r.open, r.reproduced, r.confirmed].map((v) => h("td", { class: v ? "" : "zero" }, String(v))))))),
    h("p", { class: "small muted" }, "Counts from this database, not rates: precision and recall need adjudicated outcomes and are shown, where measured, under Sentinel."));
}

/** Engines and machines, from Sentinel's registry (GET /v1/engine/evaluation): one line each, linking to the full evidence. */
export function enginesSummary(e: EngineEvaluation | null): HTMLElement {
  if (!e) return h("p", { class: "bn-none" }, "Engine evaluation could not be loaded. Open Sentinel for engine evidence.");
  return h("div", {},
    h("ul", { class: "bn-engines" }, ...e.components.map((c) => { const heads = headline(c); const first = heads[0];
      return h("li", {}, h("a", { href: `#/engines/${c.component.id}` }, h("span", { class: "bn-eng-name" }, c.component.name), badge(word(INTEGRATION, c.component.integration)),
        h("span", { class: "bn-eng-val" }, first ? `${e.metrics.find((d) => d.id === first.metric)?.label ?? first.metric}: ${valueText(first)} · ${first.label}` : "NOT MEASURED"),
        h("span", { class: "bn-meta" }, first ? `${first.engine_version} · ${first.source.path}` : c.component.status))); })),
    h("h3", { class: "bn-h3" }, "Machines and services"),
    h("ul", { class: "bn-engines" }, ...e.machines.map((m) => h("li", {}, h("div", {}, h("span", { class: "bn-eng-name" }, m.name), badge(word(MACHINE_STATE, m.state)),
      h("span", { class: "bn-meta" }, [m.build?.commit ? `commit ${m.build.commit.slice(0, 7)}` : null, m.detail, m.last_run ? `last run ${relativeTime(m.last_run.started_at)}` : null].filter(Boolean).join(" · ") || m.source))))),
    h("p", { class: "small muted" }, `Registry ${e.registry.version}: ${e.registry.measurements} committed measurements. Collective performance (engines combined, against the strongest single engine and a placebo) is NOT MEASURED: no approved benchmark has been run. `,
      h("a", { class: "link", href: "#/engines" }, "Open Sentinel ▸")));
}

/** The decisions that are recorded today: the autopilot's target decisions, including the refusals and the rule that refused. */
export function decisionsList(b: Brain, a: Autopilot | null): HTMLElement {
  const d = b.ledger.target_decisions; const verdicts = a?.verdicts ?? [];
  return h("div", {},
    h("dl", { class: "bn-dl bn-dl-wide" }, h("dt", {}, "target decisions recorded"), h("dd", {}, d.recorded ? String(d.approved + d.refused) : "not recorded"),
      h("dt", {}, "approved (investigated)"), h("dd", {}, String(d.approved)), h("dt", {}, "refused (not investigated, with the rule)"), h("dd", {}, String(d.refused)),
      h("dt", {}, "predictions recorded before an outcome"), h("dd", {}, String(b.ledger.predictions_recorded)),
      h("dt", {}, "per-lead action decisions (which engine, what was skipped, why it stopped)"), h("dd", {}, "not recorded")),
    verdicts.length ? h("ul", { class: "bn-items" }, ...verdicts.slice(0, 12).map((v) => { const body = [
        h("span", { class: `bn-out tone-${v.verdict === "pass" ? "green" : "grey"}` }, v.verdict === "pass" ? "investigate" : "skip"),
        h("span", { class: "bn-text" }, `${v.project_name} · ${v.repository}`),
        h("span", { class: "bn-meta" }, `${v.verdict === "pass" ? `run ${v.run_status ?? "approved"}` : v.failed.map(ruleText).join(", ")} · score ${v.research_score.toFixed(1)} · ${exactTime(v.evaluated_at)}`)];
        return h("li", {}, v.run_id ? h("a", { href: `#/mission/run/${v.run_id}` }, ...body) : h("div", {}, ...body)); })) : null,
    h("p", { class: "small muted" }, b.ledger.note));
}

export function brainBody(b: Brain, selected: StageKey | null, extra: { engines: EngineEvaluation | null; autopilot: Autopilot | null } = { engines: null, autopilot: null }, animate?: boolean): HTMLElement {
  const sel = b.stages.find((x) => x.key === selected) ?? null; const fired = b.stages.reduce((a, st) => a + st.fired_24h, 0);
  const section = (title: string, ...body: Array<Node | null>) => h("section", { class: "bn-section" }, h("h2", {}, title), ...body);
  return h("div", { class: "bn" },
    fiveAnswers(b),
    h("div", { class: "bn-stage" },
      h("div", { class: "bn-loop-wrap" }, loopDiagram(b, selected, animate),
        h("p", { class: "bn-legend" }, fired ? `Each moving pulse is a record written in the last ${b.window_hours} hours (${fired} in total; at most 6 are drawn per connection).` : `Nothing was recorded in the last ${b.window_hours} hours, so nothing moves.`,
          " A dark neuron has no records. Lit is not the same as right: see each stage's quality line.")),
      h("div", { class: "bn-cards" }, ...b.stages.map((st) => stageCard(st, st.key === selected)))),
    sel ? stageDetail(sel) : h("p", { class: "bn-hint" }, "Tap a stage to see its actual records."),
    section("Progress · are more leads surviving, and is experience accumulating?", progressTable(b)),
    section("Where leads come from", sourcesTable(b)),
    section("Decisions and non-actions", decisionsList(b, extra.autopilot)),
    section("Engines and services · from Sentinel", enginesSummary(extra.engines)),
    section("Learning", h("dl", { class: "bn-dl bn-dl-wide" },
      h("dt", {}, "experience records"), h("dd", {}, String(b.summary.learned.lessons)), h("dt", {}, "Security Knowledge Library"), h("dd", {}, "not built"),
      h("dt", {}, "calibration baseline"), h("dd", {}, "none"), h("dt", {}, "learned models in use"), h("dd", {}, "0"), h("dt", {}, "candidate improvements under evaluation"), h("dd", {}, "0")),
      h("p", { class: "small muted" }, "No learned attention, routing or stopping policy is in use, and none is added until calibration has a defensible baseline. Nothing on this page submits a report or changes a policy.")));
}

export function renderBrain(ctx: Ctx, stage?: string): HTMLElement {
  const selected = (["lead", "challenge", "reproduction", "adjudication", "experience"] as const).find((k) => k === stage) ?? null;
  const quiet = <T,>(p: Promise<T>): Promise<T | null> => p.then((v) => v, () => null);
  const live = livePanel(async () => {
    const [b, engines, autopilot] = await Promise.all([ctx.api.get<unknown>("/v1/brain"), quiet(ctx.api.get<EngineEvaluation>("/v1/engine/evaluation")), quiet(ctx.api.get<unknown>("/v1/autopilot"))]);
    if (!isBrain(b)) throw new Error("the server returned no brain record");
    return { b, engines: engines && Array.isArray(engines.components) ? engines : null, autopilot: isAutopilot(autopilot) ? autopilot : null };
  }, (d) => brainBody(d.b, selected, { engines: d.engines, autopilot: d.autopilot }), { generatedAt: (d) => d.b.generated_at, intervalMs: 30_000 });
  return h("div", { class: "view" }, h("div", { class: "view-head" }, h("h1", {}, "AgentSmith Brain"),
    h("p", { class: "muted small" }, "TRUTH LOOP · LIVE STATUS · lead → challenge → reproduction → adjudication → experience. Counts of stored records only; no score, no simulation.")), live);
}
