import { h } from "./dom.js";
import { ident, live, N, nodes, num, R, recText, srcText, type Rich, type Source } from "./num.js";

/**
 * "Readiness to go live" (GET /v1/brain/readiness): the bar near the top of the brain page. It is computed from the eight named
 * gates in eval/loop/readiness-gates.json, each read from a committed file at a named commit, never set by hand. "Threshold not
 * set" never counts as pass. Plain HTML and CSS, no animation library: it must work on a phone and in the Samsung TV browser.
 */
export type GateStatus = "pass" | "fail" | "in progress" | "threshold not set";
export interface ReadinessGate {
  id: string; label: string; version: number; status: GateStatus; live: string; note?: string;
  source: Array<{ path: string; commit: string | null; sha256: string }>;
  thresholds: Array<{ rule: string; set_by: string | null; holds: boolean | null; reading: string }>;
}
export interface Readiness { schema: string; passed: number; total: number; rule: string; gates: ReadinessGate[]; defs: { path: string; commit: string | null }; generated_at?: string | null; library_detection?: LibraryDetection }
/** apps/api/src/brain/readiness.ts LibraryDetection: eval/brief/B5/honest-matrix.json at its commit */
export interface LibraryDetection {
  source: { path: string; commit: string | null; sha256: string };
  hit: number; file: number; of: number; line_window: number;
  labelled_by_source: Record<string, number>;
  library: { entries: number; without_code: Record<string, number> } | null;
  by_class: Array<{ class: string; hit: number; of: number }>;
  engines: Array<{ engine: "structural" | "slither" | "union"; scored: number; file: number; line_strict: number; line_strict_strict_class: number }>;
  missed: { total: number; by_reason: Array<{ reason: string; n: number }>; solc_version: number; solc_version_only: number; class_related: number; class_related_detectors: string[] };
}
/** the bar's numbers are the record's own fields (passed, total): GET /v1/brain/readiness at its record time */
export const readinessSrc = (r: Readiness): Source => live("GET /v1/brain/readiness", r);

export function isReadiness(x: unknown): x is Readiness {
  return !!x && typeof x === "object" && Array.isArray((x as Readiness).gates) && typeof (x as Readiness).passed === "number" && typeof (x as Readiness).total === "number";
}

const TONE: Record<GateStatus, string> = { pass: "green", fail: "red", "in progress": "amber", "threshold not set": "grey" };
const MARK: Record<GateStatus, string> = { pass: "✓", fail: "✗", "in progress": "…", "threshold not set": "?" };
const HOLDS = (v: boolean | null): string => (v === true ? "holds" : v === false ? "does not hold" : "not measured");

export function readinessBar(r: Readiness | null): HTMLElement {
  if (!r) return h("section", { class: "rd", "aria-label": "Readiness to go live" }, h("h2", { class: "rd-title" }, "Readiness to go live"), h("p", { class: "bn-none" }, "Not available from this release."));
  const src = readinessSrc(r);
  return h("section", { class: "rd", "aria-label": "Readiness to go live" },
    h("div", { class: "rd-head" }, h("h2", { class: "rd-title" }, "Readiness to go live"), h("span", { class: "rd-count" }, num(r.passed, src), " of ", num(r.total, src), " gates passed")),
    h("div", { class: "rd-track", role: "img", "aria-label": `${r.passed} of ${r.total} gates passed` },
      ...r.gates.map((g) => h("span", { class: `rd-seg tone-${TONE[g.status]}`, title: `${g.id} ${g.label}: ${g.status}`, "data-src": srcText(src) }))),
    h("p", { class: "small muted" }, recText(r.rule, src)),
    h("ul", { class: "rd-list" }, ...r.gates.map((g) => gateRow(g, src))));
}

/** a gate's live reading and threshold readings are text the record states: shown verbatim, with the record as their source */
export function gateRow(g: ReadinessGate, src: Source | null = null): HTMLElement {
  return h("li", { class: `rd-gate tone-${TONE[g.status]}` },
    h("details", {},
      h("summary", {},
        h("span", { class: "rd-mark", "aria-hidden": "true" }, MARK[g.status]),
        h("span", { class: "rd-label" }, h("b", {}, recText(g.label, src)), h("span", { class: "muted" }, " · ", ident(`${g.id} v${g.version}`))),
        h("span", { class: "rd-status" }, g.status),
        h("span", { class: "rd-live small" }, recText(g.live, src))),
      h("ul", { class: "rd-thresholds small" }, ...g.thresholds.map((t) => h("li", {}, h("b", {}, `${HOLDS(t.holds)}: `), recText(t.rule, src), h("span", { class: "muted" }, " · ", recText(t.reading, src), ` · set by ${t.set_by ?? "nobody yet"}`)))),
      g.note ? h("p", { class: "small muted" }, recText(g.note, src)) : null,
      h("p", { class: "small muted" }, ...(g.source.length ? ["Source: ", ident(g.source.map((s) => `${s.path} @ ${s.commit ?? "uncommitted"}`).join("; "))] : ["Source: none yet"]))));
}

