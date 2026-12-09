/**
 * Backend vocabulary mapped to wording. Nothing here computes a status: unknown values are shown verbatim and
 * marked "unrecognised". There is deliberately no "verified" label anywhere in the client.
 */
export type Tone = "cyan" | "green" | "amber" | "red" | "grey" | "violet";
export interface Word { label: string; tone: Tone; hint: string }

export const HYPOTHESIS_STATUS: Record<string, Word> = {
  unreviewed: { label: "Awaiting review", tone: "amber", hint: "No review or static check has settled this hypothesis." },
  weakened_by_static_check: { label: "Weakened by static check", tone: "grey", hint: "A deterministic rule found evidence against it." },
  contradicted_by_static_check: { label: "Contradicted by static check", tone: "red", hint: "A deterministic rule contradicts the claim." },
  supported_by_review: { label: "Reviewer supports pursuing", tone: "cyan", hint: "A blinded review supports further work. This is not a confirmed finding." },
  rejected_by_review: { label: "Rejected by review", tone: "grey", hint: "A blinded review rejected it." },
  needs_more_evidence: { label: "Needs more evidence", tone: "amber", hint: "A review asked for more evidence." },
  review_inconclusive: { label: "Review inconclusive", tone: "amber", hint: "A review could not decide." },
  reviews_disagree: { label: "Reviews disagree", tone: "violet", hint: "Reviews reached different verdicts." },
  withdrawn: { label: "Withdrawn", tone: "grey", hint: "Withdrawn by its author." },
};
export const RUN_STATUS: Record<string, Word> = {
  queued: { label: "Queued", tone: "amber", hint: "" }, running: { label: "Running", tone: "cyan", hint: "" },
  awaiting_approval: { label: "Awaiting approval", tone: "amber", hint: "" }, succeeded: { label: "Complete", tone: "green", hint: "" },
  failed: { label: "Failed", tone: "red", hint: "" }, rejected: { label: "Rejected", tone: "grey", hint: "" }, cancelled: { label: "Cancelled", tone: "grey", hint: "" },
};
export const STEP_STATUS = RUN_STATUS;
export const HEALTH: Record<string, Word> = {
  idle: { label: "Idle", tone: "grey", hint: "Nothing queued or running." },
  working: { label: "Working", tone: "cyan", hint: "Steps are queued or running." },
  attention: { label: "Needs attention", tone: "amber", hint: "See the reasons listed." },
};
export const AUTOMATION: Record<string, Word> = {
  automated: { label: "Automated", tone: "cyan", hint: "A deterministic rule or worker." },
  model: { label: "Model", tone: "violet", hint: "A language model." },
  human: { label: "Human", tone: "amber", hint: "A person." },
};
export const REVIEW_MODE: Record<string, Word> = {
  blinded_independent_assessment: { label: "Blinded assessment", tone: "cyan", hint: "The reviewer judged the evidence without seeing the claim's own verdict." },
  disclosed_adjudication: { label: "Disclosed adjudication", tone: "amber", hint: "The reviewer saw prior conclusions. Not an independent assessment." },
};
/** Hunt reports (0054): what the scheduled hunting session says about a bounty, in plain words for the owner. */
export const HUNT_STATUS: Record<string, Word> = {
  hunting: { label: "Still looking", tone: "cyan", hint: "The hunting session is still working on this bounty. The report may change." },
  ready_for_owner: { label: "Ready for you", tone: "amber", hint: "The session has finished and thinks some of what it found may be worth sending. Nothing has been sent." },
  nothing_found: { label: "Nothing worth sending", tone: "grey", hint: "The session finished and found nothing it thinks is worth sending." },
};
export const HUNT_SEVERITY: Record<string, Word> = {
  high: { label: "High", tone: "red", hint: "Could cost users or the project a lot of money or control." },
  medium: { label: "Medium", tone: "amber", hint: "Real harm, but limited or needing unusual conditions." },
  low: { label: "Low", tone: "grey", hint: "Minor harm or hard to cause." },
};
export const HUNT_PROOF: Record<string, Word> = {
  replayed: { label: "Proof replayed", tone: "green", hint: "The session ran its proof again and saw the problem actually happen." },
  not_replayed: { label: "Proof NOT replayed", tone: "amber", hint: "The problem has not been shown to happen. Treat it as an idea, not a fact." },
};
export const FILE_CLASS_TONE: Record<string, string> = { source: "cyan", test: "green", config: "amber", docs: "grey", vendored: "violet", generated: "violet", other: "grey" };

export function word(table: Record<string, Word>, value: string | null | undefined): Word {
  if (value && Object.prototype.hasOwnProperty.call(table, value)) return table[value]!;
  return { label: `${value ?? "unknown"} (unrecognised)`, tone: "grey", hint: "The backend returned a value this client does not know." };
}

