/**
 * CH-1 Sentinel (eval/brief/CH-1/prereg.md, DRAFT revision 2; Grok b06 #14 C1-C5). Separate code from the challenger; no model, no engine.
 * It recomputes everything from committed files only: cases.json, inputs/ (manifest, Target.sol, finding.json, build.json), the fixed
 * prompt template, runs/<NNN>/{run.json, verdict.json}; then compares its counts with the results file. Any mismatch is a FAIL.
 *
 * FAIL (the trial is not reportable as run) when: an input file does not re-hash to the manifest; the template differs from the pinned
 * sha; a run lacks the attended launch fields, records another template sha, a prompt sha that the template plus the committed inputs
 * do not reproduce, or a model other than Opus 5.5; a run exists for a case the builder refused; or the results file's counts differ.
 *
 *   npx tsx scripts/rp/sentinel-ch1.ts [--results eval/brief/CH-1/results.json]     prints the recomputed counts and the outcome
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ch1Vars, type Ch1Finding, TEMPLATE_PATHS } from "./prompt.js";
import { attended, dist, jsonDiff, lineCount, newcombe, OPUS_5_5, rate, type Rate, renderPrompt, round4, sameJson, sha256, spansNamed, spansOf } from "./trial-core.js";

/** the pinned template (C5): prereg revision 2 names this sha256 */
export const CH1_TEMPLATE_SHA256 = "b80d11a63bbd141f0cfaf9bb38cef771e30a7f938b6ba54c5d7a59d9b93e60b3";
export const BUDGET_MS = 600_000;
export const REASON_MAX = 600;

export interface Ch1Case { id: string; engine: string; set: string; version: string; class: string | null; truth: "false-alarm" | "real"; order: number }
export interface Ch1Build { refused: string | null; truth_stratum?: "clean" | "uncertain"; leak?: { flagged: boolean } }
export interface Ch1Input { case: Ch1Case; build: Ch1Build; files: Record<string, string>; manifestFiles: Record<string, string> }
export interface Ch1Run { runJson: string | null; verdictText: string | null }
export interface Ch1World { cases: Ch1Case[]; inputs: Map<number, Ch1Input>; template: string; runs: Map<number, Ch1Run>; pools: { false_alarm: { by_engine: Record<string, number> }; real: { by_engine: Record<string, number> } }; results?: unknown }

export type Effective = "refute" | "keep" | "unsure";
export interface RunRecord { order: number; id: string; truth: "false-alarm" | "real"; engine: string; set: string; stratum: "clean" | "uncertain"; leak: boolean; status: string; verdict: Effective; note: string | null; tokens: number | null; wall_ms: number | null; tool_calls: number | null }

/** C2 summary of a set of tried runs: the 2x2, lift, harm, Youden J with Newcombe's interval, after-precision and kept-real recall */
export function twoByTwo(rs: readonly Pick<RunRecord, "truth" | "verdict">[]) {
  const fa = rs.filter((r) => r.truth === "false-alarm"), real = rs.filter((r) => r.truth === "real");
  const faR = fa.filter((r) => r.verdict === "refute").length, reR = real.filter((r) => r.verdict === "refute").length;
  const faK = fa.length - faR, reK = real.length - reR;
  return {
    matrix: { false_alarm_refuted: faR, false_alarm_kept: faK, real_refuted: reR, real_kept: reK },
    lift: rate(faR, fa.length), harm: rate(reR, real.length),
    youden_j: { value: fa.length && real.length ? round4(faR / fa.length - reR / real.length) : null, newcombe95: newcombe(faR, fa.length, reR, real.length) },
    before_precision: rate(real.length, rs.length), after_precision: rate(reK, reK + faK), kept_real_recall: rate(reK, real.length),
    unsure: { false_alarm: fa.filter((r) => r.verdict === "unsure").length, real: real.filter((r) => r.verdict === "unsure").length },
  };
}
/** C2: each engine's full Q-004 pool with that engine's clean-sample refute rates; an estimate, not a measurement */
export function poolProjection(lift: Rate, harm: Rate, poolFa: number, poolReal: number) {
  if (lift.rate === null || harm.rate === null) return { pool_false_alarms: poolFa, pool_real: poolReal, estimate: null };
  const faKept = poolFa * (1 - lift.rate), realKept = poolReal * (1 - harm.rate);
  return { pool_false_alarms: poolFa, pool_real: poolReal, estimate: { false_alarms_kept: round4(faKept), real_kept: round4(realKept), real_findings_lost: round4(poolReal * harm.rate),
    precision_before: round4(poolReal / (poolReal + poolFa)), precision_after: faKept + realKept ? round4(realKept / (faKept + realKept)) : null, label: "estimate from sample rates; sample rates are not deployment rates" } };
}

