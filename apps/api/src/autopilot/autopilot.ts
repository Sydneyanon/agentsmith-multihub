import { inventoryRepository, type RepositoryInventory } from "../analysis/target-eligibility.js";
import type { Pool } from "pg";
import { ACQUIRE_STEP_KEY, processAcquireRepositoryStep } from "../acquisition/step.js";
import type { RepositorySource } from "../acquisition/github-source.js";
import { ANALYSIS_STEP_KEYS } from "../analysis/solidity/keys.js";
import { dispatchAnalysisStep } from "../analysis/solidity/step.js";
import { pinCommit, PinRefused } from "../approvals/pin-commit.js";
import { approveByPolicy, recordPolicyRefusal, startApprovedRun } from "../approvals/store.js";
import { listPrograms, eligOf } from "../bounties/queries.js";
import { WorkflowWorker } from "../worker.js";
import { evaluatePolicy, POLICY_VERSION, researchScore, type Candidate, type Control, type Pin, type PinFailure } from "./policy.js";

/**
 * The autopilot (owner decision 2026-12-03; migration 0036). One invocation, then exit:
 * 1. read the owner's switch and the daily cap (autopilot_control); off or cap reached: nothing happens;
 * 2. gather eligible, engine-suitable programmes with a repository verified from the official page;
 * 3. order them by research score (policy.ts, "most likely to have a bug" first);
 * 4. for each, in order: pin the head commit on GitHub, evaluate the policy, record the verdict (pass or fail, every rule);
 * 5. on a pass: approve by policy, start the one run the approval allows, and execute it here, step by step (acquire, analyse,
 *    challenge, dossier: passive, no chain, no transaction); stop at the cap.
 * A repository refused in the last 24 hours is skipped, so failing candidates are not re-checked every hour.
 */

export interface AutopilotDeps { pool: Pool; github: RepositorySource; workerId?: string; log?: (o: Record<string, unknown>) => void; execute?: boolean; maxEvaluations?: number }
export interface AutopilotReport { status: "off" | "cap_reached" | "ran"; control: Control; evaluated: Array<{ repository: string; programme: string; score: number; verdict: "pass" | "fail"; failed: string[]; run_id?: string; run_status?: string }>; resumed?: Array<{ run_id: string; run_status: string }> }

export async function readControl(pool: Pool): Promise<Control> {
  const c = (await pool.query<{ enabled: boolean; daily_cap: number }>("SELECT enabled, daily_cap FROM autopilot_control")).rows[0];
  const n = (await pool.query<{ n: number }>("SELECT count(*)::int AS n FROM research_target_decisions WHERE decided_by_kind = 'policy' AND decided_at > now() - interval '24 hours'")).rows[0]!.n;
  return { enabled: c?.enabled === true, dailyCap: c?.daily_cap ?? 0, startedLast24h: n };
}

export async function gatherCandidates(pool: Pool): Promise<Candidate[]> {
  const { items } = await listPrograms(pool, { sort: "priority", limit: 1000 });
  const out: Candidate[] = [];
  for (const r of items as Array<Record<string, any>>) {
    const e = eligOf(r.resolved, String(r.verification));
    if (e.tier !== "eligible" || !e.engineSuitable) continue;
    const maps = (await pool.query<{ repository: string; verification_status: string; confidence: string; repository_github_id: string | null }>(
      "SELECT lower(repository) AS repository, verification_status, confidence, repository_github_id FROM bounty_repository_mappings WHERE bounty_program_id = $1 AND verification_status IN ('official_documentation', 'officially_confirmed')", [r.id])).rows;
    for (const m of maps) {
      const snaps = (await pool.query<{ id: string; commit_sha: string }>("SELECT id, commit_sha FROM repo_snapshots WHERE lower(repository) = $1 AND sealed_at IS NOT NULL ORDER BY sealed_at DESC", [m.repository])).rows;
      const openLeads = snaps[0] ? (await pool.query<{ n: number }>(`SELECT count(*)::int AS n FROM hypotheses h WHERE h.snapshot_id = $1
          AND NOT EXISTS (SELECT 1 FROM hypothesis_evaluations x WHERE x.hypothesis_id = h.id AND x.outcome IN ('weakens', 'contradicts'))`, [snaps[0].id])).rows[0]!.n : 0;
      const active = (await pool.query("SELECT 1 FROM workflow_runs WHERE workflow_type = 'repository_research' AND status IN ('queued','running','awaiting_approval') AND lower(input->>'value') = $1 LIMIT 1", [m.repository])).rowCount! > 0;
      out.push({ programmeId: r.id, project: r.project_name, priority: r.priority === null ? null : Number(r.priority), reward: r.reward === null ? null : Number(r.reward),
        verification: String(r.verification), status: String(r.status), eligibility: { tier: e.tier, engineSuitable: e.engineSuitable }, repository: m.repository,
        mapping: { verification_status: m.verification_status, confidence: m.confidence, repository_github_id: m.repository_github_id === null ? null : Number(m.repository_github_id) },
        history: { analysedCommits: snaps.map((s) => s.commit_sha), openLeads, activeRun: active } });
    }
  }
  return out;
}

