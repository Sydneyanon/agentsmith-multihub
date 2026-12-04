/**
 * Frozen grader for loop experiment LX-0002 (Brain strategy candidate brain-select/slither-compile/c1). Its sha256 is in
 * eval/loop/experiments/LX-0002-brain-select-slither/prereg.json.
 *
 * Part A (primary, static learning): experience = the Slither outcomes of the DEVELOPMENT half of the overnight run-5 records (half by
 * the first hex digit of sha256(entry id), 0-7 dev, 8-f unseen; the Stage 3 split). The policy learns from those records only and
 * decides for every UNSEEN-half contract; graded against what Slither actually did there.
 *
 * Part B (replication, online learning, fresh outcomes): the SolidiFI buggy contracts (all seven folders, files in a fixed order) are run
 * through the sandboxed Slither runner now. The policy starts from the Part A experience and, in that order, learns only from runs it
 * chose to make (an abstention teaches it nothing; that is what an abstaining Brain would see).
 *
 *   npx tsx eval/loop/grade-selection.ts <run5-all.json> <flat-index.json> <slither-outcomes.json>
 * (slither-outcomes.json is written by eval/loop/run-solidifi-slither.ts; its file list and order are fixed there.)
 */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { baselineDecision, decideSlither, learn, pragmaFamily, gradeSelection, type SlitherExperience, type SelectionDecision } from "../../apps/api/src/brain/loop/selection-learning.js";

export type Truth = "ran" | "compile_failed" | "other";
export const half = (entry: string): "dev" | "unseen" => (parseInt(createHash("sha256").update(entry).digest("hex")[0]!, 16) <= 7 ? "dev" : "unseen");
/** run-5 slither cell -> truth. Only `compile_failed` counts as a wasted run; every other failure is `other` and is excluded. */
export function run5Truth(s: { state: string; reason?: string | null }): Truth {
  if (s.state === "ran") return "ran";
  return s.state === "abstained" && s.reason === "compile_failed" ? "compile_failed" : "other";
}
export const runnerTruth = (r: { ok: boolean; code?: string }): Truth => (r.ok ? "ran" : r.code === "compile_failed" ? "compile_failed" : "other");

export function partA(run5: Record<string, { entry: string; slither: { state: string; reason?: string | null } }>, sources: Map<string, string>) {
  const dev: SlitherExperience[] = []; const unseen: Array<{ id: string; truth: Truth; source: string }> = [];
  for (const [id, r] of Object.entries(run5)) {
    const src = sources.get(id); if (src === undefined) continue;
    const truth = run5Truth(r.slither);
    if (half(r.entry) === "dev") dev.push({ id, family: pragmaFamily(src), outcome: truth });
    else unseen.push({ id, truth, source: src });
  }
  const table = learn(dev);
  const rows = unseen.map((u) => ({ id: u.id, truth: u.truth, candidate: decideSlither(table, u.source), baseline: baselineDecision(u.source) }));
  return { experience: dev, table, rows, grade: gradeSelection(rows) };
}

export function partB(start: readonly SlitherExperience[], files: ReadonlyArray<{ id: string; source: string; truth: Truth }>) {
  const exp = [...start]; const rows: Array<{ id: string; truth: Truth; candidate: SelectionDecision }> = [];
  for (const f of files) {
    const d = decideSlither(learn(exp), f.source); rows.push({ id: f.id, truth: f.truth, candidate: d });
    if (d.decision === "select") exp.push({ id: f.id, family: d.family, outcome: f.truth }); // it ran, so it learned
  }
  return { rows, grade: gradeSelection(rows), learned_records: exp.length - start.length };
}

export function decideLX0002(a: ReturnType<typeof gradeSelection>, b: ReturnType<typeof gradeSelection>): "pass" | "fail" | "insufficient" {
  if (a.verdict === "insufficient") return "insufficient";
  if (a.verdict === "fail" || b.verdict === "fail") return "fail";
  return b.verdict === "pass" ? "pass" : "insufficient";
}

if (process.argv[1]?.endsWith("grade-selection.ts")) {
  const [run5Path, flatPath, outPath] = process.argv.slice(2);
  if (!run5Path || !flatPath || !outPath) { console.error("usage: grade-selection.ts <run5-all.json> <flat-index.json> <slither-outcomes.json>"); process.exit(2); }
  const run5 = JSON.parse(readFileSync(run5Path, "utf8"));
  const flat = JSON.parse(readFileSync(flatPath, "utf8")) as Array<{ entry: string; target: string; path: string; sha256: string }>;
  const sources = new Map<string, string>();
  for (const f of flat) { const t = readFileSync(f.path, "utf8"); if (createHash("sha256").update(t).digest("hex") === f.sha256) sources.set(`${f.entry}/${f.target}`, t); }
  const a = partA(run5, sources);
  const outs = JSON.parse(readFileSync(outPath, "utf8")) as { files: Array<{ id: string; path: string; sha256: string; ok: boolean; code?: string }> };
  const files = outs.files.map((o) => { const t = readFileSync(o.path, "utf8"); if (createHash("sha256").update(t).digest("hex") !== o.sha256) throw new Error(`hash changed: ${o.id}`); return { id: o.id, source: t, truth: runnerTruth(o) }; });
  const b = partB(a.experience, files);
  // §6 learning effect: the same policy with NO experience (empty table), on the same contracts, in the same order.
  const a0 = gradeSelection(a.rows.map((r) => ({ id: r.id, truth: r.truth, candidate: decideSlither(learn([]), sources.get(r.id)!) })));
  const b0 = partB([], files).grade;
  const learning_effect = { part_a: { no_experience_avoided: a0.metrics.wasted_runs_avoided, learned_avoided: a.grade.metrics.wasted_runs_avoided },
    part_b_from_empty: { avoided: b0.metrics.wasted_runs_avoided, lost: b0.metrics.successful_runs_lost }, part_b_with_part_a_experience: { avoided: b.grade.metrics.wasted_runs_avoided, lost: b.grade.metrics.successful_runs_lost } };
  const fam = (rows: Array<{ candidate: SelectionDecision; truth: Truth }>) => { const m: Record<string, Record<string, number>> = {}; for (const r of rows) { const k = r.candidate.family; (m[k] ??= {}); const kk = `${r.candidate.decision}:${r.truth}`; m[k][kk] = (m[k][kk] ?? 0) + 1; } return m; };
  process.stdout.write(JSON.stringify({ experiment: "LX-0002", verdict: decideLX0002(a.grade, b.grade), learning_effect,
    part_a: { experience_records: a.experience.length, learned_table: Object.fromEntries(Object.entries(a.table).map(([k, v]) => [k, { runs: v.runs, failed: v.failed }])), ...a.grade, by_family: fam(a.rows),
      decisions: a.rows.map((r) => ({ id: r.id, truth: r.truth, decision: r.candidate.decision, family: r.candidate.family, reason: r.candidate.reason, evidence: r.candidate.evidence.slice(0, 5) })) },
    part_b: { ...b.grade, learned_records: b.learned_records, by_family: fam(b.rows), decisions: b.rows.map((r) => ({ id: r.id, truth: r.truth, decision: r.candidate.decision, family: r.candidate.family, reason: r.candidate.reason })) } }, null, 1) + "\n");
}
