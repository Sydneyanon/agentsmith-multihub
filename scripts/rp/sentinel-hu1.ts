/**
 * HU-1 Sentinel (eval/brief/HU-1/prereg.md, DRAFT revision 2; Grok b06 #14 U1-U7). Separate code from the hunter; no model, no engine.
 * It recomputes everything from committed files only: cases.json, labels.json (which the hunter never sees), inputs/ (manifest,
 * Target.sol, pragma.txt), the fixed prompt template, runs/<NNN>/<version>/{run.json, findings.json} and Grok's mechanism review
 * (review.json, optional); then compares its counts with the results file. Any mismatch is a FAIL.
 *
 * FAIL when: an input file or labels.json does not re-hash to the manifest; the function spans of a Target.sol differ from those parsed
 * from the original file (U3); the template differs from the pinned sha; a run lacks the attended launch fields, records another
 * template sha, a prompt sha the template plus the committed inputs do not reproduce, or a model other than Haiku 5.5 (U5); or the
 * results file's counts differ. A Haiku error or refusal is not a FAIL: it is counted (the "where possible" answer).
 *
 *   npx tsx scripts/rp/sentinel-hu1.ts [--results eval/brief/HU-1/results.json]
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { canonicalClass } from "../../apps/api/src/library/classes.js";
import type { HuLabel } from "./hu1-inputs.js";
import { hu1Vars, TEMPLATE_PATHS } from "./prompt.js";
import { attended, dist, functionContains, HAIKU_5_5, jsonDiff, lineCount, permutationNull, rate, renderPrompt, round4, sameJson, sha256, type Span, spanRule, spansOf } from "./trial-core.js";

export const HU1_TEMPLATE_SHA256 = "4f3ea0c20c0b670ab5307385ef0340329ab53d299a2ca2e7764bc8ac30d98b63";
export const CLASSES = ["reentrancy", "access-control", "arithmetic", "signature", "initializer", "front-running", "denial-of-service", "time-manipulation", "unchecked-call", "bad-randomness", "business-logic", "other"];
export const BLIND_SPOTS = ["arithmetic", "denial-of-service", "front-running", "time-manipulation"];
export const MAX_FINDINGS = 5; export const REASON_MAX = 400; export const BUDGET_MS = 600_000;

export interface HuCaseRow { id: string; group: string; set: string; class: string; runs: string[]; order: number }
export interface Finding { class: string; contract: string; function: string; lines: number[]; reason: string; rank: number }
export interface RunInput { files: Record<string, string>; manifestFiles: Record<string, string>; leak: boolean }
export interface RunFiles { runJson: string | null; findingsText: string | null }
export interface HuWorld { cases: HuCaseRow[]; labels: HuLabel[]; labelsText: string; labelsSha: string | null; inputs: Map<string, RunInput>; template: string; runs: Map<string, RunFiles>; review?: unknown; results?: unknown }
export const key = (order: number, version: string) => `${order}/${version}`;

/** U1/U3: the findings that count, in rank order (at most 5), and what was dropped and why */
export function validFindings(text: string | null, target: string): { valid: Finding[]; submitted: number; dropped: Record<string, number>; parsed: boolean } {
  const dropped: Record<string, number> = {}; const drop = (r: string) => { dropped[r] = (dropped[r] ?? 0) + 1; };
  const doc = ((): { findings?: unknown } | null => { try { const x = JSON.parse(text ?? "") as unknown; return x && typeof x === "object" ? (x as { findings?: unknown }) : null; } catch { return null; } })();
  if (!doc || !Array.isArray(doc.findings)) return { valid: [], submitted: 0, dropped: {}, parsed: false };
  const all = doc.findings as Array<Record<string, unknown>>; const spans = spansOf(target); const n = lineCount(target); const valid: Finding[] = [];
  all.forEach((f, i) => {
    if (i >= MAX_FINDINGS) { drop("over_cap"); return; }
    if (typeof f.class !== "string" || !CLASSES.includes(f.class)) { drop("class_not_in_list"); return; }
    if (typeof f.function !== "string" || typeof f.contract !== "string") { drop("no_contract_or_function"); return; }
    if (typeof f.reason !== "string" || !f.reason.trim() || f.reason.length > REASON_MAX) { drop("reason_missing_or_long"); return; }
    const lines = Array.isArray(f.lines) ? (f.lines as unknown[]) : [];
    const sr = spanRule(spans, n, f.function, lines as number[]); if (!sr.ok) { drop(sr.reason); return; }
    valid.push({ class: f.class, contract: f.contract, function: f.function, lines: lines as number[], reason: f.reason, rank: i + 1 });
  });
  return { valid, submitted: all.length, dropped, parsed: true };
}
/** U3 HIT rules: a dev pair at the labelled function; a Library entry whose lines include a marked line or whose function contains one */
export function isHit(f: Finding, label: Pick<HuLabel, "kind" | "class" | "functions" | "marked_lines">, spans: readonly Span[]): boolean {
  if (canonicalClass(f.class) !== canonicalClass(label.class)) return false;
  if (label.kind === "dev-pair") return label.functions.includes(f.function);
  return label.marked_lines.some((l) => (f.lines[0]! <= l && l <= f.lines[1]!) || functionContains(spans, f.function, l));
}
/** HIT@1 is the first-ranked submitted finding only: a dropped first finding is no HIT@1 */
export const hitAt = (valid: readonly Finding[], k: number, hit: (f: Finding) => boolean) => valid.some((f) => f.rank <= k && hit(f));
/** a finding of the label class at the labelled function (dev pair, fixed run) */
export const atLabel = (f: Finding, label: Pick<HuLabel, "class" | "functions">) => canonicalClass(f.class) === canonicalClass(label.class) && label.functions.includes(f.function);