/** Executes every step of one run in this process, in order (one step at a time; the worker claims only this run). */
export async function executeRun(pool: Pool, github: RepositorySource, runId: string, workerId: string): Promise<string> {
  const worker = new WorkflowWorker(pool, workerId, 900, 3);
  const ctx = { pool, worker, workerId, heartbeatMs: 15_000 };
  for (;;) {
    const step = await worker.claimNext([ACQUIRE_STEP_KEY, ...ANALYSIS_STEP_KEYS], runId);
    if (!step) break;
    if (step.step_key === ACQUIRE_STEP_KEY) await processAcquireRepositoryStep({ pool, worker, workerId, source: github }, step);
    else await dispatchAnalysisStep(ctx, step);
  }
  return (await pool.query<{ status: string }>("SELECT status FROM workflow_runs WHERE id = $1", [runId])).rows[0]?.status ?? "unknown";
}

/**
 * Policy-approved runs left unfinished by an earlier pass (the process stopped, or a step's lease lapsed) that have a step this pass can
 * take now: queued, or running with an expired lease. A step another process still holds (live lease) is left alone.
 */
export async function unfinishedPolicyRuns(pool: Pool): Promise<string[]> {
  return (await pool.query<{ id: string }>(`SELECT r.id FROM workflow_runs r
      JOIN research_run_approvals a ON a.workflow_run_id = r.id JOIN research_target_decisions d ON d.id = a.decision_id
     WHERE d.decided_by_kind = 'policy' AND r.status IN ('queued', 'running')
       AND EXISTS (SELECT 1 FROM workflow_steps s WHERE s.workflow_run_id = r.id
                    AND (s.status = 'queued' OR (s.status = 'running' AND s.lease_expires_at < now())))
       AND NOT EXISTS (SELECT 1 FROM workflow_steps s WHERE s.workflow_run_id = r.id AND s.status = 'running' AND s.lease_expires_at >= now())
     ORDER BY r.created_at`)).rows.map((r) => r.id);
}

/** executeRun, with one run's failure recorded in the log instead of ending the pass (the step keeps its own error and attempts). */
async function executeLogged(d: AutopilotDeps, runId: string, log: (o: Record<string, unknown>) => void): Promise<string> {
  try { return await executeRun(d.pool, d.github, runId, d.workerId ?? `autopilot-${process.pid}`); }
  catch (e) { log({ msg: "autopilot_run_error", run_id: runId, error: e instanceof Error ? e.message.slice(0, 300) : String(e) }); return "error"; }
}

/** The pinned commit's file list, classified (target-eligibility.ts); null when it cannot be read, which the policy refuses. */
export async function repositoryInventory(github: RepositorySource, repository: string, treeSha: string): Promise<RepositoryInventory | null> {
  try {
    const [owner, repo] = repository.split("/") as [string, string];
    const tree = await github.getTree(owner, repo, treeSha);
    return inventoryRepository(tree.entries.filter((e) => e.type === "blob").map((e) => e.path), tree.truncated);
  } catch { return null; }
}

