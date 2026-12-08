import type { FastifyInstance } from "fastify";
import { HUNT_STATUS } from "./status.generated.js";

/**
 * GET /v1/hunt/status: the box hunt engine (hunt-engine/, Foundry, Medusa, Echidna, Halmos, ItyFuzz, the money map and the six new
 * stages) as a status-only record. It is exported on the research box by `npm run hunt:status -- --runs <dir> --library <dir>`, which
 * keeps ONLY run names, contest names, times, stage and tool states, durations and counts. Never a finding title, a code location, a
 * path on the box, a property name or anything sealed: buildRun() below is an allow-list, and the tests check that nothing else leaks.
 *
 * The record is committed and compiled into status.generated.ts (like the loop ledger), so the hub serves a SNAPSHOT: it is live
 * only for FRESH_S after `exported_at`. The page animates a tool only while the snapshot is fresh and the run says it is running.
 */

export const HUNT_SCHEMA = "agentsmith-hunt-status/1";
/** a snapshot counts as live for this long after its export; later, "running" reads "was running at the last export" */
export const FRESH_S = 900;

export type ToolStatus = "ran" | "timeout" | "error" | "skipped" | "did_not_finish" | "not_run" | "running" | "seen";
export type ToolGroup = "map" | "fuzz" | "prove" | "new";
export interface HuntTool { key: string; label: string; group: ToolGroup; status: ToolStatus; seconds: number | null; signals: number | null; signal_word: string }
export interface HuntStage { key: string; label: string; status: "ok" | "error" | "running" | "not_run"; seconds: number | null }
export type RunKind = "blind" | "recheck" | "smoke" | "ab" | "rerun" | "other";
export interface HuntRun {
  id: string; kind: RunKind; contest: string; commit: string | null; started_at: string | null; finished_at: string | null;
  state: "finished" | "running" | "stopped"; budget_minutes: number | null; last_activity_at: string | null; stages: HuntStage[]; tools: HuntTool[];
}
export interface HuntLibrary { promises: number | null; detectors: number | null; past_findings: number | null; proposals: number | null; x_hacks_inbox: number | null; generated: string | null }
export interface HuntStatus { schema: string; exported_at: string; fresh_for_s: number; source: string; runs: HuntRun[]; library: HuntLibrary }

/** the tools in display order. `signal_word` names what the count is; a count is never a graded finding. */
export const TOOLS: Array<{ key: string; label: string; group: ToolGroup; word: string; stage: string; match: string[] }> = [
  { key: "moneymap", label: "Money map", group: "map", word: "money functions", stage: "stage1", match: ["stage1-moneymap"] },
  { key: "slither", label: "Slither", group: "map", word: "raw flags", stage: "stage1", match: ["stage1-slither"] },
  { key: "aderyn", label: "Aderyn", group: "map", word: "raw flags", stage: "stage1", match: ["stage1-aderyn"] },
  { key: "wake", label: "Wake", group: "map", word: "raw flags", stage: "stage1", match: ["stage1-wake"] },
  { key: "xchain", label: "Cross-chain checks", group: "map", word: "leads", stage: "stage1", match: ["stage1-xchain"] },
  { key: "foundry-invariant", label: "Foundry", group: "fuzz", word: "raw breaks", stage: "stage2", match: ["stage2-foundry"] },
  { key: "medusa", label: "Medusa", group: "fuzz", word: "raw breaks", stage: "stage2", match: ["stage2-medusa"] },
  { key: "echidna", label: "Echidna", group: "fuzz", word: "raw breaks", stage: "stage2", match: ["stage2-echidna"] },
  { key: "ityfuzz", label: "ItyFuzz", group: "fuzz", word: "raw breaks", stage: "stage2", match: ["stage2-ityfuzz"] },
  { key: "halmos", label: "Halmos", group: "prove", word: "raw breaks", stage: "stage3", match: ["stage3-halmos"] },
  { key: "forge-symbolic", label: "Forge symbolic", group: "prove", word: "raw flags", stage: "stage3", match: ["stage3-forge-symbolic"] },
  { key: "echidna-verify", label: "Echidna replay", group: "prove", word: "confirmed", stage: "stage3", match: ["stage3-echidna-verify"] },
  { key: "certora", label: "Certora", group: "prove", word: "raw breaks", stage: "stage3", match: ["stage3-certora"] },
  { key: "forge-mutate", label: "Mutation test", group: "prove", word: "survivors", stage: "stage3", match: ["stage3-forge-mutate"] },
  { key: "fork_diff", label: "Fork diff", group: "new", word: "leads", stage: "new-stages", match: ["newstage-fork_diff"] },
  { key: "shadow_ledger", label: "Shadow ledger", group: "new", word: "leads", stage: "new-stages", match: ["newstage-shadow_ledger"] },
  { key: "order_swap", label: "Order swap", group: "new", word: "leads", stage: "new-stages", match: ["newstage-order_swap"] },
  { key: "time_adversary", label: "Time adversary", group: "new", word: "leads", stage: "new-stages", match: ["newstage-time_adversary"] },
  { key: "untested_money", label: "Untested money", group: "new", word: "leads", stage: "new-stages", match: ["newstage-untested_money"] },
  { key: "miss_autopsy", label: "Miss autopsy", group: "new", word: "proposals", stage: "new-stages", match: ["newstage-miss_autopsy"] },
];
export const STAGES: Array<[string, string]> = [["stage0", "Build"], ["stage1", "Map"], ["stage2-harness", "Harness"], ["stage2", "Fuzz"], ["stage3", "Prove"], ["new-stages", "New stages"], ["stage4", "Rank"]];

