/**
 * HU-1 Sentinel (eval/brief/HU-1/prereg.md, DRAFT revision 3; Grok b06 #14 U1-U7 and the revision 3 review). Separate code from the
 * hunter; no model, no engine. It recomputes everything from committed files only: cases.json, labels.json (which the hunter never sees),
 * inputs/ (manifest, Target.sol, pragma.txt, build.json), the fixed prompt template, the trial agent definition,
 * runs/<NNN>/<version>/{run.json, raw.json} and Grok's mechanism review (review.json, optional); then compares its counts with the
 * results file. Any mismatch is a FAIL.
 *
 * FAIL when: the input manifest is not the pinned one, or an input file or labels.json does not re-hash to it; a Target.sol's line map
 * is invalid, or its function or contract spans, taken back through the line map, differ from those parsed from the original file (U3);
 * the template or the agent definition differs from its pinned sha; a run folder names no case or version of the list; a run lacks the
 * attended launch fields, records another template or agent sha, a prompt sha the template plus the committed inputs do not reproduce;
 * its raw.json (the Agent tool's verbatim result and the subagent's assistant transcript lines) is missing or inconsistent, names a model
 * other than Haiku 5.5 (U5), or shows a tool-use count that is missing or not exactly 0; or the results file's counts differ. A Haiku
 * error or refusal is not a FAIL: it is counted (the "where possible" answer). The findings, the model, the tool-use count, the tokens and
 * the wall time all come from raw.json.
 *
 * Names and lines: a finding names the contract and function as the hunter saw them (after any rename) and cites Target lines. Its lines
 * are taken to the original file through the line map; the label's names are taken through the rename map. HIT, SEPARATED and the nulls
 * are computed there, against the original file's spans.
 *
 *   npx tsx scripts/rp/sentinel-hu1.ts [--results eval/brief/HU-1/results.json]
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalClass } from "../../apps/api/src/library/classes.js";
import type { HuLabel } from "./hu1-inputs.js";
import { hu1Vars, TEMPLATE_PATHS } from "./prompt.js";
import { agentRaw, attended, type ContractSpan, contractAt, contractSpans, dist, functionContains, HAIKU_5_5, jsonDiff, lineCount, lineMapValid, permutationNull, rate, renamed, renderPrompt, replyJson, round4, sameJson, sha256, type Span, spanRule, spansOf, toOriginal, TRIAL_AGENT_PATH } from "./trial-core.js";

export const HU1_TEMPLATE_SHA256 = "f93ce0c921c4daa42264c189d1d88648be53537d445d74894f104a714ef4ead0";
/** the pinned input manifest (revision 3, required change 3): the Sentinel trusts no other */
export const HU1_MANIFEST_SHA256 = "934af12ec15e61b3c68388afcc570e45912727600155dba20b1961020efc01c9";
/** the pinned trial agent definition, with no tools (revision 3, required change 2) */
export const TRIAL_AGENT_SHA256 = "3266a9b0ac4e9ea1e51e5e2efac5c54b31309b7fd9d6924dc3c455beb07fbc72";
export const CLASSES = ["reentrancy", "access-control", "arithmetic", "signature", "initializer", "front-running", "denial-of-service", "time-manipulation", "unchecked-call", "bad-randomness", "business-logic", "other"];
export const BLIND_SPOTS = ["arithmetic", "denial-of-service", "front-running", "time-manipulation"];
export const MAX_FINDINGS = 5; export const REASON_MAX = 400; export const BUDGET_MS = 600_000;

export interface HuCaseRow { id: string; group: string; set: string; class: string; runs: string[]; order: number }
export interface Finding { class: string; contract: string; function: string; lines: number[]; reason: string; rank: number }
export interface RunInput { files: Record<string, string>; manifestFiles: Record<string, string>; leak: boolean }
export interface RunFiles { runJson: string | null; rawText: string | null }
export interface HuWorld { cases: HuCaseRow[]; labels: HuLabel[]; labelsText: string; labelsSha: string | null; manifestSha256: string; inputs: Map<string, RunInput>; template: string; agentDef: string; runs: Map<string, RunFiles>; strayRuns: string[]; review?: unknown; results?: unknown }
export const key = (order: number, version: string) => `${order}/${version}`;
/** a label as Sentinel scores it: names as the hunter saw them (through the rename map), lines and spans of the original file */
export type ScoredLabel = Pick<HuLabel, "kind" | "class" | "functions" | "marked_lines"> & { qualified?: string[] };

