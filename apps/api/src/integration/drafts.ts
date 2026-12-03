import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { REPO_ROOT, type TestDatabase } from "./harness.js";

/** Draft migrations, in order. They live outside db/migrations, so the runner never applies them; tests apply them to THROWAWAY databases. */
export const DRAFTS = [
  { dir: "t144-research-memory", file: "0009_research_memory.sql" },
  { dir: "a29-engine-loop", file: "0010_engine_loop.sql" },
] as const;

/** Applies the drafts as the owner and, in restricted mode, grants the runtime role exactly what each draft's overlay lists. */
export async function applyDrafts(db: TestDatabase): Promise<void> {
  for (const d of DRAFTS) {
    const dir = join(REPO_ROOT, "db", "drafts", d.dir);
    await db.ownerPool.query(readFileSync(join(dir, d.file), "utf8"));
    if (!db.runtimeRole) continue;
    const overlay = JSON.parse(readFileSync(join(dir, "runtime-grants.draft.json"), "utf8")) as { tables: Record<string, string[]> };
    for (const [table, privileges] of Object.entries(overlay.tables)) {
      if (!privileges.every((p) => p === "SELECT" || p === "INSERT")) throw new Error(`draft overlay grants more than SELECT/INSERT on ${table}`);
      await db.ownerPool.query(`GRANT ${privileges.join(", ")} ON ${table} TO ${db.runtimeRole}`);
    }
  }
}

/**
 * The R3b draft (db/drafts/r3b-outcome-independence): the T-144 'confirmed' rule tightened to cross-family. It needs 0016 (a migration)
 * and the T-144 draft, so it is applied on top of applyDrafts(). It grants nothing of its own (0016's grants cover what it reads).
 */
export const R3B_DRAFT = { dir: "r3b-outcome-independence", file: "r3b_outcome_independence.sql", rollback: "r3b_outcome_independence.rollback.sql" } as const;
export async function applyR3bDraft(db: TestDatabase): Promise<void> {
  await db.ownerPool.query(readFileSync(join(REPO_ROOT, "db", "drafts", R3B_DRAFT.dir, R3B_DRAFT.file), "utf8"));
}

/**
 * Step 4 (workstream A): the research approvals (human-approval gate), migration 0034 (promoted from db/drafts/r4-research-approvals on
 * 2026-12-02). Every migrated test database now carries it, exactly as a database migrated from db/migrations will. The table grants for
 * the runtime role come from db/runtime-grants.json (merged from the draft overlay unchanged). Tests that must reproduce a database
 * WITHOUT the gate (a production database before 0034 is applied) remove it with its rollback (`removeApprovalsGate`).
 */
export const APPROVALS_MIGRATION = { file: "db/migrations/0034_research_approvals.sql", rollback: "db/rollbacks/0034_research_approvals.rollback.sql" } as const;
/** 0035, the owner signatures of approvals: it depends on 0034, so it is applied after it and rolled back before it. */
export const SIGNATURES_MIGRATION = { file: "db/migrations/0035_research_approval_signatures.sql", rollback: "db/rollbacks/0035_research_approval_signatures.rollback.sql" } as const;
/** Rolls back 0035 then 0034 (the order their dependency requires). THROWAWAY databases only. */
export async function rollbackApprovalMigrations(db: Pick<TestDatabase, "ownerPool">): Promise<void> {
  for (const m of [SIGNATURES_MIGRATION, APPROVALS_MIGRATION]) await db.ownerPool.query(readFileSync(join(REPO_ROOT, m.rollback), "utf8"));
}
/** Kept for the callers' names: the same object, file names only. */
export const APPROVALS_DRAFT = { file: "0034_research_approvals.sql", rollback: "0034_research_approvals.rollback.sql" } as const;
async function gateInstalled(db: Pick<TestDatabase, "ownerPool">): Promise<boolean> {
  return (await db.ownerPool.query<{ ok: boolean }>("SELECT to_regclass('research_run_approvals') IS NOT NULL AS ok")).rows[0]!.ok;
}
/** Removes the gate (its rollback), so the database is as before 0034. THROWAWAY databases only. */
export async function removeApprovalsGate(db: Pick<TestDatabase, "ownerPool">): Promise<void> {
  if (await gateInstalled(db)) await rollbackApprovalMigrations(db);
}
/**
 * Ensures the gate is installed (re-applies 0034 and 0035 after `removeApprovalsGate`) and, in restricted mode, lists the API runtime role as an
 * approver: the API under test is that role, so the OWNER lists it (as production would list the API's role if it ever stops being the
 * owner). A worker role is never listed. Idempotent.
 */
export async function applyApprovalsDraft(db: TestDatabase): Promise<void> {
  if (!(await gateInstalled(db))) {
    await db.ownerPool.query(readFileSync(join(REPO_ROOT, APPROVALS_MIGRATION.file), "utf8"));
    await db.ownerPool.query(readFileSync(join(REPO_ROOT, SIGNATURES_MIGRATION.file), "utf8"));
    if (db.runtimeRole) {
      const grants = JSON.parse(readFileSync(join(REPO_ROOT, "db", "runtime-grants.json"), "utf8")) as { tables: Record<string, string[]> };
      for (const t of ["research_target_proposals", "research_target_decisions", "research_run_approvals", "research_approver_roles", "research_approval_signatures"]) {
        await db.ownerPool.query(`GRANT ${grants.tables[t]!.join(", ")} ON ${t} TO ${db.runtimeRole}`);
      }
    }
  }
  if (db.runtimeRole) {
    await db.ownerPool.query("INSERT INTO research_approver_roles (role_name, note) VALUES ($1, 'API runtime role (tests)') ON CONFLICT DO NOTHING", [db.runtimeRole]);
  }
}