type J = Record<string, unknown>;
const obj = (v: unknown): J => (v && typeof v === "object" && !Array.isArray(v) ? (v as J) : {});
const n = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" && v.length < 200 ? v : null);
const add = (a: number | null, b: number | null): number | null => (a === null ? b : b === null ? a : a + b);
const round1 = (v: number | null) => (v === null ? null : Math.round(v * 10) / 10);

export function runKind(id: string): RunKind {
  for (const [p, k] of [["blind-", "blind"], ["recheck-", "recheck"], ["smoke-", "smoke"], ["ab-", "ab"], ["rerun-", "rerun"]] as const) if (id.startsWith(p)) return k;
  return "other";
}
/** a contest name only: the last path segment of the target, without the engine's "-hunt" suffix; anything odd becomes "unnamed" */
export function contestName(target: unknown): string {
  const t = str(target); if (!t) return "unnamed";
  const last = t.split("/").filter(Boolean).pop() ?? ""; const name = last.replace(/-hunt$/, "");
  return /^[a-z0-9][a-z0-9._-]{0,80}$/i.test(name) ? name : "unnamed";
}
const isoOrNull = (v: unknown): string | null => { const s = str(v); return s && !Number.isNaN(Date.parse(s)) ? new Date(s).toISOString() : null; };

/** Log files seen for a run: name (no path) and last-modified time (ms). Used only while a run has no results yet. */
export interface LogSeen { name: string; mtime: number }
export interface RunInput { id: string; run: unknown; results: unknown | null; logs: LogSeen[]; lastActivity: number | null; now: number }
/** a run with no finish time whose files changed within this many seconds of the export is "running" */
export const ACTIVE_S = 600;
/** a tool whose log changed within this many seconds of the export is "running" */
export const TOOL_ACTIVE_S = 120;

