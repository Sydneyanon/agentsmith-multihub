/**
 * Writes the loop memory records from graded results (eval/loop/memory/*.json). Run after an experiment is graded; the records are
 * what a later investigation retrieves (apps/api/src/brain/loop/planner.ts). Deterministic: same inputs (and time), same bytes.
 *   npx tsx eval/loop/write-memory.ts <run5-all.json> <flat-index.json> <slither-outcomes.json> <LX-0002 result.json> [recorded_at, default now]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { partA, runnerTruth } from "./grade-selection.js";
import { pragmaFamily, type SlitherExperience } from "../../apps/api/src/brain/loop/selection-learning.js";

const [run5Path, flatPath, outPath, resultPath, at = new Date().toISOString().replace(/\.\d+Z$/, "Z")] = process.argv.slice(2);
if (!run5Path || !flatPath || !outPath || !resultPath) { console.error("usage: write-memory.ts <run5> <flat-index> <outcomes> <LX-0002 result>"); process.exit(2); }
const flat = JSON.parse(readFileSync(flatPath, "utf8")) as Array<{ entry: string; target: string; path: string; sha256: string }>;
const sources = new Map<string, string>();
for (const f of flat) { const t = readFileSync(f.path, "utf8"); if (createHash("sha256").update(t).digest("hex") === f.sha256) sources.set(`${f.entry}/${f.target}`, t); }
const a = partA(JSON.parse(readFileSync(run5Path, "utf8")), sources);
const result = JSON.parse(readFileSync(resultPath, "utf8")) as { part_b: { decisions: Array<{ id: string; decision: string; family: string; truth: string }> } };
// part B: only the runs the policy chose to make are experience (an abstention observed nothing)
const outs = new Map((JSON.parse(readFileSync(outPath, "utf8")) as { files: Array<{ id: string; ok: boolean; code?: string }> }).files.map((o) => [o.id, o]));
const partB: SlitherExperience[] = result.part_b.decisions.filter((d) => d.decision === "select").map((d) => ({ id: d.id, family: d.family, outcome: runnerTruth(outs.get(d.id)!) }));
const records = [...a.experience.filter((x) => x.outcome !== "other"), ...partB];
writeFileSync("eval/loop/memory/EXP-0002-slither-compile-experience.json", JSON.stringify({ id: "EXP-0002", kind: "slither-compile-experience", recorded_at: at, source: "LX-0002",
  summary: `${records.length} Slither outcomes keyed by pragma family (run-5 development half + LX-0002 part B runs the policy chose to make). LX-0002 FAILED its registered rule (part A avoided 35 of 110 wasted runs; the 0.8 family is too coarse); not approved. A planner may use it only as a labelled recommendation.`,
  records }, null, 1) + "\n");
writeFileSync("eval/loop/memory/EXP-0001-structural-time-lesson.json", JSON.stringify({ id: "EXP-0001", kind: "lesson", recorded_at: at, source: "LX-0001",
  summary: "The active structural analyzer has no time-manipulation rule (0 findings on 50 SolidiFI pairs). Candidate structural-time/c1 passed LX-0001 on injected bugs (50/50 pairs, 0 alarms on originals, precision 1.0); Sentinel: confirmed-with-limits (a text search would also pass this benchmark). Awaiting the owner.",
  lesson: { blind_spot: "the active structural analyzer has no time-manipulation (SWC-116) rule", candidate: "structural-time/c1", candidate_state: "passed LX-0001, Sentinel confirmed-with-limits, awaiting the owner's approval",
    claim_limit: "evidence only on injected exact-time and % timestamp patterns; not shown on real-world code or to beat a text search" } }, null, 1) + "\n");
console.log(`[loop] memory: EXP-0001, EXP-0002 (${records.length} records)`);
