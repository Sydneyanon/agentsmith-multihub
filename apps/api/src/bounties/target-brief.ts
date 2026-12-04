/**
 * Stage 4G: versioned target briefs and investigation plans for bounty programmes. FOUNDATIONS ONLY, OFFLINE.
 *
 * A brief gathers what the collection already knows about a programme, field by field, each with its provenance: deadline, scope,
 * exclusions, known issues, deployments, repositories, rewards, and prior investigations (from the investigation memory). A field the
 * sources do not state is `not_collected` with no value: nothing is guessed. Briefs are versioned like the investigation memory: a
 * stable id from the programme's name, a new version only when the content changes, the previous version's hash chained, never
 * rewritten.
 *
 * A brief NEVER makes a target eligible for live investigation: `eligible_for_live_investigation` is the literal `false`. Live
 * investigation is disabled (collection-only mode, migration 0050; owner approvals, gate 0034), and a plan built from a brief is written
 * as "not authorised" with the list of what would have to happen first. Nothing here fetches, clones, scans, queues or writes to a
 * database; it is pure functions over records already collected.
 */
import { createHash } from "node:crypto";
import type { Eligibility } from "./eligibility.js";
import type { Resolution } from "./resolve.js";

export const BRIEF_SCHEMA = "agentsmith-target-brief/1" as const;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const canonical = (v: unknown): string => JSON.stringify(v, (_k, x) => (x && typeof x === "object" && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) : x));

export type Provenance = { kind: "source"; source: string; authority: number; observed_at: string; conflicts: number } | { kind: "operator"; by: string; at: string; note: string | null } | { kind: "memory"; ledger: string; records: string[] } | { kind: "derived"; from: string[] };
export type BriefField<T> = { status: "stated"; value: T; provenance: Provenance } | { status: "not_collected"; value: null; provenance: null; why: string };
export type OperatorNote = { field: "deadline" | "scope" | "exclusions" | "known_issues" | "deployments"; value: unknown; by: string; at: string; note?: string };
export type RepositoryRef = { repository: string; status: string; evidence: string; source_url: string | null };
export type PriorInvestigation = { record: string; status: string; subject: string; run_date: string };

export interface TargetBrief {
  schema: typeof BRIEF_SCHEMA; id: string; version: number; content_sha256: string; previous_sha256: string | null;
  programme: { name: string; platform: BriefField<string>; official_url: BriefField<string> };
  status: { collection: Resolution["status"]; verification: Resolution["verification"]; eligibility_tier: Eligibility["tier"]; reasons: string[] };
  deadline: BriefField<string>;
  scope: { assets: BriefField<string[]>; chains: BriefField<string[]>; technologies: BriefField<string[]>; repositories: BriefField<RepositoryRef[]>; operator: BriefField<unknown> };
  exclusions: BriefField<unknown>;
  known_issues: BriefField<unknown>;
  deployments: BriefField<unknown>;
  rewards: { max: BriefField<number>; currency: BriefField<string>; text: BriefField<string> };
  requirements: { kyc: BriefField<boolean>; poc: BriefField<boolean> };
  prior_investigations: BriefField<PriorInvestigation[]>;
  eligible_for_live_investigation: false;
  live_investigation: "disabled: collection-only mode (migration 0050) and owner-signed approvals (gate 0034); a brief never changes this";
  provenance: { briefed_at: string; rules: string };
}
const notCollected = (why: string): BriefField<never> => ({ status: "not_collected", value: null, provenance: null, why });
function fromResolved<T>(r: Resolution, keys: readonly string[], ok: (v: unknown) => v is T): BriefField<T> {
  for (const k of keys) {
    const f = r.resolved[k]; if (!f || f.value === null || f.value === undefined || (Array.isArray(f.value) && !f.value.length) || !ok(f.value)) continue;
    return { status: "stated", value: f.value, provenance: { kind: "source", source: f.source, authority: f.authority, observed_at: f.observedAt, conflicts: f.conflicts.length } };
  }
  return notCollected(`no collected source states ${keys.join(" / ")}`);
}
const isStr = (v: unknown): v is string => typeof v === "string" && v.trim().length > 0;
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isBool = (v: unknown): v is boolean => typeof v === "boolean";
const isStrs = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
function fromOperator(notes: readonly OperatorNote[], field: OperatorNote["field"], fallback: BriefField<unknown>): BriefField<unknown> {
  const n = [...notes].filter((x) => x.field === field).sort((a, b) => a.at.localeCompare(b.at)).pop();
  return n ? { status: "stated", value: n.value, provenance: { kind: "operator", by: n.by, at: n.at, note: n.note ?? null } } : fallback;
}
export const briefId = (programmeName: string) => `brief:${sha(programmeName.trim().toLowerCase().replace(/\s+/g, " ")).slice(0, 24)}`;
/** the content a version covers: everything but the version chain and the time it was briefed */
export const briefContent = (b: Omit<TargetBrief, "version" | "content_sha256" | "previous_sha256"> & Partial<Pick<TargetBrief, "version" | "content_sha256" | "previous_sha256">>): string => {
  const { provenance: _p, version: _v, content_sha256: _c, previous_sha256: _s, ...x } = b; return canonical(x);
};

