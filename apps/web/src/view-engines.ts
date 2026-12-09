import { blurb } from "./plain.js";
import { h, type Child } from "./dom.js";
import { backToEngine, badge, chip, empty, kv, mono, panel } from "./components.js";
import { liveInto } from "./live.js";
import { exactTime, plural, relativeTime, shortHash } from "./format.js";
import { link } from "./router.js";
import type { Ctx } from "./ctx.js";
import type { EngineEvaluation, EvalBreakdown, EvalComponent, EvalMachine, EvalMeasurement, EvalMetricDef } from "./types.js";
import { type Word, word } from "./vocab.js";
import { evidenceRequired, libraryLoadError, loadLibrary, whoCatchesWhat, type LibraryLoad } from "./view-library.js";

/**
 * Engine Control Room (Engine Evaluation): read-only. Every value comes from GET /v1/engine/evaluation, which takes engine
 * performance from the committed evidence registry and machine state from the database. Rules: no overall score; nothing measured
 * is "Not measured", never 0; an insufficient value is greyed with the missing conditions; a band appears only where
 * sentinel-plan §6 defines a threshold. This page supervises, recalibrates and promotes nothing.
 */

export const BAND: Record<string, Word> = {
  excellent: { label: "Excellent (meets gate)", tone: "green", hint: "Meets a threshold defined in sentinel-plan §6." },
  good: { label: "Good / acceptable", tone: "cyan", hint: "" },
  needs_improvement: { label: "Needs improvement", tone: "amber", hint: "" },
  poor: { label: "Poor / failing", tone: "red", hint: "Fails a zero-tolerance gate; no sample size is needed for a failure (§6.4)." },
  no_verdict: { label: "Not enough evidence", tone: "grey", hint: "SUFF-1 fails: no verdict is given (§6.2)." },
  no_threshold: { label: "No approved threshold", tone: "grey", hint: "sentinel-plan §6 defines no band for this metric; none is invented." },
  not_measured: { label: "Not measured", tone: "grey", hint: "No record measures this." },
  not_applicable: { label: "Not applicable", tone: "grey", hint: "The metric does not apply to this kind of engine (§6.1)." },
};
export const LABEL: Record<string, Word> = {
  PROVEN: { label: "PROVEN", tone: "green", hint: "Computed mechanically from stored records on the named set; claims only that set." },
  ESTIMATE: { label: "ESTIMATE", tone: "amber", hint: "Generalised, worker-reported or unadjudicated." },
  INSUFFICIENT: { label: "INSUFFICIENT", tone: "grey", hint: "Fails SUFF-1: not enough evidence." },
  "NOT MEASURABLE": { label: "NOT MEASURABLE", tone: "grey", hint: "Denominator or ground truth not recorded." },
};
export const INTEGRATION: Record<string, Word> = {
  integrated: { label: "Integrated", tone: "green", hint: "Runs as a step of the research workflow." },
  optional_stage: { label: "Optional stage", tone: "cyan", hint: "Integrated, off unless enabled by approval and pinned tools." },
  restricted_target: { label: "One approved target only", tone: "amber", hint: "" },
  attended_only: { label: "Attended only", tone: "amber", hint: "Operator-run; not in the unattended research workflow." },
  development_only: { label: "Development only", tone: "amber", hint: "" },
  comparator: { label: "Comparison arm", tone: "violet", hint: "A frozen comparator, not a production engine." },
  not_measured_as_system: { label: "Never measured", tone: "grey", hint: "" },
  not_an_engine: { label: "Not operational as an engine", tone: "red", hint: "" },
};
export const MACHINE_STATE: Record<string, Word> = {
  running: { label: "Running", tone: "green", hint: "" },
  running_database_unreachable: { label: "Running, database unreachable", tone: "red", hint: "" },
  succeeded: { label: "Last run succeeded", tone: "green", hint: "" },
  partial: { label: "Last run partial", tone: "amber", hint: "" },
  failed: { label: "Last run failed", tone: "red", hint: "" },
  running_now: { label: "Collecting", tone: "cyan", hint: "" },
  no_runs_recorded: { label: "No runs recorded", tone: "grey", hint: "" },
  unknown: { label: "Unknown", tone: "grey", hint: "Not readable from this database." },
  not_activated: { label: "Not activated", tone: "grey", hint: "Owner activation not given." },
  endpoint_enabled: { label: "Worker endpoint enabled", tone: "amber", hint: "" },
  not_built: { label: "Not built", tone: "grey", hint: "Design only (I8)." },
};

