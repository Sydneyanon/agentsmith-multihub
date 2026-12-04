/**
 * Bounty -> research with a HUMAN approval (step 4, workstream A; draft migration 0034).
 *
 *   a bounty programme (bounty_programs) + its resolved / verified repositories
 *     -> PROPOSAL (research_target_proposals): repository, commit when known, scope, reasons, credibility/eligibility. Never a run.
 *     -> DECISION (research_target_decisions): the owner approves (naming the exact 40-hex commit) or rejects; who, when, exactly what.
 *     -> RUN: only from an approval, once (research_run_approvals), linked to the programme (bounty_research_links) and the approval.
 *
 * Guarantees, each tested (research-approvals.integration.test.ts):
 * - proposing never creates a run; proposing twice is idempotent (one proposal per programme, repository and commit);
 * - an approval binds to the exact repository and commit; another commit needs another proposal and approval;
 * - a rejected or expired proposal or approval cannot start a run; deciding twice is idempotent when identical, refused otherwise;
 * - starting twice returns the same run; the database refuses a repository_research run without an approval binding.
 * Nothing here fetches anything, calls a model or touches a target: a run is only QUEUED (passive reading), as before.
 */
import { assertResearchAllowed } from "./research-mode.js";
import type { Pool, PoolClient } from "pg";
import { z } from "zod";
import { createRepositoryResearchRunIn } from "../acquisition/step.js";
import { parseBountyScope } from "../acquisition/bounty-scope.js";
import { canonicalJson, sha256Hex } from "../research-state.js";
import { classifyEligibility } from "../bounties/eligibility.js";
import { verifiedRepositoriesFor } from "../bounties/enrich.js";
import { resolveProgrammeRepositories } from "../bounties/repo-resolve.js";
import type { Resolution } from "../bounties/resolve.js";
import { ApprovalError, approvalsInstalled, DEFAULT_STAGES, lockRecord, type ApprovedStages } from "./gate.js";

export { ApprovalError, approvalsInstalled } from "./gate.js";
const DAY = 86_400_000;
export const PROPOSAL_TTL_DAYS = 30;
export const APPROVAL_TTL_DAYS = 7;
/** An intake submission is approved and bound in the same transaction; the short expiry only bounds an unused record. */
export const INTAKE_APPROVAL_TTL_MS = 60 * 60 * 1000;
const COMMIT = /^[0-9a-f]{40}$/;
const PROPOSABLE = new Set(["eligible", "needs_verification"]);