// ---- Library detection (master plan B5), with the labels of Grok 15 D: seen data, development set, not a sealed result.
// Every number is eval/brief/B5/honest-matrix.json's own, with that file at its commit as the source.
const SOURCE_NAME: Record<string, string> = { "smartbugs-curated": "SmartBugs-curated", defihacklabs: "DeFiHackLabs" };
const ENGINE_ROW: Record<string, string> = { structural: "Structural (engine)", slither: "Slither (engine)", union: "Union of Structural and Slither (union)" };
const REASON: Record<string, string> = { hit_elsewhere_or_broadened: "hit elsewhere in the file or only with a broadened class", slither_not_analysed: "Slither did not analyse it", no_signal: "no signal" };

/** the headline, word for word as Grok 15 D gives it; the per-class table is rendered next to it wherever it is shown */
export function detectionHeadline(ld: LibraryDetection, src: Source): Rich {
  return R`Library detection (seen data, development set, not a sealed result): ${N(ld.hit, src)}/${N(ld.of, src)} at the bug line (within ${N(ld.line_window, src)} lines), strict class; file level ${N(ld.file, src)}/${N(ld.of, src)}. Union of Structural and Slither.`;
}
export function detectionScope(ld: LibraryDetection, src: Source): Rich {
  const by = Object.entries(ld.labelled_by_source).flatMap(([k, n], i): Rich => [...(i ? [" and "] : []), N(n, src), ` ${SOURCE_NAME[k] ?? k}`]);
  const without = ld.library ? Object.entries(ld.library.without_code).flatMap(([k, n], i): Rich => [...(i ? [", "] : []), N(n, src), ` ${SOURCE_NAME[k] ?? k}`]) : [];
  return R`The ${N(ld.of, src)} are labelled entries with code (${by}), not the ${ld.library ? R`${N(ld.library.entries, src)}-entry ` : null}library${without.length ? R` (${without} entries have no code)` : null}.`;
}
export function missReason(ld: LibraryDetection, r: { reason: string; n: number }, src: Source): Rich {
  return r.reason === "no_class_detector_fired" ? R`a Slither detector that maps to no class fired (mostly informational: solc-version ${N(ld.missed.solc_version, src)} of ${N(r.n, src)})` : [REASON[r.reason] ?? r.reason.replace(/_/g, " ")];
}

export function libraryDetectionPanel(ld: LibraryDetection | null | undefined): HTMLElement | null {
  if (!ld) return null;
  const src: Source = { path: ld.source.path, commit: ld.source.commit }; const m = ld.missed;
  const lw = () => num(ld.line_window, src);
  return h("section", { class: "rd ld", "aria-label": "Library detection" },
    h("h2", { class: "rd-title" }, "Library detection"),
    h("p", { class: "ld-headline" }, h("b", {}, ...nodes(detectionHeadline(ld, src)))),
    h("div", { class: "bn-scroll" }, h("table", { class: "bn-table ld-class" },
      h("thead", {}, h("tr", {}, h("th", {}, "Class (union)"), h("th", {}, "At the bug line, strict class"), h("th", {}, "Entries"))),
      h("tbody", {}, ...ld.by_class.map((c) => h("tr", {}, h("th", {}, c.class), h("td", {}, num(c.hit, src)), h("td", {}, num(c.of, src))))))),
    h("p", { class: "small muted" }, ...nodes(detectionScope(ld, src))),
    h("div", { class: "bn-scroll" }, h("table", { class: "bn-table ld-engine" },
      h("thead", {}, h("tr", {}, h("th", {}, "Engine"), h("th", {}, "Scored"), h("th", {}, "File"), h("th", {}, "Line ±", lw()), h("th", {}, "Line ±", lw(), ", strict class"))),
      h("tbody", {}, ...ld.engines.map((e) => h("tr", {}, h("th", {}, ENGINE_ROW[e.engine] ?? e.engine), h("td", {}, num(e.scored, src)), h("td", {}, num(e.file, src)), h("td", {}, num(e.line_strict, src)), h("td", {}, num(e.line_strict_strict_class, src))))))),
    h("p", { class: "small" }, h("b", {}, "Still missed: ", num(m.total, src))),
    h("ul", { class: "small ld-missed" }, ...m.by_reason.map((r) => h("li", {}, ...nodes(missReason(ld, r, src)), ": ", num(r.n, src)))),
    h("p", { class: "small muted" }, ...nodes(R`solc-version is an informational pragma detector and cannot find a labelled bug; on ${N(m.solc_version_only, src)} missed entries it is the only detector that fired. ${N(m.class_related, src)} of the ${N(m.total, src)} missed entries have a detector that could plausibly relate to the class (${m.class_related_detectors.join(", ")}).`)),
    h("p", { class: "small muted" }, "Source: ", ident(`${ld.source.path} @ ${ld.source.commit ?? "uncommitted"}`)));
}