export const pct = (x: number): string => `${(x * 100).toFixed(1)}%`;

/** "12 / 38 = 31.6% (95% CI 17.5–48.7%)". The interval is the two-sided Clopper–Pearson one the server computed. */
export function valueText(m: EvalMeasurement): string {
  return `${m.numerator} / ${m.denominator} = ${pct(m.value)} (95% CI ${pct(m.interval95.lower)}–${pct(m.interval95.upper)})`;
}

const metricLabel = (defs: EvalMetricDef[], id: string) => defs.find((d) => d.id === id)?.label ?? id;
const arrow = (d: EvalMetricDef | undefined) => (d ? (d.direction === "up" ? "↑ higher is better" : "↓ lower is better") : "");

export function gateText(d: EvalMetricDef): string {
  if (d.gate === "zero") return `Gate: exactly 0 (zero tolerance; ${d.gateSource})`;
  if (d.gate === "one_if_deterministic") return `Gate: exactly 1 for deterministic engines (${d.gateSource}); undefined for others`;
  return "Threshold: undefined (sentinel-plan §6 defines none)";
}

function provenance(m: EvalMeasurement): HTMLElement {
  return h("details", { class: "eval-prov" }, h("summary", {}, "Source and evidence"),
    kv([
      ["Set", `${m.set.description} (${m.set.id})`],
      ["Engine version", m.engine_version],
      ["Recorded", m.recorded_on],
      ["Source", mono(m.source.path)],
      ["Pointer", mono(m.source.pointer)],
      ["sha256", h("span", { title: m.source.sha256 }, mono(shortHash(m.source.sha256, 16)))],
      ["Exposure", `${m.exposure.replace("_", " ")}: ${m.exposure_evidence}`],
      ["Basis", m.basis === "verified" ? "verified (recomputed from the stored record)" : m.basis],
      ["Clusters", m.clusters === null ? "not recorded" : String(m.clusters)],
      ["Verification", "value recomputed by the registry generator; the registry test fails if the file or value changes"],
      ...(m.note ? [["Note", m.note] as [string, Child]] : []),
    ]));
}

export function measurementView(m: EvalMeasurement): HTMLElement {
  const insufficient = m.label === "INSUFFICIENT";
  return h("div", { class: `eval-m${insufficient ? " is-insufficient" : ""}` },
    h("div", { class: "eval-m-head" }, h("strong", {}, m.set.id), " ", badge(word(LABEL, m.label)), " ", badge(word(BAND, m.band))),
    h("div", { class: "eval-m-value" }, valueText(m)),
    m.progress !== null ? h("div", { class: "progress", role: "img", "aria-label": `${m.progress}% of the defined target` },
      h("div", { class: "progress-fill", style: `width:${m.progress}%` }), h("span", { class: "progress-text" }, `${m.progress}% of the defined target`)) : null,
    h("p", { class: "small muted" }, insufficient ? `Not enough evidence: ${m.sufficiency.missing.join("; ")}` : m.band_reason),
    insufficient && m.band === "poor" ? h("p", { class: "small" }, m.band_reason) : null,
    h("p", { class: "small muted" }, `${m.engine_version} · recorded ${m.recorded_on}`),
    provenance(m));
}

