import { h, s } from "./dom.js";
import { blurb } from "./plain.js";
import { badge, errorState } from "./components.js";
import { exactTime, plural, relativeTime } from "./format.js";
import { livePanel } from "./live.js";
import { describeError } from "./api.js";
import type { Ctx } from "./ctx.js";
import type { EngineEvaluation, Mission } from "./types.js";
import type { LoopData } from "./view-loop.js";
import type { Board } from "./view-bounty-board.js";
import { detailsFold, isScoreboard, type Scoreboard } from "./overview.js";
import { liveInvestigationSection } from "./live-investigation.js";
import { type Word, word } from "./vocab.js";
import { headline, INTEGRATION, MACHINE_STATE, valueText } from "./view-engines.js";
import { isAutopilot, ruleText, type Autopilot } from "./view-autopilot.js";
import { brainHero, type BrainHero } from "./brain-hero.js";
import { isReadiness, readinessBar, type Readiness } from "./readiness.js";
import { libraryLoadError, libraryMakeup, libraryPanel, loadLibrary, understandingLines, type Library, type LibraryLoad } from "./view-library.js";

/**
 * AgentSmith Brain: the truth loop as the records show it (GET /v1/brain). Read-only, except the owner's own verdict on a lead.
 *
 *   Lead -> Challenge -> Reproduction -> Adjudication -> Experience -> (back to Lead)
 *
 * Layout (shared with the Loop tab, overview.ts): a one-line status, "What needs you?" when something does, the living brain
 * (brain-hero.ts), three question cards, and everything else folded under "Details": what it's doing now, the library, the
 * found records, how it's getting better and the decisions, each with the full records behind "Show the records".
 *
 * Rules of this page: every number is a count of stored rows; a stage with no rows stays dark; a bright spark stands for a
 * record written in the last 24 hours and for nothing else, so a quiet day has no sparks. Operating is not the same as being
 * right: each stage shows its status and, separately, whether its quality has been measured. Engine performance is Sentinel's
 * (the same registry, linked here, not copied), and there is no overall score.
 */
export type StageKey = "lead" | "challenge" | "reproduction" | "adjudication" | "experience";
export interface BrainItem { kind: string | null; id: string; at: string | null; run_id?: string | null; lead_id?: string | null; outcome: string | null; text: string; source?: string; repository?: string | null; evidence?: number }
export interface BrainStage { key: StageKey; index: number; title: string; subtitle: string; status: string; status_rule: string; records: number; fired_24h: number; last_at: string | null;
  counts: Record<string, number>; quality: { measured: boolean; sample: number; text: string }; items: BrainItem[] }
export interface BrainFlow { from: StageKey; to: StageKey; fired_24h: number; ever: number; note?: string }
export interface Brain {
  engine_calibration?: EngineCalibration;
  brain_hypotheses?: BrainHypotheses;
  version: string; generated_at: string; window_hours: number;
  summary: {
    knows: { targets_analysed: number; contracts: number; functions: number };
    suspects: { open_leads: number; unchallenged: number; unresolved: number; survived_challenge: number };
    verified: { total: number; reproduced: number; confirmed_by_a_person: number };
    wrong: { total: number; refuted_by_a_check: number; false_positives: number; withdrawn: number; non_production_leads_excluded: number; missed_vulnerabilities: number | null; missed_note: string };
    learned: { stored: number; improvements_measured: number; note: string };
  };
  standings: Record<string, number>; stages: BrainStage[]; flow: BrainFlow[];
  sources: Array<{ source: string; kind: string; leads: number; refuted: number; false_positive: number; open: number; reproduced: number; confirmed: number }>;
  ledger: { target_decisions: { recorded: boolean; approved: number; refused: number; last_at: string | null }; predictions_recorded: number; note: string };
  progress: Array<{ day: string; leads: number; challenged: number; wrong: number; survived_challenge: number; reproduced: number; confirmed: number; lessons: number }>;
  history: Array<{ week: string; leads: number; wrong: number; verified: number; reproduced: number; confirmed: number; adjudicated: number; cumulative_verified: number; cumulative_confirmed: number; cumulative_lessons: number }>;
  links: { sentinel: string; review: string };
}
export interface TraceRecord { id: string; at: string | null; by: string; version?: string; kind?: string; outcome: string; text: string }
export interface LeadTrace {
  independent_checks?: LeadCheck[];
  investigation_id: string; lead_id: string; standing: string;
  lead: { at: string | null; claim: string; rationale: string; class: string; by: string; by_kind: string; version: string; repository: string | null; commit: string | null; evidence: Array<{ path: string; from: number; to: number; role: string }> };
  challenge: TraceRecord[]; reproduction: { evaluations: TraceRecord[]; steps: Array<{ id: string; key: string; status: string; at: string | null; completed_at: string | null }> };
  adjudication: TraceRecord[]; other_reviews: TraceRecord[]; adjudication_vocabulary?: { available: string[]; not_yet: string[]; note: string; severities?: string[] }; experience: { records: TraceRecord[]; linked: boolean; note: string }; decisions?: InvestigationDecisions;
}

export const STAGE_STATUS: Record<string, Word> = {
  active: { label: "Active", tone: "green", hint: "Records were written in the last 7 days." },
  idle: { label: "Idle", tone: "cyan", hint: "Records exist; none in the last 7 days." },
  limited: { label: "Limited", tone: "amber", hint: "Only deterministic validators challenge leads; no blinded independent review is recorded." },
  pending: { label: "Pending", tone: "violet", hint: "A reproduction step is queued or running." },
  no_records: { label: "No records", tone: "grey", hint: "Nothing is stored for this stage." },
  not_operational: { label: "Not operational", tone: "grey", hint: "No reproduction has ever been recorded." },
  awaiting_outcomes: { label: "Awaiting outcomes", tone: "grey", hint: "No human verdict is recorded." },
  storing_only: { label: "Storing, not learning", tone: "amber", hint: "Records are stored and linked; no model or policy has measurably improved from them." },
  not_learning: { label: "Not yet learning", tone: "grey", hint: "No lesson is stored and nothing is fed back." },
};
const DARK = new Set(["no_records", "not_operational", "awaiting_outcomes", "not_learning"]);
const COUNT_LABEL: Record<string, string> = {
  leads: "leads stored", with_evidence: "with cited code evidence", runs: "investigations with leads", sources: "engines or agents that produced them", non_production_excluded: "non-production leads excluded before storage",
  evaluations: "challenge evaluations", leads_challenged: "leads challenged", passed: "passed (a validator supports)", refuted: "refuted", unresolved: "unresolved", not_challenged: "not challenged yet", blinded_independent_reviews: "blinded independent reviews",
  attempts: "reproduction steps recorded", leads_tested: "leads tested in Foundry", reproduced: "reproduced (test supports)", refuted_by_test: "refuted by a test", failed_or_inconclusive: "failed or inconclusive", steps_failed: "steps that failed", pending: "pending",
  human_reviews: "human reviews", confirmed: "confirmed", false_positives: "false positives", withdrawn: "withdrawn", awaiting_a_person: "leads waiting for a person",
  records_stored: "records stored", linked_to_an_investigation: "linked to an investigation", used_for_calibration: "used for calibration", improvements_measured: "improvements measured (learning)", adjudicated_outcomes_to_learn_from: "adjudicated outcomes available to learn from",
};
const OUTCOME_TONE: Record<string, string> = { supports: "green", confirmed: "green", reproduced: "green", survived_challenge: "cyan", succeeded: "green", weakens: "red", contradicts: "red", refuted: "red", rejects: "red", false_positive: "red", failed: "red",
  withdrawn: "grey", unchallenged: "grey", inconclusive: "amber", unresolved: "amber", needs_more_evidence: "amber", queued: "violet", running: "violet" };
const words = (k: string) => k.replace(/_/g, " ");

export function isBrain(b: unknown): b is Brain {
  return !!b && typeof b === "object" && Array.isArray((b as Brain).stages) && (b as Brain).stages.length === 5 && Array.isArray((b as Brain).flow) && !!(b as Brain).summary;
}

/** Number of pulses drawn on a connection: one per record of the last 24 hours, at most `cap` (the label still gives the true count). */
export const pulses = (fired: number, cap = 6): number => Math.max(0, Math.min(cap, Math.floor(fired)));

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
        return h("li", {}, i.lead_id ? h("a", { href: `#/brain/trace/${i.lead_id}`, title: "Follow this lead through every stage" }, ...body)
          : i.run_id ? h("a", { href: `#/mission/run/${i.run_id}`, title: "Open the investigation this record belongs to" }, ...body) : h("div", {}, ...body)); }))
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

