import { readFileSync } from "node:fs";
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
 * Step 4 (workstream A): the research-approvals draft (db/drafts/r4-research-approvals, 0034). Needs 0007, 0011, 0012 and 0013 (all
 * migrations); independent of the 0009/0010 drafts. Applied to THROWAWAY databases only; in restricted mode its overlay is granted.
 */
export const APPROVALS_DRAFT = { dir: "r4-research-approvals", file: "0034_research_approvals.sql", rollback: "0034_research_approvals.rollback.sql" } as const;
export async function applyApprovalsDraft(db: TestDatabase): Promise<void> {
  const dir = join(REPO_ROOT, "db", "drafts", APPROVALS_DRAFT.dir);
  await db.ownerPool.query(readFileSync(join(dir, APPROVALS_DRAFT.file), "utf8"));
  if (!db.runtimeRole) return;
  const overlay = JSON.parse(readFileSync(join(dir, "runtime-grants.draft.json"), "utf8")) as { tables: Record<string, string[]> };
  for (const [table, privileges] of Object.entries(overlay.tables)) {
    if (!privileges.every((p) => p === "SELECT" || p === "INSERT")) throw new Error(`draft overlay grants more than SELECT/INSERT on ${table}`);
    await db.ownerPool.query(`GRANT ${privileges.join(", ")} ON ${table} TO ${db.runtimeRole}`);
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
 * The Council draft (db/drafts/council, 0049): the private hub chat. Needs no other migration or draft (it references no existing
 * table). Applied to THROWAWAY databases only; in restricted mode its overlay (SELECT/INSERT only, SELECT on the view) is granted.
 */
export const COUNCIL_DRAFT = { dir: "council", file: "0049_council.sql", rollback: "0049_council.rollback.sql" } as const;
export async function applyCouncilDraft(db: Pick<TestDatabase, "ownerPool" | "runtimeRole">): Promise<void> {
  const dir = join(REPO_ROOT, "db", "drafts", COUNCIL_DRAFT.dir);
  await db.ownerPool.query(readFileSync(join(dir, COUNCIL_DRAFT.file), "utf8"));
  if (!db.runtimeRole) return;
  const overlay = JSON.parse(readFileSync(join(dir, "runtime-grants.draft.json"), "utf8")) as { tables: Record<string, string[]> };
  for (const [table, privileges] of Object.entries(overlay.tables)) {
    if (!privileges.every((p) => p === "SELECT" || p === "INSERT")) throw new Error(`draft overlay grants more than SELECT/INSERT on ${table}`);
    await db.ownerPool.query(`GRANT ${privileges.join(", ")} ON ${table} TO ${db.runtimeRole}`);
  }
}
