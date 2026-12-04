/**
 * LX-0004 grader: does a LEARNED selection policy beat the simple FIXED compiler-availability rule at deciding when to skip Slither?
 * Graded once on DAppSCAN unseen-half files (reserved in eval/exposure.json). Slither runs only through the sandboxed runner on the verified
 * tools image, and only to establish what each policy would have wasted or lost. Outcomes are cached (resumable); a `tool_unavailable` stops
 * the run (amendment A1 of LX-0002: an infrastructure failure is not an outcome).
 *
 *   npx tsx eval/loop/grade-compiler-rule.ts <dappscan root> <cache.json> [dev <n>]
 *
 * The optional `dev <n>` runs the same code on the first n development-half files: a smoke test of the harness, never the graded run.
 *
 * Material: the source file named by every DAppSCAN label file whose DApp folder is in the unseen half (sha256(raw UTF-8 folder name)[0] in
 * 8-f), kept once per distinct content, and only when it is self-contained (no `import` line), so that a compile failure is about the
 * compiler and not a missing dependency. Ordered by sha256 of the content; the first MAX_FILES are graded.
 *
 * Policies (each decides skip or run from the source text alone):
 *   B   baseline: run Slither on every file;
 *   R0  fixed rule: skip when no pinned solc satisfies the pragma (the rule the LX-0002 Sentinel review proposed; no learning);
 *   L1  learned: the frozen LX-0002 policy (brain-select/slither-compile/c1) over the stored experience EXP-0002;
 *   L2  learned refinement: R0, then L1 for the files R0 would run (fixed rule plus learned table).
 * The pinned solc set is the one in the verified image the run uses; its versions are recorded.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { selectSolc } from "../../apps/api/src/engine/tools/solc-select.js";
import { decideSlither, learn, type SlitherExperience } from "../../apps/api/src/brain/loop/selection-learning.js";
import { dappHalf } from "./grade-dappscan.js";

export const MAX_FILES = 200;
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const walk = (d: string): string[] => readdirSync(d).sort().flatMap((e) => { const p = join(d, e); return statSync(p).isDirectory() ? walk(p) : e.endsWith(".json") ? [p] : []; });

export function material(root: string, half: "dev" | "unseen" = "unseen", max = MAX_FILES): Array<{ path: string; sha256: string; buf: Buffer }> {
  const L = join(root, "DAppSCAN-source", "SWCsource"); const out = new Map<string, { path: string; sha256: string; buf: Buffer }>();
  for (const dapp of readdirSync(L).filter((d) => dappHalf(d) === half).sort()) for (const lf of walk(join(L, dapp))) {
    const p = (JSON.parse(readFileSync(lf, "utf8")) as { filePath: string }).filePath; const src = join(root, p);
    if (!existsSync(src)) continue;
    const buf = readFileSync(src); const h = sha(buf); if (out.has(h)) continue;
    if (/^\s*import\b/m.test(buf.toString("utf8"))) continue;
    out.set(h, { path: p, sha256: h, buf });
  }
  return [...out.values()].sort((a, b) => a.sha256.localeCompare(b.sha256)).slice(0, max);
}

export type Policy = "B" | "R0" | "L1" | "L2";
export function decide(text: string, pinned: readonly string[], experience: readonly SlitherExperience[]): Record<Policy, "run" | "skip"> {
  const r0 = selectSolc(text, pinned).ok ? "run" : "skip";
  const l1 = decideSlither(learn(experience), text).decision === "abstain" ? "skip" : "run";
  return { B: "run", R0: r0, L1: l1, L2: r0 === "skip" || l1 === "skip" ? "skip" : "run" };
}

export function grade(rows: ReadonlyArray<{ truth: "ran" | "compile_failed" | "other"; d: Record<Policy, "run" | "skip"> }>) {
  const wasted = rows.filter((r) => r.truth === "compile_failed").length; const good = rows.filter((r) => r.truth === "ran").length;
  const per = (p: Policy) => ({ avoided: rows.filter((r) => r.truth === "compile_failed" && r.d[p] === "skip").length, lost: rows.filter((r) => r.truth === "ran" && r.d[p] === "skip").length,
    skipped: rows.filter((r) => r.d[p] === "skip").length });
  const R0 = per("R0"), L1 = per("L1"), L2 = per("L2");
  const sufficient = wasted >= 20 && good >= 20;
  // registered rule (prereg §6): a learned policy beats R0 when it avoids clearly more waste without losing clearly more good runs
  const beats = (x: ReturnType<typeof per>) => x.avoided - R0.avoided >= Math.max(3, Math.ceil(0.1 * wasted)) && x.lost - R0.lost <= Math.max(1, Math.floor(0.02 * good));
  return { files: rows.length, wasted, good, other: rows.length - wasted - good, B: per("B"), R0, L1, L2,
    verdict: !sufficient ? "insufficient" : beats(L2) || beats(L1) ? "pass" : "fail", L1_beats_R0: sufficient && beats(L1), L2_beats_R0: sufficient && beats(L2) };
}

if (process.argv[1]?.endsWith("grade-compiler-rule.ts")) {
  const [root, cachePath] = process.argv.slice(2);
  if (!root || !cachePath) { console.error("usage: grade-compiler-rule.ts <dappscan root> <cache.json>"); process.exit(2); }
  await import("../../apps/api/src/engine/tools/tool-host/register.js");
  const { verifyToolsImage } = await import("../../apps/api/src/engine/tools/tools-image.js");
  const { slitherRawRunner } = await import("../../scripts/brain-cycle/cells.js");
  const image = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image"));
  if (!image.ok) { console.error(`[loop] tools image not verified: ${image.reason}`); process.exit(1); }
  const pinned = [...image.solc.keys()].sort();
  const experience = (JSON.parse(readFileSync("eval/loop/memory/EXP-0002-slither-compile-experience.json", "utf8")) as { records: SlitherExperience[] }).records;
  const run = slitherRawRunner(image);
  const cache: Record<string, { ok: boolean; code?: string }> = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, "utf8")) : {};
  const smoke = process.argv[4] === "dev"; const files = smoke ? material(root, "dev", Number(process.argv[5] ?? 10)) : material(root); const rows = [];
  for (const f of files) {
    if (!cache[f.sha256]) {
      const r = await run([{ path: f.path.split("/").pop()!, content: f.buf }]);
      if (!r.ok && r.code === "tool_unavailable") { console.error("[loop] tool host unavailable: stopping"); process.exit(1); }
      cache[f.sha256] = r.ok ? { ok: true } : { ok: false, code: r.code };
      writeFileSync(`${cachePath}.tmp`, JSON.stringify(cache)); renameSync(`${cachePath}.tmp`, cachePath);
      console.error(`[loop] ${f.sha256.slice(0, 12)} ${r.ok ? "ran" : r.code}`);
    }
    const c = cache[f.sha256]!; const truth = c.ok ? "ran" as const : c.code === "compile_failed" ? "compile_failed" as const : "other" as const;
    rows.push({ path: f.path, sha256: f.sha256, truth, code: c.code ?? null, d: decide(f.buf.toString("utf8"), pinned, experience) });
  }
  process.stdout.write(JSON.stringify({ experiment: smoke ? "LX-0004 harness smoke test (development half, not graded)" : "LX-0004", grader: "eval/loop/grade-compiler-rule.ts", pinned_solc: pinned, experience: "EXP-0002", experience_records: experience.length,
    result: grade(rows), rows }, null, 1) + "\n");
}