/** U1/U3: the findings that count, in rank order (at most 5), and what was dropped and why; `doc` is the reply's JSON object */
export function validFindings(doc: unknown, target: string): { valid: Finding[]; submitted: number; dropped: Record<string, number>; parsed: boolean } {
  const dropped: Record<string, number> = {}; const drop = (r: string) => { dropped[r] = (dropped[r] ?? 0) + 1; };
  const d = typeof doc === "string" ? replyJson(doc) : doc;
  if (!d || typeof d !== "object" || !Array.isArray((d as { findings?: unknown }).findings)) return { valid: [], submitted: 0, dropped: {}, parsed: false };
  const all = (d as { findings: Array<Record<string, unknown>> }).findings; const spans = spansOf(target); const n = lineCount(target); const valid: Finding[] = [];
  all.forEach((f, i) => {
    if (i >= MAX_FINDINGS) { drop("over_cap"); return; }
    if (!f || typeof f !== "object") { drop("not_an_object"); return; }
    if (typeof f.class !== "string" || !CLASSES.includes(f.class)) { drop("class_not_in_list"); return; }
    if (typeof f.function !== "string" || typeof f.contract !== "string") { drop("no_contract_or_function"); return; }
    if (typeof f.reason !== "string" || !f.reason.trim() || f.reason.length > REASON_MAX) { drop("reason_missing_or_long"); return; }
    const lines = Array.isArray(f.lines) ? (f.lines as unknown[]) : [];
    const sr = spanRule(spans, n, f.function, lines as number[]); if (!sr.ok) { drop(sr.reason); return; }
    valid.push({ class: f.class, contract: f.contract, function: f.function, lines: lines as number[], reason: f.reason, rank: i + 1 });
  });
  return { valid, submitted: all.length, dropped, parsed: true };
}
/**
 * U3 HIT rules (revision 3: the contract must match too): a dev pair at a labelled "Contract.function"; a Library entry whose lines include
 * a marked line or whose function contains one, in the contract enclosing that line. `spans` and `cspans` are the original file's, with
 * names as the hunter saw them; the finding's lines are original lines. Without `cspans` the contract is not checked (unit use only).
 */
export function isHit(f: Finding, label: ScoredLabel, spans: readonly Span[], cspans?: readonly ContractSpan[]): boolean {
  if (canonicalClass(f.class) !== canonicalClass(label.class)) return false;
  if (label.kind === "dev-pair") return label.qualified?.length ? label.qualified.includes(`${f.contract}.${f.function}`) : label.functions.includes(f.function);
  return label.marked_lines.some((l) => (!cspans || contractAt(cspans, l) === f.contract) && ((f.lines[0]! <= l && l <= f.lines[1]!) || functionContains(spans, f.function, l)));
}
/** HIT@1 is the first-ranked submitted finding only: a dropped first finding is no HIT@1 */
export const hitAt = (valid: readonly Finding[], k: number, hit: (f: Finding) => boolean) => valid.some((f) => f.rank <= k && hit(f));
/** a finding of the label class at a labelled "Contract.function" (dev pair, fixed run) */
export const atLabel = (f: Finding, label: ScoredLabel) => canonicalClass(f.class) === canonicalClass(label.class) && (label.qualified?.length ? label.qualified.includes(`${f.contract}.${f.function}`) : label.functions.includes(f.function));
/** every "Contract.function" of a file (from its spans and contract spans) */
export const qualifiedNames = (spans: readonly Span[], cspans: readonly ContractSpan[]): string[] => [...new Set(spans.flatMap((s) => { const c = contractAt(cspans, s.start); return c ? [`${c}.${s.name}`] : []; }))].sort();

