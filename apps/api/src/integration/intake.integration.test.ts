import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { AuthFailureLimiter } from "../auth.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const TOKEN = randomBytes(36).toString("base64url");
const SHA = "020dbdbde3e0c2e8de5f3944e7455e438b0995d5";

/** POST /v1/intake over real Postgres: a GitHub repository URL queues a real repository_research run; ideas and other URLs keep the template run. */
describe.skipIf(skipIntegration)("intake routes leads to the right workflow", () => {
  let db: TestDatabase; let app: FastifyInstance;
  beforeAll(async () => {
    db = await migratedTestDatabase();
    app = buildApp({ pool: db.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }) });
    await app.ready();
  });
  afterAll(async () => { await app?.close(); await db?.drop(); });
  const post = (payload: unknown) => app.inject({ method: "POST", url: "/v1/intake", headers: { authorization: `Bearer ${TOKEN}`, "content-type": "application/json" }, payload: JSON.stringify(payload) });
  const steps = async (runId: string) => (await db.ownerPool.query("SELECT step_key, sequence, role, status, input FROM workflow_steps WHERE workflow_run_id = $1 ORDER BY sequence", [runId])).rows;
  const run = async (runId: string) => (await db.ownerPool.query("SELECT workflow_type, status, input, created_by FROM workflow_runs WHERE id = $1", [runId])).rows[0];

  it("a repository URL pinned to a commit creates a repository_research run with the structural stages, passive, no Slither, no dependencies, no APEX", async () => {
    const res = await post({ kind: "url", value: `https://github.com/crytic/not-so-smart-contracts/tree/${SHA}`, source: "github", notes: "teaching repository" });
    expect(res.statusCode).toBe(202);
    const body = res.json();
    expect(body).toMatchObject({ status: "queued", workflow_type: "repository_research", repository: "crytic/not-so-smart-contracts", ref: SHA, next: "acquire_repository",
      steps: ["acquire_repository", "analyze_structure", "challenge_leads", "build_dossier"] });
    expect(typeof body.id).toBe("string"); expect(typeof body.correlationId).toBe("string");
    const r = await run(body.id);
    expect(r.workflow_type).toBe("repository_research");
    expect(r.input).toMatchObject({ kind: "repository", value: "crytic/not-so-smart-contracts", ref: SHA, execution_mode: "passive_only", intake: { submitted_url: `https://github.com/crytic/not-so-smart-contracts/tree/${SHA}`, source: "github", notes: "teaching repository" } });
    expect(r.input.apex_shadow).toBeUndefined();
    const s = await steps(body.id);
    expect(s.map((x) => x.step_key)).toEqual(["acquire_repository", "analyze_structure", "challenge_leads", "build_dossier"]);
    expect(s[0].input).toEqual({ repository: "crytic/not-so-smart-contracts", ref: SHA });
    const audit = (await db.ownerPool.query("SELECT action, payload FROM audit_events WHERE entity_id = $1 ORDER BY id", [body.id])).rows;
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(["repository_research.created", "intake.created"]));
  });

  it("an unpinned repository URL leaves the commit to be resolved (and recorded) at acquisition; optional stages only on request", async () => {
    const res = await post({ kind: "url", value: "https://github.com/acme/vault", analysis: { dependencies: true } });
    expect(res.statusCode).toBe(202);
    expect(res.json().ref).toBeNull();
    expect((await steps(res.json().id)).map((x) => x.step_key)).toEqual(["acquire_repository", "acquire_dependencies", "analyze_structure", "challenge_leads", "build_dossier"]);
    expect((await steps(res.json().id))[0].input).toEqual({ repository: "acme/vault" });
  });

  it("an idea creates the template run and says it is not an analysis", async () => {
    const res = await post({ kind: "idea", value: "Check whether role changes invalidate sessions" });
    expect(res.statusCode).toBe(202);
    expect(res.json()).toMatchObject({ workflow_type: "link_or_idea_intake", next: "passive_source_resolution" });
    expect(res.json().workflow_description).toMatch(/question template workflow, not an analysis/);
    expect((await run(res.json().id)).workflow_type).toBe("link_or_idea_intake");
    expect((await steps(res.json().id))).toHaveLength(8);
  });

  it("a non-GitHub URL, and a GitHub file URL, are handled as before (template run)", async () => {
    for (const value of ["https://example.com/protocol/docs", "https://github.com/acme/vault/blob/main/src/Vault.sol"]) {
      const res = await post({ kind: "url", value });
      expect(res.statusCode).toBe(202);
      expect(res.json().workflow_type).toBe("link_or_idea_intake");
      expect((await run(res.json().id)).input.source_reference.canonicalUrl).toBe(value);
    }
    expect((await post({ kind: "url", value: "https://example.com/x", analysis: { slither_scan: true } })).statusCode).toBe(400);
  });

  it("URL validation and the SSRF layer still refuse before anything is created", async () => {
    const before = Number((await db.ownerPool.query("SELECT count(*) FROM workflow_runs")).rows[0].count);
    for (const value of ["file:///etc/passwd", "http://127.0.0.1/acme/vault", "https://github.com:8443/acme/vault", "https://u:p@github.com/acme/vault", "http://169.254.169.254/latest"]) {
      expect((await post({ kind: "url", value })).statusCode).toBe(400);
    }
    expect((await post({ kind: "url", value: "https://github.com/acme/vault", analysis: { apex_shadow: { approvedBy: "x" } } })).statusCode).toBe(400);
    expect(Number((await db.ownerPool.query("SELECT count(*) FROM workflow_runs")).rows[0].count)).toBe(before);
  });
});
