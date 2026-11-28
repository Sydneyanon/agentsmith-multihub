/**
 * Checks the DRAFT db/drafts/c2-lead-identity on a THROWAWAY database (created and dropped here; never production, never a migration):
 * the draft applies, the database guard accepts a scheme-2 key computed by the application and refuses a wrong one, the row is
 * append-only, and the rollback leaves nothing behind. Nothing in the application uses the draft.
 *
 *   TEST_DATABASE_URL=postgres://user@127.0.0.1:5432/postgres npx tsx scripts/c2-draft-check.ts
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { leadKey, type LeadAnchor } from "../apps/api/src/analysis/solidity/lead-identity.js";
import { migratedTestDatabase, REPO_ROOT } from "../apps/api/src/integration/harness.js";
import { ResearchFixture } from "../apps/api/src/integration/research-helpers.js";

if (!process.env.TEST_DATABASE_URL) { console.error("TEST_DATABASE_URL is required (a loopback Postgres; the check creates and drops its own database)"); process.exit(2); }
const dir = join(REPO_ROOT, "db", "drafts", "c2-lead-identity");
const db = await migratedTestDatabase();
let failed = 0;
const check = (ok: boolean, what: string) => { console.log(`${ok ? "ok  " : "FAIL"} ${what}`); if (!ok) failed += 1; };
try {
  const pool = db.ownerPool;
  await pool.query(readFileSync(join(dir, "c2_lead_identity.sql"), "utf8"));
  const fx = new ResearchFixture(db); const ctx = await fx.sealedSnapshot();
  const span = await fx.span(ctx, 5);
  const h = await fx.hypothesis(ctx, [span], { claim: "draft check: a hypothesis to key" });
  const h2 = await fx.hypothesis(ctx, [span], { claim: "draft check: a second hypothesis, unresolved mechanism" });
  const resolved: LeadAnchor = { repository: "acme/vault", class: "reentrancy", contract: "Vault", contract_scope: "", function: "withdraw", mechanism_status: "resolved",
    mechanism: ["stmt:balances[msg.sender]=0;@withdraw#0", "call:low-level-call:msg.sender@withdraw#0", "stmt:require(ok,\"x\\\\y\");@withdraw#0"] };
  const unresolved: LeadAnchor = { repository: "acme/vault", class: "reentrancy", contract: "Vault", contract_scope: "src/a/Vault.sol", function: "withdraw", mechanism_status: "unresolved", mechanism: [] };
  const insert = (a: LeadAnchor, key: string, hypothesis: string) => pool.query(
    `INSERT INTO hypothesis_leads (hypothesis_id, workflow_run_id, lead_key, key_schema, repository, vulnerability_class, contract, contract_scope, function_name, mechanism_status, mechanism, pointer_file, pointer_line, unresolved_reason, recorded_by_step_id)
     VALUES ($1, $2, $3, 'agentsmith-lead-key/2', $4, $5, $6, $7, $8, $9, $10::text[], 'contracts/Vault.sol', 5, $11, $12)`,
    [hypothesis, ctx.runId, key, a.repository, a.class, a.contract, a.contract_scope, a.function, a.mechanism_status, a.mechanism, a.mechanism_status === "unresolved" ? "the producer named a function, not a statement" : null, ctx.lease.stepId]);
  const refused = (p: Promise<unknown>, pattern: RegExp) => p.then(() => false, (e: Error) => pattern.test(e.message));
  const accepted = (p: Promise<unknown>) => p.then(() => true, (e: Error) => { console.log(`     ${e.message}`); return false; });
  check(await refused(insert(resolved, "0".repeat(64), h), /is not the key of its anchor/), "a key that is not the key of its anchor is refused by the database guard");
  check(await accepted(insert(resolved, leadKey(resolved), h)), "the application's scheme-2 key (three tokens, unsorted on input, with quotes and a backslash) is accepted: the SQL derivation equals leadKey()");
  check(await accepted(insert(unresolved, leadKey(unresolved), h2)), "an unresolved-mechanism key (empty token list, with a contract scope) is accepted");
  check(await refused(insert(unresolved, leadKey(unresolved), h2), /duplicate key|hypothesis_leads_pkey/), "a second key for the same hypothesis is refused (primary key)");
  check(await refused(pool.query("UPDATE hypothesis_leads SET pointer_line = 6"), /./), "the link is append-only (update refused)");
  check(await refused(pool.query("DELETE FROM hypothesis_leads"), /./), "the link is append-only (delete refused)");
  check((await pool.query("SELECT hypotheses::int AS n FROM lead_key_groups ORDER BY lead_key")).rows.length === 2, "the candidate-group view reads both keys");
  await pool.query(readFileSync(join(dir, "c2_lead_identity.rollback.sql"), "utf8"));
  const left = (await pool.query("SELECT to_regclass('public.hypothesis_leads')::text AS t, to_regclass('public.lead_key_groups')::text AS v, (SELECT count(*)::int FROM pg_proc WHERE proname = 'hypothesis_leads_guard') AS f")).rows[0];
  check(left.t === null && left.v === null && left.f === 0, "the rollback leaves no table, view or function behind");
} finally { await db.drop(); }
console.log(failed ? `FAILED (${failed})` : "PASS (draft only: applied to a throwaway database, exercised and rolled back)");
process.exit(failed ? 1 : 0);