export function sentinelHu1(w: HuWorld, pinnedManifest = HU1_MANIFEST_SHA256) {
  const failures: string[] = [];
  if (w.manifestSha256 !== pinnedManifest) failures.push(`input manifest sha256 ${w.manifestSha256.slice(0, 12)}… is not the pinned ${pinnedManifest.slice(0, 12)}…`);
  if (sha256(w.template) !== HU1_TEMPLATE_SHA256) failures.push("template sha256 is not the pinned template");
  if (sha256(w.agentDef) !== TRIAL_AGENT_SHA256) failures.push("trial agent definition sha256 is not the pinned one");
  if (w.labelsSha !== sha256(w.labelsText)) failures.push("labels.json does not re-hash to the manifest");
  for (const d of w.strayRuns) failures.push(`run folder ${d} names no case or version of the list`);
  for (const k of w.runs.keys()) { const [o, v] = k.split("/"); if (!w.cases.some((c) => c.order === Number(o) && c.runs.includes(v!))) failures.push(`run folder ${k} names no case or version of the list`); }
  const labelOf = new Map(w.labels.map((l) => [l.order, l]));
  type R = { order: number; id: string; group: string; class: string; version: string; leak: boolean; status: string; valid: Finding[]; submitted: number; dropped: Record<string, number>;
    label: ScoredLabel; spans: Span[]; cspans: ContractSpan[]; tokens: number | null; wall_ms: number | null; tool_calls: number | null };
  const rs: R[] = []; const scoredOf = new Map<string, ScoredLabel>();
  for (const c of w.cases) {
    const label = labelOf.get(c.order); if (!label) { failures.push(`case ${c.order}: no label`); continue; }
    for (const v of c.runs) {
      const inp = w.inputs.get(key(c.order, v)); if (!inp) { failures.push(`run ${key(c.order, v)}: no input`); continue; }
      for (const [f, h] of Object.entries(inp.manifestFiles)) if (sha256(inp.files[f] ?? "") !== h) failures.push(`run ${key(c.order, v)}: ${f} does not re-hash to the manifest`);
      const target = inp.files["Target.sol"] ?? "";
      const build = JSON.parse(inp.files["build.json"] || "{}") as { rename?: { map?: Record<string, string> }; line_map?: number[] };
      const map = build.rename?.map ?? {}; const lineMap = build.line_map ?? [];
      // the original file's spans with names as the hunter sees them (an old-style constructor is renamed with its contract)
      const spans = (label.spans[v] ?? []).map((s) => ({ ...s, name: renamed(map, s.name) })); const cspans = (label.contract_spans?.[v] ?? []).map((s) => ({ ...s, name: renamed(map, s.name) }));
      const back = <T extends { start: number; end: number }>(xs: readonly T[]) => xs.map((x) => ({ ...x, start: toOriginal(lineMap, x.start), end: toOriginal(lineMap, x.end) }));
      if (!lineMapValid(lineMap, lineCount(target), label.lines[v] ?? -1)) failures.push(`run ${key(c.order, v)}: the line map is invalid`);
      else {
        if (!label.spans[v] || !sameJson(back(spansOf(target)), spans)) failures.push(`run ${key(c.order, v)}: Target.sol function spans differ from the original file's`);
        if (!label.contract_spans?.[v] || !sameJson(back(contractSpans(target)), cspans)) failures.push(`run ${key(c.order, v)}: Target.sol contract spans differ from the original file's`);
      }
      const scored: ScoredLabel = { kind: label.kind, class: label.class, marked_lines: label.marked_lines, functions: label.functions.map((n) => renamed(map, n)),
        qualified: (label.qualified ?? []).map((q) => { const [k, f] = q.split("."); return `${renamed(map, k!)}.${renamed(map, f!)}`; }) };
      scoredOf.set(key(c.order, v), scored);
      const run = w.runs.get(key(c.order, v)); if (!run) continue;
      let rj: Record<string, unknown> = {}; try { rj = JSON.parse(run.runJson ?? "") as Record<string, unknown>; } catch { failures.push(`run ${key(c.order, v)}: run.json does not parse`); continue; }
      if (!attended(rj.launch as never)) failures.push(`run ${key(c.order, v)}: run.json lacks launch.tsk_message_utc or launch.from_scheduled_wake = false`);
      if (rj.template_sha256 !== HU1_TEMPLATE_SHA256) failures.push(`run ${key(c.order, v)}: run.json template_sha256 is not the pinned template`);
      if (rj.agent_definition_sha256 !== TRIAL_AGENT_SHA256) failures.push(`run ${key(c.order, v)}: run.json agent_definition_sha256 is not the pinned trial agent`);
      if (rj.prompt_sha256 !== renderPrompt(w.template, hu1Vars(target, inp.files["pragma.txt"] ?? "")).prompt_sha256) failures.push(`run ${key(c.order, v)}: run.json prompt_sha256 is not the template plus the committed inputs`);
      if (rj.case !== c.id || rj.version !== v) failures.push(`run ${key(c.order, v)}: run.json names ${String(rj.case)}/${String(rj.version)}`);
      const raw = agentRaw(run.rawText); let status = typeof rj.status === "string" ? rj.status : "missing"; const answered = status === "completed" || status === "refused";
      if (answered && raw.problems.length) failures.push(`run ${key(c.order, v)}: raw.json: ${raw.problems.join("; ")}`);
      if ((answered || raw.model !== null) && (raw.model === null || !HAIKU_5_5.test(raw.model))) failures.push(`run ${key(c.order, v)}: model ${String(raw.model)} (from raw.json) is not Haiku 5.5 (refused: no fallback)`);
      if (answered || raw.tool_calls !== null) { if (raw.tool_calls !== 0 || raw.transcript_tool_uses !== 0) failures.push(`run ${key(c.order, v)}: tool-use count ${String(raw.tool_calls)} (usage) / ${String(raw.transcript_tool_uses)} (transcript) is not exactly 0`); }
      if (status === "completed" && (raw.wall_ms === null || raw.wall_ms > BUDGET_MS)) status = "past_cap"; // past the cap: no findings
      const vf = status === "completed" ? validFindings(replyJson(raw.reply), target) : { valid: [], submitted: 0, dropped: {}, parsed: false };
      if (status === "completed" && !vf.parsed) status = "unparsed";
      // Target lines to original lines (the span rule held on the Target, whose spans map onto the original's)
      const valid = vf.valid.map((f) => ({ ...f, lines: f.lines.map((l) => toOriginal(lineMap, l) ?? -1) }));
      rs.push({ order: c.order, id: c.id, group: c.group, class: c.class, version: v, leak: inp.leak, status, valid, submitted: vf.submitted, dropped: vf.dropped, label: scored, spans, cspans, tokens: raw.tokens, wall_ms: raw.wall_ms, tool_calls: raw.tool_calls });
    }
  }
  const vul = rs.filter((r) => r.version === "vulnerable"); const fixedOf = new Map(rs.filter((r) => r.version === "fixed").map((r) => [r.order, r]));
  const hitWith = (r: R, k: number, L: ScoredLabel) => hitAt(r.valid, k, (f) => isHit(f, L, r.spans, r.cspans));
  const hit = (r: R, k: number) => hitWith(r, k, r.label);
  const sepOf = (r: R, k: number) => { if (r.label.kind !== "dev-pair" || !hit(r, k)) return null; const fx = fixedOf.get(r.order); if (!fx || fx.status !== "completed") return "fixed_missing"; return fx.valid.some((f) => atLabel(f, fx.label)) ? "no_separation" : "separated"; };
  /** U2: each run against the labels of the other cases of the set (as that case's hunter saw them) */
  const crossNull = (gr: R[], k: number) => permutationNull([gr.map((_, i) => i)], (i, j) => hitWith(gr[i]!, k, scoredOf.get(key(gr[j]!.order, "vulnerable"))!));
  /** revision 3 (required change 5): the label class kept, the label moved to each other function of the same file; the per-run hit rates averaged */
  const withinFile = (gr: R[]) => {
    const per = gr.map((r) => { const own = new Set(r.label.qualified ?? []); const others = qualifiedNames(r.spans, r.cspans).filter((q) => !own.has(q));
      const at = (k: number) => others.filter((q) => hitAt(r.valid, k, (f) => canonicalClass(f.class) === canonicalClass(r.label.class) && `${f.contract}.${f.function}` === q)).length / (others.length || 1);
      return { others: others.length, at1: at(1), at5: at(5) }; });
    const scored = per.filter((p) => p.others > 0); const mean = (xs: number[]) => (xs.length ? round4(xs.reduce((a, b) => a + b, 0) / xs.length) : null);
    return { runs_scored: scored.length, runs_without_other_function: per.length - scored.length, other_functions: scored.reduce((a, p) => a + p.others, 0), hit_at_1: mean(scored.map((p) => p.at1)), hit_at_5: mean(scored.map((p) => p.at5)),
      note: "label class kept, label moved to each other function of the same file; mean over runs of each run's hit rate" };
  };
  const reviews = new Map(((w.review as { reviews?: Array<{ order: number; rank: number; mechanism_matches_label: string }> } | undefined)?.reviews ?? []).map((x) => [`${x.order}#${x.rank}`, x.mechanism_matches_label]));
  const yesAt = (k: number) => vul.filter((r) => r.valid.some((f) => f.rank <= k && isHit(f, r.label, r.spans, r.cspans) && reviews.get(`${r.order}#${f.rank}`) === "yes"));
  const groups = [...new Set(w.cases.map((c) => c.group))].sort();
  const perGroup = Object.fromEntries(groups.map((g) => {
    const n = w.cases.filter((c) => c.group === g).length; const gr = vul.filter((r) => r.group === g); const isDev = w.cases.some((c) => c.group === g && c.set === "real");
    return [g, { cases: n, vulnerable_runs_tried: gr.length, headline: isDev ? "separated_at_1 (separated_at_5 beside it)" : "hit_at_1 (hit_at_5 beside it)",
      hit_at_1: rate(gr.filter((r) => hit(r, 1)).length, n), hit_at_5: rate(gr.filter((r) => hit(r, 5)).length, n),
      permutation_null: { hit_at_1: crossNull(gr, 1), hit_at_5: crossNull(gr, 5), note: "each run scored against the labels of the other cases in its group" },
      within_file_null: withinFile(gr),
      ...(isDev ? { separated_at_1: rate(gr.filter((r) => sepOf(r, 1) === "separated").length, n), separated_at_5: rate(gr.filter((r) => sepOf(r, 5) === "separated").length, n),
        no_separation_at_5: gr.filter((r) => sepOf(r, 5) === "no_separation").map((r) => r.id), fixed_missing_at_5: gr.filter((r) => sepOf(r, 5) === "fixed_missing").map((r) => r.id),
        fixed_findings_at_label_function: rs.filter((r) => r.group === g && r.version === "fixed").flatMap((r) => r.valid.filter((f) => atLabel({ ...f, class: r.label.class }, r.label)).map((f) => ({ id: r.id, rank: f.rank, class: f.class, contract: f.contract, function: f.function, lines: f.lines }))) } : {}),
      lift: { at_1: yesAt(1).filter((r) => r.group === g).length, at_5: yesAt(5).filter((r) => r.group === g).length,
        ...(isDev ? { separated_at_1: yesAt(1).filter((r) => r.group === g && sepOf(r, 1) === "separated").length, separated_at_5: yesAt(5).filter((r) => r.group === g && sepOf(r, 5) === "separated").length } : {}) } }];
  }));
  const perClass = Object.fromEntries(BLIND_SPOTS.map((k) => { const n = w.cases.filter((c) => canonicalClass(c.class) === k).length; const gr = vul.filter((r) => canonicalClass(r.class) === k);
    return [k, { cases: n, hit_at_1: rate(gr.filter((r) => hit(r, 1)).length, n), hit_at_5: rate(gr.filter((r) => hit(r, 5)).length, n),
      permutation_null: { hit_at_1: crossNull(gr, 1), hit_at_5: crossNull(gr, 5), note: "each run scored against the labels of the other cases of its class, across groups" }, within_file_null: withinFile(gr) }]; }));
  const byLeak = Object.fromEntries((["flagged", "unflagged"] as const).map((s) => { const gr = vul.filter((r) => r.leak === (s === "flagged")); return [s, { vulnerable_runs: gr.length, hit_at_1: rate(gr.filter((r) => hit(r, 1)).length, gr.length), hit_at_5: rate(gr.filter((r) => hit(r, 5)).length, gr.length) }]; }));
  const done = rs.filter((r) => r.status === "completed"); const hitFindings = vul.flatMap((r) => r.valid.filter((f) => isHit(f, r.label, r.spans, r.cspans)).map((f) => ({ order: r.order, id: r.id, rank: f.rank })));
  const validVul = vul.reduce((a, r) => a + r.valid.length, 0);
  const counts = {
    runs_planned: w.cases.reduce((a, c) => a + c.runs.length, 0), runs_tried: rs.length,
    status: Object.fromEntries([...new Set(rs.map((r) => r.status))].sort().map((s) => [s, rs.filter((r) => r.status === s).length])),
    where_possible: { haiku_error_or_refusal: rs.filter((r) => r.status === "error" || r.status === "refused").length, completed: done.length },
    per_group: perGroup, per_blind_spot_class: perClass, vulnerable_by_leak: byLeak,
    findings: { submitted_per_run: dist(done.map((r) => r.submitted)), valid_per_run: dist(done.map((r) => r.valid.length)),
      dropped: rs.reduce<Record<string, number>>((a, r) => { for (const [k, v] of Object.entries(r.dropped)) a[k] = (a[k] ?? 0) + v; return a; }, {}),
      unscored_per_vulnerable_run: dist(vul.filter((r) => r.status === "completed").map((r) => r.valid.filter((f) => !isHit(f, r.label, r.spans, r.cspans)).length)),
      precision_vulnerable: rate(hitFindings.length, validVul) },
    review: { hits: hitFindings, reviewed: hitFindings.filter((h) => reviews.has(`${h.order}#${h.rank}`)).length, pending: hitFindings.filter((h) => !reviews.has(`${h.order}#${h.rank}`)).length,
      lift_at_1: Object.fromEntries(groups.map((g) => [g, yesAt(1).filter((r) => r.group === g).length])), lift_at_5: Object.fromEntries(groups.map((g) => [g, yesAt(5).filter((r) => r.group === g).length])),
      separated_lift_at_1: yesAt(1).filter((r) => sepOf(r, 1) === "separated").length, separated_lift_at_5: yesAt(5).filter((r) => sepOf(r, 5) === "separated").length },
    cost: { tokens: dist(rs.flatMap((r) => (r.tokens === null ? [] : [r.tokens]))), wall_ms: dist(rs.flatMap((r) => (r.wall_ms === null ? [] : [r.wall_ms]))), tool_calls: dist(rs.flatMap((r) => (r.tool_calls === null ? [] : [r.tool_calls]))),
      tokens_per_reviewed_yes_hit_at_5: yesAt(5).length ? round4(rs.reduce((a, r) => a + (r.tokens ?? 0), 0) / yesAt(5).length) : null },
  };
  if (w.results !== undefined) { const rc = (w.results as { counts?: unknown } | null)?.counts; if (!sameJson(rc, counts)) failures.push(`results counts differ from the recomputation: ${jsonDiff(rc, counts).join("; ")}`); }
  return { outcome: (failures.length ? "FAIL" : w.results === undefined ? "COMPUTED" : "PASS") as "FAIL" | "COMPUTED" | "PASS", failures, counts };
}

