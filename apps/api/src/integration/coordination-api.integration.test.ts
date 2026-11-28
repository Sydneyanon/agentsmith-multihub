import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createRepositoryResearchRun } from "../acquisition/step.js";
import { APEX_SHADOW_TARGET as T } from "../apex/shadow-target.js";
import { buildApp } from "../app.js";
import { AuthFailureLimiter } from "../auth.js";
import { runC1C3Demonstration, type DemoRecord } from "./c1c3-demo.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * GET /v1/research/runs/:id/coordination against REAL persisted records of a disposable database: the C1-C3 demonstration's runs
 * (controlled fixtures; a labelled Slither stand-in; the unchanged APEX engine as a measurement). Every value the hub shows is checked
 * against the stored records it claims to come from. Read-only: the route writes nothing.
 */
vi.setConfig({ testTimeout: 300_000, hookTimeout: 600_000 });
const OPERATOR = randomBytes(36).toString("base64url");
const HEX = /^[0-9a-f]{64}$/;

describe.skipIf(skipIntegration)("Operations API: the coordination view of a run (development only; stored records only)", () => {
  let db: TestDatabase; let app: FastifyInstance; let base = ""; let rec: DemoRecord; let main: any; let blockedRunId = ""; let queuedRunId = "";
  const bodies: string[] = [];
  async function get(path: string, token: string | null = OPERATOR): Promise<{ status: number; json: any }> {
    const res = await fetch(`${base}${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} });
    const text = await res.text(); bodies.push(text); return { status: res.status, json: text ? JSON.parse(text) : null };
  }
  const count = async (sql: string, params: unknown[] = []) => Number((await db.ownerPool.query<{ n: string }>(sql, params)).rows[0]!.n);
  beforeAll(async () => {
    db = await migratedTestDatabase();
    rec = (await runC1C3Demonstration(db)).record;
    blockedRunId = (await db.ownerPool.query<{ id: string }>("SELECT id FROM workflow_runs WHERE input->>'value' = 'acme-labs/blocked' ORDER BY created_at LIMIT 1")).rows[0]!.id;
    queuedRunId = (await createRepositoryResearchRun(db.pool, { repository: "acme-labs/never-run", ref: "c".repeat(40) }, "t", { structuralAnalysis: true })).runId; // created; no worker ever claims it
    // the API as in production, but with NO tool binaries and NO switches in its environment (what the process env here holds is what is reported)
    app = buildApp({ pool: db.ownerPool, apiBearerToken: OPERATOR, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1e6, globalMax: 1e6, windowMs: 60_000 }), engineInfo: { expectedMigrations: null, dataKind: "test" } as never });
    await app.listen({ host: "127.0.0.1", port: 0 });
    base = `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
    main = (await get(`/v1/research/runs/${rec.run.id}/coordination`)).json;
  });
  afterAll(async () => { await app?.close(); await db?.drop(); });

  it("is a read-only operator route: token required, unknown run 404, bad id 400, nothing is written by reading it", async () => {
    expect((await get(`/v1/research/runs/${rec.run.id}/coordination`, null)).status).toBe(401);
    expect((await get(`/v1/research/runs/${rec.run.id}/coordination`, "wrong-token")).status).toBe(401);
    expect((await get("/v1/research/runs/not-a-uuid/coordination")).status).toBe(400);
    expect((await get("/v1/research/runs/00000000-0000-4000-8000-000000000000/coordination")).status).toBe(404);
    const before = [await count("SELECT count(*) AS n FROM audit_events"), await count("SELECT count(*) AS n FROM research_blobs"), await count("SELECT count(*) AS n FROM hypothesis_evaluations"), await count("SELECT count(*) AS n FROM workflow_steps WHERE status = 'succeeded'")];
    const again = await get(`/v1/research/runs/${rec.run.id}/coordination`);
    expect(again.status).toBe(200); expect(again.json).toMatchObject({ version: "run-coordination/1", development_only: true, run: { id: rec.run.id, repository: T.repository, status: "succeeded", snapshot_id: rec.snapshot.id, snapshot_sealed: true } });
    expect([await count("SELECT count(*) AS n FROM audit_events"), await count("SELECT count(*) AS n FROM research_blobs"), await count("SELECT count(*) AS n FROM hypothesis_evaluations"), await count("SELECT count(*) AS n FROM workflow_steps WHERE status = 'succeeded'")]).toEqual(before);
    const { generated_at: _a, ...x } = main; const { generated_at: _b, ...y } = again.json; void _a; void _b;
    expect(y).toEqual(x); // the same records give the same document
  });

  it("the shared protocol model: identity, repository, sealed snapshot, creation time, sections with status, fact provenance and counts", async () => {
    const m = main.shared_model;
    expect(m).toMatchObject({ recorded: true, available: true, sha256: rec.shared_model.sha256, base_sha256: rec.shared_model.base_sha256, schema: "agentsmith-shared-protocol-model/1", verified_on_read: "re-hashed on read",
      repository: T.repository, snapshot: { id: rec.snapshot.id, commit_sha: T.commit, manifest_sha256: rec.snapshot.manifest_sha256, matches_sealed_snapshot: true }, built_by: "analyze_structure", derived_by: "worker", dependency_manifest_digest: rec.dependencies.digest });
    const completed = (await db.ownerPool.query<{ at: Date }>("SELECT completed_at AS at FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = 'analyze_structure'", [rec.run.id])).rows[0]!.at;
    expect(m.created_at).toBe(completed.toISOString());
    expect(Object.fromEntries(m.sections.map((s: any) => [s.key, s.status === "computed" ? `computed:${s.epistemic}` : "not_computed"]))).toEqual(rec.shared_model.sections);
    for (const s of m.sections) { if (s.status === "computed") expect(s.provenance.method.length, s.key).toBeGreaterThan(10); else expect(s.reason.length, s.key).toBeGreaterThan(20); }
    expect(m.not_computed.map((n: any) => n.section)).toEqual(expect.arrayContaining(["assets_accounting", "invariants", "actors_permissions.actors", "unsupported_features.gate_observations"]));
    // counts are the facts of the stored document, by their own status
    const facts = (k: string) => m.sections.find((s: any) => s.key === k).facts;
    expect(facts("state").derived).toBe(rec.shared_model.facts["state.variables"]);
    expect(facts("unresolved_questions").unknown).toBe(rec.shared_model.facts["unresolved_questions.questions"]);
    expect(facts("unsupported_features").parsed).toBe(rec.shared_model.facts["unsupported_features.predicted"]);
    expect(m.fact_counts.verified).toBe(2); // exactly the two acquired dependencies' content identity; nothing else is ever `verified`
    expect(m.fact_counts.unknown).toBeGreaterThan(0); expect(m.fact_counts.parsed).toBeGreaterThan(0); expect(m.fact_counts.derived).toBeGreaterThan(0);
    expect(m.fact_provenance).toMatch(/None of them means understood/);
  });

  it("engine consumption: each engine that ran recorded the SAME model hash, whether its input matched, how it ended and its real limitations", () => {
    const by = Object.fromEntries(main.engines.map((e: any) => [e.id, e]));
    expect(Object.keys(by)).toEqual(["structural_analysis", "slither", "challenge", "dossier", "apex_shadow"]);
    for (const e of main.engines) { expect(e.in_run, e.id).toBe(true); expect(e.ran, e.id).toBe("completed"); expect(e.model.consumed_sha256, e.id).toBe(rec.shared_model.sha256); expect(e.model.matches_sealed_model, e.id).toBe(true); expect(e.limitations.length, e.id).toBeGreaterThan(0); }
    expect(main.model_consistency).toMatchObject({ recorded_model_sha256: rec.shared_model.sha256, all_equal: true, consumers_recording_a_hash: ["structural_analysis", "slither", "challenge", "dossier", "apex_shadow"] });
    expect(by.structural_analysis.model.relation).toBe("builds"); expect(by.slither.model.relation).toBe("reads");
    expect(by.challenge.model.detail).toMatch(/\d+ sealed sources checked against the model's inputs before anything was executed/);
    expect(by.apex_shadow.model.detail).toMatch(/20 of 20 in-scope files are byte-for-byte the model's inputs/);
    expect(by.slither.basis).toBe("worker_reported"); expect(by.apex_shadow.basis).toBe("worker_reported"); expect(by.structural_analysis.basis).toBe("worker_reported"); // direct mode: nothing here is API-derived, and it is not shown as such
    expect(by.apex_shadow.result).toMatch(/^APEX shadow: unvalidated, not evidence: /); expect(by.apex_shadow.limitations[0]).toMatch(/never enters the leads, the evaluations, the dossier or the outcome counts/);
    expect(by.apex_shadow.limitations.some((l: string) => /fidelity gate abstained on/.test(l))).toBe(true);
    expect(by.challenge.limitations.some((l: string) => /same-family corroboration, never independent confirmation/.test(l))).toBe(true);
    // results are the step outputs' own numbers; a number that is not recorded is never shown as a guess
    expect(by.dossier.result).toMatch(new RegExp(`^${rec.dossier.investigations} investigations from ${rec.dossier.entries} hypotheses; content hash ${rec.dossier.content_sha256.slice(0, 12)}`));
    expect(by.challenge.result).toMatch(/^\d+ specialist leads challenged, 3 Slither leads; evaluations recorded by the worker \(count not recorded in the step output\)/);
    expect(by.slither.result).toMatch(/^slither@0\.11\.3: 3 leads recorded, 1 informational detections counted/);
    for (const e of main.engines) expect(e.result, e.id).not.toMatch(/\?/);
    expect(by.dossier.limitations.every((l: string) => l.startsWith("recorded by the dossier: "))).toBe(true);
  });

  it("an engine that did not run reads `did_not_run`, never operational: a tool that abstained, a stage the run does not have, a run no worker touched", async () => {
    const b = (await get(`/v1/research/runs/${blockedRunId}/coordination`)).json;
    const by = Object.fromEntries(b.engines.map((e: any) => [e.id, e]));
    expect(by.slither).toMatchObject({ in_run: true, ran: "abstained" }); expect(by.slither.result).toMatch(/^abstained: cannot compile: dependency lib\/ghost unavailable/);
    expect(by.slither.limitations.some((l: string) => /NOT evidence that Slither would find nothing/.test(l))).toBe(true);
    expect(by.apex_shadow).toMatchObject({ in_run: false, ran: "did_not_run", basis: "not_recorded", model: { consumed_sha256: "not_recorded", matches_sealed_model: "not_recorded" } });
    expect(by.apex_shadow.ran_basis).toMatch(/^did not run: APEX is off by default/);
    // a run that exists but that no worker has processed: every engine did not run, and nothing is invented for it
    const q = (await get(`/v1/research/runs/${queuedRunId}/coordination`)).json;
    for (const e of q.engines) { expect(e.ran, e.id).toBe("did_not_run"); expect(e.model.consumed_sha256, e.id).toBe("not_recorded"); expect(e.model.matches_sealed_model, e.id).toBe("not_recorded"); expect(e.basis, e.id).toBe("not_recorded"); }
    expect(q.engines.filter((e: any) => e.in_run).map((e: any) => e.id)).toEqual(["structural_analysis", "challenge", "dossier"]);
    expect(q.shared_model).toEqual({ recorded: false, reason: "not recorded: the structural-analysis step is queued" });
    expect(q.investigations).toEqual({ available: false, reason: "not recorded: no snapshot" });
    expect(q.dependencies).toMatchObject({ stage: "not_in_run", items: [] });
    expect(q.model_consistency.all_equal).toBe("not_recorded");
    for (const e of [...b.engines, ...q.engines]) expect(JSON.stringify([e.ran, e.ran_basis])).not.toMatch(/operational/i);
  });

  it("shared investigations: identity, contributing engines and families, separate evidence, status, independence, uncertainty, decisions", () => {
    const v = main.investigations;
    expect(v).toMatchObject({ available: true, key_scheme: "agentsmith-lead-key/2", resolver: "lead-identity-resolver/1", items_total: rec.dossier.investigations, decisions_total: rec.identity.decisions.length });
    expect(v.summary).toEqual(rec.investigation_summary);
    const shared = v.items.find((i: any) => i.investigation_id === rec.shared_hypothesis!.investigation_id);
    expect(shared).toMatchObject({ lead_key: rec.shared_hypothesis!.lead_key, key_scheme: "agentsmith-lead-key/2", identity_status: "resolved", mechanism: ["call:low-level-call:msg.sender@withdraw()#0"], analysis_families: ["agentsmith-solidity-parser", "slither-ir"], independent_generation: true, evaluation_status: "corroborated_same_family" });
    expect(shared.engines.map((e: any) => [e.generator, e.analysis_family, e.produced_by_step])).toEqual([["solidity-structural-specialists@1", "agentsmith-solidity-parser", "analyze_structure"], ["slither@0.11.3", "slither-ir", "slither_scan"]]);
    expect(new Set(shared.engines.map((e: any) => e.hypothesis_id)).size).toBe(2); // two hypotheses, kept apart
    // evidence is one record per evaluation, attributed to the hypothesis it evaluates
    expect(shared.evidence.supporting.map((e: any) => [e.generator, e.relation_to_generator, e.relation_to_investigation, e.label])).toEqual([
      ["solidity-structural-specialists@1", "same-family", "same-family", "same-family corroboration (NOT independent)"], ["slither@0.11.3", "cross-family", "same-family", "same-family corroboration (NOT independent)"]]);
    expect(shared.independence).toMatchObject({ label: "same-family corroboration only: NOT independent", same_family: 2, cross_family: 0 });
    expect(shared.uncertainty.length).toBeGreaterThan(0);
    expect(shared.decisions).toEqual([expect.objectContaining({ decision: "merged", rule: "same_mechanism_anchor" }), expect.objectContaining({ decision: "kept_separate", relationship: "uncertain" })]);
    // the contradiction case: the refutation is listed under contradicting evidence, once per hypothesis it was recorded on
    const contra = v.items.find((i: any) => i.investigation_id === rec.contradiction_case!.investigation_id);
    const recorded = rec.contradiction_case!.contributions.flatMap((c) => c.evaluations.map((e) => ({ hypothesis: c.hypothesis_id, evaluator: e.evaluator, outcome: e.outcome })));
    expect(contra.evaluation_status).toBe("contradicted");
    expect(contra.evidence.contradicting.map((e: any) => ({ hypothesis: e.hypothesis_id, evaluator: e.evaluator, outcome: e.outcome }))).toEqual(recorded.filter((e) => e.outcome === "contradicts" || e.outcome === "weakens"));
    expect(contra.evidence.contradicting.length).toBeGreaterThan(0); expect(contra.evidence.contradicting[0].evaluator).toBe("execution-challenge-access-control@1");
    expect(contra.evidence.supporting.length + contra.evidence.contradicting.length + contra.evidence.other.length).toBe(recorded.length); // every recorded evaluation is listed exactly once
    expect(contra.evidence.supporting).toEqual([]); expect(contra.contradictions).toBe(rec.contradiction_case!.contradictions.length);
    // the function-level lead: never merged, identity unresolved, relationship uncertain with its reason
    const u = v.items.find((i: any) => i.investigation_id === rec.uncertain_case!.investigation_id);
    expect(u).toMatchObject({ identity_status: "unresolved", mechanism: [] }); expect(u.relationships).toEqual([expect.objectContaining({ relationship: "uncertain", with: shared.investigation_id })]);
    expect(u.uncertainty.some((x: string) => /^identity: .*named a function, not a statement/.test(x))).toBe(true);
    // nothing anywhere calls same-family support independent or confirmed
    for (const i of v.items) for (const e of [...i.evidence.supporting, ...i.evidence.contradicting, ...i.evidence.other]) if (e.relation_to_investigation === "same-family") expect(e.label).toBe("same-family corroboration (NOT independent)");
    for (const m of JSON.stringify(v).match(/[^.;:"]*confirm[^.;:"]*/gi) ?? []) expect(m).toMatch(/NOT confirm|not confirm|Nothing is confirmed|never .*confirm|needs a human|without a human/i);
    expect(v.continuity).toMatchObject({ snapshot_id: rec.snapshot.id, legacy_snapshots_not_comparable: 0 });
  });

  it("APEX shadow output never appears as a lead or as eligible evidence", async () => {
    const v = main.investigations;
    expect(v.apex_shadow_exclusion).toMatchObject({ hypotheses_by_the_shadow_step: 0, evaluations_by_the_shadow_step: 0, excluded_here: [] });
    expect(v.apex_shadow_exclusion.note).toMatch(/^APEX shadow: unvalidated, not evidence\./);
    expect(await count("SELECT count(*) AS n FROM hypotheses h JOIN workflow_steps s ON s.id = h.produced_by_step_id WHERE h.workflow_run_id = $1 AND s.step_key = 'apex_shadow'", [rec.run.id])).toBe(0);
    for (const i of v.items) { for (const e of i.engines) { expect(e.produced_by_step).not.toBe("apex_shadow"); expect(e.generator).not.toMatch(/apex/i); } for (const e of [...i.evidence.supporting, ...i.evidence.contradicting, ...i.evidence.other]) expect(e.evaluator).not.toMatch(/apex/i); }
    expect(JSON.stringify(v.items)).not.toMatch(/apex/i);
    // and the shadow DID run and record would-be claims: they exist only in its own, labelled record
    expect(main.engines.find((e: any) => e.id === "apex_shadow").result).toMatch(/unvalidated drafts, none stored as a hypothesis/);
  });

  it("dependencies: name and type, parent, pin, acquired or refused with the reason, hash and provenance, and whether analysis or compilation was affected", () => {
    const d = main.dependencies;
    expect(d).toMatchObject({ stage: "succeeded", manifest_digest: rec.dependencies.digest, derived_by: "worker", digest_checked: "re-computed on read", model_uses_this_manifest: true, counts: { acquired: 2, refused: 5, packages_not_acquired: 2 } });
    const by = Object.fromEntries(d.items.map((x: any) => [x.name, x]));
    expect(Object.keys(by).sort()).toEqual(["@openzeppelin/contracts", "lib/ghost", "lib/gitlab-lib", "lib/no-url", "lib/unpinned", "lib/vault-lib", "lib/vault-lib/lib/nested-lib", "lib/vault-lib/lib/nested-lib/lib/deeper", "unpinned-pkg"]);
    const vault = rec.dependencies.records.find((r) => r.path === "lib/vault-lib")!;
    expect(by["lib/vault-lib"]).toMatchObject({ type: "git_submodule", status: "acquired", refusal_code: null, refusal_reason: null, pinned: vault.pinned_commit, pin_established_by: "gitlink_in_parent_tree",
      hash: `tree ${vault.tree_sha}; file manifest sha256 ${vault.manifest_sha256}; ${vault.file_count} files`, parent: `${T.repository}@${T.commit} (lib/vault-lib, depth 1)` });
    expect(by["lib/vault-lib"].provenance).toContain(`its own sealed snapshot ${vault.snapshot_id}`);
    expect(by["lib/vault-lib"].affected.analysis).toMatch(/import statement\(s\) of analysed sources resolve into it/);
    expect(by["lib/vault-lib"].affected.compilation).toMatch(/written to the compiler's private working directory \(worker-reported\)/);
    expect(by["lib/vault-lib/lib/nested-lib"].parent).toMatch(/^acme-labs\/vault-lib@[0-9a-f]{40} \(lib\/nested-lib, depth 2\)$/); // its parent is the dependency that pins it
    expect(by["lib/unpinned"]).toMatchObject({ status: "refused", refusal_code: "unpinned", pinned: null, pin_established_by: null, hash: null }); expect(by["lib/unpinned"].refusal_reason).toMatch(/a branch head is never fetched/);
    expect(by["lib/gitlab-lib"]).toMatchObject({ status: "refused", refusal_code: "disallowed_host" }); expect(by["lib/ghost"]).toMatchObject({ status: "refused", refusal_code: "unavailable" }); expect(by["lib/no-url"].refusal_code).toBe("missing_url");
    expect(by["@openzeppelin/contracts"]).toMatchObject({ type: "npm_package", status: "not_acquired", refusal_code: "package_not_acquired", pinned: "5.0.2", pin_established_by: "package-lock.json integrity" });
    expect(by["unpinned-pkg"]).toMatchObject({ status: "not_acquired", refusal_code: "package_unpinned", pinned: null, hash: null });
    for (const x of d.items) { expect(x.affected.analysis.length, x.name).toBeGreaterThan(10); expect(x.affected.compilation.length, x.name).toBeGreaterThan(10); if (x.status !== "acquired") expect(x.refusal_reason.length, x.name).toBeGreaterThan(15); }
    expect(d.limitations).toEqual(rec.dependencies.limitations); expect(d.remappings.length).toBe(rec.dependencies.remappings.length);
  });

  it("operational state labels are derived from evidence: seven separate labels, each with its record; nothing is green by default", async () => {
    const s = main.states;
    expect(s.components.map((c: any) => c.id)).toEqual(["shared_model", "structural_analysis", "slither", "challenge", "dossier", "lead_identity", "dependency_acquisition", "apex_shadow"]);
    const KEYS = ["implemented", "tested", "integrated", "available", "executed", "independently_validated", "production_deployed"];
    for (const c of s.components) { expect(Object.keys(c.labels).sort()).toEqual([...KEYS].sort()); for (const k of KEYS) { expect(["yes", "no", "not_recorded", "not_applicable"]).toContain(c.labels[k].value); expect(c.labels[k].evidence.length, `${c.id}.${k}`).toBeGreaterThan(15); } }
    const L = (id: string, k: string) => s.components.find((c: any) => c.id === id).labels[k];
    for (const c of s.components) { expect(c.labels.tested.value, c.id).toBe("not_recorded"); expect(c.labels.production_deployed).toEqual({ value: "no", evidence: "the API process answering this request is labelled \"test\", not production" }); }
    // executed: the count is the count of succeeded steps in this database
    const ok = await count("SELECT count(*) AS n FROM workflow_steps WHERE step_key = 'analyze_structure' AND status = 'succeeded'");
    expect(L("structural_analysis", "executed").value).toBe("yes"); expect(L("structural_analysis", "executed").evidence).toMatch(new RegExp(`^${ok} succeeded step\\(s\\) in this database`));
    const apexOk = await count("SELECT count(*) AS n FROM workflow_steps WHERE step_key = 'apex_shadow' AND status = 'succeeded'");
    expect(apexOk).toBe(1); expect(L("apex_shadow", "executed").evidence).toMatch(/^1 succeeded step\(s\)/);
    // available: this API process has no switch and no tool binary, so it says no, although the stages ran (on a worker)
    for (const id of ["shared_model", "structural_analysis", "slither", "dependency_acquisition"]) expect(L(id, "available").value, id).toBe("no");
    expect(L("apex_shadow", "available").value).toBe("not_applicable");
    // independently validated: only where another analysis family evaluated the engine's leads; never implied by execution
    expect(L("structural_analysis", "independently_validated")).toMatchObject({ value: "no", evidence: expect.stringMatching(/0 supported by another analysis family and not contradicted.*same-family corroboration is not independent/) });
    // Slither: the label is counted from the 0016 view for THIS run: leads another family SUPPORTS and nobody contradicts. The outcomes
    // are shown beside it (review H3: a cross-family evaluation of any outcome, database-wide, used to give a yes).
    const sl = L("slither", "independently_validated");
    const slRows = (await db.ownerPool.query<{ s: boolean; c: number }>("SELECT i.independently_supported AS s, i.contradicts AS c FROM hypotheses h JOIN hypothesis_independence i ON i.hypothesis_id = h.id WHERE h.workflow_run_id = $1 AND h.generator_id = 'slither'", [rec.run.id])).rows;
    const supported = slRows.filter((r) => r.s && r.c === 0).length; const disputed = slRows.filter((r) => r.s && r.c > 0).length; const contradicted = slRows.filter((r) => !r.s && r.c > 0).length;
    expect(slRows).toHaveLength(3); expect(supported).toBeGreaterThan(0);
    expect(sl.value).toBe("yes"); expect(sl.evidence.startsWith(`of 3 lead(s) of slither in this run (latest evaluation per evaluator): ${supported} supported by another analysis family and not contradicted, ${disputed} supported by another family but also contradicted, ${contradicted} contradicted`)).toBe(true);
    expect(sl.evidence).toContain(`The yes is for the ${supported} supported lead(s) only`);
    expect(L("apex_shadow", "independently_validated").value).toBe("no"); expect(L("dossier", "independently_validated").value).toBe("not_recorded"); expect(L("shared_model", "independently_validated").value).toBe("not_recorded");
    // a run in which a stage is absent still tells the truth about that stage in this database, and about this run
    const q = (await get(`/v1/research/runs/${queuedRunId}/coordination`)).json.states;
    const Lq = (id: string, k: string) => q.components.find((c: any) => c.id === id).labels[k];
    // scoped to the run: Slither has supported leads elsewhere in this database, and this run has none (review H3: the count was database-wide)
    expect(Lq("slither", "independently_validated")).toEqual({ value: "not_recorded", evidence: "slither has no lead in this run, so nothing of it was evaluated here" });
    expect(Lq("structural_analysis", "independently_validated").value).toBe("not_recorded");
    expect(Lq("shared_model", "executed").value).toBe("no"); expect(Lq("lead_identity", "executed").value).toBe("no"); expect(Lq("structural_analysis", "executed").evidence).toMatch(/queued in this run$/);
  });

  it("no guessed percentages and no secrets: where nothing is recorded the document says so", () => {
    for (const body of bodies) { expect(body).not.toMatch(/\d\s?%/); expect(body).not.toContain(OPERATOR); expect(body).not.toMatch(/github_pat_|wct1_/); }
    expect(JSON.stringify(main)).toMatch(/not_recorded/); // e.g. `tested`
    expect(rec.shared_model.sha256).toMatch(HEX);
  });
  // LAST: it writes records the other tests must not see
  it("review M7: APEX-attributed hypotheses and evaluations are excluded BEFORE the investigations are computed, never after", async () => {
    const apexStep = (await db.ownerPool.query<{ id: string }>("SELECT id FROM workflow_steps WHERE workflow_run_id = $1 AND step_key = 'apex_shadow'", [rec.run.id])).rows[0]!.id;
    const hs = (await db.ownerPool.query<{ id: string; generator_id: string }>("SELECT id, generator_id FROM hypotheses WHERE workflow_run_id = $1 ORDER BY claim COLLATE \"C\"", [rec.run.id])).rows;
    const sl = hs.find((h) => h.generator_id === "slither")!; const own = hs.find((h) => h.generator_id !== "slither")!;
    const ev = (h: string, outcome: string) => db.ownerPool.query(`WITH e AS (INSERT INTO hypothesis_evaluations (hypothesis_id, workflow_run_id, produced_by_step_id, evaluator_id, evaluator_version, outcome, rationale, input_sha256)
      VALUES ($1, $2, $3, 'apex-shadow', '0.1', $4, 'an APEX shadow draft (must never count)', repeat('0', 64)) RETURNING id)
      INSERT INTO evaluation_evidence (evaluation_id, span_id, workflow_run_id, produced_by_step_id) SELECT e.id, (SELECT span_id FROM hypothesis_evidence WHERE hypothesis_id = $1 LIMIT 1), $2, $3 FROM e`, [h, rec.run.id, apexStep, outcome]);
    await ev(sl.id, "supports"); await ev(own.id, "contradicts");
    await db.ownerPool.query(`WITH h AS (INSERT INTO hypotheses (workflow_run_id, produced_by_step_id, snapshot_id, family, claim, rationale, generator_kind, generator_id, generator_version, claim_fingerprint)
      VALUES ($1, $2, $3, 'solidity-reentrancy', 'APEX shadow draft: Vault.withdraw is reentrant', 'a shadow draft', 'deterministic_rule', 'apex-shadow', '0.1', repeat('a', 64)) RETURNING id)
      INSERT INTO hypothesis_evidence (hypothesis_id, span_id, workflow_run_id, produced_by_step_id, role) SELECT h.id, (SELECT span_id FROM hypothesis_evidence WHERE hypothesis_id = $4 AND role = 'primary' LIMIT 1), $1, $2, 'primary' FROM h`, [rec.run.id, apexStep, rec.snapshot.id, sl.id]);
    const after = (await get(`/v1/research/runs/${rec.run.id}/coordination`)).json.investigations;
    // the computed investigations are exactly those without the shadow's records: summary, corroboration, assessment and contradictions
    expect(after.summary).toEqual(main.investigations.summary);
    expect(after.items).toEqual(main.investigations.items);
    expect(after.apex_shadow_exclusion).toMatchObject({ hypotheses_by_the_shadow_step: 1, evaluations_by_the_shadow_step: 2, excluded_before_computing: { hypotheses: 1, evaluations: 2, status_tainted: expect.arrayContaining([sl.id, own.id]) } });
    expect(after.apex_shadow_exclusion.note).toMatch(/INTEGRITY PROBLEM/);
  });
});
