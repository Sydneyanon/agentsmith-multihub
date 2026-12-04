/**
 * The owner's research mode (migration 0050): `collection_only` (the default) or `research_enabled`.
 *
 * While the mode is collection_only nothing may read a target repository: no repository_research run is created or started, and the
 * autopilot cannot be turned on. The database enforces this with triggers (0050); this module checks the same row first, so callers get a
 * clear error instead of a trigger failure, and so a database WITHOUT 0050 (production before it is applied) is also held to
 * collection-only.
 *
 * Fails closed: a missing table, a missing row, an unknown value or an unreadable row is collection_only. Only the owner role can change
 * the row (the runtime role may only read it; db/runtime-grants.json); nothing in the application writes it.
 */
import type { PoolClient } from "pg";

export const RESEARCH_MODE_VERSION = "research-mode/1";
export type ResearchMode = "collection_only" | "research_enabled";
/** Workflow types that never read a target repository: the only queue work allowed while the mode is collection_only. */
export const COLLECTION_WORKFLOW_TYPES: readonly string[] = ["source_monitoring", "link_or_idea_intake"];

export interface ResearchModeState { mode: ResearchMode; installed: boolean; reason: string }
type Db = Pick<PoolClient, "query">;

export async function readResearchMode(db: Db): Promise<ResearchModeState> {
  try {
    const installed = (await db.query<{ ok: boolean }>("SELECT to_regclass('public.research_mode') IS NOT NULL AS ok")).rows[0]?.ok === true;
    if (!installed) return { mode: "collection_only", installed: false, reason: "research_mode is not installed on this database (migration 0050): collection-only is assumed" };
    const row = (await db.query<{ mode: string; changed_by: string; changed_at: Date }>("SELECT mode, changed_by, changed_at FROM research_mode WHERE singleton")).rows[0];
    if (!row) return { mode: "collection_only", installed: true, reason: "research_mode has no row: collection-only is assumed" };
    if (row.mode === "research_enabled") return { mode: "research_enabled", installed: true, reason: `research enabled by ${row.changed_by} at ${new Date(row.changed_at).toISOString()}` };
    return { mode: "collection_only", installed: true, reason: row.mode === "collection_only" ? `collection only (set by ${row.changed_by} at ${new Date(row.changed_at).toISOString()})` : `unknown research mode '${row.mode}': collection-only is assumed` };
  } catch (e) {
    return { mode: "collection_only", installed: false, reason: `the research mode could not be read (${e instanceof Error ? e.message.slice(0, 160) : String(e)}): collection-only is assumed` };
  }
}

export class ResearchModeError extends Error {
  readonly code = "research_collection_only" as const;
  constructor(what: string, readonly state: ResearchModeState) { super(`${what} refused: the research mode is collection_only (${state.reason})`); this.name = "ResearchModeError"; }
}

/** Throws ResearchModeError unless the owner has set research_enabled. */
export async function assertResearchAllowed(db: Db, what: string): Promise<ResearchModeState> {
  const s = await readResearchMode(db);
  if (s.mode !== "research_enabled") throw new ResearchModeError(what, s);
  return s;
}