/**
 * The condition-validator identity draft (db/drafts/v1-condition-validators): six rows appended to the 0016 analysis_identities seed, so
 * the database's independence views read the condition validators as parser-family evaluators. Needs 0016 (a migration) only; grants
 * nothing (0016's grants cover the table). Applied to THROWAWAY databases only.
 */
export const CONDITION_VALIDATORS_DRAFT = { dir: "v1-condition-validators", file: "v1_condition_validators.sql", rollback: "v1_condition_validators.rollback.sql" } as const;
export async function applyConditionValidatorsDraft(db: Pick<TestDatabase, "ownerPool">): Promise<void> {
  await db.ownerPool.query(readFileSync(join(REPO_ROOT, "db", "drafts", CONDITION_VALIDATORS_DRAFT.dir, CONDITION_VALIDATORS_DRAFT.file), "utf8"));
}

/**
 * The Council (migration 0049, promoted from db/drafts/council on 2026-11-29): the private hub chat. migratedTestDatabase() applies it
 * with every other migration and the runtime role receives its grants from db/runtime-grants.json, so this only re-applies it where a
 * test rolled it back (a no-op while the tables exist). Throwaway databases only.
 */
export const COUNCIL_MIGRATION = { file: "db/migrations/0049_council.sql", rollback: "db/rollbacks/0049_council.rollback.sql" } as const;
export async function applyCouncilDraft(db: Pick<TestDatabase, "ownerPool" | "runtimeRole">): Promise<void> {
  const present = (await db.ownerPool.query<{ t: string | null }>("SELECT to_regclass('public.council_threads')::text AS t")).rows[0]!.t;
  if (present) return;
  await db.ownerPool.query(readFileSync(join(REPO_ROOT, COUNCIL_MIGRATION.file), "utf8"));
}

/**
 * USX slice S1 memory core (draft 0024 chunked blobs). DEV-ONLY: applied to throwaway databases. In restricted mode the runtime role
 * gets SELECT/INSERT on the two append-only tables and EXECUTE on research_read_chunked_blob.
 */
export const MEMORY_CORE_DRAFT = { dir: "s1-memory-core" } as const;
/** Applies every 00NN_*.sql (not *.rollback.sql) in the memory-core draft dir, in numeric order. DEV-ONLY, disposable DBs. */
export async function applyMemoryCoreDraft(db: TestDatabase): Promise<void> {
  const dir = join(REPO_ROOT, "db", "drafts", MEMORY_CORE_DRAFT.dir);
  const files = readdirSync(dir).filter((f) => /^\d{4}_.*\.sql$/.test(f) && !f.endsWith(".rollback.sql")).sort();
  for (const f of files) await db.ownerPool.query(readFileSync(join(dir, f), "utf8"));
  if (!db.runtimeRole) return;
  const overlay = JSON.parse(readFileSync(join(dir, "runtime-grants.draft.json"), "utf8")) as { tables: Record<string, string[]>; functions_executable: string[] };
  for (const [table, privileges] of Object.entries(overlay.tables)) {
    if (!privileges.every((p) => p === "SELECT" || p === "INSERT")) throw new Error(`draft overlay grants more than SELECT/INSERT on ${table}`);
    await db.ownerPool.query(`GRANT ${privileges.join(", ")} ON ${table} TO ${db.runtimeRole}`);
  }
  for (const fn of overlay.functions_executable) await db.ownerPool.query(`GRANT EXECUTE ON FUNCTION ${fn}(text) TO ${db.runtimeRole}`);
}

/** The Brain drafts (b1: owner verdicts and experience records; b2: decision ledger). Each needs only the migrations. */
export const BRAIN_DRAFTS = {
  b1: { dir: "b1-brain-verdicts", file: "b1_brain_verdicts.sql", rollback: "b1_brain_verdicts.rollback.sql" },
  b2: { dir: "b2-decision-ledger", file: "b2_decision_ledger.sql", rollback: "b2_decision_ledger.rollback.sql" },
} as const;
export async function applyBrainDraft(db: TestDatabase, which: keyof typeof BRAIN_DRAFTS): Promise<void> {
  const d = BRAIN_DRAFTS[which]; const dir = join(REPO_ROOT, "db", "drafts", d.dir);
  await db.ownerPool.query(readFileSync(join(dir, d.file), "utf8"));
  if (!db.runtimeRole) return;
  const overlay = JSON.parse(readFileSync(join(dir, "runtime-grants.draft.json"), "utf8")) as { tables: Record<string, string[]> };
  for (const [table, privileges] of Object.entries(overlay.tables)) {
    if (!privileges.every((p) => p === "SELECT" || p === "INSERT")) throw new Error(`draft overlay grants more than SELECT/INSERT on ${table}`);
    await db.ownerPool.query(`GRANT ${privileges.join(", ")} ON ${table} TO ${db.runtimeRole}`);
  }
}
export async function rollbackBrainDraft(db: TestDatabase, which: keyof typeof BRAIN_DRAFTS): Promise<void> {
  const d = BRAIN_DRAFTS[which]; await db.ownerPool.query(readFileSync(join(REPO_ROOT, "db", "drafts", d.dir, d.rollback), "utf8"));
}
