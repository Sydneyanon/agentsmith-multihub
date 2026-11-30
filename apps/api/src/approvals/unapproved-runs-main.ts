import { Pool } from "pg";
import { buildPoolConfig, stderrWarning } from "../db-config.js";
import { cancelUnapprovedResearchRuns, listUnapprovedResearchRuns } from "./unapproved-runs.js";

/**
 * Operator CLI, run once after migration 0034 is applied and BEFORE any worker starts:
 *   node dist/apps/api/src/approvals/unapproved-runs-main.js                 list (read-only; exit 0, prints JSON)
 *   node dist/apps/api/src/approvals/unapproved-runs-main.js --cancel --by <operator>   cancel them, with audit events
 * Refuses (exit 1) where the approval gate is not installed.
 */
const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
if (!process.env.DATABASE_URL) { console.error("DATABASE_URL is required"); process.exit(64); }
const pool = new Pool(buildPoolConfig(process.env, { max: 2, onWarning: stderrWarning, applicationName: "agentsmith-unapproved-runs" }));
try {
  if (args.includes("--cancel")) {
    const by = flag("--by");
    if (!by) { console.error("--cancel needs --by <operator>"); process.exitCode = 64; }
    else console.log(JSON.stringify(await cancelUnapprovedResearchRuns(pool, by)));
  } else {
    const runs = await listUnapprovedResearchRuns(pool);
    console.log(JSON.stringify({ unapproved_unfinished_runs: runs.length, runs }));
  }
} catch (e) {
  console.error(JSON.stringify({ level: "error", msg: "unapproved_runs_failed", error: e instanceof Error ? e.message : String(e) }));
  process.exitCode = 1;
} finally { await pool.end(); }