export async function runAutopilot(d: AutopilotDeps): Promise<AutopilotReport> {
  const log = d.log ?? (() => undefined);
  let control = await readControl(d.pool);
  const report: AutopilotReport = { status: "ran", control, evaluated: [] };
  if (!control.enabled) { log({ msg: "autopilot_off" }); return { ...report, status: "off" }; }
  // finish what earlier passes started before starting anything new (resuming does not count against the cap: the run already did)
  if (d.execute !== false) for (const runId of await unfinishedPolicyRuns(d.pool)) {
    log({ msg: "autopilot_run_resumed", run_id: runId });
    const status = await executeLogged(d, runId, log); log({ msg: "autopilot_run_finished", run_id: runId, status, resumed: true });
    (report.resumed ??= []).push({ run_id: runId, run_status: status });
    control = await readControl(d.pool); if (!control.enabled) return { ...report, control, status: "off" };
  }
  if (control.startedLast24h >= control.dailyCap) { log({ msg: "autopilot_cap_reached", ...control }); return { ...report, control, status: "cap_reached" }; }
  const recentlyRefused = new Set((await d.pool.query<{ repository: string }>("SELECT DISTINCT repository FROM research_policy_verdicts WHERE verdict = 'fail' AND evaluated_at > now() - interval '24 hours'")).rows.map((r) => r.repository));
  const ranked = (await gatherCandidates(d.pool)).filter((c) => !recentlyRefused.has(c.repository))
    .map((c) => ({ c, pre: researchScore(c, null).score })).sort((a, b) => b.pre - a.pre || a.c.repository.localeCompare(b.c.repository));
  const max = d.maxEvaluations ?? Math.max(3, (control.dailyCap - control.startedLast24h) * 3);
  for (const { c } of ranked.slice(0, max)) {
    let pin: Pin | PinFailure;
    try {
      const p = await pinCommit(d.github, { repository: c.repository, expectedRepositoryId: c.mapping?.repository_github_id ?? -1 });
      pin = { ok: true, commit: p.commit, repositoryId: p.repository_id, archived: false, fork: p.notes.some((n) => /fork/.test(n)), notes: p.notes, inventory: await repositoryInventory(d.github, c.repository, p.tree) };
    } catch (e) { pin = { ok: false, code: e instanceof PinRefused ? e.code : "github_error", message: e instanceof Error ? e.message.slice(0, 200) : String(e) }; }
    const score = researchScore(c, pin.ok ? pin.commit : null);
    const verdict = evaluatePolicy(c, pin, control);
    const v = { policyVersion: POLICY_VERSION, programmeId: c.programmeId, repository: c.repository, commit: pin.ok ? pin.commit : null, rules: verdict.rules, score: score.score, components: score.components, explanation: score.explanation };
    if (!verdict.pass || !pin.ok) {
      await recordPolicyRefusal(d.pool, v);
      report.evaluated.push({ repository: c.repository, programme: c.project, score: score.score, verdict: "fail", failed: verdict.rules.filter((r) => !r.passed).map((r) => r.rule) });
      log({ msg: "autopilot_refused", repository: c.repository, score: score.score, failed: verdict.rules.filter((r) => !r.passed).map((r) => r.rule) });
      continue;
    }
    const { decision_id } = await approveByPolicy(d.pool, { ...v, commit: pin.commit });
    const { run_id } = await startApprovedRun(d.pool, decision_id, POLICY_VERSION);
    log({ msg: "autopilot_run_started", repository: c.repository, commit: pin.commit, score: score.score, run_id });
    const entry: AutopilotReport["evaluated"][number] = { repository: c.repository, programme: c.project, score: score.score, verdict: "pass", failed: [], run_id };
    if (d.execute !== false) { entry.run_status = await executeLogged(d, run_id, log); log({ msg: "autopilot_run_finished", run_id, status: entry.run_status }); }
    report.evaluated.push(entry);
    control = await readControl(d.pool);
    if (!control.enabled || control.startedLast24h >= control.dailyCap) break;
  }
  report.control = control;
  return report;
}