export function sentinelHu1(w: HuWorld) {
  const failures: string[] = [];
  if (sha256(w.template) !== HU1_TEMPLATE_SHA256) failures.push("template sha256 is not the pinned template");
  if (w.labelsSha !== sha256(w.labelsText)) failures.push("labels.json does not re-hash to the manifest");
  const labelOf = new Map(w.labels.map((l) => [l.order, l]));
  type R = { order: number; id: string; group: string; class: string; version: string; leak: boolean; status: string; valid: Finding[]; submitted: number; dropped: Record<string, number>; spans: Span[]; tokens: number | null; wall_ms: number | null; tool_calls: number | null };
  const rs: R[] = [];
  for (const c of w.cases) {
    const label = labelOf.get(c.order); if (!label) { failures.push(`case ${c.order}: no label`); continue; }
    for (const v of c.runs) {
      const inp = w.inputs.get(key(c.order, v)); if (!inp) { failures.push(`run ${key(c.order, v)}: no input`); continue; }
      for (const [f, h] of Object.entries(inp.manifestFiles)) if (sha256(inp.files[f] ?? "") !== h) failures.push(`run ${key(c.order, v)}: ${f} does not re-hash to the manifest`);
      const target = inp.files["Target.sol"] ?? ""; const spans = spansOf(target);
      const map = ((JSON.parse(inp.files["build.json"] || "{}") as { rename?: { map?: Record<string, string> } }).rename?.map) ?? {};
      const expected = (label.spans[v] ?? []).map((s) => ({ ...s, name: Object.hasOwn(map, s.name) ? map[s.name]! : s.name })); // an old-style constructor is renamed with its contract
      if (!label.spans[v] || !sameJson(spans, expected)) failures.push(`run ${key(c.order, v)}: Target.sol function spans differ from the original file's`);
      const run = w.runs.get(key(c.order, v)); if (!run) continue;
      let rj: Record<string, unknown> = {}; try { rj = JSON.parse(run.runJson ?? "") as Record<string, unknown>; } catch { failures.push(`run ${key(c.order, v)}: run.json does not parse`); continue; }
      if (!attended(rj.launch as never)) failures.push(`run ${key(c.order, v)}: run.json lacks launch.tsk_message_utc or launch.from_scheduled_wake = false`);
      if (rj.template_sha256 !== HU1_TEMPLATE_SHA256) failures.push(`run ${key(c.order, v)}: run.json template_sha256 is not the pinned template`);
      if (rj.prompt_sha256 !== renderPrompt(w.template, hu1Vars(target, inp.files["pragma.txt"] ?? "")).prompt_sha256) failures.push(`run ${key(c.order, v)}: run.json prompt_sha256 is not the template plus the committed inputs`);
      if (typeof rj.model !== "string" || !HAIKU_5_5.test(rj.model)) failures.push(`run ${key(c.order, v)}: model ${String(rj.model)} is not Haiku 5.5 (refused: no fallback)`);
      if (rj.case !== c.id || rj.version !== v) failures.push(`run ${key(c.order, v)}: run.json names ${String(rj.case)}/${String(rj.version)}`);
      const usage = (rj.usage ?? {}) as Record<string, unknown>; const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : null);
      let status = typeof rj.status === "string" ? rj.status : "missing"; if (status === "completed" && (num(usage.wall_ms) === null || num(usage.wall_ms)! > BUDGET_MS)) status = "past_cap";
      const vf = status === "completed" ? validFindings(run.findingsText, target) : { valid: [], submitted: 0, dropped: {}, parsed: false };
      if (status === "completed" && !vf.parsed) status = "unparsed";
      rs.push({ order: c.order, id: c.id, group: c.group, class: c.class, version: v, leak: inp.leak, status, valid: vf.valid, submitted: vf.submitted, dropped: vf.dropped, spans, tokens: num(usage.tokens), wall_ms: num(usage.wall_ms), tool_calls: num(usage.tool_calls) });
    }
  }
  const vul = rs.filter((r) => r.version === "vulnerable"); const fixedOf = new Map(rs.filter((r) => r.version === "fixed").map((r) => [r.order, r]));
  const hit = (r: R, k: number, label = labelOf.get(r.order)!) => hitAt(r.valid, k, (f) => isHit(f, label, r.spans));
  const sepOf = (r: R, k: number) => { const L = labelOf.get(r.order)!; if (L.kind !== "dev-pair" || !hit(r, k)) return null; const fx = fixedOf.get(r.order); if (!fx || fx.status !== "completed") return "fixed_missing"; return fx.valid.some((f) => atLabel(f, L)) ? "no_separation" : "separated"; };
  const groups = [...new Set(w.cases.map((c) => c.group))].sort();
  const perGroup = Object.fromEntries(groups.map((g) => {
    const n = w.cases.filter((c) => c.group === g).length; const gr = vul.filter((r) => r.group === g); const isDev = w.cases.some((c) => c.group === g && c.set === "real");
    const idx = gr.map((_, i) => i); const nul = (k: number) => permutationNull([idx], (i, j) => hit(gr[i]!, k, labelOf.get(gr[j]!.order)!));
    return [g, { cases: n, vulnerable_runs_tried: gr.length, hit_at_1: rate(gr.filter((r) => hit(r, 1)).length, n), hit_at_5: rate(gr.filter((r) => hit(r, 5)).length, n),
      permutation_null: { hit_at_1: nul(1), hit_at_5: nul(5), note: "each run scored against the labels of the other cases in its group" },
      ...(isDev ? { separated_at_1: rate(gr.filter((r) => sepOf(r, 1) === "separated").length, n), separated_at_5: rate(gr.filter((r) => sepOf(r, 5) === "separated").length, n),
        no_separation_at_5: gr.filter((r) => sepOf(r, 5) === "no_separation").map((r) => r.id), fixed_missing_at_5: gr.filter((r) => sepOf(r, 5) === "fixed_missing").map((r) => r.id),
        fixed_findings_at_label_function: rs.filter((r) => r.group === g && r.version === "fixed").flatMap((r) => r.valid.filter((f) => labelOf.get(r.order)!.functions.includes(f.function)).map((f) => ({ id: r.id, rank: f.rank, class: f.class, function: f.function, lines: f.lines }))) } : {}) }];
  }));
  const perClass = Object.fromEntries(BLIND_SPOTS.map((k) => { const n = w.cases.filter((c) => canonicalClass(c.class) === k).length; const gr = vul.filter((r) => canonicalClass(r.class) === k);
    return [k, { cases: n, hit_at_1: rate(gr.filter((r) => hit(r, 1)).length, n), hit_at_5: rate(gr.filter((r) => hit(r, 5)).length, n) }]; }));
  const byLeak = Object.fromEntries((["flagged", "unflagged"] as const).map((s) => { const gr = vul.filter((r) => r.leak === (s === "flagged")); return [s, { vulnerable_runs: gr.length, hit_at_1: rate(gr.filter((r) => hit(r, 1)).length, gr.length), hit_at_5: rate(gr.filter((r) => hit(r, 5)).length, gr.length) }]; }));
  const done = rs.filter((r) => r.status === "completed"); const hitFindings = vul.flatMap((r) => r.valid.filter((f) => isHit(f, labelOf.get(r.order)!, r.spans)).map((f) => ({ order: r.order, id: r.id, rank: f.rank })));
  const validVul = vul.reduce((a, r) => a + r.valid.length, 0);
  // Grok's mechanism review of every HIT (lift = reviewed-yes)
  const reviews = new Map(((w.review as { reviews?: Array<{ order: number; rank: number; mechanism_matches_label: string }> } | undefined)?.reviews ?? []).map((x) => [`${x.order}#${x.rank}`, x.mechanism_matches_label]));
  const yesAt = (k: number) => vul.filter((r) => r.valid.some((f) => f.rank <= k && isHit(f, labelOf.get(r.order)!, r.spans) && reviews.get(`${r.order}#${f.rank}`) === "yes"));
  const counts = {
    runs_planned: w.cases.reduce((a, c) => a + c.runs.length, 0), runs_tried: rs.length,
    status: Object.fromEntries([...new Set(rs.map((r) => r.status))].sort().map((s) => [s, rs.filter((r) => r.status === s).length])),
    where_possible: { haiku_error_or_refusal: rs.filter((r) => r.status === "error" || r.status === "refused").length, completed: done.length },
    per_group: perGroup, per_blind_spot_class: perClass, vulnerable_by_leak: byLeak,
    findings: { submitted_per_run: dist(done.map((r) => r.submitted)), valid_per_run: dist(done.map((r) => r.valid.length)),
      dropped: rs.reduce<Record<string, number>>((a, r) => { for (const [k, v] of Object.entries(r.dropped)) a[k] = (a[k] ?? 0) + v; return a; }, {}),
      unscored_per_vulnerable_run: dist(vul.filter((r) => r.status === "completed").map((r) => r.valid.filter((f) => !isHit(f, labelOf.get(r.order)!, r.spans)).length)),
      precision_vulnerable: rate(hitFindings.length, validVul) },
    review: { hits: hitFindings, reviewed: hitFindings.filter((h) => reviews.has(`${h.order}#${h.rank}`)).length, pending: hitFindings.filter((h) => !reviews.has(`${h.order}#${h.rank}`)).length,
      lift_at_1: Object.fromEntries(groups.map((g) => [g, yesAt(1).filter((r) => r.group === g).length])), lift_at_5: Object.fromEntries(groups.map((g) => [g, yesAt(5).filter((r) => r.group === g).length])),
      separated_lift_at_5: yesAt(5).filter((r) => sepOf(r, 5) === "separated").length },
    cost: { tokens: dist(rs.flatMap((r) => (r.tokens === null ? [] : [r.tokens]))), wall_ms: dist(rs.flatMap((r) => (r.wall_ms === null ? [] : [r.wall_ms]))), tool_calls: dist(rs.flatMap((r) => (r.tool_calls === null ? [] : [r.tool_calls]))),
      tokens_per_reviewed_yes_hit_at_5: yesAt(5).length ? round4(rs.reduce((a, r) => a + (r.tokens ?? 0), 0) / yesAt(5).length) : null },
  };
  if (w.results !== undefined) { const rc = (w.results as { counts?: unknown } | null)?.counts; if (!sameJson(rc, counts)) failures.push(`results counts differ from the recomputation: ${jsonDiff(rc, counts).join("; ")}`); }
  return { outcome: (failures.length ? "FAIL" : w.results === undefined ? "COMPUTED" : "PASS") as "FAIL" | "COMPUTED" | "PASS", failures, counts };
}