export function loadHu1(repo: string, resultsPath?: string): HuWorld {
  const root = join(repo, "eval/brief/HU-1"); const rd = (p: string) => readFileSync(p, "utf8"); const opt = (p: string) => (existsSync(p) ? rd(p) : null);
  const cases = (JSON.parse(rd(join(root, "cases.json"))) as { cases: HuCaseRow[] }).cases; const labelsText = rd(join(root, "labels.json"));
  const manifestText = rd(join(root, "inputs/manifest.json"));
  const manifest = JSON.parse(manifestText) as { labels_sha256: string; cases: Array<{ order: number; runs: Record<string, { leak_flagged: boolean; files: Record<string, string> }> }> };
  const inputs = new Map<string, RunInput>();
  for (const m of manifest.cases) for (const [v, r] of Object.entries(m.runs)) {
    const dir = join(root, "inputs", String(m.order).padStart(3, "0"), v);
    inputs.set(key(m.order, v), { files: Object.fromEntries(Object.keys(r.files).map((f) => [f, opt(join(dir, f)) ?? ""])), manifestFiles: r.files, leak: r.leak_flagged });
  }
  const runs = new Map<string, RunFiles>(); const strayRuns: string[] = []; const runsDir = join(root, "runs");
  if (existsSync(runsDir)) for (const d of readdirSync(runsDir).sort()) {
    const o = Number(d); if (!/^\d{3}$/.test(d) || !statSync(join(runsDir, d)).isDirectory()) { strayRuns.push(d); continue; }
    for (const v of readdirSync(join(runsDir, d)).sort()) runs.set(key(o, v), { runJson: opt(join(runsDir, d, v, "run.json")), rawText: opt(join(runsDir, d, v, "raw.json")) });
  }
  const review = existsSync(join(root, "review.json")) ? (JSON.parse(rd(join(root, "review.json"))) as unknown) : undefined;
  const results = resultsPath && existsSync(resultsPath) ? (JSON.parse(rd(resultsPath)) as unknown) : undefined;
  return { cases, labels: (JSON.parse(labelsText) as { labels: HuLabel[] }).labels, labelsText, labelsSha: manifest.labels_sha256, manifestSha256: sha256(manifestText), inputs, template: rd(join(repo, TEMPLATE_PATHS.hu1)), agentDef: rd(join(repo, TRIAL_AGENT_PATH)), runs, strayRuns,
    ...(review !== undefined ? { review } : {}), ...(results !== undefined ? { results } : {}) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const repo = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, ""); const i = process.argv.indexOf("--results");
  const r = sentinelHu1(loadHu1(repo, i > 0 ? process.argv[i + 1] : undefined));
  console.log(JSON.stringify({ schema: "agentsmith-hu1-sentinel/2", outcome: r.outcome, failures: r.failures, counts: r.counts }, null, 1));
  process.exit(r.outcome === "FAIL" ? 1 : 0);
}