export function buildTargetBrief(input: { resolution: Resolution; eligibility: Eligibility; repositories?: readonly RepositoryRef[]; operatorNotes?: readonly OperatorNote[]; prior?: { ledger: string; records: readonly PriorInvestigation[] }; briefedAt: string }): Omit<TargetBrief, "version" | "content_sha256" | "previous_sha256"> {
  const r = input.resolution; const notes = input.operatorNotes ?? [];
  const repos = (input.repositories ?? []).filter((x) => x.status !== "rejected");
  return {
    schema: BRIEF_SCHEMA, id: briefId(r.projectName),
    programme: { name: r.projectName, platform: fromResolved(r, ["platform"], isStr), official_url: fromResolved(r, ["officialUrl"], isStr) },
    status: { collection: r.status, verification: r.verification, eligibility_tier: input.eligibility.tier, reasons: [...input.eligibility.reasons] },
    deadline: fromOperator(notes, "deadline", fromResolved(r, ["endDate", "deadline", "endsAt"], isStr)) as BriefField<string>,
    scope: {
      assets: fromResolved(r, ["assetTypes"], isStrs), chains: fromResolved(r, ["chains"], isStrs), technologies: fromResolved(r, ["technologies"], isStrs),
      repositories: repos.length ? { status: "stated", value: repos.map((x) => ({ ...x })).sort((a, b) => a.repository.localeCompare(b.repository)), provenance: { kind: "derived", from: ["bounty_repository_mappings (enrichment; rejected mappings left out)"] } } : notCollected("no repository mapping recorded for this programme"),
      operator: fromOperator(notes, "scope", notCollected("no operator scope note")),
    },
    exclusions: fromOperator(notes, "exclusions", notCollected("the collection does not record exclusions; an operator note is needed")),
    known_issues: fromOperator(notes, "known_issues", notCollected("the collection does not record known issues; an operator note is needed")),
    deployments: fromOperator(notes, "deployments", notCollected("the collection does not record deployed addresses; an operator note is needed")),
    rewards: { max: fromResolved(r, ["maxReward"], isNum), currency: fromResolved(r, ["rewardCurrency"], isStr), text: fromResolved(r, ["rewardText"], isStr) },
    requirements: { kyc: fromResolved(r, ["kycRequired"], isBool), poc: fromResolved(r, ["pocRequired"], isBool) },
    prior_investigations: input.prior?.records.length ? { status: "stated", value: [...input.prior.records].sort((a, b) => a.record.localeCompare(b.record)), provenance: { kind: "memory", ledger: input.prior.ledger, records: input.prior.records.map((x) => x.record).sort() } } : notCollected("no prior investigation of this programme in the memory"),
    eligible_for_live_investigation: false,
    live_investigation: "disabled: collection-only mode (migration 0050) and owner-signed approvals (gate 0034); a brief never changes this",
    provenance: { briefed_at: input.briefedAt, rules: BRIEF_SCHEMA },
  };
}