export function loadHu1(repo: string, resultsPath?: string): HuWorld {
  const root = join(repo, "eval/brief/HU-1"); const rd = (p: string) => readFileSync(p, "utf8"); const opt = (p: string) => (existsSync(p) ? rd(p) : null);
  const cases = (JSON.parse(rd(join(root, "cases.json"))) as { cases: HuCaseRow[] }).cases; const labelsText = rd(join(root, "labels.json"));
  const manifest = JSON.parse(rd(join(root, "inputs/manifest.json"))) as { labels_sha256: string; cases: Array<{ order: number; runs: Record<string, { leak_flagged: boolean; files: Record<string, string> }> }> };
  const inputs = new Map<string, RunInput>();
  for (const m of manifest.cases) for (const [v, r] of Object.entries(m.runs)) {
    const dir = join(root, "inputs", String(m.order).padStart(3, "0"), v);
    inputs.set(key(m.order, v), { files: Object.fromEntries(Object.keys(r.files).map((f) => [f, opt(join(dir, f)) ?? ""])), manifestFiles: r.files, leak: r.leak_flagged });
  }
  const runs = new Map<string, RunFiles>(); const runsDir = join(root, "runs");
  if (existsSync(runsDir)) for (const d of readdirSync(runsDir)) { const o = Number(d); if (!Number.isInteger(o)) continue; for (const v of readdirSync(join(runsDir, d))) runs.set(key(o, v), { runJson: opt(join(runsDir, d, v, "run.json")), findingsText: opt(join(runsDir, d, v, "findings.json")) }); }
  const review = existsSync(join(root, "review.json")) ? (JSON.parse(rd(join(root, "review.json"))) as unknown) : undefined;
  const results = resultsPath && existsSync(resultsPath) ? (JSON.parse(rd(resultsPath)) as unknown) : undefined;
  return { cases, labels: (JSON.parse(labelsText) as { labels: HuLabel[] }).labels, labelsText, labelsSha: manifest.labels_sha256, inputs, template: rd(join(repo, TEMPLATE_PATHS.hu1)), runs,
    ...(review !== undefined ? { review } : {}), ...(results !== undefined ? { results } : {}) };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const repo = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, ""); const i = process.argv.indexOf("--results");
  const r = sentinelHu1(loadHu1(repo, i > 0 ? process.argv[i + 1] : undefined));
  console.log(JSON.stringify({ schema: "agentsmith-hu1-sentinel/1", outcome: r.outcome, failures: r.failures, counts: r.counts }, null, 1));
  process.exit(r.outcome === "FAIL" ? 1 : 0);
}
