/**
 * CH-1 Sentinel (eval/brief/CH-1/prereg.md, DRAFT revision 3; Grok b06 #14 C1-C5 and the revision 3 review). Separate code from the
 * challenger; no model, no engine. It recomputes everything from committed files only: cases.json, inputs/ (manifest, Target.sol,
 * finding.json, build.json), the fixed prompt template, the trial agent definition, runs/<NNN>/{run.json, raw.json}; then compares its
 * counts with the results file. Any mismatch is a FAIL.
 *
 * FAIL (the trial is not reportable as run) when: the input manifest is not the pinned one, or an input file does not re-hash to it; a
 * Target.sol's line map is invalid, or its function and contract spans or its shown finding lines do not map onto the original file's;
 * the template or the agent definition differs from its pinned sha; a run folder names no case of the list; a run lacks the attended
 * launch fields, records another template or agent sha, a prompt sha that the template plus the committed inputs do not reproduce; its
 * raw.json (the Agent tool's verbatim result and the subagent's assistant transcript lines) is missing or inconsistent, names a model other
 * than Opus 5.5, or shows a tool-use count that is missing or not exactly 0; a run exists for a case the builder refused; or the results
 * file's counts differ. The verdict, the model, the tool-use count, the tokens and the wall time all come from raw.json.
 *
 *   npx tsx scripts/rp/sentinel-ch1.ts [--results eval/brief/CH-1/results.json]     prints the recomputed counts and the outcome
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ch1Vars, type Ch1Finding, TEMPLATE_PATHS } from "./prompt.js";
import { agentRaw, attended, type ContractSpan, contractSpans, dist, jsonDiff, lineCount, lineMapValid, newcombe, OPUS_5_5, rate, type Rate, renamed, renderPrompt, replyJson, round4, sameJson, sha256, type Span, spansNamed, spansOf, toOriginal, toTarget, TRIAL_AGENT_PATH } from "./trial-core.js";

/** the pinned template (C5): prereg revision 3 names this sha256 */
export const CH1_TEMPLATE_SHA256 = "0abb2e9980b3bf27294c1ef270e7cf3668a6ba77209f7388d4d50c5c9e704dfc";
/** the pinned input manifest (revision 3, required change 3): the Sentinel trusts no other */
export const CH1_MANIFEST_SHA256 = "8780d955d07103376cc31c7b43385ab959825f752cac4bd147bc028ec341845b";
/** the pinned trial agent definition, with no tools (revision 3, required change 2) */
export const TRIAL_AGENT_SHA256 = "3266a9b0ac4e9ea1e51e5e2efac5c54b31309b7fd9d6924dc3c455beb07fbc72";
export const BUDGET_MS = 600_000;
export const REASON_MAX = 600;

export interface Ch1Case { id: string; engine: string; set: string; version: string; class: string | null; truth: "false-alarm" | "real"; order: number }
export interface Ch1Original { lines: number; function_spans: Span[]; contract_spans: ContractSpan[] }
export interface Ch1Build { refused: string | null; truth_stratum?: "clean" | "uncertain"; leak?: { flagged: boolean }; line_map?: number[]; original?: Ch1Original; finding_original?: { contract: string | null; function: string | null; lines: number[] }; rename?: { map?: Record<string, string> } }
export interface Ch1Input { case: Ch1Case; build: Ch1Build; files: Record<string, string>; manifestFiles: Record<string, string> }
export interface Ch1Run { runJson: string | null; rawText: string | null }
export interface Ch1World { cases: Ch1Case[]; manifestSha256: string; inputs: Map<number, Ch1Input>; template: string; agentDef: string; runs: Map<number, Ch1Run>; strayRuns: string[]; pools: { false_alarm: { by_engine: Record<string, number> }; real: { by_engine: Record<string, number> } }; results?: unknown }

export type Effective = "refute" | "keep" | "unsure";
export interface RunRecord { order: number; id: string; truth: "false-alarm" | "real"; engine: string; set: string; class: string; stratum: "clean" | "uncertain"; leak: boolean; status: string; verdict: Effective; note: string | null; tokens: number | null; wall_ms: number | null; tool_calls: number | null }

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

