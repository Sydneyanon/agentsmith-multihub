import { randomBytes, randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createRepositoryResearchRun } from "../acquisition/step.js";
import { buildApp } from "../app.js";
import { AuthFailureLimiter } from "../auth.js";
import { WorkerApiClient } from "../worker-api-client.js";
import { remoteStepKeys } from "../worker-remote.js";
import { mintWorkerToken } from "../worker-tokens.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * Option D, gate 3 (worker isolation) on a THROWAWAY database: the two server-side limits that had no dedicated test.
 * 1. Failed worker-token attempts are throttled per client, and a throttled client is refused before any token check.
 * 2. Per-token storage quotas (D4) are enforced by the API itself, in the same transaction as the write: a refused upload stores nothing.
 */
const OPERATOR = randomBytes(36).toString("base64url");
const SWITCHES = { STRUCTURAL_ANALYSIS_ENABLED: "true", WORKER_ALLOW_UNSIGNED_APPROVALS: "true" }; // unsigned approvals: this suite tests the pipeline (gate 1: signed-approvals.integration.test.ts)

describe.skipIf(skipIntegration)("the worker API enforces its auth-failure limit and per-token storage quotas", () => {
  let db: TestDatabase; let app: FastifyInstance; let base = "";
  const owner = () => db.ownerPool;
  const relaxed = () => new AuthFailureLimiter({ perClientMax: 1e6, globalMax: 1e6, windowMs: 60_000 });
  const strict = new AuthFailureLimiter({ perClientMax: 3, globalMax: 1e6, windowMs: 60_000 });

  beforeAll(async () => {
    db = await migratedTestDatabase();
    app = buildApp({ pool: owner(), apiBearerToken: OPERATOR, hubAllowedHosts: [], limiter: relaxed(), engineInfo: { expectedMigrations: null },
      workerApi: { reaperIntervalMs: 0, limiter: strict, quotas: { maxBytesStored: 8, maxBlobs: 2 } } });
    await app.listen({ host: "127.0.0.1", port: 0 });
    base = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
  }, 60_000);
  afterAll(async () => { await app?.close(); await db?.drop(); });

  async function call(op: string, body: unknown, token: string | null) {
    const headers: Record<string, string> = { "content-type": "application/json", "idempotency-key": randomUUID() };
    if (token) headers["authorization"] = `Bearer ${token}`;
    const res = await fetch(`${base}/internal/worker/v1/${op}`, { method: "POST", headers, body: JSON.stringify(body) });
    const text = await res.text(); let json: any = null; try { json = JSON.parse(text); } catch { /* not json */ }
    return { status: res.status, json, retryAfter: res.headers.get("retry-after") };
  }

  it("storage quota: an upload over the byte or blob limit is refused (413) and stores nothing; uploads within it succeed", async () => {
    const run = await createRepositoryResearchRun(owner(), { repository: "acme/quota", ref: "main" }, "operator", { structuralAnalysis: true });
    const minted = await mintWorkerToken(owner(), { runId: run.runId, createdBy: "operator@test" });
    const c = new WorkerApiClient({ baseUrl: base, token: minted.token, backoffMs: 1, attempts: 1 });
    const step = await c.claimNext(remoteStepKeys(SWITCHES)); expect(step!.id).toBe(run.stepId);
    const blobs = async () => Number((await owner().query("SELECT count(*) FROM worker_blob_uploads WHERE token_id = $1", [minted.tokenId])).rows[0].count);

    const big = await call("put_blob", { step_id: step!.id, content_base64: Buffer.from("x".repeat(16)).toString("base64") }, minted.token);
    expect(big.status).toBe(413); expect(big.json.error).toBe("storage_quota_exceeded");
    expect(await blobs()).toBe(0);

    expect((await call("put_blob", { step_id: step!.id, content_base64: Buffer.from("abc").toString("base64") }, minted.token)).status).toBe(200);
    expect((await call("put_blob", { step_id: step!.id, content_base64: Buffer.from("def").toString("base64") }, minted.token)).status).toBe(200);
    expect(await blobs()).toBe(2);
    const third = await call("put_blob", { step_id: step!.id, content_base64: Buffer.from("g").toString("base64") }, minted.token);
    expect(third.status).toBe(413); expect(third.json.error).toBe("storage_quota_exceeded");
    expect(await blobs()).toBe(2);
  });

  // last: it throttles this client for the rest of the window
  it("auth-failure limit: after 3 bad tokens the client is throttled (429 + retry-after), even when it then presents a valid token", async () => {
    const run = await createRepositoryResearchRun(owner(), { repository: "acme/limits", ref: "main" }, "operator", { structuralAnalysis: true });
    const minted = await mintWorkerToken(owner(), { runId: run.runId, createdBy: "operator@test" });
    const forged = `wct1_${randomBytes(16).toString("hex")}_${randomBytes(32).toString("base64url")}`;
    for (const bad of ["not-a-token", forged, null]) {
      const r = await call("heartbeat", { step_id: run.stepId }, bad);
      expect(r.status).toBe(401); expect(r.json.error).toBe("token_invalid");
    }
    const throttled = await call("heartbeat", { step_id: run.stepId }, minted.token);
    expect(throttled.status).toBe(429); expect(throttled.json.error).toBe("too_many_attempts");
    expect(Number(throttled.retryAfter)).toBeGreaterThan(0);
    // the refusals are audited without the token, and the valid token was never used
    const audited = (await owner().query("SELECT payload FROM audit_events WHERE action LIKE 'worker\\_api.%' AND payload->>'code' = 'token_invalid'")).rows;
    expect(audited.length).toBe(3);
    expect(JSON.stringify(audited)).not.toContain(minted.token.slice(-20));
    expect((await owner().query("SELECT last_used_at FROM worker_capability_tokens WHERE id = $1", [minted.tokenId])).rows[0].last_used_at).toBeNull();
  });
});