function metricRows(c: EvalComponent, defs: EvalMetricDef[], historyOnly = false): HTMLElement {
  return h("div", { class: "eval-metrics" }, ...c.metrics.filter((r) => !historyOnly || r.status === "measured").map((r) => {
    const d = defs.find((x) => x.id === r.metric);
    return h("section", { class: "eval-metric" },
      h("h3", {}, metricLabel(defs, r.metric), " ", h("small", { class: "muted" }, arrow(d))),
      d ? h("p", { class: "small muted" }, d.definition, ". ", gateText(d)) : null,
      r.status === "not_applicable" ? badge(word(BAND, "not_applicable"))
        : r.status === "not_measured" ? h("div", {}, badge(word(BAND, "not_measured")), h("span", { class: "small muted" }, " No record measures this for this engine."))
          : h("div", { class: "eval-m-list" }, ...r.measurements.map(measurementView)));
  }));
}

function activityLine(c: EvalComponent): Child {
  const a = c.activity_in_this_database;
  if (a === null) return "Activity in this database: not readable";
  if (a.length === 0) return `Activity in this database: no ${c.component.stepKeys.length ? c.component.stepKeys.join(" / ") : ""} steps recorded`.replace("no  steps", "no steps");
  return `Activity in this database: ${a.map((x) => `${x.step_key} ${x.status} ${x.steps}${x.last_at ? ` (last ${relativeTime(x.last_at)})` : ""}`).join(", ")}`;
}

function componentCard(c: EvalComponent): HTMLElement {
  const measuredRows = c.metrics.filter((r) => r.status === "measured").length;
  const applicable = c.metrics.filter((r) => r.applicable).length;
  return h("a", { class: "eval-card", href: link("engines", c.component.id) },
    h("div", { class: "eval-card-head" }, h("strong", {}, c.component.name), badge(word(INTEGRATION, c.component.integration))),
    h("p", { class: "small" }, c.component.status),
    h("p", { class: "small muted" }, `${measuredRows} of ${applicable} applicable metrics have any measurement · ${plural(c.measured, "measurement")}`),
    h("p", { class: "small muted" }, activityLine(c)));
}

function machineCard(m: EvalMachine): HTMLElement {
  const rows: Array<[string, Child]> = [];
  if (m.build) rows.push(["Build", m.build.commit ? `${shortHash(m.build.commit, 7)} · ${m.build.built_at ?? "build time unknown"}` : "not identified"]);
  if (m.last_run !== undefined) rows.push(["Last run", m.last_run ? `${m.last_run.status} · started ${exactTime(m.last_run.started_at)} (${relativeTime(m.last_run.started_at)}) · ${m.last_run.trigger} by ${m.last_run.started_by}` : "none recorded"]);
  if (m.last_24h) rows.push(["Last 24 h", `${m.last_24h.runs} runs, ${m.last_24h.succeeded} succeeded, ${m.last_24h.by_watchdog} started by the watchdog`]);
  if (m.connected_sessions !== undefined) rows.push(["Worker sessions", m.connected_sessions === null ? "not readable" : String(m.connected_sessions)]);
  if (m.detail) rows.push(["Detail", m.detail]);
  rows.push(["Source", m.source]);
  return h("div", { class: "eval-machine" }, h("div", { class: "eval-card-head" }, h("strong", {}, m.name), badge(word(MACHINE_STATE, m.state))), kv(rows));
}

function questionsPanel(e: EngineEvaluation): HTMLElement {
  return panel("The five evaluation questions", [h("ol", { class: "eval-questions" }, ...e.questions.map((q) => h("li", {},
    h("div", { class: "eval-card-head" }, h("strong", {}, q.question), q.answerable ? chip("Answerable", "green") : chip("No verdict yet", "grey")),
    h("p", {}, q.answer),
    h("ul", { class: "small muted" }, ...q.reasons.map((r) => h("li", {}, r))),
    h("p", { class: "small" }, "Needs: ", q.needs))))]);
}

