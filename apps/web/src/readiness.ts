import { h } from "./dom.js";
import { ident, live, num, recText, srcText, type Source } from "./num.js";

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
export interface Readiness { schema: string; passed: number; total: number; rule: string; gates: ReadinessGate[]; defs: { path: string; commit: string | null }; generated_at?: string | null }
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