/** Build one run's status from run.json, results.json and its log names. An allow-list: only the fields typed above leave the box. */
export function buildRun(inp: RunInput): HuntRun {
  const run = obj(inp.run), cfg = obj(run.cfg), res = inp.results ? obj(inp.results) : null;
  const finished = isoOrNull(run.finished);
  const state: HuntRun["state"] = finished ? "finished" : inp.lastActivity !== null && inp.now - inp.lastActivity < ACTIVE_S * 1000 ? "running" : "stopped";
  const stagesRaw = obj(run.stages);
  const stages: HuntStage[] = STAGES.map(([key, label]) => {
    const s = obj(stagesRaw[key]); const st = str(s.status);
    if (!st) return { key, label, status: "not_run", seconds: null };
    return { key, label, status: st === "ok" ? "ok" : st.startsWith("error") ? "error" : "running", seconds: round1(n(s.seconds)) };
  });
  // a stage that started (a later stage has no entry yet) while the run is live reads running
  if (state === "running") { const first = stages.findIndex((s) => s.status === "not_run"); if (first > 0) stages[first] = { ...stages[first]!, status: "running" }; }
  const toolsStatus = obj(run.tools ?? res?.tools_status);
  const table = Array.isArray(res?.tool_table) ? (res!.tool_table as unknown[]).map(obj) : [];
  const ns = obj(obj(res?.new_stages).summary ?? run.new_stages);
  const nsRun = obj(run.new_stages);
  const enabled = Array.isArray(run.new_stages_enabled) ? (run.new_stages_enabled as unknown[]).filter((x) => typeof x === "string") as string[] : null;
  const tools: HuntTool[] = TOOLS.map((t) => {
    const base = { key: t.key, label: t.label, group: t.group, signal_word: t.word };
    const stage = stages.find((s) => s.key === t.stage);
    const logs = inp.logs.filter((l) => t.match.some((m) => l.name.startsWith(m)));
    const lastLog = logs.length ? Math.max(...logs.map((l) => l.mtime)) : null;
    if (state === "running" && lastLog !== null && inp.now - lastLog < TOOL_ACTIVE_S * 1000) return { ...base, status: "running", seconds: null, signals: null };
    if (t.group === "map") {
      const s = obj(toolsStatus[t.key]); const st = str(s.status);
      if (!st) return { ...base, status: logs.length ? "seen" : "not_run", seconds: null, signals: null };
      const sig = t.key === "moneymap" ? n(s.money_functions) : t.key === "xchain" ? n(s.leads) : n(s.findings);
      return { ...base, status: st === "ok" ? "ran" : st.startsWith("skip") ? "skipped" : "error", seconds: round1(n(s.seconds)), signals: sig };
    }
    if (t.group === "new") {
      if (enabled && !enabled.includes(t.key) && t.key !== "miss_autopsy") return { ...base, status: "skipped", seconds: null, signals: null };
      const s = obj(ns[t.key]); const r = obj(nsRun[t.key]);
      if (!Object.keys(s).length && !Object.keys(r).length) return { ...base, status: logs.length ? "seen" : "not_run", seconds: null, signals: null };
      const err = str(s.error) ?? (str(r.status)?.startsWith("error") ? "error" : null);
      const skipped = s.skipped ?? null;
      const secs = n(s.seconds) ?? n(r.seconds);
      return { ...base, status: err ? "error" : skipped ? "skipped" : "ran", seconds: round1(secs), signals: n(s.leads) ?? n(r.leads) };
    }
    const rows = table.filter((r) => r.tool === t.key);
    if (!rows.length) {
      const stageBroke = stage?.status === "error";
      return { ...base, status: stageBroke ? "did_not_finish" : logs.length ? "seen" : "not_run", seconds: null, signals: null };
    }
    let secs: number | null = null, sig: number | null = null;
    for (const r of rows) { secs = add(secs, n(r.seconds)); const f = n(r.findings); sig = sig === null ? f : f === null ? sig : Math.max(sig, f); } // phases re-find the same breaks: the most any phase reported, not the sum
    const timeout = rows.some((r) => r.rc === "timeout");
    return { ...base, status: timeout ? "timeout" : "ran", seconds: round1(secs), signals: sig };
  });
  const commit = str(res?.target_commit);
  return { id: /^[a-z0-9][a-z0-9._-]{0,80}$/i.test(inp.id) ? inp.id : "unnamed", kind: runKind(inp.id), contest: contestName(cfg.target ?? res?.target),
    commit: commit && /^[0-9a-f]{7,40}$/.test(commit) ? commit.slice(0, 12) : null,
    started_at: isoOrNull(run.started), finished_at: finished, state, budget_minutes: n(cfg.budget_minutes),
    last_activity_at: inp.lastActivity === null ? null : new Date(inp.lastActivity).toISOString(), stages, tools };
}

/** Problems with a record, or [] (the generator refuses to write an invalid one; the API refuses to serve one). */
export function validateHuntStatus(x: unknown): string[] {
  const p: string[] = []; const r = obj(x);
  if (r.schema !== HUNT_SCHEMA) p.push(`schema must be ${HUNT_SCHEMA}`);
  if (!isoOrNull(r.exported_at)) p.push("exported_at must be a time");
  if (!Array.isArray(r.runs)) p.push("runs must be a list");
  const text = JSON.stringify(x);
  if (/\/home\/|\/workspace\/|\/Users\//.test(text)) p.push("a box path leaked into the record");
  if (/"(title|evidence|repro|property|root_cause_key|findings)"\s*:/.test(text)) p.push("a finding field leaked into the record");
  return p;
}

export function huntStatusView(rec: HuntStatus = HUNT_STATUS, now = new Date()): HuntStatus & { generated_at: string; served_at: string; problems: string[] } {
  const problems = validateHuntStatus(rec);
  if (problems.length) return { schema: HUNT_SCHEMA, exported_at: rec.exported_at, fresh_for_s: FRESH_S, source: rec.source, runs: [], library: { promises: null, detectors: null, past_findings: null, proposals: null, x_hacks_inbox: null, generated: null }, generated_at: rec.exported_at, served_at: now.toISOString(), problems };
  return { ...rec, generated_at: rec.exported_at, served_at: now.toISOString(), problems };
}

export function registerHuntStatusRoutes(app: FastifyInstance): void {
  app.get("/v1/hunt/status", async (_request, reply) => { reply.header("cache-control", "no-store"); return huntStatusView(); });
}