/** Every week since the first lead, with running totals: is the number of verified findings growing, and what share of settled leads were right? */
export function historyTable(b: Brain): HTMLElement {
  if (!b.history.length) return h("p", { class: "bn-none" }, "No lead has ever been stored, so there is no history yet.");
  const last = b.history[b.history.length - 1]!; const adjudicated = b.history.reduce((a, w) => a + w.adjudicated, 0);
  const max = Math.max(1, ...b.history.map((w) => Math.max(w.leads, w.cumulative_verified)));
  return h("div", {},
    h("p", { class: "bn-quality" }, h("b", {}, adjudicated ? "QUALITY · MEASURED " : "QUALITY · NOT MEASURED "),
      adjudicated ? `${last.cumulative_confirmed} of ${adjudicated} leads judged by a person were confirmed.` : "No lead has been judged by a person, so the quality of findings cannot be stated for any week. Verified counts below include Foundry reproductions awaiting a person."),
    h("div", { class: "bn-scroll" }, h("table", { class: "bn-table" },
      h("thead", {}, h("tr", {}, ...["Week of (UTC)", "Leads", "Wrong", "Verified", "Confirmed", "Verified to date", "Records stored to date"].map((l) => h("th", {}, l)))),
      h("tbody", {}, ...b.history.map((w) => h("tr", {}, h("th", {}, w.week),
        h("td", { class: w.leads ? "" : "zero" }, h("span", { class: "bn-bar", style: `width:${Math.round((w.leads / max) * 60)}px` }), String(w.leads)),
        ...[w.wrong, w.verified, w.confirmed].map((v) => h("td", { class: v ? "" : "zero" }, String(v))),
        h("td", { class: w.cumulative_verified ? "bn-good" : "zero" }, h("span", { class: "bn-bar bn-bar-good", style: `width:${Math.round((w.cumulative_verified / max) * 60)}px` }), String(w.cumulative_verified)),
        h("td", { class: w.cumulative_lessons ? "" : "zero" }, String(w.cumulative_lessons))))))),
    h("p", { class: "small muted" }, `${plural(b.history.length, "week")} of records. Improvement means "verified to date" rising while "wrong" falls as a share of leads; with fewer than a few weeks this is a record, not a trend.`));
}