/**
 * A refute is valid only with a non-empty reason and at least one cited line that exists and lies in the finding's function or among its
 * lines. With the build's line map (revision 3), the cites are mapped to the original file and checked against the finding as the
 * engine stated it and the original file's spans, the same parse the builder used; without it, against the shown finding and Target.sol.
 */
export function refuteValid(v: { reason?: unknown; cites?: unknown }, target: string, finding: Ch1Finding, orig?: { lineMap: readonly number[]; original: Ch1Original; finding: { function: string | null; lines: number[] } }): string | null {
  if (typeof v.reason !== "string" || !v.reason.trim()) return "empty reason";
  if (v.reason.length > REASON_MAX) return "reason over 600 characters";
  if (!Array.isArray(v.cites) || !v.cites.length || !v.cites.every((x) => Number.isInteger(x))) return "no cited line";
  const n = lineCount(target); const cites = v.cites as number[];
  if (orig) {
    const spans = orig.finding.function ? spansNamed(orig.original.function_spans, orig.finding.function) : [];
    const ok = cites.some((t) => { if (t < 1 || t > n) return false; const l = toOriginal(orig.lineMap, t); return l !== null && (orig.finding.lines.includes(l) || spans.some((s) => s.start <= l && l <= s.end)); });
    return ok ? null : "no cited line inside the finding's function or lines";
  }
  const spans = finding.function ? spansNamed(spansOf(target), finding.function) : [];
  const ok = cites.some((l) => l >= 1 && l <= n && (finding.lines.includes(l) || spans.some((s) => s.start <= l && l <= s.end)));
  return ok ? null : "no cited line inside the finding's function or lines";
}

/** the Target's spans with their lines taken to the original file, against the original's with names through the rename map */
export function shapeProblems(target: string, lineMap: readonly number[], original: Ch1Original, map: Readonly<Record<string, string>>): string[] {
  const out: string[] = [];
  if (!lineMapValid(lineMap, lineCount(target), original.lines)) return ["line map invalid"];
  const back = <T extends { start: number; end: number }>(xs: readonly T[]) => xs.map((x) => ({ ...x, start: toOriginal(lineMap, x.start), end: toOriginal(lineMap, x.end) }));
  if (!sameJson(back(spansOf(target)), original.function_spans.map((x) => ({ ...x, name: renamed(map, x.name) })))) out.push("function spans differ from the original file's");
  if (!sameJson(back(contractSpans(target)), original.contract_spans.map((x) => ({ ...x, name: renamed(map, x.name) })))) out.push("contract spans differ from the original file's");
  return out;
}

