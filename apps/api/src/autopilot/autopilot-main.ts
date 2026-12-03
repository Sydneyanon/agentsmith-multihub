import { Pool } from "pg";
import { buildPoolConfig, stderrWarning } from "../db-config.js";
import { githubSourceFromEnv } from "../acquisition/github-source.js";
import { runAutopilot } from "./autopilot.js";

/**
 * One autopilot pass, then exit (scheduled machine `autopilot`, hourly). The owner's switch and daily cap live in the database
 * (autopilot_control) and are set from the hub; this process only reads them. Exit 0 on any completed pass (including "off"), 1 on error.
 *
 *   node dist/apps/api/src/autopilot/autopilot-main.js
 */
if (!process.env.DATABASE_URL) { console.error("DATABASE_URL is required"); process.exit(64); }
const pool = new Pool(buildPoolConfig(process.env, { max: 4, onWarning: stderrWarning, applicationName: "agentsmith-autopilot" }));
pool.on("error", (e) => console.error(JSON.stringify({ level: "error", msg: "idle_database_connection_error", error: e.message })));
try {
  const r = await runAutopilot({ pool, github: githubSourceFromEnv(), workerId: `autopilot-${process.env.FLY_MACHINE_ID ?? process.pid}`, log: (o) => console.log(JSON.stringify({ level: "info", ...o })) });
  console.log(JSON.stringify({ level: "info", msg: "autopilot_finished", status: r.status, control: r.control, evaluated: r.evaluated }));
  await pool.end(); process.exit(0);
} catch (error) {
  console.error(JSON.stringify({ level: "error", msg: "autopilot_failed", error: error instanceof Error ? error.message : String(error) }));
  await pool.end().catch(() => undefined); process.exit(1);
}