const VERDICT_LABEL: Record<string, string> = { confirmed: "Confirmed vulnerability", false_positive: "False positive", insufficient_evidence: "Insufficient evidence", unresolved: "Unresolved (cannot be settled yet)",
  out_of_scope: "Out of scope", valid_wrong_severity: "Valid, but the severity is wrong", duplicate: "Duplicate" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The owner's verdict on a lead. Nothing is preselected and nothing is sent without written reasoning; the record is append-only, so a
 * changed mind is a new verdict, not an edit. `submit` posts to the API and resolves to the updated trace.
 */
export function verdictForm(t: LeadTrace, submit: (path: "adjudication" | "withdrawal", body: Record<string, string>) => Promise<void>): HTMLElement {
  const vocab = t.adjudication_vocabulary ?? { available: Object.keys(VERDICT_LABEL), not_yet: [], note: "" };
  const select = h("select", { id: "bn-verdict", required: true }, h("option", { value: "" }, "Choose a verdict…"), ...vocab.available.map((v) => h("option", { value: v }, VERDICT_LABEL[v] ?? words(v))), h("option", { value: "withdraw" }, "Withdraw this lead (duplicate or recorded in error)")) as HTMLSelectElement;
  const why = h("textarea", { id: "bn-reasoning", rows: 4, required: true, minlength: 10, maxlength: 2000, placeholder: "Your reasoning and the evidence you relied on" }) as HTMLTextAreaElement;
  const has = (v: string) => vocab.available.includes(v); const sevs = vocab.severities ?? ["critical", "high", "medium", "low", "informational"];
  const sevSelect = (id: string, first: string) => h("select", { id }, h("option", { value: "" }, first), ...sevs.map((x) => h("option", { value: x }, words(x)))) as HTMLSelectElement;
  const judged = sevSelect("bn-sev-judged", "Correct severity…"); const reported = sevSelect("bn-sev-reported", "Severity the lead claimed (optional)");
  const dupOf = h("input", { id: "bn-dup", type: "text", maxlength: 500, placeholder: "Lead id, or a reference to the earlier report" }) as HTMLInputElement;
  const scope = h("input", { id: "bn-scope", type: "text", maxlength: 2000, placeholder: "The scope rule or page that excludes it" }) as HTMLInputElement;
  const extra = (verdict: string, ...kids: Node[]) => has(verdict) ? h("div", { class: "bn-extra", "data-for": verdict, hidden: true }, ...kids) : null;
  const extras = [extra("valid_wrong_severity", h("label", { for: "bn-sev-judged" }, "Correct severity"), judged, h("label", { for: "bn-sev-reported" }, "Claimed severity"), reported),
    extra("duplicate", h("label", { for: "bn-dup" }, "Duplicate of"), dupOf), extra("out_of_scope", h("label", { for: "bn-scope" }, "Scope basis"), scope)].flatMap((x) => (x ? [x as HTMLElement] : []));
  select.addEventListener("change", () => { for (const e of extras) e.hidden = e.dataset["for"] !== select.value; });
  const fields = (v: string): Record<string, string> | string => {
    if (v === "valid_wrong_severity") return judged.value ? { severity_judged: judged.value, ...(reported.value ? { severity_reported: reported.value } : {}) } : "Choose the correct severity.";
    if (v === "duplicate") { const d = dupOf.value.trim(); return d.length < 3 ? "Say what this duplicates: a lead id or a reference." : UUID.test(d) ? { duplicate_of_lead: d } : { duplicate_of_reference: d }; }
    if (v === "out_of_scope") { const d = scope.value.trim(); return d.length < 3 ? "Give the scope rule or page that excludes it." : { scope_basis: d }; }
    return {};
  };
  const msg = h("p", { class: "small", role: "status", "aria-live": "polite" });
  const btn = h("button", { class: "btn btn-primary", type: "submit" }, "Record verdict") as HTMLButtonElement;
  return h("form", { class: "bn-verdict form", onsubmit: (e: Event) => { e.preventDefault(); const v = select.value; const text = why.value.trim();
      if (!v || text.length < 10) { msg.textContent = "Choose a verdict and write at least 10 characters of reasoning."; return; }
      const more = fields(v); if (typeof more === "string") { msg.textContent = more; return; }
      btn.disabled = true; msg.textContent = "Recording…";
      submit(v === "withdraw" ? "withdrawal" : "adjudication", v === "withdraw" ? { reason: text } : { verdict: v, reasoning: text, ...more }).catch((err: unknown) => { btn.disabled = false; msg.textContent = `Not recorded: ${describeError(err).title}.`; }); } },
    h("h3", { class: "bn-h3" }, t.adjudication.length ? "Record a new verdict (the earlier ones stay on record)" : "Record your verdict"),
    h("label", { for: "bn-verdict" }, "Verdict"), select, ...extras, h("label", { for: "bn-reasoning" }, "Reasoning"), why, btn, msg,
    h("p", { class: "small muted" }, "Recorded under “owner”, with the time, against this lead's history as it stands now. It cannot be edited or deleted. Nothing is submitted to any bounty platform.",
      vocab.not_yet.length ? ` Not available yet: ${vocab.not_yet.map(words).join(", ")}. ${vocab.note}` : ""));
}

export interface InvestigationDecisions {
  target: { at: string | null; decided_by: string; decided_by_kind: string; decision: string; repository: string; commit_binding: string;
    policy: { version: string; verdict: string; commit: string | null; research_score: number; score_components: Record<string, number>; rules: Array<{ rule: string; pass: boolean; detail: string }> } | null } | null;
  engines: Array<{ engine: string; step: string; ran: boolean; status: string; seconds?: number | null; reason?: string }>;
  continuations: Array<{ at: string | null; by: string; what: string; decision_id: string | null; leads: number | null }>;
  predictions_recorded: number; note: string; ledger?: LedgerRecord[]; ledger_installed?: boolean;
}
export interface LedgerRecord { id: string; at: string | null; stage: string; decided_by: string; decided_by_kind: string; policy_version: string | null;
  before: { observed: Record<string, unknown>; believed: string; prediction: { statement: string; basis: string; probability: number | null } | null; prediction_absent_reason: string | null;
    expected: { seconds: number | null; cost_usd: number | null; information: string | null; basis: string }; rationale: string; options: Array<{ rank: number; kind: string; ref: string; selected: boolean; reason: string }> };
  after: Array<{ at: string | null; kind: string; what_happened: string; actual_seconds: number | null; actual_cost_usd: number | null; prediction_correct: boolean | null; advanced_investigation: boolean | null; adjudicated_label: string | null; explanation: string | null }>;
}

/** One ledger record: BEFORE (what was known, predicted and considered) and AFTER (what happened), visibly apart. */
export function ledgerRecord(r: LedgerRecord): HTMLElement {
  const b = r.before; const na = (v: number | null, unit: string) => (v === null ? "NOT ESTIMATED" : `${v}${unit}`);
  return h("article", { class: "bn-ledger", "data-stage": r.stage },
    h("p", { class: "bn-meta" }, [words(r.stage), `${r.decided_by}${r.policy_version ? ` (${r.policy_version})` : ""}`, r.at ? exactTime(r.at) : null].filter(Boolean).join(" · ")),
    h("div", { class: "bn-before" }, h("h4", {}, "BEFORE THE ACTION"),
      h("p", { class: "bn-text" }, b.believed),
      h("p", { class: "bn-text" }, h("b", {}, "Prediction: "), b.prediction ? `${b.prediction.statement} · ${b.prediction.probability === null ? "no probability (not calibrated)" : `p = ${b.prediction.probability}`} · basis: ${b.prediction.basis}` : `NONE MADE · ${b.prediction_absent_reason ?? ""}`),
      h("p", { class: "bn-meta" }, `expected time ${na(b.expected.seconds, " s")} · expected cost ${b.expected.cost_usd === null ? "NOT ESTIMATED" : `US$${b.expected.cost_usd}`}${b.expected.information ? ` · expected to establish: ${b.expected.information}` : ""} · basis: ${b.expected.basis}`),
      h("ul", { class: "bn-rules" }, ...b.options.map((o) => h("li", { class: o.selected ? "ok" : "no" }, h("span", { class: "bn-v" }, o.selected ? "✓" : "–"), ` ${words(o.kind)} ${o.ref.length > 40 ? `${o.ref.slice(0, 8)}…` : o.ref}`, h("span", { class: "muted small" }, ` · ${o.selected ? "selected" : "skipped"}: ${o.reason}`))))),
    h("div", { class: "bn-after" }, h("h4", {}, "AFTER"),
      r.after.length === 0 ? h("p", { class: "bn-none" }, "No outcome is recorded yet.") : null,
      ...r.after.map((a) => h("p", { class: "bn-text" }, a.kind === "adjudicated_outcome" ? `Owner verdict later: ${words(a.adjudicated_label ?? "")}` : a.what_happened,
        a.kind === "action_result" ? h("span", { class: "bn-meta" }, ` · actual ${a.actual_seconds === null ? "time not recorded" : `${a.actual_seconds} s`} · prediction ${a.prediction_correct === null ? "not graded" : a.prediction_correct ? "held" : "did not hold"}${a.explanation ? ` · explanation written afterwards: ${a.explanation}` : ""}`) : null))));
}

/** The decisions stored for the investigation: why the target was taken, which engines ran and which did not, and reproduction decisions. */
export function decisionsPanel(d: InvestigationDecisions): HTMLElement {
  const t = d.target; const p = t?.policy ?? null;
  return h("section", { class: "bn-decisions", "aria-label": "Decisions on this investigation" },
    h("h3", { class: "bn-h3" }, "Decisions on this investigation"),
    t ? h("div", {},
      h("p", { class: "bn-text" }, `Target ${t.decision} by ${t.decided_by} (${words(t.decided_by_kind)})`, t.at ? ` · ${exactTime(t.at)}` : "", ` · ${t.repository} · ${words(t.commit_binding)}`),
      p ? h("div", {}, h("p", { class: "bn-meta" }, `${p.version} · research score ${p.research_score} (${Object.entries(p.score_components).map(([k, v]) => `${words(k)} ${v}`).join(", ")})`),
        h("ul", { class: "bn-rules" }, ...p.rules.map((r) => h("li", { class: r.pass ? "ok" : "no" }, h("span", { class: "bn-v" }, r.pass ? "✓" : "✕"), ` ${words(r.rule)}`, r.detail ? h("span", { class: "muted small" }, ` · ${r.detail}`) : null)))) : null)
      : h("p", { class: "bn-none" }, "No target decision is stored for this investigation (it predates the approval records, or was started by hand)."),
    h("table", { class: "bn-table" }, h("thead", {}, h("tr", {}, h("th", {}, "Engine"), h("th", {}, "Ran"), h("th", {}, "Result or reason"))),
      h("tbody", {}, ...d.engines.map((e) => h("tr", { class: e.ran ? "" : "is-skipped" }, h("td", {}, e.engine), h("td", {}, e.ran ? "yes" : "no"),
        h("td", {}, e.ran ? `${words(e.status)}${e.seconds != null ? ` · ${e.seconds} s` : ""}` : e.reason ?? "not run"))))),
    ...d.continuations.map((c) => h("p", { class: "bn-text" }, `Reproduction decided by ${c.by}`, c.at ? ` · ${exactTime(c.at)}` : "", c.leads != null ? ` · ${c.leads} lead(s)` : "", c.decision_id ? ` · decision ${c.decision_id.slice(0, 8)}` : "")),
    ...(d.ledger ?? []).map(ledgerRecord),
    h("p", { class: "small muted" }, `PREDICTIONS RECORDED BEFORE ACTING: ${d.predictions_recorded === 0 ? (d.ledger_installed ? "0" : "NOT RECORDED") : d.predictions_recorded}. ${d.note}`));
}

/** One lead followed through all five stages. Every stage is shown; a stage with nothing recorded for this lead says so. */
export function traceView(t: LeadTrace, submit?: (path: "adjudication" | "withdrawal", body: Record<string, string>) => Promise<void>): HTMLElement {
  const rec = (r: TraceRecord) => h("li", {}, h("div", {}, h("span", { class: `bn-out tone-${OUTCOME_TONE[r.outcome] ?? "grey"}` }, words(r.outcome)), h("span", { class: "bn-text" }, r.text || "(no text)"),
    h("span", { class: "bn-meta" }, [r.by, r.version ? `v${r.version}` : null, r.kind ? words(r.kind) : null, r.at ? exactTime(r.at) : null].filter(Boolean).join(" · "))));
  const rung = (n: number, title: string, lit: boolean, ...body: Array<Node | null>) => h("li", { class: `bn-rung ${lit ? "is-lit" : "is-dark"}`, "data-rung": title.toLowerCase() },
    h("div", { class: "bn-rung-head" }, h("span", { class: "bn-rung-dot" }, String(n).padStart(2, "0")), h("h3", {}, title), h("span", { class: "bn-rung-state" }, lit ? "recorded" : "nothing recorded")), ...body);
  const none = (text: string) => h("p", { class: "bn-none" }, text);
  const repro = [...t.reproduction.evaluations]; const steps = t.reproduction.steps;
  return h("section", { class: "bn-trace", "aria-label": "One lead through the truth loop" },
    h("div", { class: "bn-card-top" }, h("h2", {}, "One lead, followed through the loop"), h("span", { class: `badge tone-${OUTCOME_TONE[t.standing] ?? "grey"}` }, words(t.standing))),
    h("p", { class: "bn-meta" }, `investigation ${t.investigation_id} · lead ${t.lead_id} · `, h("a", { class: "link", href: `#/mission/run/${t.investigation_id}` }, "open the investigation ▸")),
    h("ol", { class: "bn-rungs" },
      rung(1, "Lead", true, h("p", { class: "bn-text" }, t.lead.claim),
        h("p", { class: "bn-meta" }, [words(t.lead.class), `${t.lead.by} v${t.lead.version}`, words(t.lead.by_kind), t.lead.repository ? `${t.lead.repository}${t.lead.commit ? ` @ ${t.lead.commit.slice(0, 8)}` : ""}` : null, t.lead.at ? exactTime(t.lead.at) : null].filter(Boolean).join(" · ")),
        t.lead.evidence.length ? h("p", { class: "bn-spans" }, ...t.lead.evidence.map((e) => h("code", {}, `${e.path}:${e.from}${e.to !== e.from ? `-${e.to}` : ""}`))) : none("No code evidence is cited.")),
      rung(2, "Challenge", t.challenge.length > 0, t.challenge.length ? h("ul", { class: "bn-items" }, ...t.challenge.map(rec)) : none("This lead has not been challenged."),
        t.other_reviews.length ? h("ul", { class: "bn-items" }, ...t.other_reviews.map(rec)) : null),
      rung(3, "Reproduction", repro.length + steps.length > 0, repro.length ? h("ul", { class: "bn-items" }, ...repro.map(rec)) : none(steps.length ? "A reproduction step exists for this investigation; no test result is recorded for this lead." : "No reproduction was attempted for this lead."),
        steps.length ? h("p", { class: "bn-meta" }, steps.map((x) => `${x.key}: ${x.status}`).join(" · ")) : null),
      rung(4, "Adjudication", t.adjudication.length > 0, t.adjudication.length ? h("ul", { class: "bn-items" }, ...t.adjudication.map(rec)) : none("No person has judged this lead."), submit ? verdictForm(t, submit) : null),
      rung(5, "Experience", t.experience.records.length > 0, t.experience.records.length ? h("ul", { class: "bn-items" }, ...t.experience.records.map(rec)) : none(t.experience.note))),
    independentChecks(t.independent_checks),
    t.decisions ? decisionsPanel(t.decisions) : null,
    h("p", { class: "small" }, h("a", { class: "link", href: "#/brain" }, "◂ back to the loop")));
}

export interface EngineClassCell { class: string; declared: boolean; development: Record<string, unknown> | null; adjudicated: { confirmed: number; false_positive: number; other: number; n: number };
  reliability: "NOT MEASURED" | { confirmed_of_adjudicated: number; n: number }; reliability_missing: string[] }
export interface EngineProfileView { id: string; name: string; role: string; version: string | null; analysis_family: string | null; shares_family_with: string[]; integration: string; status: string;
  declared: { classes: string[]; limitations: string[]; cost_note: string | null }; available_here: { available: boolean; reason: string };
  measured: Array<{ metric: string; set: string; numerator: number; denominator: number; exposure: string }>; development: Record<string, unknown> | null;
  production: { steps: Array<{ status: string; n: number }>; median_seconds: number | null; leads: number; evaluations: { supports: number; weakens: number; abstained: number }; adjudicated: number } | null;
  by_class: EngineClassCell[]; weaknesses: Array<{ weakness: string; basis: string }> }
export interface RouteChoiceView { engine: string; step: string; role: string; order: number | null; selected: boolean; rule: string; reason: string }
export interface EngineCalibration { version: string; profiles: EngineProfileView[];
  reliability: { cells: number; measured: number; adjudicated_outcomes: number; rule: string };
  router: { version: string; learned: boolean; unattended_run_here: RouteChoiceView[]; note: string };
  cross_engine: CrossEngine }
export interface CrossEngine { functions_with_leads: number; by_one_engine: Array<{ engine: string; functions: number }>; cross_family_agreement: number; same_family_only_agreement: number; note: string }
export interface LeadCheck { engine: string; covers_class: boolean; relation: string; available_here: boolean; note: string }

const ROLE_WORD: Record<string, string> = { produce: "raises leads", challenge: "challenges leads", reproduce: "reproduces by execution", measure: "measures only", question: "raises questions" };

/** One engine as the Brain knows it: what it declares, what production stored, what the development baseline observed, per class. */
export function engineProfileCard(p: EngineProfileView): HTMLElement {
  const dev = p.development; const prod = p.production;
  const devLine = !dev ? "No development baseline record."
    : p.role === "produce" ? `${(dev["matched_strict"] as string[]).length} documented bugs flagged · ${(dev["missed"] as string[]).length} missed · ${dev["leads"]} leads, ${dev["leads_on_no_key_item"]} of them never adjudicated · precision NOT MEASURED`
    : `${dev["attempts"]} attempts: ${dev["supports"]} supported, ${dev["weakens"]} weakened, ${dev["abstained"]} couldn't test`;
  const cell = (c: EngineClassCell): HTMLElement => { const d = c.development;
    const devText = !d ? "no record" : "documented_bugs" in d ? (Number(d["documented_bugs"]) === 0 ? `${d["leads"]} leads · no documented bug of this class` : `${d["flagged"]} of ${d["documented_bugs"]} flagged${(d["missed"] as string[]).length ? ` · missed ${(d["missed"] as string[]).join(", ")}` : ""} · ${d["exposure"]}`)
      : `${d["attempts"]} attempts · ${d["supports"]} supported · ${d["abstained"]} couldn't test`;
    return h("tr", {}, h("th", {}, words(c.class), c.declared ? null : h("small", {}, " not declared")), h("td", {}, devText),
      h("td", { class: c.adjudicated.n ? "" : "zero" }, c.adjudicated.n ? `${c.adjudicated.confirmed} confirmed · ${c.adjudicated.false_positive} false positive${c.adjudicated.other ? ` · ${c.adjudicated.other} other` : ""}` : "0"),
      h("td", {}, c.reliability === "NOT MEASURED" ? h("span", { class: "bn-nm", title: c.reliability_missing.join("; ") }, "NOT MEASURED") : `${c.reliability.confirmed_of_adjudicated.toFixed(2)} (n = ${c.reliability.n})`,
        c.reliability === "NOT MEASURED" ? h("small", { class: "muted" }, ` ${c.reliability_missing.join("; ")}`) : null)); };
  return h("details", { class: "bn-engine", "data-engine": p.id },
    h("summary", {}, h("span", { class: "bn-eng-name" }, p.name), h("span", { class: `badge tone-${p.available_here.available ? "green" : "grey"}` }, p.available_here.available ? "available here" : "not available here"),
      h("span", { class: "bn-meta" }, [ROLE_WORD[p.role] ?? p.role, p.version ? `v${p.version}` : null, p.analysis_family ? `family ${p.analysis_family}` : null].filter(Boolean).join(" · "))),
    h("dl", { class: "bn-dl bn-dl-wide" },
      h("dt", {}, "DECLARED · classes"), h("dd", {}, p.declared.classes.length ? p.declared.classes.map(words).join(", ") : "none declared"),
      h("dt", {}, "AVAILABILITY"), h("dd", {}, p.available_here.reason),
      h("dt", {}, "INDEPENDENCE"), h("dd", {}, p.shares_family_with.length ? `shares its analysis family with ${p.shares_family_with.join(", ")}: agreement with them is not independent` : p.analysis_family ? "no other engine shares its analysis family" : "not recorded"),
      h("dt", {}, "PRODUCTION · stored here"), h("dd", {}, prod ? `${prod.steps.map((x) => `${x.n} ${words(x.status)}`).join(", ") || "no step recorded"}${prod.median_seconds !== null ? ` · median ${prod.median_seconds} s` : ""} · ${prod.leads} leads · ${prod.evaluations.supports} supports, ${prod.evaluations.weakens} weakens, ${prod.evaluations.abstained} couldn't test · ${prod.adjudicated} judged by a person` : "not read"),
      h("dt", {}, "DEVELOPMENT · one public repository"), h("dd", {}, devLine),
      h("dt", {}, "MEASURED · registered"), h("dd", {}, p.measured.length ? `${plural(p.measured.length, "measurement")} under Sentinel` : "NOT MEASURED")),
    p.by_class.length ? h("div", { class: "bn-scroll" }, h("table", { class: "bn-table" },
      h("thead", {}, h("tr", {}, ...["Class", "Development baseline", "Owner verdicts on its leads", "Reliability"].map((l) => h("th", {}, l)))), h("tbody", {}, ...p.by_class.map(cell)))) : null,
    p.weaknesses.length ? h("ul", { class: "bn-weak" }, ...p.weaknesses.map((w) => h("li", {}, h("span", { class: "bn-meta" }, `${w.basis} · `), w.weakness))) : h("p", { class: "bn-none" }, "No weakness is recorded."));
}

export interface BrainHypothesisView { id: string; rule: string; status: string; claim: string; target: { contract: string; function: string; unlocked_by: string; variable: string };
  mechanism: string[]; preconditions: string[]; expected_impact: string; supporting_evidence: Array<{ fact: string; at: Array<{ file: string; line_start: number; line_end: number }> }>;
  alternative_explanations: string[]; disproved_by: string[]; proposed_experiment: { kind: string; steps: string[]; runnable_here: boolean; why_not: string | null };
  expected_cost: string; expected_value: string; confidence: { value: string; justification: string }; prediction: { statement: string; probability: number | null; basis: string }; engine_leads_on_these_functions: string[] | string; engine_leads_by_function?: { first: string[]; guarded: string[] };
  experiment?: { predicted_at: string; result: string | null; result_at: string | null; prediction_correct: boolean | null } | null }
export interface BrainComparison { brain_questions: number; functions_with_engine_leads: number; overlap: number; brain_only: number; engine_only: number; tested: number; supported: number; not_supported: number; not_applicable: number; abstained_or_failed: number; untested: number; adjudicated: number; false_positives: string; misses: string; note: string }
export interface BrainHypotheses { version: string; investigations_read: number; generated: number; tested: number; counted_as_discoveries: number; stored_as_leads: number; note: string;
  investigations: Array<{ run_id: string; available: boolean; reason?: string; analysed_at?: string | null; hypotheses: BrainHypothesisView[]; comparison?: BrainComparison; considered?: { variables: number; openly_written: number; with_authority_role: number; guarded_functions_reading_one: number } }> }

/** One hypothesis of the Brain's own: the question, why it asks, what else could explain it, and what would settle it. Never shown as a finding. */
export function brainHypothesisCard(x: BrainHypothesisView): HTMLElement {
  const list = (title: string, items: string[]) => h("div", {}, h("h4", {}, title), h("ul", { class: "bn-rules" }, ...items.map((i) => h("li", {}, i))));
  const engines = x.engine_leads_on_these_functions;
  return h("article", { class: "bn-hypothesis", "data-rule": x.rule },
    h("p", { class: "bn-meta" }, `${x.experiment?.result ? "TESTED LOCALLY (a measurement, not a verdict)" : x.experiment ? "PREDICTION RECORDED, NOT YET TESTED" : "UNTESTED QUESTION"} · ${x.rule} · confidence ${x.confidence.value}`),
    x.experiment ? h("div", { class: "bn-before" }, h("h4", {}, "PREDICTION RECORDED BEFORE THE TEST"), h("p", { class: "bn-text" }, `${exactTime(x.experiment.predicted_at)} · ${x.prediction.statement}`)) : null,
    x.experiment?.result ? h("div", { class: "bn-after" }, h("h4", {}, "RESULT RECORDED AFTER"), h("p", { class: "bn-text" }, `${x.experiment.result_at ? `${exactTime(x.experiment.result_at)} · ` : ""}${x.experiment.result}`),
      h("p", { class: "bn-text" }, h("b", {}, x.experiment.prediction_correct === null ? "Prediction not graded." : x.experiment.prediction_correct ? "The prediction held." : "The prediction did not hold."))) : null,
    h("p", { class: "bn-text" }, h("b", {}, x.claim)),
    list("WHY THE BRAIN ASKS", [...x.mechanism, ...x.supporting_evidence.map((e) => `${e.fact}${e.at[0] ? ` (${e.at[0].file}:${e.at[0].line_start})` : ""}`)]),
    list("WHAT MUST ALSO BE TRUE (NOT CHECKED)", x.preconditions),
    list("OTHER EXPLANATIONS", x.alternative_explanations),
    list("WHAT WOULD DISPROVE IT", x.disproved_by),
    list(`PROPOSED TEST · ${x.proposed_experiment.runnable_here ? "can run here" : "CANNOT RUN HERE"}`, [...x.proposed_experiment.steps, ...(x.proposed_experiment.why_not ? [x.proposed_experiment.why_not] : [])]),
    h("p", { class: "small muted" }, `Prediction recorded with the question: ${x.prediction.statement} ${x.prediction.probability === null ? "No probability (not calibrated)." : `p = ${x.prediction.probability}.`} Impact: ${x.expected_impact} Cost: ${x.expected_cost} ${x.confidence.justification}`),
    h("p", { class: "small muted" }, typeof engines === "string" ? `Engine leads on these functions: ${engines}` : engines.length === 0 ? "No engine raised a lead on either function." : `An engine also raised a lead on one of these functions: ${engines.join(", ")}${x.engine_leads_by_function ? ` (on the first function: ${x.engine_leads_by_function.first.length}; on the guarded function: ${x.engine_leads_by_function.guarded.length})` : ""}.`));
}
/** The Brain's own hypotheses across the most recent investigations. Counts are of questions asked; none is a result. */
export function brainHypothesesPanel(b: BrainHypotheses | undefined): HTMLElement {
  if (!b) return h("p", { class: "bn-none" }, "The Brain's own hypotheses are not available from this release.");
  const all = b.investigations.flatMap((i) => i.hypotheses);
  return h("div", { class: "bn-hypotheses" },
    h("p", { class: "bn-text" }, h("b", {}, `${plural(b.generated, "question")} asked`), ` across the ${plural(b.investigations_read, "most recent investigation")} with a stored model · tested: ${b.tested} · counted as discoveries: ${b.counted_as_discoveries} · stored as leads: ${b.stored_as_leads}`),
    h("p", { class: "small muted" }, `${b.note} (${b.version})`),
    ...b.investigations.filter((i) => !i.available).map((i) => h("p", { class: "bn-none" }, `Investigation ${i.run_id.slice(0, 8)}: no questions, because ${i.reason ?? "its model is unavailable"}.`)),
    b.investigations_read > 0 && all.length === 0 ? h("p", { class: "bn-none" }, "The rule found nothing to ask about these targets. That is not evidence they are safe: it asks one kind of question.") : null,
    ...b.investigations.filter((i) => i.comparison && i.hypotheses.length > 0).map((i) => { const c = i.comparison!; return h("p", { class: "small muted" },
      `Investigation ${i.run_id.slice(0, 8)} against engine leads, by function: ${c.overlap} of ${plural(c.brain_questions, "question")} on a function an engine also flagged, ${c.brain_only} on functions no engine flagged, ${c.engine_only} flagged functions the Brain asked nothing about. Tested ${c.tested} (supported ${c.supported}, not supported ${c.not_supported}, not applicable ${c.not_applicable}), untested ${c.untested}, judged by a person ${c.adjudicated}. False positives ${c.false_positives}; misses ${c.misses}. ${c.note}`); }),
    ...all.slice(0, 12).map(brainHypothesisCard),
    all.length > 12 ? h("p", { class: "small muted" }, `${all.length - 12} more not shown.`) : null);
}

/** The Brain's engine calibration: profiles, the routing rule's choice, and cross-engine agreement. Counts and stated gaps; no score. */
export function engineCalibrationPanel(c: EngineCalibration | undefined): HTMLElement {
  if (!c) return h("p", { class: "bn-none" }, "Engine calibration is not available from this release.");
  const x = c.cross_engine;
  return h("div", { class: "bn-calibration" },
    h("p", { class: "bn-text" }, h("b", {}, "Conditional reliability: "), c.reliability.measured === 0 ? "NOT MEASURED" : `${c.reliability.measured} of ${c.reliability.cells} engine-and-class cells measured`,
      ` · ${plural(c.reliability.adjudicated_outcomes, "adjudicated outcome")} stored across ${c.reliability.cells} engine-and-class cells.`),
    h("p", { class: "small muted" }, c.reliability.rule),
    ...c.profiles.map(engineProfileCard),
    h("h3", {}, `Routing rule · ${c.router.version} · ${c.router.learned ? "learned" : "fixed rules, nothing learned"}`),
    h("ul", { class: "bn-rules" }, ...c.router.unattended_run_here.map((r) => h("li", { class: r.selected ? "ok" : "no" }, h("span", { class: "bn-v" }, r.selected ? String(r.order) : "–"), ` ${r.engine}`,
      h("span", { class: "muted small" }, ` · ${r.selected ? "selected" : "skipped"} (${r.rule}): ${r.reason}`)))),
    h("p", { class: "small muted" }, c.router.note),
    h("h3", {}, "Across engines"),
    x.functions_with_leads === 0 ? h("p", { class: "bn-none" }, "No lead with a recorded function is stored.")
      : h("p", { class: "bn-text" }, `${plural(x.functions_with_leads, "function")} with leads · flagged by one engine only: ${x.by_one_engine.map((e) => `${e.engine} ${e.functions}`).join(", ") || "none"} · flagged by engines of different families: ${x.cross_family_agreement} · by engines of one family only: ${x.same_family_only_agreement}`),
    h("p", { class: "small muted" }, x.note));
}

/** For one lead: which checks would be independent of the engine that raised it. */
export function independentChecks(checks: LeadCheck[] | undefined): HTMLElement | null {
  if (!checks || !checks.length) return null;
  return h("div", { class: "bn-checks" }, h("h3", {}, "Who can check this lead independently"),
    h("ul", { class: "bn-rules" }, ...checks.map((c) => h("li", { class: c.covers_class && c.relation === "cross-family" ? "ok" : "no" }, h("span", { class: "bn-v" }, c.covers_class && c.relation === "cross-family" ? "✓" : "–"), ` ${c.engine}`,
      h("span", { class: "muted small" }, ` · ${c.note}${c.covers_class ? (c.available_here ? " · available here" : " · not available here") : ""}`)))));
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

const FORGE_PLAIN: Record<string, string> = { building: "being built", built: "built, not tested yet", "qualified-for-real-code-measurement": "passed its practice tests; not yet measured on real code", rejected: "rejected",
  "measured-on-real-code": "measured on real code", "promotion-requested": "waiting for approval", promoted: "promoted, in use" };
const CAUSE_PLAIN: Record<string, string> = { "model-defect": "A mistake in how it reads code", "rule-defect": "A mistake in a rule", "data-gap": "Missing information",
  "blind-spot": "A blind spot", "rule-scope": "A rule that asked too narrowly", "experiment-reach": "Tests it could not run", cost: "Too costly", overlap: "Repeating the engines",
  "by-design": "Working as designed", tooling: "A tool limitation", process: "A mistake in how the work was done",
  mapping: "Spotted, but counted as the wrong kind of bug", location: "Spotted in the right file, not the right function" };
/** Each lesson in one plain sentence. A lesson without one here falls back to its kind and its recorded action, so a new lesson is never hidden. */
export const LESSON_PLAIN: Record<string, string> = {
  L1: "It treated a multi-signature check as \"no check at all\", so it asked about functions that were actually protected.",
  L2: "It missed rules and balances defined in a parent contract, so it misjudged contracts that inherit them.",
  L3: "Almost none of its questions could be tested: most real contracts needed linked libraries, constructor values or a fallback call.",
  L4: "Most of its questions repeated what the existing engines already flagged; only a few were new.",
  L5: "A test script misread some contract names, so one result was filed under the wrong contract.",
  L6: "A frozen test script failed the strict code check and could not be fixed without breaking its fingerprint.",
  L7: "Two updates written on one line were counted as one, so a transfer looked safer than it was.",
  L8: "A change was merged before its automatic checks were read.",
  L9: "Old compilers shorten library names, so libraries in the same file looked identical and its tests gave up.",
  L10: "Some contracts need compiler versions it does not have, so they cannot be tested at all.",
  L11: "A change was committed before its code check results were read.",
  L12: "It picked a test repository the project had already studied, made mostly of test code: its choices must be checked against its own records first.",
};
/** Each engine the Forge is building, named in plain words; an unknown one falls back to its version string. */
export const CANDIDATE_PLAIN: Record<string, string> = {
  "C-H2-STATE-2": "a sharper version of its own question rule (knows multi-signature checks and inherited rules)",
  "C-X-STATE-SEQUENCE-2": "a test runner that can handle linked libraries, constructor values, fallback calls and byte arguments",
};
export const lessonPlain = (l: { id: string; cause: string; action: string }): string => LESSON_PLAIN[l.id] ?? `${CAUSE_PLAIN[l.cause] ?? words(l.cause)}: ${l.action}`;
const upper = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
const stageOf = (b: Brain, k: StageKey): BrainStage => b.stages.find((x) => x.key === k)!;
export const STAGE_PLAIN: Record<StageKey, string> = { lead: "Leads raised", challenge: "Automatic checks", reproduction: "Re-run as a test", adjudication: "A person's verdict", experience: "Lessons kept" };

/** The Security Knowledge Library: its own section and heading. When its record fails to load, the section stays and shows the error. */
export function librarySection(load: LibraryLoad): HTMLElement {
  return load.ok ? brainSection("library", "Security Knowledge Library", [libraryMakeup(load.library), understandingLines(load.library)], libraryPanel(load.library))
    : brainSection("library", "Security Knowledge Library", [libraryLoadError(load)]);
}

/** A section of the page: a few plain lines, then the full records behind "Show the records". */
function brainSection(id: string, title: string, lines: Array<Node | null>, ...records: Array<Node | null>): HTMLElement {
  return h("section", { class: "bn-section", id: `bn-${id}`, "data-section": id }, h("h2", {}, title), ...lines,
    records.length ? h("details", { class: "bn-records" }, h("summary", {}, "Show the records"), h("div", { class: "bn-records-body" }, ...records)) : null);
}
const lineList = (items: string[]): HTMLElement => h("ul", { class: "bn-lines" }, ...items.map((t) => h("li", {}, t)));

/** What it's doing now: one sentence per active thing, from the records of the window. */
export function nowSentences(b: Brain, a: Autopilot | null): string[] {
  const win = b.window_hours; const out: string[] = [];
  const say: Record<StageKey, (n: number) => string> = {
    lead: (n) => `${plural(n, "new lead")} (possible bugs) raised by the engines`, challenge: (n) => `${plural(n, "automatic check")} run against leads`,
    reproduction: (n) => `${plural(n, "test result")} from re-running leads as real exploits`, adjudication: (n) => `${plural(n, "verdict")} recorded by a person`, experience: (n) => `${plural(n, "lesson record")} kept` };
  for (const st of b.stages) if (st.fired_24h > 0) out.push(`${upper(say[st.key](st.fired_24h))} in the last ${win} hours.`);
  if (!out.length) { const last = b.stages.map((x) => x.last_at).filter((x): x is string => !!x).sort().pop();
    out.push(`Quiet: nothing new was written in the last ${win} hours.${last ? ` The latest record is from ${relativeTime(last)}.` : " No record has been written yet."}`); }
  const pending = stageOf(b, "reproduction").counts["pending"] ?? 0; if (pending) out.push(`${plural(pending, "test")} queued or running right now.`);
  const m = b.summary.suspects;
  if (m.open_leads) out.push(`${plural(m.open_leads, "lead")} still open: ${m.unchallenged} not checked yet, ${m.unresolved} checked but unsettled, ${m.survived_challenge} passed the checks and wait for a test or a person.`);
  const c = a?.control; if (c) out.push(c.enabled ? `Autopilot is on: it started ${c.started_last_24h} of up to ${c.daily_cap} investigations a day in the last 24 hours.` : "Autopilot is off: no new target is picked automatically.");
  return out;
}

/** What it has found: raised -> checked -> verified -> confirmed by a person, plus what was proved wrong. Counts only. */
export function findingsFunnel(b: Brain): HTMLElement {
  const m = b.summary; const raised = stageOf(b, "lead").records; const checked = stageOf(b, "challenge").counts["leads_challenged"];
  const steps: Array<[string, number | null, string]> = [
    ["Possible bugs raised", raised, "by the engines and agents"],
    ["Checked automatically", checked ?? null, checked === undefined ? "not recorded" : `${stageOf(b, "challenge").counts["refuted"] ?? 0} of them disproved by a check`],
    ["Verified", m.verified.total, `${m.verified.reproduced} reproduced by a test, waiting for a person`],
    ["Confirmed by a person", m.verified.confirmed_by_a_person, m.verified.confirmed_by_a_person ? "real bugs, by your verdict" : "no confirmed bug yet"]];
  const bar = (n: number | null) => h("span", { class: "bn-fbar", "aria-hidden": "true" }, h("i", { style: `width:${raised && n ? Math.max(2, Math.round((n / raised) * 100)) : 0}%` }));
  const w = m.wrong; const lq = stageOf(b, "lead").quality;
  return h("div", { class: "bn-funnel" },
    h("ol", { class: "bn-fsteps" }, ...steps.map(([label, n, note], i) => h("li", { class: n ? "is-lit" : "is-dark", "data-step": i },
      h("span", { class: "bn-fl" }, label), h("b", {}, n === null ? "—" : String(n)), bar(n), h("small", {}, note)))),
    h("p", { class: "bn-wrong" }, h("b", {}, `Proved wrong: ${w.total}`), ` · ${w.refuted_by_a_check} disproved by a check · ${plural(w.false_positives, "false alarm")} found by a person · ${w.withdrawn} withdrawn`),
    h("p", { class: "small muted" }, `Bugs it missed: ${w.missed_vulnerabilities === null ? "not measured yet" : w.missed_vulnerabilities}. How often it is right: ${lq.measured ? lq.text : "not measured yet, because no person has judged its leads"}.`));
}

/** How it's getting better: the Forge, engine trust and its own questions, in a few plain lines. */
export function betterLines(b: Brain, f: Forge | null): HTMLElement {
  const out: Array<Node | null> = [];
  if (f) {
    out.push(h("p", { class: "bn-text" }, h("b", {}, plural(f.learning.lessons_recorded, "lesson")), ` learned from its own mistakes; ${f.learning.lessons_helped_on_real_code} shown to help on real code so far.`));
    if (f.lessons.length) out.push(lineList(f.lessons.slice(0, 3).map((l) => lessonPlain(l))));
    out.push(h("p", { class: "bn-text" }, h("b", {}, f.candidates.length ? `Building ${plural(f.candidates.length, "better engine")}: ` : "No better engine is being built. "),
      f.candidates.map((c) => `${CANDIDATE_PLAIN[c.id] ?? c.version}, ${FORGE_PLAIN[c.stage] ?? words(c.stage)}`).join("; ")));
    const promoted = f.candidates.filter((c) => c.stage === "promoted").length;
    out.push(h("p", { class: "bn-gate" }, promoted ? `${plural(promoted, "engine")} promoted with the owner, an independent reviewer and a blind test in agreement.` : "Nothing promoted yet: the owner, an independent reviewer and a blind test must all agree first."));
  } else out.push(h("p", { class: "bn-none" }, "The Forge is not available from this release."));
  const c = b.engine_calibration; const q = b.brain_hypotheses;
  out.push(lineList([
    c ? `How far to trust each engine: ${c.reliability.measured === 0 ? "not measured yet" : `${c.reliability.measured} of ${c.reliability.cells} engine-and-bug-type pairs measured`} (${plural(c.reliability.adjudicated_outcomes, "verdict")} by a person so far).` : "How far to trust each engine: not available from this release.",
    q ? `Its own questions about the code: ${q.generated} asked, ${q.tested} tested, ${q.counted_as_discoveries} counted as a discovery.` : "Its own questions: not available from this release.",
    `${plural(b.summary.learned.stored, "record")} kept; ${b.summary.learned.improvements_measured} measured improvements. Keeping records is not the same as learning.`]));
  return h("div", { class: "bn-better" }, ...out);
}

/** What it needs from you: leads waiting for your verdict, engines asking for promotion, the autopilot switch. */
export function needsLines(b: Brain, a: Autopilot | null, f: Forge | null): HTMLElement {
  const out: Array<Node | null> = [];
  const waiting = stageOf(b, "adjudication").counts["awaiting_a_person"] ?? b.summary.verified.reproduced + b.summary.suspects.survived_challenge;
  if (waiting) {
    const items = stageOf(b, "lead").items.filter((i) => i.lead_id && (i.outcome === "reproduced" || i.outcome === "survived_challenge")).slice(0, 3);
    out.push(h("p", { class: "bn-need" }, h("b", {}, `${plural(waiting, "lead")} ${waiting === 1 ? "waits" : "wait"} for your verdict.`), " Open one, read the evidence and record your verdict."),
      items.length ? h("ul", { class: "bn-items" }, ...items.map((i) => h("li", {}, h("a", { href: `#/brain/trace/${i.lead_id}` }, h("span", { class: `bn-out tone-${OUTCOME_TONE[i.outcome ?? ""] ?? "grey"}` }, i.outcome === "reproduced" ? "reproduced" : "passed checks"),
        h("span", { class: "bn-text" }, i.text || "(no text)"), h("span", { class: "bn-meta" }, [i.repository, i.at ? relativeTime(i.at) : null].filter(Boolean).join(" · ") || "lead"))))) : null);
  }
  for (const c of f?.candidates.filter((x) => x.stage === "promotion-requested") ?? []) out.push(h("p", { class: "bn-need" }, h("b", {}, `${c.version} asks to be promoted.`), ` Still missing: ${c.promotion.missing.join("; ")}.`));
  if (a?.control && !a.control.enabled) out.push(h("p", { class: "bn-need" }, "Autopilot is off. Switch it on in the ", h("a", { class: "link", href: "#/control" }, "Control Room"), " if you want new targets picked automatically."));
  if (!out.length) out.push(h("p", { class: "bn-none" }, "Nothing is waiting for you right now."));
  return h("div", { class: "bn-needs" }, ...out);
}

/** One compact row per stage: plain name, status, count, and whether its quality is measured. Opens the stage's records. */
export function stageRow(st: BrainStage, selected: boolean): HTMLElement {
  const w = word(STAGE_STATUS, st.status);
  return h("a", { class: `bn-row tone-${w.tone}${DARK.has(st.status) ? " bn-dark" : ""}${selected ? " is-selected" : ""}`, href: `#/brain/${st.key}`, "aria-current": selected ? "true" : null },
    h("span", { class: "bn-row-name" }, `${STAGE_PLAIN[st.key]} `, h("small", {}, `(${st.title})`)), badge(w), h("b", {}, String(st.records)),
    h("small", { class: "bn-row-q" }, st.quality.measured ? `Quality measured on ${st.quality.sample}.` : "Quality not measured yet.", st.last_at ? ` Last record ${relativeTime(st.last_at)}.` : " No record yet."));
}

export interface BrainExtra { live?: HTMLElement | null; engines: EngineEvaluation | null; autopilot: Autopilot | null; forge?: Forge | null; library?: Library | null; libraryLoad?: LibraryLoad; mission?: Mission | null; loop?: LoopData | null; board?: Board | null; scoreboard?: Scoreboard | null; readiness?: Readiness | null }
export function brainBody(b: Brain, selected: StageKey | null, extra: BrainExtra = { engines: null, autopilot: null }, hero?: BrainHero): HTMLElement {
  const sel = b.stages.find((x) => x.key === selected) ?? null; const forge = extra.forge ?? null;
  const load: LibraryLoad = extra.libraryLoad ?? (extra.library ? { ok: true, library: extra.library } : { ok: false, title: "Not loaded", detail: "No library record was requested for this page." });
  const library = load.ok ? load.library : null;
  const at = Date.parse(b.generated_at);
  // Grok b06039ef #8 item 2: Loop keeps the summary (overviewTop); the Brain page shows the Live investigation section in its place
  void hero; void at;
  return h("div", { class: "bn" },
    extra.live ?? null,
    readinessBar(extra.readiness ?? null),
    sel ? stageDetail(sel) : null,
    detailsFold(
    brainSection("now", "What it's doing now", [lineList(nowSentences(b, extra.autopilot))],
      h("div", { class: "bn-rows" }, ...b.stages.map((st) => stageRow(st, st.key === selected))),
      h("h3", { class: "bn-h3" }, "Engines and services · from Sentinel"), enginesSummary(extra.engines)),
    librarySection(load),
    brainSection("found", "What it has found", [findingsFunnel(b)],
      h("h3", { class: "bn-h3" }, "Week by week"), historyTable(b), h("h3", { class: "bn-h3" }, "The last 30 days"), progressTable(b), h("h3", { class: "bn-h3" }, "Where leads come from"), sourcesTable(b)),
    brainSection("better", "How it's getting better", [betterLines(b, forge)],
      h("h3", { class: "bn-h3" }, "The Forge"), forgePanel(forge),
      h("h3", { class: "bn-h3" }, "How far each engine can be trusted"), engineCalibrationPanel(b.engine_calibration),
      h("h3", { class: "bn-h3" }, "The Brain's own questions"), brainHypothesesPanel(b.brain_hypotheses),
      h("h3", { class: "bn-h3" }, "Learning"), h("dl", { class: "bn-dl bn-dl-wide" },
        h("dt", {}, "STORED · experience records kept"), h("dd", {}, String(b.summary.learned.stored)),
        h("dt", {}, "LEARNED · models or policies measurably improved by them"), h("dd", {}, String(b.summary.learned.improvements_measured)),
        h("dt", {}, "learned models in use"), h("dd", {}, "0"),
        h("dt", {}, "candidate improvements under evaluation"), h("dd", {}, forge ? String(forge.candidates.filter((c) => c.stage !== "promoted" && c.stage !== "rejected").length) : "not available"),
        h("dt", {}, "Security Knowledge Library"), h("dd", {}, library ? `phase 1: ${library.summary.entries} entries, ${library.summary.real_pairs} real before-and-after pairs, ${library.summary.synthetic_pairs} practice pairs; no engine reads it` : "could not be loaded (see the Security Knowledge Library section above)")),
      h("p", { class: "small muted" }, b.summary.learned.note)),
    brainSection("needs", "Decisions on record", [h("p", { class: "bn-text" }, "What waits for you is at the top of the Loop page. Below: the decisions already recorded.")], decisionsList(b, extra.autopilot))));
}

/** The Forge (GET /v1/brain/forge): how the Brain studies its results and builds better ways to investigate. Records only. */
export interface Forge {
  version: string; rule: string;
  lessons: Array<{ id: string; loop: string; cause: string; observed: string; action: string; check: string; status: string; by: string | null }>;
  loops: Array<{ loop: string; setting: string; candidate: string; questions: number | string; brain_only: number | string; graded_results: number | string; abstention: string; supported: number | string; ai_cost_usd: number; lessons: string[] }>;
  weaknesses: Array<{ id: string; kind: string; statement: string; metric: { name: string; value: string } }>;
  proposals: Array<{ id: string; rule: string; idea: string; addresses: string[]; lessons: string[]; engine_change?: { kind: "extend-existing" | "new-engine"; engines: string[] } }>;
  candidates: Array<{ id: string; kind: string; version: string; incumbent: string | null; stage: string; acts_on: string[]; qualification_suite?: string | null; promotion: { granted: false; missing: string[] } }>;
  qualifications: Array<{ suite: string; verdict: string; label: string; summary: { cases: number; incumbent_pass: number; candidate_pass: number; regressions: string[]; fixed: string[] } }>;
  learning: { lessons_recorded: number; lessons_helped_on_real_code: number; improvements_measured: number };
}
export function isForge(x: unknown): x is Forge { return !!x && typeof x === "object" && Array.isArray((x as Forge).lessons) && Array.isArray((x as Forge).candidates); }
const FORGE_STAGE: Record<string, string> = { building: "BUILDING", built: "BUILT", "qualified-for-real-code-measurement": "QUALIFIED ON SYNTHETIC TWINS", rejected: "REJECTED", "measured-on-real-code": "MEASURED ON REAL CODE", "promotion-requested": "PROMOTION REQUESTED", promoted: "PROMOTED" };
const clip = (t: string, n: number): string => (t.length > n ? `${t.slice(0, n)}…` : t);
export function forgePanel(f: Forge | null | undefined): HTMLElement {
  if (!f) return h("p", { class: "bn-none" }, "The Forge is not available from this release.");
  return h("div", { class: "bn-forge" },
    h("p", { class: "bn-text" }, h("b", {}, f.rule)),
    h("p", { class: "small muted" }, `${plural(f.learning.lessons_recorded, "lesson")} recorded · ${f.learning.lessons_helped_on_real_code} shown to help on real code · improvements measured: ${f.learning.improvements_measured}`),
    h("h4", {}, "Loops · what each turn cost and returned"),
    ...f.loops.map((l) => h("p", { class: "small" }, h("b", {}, `${l.loop} (${l.setting}) `), `${l.candidate}: questions ${l.questions}, Brain-only ${l.brain_only}, couldn't test ${l.abstention}, supported ${l.supported}, AI cost US$${l.ai_cost_usd}; lessons ${l.lessons.join(", ")}`)),
    h("h4", {}, "Weaknesses found in the records"),
    ...f.weaknesses.map((w) => h("p", { class: "small" }, h("span", { class: "badge" }, w.kind), " ", clip(w.statement, 180), h("span", { class: "muted" }, ` (${w.metric.name}: ${w.metric.value})`))),
    h("h4", {}, "Proposals · each cites what it acts on"),
    ...f.proposals.map((p) => h("p", { class: "small" }, h("b", {}, `${p.id} `), p.idea, h("span", { class: "muted" }, ` · addresses ${p.addresses.join(", ")}${p.lessons.length ? ` · lessons ${p.lessons.join(", ")}` : ""}`))),
    h("h4", {}, "Candidates · built by the Brain's loop, never promoted by it"),
    ...f.candidates.map((c) => {
      const q = c.qualification_suite ? f.qualifications.find((x) => x.suite === c.qualification_suite) : undefined;
      return h("div", { class: "bn-card" },
        h("p", {}, h("span", { class: "badge" }, FORGE_STAGE[c.stage] ?? c.stage), " ", h("b", {}, c.version), h("span", { class: "muted" }, c.incumbent ? ` · would replace ${c.incumbent}` : "")),
        h("p", { class: "small muted" }, `Acts on ${c.acts_on.join(", ")}.${q ? ` Synthetic qualification ${q.suite}: incumbent ${q.summary.incumbent_pass}/${q.summary.cases}, candidate ${q.summary.candidate_pass}/${q.summary.cases}, regressions ${q.summary.regressions.length}. ${q.label}.` : ""}`),
        h("p", { class: "small muted" }, `Promotion: not granted. Missing: ${c.promotion.missing.join("; ")}.`));
    }),
    h("h4", {}, "Lessons · status derived from evidence"),
    ...f.lessons.map((l) => h("p", { class: "small" }, h("b", {}, `${l.id} `), h("span", { class: "badge" }, l.status.replace(/-/g, " ")), ` ${lessonPlain(l)}`, h("span", { class: "muted" }, ` · What it changed: ${l.action} · How we will know it helped: ${l.check}`))));
}

export function renderBrain(ctx: Ctx, stage?: string, sub?: string): HTMLElement {
  if (stage === "trace" && sub) {
    const box = h("div", {}, h("p", { class: "muted" }, "Loading…"));
    const show = (t: LeadTrace): void => box.replaceChildren(traceView(t, (path, body) => ctx.api.post<{ trace: LeadTrace }>(`/v1/brain/leads/${encodeURIComponent(sub)}/${path}`, body).then((r) => show(r.trace))));
    void ctx.api.get<LeadTrace>(`/v1/brain/leads/${encodeURIComponent(sub)}`).then(show, (e: unknown) => box.replaceChildren(errorState(e)));
    return h("div", { class: "view" }, h("div", { class: "view-head" }, h("h1", {}, "AgentSmith Brain"), h("p", { class: "muted small" }, "One lead, followed from the moment it was raised to a person's verdict.")), h("div", { class: "bn" }, box));
  }
  const selected = (["lead", "challenge", "reproduction", "adjudication", "experience"] as const).find((k) => k === stage) ?? null;
  const quiet = <T,>(p: Promise<T>): Promise<T | null> => p.then((v) => v, () => null);
  const liveSec = liveInvestigationSection(ctx); // one section per visit: the 30 s refresh re-attaches it, its own 15 s poll keeps it current
  let hero: BrainHero | null = null; // one picture per visit: a refresh updates it in place, so a running replay is not cut off
  const live = livePanel(async () => {
    const [b, engines, autopilot, forge, library, mission, loop, board, scoreboard, readiness] = await Promise.all([ctx.api.get<unknown>("/v1/brain"), quiet(ctx.api.get<EngineEvaluation>("/v1/engine/evaluation")), quiet(ctx.api.get<unknown>("/v1/autopilot")), quiet(ctx.api.get<unknown>("/v1/brain/forge")), loadLibrary(() => ctx.api.get<unknown>("/v1/brain/library")),
      quiet(ctx.api.get<Mission>("/v1/mission")), quiet(ctx.api.get<LoopData>("/v1/loop")), quiet(ctx.api.get<Board>("/v1/bounties/board")), quiet(ctx.api.get<unknown>("/v1/engine/scoreboard")), quiet(ctx.api.get<unknown>("/v1/brain/readiness"))]);
    if (!isBrain(b)) throw new Error("the server returned no brain record");
    return { b, engines: engines && Array.isArray(engines.components) ? engines : null, autopilot: isAutopilot(autopilot) ? autopilot : null, forge: isForge(forge) ? forge : null, libraryLoad: library,
      mission: mission && mission.scout && Array.isArray(mission.scout.recent_runs) ? mission : null, loop: loop && Array.isArray(loop.improvements) && !!loop.efficiency ? loop : null, board: board && Array.isArray(board.items) ? board : null, scoreboard: isScoreboard(scoreboard) ? scoreboard : null, readiness: isReadiness(readiness) ? readiness : null };
  }, (d) => brainBody(d.b, selected, { live: liveSec, engines: d.engines, autopilot: d.autopilot, forge: d.forge, libraryLoad: d.libraryLoad, mission: d.mission, loop: d.loop, board: d.board, scoreboard: d.scoreboard, readiness: d.readiness }, hero ??= brainHero()), { generatedAt: (d) => d.b.generated_at, intervalMs: 30_000 });
  return h("div", { class: "view" }, h("div", { class: "view-head" }, h("h1", {}, "AgentSmith Brain"),
    blurb("brain"), h("p", { class: "muted small" }, "Every number is a count of stored records: no score, no simulation. For the whole pipeline around the Brain, see ", h("a", { href: "#/loop" }, "Loop"), ".")), live);
}

