import { h, type Child } from "./dom.js";
import { badge, chip, empty, kv, loadInto, mono, panel } from "./components.js";
import { exactTime, plural, relativeTime, shortHash } from "./format.js";
import { link } from "./router.js";
import type { Ctx } from "./ctx.js";
import type { EngineEvaluation, EvalComponent, EvalMachine, EvalMeasurement, EvalMetricDef } from "./types.js";
import { type Word, word } from "./vocab.js";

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

export function renderEngineOverview(e: EngineEvaluation): HTMLElement {
  return h("div", { class: "eval" },
    h("p", { class: "callout" }, "Read-only. Engine values come from committed evaluation records (each with its file, pointer and hash); machine state comes from this database. There is no overall score. Sentinel (I8) is not built, and this page supervises, recalibrates and promotes nothing."),
    h("p", { class: "eval-summary" }, summaryLine(e), " ", h("span", { class: "muted small" }, `Generated ${exactTime(e.generated_at)}.`)),
    questionsPanel(e),
    panel("Machines", [h("div", { class: "eval-grid" }, ...e.machines.map(machineCard))]),
    panel("Engines and AI components", [h("div", { class: "eval-grid" }, ...e.components.map(componentCard))]),
    comparisonPanel(e),
    definitionsPanel(e));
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
  loadInto(body, () => ctx.api.get<EngineEvaluation>("/v1/engine/evaluation"), (e) => (id ? renderEngineDetail(e, id) : renderEngineOverview(e)));
  return h("div", { class: "view" }, h("div", { class: "view-head" }, h("h1", {}, "Engine Evaluation"),
    h("p", { class: "muted" }, "Engine Control Room: how each engine and AI component performs, from evidence only.")), body);
}
