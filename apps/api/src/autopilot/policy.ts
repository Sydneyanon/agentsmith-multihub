import { describeInventory, type RepositoryInventory } from "../analysis/target-eligibility.js";
/**
 * The autopilot's two pure functions (owner decision 2026-12-03, migration 0036):
 * - researchScore: the order in which bounties are investigated, "most likely to have a bug" first. It is a transparent heuristic over
 *   recorded facts, every component stored with the verdict; it claims no probability. Sentinel will measure how well it predicts.
 * - evaluatePolicy: the automated sanity check that replaces a human approval. Every rule is evaluated and recorded; one failure stops it.
 * Neither function reads the database or the network: the runner gathers the facts, so both are tested exactly.
 */

export const POLICY_VERSION = "agentsmith-autopilot/2"; // 2: deployable_contract_source (2026-12-03)

/** Repositories the autopilot never investigates: the USX benchmark target and the analyzer's own evaluation material. */
export const RESERVED_REPOSITORIES = new Set(["scroll-tech/usx-contracts", "crytic/not-so-smart-contracts", "smartbugs/smartbugs-curated", "sydneyanon/agentsmith-multihub"]);

export interface Candidate {
  programmeId: string; project: string;
  priority: number | null;            // the bounty score (bounty_scores), 0–100
  reward: number | null;              // stated maximum reward, USD
  verification: string;               // official_confirmed | ...
  status: string;                     // active | ...
  eligibility: { tier: string; engineSuitable: boolean };
  repository: string;                 // lower-case owner/name
  mapping: { verification_status: string; confidence: string; repository_github_id: number | null } | null;
  history: { analysedCommits: string[]; openLeads: number; activeRun: boolean };
}

/** `inventory`: what the pinned commit's file list holds (null: the list could not be read) */
export interface Pin { ok: true; commit: string; repositoryId: number; archived: boolean; fork: boolean; notes: string[]; inventory?: RepositoryInventory | null }
export interface PinFailure { ok: false; code: string; message: string }
export interface Control { enabled: boolean; dailyCap: number; startedLast24h: number }
export interface Rule { rule: string; passed: boolean; detail: string }
export interface Score { score: number; components: Record<string, number>; explanation: string[] }

/**
 * Bug likelihood (heuristic, 0–100):
 * - bounty priority (the bounty score, which already weighs official status, scope and freshness): up to 40;
 * - reward (log scale, $10k → 0, $10M → 20): up to 20 — larger programmes tend to have larger, more complex codebases;
 * - novelty: never analysed by AgentSmith → 25; analysed before but at an older commit (new code since) → 15; same commit → 0;
 * - open leads from an earlier run on this repository (not weakened): up to 15 (3 per lead).
 */
export function researchScore(c: Candidate, headCommit: string | null): Score {
  const priority = c.priority === null ? 0 : Math.max(0, Math.min(100, c.priority)) * 0.4;
  const reward = c.reward && c.reward > 0 ? Math.max(0, Math.min(20, (Math.log10(c.reward) - 4) * (20 / 3))) : 0;
  const analysed = c.history.analysedCommits.length > 0;
  const novelty = !analysed ? 25 : headCommit && !c.history.analysedCommits.includes(headCommit) ? 15 : 0;
  const leads = Math.min(15, c.history.openLeads * 3);
  const components = { priority: round(priority), reward: round(reward), novelty, open_leads: leads };
  const explanation = [
    `bounty priority ${c.priority ?? "unscored"} → ${components.priority}`,
    `reward ${c.reward ?? "not stated"} → ${components.reward}`,
    !analysed ? "never analysed → 25" : novelty ? "new commits since the last analysis → 15" : "already analysed at this commit → 0",
    `${c.history.openLeads} open lead(s) from earlier runs → ${leads}`,
  ];
  return { score: round(priority + reward + novelty + leads), components, explanation };
}

/** The automated sanity check. All rules are evaluated (so the record shows every reason), and all must pass. */
export function evaluatePolicy(c: Candidate, pin: Pin | PinFailure | null, control: Control): { pass: boolean; rules: Rule[] } {
  const rules: Rule[] = [
    { rule: "autopilot_enabled", passed: control.enabled, detail: control.enabled ? "the owner's switch is on" : "the owner's switch is off" },
    { rule: "daily_cap", passed: control.startedLast24h < control.dailyCap, detail: `${control.startedLast24h} of ${control.dailyCap} runs started in the last 24 hours` },
    { rule: "official_programme", passed: c.verification === "official_confirmed" && c.status === "active", detail: `verification ${c.verification}, status ${c.status}` },
    { rule: "eligible_smart_contract_scope", passed: c.eligibility.tier === "eligible" && c.eligibility.engineSuitable, detail: `eligibility ${c.eligibility.tier}${c.eligibility.engineSuitable ? "" : ", not engine-suitable"}` },
    { rule: "repository_from_official_source", passed: !!c.mapping && ["official_documentation", "officially_confirmed"].includes(c.mapping.verification_status) && c.mapping.repository_github_id !== null,
      detail: c.mapping ? `mapping ${c.mapping.verification_status} (confidence ${c.mapping.confidence})` : "no verified repository mapping" },
    { rule: "not_reserved", passed: !RESERVED_REPOSITORIES.has(c.repository), detail: RESERVED_REPOSITORIES.has(c.repository) ? "reserved repository (benchmark or own material)" : "not reserved" },
    { rule: "exact_commit_pinned", passed: !!pin && pin.ok && !pin.archived,
      detail: !pin ? "not pinned" : pin.ok ? (pin.archived ? "archived repository" : `pinned ${pin.commit.slice(0, 12)} (GitHub id ${pin.repositoryId})${pin.notes.length ? `; ${pin.notes.join("; ")}` : ""}`) : `pin refused: ${pin.code}` },
    // checked from the pinned commit's file list before any approval or run: an audit-report repository costs no run slot
    { rule: "deployable_contract_source", passed: !!pin && pin.ok && !!pin.inventory && (pin.inventory.productionSources > 0 || pin.inventory.truncated),
      detail: !pin || !pin.ok ? "not pinned" : !pin.inventory ? "the repository's file list could not be read" : describeInventory(pin.inventory) },
    { rule: "not_already_analysed", passed: !c.history.activeRun && !(pin?.ok && c.history.analysedCommits.includes(pin.commit)),
      detail: c.history.activeRun ? "a run of this repository is already active" : pin?.ok && c.history.analysedCommits.includes(pin.commit) ? "already analysed at this commit" : "new work" },
    { rule: "passive_stages_only", passed: true, detail: "structural analysis, challenge and dossier only (leads only in production code; tests, mocks, scripts and archives are context): no chain, no transactions, no network beyond fetching the pinned code" },
  ];
  return { pass: rules.every((r) => r.passed), rules };
}

const round = (x: number) => Math.round(x * 10) / 10;