function comparisonPanel(e: EngineEvaluation): HTMLElement {
  if (e.comparisons.length === 0) return panel("Engines side by side", [empty("No shared measurements", "No two engines are measured on the same metric and the same set.")]);
  return panel("Engines side by side (same metric, same set only)", [
    h("p", { class: "small muted" }, "No overall score is computed. A difference is claimed only by the paired test of sentinel-plan §6.3 with SUFF-1 on both arms; greyed rows give no verdict."),
    ...e.comparisons.map((c) => h("div", { class: "eval-cmp" },
      h("h3", {}, metricLabel(e.metrics, c.metric), " · ", c.set, " ", h("small", { class: "muted" }, c.set_description)),
      h("div", { class: "table-wrap" }, h("table", { class: "table" },
        h("thead", {}, h("tr", {}, h("th", {}, "Engine"), h("th", {}, "Version"), h("th", {}, "Value (95% CI)"), h("th", {}, "Label"), h("th", {}, "Band"))),
        h("tbody", {}, ...c.rows.map((m) => h("tr", { class: m.label === "INSUFFICIENT" ? "is-insufficient" : null },
          h("td", {}, e.components.find((x) => x.component.id === m.component)?.component.name ?? m.component), h("td", { class: "small" }, m.engine_version),
          h("td", {}, valueText(m)), h("td", {}, badge(word(LABEL, m.label))), h("td", {}, badge(word(BAND, m.band)))))))))),
  ]);
}

function definitionsPanel(e: EngineEvaluation): HTMLElement {
  return panel("Metric definitions and thresholds", [
    h("p", { class: "small muted" }, `From ${e.thresholds_source}. Volume is never a metric.`),
    h("div", { class: "table-wrap" }, h("table", { class: "table" },
      h("thead", {}, h("tr", {}, h("th", {}, "Metric"), h("th", {}, "Definition"), h("th", {}, "Direction"), h("th", {}, "Threshold"))),
      h("tbody", {}, ...e.metrics.map((d) => h("tr", {}, h("td", {}, mono(d.id)), h("td", { class: "small" }, d.definition), h("td", {}, d.direction === "up" ? "↑" : "↓"), h("td", { class: "small" }, gateText(d))))))),
  ]);
}

export function summaryLine(e: EngineEvaluation): string {
  const all = e.components.flatMap((c) => c.metrics.flatMap((r) => r.measurements));
  const sufficient = all.filter((m) => m.label !== "INSUFFICIENT").length;
  const gateFailures = all.filter((m) => m.band === "poor").length;
  return `${plural(all.length, "measurement")} from ${plural(e.registry.sources.length, "record")}; ${sufficient} sufficient for a verdict; ${plural(gateFailures, "gate failure")}.`;
}

// ---------------- Sentinel: engine cards, calibration, class comparison ----------------
const NS = "http://www.w3.org/2000/svg";
// "style" goes through CSSOM (allowed by the hub's CSP: style-src 'self'); a style attribute would be blocked
const sv = (tag: string, attrs: Record<string, string | number>, ...kids: Array<SVGElement | string>) => { const e = document.createElementNS(NS, tag) as SVGElement; for (const [k, v] of Object.entries(attrs)) { if (k === "style") e.style.cssText = String(v); else e.setAttribute(k, String(v)); } for (const k of kids) e.append(k); return e; };
const svt = (x: number, y: number, text: string, attrs: Record<string, string | number> = {}) => sv("text", { x, y, "font-size": 9, fill: "#7484bb", "text-anchor": "middle", ...attrs }, text);

/**
 * The card leads with the engine's current version (named in the catalogue, else the most recent record's): per metric, that version's
 * measurement with the largest sample; a metric that version lacks falls back to the largest sample of any version. Every other measurement (older candidates, other sets) stays on the history page.
 */
export function headline(c: EvalComponent): EvalMeasurement[] {
  const all = c.metrics.flatMap((r) => r.measurements);
  // the catalogue names the current version where an engine has several candidates; otherwise the most recent record's version
  const newest = c.component.currentVersion ?? [...all].sort((a, b) => b.recorded_on.localeCompare(a.recorded_on) || b.engine_version.localeCompare(a.engine_version))[0]?.engine_version;
  return c.metrics.filter((r) => r.status === "measured").map((r) => {
    const own = r.measurements.filter((m) => m.engine_version === newest); const pool = own.length ? own : r.measurements;
    return [...pool].sort((a, b) => b.denominator - a.denominator || b.recorded_on.localeCompare(a.recorded_on))[0]!;
  });
}

