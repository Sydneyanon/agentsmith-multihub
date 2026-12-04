import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { StepError } from "../step-errors.js";
import { runWorkerLoop, type LogFn } from "../worker-loop.js";
import { WorkflowWorker } from "../worker.js";
import {
  assertIntegrationConfigured, auditCount, migratedTestDatabase, runRow, seedRun, skipIntegration, stepRow, type TestDatabase,
} from "./harness.js";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });

describe.skipIf(skipIntegration)("worker loop over the real queue SQL", () => {
  let db: TestDatabase;
  beforeAll(async () => {
    assertIntegrationConfigured();
    db = await migratedTestDatabase();
  });
  afterAll(async () => { await db?.drop(); });

  /** Drive the real loop and the real WorkflowWorker until the queue for these keys is empty. */
  async function drive(keys: string[], execute: (worker: WorkflowWorker, step: Awaited<ReturnType<WorkflowWorker["claimNext"]>> & object) => Promise<void>) {
    const worker = new WorkflowWorker(db.pool, "loop-worker", 30, 3);
    const controller = new AbortController();
    const logs: Array<{ level: string; message: string }> = [];
    const sleeps: number[] = [];
    const log: LogFn = (level, message) => { logs.push({ level, message }); };
    await runWorkerLoop({
      maxAttempts: worker.maxAttempts,
      reapExhaustedLeases: () => worker.reapExhaustedLeases(),
      claimNext: async () => {
        const step = await worker.claimNext(keys);
        if (!step) controller.abort();
        return step;
      },
      fail: (id, reason, retryable) => worker.fail(id, reason, retryable),
      execute: (step) => execute(worker, step),
    }, controller.signal, { sleep: async (ms) => { sleeps.push(ms); }, log, pollMs: 0 });
    return { logs, sleeps };
  }

  it("retries a transient failure through the real queue and then completes the run", async () => {
    const keys = ["loop_recover_a", "loop_recover_b"];
    const { runId, stepIds } = await seedRun(db.pool, keys);
    let calls = 0;
    const { sleeps } = await drive(keys, async (worker, step) => {
      calls += 1;
      if (step.step_key === "loop_recover_a" && step.attempt < 3) throw new StepError("GitHub API returned HTTP 503", true);
      await worker.complete(step.id, { ok: true });
    });
    expect(calls).toBe(4); // A fails twice, succeeds on attempt 3, then B succeeds
    expect(await stepRow(db.pool, stepIds[0]!)).toMatchObject({ status: "succeeded", attempt: 3 });
    expect(await stepRow(db.pool, stepIds[1]!)).toMatchObject({ status: "succeeded", attempt: 1 });
    expect((await runRow(db.pool, runId)).status).toBe("succeeded");
    expect(await auditCount(db.pool, stepIds[0]!, "workflow_step.claimed")).toBe(3);
    expect(await auditCount(db.pool, stepIds[0]!, "workflow_step.failed")).toBe(2);
    expect(sleeps).toEqual(expect.arrayContaining([5_000, 10_000])); // exponential retry backoff between attempts
  });

  it("ends a persistently transient failure at the ceiling with the limit stated, and fails the run", async () => {
    const keys = ["loop_ceiling"];
    const { runId, stepIds } = await seedRun(db.pool, keys);
    await drive(keys, async () => { throw new StepError("GitHub API returned HTTP 502", true); });
    const step = await stepRow(db.pool, stepIds[0]!);
    expect(step).toMatchObject({ status: "failed", attempt: 3 });
    expect((step.error as { message: string; retryable: boolean }).message).toBe(
      "GitHub API returned HTTP 502 [transient failure, retry limit reached: attempt 3 of 3]",
    );
    expect((await runRow(db.pool, runId)).status).toBe("failed");
    expect(await auditCount(db.pool, stepIds[0]!, "workflow_step.failed")).toBe(3);
  });

  it("fails a permanent error on the first attempt with its message unchanged", async () => {
    const keys = ["loop_permanent"];
    const { runId, stepIds } = await seedRun(db.pool, keys);
    await drive(keys, async () => { throw new Error("Referenced source snapshot is missing or its content hash does not match workflow evidence"); });
    const step = await stepRow(db.pool, stepIds[0]!);
    expect(step).toMatchObject({ status: "failed", attempt: 1 });
    expect(step.error).toEqual({ message: "Referenced source snapshot is missing or its content hash does not match workflow evidence", retryable: false });
    expect((await runRow(db.pool, runId)).status).toBe("failed");
  });

  it("keeps working after the database terminates every connection mid-run", async () => {
    const keys = ["loop_backend_kill"];
    const a = await seedRun(db.pool, keys);
    const b = await seedRun(db.pool, keys);
    // The roles the worker's pool (and, in restricted mode, the owner pool) log in as: exactly the connections this test must sever.
    const loginOf = async (pool: typeof db.pool) => (await pool.query<{ u: string }>("SELECT current_user AS u")).rows[0]!.u;
    const workerRole = await loginOf(db.pool);
    const roles = [...new Set([workerRole, await loginOf(db.ownerPool)])];
    let killed = false;
    let targeted = -1;
    let terminated = 0;
    let workerTerminated = 0;
    const { logs } = await drive(keys, async (worker, step) => {
      if (!killed) {
        killed = true;
        // Target the connections of the roles the pools log in as, on this database only. Selecting by "not a superuser" (the previous
        // version) selected nothing when TEST_DATABASE_URL logs in as a superuser (postgres, or any superuser test login): the pools' own
        // connections were then superuser-owned, nothing was terminated and the recovery path was never exercised. Selecting by login
        // role keeps what that version fixed: a superuser-owned backend that is not ours (an autovacuum worker, a psql session) is never
        // selected, so PostgreSQL cannot refuse the whole statement with "permission denied to terminate process". (No backend_type
        // filter: without pg_read_all_stats a login sees backend_type as NULL for other roles' backends, e.g. the restricted runtime role.)
        const r = await db.adminPool.query<{ ok: boolean; usename: string }>(
          `SELECT pg_terminate_backend(a.pid) AS ok, a.usename FROM pg_stat_activity a
            WHERE a.datname = $1 AND a.pid <> pg_backend_pid() AND a.usename = ANY($2::text[])`,
          [db.name, roles],
        );
        targeted = r.rows.length;
        terminated = r.rows.filter((row) => row.ok).length;
        workerTerminated = r.rows.filter((row) => row.ok && row.usename === workerRole).length;
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      await worker.complete(step.id, { ok: true });
    });
    expect(workerTerminated).toBeGreaterThan(0); // the worker's own pool lost its connections
    expect(terminated).toBe(targeted); // every targeted connection was terminated, none refused
    expect((await runRow(db.pool, a.runId)).status).toBe("succeeded");
    expect((await runRow(db.pool, b.runId)).status).toBe("succeeded");
    expect(logs.filter((entry) => entry.message === "step_failed" && entry.level === "error")).toHaveLength(0);
  });
});
