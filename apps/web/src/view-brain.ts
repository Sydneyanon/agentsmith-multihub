import { h, s } from "./dom.js";
import { blurb } from "./plain.js";
import { backToEngine, badge, errorState } from "./components.js";
import { exactTime, relativeTime } from "./format.js";
import { derived, I, ident, joinR, konst, live, N, nodes, num, pl, plainOf, R, recText, srcText, stepNo, T, type Rich, type Source } from "./num.js";import { livePanel } from "./live.js";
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
import { isReadiness, libraryDetectionPanel, readinessBar, type Readiness } from "./readiness.js";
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
 * Rules of this page: every number shows its source (num.ts) and one the page cannot source says no data; a stage with no rows stays dark; a bright spark stands for a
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
/** the active and idle hints name the API's activity window (ACTIVE_DAYS in apps/api/src/brain/limits.ts); a badge whose hint holds it carries that source */
const stageBadge = (w: Word): HTMLElement => { const b = badge(w); if (/\d/.test(w.hint ?? "")) b.setAttribute("data-src", srcText(konst("ACTIVE_DAYS", "apps/api/src/brain/limits.ts"))); return b; };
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
/** the Brain record's source; a panel rendered on its own (a test, a sub-record) reads it without a record time */
export const brainSrc = (b: unknown): Source => live("GET /v1/brain", b);
const BRAIN0 = brainSrc(null);
/** constants the page states (listed on the CONSTANT list of apps/web/test/no-source-walk.ts) */
const HERE = "apps/web/src/view-brain.ts";
/** the API returns at most this many items per stage (apps/api/src/brain): the page says so when the list is full */
export const ITEMS_CAP = 40;
/** the daily progress record covers this many days (GET /v1/brain progress[]) */
export const PROGRESS_DAYS = 30;
/** hypotheses shown in full; the rest are counted */
export const HYP_SHOWN = 12;
/** the owner's reasoning must be at least this long (the API enforces the same) */
export const MIN_REASONING = 10;
/** a record's value that should be a number: a number, else null (shown as "no data", never as "undefined") */
const nv = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
export function isBrain(b: unknown): b is Brain {
  return !!b && typeof b === "object" && Array.isArray((b as Brain).stages) && (b as Brain).stages.length === 5 && Array.isArray((b as Brain).flow) && !!(b as Brain).summary;
}

/** Number of pulses drawn on a connection: one per record of the last 24 hours, at most `cap` (the label still gives the true count). */
export const pulses = (fired: number, cap = 6): number => Math.max(0, Math.min(cap, Math.floor(fired)));

export function stageDetail(st: BrainStage, src: Source = BRAIN0): HTMLElement {
  const w = word(STAGE_STATUS, st.status);
  return h("section", { class: "bn-detail", id: "bn-detail", "aria-label": `${st.title} records` },
    h("div", { class: "bn-card-top" }, h("h2", {}, stepNo(st.index, 2), ` · ${st.title} · the records`), stageBadge(w)),
    h("p", { class: "small muted" }, "Status rule: ", recText(st.status_rule, src), "."),
    h("dl", { class: "bn-dl bn-dl-wide" }, ...Object.entries(st.counts).flatMap(([k, v]) => [h("dt", {}, COUNT_LABEL[k] ?? words(k)), h("dd", {}, num(v, src))])),
    h("p", { class: `bn-quality ${st.quality.measured ? "is-measured" : ""}` }, h("b", {}, ...(st.quality.measured ? ["QUALITY · MEASURED on ", num(st.quality.sample, src), " "] : ["QUALITY · NOT MEASURED "])), recText(st.quality.text, src)),
    st.items.length ? h("ul", { class: "bn-items" }, ...st.items.map((i) => { const body = [
        h("span", { class: `bn-out tone-${OUTCOME_TONE[i.outcome ?? ""] ?? "grey"}` }, i.outcome ? words(i.outcome) : "recorded"),
        h("span", { class: "bn-text" }, recText(i.text || "(no text)", src)),
        h("span", { class: "bn-meta" }, ...nodes(joinR([i.kind ? [T(words(i.kind), src)] : null, i.source ? [I(i.source)] : null, i.repository ? [I(i.repository)] : null,
          i.evidence !== undefined ? pl(N(i.evidence, src), "evidence span") : null, i.at ? [exactTime(i.at)] : null], " · ")))];
        return h("li", {}, i.lead_id ? h("a", { href: `#/brain/trace/${i.lead_id}`, title: "Follow this lead through every stage" }, ...body)
          : i.run_id ? h("a", { href: `#/mission/run/${i.run_id}`, title: "Open the investigation this record belongs to" }, ...body) : h("div", {}, ...body)); }))
      : h("p", { class: "bn-none" }, `No ${st.title.toLowerCase()} record is stored. This list fills only from real records.`),
    st.items.length >= ITEMS_CAP ? h("p", { class: "small muted" }, "Showing the ", num(ITEMS_CAP, konst("ITEMS_CAP", HERE)), " most recent records.") : null);
}
export function progressTable(b: Brain, src: Source = brainSrc(b)): HTMLElement {
  if (!b.progress.length) return h("p", { class: "bn-none" }, "No lead was stored in the last ", num(PROGRESS_DAYS, konst("PROGRESS_DAYS", HERE)), " days, so there is no trend to show.");
  const cols: Array<[keyof Brain["progress"][number], string]> = [["leads", "Leads"], ["challenged", "Challenged"], ["wrong", "Wrong"], ["survived_challenge", "Passed"], ["reproduced", "Reproduced"], ["confirmed", "Confirmed"], ["lessons", "Lessons"]];
  return h("div", { class: "bn-scroll" }, h("table", { class: "bn-table" },
    h("thead", {}, h("tr", {}, h("th", {}, "Day (UTC)"), ...cols.map(([, l]) => h("th", {}, l)))),
    h("tbody", {}, ...b.progress.map((p) => h("tr", {}, h("th", {}, p.day), ...cols.map(([k]) => h("td", { class: p[k] ? "" : "zero" }, num(nv(p[k]), src))))))),
    h("p", { class: "small muted" }, "Each row is the leads stored that day and where they stand now. A trend needs more than a few days of records; none is drawn until there are."));
}