/** Best and worst results: the engine's own parts (classes or rules) sorted by value; no threshold decides what is good. */
export function bestWorst(e: EngineEvaluation, id: string, defs: EvalMetricDef[]): { best: string[]; worst: string[] } {
  const parts = (e.breakdowns ?? []).filter((b) => b.component === id && b.kind !== "calibration").flatMap((b) => b.items.filter((i) => i.denominator > 0).map((i) => ({ label: `${i.key} ${i.numerator}/${i.denominator}`, v: i.numerator / i.denominator, fail: false })));
  const list = parts.length ? parts : headline(e.components.find((c) => c.component.id === id)!).map((m) => {
    const d = defs.find((x) => x.id === m.metric); const good = d?.direction === "down" ? 1 - m.value : m.value;
    return { label: `${d?.label ?? m.metric} ${m.numerator}/${m.denominator}${m.band === "poor" ? " (gate failed)" : ""}`, v: good, fail: m.band === "poor" }; });
  // a failed gate is never a best result, and is always listed first among the worst
  const sorted = [...list].sort((x, y) => Number(x.fail) - Number(y.fail) || y.v - x.v);
  const n = Math.min(3, Math.ceil(sorted.length / 2));
  const best = sorted.filter((x) => !x.fail).slice(0, n);
  const worst = [...sorted.filter((x) => x.fail), ...sorted.filter((x) => !x.fail).reverse()].filter((x) => !best.includes(x)).slice(0, Math.max(n, sorted.filter((x) => x.fail).length));
  return { best: best.map((x) => x.label), worst: worst.map((x) => x.label) };
}

function metricBar(m: EvalMeasurement, d: EvalMetricDef | undefined): HTMLElement {
  const pctv = m.value * 100; const fail = m.band === "poor";
  const colour = fail ? "var(--red)" : d?.direction === "down" ? "var(--amber)" : "var(--accent)";
  return h("div", { class: `sn-m${m.label === "INSUFFICIENT" ? " ins" : ""}${fail ? " fail" : ""}` },
    h("span", { class: "lbl" }, d?.label ?? m.metric, " ", h("small", {}, d?.direction === "down" ? "↓" : "↑")),
    h("span", { class: "val" }, `${pctv.toFixed(pctv > 0 && pctv < 10 ? 1 : 0)}%`, h("small", {}, fail ? " · GATE FAILED" : m.label === "INSUFFICIENT" ? " · INSUFFICIENT" : ` · ${m.label}`)),
    h("span", { class: "bar" }, h("i", { style: `width:${Math.max(pctv, .8)}%;background:${colour}` })),
    h("span", { class: "n" }, `${m.numerator} / ${m.denominator} · ${m.set.id} · ${m.exposure.replace("_", " ")}`));
}

export function engineCard(e: EngineEvaluation, c: EvalComponent): HTMLElement {
  const heads = headline(c); const notMeasured = c.metrics.filter((r) => r.status === "not_measured").map((r) => e.metrics.find((d) => d.id === r.metric)?.label ?? r.metric);
  const bw = bestWorst(e, c.component.id, e.metrics);
  return h("div", { class: "sn-card" },
    h("div", { class: "sn-top" }, h("div", {}, h("div", { class: "sn-name" }, c.component.name.toUpperCase()), h("div", { class: "sn-ver" }, heads[0]?.engine_version ?? c.component.identities.join(" · "))),
      h("div", {}, badge(word(INTEGRATION, c.component.integration)), c.component.deterministic ? chip("deterministic", "cyan") : null)),
    h("p", { class: "small muted" }, c.component.status),
    h("div", { class: "sn-cols" },
      h("div", {}, h("h3", {}, "CONFIGURATION"), h("dl", { class: "sn-dl" }, ...(c.component.config ?? []).flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)]))),
      h("div", {}, h("h3", {}, "EFFECTIVENESS"), heads.length ? h("div", {}, ...heads.map((m) => metricBar(m, e.metrics.find((d) => d.id === m.metric))))
        : h("p", { class: "muted small" }, c.component.integration === "not_an_engine" ? "Not operational as an engine." : "No committed record measures this engine yet."),
        notMeasured.length ? h("p", { class: "muted small" }, `Not measured: ${notMeasured.join(", ")}.`) : null)),
    h("div", { class: "sn-lines" },
      h("div", { class: "good" }, h("span", {}, "BEST RESULTS"), h("span", {}, bw.best.length ? bw.best.join(" · ") : "—")),
      h("div", { class: "weak" }, h("span", {}, "WORST RESULTS"), h("span", {}, bw.worst.length ? bw.worst.join(" · ") : "—")),
      h("div", { class: "next" }, h("span", {}, "IMPROVE NEXT"), h("span", {}, c.component.improve ?? "—"))),
    h("p", { class: "sn-src" }, `sources: ${[...new Set(heads.map((m) => m.source.path))].join(" · ") || c.component.evidence} · `, h("a", { href: `#/engines/${c.component.id}` }, "history ▸")));
}

