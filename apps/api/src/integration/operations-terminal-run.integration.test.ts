import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { runProgress } from "../operations-api.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * Found by the first-investigation rehearsal (docs/research-runs/rehearsal-1): the Operations view of a FINISHED run.
 * 1. A failed run whose later steps were never claimed named one of those queued steps as its "current step", as if it were still due.
 * 2. Every successful remote run ends with one refused claim (code run_terminal: the run had ended, which is how the run-scoped worker
 *    learns to stop). The view explained it as "bad token, schema or foreign step", i.e. as a fault.
 */
describe.skipIf(skipIntegration)("operations progress of a finished run", () => {
  let db: TestDatabase;
  beforeAll(async () => { db = await migratedTestDatabase(); });
  afterAll(async () => { await db?.drop(); });

  const seed = async (runStatus: string, steps: Array<[string, string]>) => {
    const run = (await db.ownerPool.query<{ id: string }>("INSERT INTO workflow_runs (workflow_type, status, input) VALUES ('repository_research', $1, '{}'::jsonb) RETURNING id", [runStatus])).rows[0]!.id;
    for (const [i, [key, status]] of steps.entries()) await db.ownerPool.query(
      `INSERT INTO workflow_steps (workflow_run_id, step_key, sequence, role, status, attempt, input, error, completed_at) VALUES ($1, $2, $3, 'r', $4, $5, '{}'::jsonb, $6::jsonb, CASE WHEN $4 IN ('succeeded','failed') THEN now() END)`,
      [run, key, i, status, status === "queued" ? 0 : 1, status === "failed" ? JSON.stringify({ message: "signed approval refused (approval_unknown_key)", retryable: false }) : null]);
    return run;
  };
  type Overall = { state: string; state_basis: string; notes: string[]; issues: { refusals: { total: number; by_code: Record<string, number> } } };
  const overall = async (run: string) => ((await runProgress(db.pool, run)) as { panels: Array<Overall & { id: string }> }).panels.find((x) => x.id === "overall")!;
  const refuse = (run: string, code: string) => db.ownerPool.query(
    "INSERT INTO audit_events (actor, action, entity_type, entity_id, reason, payload) VALUES ('worker-api', 'worker_api.refused', 'workflow_run', $1, 'refused', $2::jsonb)", [run, JSON.stringify({ code, operation: "claim" })]);

  it("a failed run names no queued step as its current step, and says which steps never ran", async () => {
    const run = await seed("failed", [["acquire_repository", "failed"], ["analyze_structure", "queued"], ["challenge_leads", "queued"], ["build_dossier", "queued"]]);
    const o = await overall(run);
    expect(o.state).toBe("failed");
    expect(o.state_basis).not.toMatch(/current step/);
    expect(o.state_basis).toContain("3 step(s) never ran (the run ended)");
  });

  it("a running run still names its current step", async () => {
    const run = await seed("running", [["acquire_repository", "succeeded"], ["analyze_structure", "queued"]]);
    const o = await overall(run);
    expect(o.state_basis).toContain("current step analyze_structure (queued)");
  });

  it("the end-of-run claim refusal (run_terminal) is explained as the worker's stop signal, not as a fault; others keep the fault wording", async () => {
    const run = await seed("succeeded", [["acquire_repository", "succeeded"]]);
    await refuse(run, "run_terminal");
    const o = await overall(run);
    expect(o.issues.refusals).toMatchObject({ total: 1, by_code: { run_terminal: 1 } }); // still counted: every number is a count of records
    expect(o.notes.join(" ")).not.toMatch(/bad token/);
    expect(o.notes.join(" ")).toMatch(/1 worker-API refusal\(s\) with code run_terminal: the run had already ended/);
    await refuse(run, "token_unknown");
    const o2 = await overall(run);
    expect(o2.notes.join(" ")).toMatch(/1 worker-API refusals name no step of this run \(bad token, schema or foreign step\)/);
  });
});