/** the Sentinel itself: pure over the loaded world; `pinnedManifest` is the pinned constant except in tests */
export function sentinelCh1(w: Ch1World, pinnedManifest = CH1_MANIFEST_SHA256): { outcome: "PASS" | "FAIL" | "COMPUTED"; failures: string[]; counts: unknown; runs: RunRecord[] } {
  const failures: string[] = [];
  if (w.manifestSha256 !== pinnedManifest) failures.push(`input manifest sha256 ${w.manifestSha256.slice(0, 12)}… is not the pinned ${pinnedManifest.slice(0, 12)}…`);
  if (sha256(w.template) !== CH1_TEMPLATE_SHA256) failures.push(`template sha256 ${sha256(w.template).slice(0, 12)}… is not the pinned ${CH1_TEMPLATE_SHA256.slice(0, 12)}…`);
  if (sha256(w.agentDef) !== TRIAL_AGENT_SHA256) failures.push(`trial agent definition sha256 ${sha256(w.agentDef).slice(0, 12)}… is not the pinned ${TRIAL_AGENT_SHA256.slice(0, 12)}…`);
  for (const d of w.strayRuns) failures.push(`run folder ${d} names no case of the list`);
  for (const o of w.runs.keys()) if (!w.cases.some((c) => c.order === o)) failures.push(`run folder ${String(o).padStart(3, "0")} names no case of the list`);
  const runs: RunRecord[] = [];
  for (const c of w.cases) {
    const inp = w.inputs.get(c.order); if (!inp) { failures.push(`case ${c.order}: no build record`); continue; }
    for (const [f, h] of Object.entries(inp.manifestFiles)) if (sha256(inp.files[f] ?? "") !== h) failures.push(`case ${c.order}: ${f} does not re-hash to the manifest`);
    const run = w.runs.get(c.order);
    if (inp.build.refused) { if (run) failures.push(`case ${c.order}: a run exists for a case the builder refused`); continue; }
    const finding = JSON.parse(inp.files["finding.json"] || "{}") as Ch1Finding; const target = inp.files["Target.sol"] ?? "";
    const lineMap = inp.build.line_map ?? []; const original = inp.build.original; const fo = inp.build.finding_original; const map = inp.build.rename?.map ?? {};
    if (!original || !fo) { failures.push(`case ${c.order}: build.json lacks the original file's shape or the finding as the engine stated it`); continue; }
    for (const p of shapeProblems(target, lineMap, original, map)) failures.push(`case ${c.order}: ${p}`);
    if (!sameJson(finding.lines, fo.lines.flatMap((l) => { const t = toTarget(lineMap, l); return t === null ? [] : [t]; }))) failures.push(`case ${c.order}: the shown finding's lines are not the engine's lines through the line map`);
    if (!run) continue;
    let rj: Record<string, unknown> = {}; try { rj = JSON.parse(run.runJson ?? "") as Record<string, unknown>; } catch { failures.push(`case ${c.order}: run.json does not parse`); continue; }
    if (!attended(rj.launch as never)) failures.push(`case ${c.order}: run.json lacks launch.tsk_message_utc or launch.from_scheduled_wake = false`);
    if (rj.template_sha256 !== CH1_TEMPLATE_SHA256) failures.push(`case ${c.order}: run.json template_sha256 is not the pinned template`);
    if (rj.agent_definition_sha256 !== TRIAL_AGENT_SHA256) failures.push(`case ${c.order}: run.json agent_definition_sha256 is not the pinned trial agent`);
    const prompt = renderPrompt(w.template, ch1Vars(target, finding));
    if (rj.prompt_sha256 !== prompt.prompt_sha256) failures.push(`case ${c.order}: run.json prompt_sha256 is not the template plus the committed inputs`);
    if (rj.case !== c.id) failures.push(`case ${c.order}: run.json names case ${String(rj.case)}`);
    const raw = agentRaw(run.rawText); const status = typeof rj.status === "string" ? rj.status : "missing"; const finished = status === "completed";
    if (finished && raw.problems.length) failures.push(`case ${c.order}: raw.json: ${raw.problems.join("; ")}`);
    if ((finished || raw.model !== null) && (raw.model === null || !OPUS_5_5.test(raw.model))) failures.push(`case ${c.order}: model ${String(raw.model)} (from raw.json) is not Opus 5.5`);
    // isolation (revision 3, required change 2b): a completed run must show exactly 0 tool uses, in the Agent tool's usage and in the transcript
    if (finished || raw.tool_calls !== null) { if (raw.tool_calls !== 0 || raw.transcript_tool_uses !== 0) failures.push(`case ${c.order}: tool-use count ${String(raw.tool_calls)} (usage) / ${String(raw.transcript_tool_uses)} (transcript) is not exactly 0`); }
    let verdict: Effective = "keep"; let note: string | null = null;
    if (!finished) note = `status ${status}: counts as keep`;
    else if (raw.wall_ms === null || raw.wall_ms > BUDGET_MS) note = "past the 10-minute cap or no wall time: counts as keep";
    else {
      type V = { verdict?: unknown; reason?: unknown; cites?: unknown };
      const x = replyJson(raw.reply); const v = x && typeof x === "object" && !Array.isArray(x) ? (x as V) : null;
      if (!v || !["keep", "refute", "unsure"].includes(v.verdict as string)) note = "reply missing or not a valid verdict: counts as keep";
      else if (v.verdict === "refute") { const bad = refuteValid(v, target, finding, { lineMap, original, finding: fo }); if (bad) note = `invalid refute (${bad}): counts as keep`; else verdict = "refute"; }
      else verdict = v.verdict as Effective;
    }
    runs.push({ order: c.order, id: c.id, truth: c.truth, engine: c.engine, set: c.set, class: c.class ?? "none", stratum: inp.build.truth_stratum ?? "uncertain", leak: !!inp.build.leak?.flagged, status, verdict, note,
      tokens: raw.tokens, wall_ms: raw.wall_ms, tool_calls: raw.tool_calls });
  }
  const clean = runs.filter((r) => r.stratum === "clean"); const by = <K extends string>(rs: RunRecord[], key: (r: RunRecord) => K) => Object.fromEntries([...new Set(rs.map(key))].sort().map((k) => [k, twoByTwo(rs.filter((r) => key(r) === k))]));
  const engines = Object.keys(w.pools.false_alarm.by_engine).sort();
  const counts = {
    cases: w.cases.length, refused_by_builder: w.cases.filter((c) => w.inputs.get(c.order)?.build.refused).length, tried: runs.length,
    not_tried: w.cases.filter((c) => !w.inputs.get(c.order)?.build.refused && !w.runs.has(c.order)).map((c) => c.order),
    status: Object.fromEntries([...new Set(runs.map((r) => r.status))].sort().map((s) => [s, runs.filter((r) => r.status === s).length])),
    counted_as_keep: runs.filter((r) => r.note).map((r) => ({ order: r.order, note: r.note })),
    headline_clean: twoByTwo(clean),
    secondary_clean_without_apex: { summary: twoByTwo(clean.filter((r) => r.engine !== "apex")), note: "preregistered secondary result: the clean stratum without APEX (APEX states no lines; its findings are class-free)" },
    truth_uncertain: { runs: runs.length - clean.length, summary: twoByTwo(runs.filter((r) => r.stratum === "uncertain")), note: "not in lift or harm" },
    clean_by_engine: by(clean, (r) => r.engine), clean_by_set: by(clean, (r) => r.set), clean_by_class: by(clean, (r) => r.class), clean_by_leak: by(clean, (r) => (r.leak ? "flagged" : "unflagged")),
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
  const manifestText = rd(join(root, "inputs/manifest.json"));
  const manifest = JSON.parse(manifestText) as { cases: Array<{ order: number; files: Record<string, string> }> };
  const inputs = new Map<number, Ch1Input>(); const dir = (o: number) => join(root, "inputs", String(o).padStart(3, "0"));
  for (const m of manifest.cases) {
    const c = cj.cases.find((x) => x.order === m.order); if (!c) continue;
    const files = Object.fromEntries(Object.keys(m.files).map((f) => [f, opt(join(dir(m.order), f)) ?? ""]));
    inputs.set(m.order, { case: c, build: JSON.parse(files["build.json"] || "{}") as Ch1Build, files, manifestFiles: m.files });
  }
  const runs = new Map<number, Ch1Run>(); const strayRuns: string[] = []; const runsDir = join(root, "runs");
  if (existsSync(runsDir)) for (const d of readdirSync(runsDir).sort()) {
    const o = Number(d); if (!/^\d{3}$/.test(d) || !Number.isInteger(o)) { strayRuns.push(d); continue; }
    runs.set(o, { runJson: opt(join(runsDir, d, "run.json")), rawText: opt(join(runsDir, d, "raw.json")) });
  }
  const results = resultsPath && existsSync(resultsPath) ? (JSON.parse(rd(resultsPath)) as unknown) : undefined;
  return { cases: cj.cases, manifestSha256: sha256(manifestText), inputs, template: rd(join(repo, TEMPLATE_PATHS.ch1)), agentDef: rd(join(repo, TRIAL_AGENT_PATH)), runs, strayRuns, pools: cj.pools, ...(results !== undefined ? { results } : {}) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const repo = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, ""); const i = process.argv.indexOf("--results");
  const r = sentinelCh1(loadCh1(repo, i > 0 ? process.argv[i + 1] : undefined));
  console.log(JSON.stringify({ schema: "agentsmith-ch1-sentinel/2", outcome: r.outcome, failures: r.failures, counts: r.counts }, null, 1));
  process.exit(r.outcome === "FAIL" ? 1 : 0);
}