export function calibrationChart(e: EngineEvaluation): SVGElement {
  const svg = sv("svg", { viewBox: "0 0 400 250", role: "img", "aria-label": "Calibration by stated confidence" });
  const X0 = 34, Y0 = 18, H = 160, W = 356;
  for (const v of [0, 25, 50, 75, 100]) { const y = Y0 + H - H * v / 100; svg.append(sv("line", { x1: X0, x2: X0 + W, y1: y, y2: y, stroke: "#1e2a5c" }), svt(X0 - 6, y + 3, `${v}%`, { "text-anchor": "end", "font-size": 8 })); }
  const cal = (e.breakdowns ?? []).filter((b) => b.kind === "calibration");
  const groups = [...cal.map((b) => ({ name: (e.components.find((c) => c.component.id === b.component)?.component.name ?? b.component).toUpperCase(), b })),
    ...["structural", "slither", "claude"].filter((id) => !cal.some((b) => b.component === id)).map((id) => ({ name: (e.components.find((c) => c.component.id === id)?.component.name ?? id).split(" ")[0]!.toUpperCase(), b: null as EvalBreakdown | null }))].slice(0, 4);
  const gw = W / groups.length;
  groups.forEach((g, gi) => { const gx = X0 + gi * gw; const bw = (gw - 22) / 3;
    ["LOW", "MED", "HIGH"].forEach((lvl, i) => { const x = gx + 11 + i * bw; const it = g.b?.items[i];
      const ideal = [25, 50, 80][i]!; svg.append(sv("rect", { x: x + 2, y: Y0 + H - H * ideal / 100, width: bw - 4, height: H * ideal / 100, fill: "rgba(255,255,255,.04)", stroke: "#7484bb", "stroke-dasharray": "3 3", "stroke-width": .8 }));
      if (it && it.denominator > 0) { const v = it.numerator / it.denominator * 100; const hh = Math.max(2, H * v / 100);
        svg.append(sv("rect", { x: x + 4, y: Y0 + H - hh, width: bw - 8, height: hh, rx: 2, fill: "#3ad6f0", opacity: .6, class: "sn-gy", style: `animation-delay:${.15 * i}s` }), svt(x + bw / 2, Y0 + H - hh - 5, `${it.numerator}/${it.denominator}`, { fill: "#d6e6ff", "font-size": 8.5 })); }
      else svg.append(sv("rect", { x: x + 4, y: Y0 + H - 6, width: bw - 8, height: 6, rx: 2, fill: "#1a2459" }));
      svg.append(svt(x + bw / 2, Y0 + H + 12, lvl, { "font-size": 7.5 })); });
    const n = g.b ? g.b.items.reduce((a, i) => a + i.denominator, 0) : 0;
    svg.append(svt(gx + gw / 2, Y0 + H + 28, g.name.slice(0, 14), { fill: g.b ? "#d6e6ff" : "#46538a", "font-size": 8.5 }),
      svt(gx + gw / 2, Y0 + H + 40, g.b ? `INSUFFICIENT · n=${n}` : "not measurable", { fill: g.b ? "#ffad3a" : "#46538a", "font-size": 7.5 })); });
  return svg;
}