async function requireInstalled(db: Pick<Pool, "query">): Promise<void> {
  if (!(await approvalsInstalled(db))) throw new ApprovalError("approvals_not_installed", "this database has no approval records (draft migration 0034 is not applied)");
}
async function audit(db: Pick<PoolClient, "query">, actor: string, action: string, entityType: string, entityId: string, reason: string, payload: Record<string, unknown>) {
  await db.query(`INSERT INTO audit_events (actor, action, entity_type, entity_id, reason, payload) VALUES ($1,$2,$3,$4,$5,$6::jsonb)`, [actor, action, entityType, entityId, reason, JSON.stringify(payload)]);
}
async function tx<T>(pool: Pool, f: (c: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try { await c.query("BEGIN"); const r = await f(c); await c.query("COMMIT"); return r; }
  catch (e) { await c.query("ROLLBACK").catch(() => undefined); throw e; } finally { c.release(); }
}

// ------------------------------------------------------------------------------------------------------------------- proposals
export type ProposalAction = { programId: string; project: string; repository: string; commit: string | null; action: "proposed" | "already_proposed" | "skipped_not_proposable"; proposalId: string | null; reason: string };
export type ProposeResult = { programmes_considered: number; proposed: number; already_proposed: number; skipped: number; actions: ProposalAction[] };
export type ProgramRow = { id: string; canonical_key: string | null; project_name: string | null; resolved: unknown; verification: string | null; status: string | null };

const val = (r: Resolution["resolved"], k: string): unknown => r?.[k]?.value;
/** The programme's credibility as recorded NOW (eligibility tier, verification, status, reward), kept on the proposal. */
export function credibilityOf(row: ProgramRow): Record<string, unknown> {
  const resolved = (row.resolved ?? {}) as Resolution["resolved"];
  const e = classifyEligibility({ resolved, verification: row.verification ?? "unverified" } as Resolution);
  return { eligibility_tier: e.tier, eligibility_reasons: e.reasons, engine_suitable: e.engineSuitable, verification: row.verification ?? "unverified", status: row.status ?? "unknown",
    max_reward: val(resolved, "maxReward") ?? null, official_url: val(resolved, "officialUrl") ?? null, canonical_key: row.canonical_key };
}

/**
 * PROPOSES research targets: for each programme (only the eligible ones unless includeNeedsVerification), each resolved or verified
 * repository, at the commit the repository monitor last observed when known (otherwise the approver pins one). Creates NO run.
 */
export async function proposeResearchTargets(pool: Pool, opts: { programme?: string; includeNeedsVerification?: boolean; proposedBy?: string; now?: Date } = {}): Promise<ProposeResult> {
  await requireInstalled(pool);
  const proposedBy = opts.proposedBy ?? "agentsmith-proposer";
  const now = opts.now ?? new Date();
  const res: ProposeResult = { programmes_considered: 0, proposed: 0, already_proposed: 0, skipped: 0, actions: [] };
  const rows = (opts.programme
    ? await pool.query<ProgramRow>("SELECT id, canonical_key, project_name, resolved, verification, status FROM bounty_programs WHERE merged_into IS NULL AND (canonical_key = $1 OR id::text = $1)", [opts.programme])
    : await pool.query<ProgramRow>("SELECT id, canonical_key, project_name, resolved, verification, status FROM bounty_programs WHERE merged_into IS NULL ORDER BY id")).rows;
  for (const row of rows) {
    res.programmes_considered += 1;
    const cred = credibilityOf(row);
    const project = row.project_name ?? row.id;
    const tier = String(cred["eligibility_tier"]);
    const resolved = (row.resolved ?? {}) as Resolution["resolved"];
    const fromLinks = resolveProgrammeRepositories(resolved);
    const verified = await verifiedRepositoriesFor(pool, row.id);
    const repos = [...new Set([...fromLinks.repositories, ...verified.map((r) => r.toLowerCase())])];
    if (!PROPOSABLE.has(tier) || (tier === "needs_verification" && !opts.includeNeedsVerification)) {
      for (const repository of repos) { res.skipped += 1; res.actions.push({ programId: row.id, project, repository, commit: null, action: "skipped_not_proposable", proposalId: null, reason: `eligibility tier ${tier}${tier === "needs_verification" ? " (not proposed unless asked: not officially confirmed)" : ""}` }); }
      continue;
    }
    for (const repository of repos) {
      const head = (await pool.query<{ last_head_commit: string | null; last_checked_at: Date | null }>("SELECT last_head_commit, last_checked_at FROM repository_monitors WHERE repository = $1", [repository]).catch(() => ({ rows: [] }))).rows[0];
      const commit = head?.last_head_commit && COMMIT.test(head.last_head_commit) ? head.last_head_commit : null;
      const action = await insertProposal(pool, { row, cred, repository, commit, via: verified.map((r) => r.toLowerCase()).includes(repository) ? { kind: "verified_mapping" } : { kind: "programme_link", url: fromLinks.sources[repository] ?? null },
        reasonsExtra: commit ? [`the repository monitor observed HEAD ${commit} at ${head!.last_checked_at?.toISOString() ?? "an unrecorded time"}`] : ["no commit is known yet: the approver pins the exact commit"], proposedBy, now });
      res.actions.push(action);
      if (action.action === "proposed") res.proposed += 1; else res.already_proposed += 1;
    }
  }
  return res;
}

async function insertProposal(db: Pick<Pool, "query">, a: { row: ProgramRow; cred: Record<string, unknown>; repository: string; commit: string | null; via: Record<string, unknown>; reasonsExtra: string[]; proposedBy: string; now: Date }): Promise<ProposalAction> {
  const project = a.row.project_name ?? a.row.id;
  const scope = { programme: a.row.canonical_key ?? a.row.id, in_scope_paths: null, statement: "the whole repository is analysed; no official in-scope path list is recorded for this programme (the approver may record one)", official_url: a.cred["official_url"] ?? null };
  const reasons = [`${project}: eligibility ${String(a.cred["eligibility_tier"])} (${(a.cred["eligibility_reasons"] as string[]).join("; ")})`,
    a.via["kind"] === "verified_mapping" ? `${a.repository} is a verified repository mapping of the programme` : `${a.repository} is linked from the programme record (${String(a.via["url"] ?? "a recorded link")})`, ...a.reasonsExtra];
  const content = { bounty_program_id: a.row.id, repository: a.repository, commit_sha: a.commit, repository_source: a.via, scope, reasons, credibility: a.cred };
  const r = await db.query<{ id: string }>(
    `INSERT INTO research_target_proposals (bounty_program_id, repository, commit_sha, repository_source, scope, reasons, credibility, proposed_by, proposed_at, expires_at, proposal_sha256)
     VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,$6::jsonb,$7::jsonb,$8,$9,$10,$11) ON CONFLICT DO NOTHING RETURNING id`,
    [a.row.id, a.repository, a.commit, JSON.stringify(a.via), JSON.stringify(scope), JSON.stringify(reasons), JSON.stringify(a.cred), a.proposedBy, a.now, new Date(a.now.getTime() + PROPOSAL_TTL_DAYS * DAY), sha256Hex(canonicalJson(content))]);
  if (!r.rows[0]) {
    const prior = (await db.query<{ id: string }>("SELECT id FROM research_target_proposals WHERE bounty_program_id = $1 AND repository = $2 AND COALESCE(commit_sha, '') = COALESCE($3, '')", [a.row.id, a.repository, a.commit])).rows[0];
    return { programId: a.row.id, project, repository: a.repository, commit: a.commit, action: "already_proposed", proposalId: prior?.id ?? null, reason: "this programme, repository and commit were already proposed" };
  }
  await audit(db, a.proposedBy, "research_target.proposed", "research_target_proposal", r.rows[0].id, "AgentSmith proposed a research target; nothing runs until a human approves it", { repository: a.repository, commit: a.commit, programme: a.row.canonical_key });
  return { programId: a.row.id, project, repository: a.repository, commit: a.commit, action: "proposed", proposalId: r.rows[0].id, reason: "proposed for human approval" };
}

/** The bounty bridge's proposal (an untargeted pass where 0034 exists): this programme's repository, the approver pins the commit. */
export async function proposeForProgramme(db: Pick<Pool, "query">, row: ProgramRow, repository: string, proposedBy: string): Promise<ProposalAction> {
  return insertProposal(db, { row, cred: credibilityOf(row), repository: repository.toLowerCase(), commit: null, via: { kind: "bounty_bridge" }, reasonsExtra: ["eligible programme, repository newly resolved (bounty bridge); the approver pins the exact commit"], proposedBy, now: new Date() });
}

/** The repository monitor's proposal of a NEW commit for every programme that owns the repository (the monitor never queues a run where 0034 exists). */
export async function proposeCommitForLinkedProgrammes(db: Pick<Pool, "query">, repository: string, commit: string, reason: string): Promise<ProposalAction[]> {
  const rows = (await db.query<ProgramRow>(`SELECT DISTINCT p.id, p.canonical_key, p.project_name, p.resolved, p.verification, p.status FROM bounty_research_links l JOIN bounty_programs p ON p.id = l.bounty_program_id WHERE l.repository = $1 AND p.merged_into IS NULL`, [repository])).rows;
  const out: ProposalAction[] = [];
  for (const row of rows) out.push(await insertProposal(db, { row, cred: credibilityOf(row), repository: repository.toLowerCase(), commit, via: { kind: "repository_monitor", previously_linked: true }, reasonsExtra: [reason], proposedBy: "repo-monitor", now: new Date() }));
  return out;
}

// ------------------------------------------------------------------------------------------------------------------- decisions
export const decisionBody = z.object({
  decision: z.enum(["approved", "rejected"]),
  decided_by: z.string().trim().min(1).max(200),
  commit: z.string().regex(COMMIT).optional(),
  note: z.string().trim().max(2000).optional(),
  stages: z.object({ slither_scan: z.boolean().optional(), dependencies: z.boolean().optional() }).strict().optional(),
  scope: z.object({ in_scope_paths: z.array(z.string()).min(1).max(2000), evidence: z.string().min(1).max(500), evidence_sha256: z.string().regex(/^[0-9a-f]{64}$/) }).strict().optional(),
}).strict();
export type DecisionBody = z.infer<typeof decisionBody>;

type ProposalRow = { id: string; bounty_program_id: string; repository: string; commit_sha: string | null; scope: Record<string, unknown>; credibility: Record<string, unknown>; expires_at: Date; expired: boolean };
type DecisionRow = { id: string; decision: string; ref: string | null; decided_by: string; decided_at: Date; stages: Record<string, unknown>; scope: Record<string, unknown> };

/** Records the human decision on a proposal. Idempotent when the same decision (and commit) is repeated; any other second decision is refused. */
export async function decideProposal(pool: Pool, proposalId: string, raw: unknown): Promise<{ decision_id: string; decision: string; ref: string | null; idempotent: boolean }> {
  await requireInstalled(pool);
  const b = decisionBody.parse(raw);
  return tx(pool, async (c) => {
    await lockRecord(c, proposalId);
    const p = (await c.query<ProposalRow>("SELECT id, bounty_program_id, repository, commit_sha, scope, credibility, expires_at, expires_at <= now() AS expired FROM research_target_proposals WHERE id = $1", [proposalId])).rows[0];
    if (!p) throw new ApprovalError("proposal_not_found", `no proposal ${proposalId}`);
    const commit = b.decision === "approved" ? (b.commit ?? p.commit_sha) : (p.commit_sha ?? b.commit ?? null);
    const prior = (await c.query<DecisionRow>("SELECT id, decision, ref, decided_by, decided_at, stages, scope FROM research_target_decisions WHERE proposal_id = $1", [proposalId])).rows[0];
    if (prior) {
      if (prior.decision === b.decision && (b.decision === "rejected" || prior.ref === commit)) return { decision_id: prior.id, decision: prior.decision, ref: prior.ref, idempotent: true };
      throw new ApprovalError("already_decided", `proposal ${proposalId} was already ${prior.decision}${prior.ref ? ` for commit ${prior.ref}` : ""} by ${prior.decided_by} at ${prior.decided_at.toISOString()}; a different decision or commit needs a new proposal`);
    }
    if (b.decision === "approved") {
      if (p.expired) throw new ApprovalError("proposal_expired", `proposal ${proposalId} expired at ${p.expires_at.toISOString()}`);
      if (!commit) throw new ApprovalError("commit_required", "an approval names the exact 40-character commit to analyse");
      if (p.commit_sha && commit !== p.commit_sha) throw new ApprovalError("approval_commit_mismatch", `the proposal is for commit ${p.commit_sha}; another commit needs a new proposal`);
      if (!PROPOSABLE.has(String(p.credibility["eligibility_tier"]))) throw new ApprovalError("not_approvable", `the programme's eligibility tier is ${String(p.credibility["eligibility_tier"])}`);
    }
    const stages: ApprovedStages = { ...DEFAULT_STAGES, slither_scan: b.stages?.slither_scan === true, dependencies: b.stages?.dependencies === true };
    const bountyScope = b.scope ? parseBountyScope({ programme: String(p.scope["programme"]), ...b.scope }) : null;
    const scope = { ...p.scope, ...(bountyScope ? { bounty_scope: bountyScope } : {}) };
    const expires = new Date(Date.now() + APPROVAL_TTL_DAYS * DAY);
    const content = { kind: "bounty_proposal", proposal_id: p.id, bounty_program_id: p.bounty_program_id, decision: b.decision, decided_by: b.decided_by, repository: p.repository, ref: b.decision === "approved" ? commit : null, scope, stages, note: b.note ?? null };
    const d = await c.query<{ id: string }>(
      `INSERT INTO research_target_decisions (kind, proposal_id, bounty_program_id, decision, decided_by, repository, ref, commit_binding, scope, stages, note, expires_at, decision_sha256)
       VALUES ('bounty_proposal',$1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9::jsonb,$10,$11,$12) RETURNING id`,
      [p.id, p.bounty_program_id, b.decision, b.decided_by, p.repository, content.ref, content.ref ? "exact_commit" : "default_branch_resolved_at_acquisition", JSON.stringify(scope), JSON.stringify(stages), b.note ?? null, expires, sha256Hex(canonicalJson(content))]);
    await audit(c, b.decided_by, `research_target.${b.decision}`, "research_target_proposal", p.id, b.decision === "approved" ? `A human approved research of ${p.repository} at ${commit}` : `A human rejected research of ${p.repository}`, { decision_id: d.rows[0]!.id, commit: content.ref });
    return { decision_id: d.rows[0]!.id, decision: b.decision, ref: content.ref, idempotent: false };
  });
}

/** Records an approval that is not a bounty proposal (manual intake, discovery, an operator's targeted command), inside the caller's transaction. */
export async function recordApprovalIn(c: Pick<PoolClient, "query">, a: { kind: "manual_intake" | "discovery_opportunity" | "operator_targeted"; decidedBy: string; repository: string; ref: string | null; stages: Partial<ApprovedStages>; scope?: Record<string, unknown>; bountyProgramId?: string | null; note?: string | null; ttlMs?: number }): Promise<{ decisionId: string }> {
  const stages = { ...DEFAULT_STAGES, ...a.stages };
  const binding = a.ref === null ? "default_branch_resolved_at_acquisition" : COMMIT.test(a.ref) ? "exact_commit" : "ref_resolved_at_acquisition";
  const scope = a.scope ?? {};
  const content = { kind: a.kind, decided_by: a.decidedBy, repository: a.repository, ref: a.ref, commit_binding: binding, scope, stages, bounty_program_id: a.bountyProgramId ?? null, note: a.note ?? null };
  const d = await c.query<{ id: string }>(
    `INSERT INTO research_target_decisions (kind, bounty_program_id, decision, decided_by, repository, ref, commit_binding, scope, stages, note, expires_at, decision_sha256)
     VALUES ($1,$2,'approved',$3,$4,$5,$6,$7::jsonb,$8::jsonb,$9,$10,$11) RETURNING id`,
    [a.kind, a.bountyProgramId ?? null, a.decidedBy.slice(0, 200), a.repository, a.ref, binding, JSON.stringify(scope), JSON.stringify(stages), a.note?.slice(0, 2000) ?? null, new Date(Date.now() + (a.ttlMs ?? APPROVAL_TTL_DAYS * DAY)), sha256Hex(canonicalJson(content))]);
  await audit(c, a.decidedBy, "research_target.approved", "research_target_decision", d.rows[0]!.id, `${a.kind}: a human approved research of ${a.repository} at ${a.ref ?? "the default branch"}`, { kind: a.kind, ref: a.ref, commit_binding: binding });
  return { decisionId: d.rows[0]!.id };
}

// ------------------------------------------------------------------------------------------------------------------- policy (0036)
/** The autopilot's recorded verdict: the policy version, every rule's result and the research score with its components. */
export type PolicyVerdictInput = { policyVersion: string; programmeId: string; repository: string; commit: string | null; rules: Array<{ rule: string; passed: boolean; detail: string }>;
  score: number; components: Record<string, number>; explanation: string[] };

/**
 * Migration 0036: the autopilot approves a bounty proposal in place of a human, after its policy passed. Same path as a human approval:
 * a proposal for the exact commit, ONE decision bound to it (decided_by_kind 'policy', passive stages only, short expiry), and the verdict
 * with every rule kept append-only. The database refuses a policy decision outside those limits (0036 CHECK) as it refuses a run
 * without an approval (0034). Idempotent: the same programme, repository and commit return the existing decision.
 */
export async function approveByPolicy(pool: Pool, v: PolicyVerdictInput & { commit: string }): Promise<{ decision_id: string; proposal_id: string; idempotent: boolean }> {
  await requireInstalled(pool);
  if (!COMMIT.test(v.commit)) throw new ApprovalError("commit_required", "a policy approval names the exact 40-character commit");
  if (!v.rules.length || !v.rules.every((r) => r.passed)) throw new ApprovalError("not_approvable", "the policy did not pass");
  return tx(pool, async (c) => {
    const row = (await c.query<ProgramRow>("SELECT id, canonical_key, project_name, resolved, verification, status FROM bounty_programs WHERE id = $1 AND merged_into IS NULL", [v.programmeId])).rows[0];
    if (!row) throw new ApprovalError("proposal_not_found", `no programme ${v.programmeId}`);
    const now = new Date();
    const action = await insertProposal(c, { row, cred: credibilityOf(row), repository: v.repository.toLowerCase(), commit: v.commit, via: { kind: "verified_mapping" },
      reasonsExtra: [`${v.policyVersion}: research score ${v.score} (${v.explanation.join("; ")})`], proposedBy: v.policyVersion, now });
    const proposalId = action.proposalId!;
    const prior = (await c.query<{ id: string }>("SELECT id FROM research_target_decisions WHERE proposal_id = $1", [proposalId])).rows[0];
    if (prior) return { decision_id: prior.id, proposal_id: proposalId, idempotent: true };
    const p = (await c.query<{ scope: Record<string, unknown> }>("SELECT scope FROM research_target_proposals WHERE id = $1", [proposalId])).rows[0]!;
    const stages: ApprovedStages = { ...DEFAULT_STAGES, structural_analysis: true, slither_scan: false, dependencies: false, apex_shadow: false };
    const expires = new Date(now.getTime() + DAY);
    const content = { kind: "bounty_proposal", proposal_id: proposalId, bounty_program_id: row.id, decision: "approved", decided_by_kind: "policy", decided_by: v.policyVersion, repository: v.repository.toLowerCase(), ref: v.commit, scope: p.scope, stages, rules: v.rules };
    const d = await c.query<{ id: string }>(
      `INSERT INTO research_target_decisions (kind, proposal_id, bounty_program_id, decision, decided_by_kind, decided_by, repository, ref, commit_binding, scope, stages, note, expires_at, decision_sha256)
       VALUES ('bounty_proposal',$1,$2,'approved','policy',$3,$4,$5,'exact_commit',$6::jsonb,$7::jsonb,$8,$9,$10) RETURNING id`,
      [proposalId, row.id, v.policyVersion, v.repository.toLowerCase(), v.commit, JSON.stringify(p.scope), JSON.stringify(stages), `policy passed: ${v.rules.map((r) => r.rule).join(", ")}`.slice(0, 2000), expires, sha256Hex(canonicalJson(content))]);
    await insertVerdict(c, v, "pass", d.rows[0]!.id);
    await audit(c, v.policyVersion, "research_target.approved_by_policy", "research_target_proposal", proposalId, `The autopilot policy approved passive research of ${v.repository} at ${v.commit}`, { score: v.score, rules: v.rules.map((r) => r.rule) });
    return { decision_id: d.rows[0]!.id, proposal_id: proposalId, idempotent: false };
  });
}

/** A policy verdict that failed: recorded with every rule, so the hub can say why a bounty was not investigated. */
export async function recordPolicyRefusal(pool: Pool, v: PolicyVerdictInput): Promise<void> {
  await requireInstalled(pool);
  await insertVerdict(pool, v, "fail", null);
}

async function insertVerdict(db: Pick<Pool, "query">, v: PolicyVerdictInput, verdict: "pass" | "fail", decisionId: string | null): Promise<void> {
  const content = { policy_version: v.policyVersion, bounty_program_id: v.programmeId, repository: v.repository.toLowerCase(), commit_sha: v.commit, verdict, rules: v.rules, research_score: v.score, score_components: v.components };
  await db.query(`INSERT INTO research_policy_verdicts (policy_version, bounty_program_id, repository, commit_sha, verdict, rules, research_score, score_components, decision_id, verdict_sha256)
    VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7,$8::jsonb,$9,$10)`,
    [v.policyVersion, v.programmeId, v.repository.toLowerCase(), v.commit, verdict, JSON.stringify(v.rules), v.score, JSON.stringify({ ...v.components, explanation: v.explanation }), decisionId, sha256Hex(canonicalJson(content))]);
}

// ------------------------------------------------------------------------------------------------------------------- runs
/**
 * Creates the ONE repository_research run an approval allows, linked to its programme. Starting twice returns the same run. A rejected,
 * expired or already-used approval is refused by the gate; the database re-checks.
 */
export async function startApprovedRun(pool: Pool, decisionId: string, actor: string): Promise<{ run_id: string; reused: boolean; reason: string }> {
  await requireInstalled(pool);
  await assertResearchAllowed(pool, `starting the run of approval ${decisionId}`); // migration 0050; the database refuses it as well
  return tx(pool, (c) => startApprovedRunIn(c, decisionId, actor));
}

/** startApprovedRun inside the caller's transaction (the autopilot records its start, under the cap, in the same transaction: 0051). */
export async function startApprovedRunIn(c: PoolClient, decisionId: string, actor: string): Promise<{ run_id: string; reused: boolean; reason: string }> {
  {
    await lockRecord(c, decisionId);
    const d = (await c.query<{ id: string; kind: string; decision: string; repository: string; ref: string | null; stages: Partial<ApprovedStages>; scope: Record<string, unknown>; bounty_program_id: string | null; proposal_id: string | null; run: string | null }>(
      `SELECT d.id, d.kind, d.decision, d.repository, d.ref, d.stages, d.scope, d.bounty_program_id, d.proposal_id, a.workflow_run_id AS run
         FROM research_target_decisions d LEFT JOIN research_run_approvals a ON a.decision_id = d.id WHERE d.id = $1`, [decisionId])).rows[0];
    if (!d) throw new ApprovalError("approval_not_found", `no approval ${decisionId}`);
    if (d.run) return { run_id: d.run, reused: true, reason: "this approval already started this run" };
    if (d.kind !== "bounty_proposal") throw new ApprovalError("invalid_request", `a ${d.kind} approval is used by the action that recorded it`);
    const stages = { ...DEFAULT_STAGES, ...d.stages };
    const bountyScope = d.scope["bounty_scope"] ? parseBountyScope(d.scope["bounty_scope"]) : undefined;
    const { runId } = await createRepositoryResearchRunIn(c, { repository: d.repository, ...(d.ref ? { ref: d.ref } : {}) }, actor,
      { structuralAnalysis: stages.structural_analysis, slitherScan: stages.slither_scan, dependencies: stages.dependencies, ...(bountyScope ? { bountyScope } : {}), approval: { decisionId } });
    if (d.bounty_program_id) await c.query(
      `INSERT INTO bounty_research_links (bounty_program_id, repository, ref, workflow_run_id, reason, created_by) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (bounty_program_id, repository, ref) DO NOTHING`,
      [d.bounty_program_id, d.repository, d.ref, runId, `approved research target (proposal ${d.proposal_id}, approval ${d.id})`, actor]);
    return { run_id: runId, reused: false, reason: "created under the approval" };
  }
}

// ------------------------------------------------------------------------------------------------------------------- reads
export async function listProposals(pool: Pool, opts: { state?: "open" | "approved" | "rejected" | "expired" | "all"; limit?: number } = {}): Promise<{ installed: boolean; items: Array<Record<string, unknown>> }> {
  if (!(await approvalsInstalled(pool))) return { installed: false, items: [] };
  const rows = (await pool.query(
    `SELECT p.id, p.bounty_program_id, b.project_name, b.canonical_key, p.repository, p.commit_sha, p.repository_source, p.scope, p.reasons, p.credibility, p.proposed_by, p.proposed_at, p.expires_at, p.proposal_sha256,
            d.id AS decision_id, d.decision, d.decided_by, d.decided_at, d.ref AS approved_ref, d.commit_binding, d.stages, d.note, d.expires_at AS approval_expires_at, d.decision_sha256,
            a.workflow_run_id AS run_id, r.status AS run_status,
            CASE WHEN d.decision IS NOT NULL THEN d.decision WHEN p.expires_at <= now() THEN 'expired' ELSE 'open' END AS state
       FROM research_target_proposals p JOIN bounty_programs b ON b.id = p.bounty_program_id
       LEFT JOIN research_target_decisions d ON d.proposal_id = p.id LEFT JOIN research_run_approvals a ON a.decision_id = d.id LEFT JOIN workflow_runs r ON r.id = a.workflow_run_id
      ORDER BY p.proposed_at DESC, p.id LIMIT $1`, [Math.min(opts.limit ?? 200, 500)])).rows;
  const state = opts.state ?? "all";
  return { installed: true, items: state === "all" ? rows : rows.filter((r) => r.state === state) };
}

export async function getProposal(pool: Pool, id: string): Promise<Record<string, unknown> | null> {
  return (await listProposals(pool, { limit: 500 })).items.find((p) => p["id"] === id) ?? null;
}

/** Every recorded approval (all kinds) with the run each one started. */
export async function listApprovals(pool: Pool, limit = 200): Promise<{ installed: boolean; items: Array<Record<string, unknown>> }> {
  if (!(await approvalsInstalled(pool))) return { installed: false, items: [] };
  return { installed: true, items: (await pool.query(
    `SELECT d.id, d.kind, d.proposal_id, d.bounty_program_id, d.decision, d.decided_by, d.decided_by_kind, d.decided_at, d.repository, d.ref, d.commit_binding, d.scope, d.stages, d.note, d.expires_at, d.decision_sha256,
            a.workflow_run_id AS run_id, a.bound_at, r.status AS run_status
       FROM research_target_decisions d LEFT JOIN research_run_approvals a ON a.decision_id = d.id LEFT JOIN workflow_runs r ON r.id = a.workflow_run_id
      ORDER BY d.decided_at DESC, d.id LIMIT $1`, [Math.min(limit, 500)])).rows };
}