/** a refute is valid only with a non-empty reason and at least one cited line that exists and lies in the finding's function or its lines */
export function refuteValid(v: { reason?: unknown; cites?: unknown }, target: string, finding: Ch1Finding): string | null {
  if (typeof v.reason !== "string" || !v.reason.trim()) return "empty reason";
  if (v.reason.length > REASON_MAX) return "reason over 600 characters";
  if (!Array.isArray(v.cites) || !v.cites.length || !v.cites.every((x) => Number.isInteger(x))) return "no cited line";
  const n = lineCount(target); const spans = finding.function ? spansNamed(spansOf(target), finding.function) : [];
  const ok = (v.cites as number[]).some((l) => l >= 1 && l <= n && (finding.lines.includes(l) || spans.some((s) => s.start <= l && l <= s.end)));
  return ok ? null : "no cited line inside the finding's function or lines";
}

/** the Sentinel itself: pure over the loaded world */
export function sentinelCh1(w: Ch1World): { outcome: "PASS" | "FAIL" | "COMPUTED"; failures: string[]; counts: unknown; runs: RunRecord[] } {
  const failures: string[] = [];
  if (sha256(w.template) !== CH1_TEMPLATE_SHA256) failures.push(`template sha256 ${sha256(w.template).slice(0, 12)}… is not the pinned ${CH1_TEMPLATE_SHA256.slice(0, 12)}…`);
  const runs: RunRecord[] = [];
  for (const c of w.cases) {
    const inp = w.inputs.get(c.order); if (!inp) { failures.push(`case ${c.order}: no build record`); continue; }
    for (const [f, h] of Object.entries(inp.manifestFiles)) if (sha256(inp.files[f] ?? "") !== h) failures.push(`case ${c.order}: ${f} does not re-hash to the manifest`);
    const run = w.runs.get(c.order);
    if (inp.build.refused) { if (run) failures.push(`case ${c.order}: a run exists for a case the builder refused`); continue; }
    if (!run) continue;
    let rj: Record<string, unknown> = {}; try { rj = JSON.parse(run.runJson ?? "") as Record<string, unknown>; } catch { failures.push(`case ${c.order}: run.json does not parse`); continue; }
    if (!attended(rj.launch as never)) failures.push(`case ${c.order}: run.json lacks launch.tsk_message_utc or launch.from_scheduled_wake = false`);
    if (rj.template_sha256 !== CH1_TEMPLATE_SHA256) failures.push(`case ${c.order}: run.json template_sha256 is not the pinned template`);
    const finding = JSON.parse(inp.files["finding.json"]!) as Ch1Finding; const target = inp.files["Target.sol"]!;
    const prompt = renderPrompt(w.template, ch1Vars(target, finding));
    if (rj.prompt_sha256 !== prompt.prompt_sha256) failures.push(`case ${c.order}: run.json prompt_sha256 is not the template plus the committed inputs`);
    if (typeof rj.model !== "string" || !OPUS_5_5.test(rj.model)) failures.push(`case ${c.order}: model ${String(rj.model)} is not Opus 5.5`);
    if (rj.case !== c.id) failures.push(`case ${c.order}: run.json names case ${String(rj.case)}`);
    const usage = (rj.usage ?? {}) as { tokens?: unknown; tool_calls?: unknown; wall_ms?: unknown };
    const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null); const wall = num(usage.wall_ms);
    const status = typeof rj.status === "string" ? rj.status : "missing";
    let verdict: Effective = "keep"; let note: string | null = null;
    if (status !== "completed") note = `status ${status}: counts as keep`;
    else if (wall === null || wall > BUDGET_MS) note = "past the 10-minute cap or no wall time: counts as keep";
    else {
      type V = { verdict?: unknown; reason?: unknown; cites?: unknown };
      const v = ((): V | null => { try { const x = JSON.parse(run.verdictText ?? "") as unknown; return x && typeof x === "object" ? (x as V) : null; } catch { return null; } })();
      if (!v || !["keep", "refute", "unsure"].includes(v.verdict as string)) note = "verdict.json missing or invalid: counts as keep";
      else if (v.verdict === "refute") { const bad = refuteValid(v, target, finding); if (bad) note = `invalid refute (${bad}): counts as keep`; else verdict = "refute"; }
      else verdict = v.verdict as Effective;
    }
    runs.push({ order: c.order, id: c.id, truth: c.truth, engine: c.engine, set: c.set, stratum: inp.build.truth_stratum ?? "uncertain", leak: !!inp.build.leak?.flagged, status, verdict, note,
      tokens: num(usage.tokens), wall_ms: wall, tool_calls: num(usage.tool_calls) });
  }
  const clean = runs.filter((r) => r.stratum === "clean"); const by = <K extends string>(rs: RunRecord[], key: (r: RunRecord) => K) => Object.fromEntries([...new Set(rs.map(key))].sort().map((k) => [k, twoByTwo(rs.filter((r) => key(r) === k))]));
  const engines = Object.keys(w.pools.false_alarm.by_engine).sort();
  const counts = {
    cases: w.cases.length, refused_by_builder: w.cases.filter((c) => w.inputs.get(c.order)?.build.refused).length, tried: runs.length,
    not_tried: w.cases.filter((c) => !w.inputs.get(c.order)?.build.refused && !w.runs.has(c.order)).map((c) => c.order),
    status: Object.fromEntries([...new Set(runs.map((r) => r.status))].sort().map((s) => [s, runs.filter((r) => r.status === s).length])),
    counted_as_keep: runs.filter((r) => r.note).map((r) => ({ order: r.order, note: r.note })),
    headline_clean: twoByTwo(clean),
    truth_uncertain: { runs: runs.length - clean.length, summary: twoByTwo(runs.filter((r) => r.stratum === "uncertain")), note: "not in lift or harm" },
    clean_by_engine: by(clean, (r) => r.engine), clean_by_set: by(clean, (r) => r.set), clean_by_leak: by(clean, (r) => (r.leak ? "flagged" : "unflagged")),
    pool_projection: Object.fromEntries(engines.map((e) => { const s = twoByTwo(clean.filter((r) => r.engine === e)); return [e, poolProjection(s.lift, s.harm, w.pools.false_alarm.by_engine[e] ?? 0, w.pools.real.by_engine[e] ?? 0)]; })),
    killed_real: { clean: clean.filter((r) => r.truth === "real" && r.verdict === "refute").map((r) => r.id), uncertain: runs.filter((r) => r.stratum === "uncertain" && r.truth === "real" && r.verdict === "refute").map((r) => r.id) },
    cost: { tokens: dist(runs.flatMap((r) => (r.tokens === null ? [] : [r.tokens]))), wall_ms: dist(runs.flatMap((r) => (r.wall_ms === null ? [] : [r.wall_ms]))), tool_calls: dist(runs.flatMap((r) => (r.tool_calls === null ? [] : [r.tool_calls]))) },
  };
  if (w.results !== undefined) {
    const rc = (w.results as { counts?: unknown } | null)?.counts;
    if (!sameJson(rc, counts)) failures.push(`results counts differ from the recomputation: ${jsonDiff(rc, counts).join("; ")}`);
  }
  return { outcome: failures.length ? "FAIL" : w.results === undefined ? "COMPUTED" : "PASS", failures, counts, runs };
}