export function classChart(e: EngineEvaluation): SVGElement | null {
  const s = (e.breakdowns ?? []).find((b) => b.kind === "per_class" && b.component === "structural"); const base = (e.breakdowns ?? []).find((b) => b.kind === "per_class" && b.component === "baseline");
  if (!s) return null;
  const X0 = 104, W = 250, RH = 36, Y0 = 14; const svg = sv("svg", { viewBox: `0 0 400 ${Y0 + s.items.length * RH + 24}`, role: "img", "aria-label": "Recall by class, structural vs baseline" });
  for (const v of [0, 50, 100]) { const x = X0 + W * v / 100; svg.append(sv("line", { x1: x, x2: x, y1: Y0 - 4, y2: Y0 + s.items.length * RH, stroke: "#1e2a5c" }), svt(x, Y0 + s.items.length * RH + 12, `${v}%`, { "font-size": 8 })); }
  s.items.forEach((it, i) => { const y = Y0 + i * RH; svg.append(svt(X0 - 8, y + 15, it.key, { "text-anchor": "end", fill: "#d6e6ff", "font-size": 9.5 }));
    const b = base?.items.find((x) => x.key === it.key);
    ([[it, "#3ad6f0", 0], [b, "#9a88ff", 13]] as const).forEach(([v, c, dy], k) => { if (!v || !v.denominator) return; const w = Math.max(2, W * v.numerator / v.denominator);
      svg.append(sv("rect", { x: X0, y: y + 4 + dy, width: w, height: 10, rx: 3, fill: c, opacity: .8, class: "sn-gx", style: `animation-delay:${.08 * i + .1 * k}s` }),
        svt(X0 + w + 5, y + 13 + dy, `${v.numerator}/${v.denominator}`, { "text-anchor": "start", fill: c, "font-size": 8.5 })); }); });
  return svg;
}

export function renderEngineOverview(e: EngineEvaluation, initial = "structural", library?: LibraryLoad, onShow?: (id: string) => void): HTMLElement {
  const shown = e.components;
  const card = h("div", {}); const tabs = h("div", { class: "sn-tabs", role: "tablist" });
  const show = (id: string) => { const c = shown.find((x) => x.component.id === id) ?? shown[0]!; card.replaceChildren(engineCard(e, c)); onShow?.(c.component.id);
    for (const b of tabs.children) b.classList.toggle("on", (b as HTMLElement).dataset.id === c.component.id); };
  for (const c of shown) { const b = h("button", { type: "button", role: "tab", "data-id": c.component.id }, c.component.name.replace(/ \(.*\)$/, "").toUpperCase()); b.addEventListener("click", () => show(c.component.id)); tabs.append(b); }
  show(initial);
  const cls = classChart(e); const base = (e.breakdowns ?? []).find((b) => b.kind === "per_class" && b.component === "structural");
  return h("div", { class: "eval sn" },
    h("p", { class: "sn-sub" }, `Evidence only · ${summaryLine(e)} · no overall score · greyed = not enough evidence for a verdict`),
    ...(library ? library.ok ? [whoCatchesWhat(library.library), evidenceRequired(library.library)] : [libraryLoadError(library)] : []),
    h("h2", { class: "sn-h" }, "Engines · measured on the evidence registry"),
    tabs, card,
    h("h2", { class: "sn-h" }, "Calibration · does stated confidence match reality?"),
    h("div", { class: "sn-chart" }, h("p", {}, "For each engine, the share of its findings a check supported, grouped by the confidence the engine gave them. A well-calibrated engine's bars rise from low to high (dashed outline). Only engines that record a confidence next to an outcome can be measured; the rest wait for heldout5."),
      calibrationChart(e), h("div", { class: "sn-legend" }, h("span", {}, h("i", { style: "background:#3ad6f0" }), "observed: supported by a check"), h("span", {}, h("i", { class: "dash" }), "well calibrated: rises with confidence"), h("span", {}, h("i", { style: "background:#1a2459" }), "not measurable"))),
    cls ? h("h2", { class: "sn-h" }, `Structural vs baseline · recall by class (${base?.set.id ?? ""})`) : null,
    cls ? h("div", { class: "sn-chart" }, h("p", {}, `${base?.note ?? ""}. These show strengths and weaknesses, not proven rates.`), cls,
      h("div", { class: "sn-legend" }, h("span", {}, h("i", { style: "background:#3ad6f0" }), "structural"), h("span", {}, h("i", { style: "background:#9a88ff" }), "baseline prototype"))) : null,
    h("details", { class: "sn-more" }, h("summary", {}, "The five evaluation questions, machines and metric definitions"), questionsPanel(e), panel("Machines", [h("div", { class: "eval-grid" }, ...e.machines.map(machineCard))]), comparisonPanel(e), definitionsPanel(e)));
}