/** appends a version when the brief's content changed; refuses a history that does not chain. Returns the new version or null. */
export function nextBriefVersion(history: readonly TargetBrief[], fresh: Omit<TargetBrief, "version" | "content_sha256" | "previous_sha256">): { brief: TargetBrief | null; problems: string[] } {
  const mine = history.filter((b) => b.id === fresh.id); const problems: string[] = [];
  mine.forEach((b, i) => {
    if (b.version !== i + 1) problems.push(`version ${b.version} at position ${i + 1}`);
    if (sha(briefContent(b)) !== b.content_sha256) problems.push(`version ${b.version}: content hash does not match`);
    if ((i ? mine[i - 1]!.content_sha256 : null) !== b.previous_sha256) problems.push(`version ${b.version}: previous_sha256 does not chain`);
    if (b.eligible_for_live_investigation !== false) problems.push(`version ${b.version}: a brief may never be eligible for live investigation`);
  });
  if (problems.length) return { brief: null, problems };
  const c = sha(briefContent(fresh)); const last = mine[mine.length - 1];
  if (last?.content_sha256 === c) return { brief: null, problems };
  return { brief: { ...fresh, version: (last?.version ?? 0) + 1, content_sha256: c, previous_sha256: last?.content_sha256 ?? null }, problems };
}

export interface BriefPlan {
  brief: { id: string; version: number; content_sha256: string };
  authorisation: "NOT AUTHORISED: live investigation is disabled; this plan starts nothing";
  would_require: string[];
  engines: Array<{ engine: string; applicable: boolean; why: string }>;
  gaps: string[];
  abstentions: Array<"insufficient evidence" | "cannot deploy" | "test template unavailable" | "out of engine scope">;
}
/** what an investigation of this programme would involve, and what is missing. Never authorised. */
export function planForBrief(b: TargetBrief): BriefPlan {
  const evm = b.scope.chains.status === "stated" && b.scope.chains.value.some((c) => /ethereum|evm|arbitrum|optimism|base|polygon|bsc|bnb|avalanche|linea|scroll|zksync|blast|mantle|gnosis/i.test(c));
  const sol = b.scope.technologies.status === "stated" && b.scope.technologies.value.some((t) => /solidity|evm|vyper/i.test(t));
  const inScope = b.status.eligibility_tier !== "out_of_engine_scope" && b.status.eligibility_tier !== "ineligible" && (evm || sol);
  const repos = b.scope.repositories.status === "stated";
  const gaps = (["deadline", "exclusions", "known_issues", "deployments"] as const).filter((k) => b[k].status === "not_collected").map((k) => `${k}: not collected`);
  if (!repos) gaps.push("repositories: no repository mapping (no code to analyse offline)");
  const abst: BriefPlan["abstentions"] = [];
  if (!inScope) abst.push("out of engine scope"); if (!repos) abst.push("insufficient evidence");
  if (b.deployments.status === "not_collected") abst.push("cannot deploy");
  return {
    brief: { id: b.id, version: b.version, content_sha256: b.content_sha256 },
    authorisation: "NOT AUTHORISED: live investigation is disabled; this plan starts nothing",
    would_require: ["the owner switches research mode out of collection_only (migration 0050; owner-only)", "an owner-signed approval for this target (gate 0034)", "the exact repository and commit pinned and verified in scope by a human", "exclusions and known issues recorded so findings in them are not reported", "a bounty-specific authorisation from the owner; no report is ever submitted automatically"],
    engines: [
      { engine: "structural", applicable: inScope && repos, why: inScope ? (repos ? "Solidity source in a mapped repository" : "no repository mapped") : "not EVM/Solidity scope" },
      { engine: "slither", applicable: inScope && repos, why: inScope ? (repos ? "compiles the mapped repository locally" : "no repository mapped") : "not EVM/Solidity scope" },
      { engine: "weirdness", applicable: inScope && repos, why: "asks questions only; a question is not a test" },
      { engine: "apex", applicable: inScope && repos, why: "explores value flows; unvalidated, never evidence alone" },
      { engine: "foundry", applicable: false, why: "frozen templates cover access-control, unchecked-call and arithmetic only, on locally compiled code; no fork or chain interaction is permitted" },
    ],
    gaps, abstentions: abst,
  };
}