/** the world from committed files */
export function loadCh1(repo: string, resultsPath?: string): Ch1World {
  const root = join(repo, "eval/brief/CH-1"); const rd = (p: string) => readFileSync(p, "utf8"); const opt = (p: string) => (existsSync(p) ? rd(p) : null);
  const cj = JSON.parse(rd(join(root, "cases.json"))) as { cases: Ch1Case[]; pools: Ch1World["pools"] };
  const manifest = JSON.parse(rd(join(root, "inputs/manifest.json"))) as { cases: Array<{ order: number; files: Record<string, string> }> };
  const inputs = new Map<number, Ch1Input>(); const dir = (o: number) => join(root, "inputs", String(o).padStart(3, "0"));
  for (const m of manifest.cases) {
    const c = cj.cases.find((x) => x.order === m.order); if (!c) continue;
    const files = Object.fromEntries(Object.keys(m.files).map((f) => [f, opt(join(dir(m.order), f)) ?? ""]));
    inputs.set(m.order, { case: c, build: JSON.parse(files["build.json"] || "{}") as Ch1Build, files, manifestFiles: m.files });
  }
  const runs = new Map<number, Ch1Run>(); const runsDir = join(root, "runs");
  if (existsSync(runsDir)) for (const d of readdirSync(runsDir)) { const o = Number(d); if (!Number.isInteger(o)) continue; runs.set(o, { runJson: opt(join(runsDir, d, "run.json")), verdictText: opt(join(runsDir, d, "verdict.json")) }); }
  const results = resultsPath && existsSync(resultsPath) ? (JSON.parse(rd(resultsPath)) as unknown) : undefined;
  return { cases: cj.cases, inputs, template: rd(join(repo, TEMPLATE_PATHS.ch1)), runs, pools: cj.pools, ...(results !== undefined ? { results } : {}) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const repo = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, ""); const i = process.argv.indexOf("--results");
  const r = sentinelCh1(loadCh1(repo, i > 0 ? process.argv[i + 1] : undefined));
  console.log(JSON.stringify({ schema: "agentsmith-ch1-sentinel/1", outcome: r.outcome, failures: r.failures, counts: r.counts }, null, 1));
  process.exit(r.outcome === "FAIL" ? 1 : 0);
}
