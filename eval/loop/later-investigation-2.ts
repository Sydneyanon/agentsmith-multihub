/**
 * Demonstration D-0002 (measured, not a graded experiment): a LATER investigation after LX-0004, LX-0005 and LX-0006. The planner plans every
 * library version three times:
 *   - M0, no memory (today's Brain);
 *   - M1, the memory D-0001 used (EXP-0001, EXP-0002);
 *   - M2, all loop memory now (eval/loop/memory), including the lessons from the failed experiments.
 * The library versions and their Slither truth are exactly D-0001's (its result.json rows, sha256-checked against the files), so the only
 * thing that differs between M1 and M2 is what the loop learned since. Nothing is run against a live target; Slither is not re-run.
 *
 *   npx tsx eval/loop/later-investigation-2.ts <library entries dir>
 */
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { planInvestigation, type Plan } from "../../apps/api/src/brain/loop/planner.js";
import { loadMemory } from "./later-investigation.js";

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

if (process.argv[1]?.endsWith("later-investigation-2.ts")) {
  const entries = process.argv[2]; if (!entries) { console.error("usage: later-investigation-2.ts <library entries dir>"); process.exit(2); }
  const d1 = JSON.parse(readFileSync("eval/loop/experiments/D-0001-later-investigation/result.json", "utf8")) as { rows: Array<{ id: string; sha256: string; truth: string }> };
  const all = loadMemory(); const m1 = all.filter((m) => m.id === "EXP-0001" || m.id === "EXP-0002");
  const slither = (p: Plan) => p.steps.find((s) => s.engine === "slither")!.action;
  const rows = d1.rows.map((r) => {
    const buf = readFileSync(join(entries, r.id)); if (sha(buf) !== r.sha256) throw new Error(`${r.id}: content changed since D-0001`);
    const f = { path: r.id, text: buf.toString("utf8") };
    const p0 = planInvestigation(f, []), p1 = planInvestigation(f, m1), p2 = planInvestigation(f, all);
    const lead = (p: Plan) => p.shadow_leads.map((l) => `${l.candidate}@${l.line}`);
    return { id: r.id, entry_class: r.id.split("/")[0], truth: r.truth,
      M0: { slither: slither(p0) }, M1: { slither: slither(p1), leads: lead(p1), retrieved: p1.retrieved },
      M2: { slither: slither(p2), leads: lead(p2), retrieved: p2.retrieved, avoided: p2.avoided, steps: p2.steps.filter((s) => s.engine !== "structural").map((s) => ({ engine: s.engine, action: s.action, cites: s.cites })) } };
  });
  const n = (p: (r: (typeof rows)[number]) => boolean) => rows.filter(p).length;
  const ws = (k: "M0" | "M1" | "M2") => ({ wasted: n((r) => r.truth === "compile_failed" && r[k].slither === "run"), good_lost: n((r) => r.truth === "ran" && r[k].slither === "skip") });
  process.stdout.write(JSON.stringify({ demonstration: "D-0002", kind: "measured demonstration, not a graded experiment", memory_M1: m1.map((m) => m.id), memory_M2: all.map((m) => m.id),
    versions: rows.length, compile_failures: n((r) => r.truth === "compile_failed"), successful_runs: n((r) => r.truth === "ran"),
    slither: { M0: ws("M0"), M1: ws("M1"), M2: ws("M2") },
    shadow_leads: { M1: rows.reduce((s, r) => s + r.M1.leads.length, 0), M2: rows.reduce((s, r) => s + r.M2.leads.length, 0),
      M1_versions: n((r) => r.M1.leads.length > 0), M2_versions: n((r) => r.M2.leads.length > 0) },
    plans_changed_M1_to_M2: n((r) => r.M1.slither !== r.M2.slither || r.M1.leads.join() !== r.M2.leads.join()),
    plans_citing_a_failed_lesson: n((r) => r.M2.avoided.length > 0),
    rows }, null, 1) + "\n");
}
