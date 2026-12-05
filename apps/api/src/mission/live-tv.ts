/**
 * GET /hub/live-tv: the Live investigation as a plain, no-JavaScript page for an old smart-TV browser (Grok b06039ef #15 section 6, #17).
 * Server-rendered, tables only, <meta refresh 30>, CSS asset /hub/assets/live-tv.css (the hub CSP forbids inline styles), every
 * value escaped, behind the bearer token like /v1. It shows ONLY: the run label (TEST, or LIVE with the project name), the repository,
 * each step's name, status and times, and the idle / last-completed line. Never code, file text, leads, classes, functions, evaluator
 * text, tokens, worker ids or anything sealed: the query below does not select them.
 * "No source, no number" (Grok b06039ef #8 item 1): the page shows no count; its only digits are times and names (the repository, the
 * project), which are marked as identifiers (data-ident).
 */
import type { Pool } from "pg";

const ESC: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
const esc = (v: unknown): string => String(v ?? "").replace(/[&<>"']/g, (c) => ESC[c]!);
const STEP_NAME: Record<string, string> = { acquire_repository: "ACQUIRE", analyze_structure: "STRUCTURAL", challenge_leads: "VALIDATORS", build_dossier: "DOSSIER", slither_scan: "SLITHER", apex_shadow: "APEX", foundry_validate: "FOUNDRY", weirdness_questions: "WEIRDNESS" };
const ACTIVE = ["queued", "running", "awaiting_approval"];

export interface TvStep { key: string; status: string; live: boolean; started_at: string | null; completed_at: string | null }
export interface TvRun { id: string; status: string; repository: string | null; bounty_id: string | null; project_name: string | null; started_at: string | null; ended_at: string | null; steps: TvStep[] }
export interface LiveTv { generated_at: string; active: TvRun[]; last_finished: TvRun | null }

const iso = (v: unknown): string | null => (v instanceof Date ? v.toISOString() : typeof v === "string" ? v : null);
const time = (v: string | null): string => (v ? new Date(v).toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC") : "—");

export async function liveTvData(pool: Pool): Promise<LiveTv> {
  const steps = `(SELECT coalesce(json_agg(json_build_object('key', s.step_key, 'status', s.status, 'live', coalesce(s.lease_expires_at > now(), false), 'started_at', s.started_at, 'completed_at', s.completed_at) ORDER BY s.sequence), '[]'::json)
      FROM workflow_steps s WHERE s.workflow_run_id = r.id) AS steps`;
  const base = `SELECT r.id, r.status, l.repository, p.id AS bounty_id, p.project_name, r.started_at, coalesce(r.completed_at, r.started_at, r.created_at) AS ended_at, ${steps}
      FROM workflow_runs r LEFT JOIN bounty_research_links l ON l.workflow_run_id = r.id LEFT JOIN bounty_programs p ON p.id = l.bounty_program_id WHERE r.workflow_type = 'repository_research'`;
  const [[now], active, finished] = await Promise.all([
    pool.query("SELECT now() AS at").then((r) => r.rows),
    pool.query(`${base} AND r.status = ANY($1) ORDER BY r.created_at DESC LIMIT 5`, [ACTIVE]).then((r) => r.rows),
    pool.query(`${base} AND NOT (r.status = ANY($1)) ORDER BY coalesce(r.completed_at, r.started_at, r.created_at) DESC LIMIT 1`, [ACTIVE]).then((r) => r.rows),
  ]);
  const run = (x: Record<string, unknown>): TvRun => ({ id: String(x.id), status: String(x.status), repository: (x.repository as string | null) ?? null, bounty_id: (x.bounty_id as string | null) ?? null,
    project_name: (x.project_name as string | null) ?? null, started_at: iso(x.started_at), ended_at: iso(x.ended_at),
    steps: ((x.steps as Array<Record<string, unknown>>) ?? []).map((s) => ({ key: String(s.key), status: String(s.status), live: s.live === true, started_at: iso(s.started_at), completed_at: iso(s.completed_at) })) });
  return { generated_at: iso(now!.at) ?? new Date().toISOString(), active: active.map(run), last_finished: finished[0] ? run(finished[0]) : null };
}

const label = (r: TvRun) => (r.bounty_id ? `LIVE · ${r.project_name ?? "bounty"}` : "TEST");
const stCls = (s: TvStep) => (s.live ? "run" : s.status === "succeeded" ? "done" : s.status === "failed" ? "fail" : "wait");
const stWord = (s: TvStep) => (s.live ? "running" : s.status.replace(/_/g, " "));

function runTable(r: TvRun): string {
  const rows = r.steps.map((s) => `<tr class="${stCls(s)}"><td class="nm">${esc(STEP_NAME[s.key] ?? s.key.toUpperCase())}</td><td class="st">${esc(stWord(s))}</td>`
    + `<td class="tm">${esc(time(s.started_at))}</td><td class="tm">${esc(time(s.completed_at))}</td></tr>`).join("");
  const agents = ["REPRODUCER", "CHALLENGER", "SENTINEL"].map((a) => `<tr class="off"><td class="nm">${a}</td><td class="st">not recorded for this run</td><td class="tm"></td><td class="tm"></td></tr>`).join("");
  return `<table class="steps"><tr class="hd"><td>Step</td><td>Status</td><td>Started</td><td>Completed</td></tr>${rows || `<tr class="off"><td colspan="4">No step recorded yet.</td></tr>`}${agents}</table>`;
}

export function renderLiveTv(d: LiveTv): string {
  // the run label and the repository are names (data-ident: a project or repository name may hold digits, never a count)
  const head = (r: TvRun) => `<h2 data-ident><span class="${r.bounty_id ? "lbl live" : "lbl test"}">${esc(label(r))}</span> ${esc(r.repository ?? "repository not linked")}</h2>`;
  let body: string;
  if (d.active.length) {
    body = d.active.map((r) => `${head(r)}<p class="dim">${esc(r.status.replace(/_/g, " "))} · started ${esc(time(r.started_at))}</p>${runTable(r)}`).join("");
  } else if (d.last_finished) {
    const r = d.last_finished;
    body = `<p class="idle">Idle. Nothing is running.</p><p class="dim">Last completed:</p>${head(r)}<p class="dim">${esc(r.status.replace(/_/g, " "))} · ended ${esc(time(r.ended_at))}</p>${runTable(r)}`;
  } else body = `<p class="idle">Idle. Nothing is running, and there is no run record yet.</p>`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="refresh" content="30">
<meta name="robots" content="noindex, nofollow">
<title>AgentSmith — Live investigation</title>
<link rel="stylesheet" href="/hub/assets/live-tv.css">
</head>
<body>
<div class="safe">
<h1>Live investigation <span class="upd">updated ${esc(time(d.generated_at))}</span></h1>
${body}
<p class="dim">Display only. LIVE = a run linked to a bounty; TEST = a run with no bounty link. Real run records only.</p>
</div>
</body>
</html>
`;
}