export function renderEngineDetail(e: EngineEvaluation, id: string): HTMLElement {
  const c = e.components.find((x) => x.component.id === id);
  if (!c) return empty("Unknown engine", `No engine or component has the id ${id}.`);
  const history = c.metrics.flatMap((r) => r.measurements).sort((a, b) => a.recorded_on.localeCompare(b.recorded_on) || a.engine_version.localeCompare(b.engine_version));
  return h("div", { class: "eval" },
    h("p", {}, h("a", { href: link("engines") }, "← All engines")),
    panel(c.component.name, [
      h("p", {}, badge(word(INTEGRATION, c.component.integration)), " ", c.component.status),
      kv([["Kinds", c.component.kinds.join(", ")], ["Deterministic", c.component.deterministic ? "yes" : "no"], ["Identities in records", c.component.identities.length ? c.component.identities.join(", ") : "none"],
        ["Evidence for this status", mono(c.component.evidence)], ["Activity", activityLine(c)]]),
    ]),
    panel("Metrics", [metricRows(c, e.metrics)]),
    panel("History (every recorded measurement, oldest first)", [history.length === 0 ? empty("No measurements", "No committed record measures this engine.")
      : h("div", { class: "table-wrap" }, h("table", { class: "table" },
        h("thead", {}, h("tr", {}, h("th", {}, "Recorded"), h("th", {}, "Version"), h("th", {}, "Metric"), h("th", {}, "Set"), h("th", {}, "Value (95% CI)"), h("th", {}, "Label"))),
        h("tbody", {}, ...history.map((m) => h("tr", { class: m.label === "INSUFFICIENT" ? "is-insufficient" : null },
          h("td", {}, m.recorded_on), h("td", { class: "small" }, m.engine_version), h("td", {}, metricLabel(e.metrics, m.metric)), h("td", {}, m.set.id), h("td", {}, valueText(m)), h("td", {}, badge(word(LABEL, m.label))))))))]));
}

export function renderEngines(ctx: Ctx, id?: string): HTMLElement {
  const body = h("div", {});
  let selected = "structural"; // the engine tab the user picked survives each 15 s refresh
  liveInto(body, async () => {
    const [e, library] = await Promise.all([ctx.api.get<EngineEvaluation>("/v1/engine/evaluation"), id ? Promise.resolve(undefined) : loadLibrary(() => ctx.api.get<unknown>("/v1/brain/library"))]);
    return { e, library };
  }, ({ e, library }) => (id ? renderEngineDetail(e, id) : renderEngineOverview(e, selected, library, (s) => { selected = s; })), { generatedAt: ({ e }) => (e as { generated_at?: string }).generated_at ?? null });
  return h("div", { class: "view" }, backToEngine(), h("div", { class: "view-head" }, h("h1", {}, "Full measurements"),
    blurb("engines"), h("p", { class: "small callout" }, h("strong", {}, "Not the independent checker. "), "The checker that decides whether an engine change counts as proven is a separate piece of code. Known limit (audit 5 Dec 2026, not live): nothing runs it automatically yet; see ", h("a", { href: "#/engine" }, "Engine"), ".")), body);
}