export const STEP_LABEL: Record<string, string> = {
  resolve_source: "Resolve source", identify_project: "Identify project", locate_official_repositories: "Locate repositories",
  establish_authorization: "Establish scope", map_attack_surface: "Map attack surface", generate_hypotheses: "Generate hypotheses",
  independent_challenge: "Independent challenge", prepare_research_brief: "Prepare brief",
};
export const stepLabel = (key: string): string => STEP_LABEL[key] ?? key;

/** The seven stage slots of Design 2. `built` names the task that will produce the slot's records when it does not exist yet. */
export interface StageSlot { key: string; label: string; notBuilt?: string }
export const STAGES: StageSlot[] = [
  { key: "discovery", label: "Discovery", notBuilt: "Task 5.3" },
  { key: "repository", label: "Repository" },
  { key: "understanding", label: "Understanding", notBuilt: "Task 5.4" },
  { key: "analysis", label: "Analysis" },
  { key: "challenge", label: "Challenge" },
  { key: "review", label: "Review" },
  { key: "verification", label: "Verification", notBuilt: "later stage" },
];

export type StageState = "done" | "none" | "not_built";
export interface ProjectRecordCounts { snapshots: { sealed: number }; hypotheses: { total: number }; evaluations: number; reviews: number }
/** A slot is "done" only when the backend reports a record for it; this never infers completion from step names. */
export function stageStates(p: ProjectRecordCounts): Array<StageSlot & { state: StageState }> {
  const has: Record<string, boolean> = { repository: p.snapshots.sealed > 0, analysis: p.hypotheses.total > 0, challenge: p.evaluations > 0, review: p.reviews > 0 };
  return STAGES.map((slot) => ({ ...slot, state: slot.notBuilt ? "not_built" : has[slot.key] ? "done" : "none" }));
}

export const NAV: Array<{ id: string; label: string; hash: string; later?: string; short?: string; /** not in the phone tab bar */ desktopOnly?: boolean;
  /** kept reachable by link (from More, drill-downs, older views) but not listed in navigation: navigation is five items (TSK, 9 Dec 2026: four; Results added the same day) */ hidden?: boolean }> = [
  // the five places: what needs you and what is running (Today), the ranked list (Bounties), the hunting session's reports (Hunts), what the
  // nightly hunt scored (Results), everything else (More)
  { id: "today", label: "Today", hash: "#/today", short: "Today" },
  { id: "bounties", label: "Bounties", hash: "#/bounties", short: "Bounties" },
  { id: "hunts", label: "Hunts", hash: "#/hunts", short: "Hunts" },
  { id: "results", label: "Results", hash: "#/results", short: "Results" },
  { id: "more", label: "More", hash: "#/more", short: "More" },
  // reached from More (and from links on Today): full pages, unchanged
  { id: "mission", label: "Mission Control", hash: "#/mission", short: "Mission", hidden: true },
  // what is waiting for the owner: approvals to sign, findings to confirm
  { id: "review", label: "Review", hash: "#/review", short: "Review", hidden: true },
  // Engine: the loop picture, the funnel, whether it is improving and the engine scorecard on one page (TSK, 9 Dec 2026: Loop, Brain and
  // Sentinel merged into one entry); the three pages below stay as its detail pages
  { id: "engine", label: "Engine", hash: "#/engine", short: "Engine", hidden: true },
  // Sentinel: engine and AI-component evaluation from evidence (read-only; the Engine Control Room)
  { id: "engines", label: "Measurements", hash: "#/engines", short: "Measured", hidden: true },
  // the truth loop as the records show it: lead, challenge, reproduction, adjudication, experience (read-only)
  { id: "brain", label: "Brain", hash: "#/brain", short: "Brain", hidden: true },
  // the self-improvement loop: ring, efficiency, pipeline, history (read-only, from the loop ledger)
  { id: "loop", label: "Loop", hash: "#/loop", short: "Loop", hidden: true },
  // private chat with Claude, Grok and GPT (draft 0049)
  { id: "council", label: "Council", hash: "#/council", short: "Council", hidden: true },
  { id: "control", label: "Engine room", hash: "#/control", short: "Engine", hidden: true },
  { id: "home", label: "Research Home", hash: "#/home", short: "Home", hidden: true },
  { id: "projects", label: "Projects", hash: "#/projects", short: "Projects", hidden: true },
  { id: "repository", label: "Repository", hash: "#/repository", short: "Repo", hidden: true },
  { id: "hypotheses", label: "Hypotheses", hash: "#/hypotheses", short: "Hypo", hidden: true },
  { id: "evidence", label: "Evidence", hash: "#/evidence", short: "Evidence", hidden: true },
  { id: "activity", label: "Activity", hash: "#/activity", short: "Activity", hidden: true },
  { id: "investigations", label: "Investigations", hash: "#/investigations", short: "Tiers", hidden: true },
];