/** Every week since the first lead, with running totals: is the number of verified findings growing, and what share of settled leads were right? */
export function historyTable(b: Brain, src: Source = brainSrc(b)): HTMLElement {
  if (!b.history.length) return h("p", { class: "bn-none" }, "No lead has ever been stored, so there is no history yet.");
  const last = b.history[b.history.length - 1]!; const adjudicated = b.history.reduce((a, w) => a + w.adjudicated, 0);
  const max = Math.max(1, ...b.history.map((w) => Math.max(w.leads, w.cumulative_verified)));
  return h("div", {},
    h("p", { class: "bn-quality" }, h("b", {}, adjudicated ? "QUALITY · MEASURED " : "QUALITY · NOT MEASURED "),
      ...(adjudicated ? [num(last.cumulative_confirmed, derived(src, "the latest week's cumulative_confirmed")), " of ", num(adjudicated, derived(src, "sum of history[].adjudicated")), " leads judged by a person were confirmed."]
        : ["No lead has been judged by a person, so the quality of findings cannot be stated for any week. Verified counts below include Foundry reproductions awaiting a person."])),
    h("div", { class: "bn-scroll" }, h("table", { class: "bn-table" },
      h("thead", {}, h("tr", {}, ...["Week of (UTC)", "Leads", "Wrong", "Verified", "Confirmed", "Verified to date", "Records stored to date"].map((l) => h("th", {}, l)))),
      h("tbody", {}, ...b.history.map((w) => h("tr", {}, h("th", {}, w.week),
        h("td", { class: w.leads ? "" : "zero" }, h("span", { class: "bn-bar", style: `width:${Math.round((w.leads / max) * 60)}px` }), num(w.leads, src)),
        ...[w.wrong, w.verified, w.confirmed].map((v) => h("td", { class: v ? "" : "zero" }, num(v, src))),
        h("td", { class: w.cumulative_verified ? "bn-good" : "zero" }, h("span", { class: "bn-bar bn-bar-good", style: `width:${Math.round((w.cumulative_verified / max) * 60)}px` }), num(w.cumulative_verified, src)),
        h("td", { class: w.cumulative_lessons ? "" : "zero" }, num(w.cumulative_lessons, src))))))),
    h("p", { class: "small muted" }, ...nodes(pl(N(b.history.length, derived(src, "count of history weeks")), "week")), ` of records. Improvement means "verified to date" rising while "wrong" falls as a share of leads; with fewer than a few weeks this is a record, not a trend.`));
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
  const why = h("textarea", { id: "bn-reasoning", rows: 4, required: true, minlength: MIN_REASONING,maxlength: 2000, placeholder: "Your reasoning and the evidence you relied on" }) as HTMLTextAreaElement;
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
      if (!v || text.length < MIN_REASONING) { msg.replaceChildren("Choose a verdict and write at least ", num(MIN_REASONING, konst("MIN_REASONING", HERE)), " characters of reasoning."); return; }      const more = fields(v); if (typeof more === "string") { msg.textContent = more; return; }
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
export function ledgerRecord(r: LedgerRecord, src: Source = BRAIN0): HTMLElement {
  const b = r.before; const na = (v: number | null, f: "s" | "usd"): Rich => (v === null ? ["NOT ESTIMATED"] : [N(v, src, f)]);
  return h("article", { class: "bn-ledger", "data-stage": r.stage },
    h("p", { class: "bn-meta" }, ...nodes(joinR([[words(r.stage)], [I(`${r.decided_by}${r.policy_version ? ` (${r.policy_version})` : ""}`)], r.at ? [exactTime(r.at)] : null], " · "))),
    h("div", { class: "bn-before" }, h("h4", {}, "BEFORE THE ACTION"),
      h("p", { class: "bn-text" }, recText(b.believed, src)),
      h("p", { class: "bn-text" }, h("b", {}, "Prediction: "), ...nodes(b.prediction ? R`${T(b.prediction.statement, src)} · ${b.prediction.probability === null ? "no probability (not calibrated)" : R`p = ${N(b.prediction.probability, src, "exact")}`} · basis: ${T(b.prediction.basis, src)}` : R`NONE MADE · ${T(b.prediction_absent_reason ?? "", src)}`)),
      h("p", { class: "bn-meta" }, ...nodes(R`expected time ${na(b.expected.seconds, "s")} · expected cost ${na(b.expected.cost_usd, "usd")}${b.expected.information ? R` · expected to establish: ${T(b.expected.information, src)}` : null} · basis: ${T(b.expected.basis, src)}`)),
      h("ul", { class: "bn-rules" }, ...b.options.map((o) => h("li", { class: o.selected ? "ok" : "no" }, h("span", { class: "bn-v" }, o.selected ? "✓" : "–"), ` ${words(o.kind)} `, ident(o.ref.length > 40 ? `${o.ref.slice(0, 8)}…` : o.ref), h("span", { class: "muted small" }, ` · ${o.selected ? "selected" : "skipped"}: `, recText(o.reason, src)))))),
    h("div", { class: "bn-after" }, h("h4", {}, "AFTER"),
      r.after.length === 0 ? h("p", { class: "bn-none" }, "No outcome is recorded yet.") : null,
      ...r.after.map((a) => h("p", { class: "bn-text" }, a.kind === "adjudicated_outcome" ? `Owner verdict later: ${words(a.adjudicated_label ?? "")}` : recText(a.what_happened, src),
        a.kind === "action_result" ? h("span", { class: "bn-meta" }, ...nodes(R` · actual ${a.actual_seconds === null ? "time not recorded" : [N(a.actual_seconds, src, "s")]} · prediction ${a.prediction_correct === null ? "not graded" : a.prediction_correct ? "held" : "did not hold"}${a.explanation ? R` · explanation written afterwards: ${T(a.explanation, src)}` : null}`)) : null))));
}

/** The decisions stored for the investigation: why the target was taken, which engines ran and which did not, and reproduction decisions. */
export function decisionsPanel(d: InvestigationDecisions, src: Source = BRAIN0): HTMLElement {
  const t = d.target; const p = t?.policy ?? null;
  return h("section", { class: "bn-decisions", "aria-label": "Decisions on this investigation" },
    h("h3", { class: "bn-h3" }, "Decisions on this investigation"),
    t ? h("div", {},
      h("p", { class: "bn-text" }, `Target ${t.decision} by `, ident(t.decided_by), ` (${words(t.decided_by_kind)})`, t.at ? ` · ${exactTime(t.at)}` : "", " · ", ident(t.repository), ` · ${words(t.commit_binding)}`),
      p ? h("div", {}, h("p", { class: "bn-meta" }, ...nodes(R`${I(p.version)} · research score ${N(p.research_score, src, "exact")} (${joinR(Object.entries(p.score_components).map(([k, v]) => R`${words(k)} ${N(v, src, "exact")}`), ", ")})`)),
        h("ul", { class: "bn-rules" }, ...p.rules.map((r) => h("li", { class: r.pass ? "ok" : "no" }, h("span", { class: "bn-v" }, r.pass ? "✓" : "✕"), ` ${words(r.rule)}`, r.detail ? h("span", { class: "muted small" }, " · ", recText(r.detail, src)) : null)))) : null)
      : h("p", { class: "bn-none" }, "No target decision is stored for this investigation (it predates the approval records, or was started by hand)."),
    h("table", { class: "bn-table" }, h("thead", {}, h("tr", {}, h("th", {}, "Engine"), h("th", {}, "Ran"), h("th", {}, "Result or reason"))),
      h("tbody", {}, ...d.engines.map((e) => h("tr", { class: e.ran ? "" : "is-skipped" }, h("td", {}, ident(e.engine)), h("td", {}, e.ran ? "yes" : "no"),
        h("td", {}, ...(e.ran ? nodes(R`${words(e.status)}${e.seconds != null ? R` · ${N(e.seconds, src, "s")}` : null}`) : [recText(e.reason ?? "not run", src)])))))),
    ...d.continuations.map((c) => h("p", { class: "bn-text" }, "Reproduction decided by ", ident(c.by), c.at ? ` · ${exactTime(c.at)}` : "", ...(c.leads != null ? [" · ", num(c.leads, src), " lead(s)"] : []), ...(c.decision_id ? [" · decision ", ident(c.decision_id.slice(0, 8))] : []))),
    ...(d.ledger ?? []).map((r) => ledgerRecord(r, src)),
    h("p", { class: "small muted" }, "PREDICTIONS RECORDED BEFORE ACTING: ", d.predictions_recorded === 0 && !d.ledger_installed ? "NOT RECORDED" : num(d.predictions_recorded, src), ". ", recText(d.note, src)));
}
/** One lead followed through all five stages. Every stage is shown; a stage with nothing recorded for this lead says so. */
export function traceView(t: LeadTrace, submit?: (path: "adjudication" | "withdrawal", body: Record<string, string>) => Promise<void>): HTMLElement {
  const src = live(`GET /v1/brain/leads/${t.lead_id}`, t);
  const rec = (r: TraceRecord) => h("li", {}, h("div", {}, h("span", { class: `bn-out tone-${OUTCOME_TONE[r.outcome] ?? "grey"}` }, words(r.outcome)), h("span", { class: "bn-text" }, recText(r.text || "(no text)", src)),
    h("span", { class: "bn-meta" }, ...nodes(joinR([[I(r.by)], r.version ? [I(`v${r.version}`)] : null, r.kind ? [words(r.kind)] : null, r.at ? [exactTime(r.at)] : null], " · ")))));
  const rung = (n: number, title: string, lit: boolean, ...body: Array<Node | null>) => h("li", { class: `bn-rung ${lit ? "is-lit" : "is-dark"}`, "data-rung": title.toLowerCase() },
    h("div", { class: "bn-rung-head" }, h("span", { class: "bn-rung-dot" }, stepNo(n, 2)), h("h3", {}, title), h("span", { class: "bn-rung-state" }, lit ? "recorded" : "nothing recorded")), ...body);
  const none = (text: string) => h("p", { class: "bn-none" }, recText(text, src));
  const repro = [...t.reproduction.evaluations]; const steps = t.reproduction.steps;
  return h("section", { class: "bn-trace", "aria-label": "One lead through the truth loop" },
    h("div", { class: "bn-card-top" }, h("h2", {}, "One lead, followed through the loop"), h("span", { class: `badge tone-${OUTCOME_TONE[t.standing] ?? "grey"}` }, words(t.standing))),
    h("p", { class: "bn-meta" }, "investigation ", ident(t.investigation_id), " · lead ", ident(t.lead_id), " · ", h("a", { class: "link", href: `#/mission/run/${t.investigation_id}` }, "open the investigation ▸")),
    h("ol", { class: "bn-rungs" },
      rung(1, "Lead", true, h("p", { class: "bn-text" }, recText(t.lead.claim, src)),
        h("p", { class: "bn-meta" }, ...nodes(joinR([[T(words(t.lead.class), src)], [I(`${t.lead.by} v${t.lead.version}`)], [words(t.lead.by_kind)], t.lead.repository ? [I(`${t.lead.repository}${t.lead.commit ? ` @ ${t.lead.commit.slice(0, 8)}` : ""}`)] : null, t.lead.at ? [exactTime(t.lead.at)] : null], " · "))),
        t.lead.evidence.length ? h("p", { class: "bn-spans" }, ...t.lead.evidence.map((e) => h("code", { "data-ident": "" }, `${e.path}:${e.from}${e.to !== e.from ? `-${e.to}` : ""}`))) : none("No code evidence is cited.")),
      rung(2, "Challenge", t.challenge.length > 0, t.challenge.length ? h("ul", { class: "bn-items" }, ...t.challenge.map(rec)) : none("This lead has not been challenged."),
        t.other_reviews.length ? h("ul", { class: "bn-items" }, ...t.other_reviews.map(rec)) : null),
      rung(3, "Reproduction", repro.length + steps.length > 0, repro.length ? h("ul", { class: "bn-items" }, ...repro.map(rec)) : none(steps.length ? "A reproduction step exists for this investigation; no test result is recorded for this lead." : "No reproduction was attempted for this lead."),
        steps.length ? h("p", { class: "bn-meta" }, ident(steps.map((x) => `${x.key}: ${x.status}`).join(" · "))) : null),
      rung(4, "Adjudication", t.adjudication.length > 0, t.adjudication.length ? h("ul", { class: "bn-items" }, ...t.adjudication.map(rec)) : none("No person has judged this lead."), submit ? verdictForm(t, submit) : null),
      rung(5, "Experience", t.experience.records.length > 0, t.experience.records.length ? h("ul", { class: "bn-items" }, ...t.experience.records.map(rec)) : none(t.experience.note))),
    independentChecks(t.independent_checks),
    t.decisions ? decisionsPanel(t.decisions, src) : null,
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
export function engineProfileCard(p: EngineProfileView, src: Source = BRAIN0): HTMLElement {
  const dev = p.development; const prod = p.production;
  const n = (v: unknown) => N(nv(v), src); const len = (v: unknown, what: string) => N(strs(v).length, derived(src, `count of ${what}`));
  const devLine: Rich = !dev ? ["No development baseline record."]
    : p.role === "produce" ? R`${len(dev["matched_strict"], "development.matched_strict")} documented bugs flagged · ${len(dev["missed"], "development.missed")} missed · ${n(dev["leads"])} leads, ${n(dev["leads_on_no_key_item"])} of them never adjudicated · precision NOT MEASURED`
    : R`${n(dev["attempts"])} attempts: ${n(dev["supports"])} supported, ${n(dev["weakens"])} weakened, ${n(dev["abstained"])} couldn't test`;
  const cell = (c: EngineClassCell): HTMLElement => { const d = c.development;
    const devText: Rich = !d ? ["no record"] : "documented_bugs" in d ? (Number(d["documented_bugs"]) === 0 ? R`${n(d["leads"])} leads · no documented bug of this class` : R`${n(d["flagged"])} of ${n(d["documented_bugs"])} flagged${strs(d["missed"]).length ? R` · missed ${T(strs(d["missed"]).join(", "), src)}` : null} · ${T(typeof d["exposure"] === "string" ? d["exposure"] : "", src)}`)
      : R`${n(d["attempts"])} attempts · ${n(d["supports"])} supported · ${n(d["abstained"])} couldn't test`;
    return h("tr", {}, h("th", {}, words(c.class), c.declared ? null : h("small", {}, " not declared")), h("td", {}, ...nodes(devText)),
      h("td", { class: c.adjudicated.n ? "" : "zero" }, ...nodes(c.adjudicated.n ? R`${N(c.adjudicated.confirmed, src)} confirmed · ${N(c.adjudicated.false_positive, src)} false positive${c.adjudicated.other ? R` · ${N(c.adjudicated.other, src)} other` : null}` : [N(c.adjudicated.n, src)])),
      h("td", {}, ...(c.reliability === "NOT MEASURED" ? [h("span", { class: "bn-nm", title: c.reliability_missing.join("; "), "data-src": srcText(src) }, "NOT MEASURED"), h("small", { class: "muted" }, " ", recText(c.reliability_missing.join("; "), src))]
        : nodes(R`${N(c.reliability.confirmed_of_adjudicated, src, "fixed2")} (n = ${N(c.reliability.n, src)})`)))); };
  const prodLine: Rich | null = prod ? R`${prod.steps.length ? joinR(prod.steps.map((x) => R`${N(x.n, src)} ${words(x.status)}`), ", ") : "no step recorded"}${prod.median_seconds !== null ? R` · median ${N(prod.median_seconds, src, "s")}` : null} · ${N(prod.leads, src)} leads · ${N(prod.evaluations.supports, src)} supports, ${N(prod.evaluations.weakens, src)} weakens, ${N(prod.evaluations.abstained, src)} couldn't test · ${N(prod.adjudicated, src)} judged by a person` : null;
  return h("details", { class: "bn-engine", "data-engine": p.id },
    h("summary", {}, h("span", { class: "bn-eng-name" }, ident(p.name)), h("span", { class: `badge tone-${p.available_here.available ? "green" : "grey"}` }, p.available_here.available ? "available here" : "not available here"),
      h("span", { class: "bn-meta" }, ...nodes(joinR([[ROLE_WORD[p.role] ?? p.role], p.version ? [I(`v${p.version}`)] : null, p.analysis_family ? R`family ${I(p.analysis_family)}` : null], " · ")))),
    h("dl", { class: "bn-dl bn-dl-wide" },
      h("dt", {}, "DECLARED · classes"), h("dd", {}, p.declared.classes.length ? p.declared.classes.map(words).join(", ") : "none declared"),
      h("dt", {}, "AVAILABILITY"), h("dd", {}, recText(p.available_here.reason, src)),
      h("dt", {}, "INDEPENDENCE"), h("dd", {}, ...(p.shares_family_with.length ? ["shares its analysis family with ", ident(p.shares_family_with.join(", ")), ": agreement with them is not independent"] : [p.analysis_family ? "no other engine shares its analysis family" : "not recorded"])),
      h("dt", {}, "PRODUCTION · stored here"), h("dd", {}, ...(prodLine ? nodes(prodLine) : ["not read"])),
      h("dt", {}, "DEVELOPMENT · one public repository"), h("dd", {}, ...nodes(devLine)),
      h("dt", {}, "MEASURED · registered"), h("dd", {}, ...(p.measured.length ? nodes(R`${pl(N(p.measured.length, derived(src, "count of measured[]")), "measurement")} under Sentinel`) : ["NOT MEASURED"]))),
    p.by_class.length ? h("div", { class: "bn-scroll" }, h("table", { class: "bn-table" },
      h("thead", {}, h("tr", {}, ...["Class", "Development baseline", "Owner verdicts on its leads", "Reliability"].map((l) => h("th", {}, l)))), h("tbody", {}, ...p.by_class.map(cell)))) : null,
    p.weaknesses.length ? h("ul", { class: "bn-weak" }, ...p.weaknesses.map((w) => h("li", {}, h("span", { class: "bn-meta" }, recText(w.basis, src), " · "), recText(w.weakness, src)))) : h("p", { class: "bn-none" }, "No weakness is recorded."));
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
export function brainHypothesisCard(x: BrainHypothesisView, src: Source = BRAIN0): HTMLElement {
  const list = (title: Rich, items: Rich[]) => h("div", {}, h("h4", {}, ...nodes(title)), h("ul", { class: "bn-rules" }, ...items.map((i) => h("li", {}, ...nodes(i)))));
  const recs = (xs: string[]): Rich[] => xs.map((t) => [T(t, src)]);
  const engines = x.engine_leads_on_these_functions;
  return h("article", { class: "bn-hypothesis", "data-rule": x.rule },
    h("p", { class: "bn-meta" }, `${x.experiment?.result ? "TESTED LOCALLY (a measurement, not a verdict)" : x.experiment ? "PREDICTION RECORDED, NOT YET TESTED" : "UNTESTED QUESTION"} · `, ident(x.rule), " · confidence ", recText(x.confidence.value, src)),
    x.experiment ? h("div", { class: "bn-before" }, h("h4", {}, "PREDICTION RECORDED BEFORE THE TEST"), h("p", { class: "bn-text" }, `${exactTime(x.experiment.predicted_at)} · `, recText(x.prediction.statement, src))) : null,
    x.experiment?.result ? h("div", { class: "bn-after" }, h("h4", {}, "RESULT RECORDED AFTER"), h("p", { class: "bn-text" }, x.experiment.result_at ? `${exactTime(x.experiment.result_at)} · ` : "", recText(x.experiment.result, src)),
      h("p", { class: "bn-text" }, h("b", {}, x.experiment.prediction_correct === null ? "Prediction not graded." : x.experiment.prediction_correct ? "The prediction held." : "The prediction did not hold."))) : null,
    h("p", { class: "bn-text" }, h("b", {}, recText(x.claim, src))),
    list(["WHY THE BRAIN ASKS"], [...recs(x.mechanism), ...x.supporting_evidence.map((e): Rich => R`${T(e.fact, src)}${e.at[0] ? R` (${I(`${e.at[0].file}:${e.at[0].line_start}`)})` : null}`)]),
    list(["WHAT MUST ALSO BE TRUE (NOT CHECKED)"], recs(x.preconditions)),
    list(["OTHER EXPLANATIONS"], recs(x.alternative_explanations)),
    list(["WHAT WOULD DISPROVE IT"], recs(x.disproved_by)),
    list([`PROPOSED TEST · ${x.proposed_experiment.runnable_here ? "can run here" : "CANNOT RUN HERE"}`], recs([...x.proposed_experiment.steps, ...(x.proposed_experiment.why_not ? [x.proposed_experiment.why_not] : [])])),
    h("p", { class: "small muted" }, ...nodes(R`Prediction recorded with the question: ${T(x.prediction.statement, src)} ${x.prediction.probability === null ? "No probability (not calibrated)." : R`p = ${N(x.prediction.probability, src, "exact")}.`} Impact: ${T(x.expected_impact, src)} Cost: ${T(x.expected_cost, src)} ${T(x.confidence.justification, src)}`)),
    h("p", { class: "small muted" }, ...nodes(typeof engines === "string" ? R`Engine leads on these functions: ${T(engines, src)}` : engines.length === 0 ? ["No engine raised a lead on either function."]
      : R`An engine also raised a lead on one of these functions: ${I(engines.join(", "))}${x.engine_leads_by_function ? R` (on the first function: ${N(x.engine_leads_by_function.first.length, derived(src, "count of engine_leads_by_function.first"))}; on the guarded function: ${N(x.engine_leads_by_function.guarded.length, derived(src, "count of engine_leads_by_function.guarded"))})` : null}.`)));
}
/** The Brain's own hypotheses across the most recent investigations. Counts are of questions asked; none is a result. */
export function brainHypothesesPanel(b: BrainHypotheses | undefined, src: Source = BRAIN0): HTMLElement {
  if (!b) return h("p", { class: "bn-none" }, "The Brain's own hypotheses are not available from this release.");
  const all = b.investigations.flatMap((i) => i.hypotheses);
  return h("div", { class: "bn-hypotheses" },
    h("p", { class: "bn-text" }, h("b", {}, ...nodes(pl(N(b.generated, src), "question")), " asked"), ...nodes(R` across the ${pl(N(b.investigations_read, src), "most recent investigation")} with a stored model · tested: ${N(b.tested, src)} · counted as discoveries: ${N(b.counted_as_discoveries, src)} · stored as leads: ${N(b.stored_as_leads, src)}`)),
    h("p", { class: "small muted" }, recText(b.note, src), " (", ident(b.version), ")"),
    ...b.investigations.filter((i) => !i.available).map((i) => h("p", { class: "bn-none" }, "Investigation ", ident(i.run_id.slice(0, 8)), ": no questions, because ", recText(i.reason ?? "its model is unavailable", src), ".")),
    b.investigations_read > 0 && all.length === 0 ? h("p", { class: "bn-none" }, "The rule found nothing to ask about these targets. That is not evidence they are safe: it asks one kind of question.") : null,
    ...b.investigations.filter((i) => i.comparison && i.hypotheses.length > 0).map((i) => { const c = i.comparison!; return h("p", { class: "small muted" }, ...nodes(
      R`Investigation ${I(i.run_id.slice(0, 8))} against engine leads, by function: ${N(c.overlap, src)} of ${pl(N(c.brain_questions, src), "question")} on a function an engine also flagged, ${N(c.brain_only, src)} on functions no engine flagged, ${N(c.engine_only, src)} flagged functions the Brain asked nothing about. Tested ${N(c.tested, src)} (supported ${N(c.supported, src)}, not supported ${N(c.not_supported, src)}, not applicable ${N(c.not_applicable, src)}), untested ${N(c.untested, src)}, judged by a person ${N(c.adjudicated, src)}. False positives ${T(c.false_positives, src)}; misses ${T(c.misses, src)}. ${T(c.note, src)}`)); }),
    ...all.slice(0, HYP_SHOWN).map((x) => brainHypothesisCard(x, src)),
    all.length > HYP_SHOWN ? h("p", { class: "small muted" }, num(all.length - HYP_SHOWN, derived(src, "count of hypotheses minus HYP_SHOWN shown")), " more not shown.") : null);
}

/** The Brain's engine calibration: profiles, the routing rule's choice, and cross-engine agreement. Counts and stated gaps; no score. */
export function engineCalibrationPanel(c: EngineCalibration | undefined, src: Source = BRAIN0): HTMLElement {
  if (!c) return h("p", { class: "bn-none" }, "Engine calibration is not available from this release.");
  const x = c.cross_engine;
  return h("div", { class: "bn-calibration" },
    h("p", { class: "bn-text" }, h("b", {}, "Conditional reliability: "), ...nodes(c.reliability.measured === 0 ? ["NOT MEASURED"] : R`${N(c.reliability.measured, src)} of ${N(c.reliability.cells, src)} engine-and-class cells measured`),
      ...nodes(R` · ${pl(N(c.reliability.adjudicated_outcomes, src), "adjudicated outcome")} stored across ${N(c.reliability.cells, src)} engine-and-class cells.`)),
    h("p", { class: "small muted" }, recText(c.reliability.rule, src)),
    ...c.profiles.map((p) => engineProfileCard(p, src)),
    h("h3", {}, "Routing rule · ", ident(c.router.version), ` · ${c.router.learned ? "learned" : "fixed rules, nothing learned"}`),
    h("ul", { class: "bn-rules" }, ...c.router.unattended_run_here.map((r) => h("li", { class: r.selected ? "ok" : "no" }, h("span", { class: "bn-v" }, r.selected ? num(r.order, src) : "–"), " ", ident(r.engine),
      h("span", { class: "muted small" }, ` · ${r.selected ? "selected" : "skipped"} (`, ident(r.rule), "): ", recText(r.reason, src))))),
    h("p", { class: "small muted" }, recText(c.router.note, src)),
    h("h3", {}, "Across engines"),
    x.functions_with_leads === 0 ? h("p", { class: "bn-none" }, "No lead with a recorded function is stored.")
      : h("p", { class: "bn-text" }, ...nodes(R`${pl(N(x.functions_with_leads, src), "function")} with leads · flagged by one engine only: ${x.by_one_engine.length ? joinR(x.by_one_engine.map((e) => R`${I(e.engine)} ${N(e.functions, src)}`), ", ") : "none"} · flagged by engines of different families: ${N(x.cross_family_agreement, src)} · by engines of one family only: ${N(x.same_family_only_agreement, src)}`)),
    h("p", { class: "small muted" }, recText(x.note, src)));
}
/** For one lead: which checks would be independent of the engine that raised it. */
export function independentChecks(checks: LeadCheck[] | undefined, src: Source = BRAIN0): HTMLElement | null {
  if (!checks || !checks.length) return null;
  return h("div", { class: "bn-checks" }, h("h3", {}, "Who can check this lead independently"),
    h("ul", { class: "bn-rules" }, ...checks.map((c) => h("li", { class: c.covers_class && c.relation === "cross-family" ? "ok" : "no" }, h("span", { class: "bn-v" }, c.covers_class && c.relation === "cross-family" ? "✓" : "–"), " ", ident(c.engine),
      h("span", { class: "muted small" }, " · ", recText(c.note, src), c.covers_class ? (c.available_here ? " · available here" : " · not available here") : "")))));
}

export function sourcesTable(b: Brain, src: Source = brainSrc(b)): HTMLElement {
  if (!b.sources.length) return h("p", { class: "bn-none" }, "No engine or agent has produced a stored lead.");
  return h("div", { class: "bn-scroll" }, h("table", { class: "bn-table" },
    h("thead", {}, h("tr", {}, ...["Source of leads", "Leads", "Refuted", "False +", "Open", "Reproduced", "Confirmed"].map((l) => h("th", {}, l)))),
    h("tbody", {}, ...b.sources.map((r) => h("tr", {}, h("th", {}, ident(r.source), h("small", {}, ` ${words(r.kind)}`)), ...[r.leads, r.refuted, r.false_positive, r.open, r.reproduced, r.confirmed].map((v) => h("td", { class: v ? "" : "zero" }, num(v, src))))))),
    h("p", { class: "small muted" }, "Counts from this database, not rates: precision and recall need adjudicated outcomes and are shown, where measured, under Full measurements."));
}
/** Engines and machines, from Sentinel's registry (GET /v1/engine/evaluation): one line each, linking to the full evidence. */
export function enginesSummary(e: EngineEvaluation | null): HTMLElement {
  if (!e) return h("p", { class: "bn-none" }, "Engine evaluation could not be loaded. Open Full measurements for engine evidence.");
  const src = live("GET /v1/engine/evaluation", e);
  // "12 / 38 = 31.6% (95% CI 17.5–48.7%)": the registry's own numbers; 95 names the interval the record holds (interval95)
  const value = (m: EngineEvaluation["components"][number]["metrics"][number]["measurements"][number]): Rich =>
    R`${N(m.numerator, src)} / ${N(m.denominator, src)} = ${N(m.value, src, "pct1")} (${N(95, konst("interval95", "apps/web/src/types.ts (EvalMeasurement.interval95)"))}% CI ${N(m.interval95.lower, src, "pct1")}–${N(m.interval95.upper, src, "pct1")})`;
  return h("div", {},
    h("ul", { class: "bn-engines" }, ...e.components.map((c) => { const heads = headline(c); const first = heads[0];
      return h("li", {}, h("a", { href: `#/engines/${c.component.id}` }, h("span", { class: "bn-eng-name" }, ident(c.component.name)), badge(word(INTEGRATION, c.component.integration)),
        h("span", { class: "bn-eng-val" }, ...(first ? [recText(e.metrics.find((d) => d.id === first.metric)?.label ?? first.metric, src), ": ", ...nodes(value(first)), " · ", recText(first.label, src)] : ["NOT MEASURED"])),
        h("span", { class: "bn-meta" }, first ? ident(`${first.engine_version} · ${first.source.path}`) : recText(c.component.status, src)))); })),
    h("h3", { class: "bn-h3" }, "Machines and services"),
    h("ul", { class: "bn-engines" }, ...e.machines.map((m) => { const meta = joinR([m.build?.commit ? R`commit ${I(m.build.commit.slice(0, 7))}` : null, m.detail ? [T(m.detail, src)] : null, m.last_run ? [`last run ${relativeTime(m.last_run.started_at)}`] : null], " · ");
      return h("li", {}, h("div", {}, h("span", { class: "bn-eng-name" }, ident(m.name)), badge(word(MACHINE_STATE, m.state)),
        h("span", { class: "bn-meta" }, ...(meta.length ? nodes(meta) : [ident(m.source)])))); })),
    h("p", { class: "small muted" }, "Registry ", ident(e.registry.version), ": ", num(e.registry.measurements, src), " committed measurements. Collective performance (engines combined, against the strongest single engine and a placebo) is NOT MEASURED: no approved benchmark has been run. ",
      h("a", { class: "link", href: "#/engines" }, "Full measurements ▸")));
}

/** The decisions that are recorded today: the autopilot's target decisions, including the refusals and the rule that refused. */
export function decisionsList(b: Brain, a: Autopilot | null, src: Source = brainSrc(b)): HTMLElement {
  const d = b.ledger.target_decisions; const verdicts = a?.verdicts ?? []; const asrc = live("GET /v1/autopilot", a);
  return h("div", {},
    h("dl", { class: "bn-dl bn-dl-wide" }, h("dt", {}, "target decisions recorded"), h("dd", {}, d.recorded ? num(d.approved + d.refused, derived(src, "ledger.target_decisions.approved + refused")) : "not recorded"),
      h("dt", {}, "approved (investigated)"), h("dd", {}, num(d.approved, src)), h("dt", {}, "refused (not investigated, with the rule)"), h("dd", {}, num(d.refused, src)),
      h("dt", {}, "predictions recorded before an outcome"), h("dd", {}, num(b.ledger.predictions_recorded, src)),
      h("dt", {}, "per-lead action decisions (which engine, what was skipped, why it stopped)"), h("dd", {}, "not recorded")),
    verdicts.length ? h("ul", { class: "bn-items" }, ...verdicts.slice(0, 12).map((v) => { const body = [
        h("span", { class: `bn-out tone-${v.verdict === "pass" ? "green" : "grey"}` }, v.verdict === "pass" ? "investigate" : "skip"),
        h("span", { class: "bn-text" }, recText(v.project_name, asrc), " · ", ident(v.repository)),
        h("span", { class: "bn-meta" }, v.verdict === "pass" ? `run ${v.run_status ?? "approved"}` : recText(v.failed.map(ruleText).join(", "), asrc), " · score ", num(v.research_score, asrc, "fixed1"), ` · ${exactTime(v.evaluated_at)}`)];
        return h("li", {}, v.run_id ? h("a", { href: `#/mission/run/${v.run_id}` }, ...body) : h("div", {}, ...body)); })) : null,
    h("p", { class: "small muted" }, recText(b.ledger.note, src)));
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
/** the same, as rich text: a recorded action is the record's text, with its source */
const lessonRich = (l: { id: string; cause: string; action: string }, src: Source | null): Rich => (LESSON_PLAIN[l.id] ? [LESSON_PLAIN[l.id]!] : R`${CAUSE_PLAIN[l.cause] ?? words(l.cause)}: ${T(l.action, src)}`);const upper = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1);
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
const lineList = (items: Rich[]): HTMLElement => h("ul", { class: "bn-lines" }, ...items.map((t) => h("li", {}, ...nodes(t))));
/** What it's doing now: one sentence per active thing, from the records of the window. Each number keeps its source. */
export function nowRich(b: Brain, a: Autopilot | null, src: Source = brainSrc(b)): Rich[] {
  const win = N(b.window_hours, src); const out: Rich[] = [];
  const say: Record<StageKey, [string, string]> = { lead: ["new lead", " (possible bugs) raised by the engines"], challenge: ["automatic check", " run against leads"],
    reproduction: ["test result", " from re-running leads as real exploits"], adjudication: ["verdict", " recorded by a person"], experience: ["lesson record", " kept"] };
  for (const st of b.stages) if (st.fired_24h > 0) { const [w, rest] = say[st.key]; out.push(R`${pl(N(st.fired_24h, src), w)}${rest} in the last ${win} hours.`); }
  if (!out.length) { const last = b.stages.map((x) => x.last_at).filter((x): x is string => !!x).sort().pop();
    out.push(R`Quiet: nothing new was written in the last ${win} hours.${last ? ` The latest record is from ${relativeTime(last)}.` : " No record has been written yet."}`); }
  const pending = stageOf(b, "reproduction").counts["pending"] ?? 0; if (pending) out.push(R`${pl(N(pending, src), "test")} queued or running right now.`);
  const m = b.summary.suspects;
  if (m.open_leads) out.push(R`${pl(N(m.open_leads, src), "lead")} still open: ${N(m.unchallenged, src)} not checked yet, ${N(m.unresolved, src)} checked but unsettled, ${N(m.survived_challenge, src)} passed the checks and wait for a test or a person.`);
  const c = a?.control; const asrc = live("GET /v1/autopilot", a);
  if (c) out.push(c.enabled ? R`Autopilot is on: it started ${N(c.started_last_24h, asrc)} of up to ${N(c.daily_cap, asrc)} investigations a day in the last ${N(24, konst("started_last_24h", "apps/web/src/view-autopilot.ts (Autopilot.control.started_last_24h)"))} hours.` : ["Autopilot is off: no new target is picked automatically."]);
  return out;
}
/** the same sentences as plain text */
export const nowSentences = (b: Brain, a: Autopilot | null): string[] => nowRich(b, a).map(plainOf);

/** What it has found: raised -> checked -> verified -> confirmed by a person, plus what was proved wrong. Counts only. */
export function findingsFunnel(b: Brain, src: Source = brainSrc(b)): HTMLElement {
  const m = b.summary; const raised = stageOf(b, "lead").records; const checked = stageOf(b, "challenge").counts["leads_challenged"];
  const steps: Array<[string, number | null, Rich]> = [
    ["Possible bugs raised", raised, ["by the engines and agents"]],
    ["Checked automatically", checked ?? null, checked === undefined ? ["not recorded"] : R`${N(stageOf(b, "challenge").counts["refuted"] ?? 0, src)} of them disproved by a check`],
    ["Verified", m.verified.total, R`${N(m.verified.reproduced, src)} reproduced by a test, waiting for a person`],
    ["Confirmed by a person", m.verified.confirmed_by_a_person, [m.verified.confirmed_by_a_person ? "real bugs, by your verdict" : "no confirmed bug yet"]]];
  const bar = (n: number | null) => h("span", { class: "bn-fbar", "aria-hidden": "true" }, h("i", { style: `width:${raised && n ? Math.max(2, Math.round((n / raised) * 100)) : 0}%` }));
  const w = m.wrong; const lq = stageOf(b, "lead").quality;
  return h("div", { class: "bn-funnel" },
    h("ol", { class: "bn-fsteps" }, ...steps.map(([label, n, note], i) => h("li", { class: n ? "is-lit" : "is-dark", "data-step": i },
      h("span", { class: "bn-fl" }, label), h("b", {}, n === null ? "—" : num(n, src)), bar(n), h("small", {}, ...nodes(note))))),
    h("p", { class: "bn-wrong" }, h("b", {}, "Proved wrong: ", num(w.total, src)), ...nodes(R` · ${N(w.refuted_by_a_check, src)} disproved by a check · ${pl(N(w.false_positives, src), "false alarm")} found by a person · ${N(w.withdrawn, src)} withdrawn`)),
    h("p", { class: "small muted" }, "Bugs it missed: ", w.missed_vulnerabilities === null ? "not measured yet" : num(w.missed_vulnerabilities, src), ". How often it is right: ", lq.measured ? recText(lq.text, src) : "not measured yet, because no person has judged its leads", "."));
}

/** How it's getting better: the Forge, engine trust and its own questions, in a few plain lines. */
export function betterLines(b: Brain, f: Forge | null, src: Source = brainSrc(b)): HTMLElement {
  const out: Array<Node | null> = []; const fsrc = forgeSrc(f);
  if (f) {
    out.push(h("p", { class: "bn-text" }, h("b", {}, ...nodes(pl(N(f.learning.lessons_recorded, fsrc), "lesson"))), " learned from its own mistakes; ", num(f.learning.lessons_helped_on_real_code, fsrc), " shown to help on real code so far."));
    if (f.lessons.length) out.push(lineList(f.lessons.slice(0, 3).map((l) => lessonRich(l, fsrc))));
    out.push(h("p", { class: "bn-text" }, h("b", {}, ...(f.candidates.length ? nodes(R`Building ${pl(N(f.candidates.length, derived(fsrc, "count of candidates")), "better engine")}: `) : ["No better engine is being built. "])),
      ...nodes(joinR(f.candidates.map((c) => R`${CANDIDATE_PLAIN[c.id] ?? [I(c.version)]}, ${FORGE_PLAIN[c.stage] ?? words(c.stage)}`), "; "))));
    const promoted = f.candidates.filter((c) => c.stage === "promoted").length;
    out.push(h("p", { class: "bn-gate" }, ...(promoted ? nodes(R`${pl(N(promoted, derived(fsrc, "count of candidates at stage promoted")), "engine")} promoted with the owner, an independent reviewer and a blind test in agreement.`) : ["Nothing promoted yet: the owner, an independent reviewer and a blind test must all agree first."])));
  } else out.push(h("p", { class: "bn-none" }, "The Forge is not available from this release."));
  const c = b.engine_calibration; const q = b.brain_hypotheses;
  out.push(lineList([
    c ? R`How far to trust each engine: ${c.reliability.measured === 0 ? "not measured yet" : R`${N(c.reliability.measured, src)} of ${N(c.reliability.cells, src)} engine-and-bug-type pairs measured`} (${pl(N(c.reliability.adjudicated_outcomes, src), "verdict")} by a person so far).` : ["How far to trust each engine: not available from this release."],
    q ? R`Its own questions about the code: ${N(q.generated, src)} asked, ${N(q.tested, src)} tested, ${N(q.counted_as_discoveries, src)} counted as a discovery.` : ["Its own questions: not available from this release."],
    R`${pl(N(b.summary.learned.stored, src), "record")} kept; ${N(b.summary.learned.improvements_measured, src)} measured improvements. Keeping records is not the same as learning.`]));
  return h("div", { class: "bn-better" }, ...out);
}

/** What it needs from you: leads waiting for your verdict, engines asking for promotion, the autopilot switch. */
export function needsLines(b: Brain, a: Autopilot | null, f: Forge | null, src: Source = brainSrc(b)): HTMLElement {
  const out: Array<Node | null> = []; const fsrc = forgeSrc(f);
  const counted = stageOf(b, "adjudication").counts["awaiting_a_person"];
  const waiting = counted ?? b.summary.verified.reproduced + b.summary.suspects.survived_challenge;
  const wsrc = counted === undefined ? derived(src, "verified.reproduced + suspects.survived_challenge") : src;
  if (waiting) {
    const items = stageOf(b, "lead").items.filter((i) => i.lead_id && (i.outcome === "reproduced" || i.outcome === "survived_challenge")).slice(0, 3);
    out.push(h("p", { class: "bn-need" }, h("b", {}, ...nodes(R`${pl(N(waiting, wsrc), "lead")} ${waiting === 1 ? "waits" : "wait"} for your verdict.`)), " Open one, read the evidence and record your verdict."),
      items.length ? h("ul", { class: "bn-items" }, ...items.map((i) => h("li", {}, h("a", { href: `#/brain/trace/${i.lead_id}` }, h("span", { class: `bn-out tone-${OUTCOME_TONE[i.outcome ?? ""] ?? "grey"}` }, i.outcome === "reproduced" ? "reproduced" : "passed checks"),
        h("span", { class: "bn-text" }, recText(i.text || "(no text)", src)), h("span", { class: "bn-meta" }, ...nodes(joinR([i.repository ? [I(i.repository)] : null, i.at ? [relativeTime(i.at)] : null], " · ")), i.repository || i.at ? null : "lead"))))) : null);
  }
  for (const c of f?.candidates.filter((x) => x.stage === "promotion-requested") ?? []) out.push(h("p", { class: "bn-need" }, h("b", {}, ident(c.version), " asks to be promoted."), " Still missing: ", recText(c.promotion.missing.join("; "), fsrc), "."));
  if (a?.control && !a.control.enabled) out.push(h("p", { class: "bn-need" }, "Autopilot is off. Switch it on in the ", h("a", { class: "link", href: "#/control" }, "Control Room"), " if you want new targets picked automatically."));
  if (!out.length) out.push(h("p", { class: "bn-none" }, "Nothing is waiting for you right now."));
  return h("div", { class: "bn-needs" }, ...out);
}

/** One compact row per stage: plain name, status, count, and whether its quality is measured. Opens the stage's records. */
export function stageRow(st: BrainStage, selected: boolean, src: Source = BRAIN0): HTMLElement {
  const w = word(STAGE_STATUS, st.status);
  return h("a", { class: `bn-row tone-${w.tone}${DARK.has(st.status) ? " bn-dark" : ""}${selected ? " is-selected" : ""}`, href: `#/brain/${st.key}`, "aria-current": selected ? "true" : null },
    h("span", { class: "bn-row-name" }, `${STAGE_PLAIN[st.key]} `, h("small", {}, `(${st.title})`)), stageBadge(w), h("b", {}, num(st.records, src)),
    h("small", { class: "bn-row-q" }, ...(st.quality.measured ? ["Quality measured on ", num(st.quality.sample, src), "."] : ["Quality not measured yet."]), st.last_at ? ` Last record ${relativeTime(st.last_at)}.` : " No record yet."));
}
export interface BrainExtra { live?: HTMLElement | null; engines: EngineEvaluation | null; autopilot: Autopilot | null; forge?: Forge | null; library?: Library | null; libraryLoad?: LibraryLoad; mission?: Mission | null; loop?: LoopData | null; board?: Board | null; scoreboard?: Scoreboard | null; readiness?: Readiness | null }
export function brainBody(b: Brain, selected: StageKey | null, extra: BrainExtra = { engines: null, autopilot: null }, hero?: BrainHero): HTMLElement {
  const sel = b.stages.find((x) => x.key === selected) ?? null; const forge = extra.forge ?? null;
  const load: LibraryLoad = extra.libraryLoad ?? (extra.library ? { ok: true, library: extra.library } : { ok: false, title: "Not loaded", detail: "No library record was requested for this page." });
  const library = load.ok ? load.library : null; const src = brainSrc(b); const fsrc = forgeSrc(forge); const lsrc = live("GET /v1/brain/library", library);
  // Grok b06039ef #8 item 2: Loop keeps the summary (overviewTop); the Brain page shows the Live investigation section in its place
  void hero;
  return h("div", { class: "bn" },
    extra.live ?? null,
    readinessBar(extra.readiness ?? null),
    libraryDetectionPanel(extra.readiness?.library_detection),
    sel ? stageDetail(sel, src) : null,
    detailsFold(
    brainSection("now", "What it's doing now", [lineList(nowRich(b, extra.autopilot, src))],
      h("div", { class: "bn-rows" }, ...b.stages.map((st) => stageRow(st, st.key === selected, src))),
      h("h3", { class: "bn-h3" }, "Engines and services · measured"), enginesSummary(extra.engines)),
    librarySection(load),
    brainSection("found", "What it has found", [findingsFunnel(b, src)],
      h("h3", { class: "bn-h3" }, "Week by week"), historyTable(b, src), h("h3", { class: "bn-h3" }, "The last ", num(PROGRESS_DAYS, konst("PROGRESS_DAYS", HERE)), " days"), progressTable(b, src), h("h3", { class: "bn-h3" }, "Where leads come from"), sourcesTable(b, src)),
    brainSection("better", "How it's getting better", [betterLines(b, forge, src)],
      h("h3", { class: "bn-h3" }, "The Forge"), forgePanel(forge),
      h("h3", { class: "bn-h3" }, "How far each engine can be trusted"), engineCalibrationPanel(b.engine_calibration, src),
      h("h3", { class: "bn-h3" }, "The Brain's own questions"), brainHypothesesPanel(b.brain_hypotheses, src),
      h("h3", { class: "bn-h3" }, "Learning"), h("dl", { class: "bn-dl bn-dl-wide" },
        h("dt", {}, "STORED · experience records kept"), h("dd", {}, num(b.summary.learned.stored, src)),
        h("dt", {}, "LEARNED · models or policies measurably improved by them"), h("dd", {}, num(b.summary.learned.improvements_measured, src)),
        // no record serves this count: it was a hard-coded "0" (no source, no number)
        h("dt", {}, "learned models in use"), h("dd", {}, num(null, null)),
        h("dt", {}, "candidate improvements under evaluation"), h("dd", {}, forge ? num(forge.candidates.filter((c) => c.stage !== "promoted" && c.stage !== "rejected").length, derived(fsrc, "count of candidates not promoted and not rejected")) : "not available"),
        h("dt", {}, "Security Knowledge Library"), h("dd", {}, ...(library ? [ident("phase 1"), ": ", ...nodes(R`${N(library.summary.entries, lsrc)} entries, ${N(library.summary.real_pairs, lsrc)} real before-and-after pairs, ${N(library.summary.synthetic_pairs, lsrc)} practice pairs; no engine reads it`)] : ["could not be loaded (see the Security Knowledge Library section above)"]))),
      h("p", { class: "small muted" }, recText(b.summary.learned.note, src))),
    brainSection("needs", "Decisions on record", [h("p", { class: "bn-text" }, "What waits for you is at the top of the Engine page. Below: the decisions already recorded.")], decisionsList(b, extra.autopilot, src))));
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
/** the Forge record's source (GET /v1/brain/forge) */
export const forgeSrc = (f: unknown): Source => live("GET /v1/brain/forge", f);
const FORGE_STAGE: Record<string, string> = { building: "BUILDING", built: "BUILT", "qualified-for-real-code-measurement": "QUALIFIED ON SYNTHETIC TWINS", rejected: "REJECTED", "measured-on-real-code": "MEASURED ON REAL CODE", "promotion-requested": "PROMOTION REQUESTED", promoted: "PROMOTED" };
const clip = (t: string, n: number): string => (t.length > n ? `${t.slice(0, n)}…` : t);
export function forgePanel(f: Forge | null | undefined): HTMLElement {
  if (!f) return h("p", { class: "bn-none" }, "The Forge is not available from this release.");
  const src = forgeSrc(f); const v = (x: number | string): Rich => (typeof x === "number" ? [N(x, src)] : [T(x, src)]);
  return h("div", { class: "bn-forge" },
    h("p", { class: "bn-text" }, h("b", {}, recText(f.rule, src))),
    h("p", { class: "small muted" }, ...nodes(R`${pl(N(f.learning.lessons_recorded, src), "lesson")} recorded · ${N(f.learning.lessons_helped_on_real_code, src)} shown to help on real code · improvements measured: ${N(f.learning.improvements_measured, src)}`)),
    h("h4", {}, "Loops · what each turn cost and returned"),
    ...f.loops.map((l) => h("p", { class: "small" }, h("b", {}, ident(l.loop), " (", recText(l.setting, src), ") "), ...nodes(R`${I(l.candidate)}: questions ${v(l.questions)}, Brain-only ${v(l.brain_only)}, couldn't test ${T(l.abstention, src)}, supported ${v(l.supported)}, AI cost ${N(l.ai_cost_usd, src, "usd")}; lessons ${I(l.lessons.join(", "))}`))),
    h("h4", {}, "Weaknesses found in the records"),
    ...f.weaknesses.map((w) => h("p", { class: "small" }, h("span", { class: "badge" }, w.kind), " ", recText(clip(w.statement, 180), src), h("span", { class: "muted" }, " (", recText(`${w.metric.name}: ${w.metric.value}`, src), ")"))),
    h("h4", {}, "Proposals · each cites what it acts on"),
    ...f.proposals.map((p) => h("p", { class: "small" }, h("b", {}, ident(p.id), " "), recText(p.idea, src), h("span", { class: "muted" }, " · addresses ", ident(p.addresses.join(", ")), ...(p.lessons.length ? [" · lessons ", ident(p.lessons.join(", "))] : [])))),
    h("h4", {}, "Candidates · built by the Brain's loop, never promoted by it"),
    ...f.candidates.map((c) => {
      const q = c.qualification_suite ? f.qualifications.find((x) => x.suite === c.qualification_suite) : undefined;
      return h("div", { class: "bn-card" },
        h("p", {}, h("span", { class: "badge" }, FORGE_STAGE[c.stage] ?? c.stage), " ", h("b", {}, ident(c.version)), h("span", { class: "muted" }, ...(c.incumbent ? [" · would replace ", ident(c.incumbent)] : []))),
        h("p", { class: "small muted" }, ...nodes(R`Acts on ${I(c.acts_on.join(", "))}.${q ? R` Synthetic qualification ${I(q.suite)}: incumbent ${N(q.summary.incumbent_pass, src)}/${N(q.summary.cases, src)}, candidate ${N(q.summary.candidate_pass, src)}/${N(q.summary.cases, src)}, regressions ${N(q.summary.regressions.length, derived(src, "count of qualification regressions"))}. ${T(q.label, src)}.` : null}`)),
        h("p", { class: "small muted" }, "Promotion: not granted. Missing: ", recText(c.promotion.missing.join("; "), src), "."));
    }),
    h("h4", {}, "Lessons · status derived from evidence"),
    ...f.lessons.map((l) => h("p", { class: "small" }, h("b", {}, ident(l.id), " "), h("span", { class: "badge" }, l.status.replace(/-/g, " ")), " ", ...nodes(lessonRich(l, src)), h("span", { class: "muted" }, " · What it changed: ", recText(l.action, src), " · How we will know it helped: ", recText(l.check, src)))));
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
  return h("div", { class: "view" }, backToEngine(), h("div", { class: "view-head" }, h("h1", {}, "AgentSmith Brain"),
    blurb("brain"), h("p", { class: "muted small" }, "Every number on this page shows its source; a number the page cannot source says no data. For the whole pipeline around the Brain, see ", h("a", { href: "#/engine" }, "Engine"), ".")), live);
}

