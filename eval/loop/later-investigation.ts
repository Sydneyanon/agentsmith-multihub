/**
 * A LATER investigation that uses loop memory (demonstration D-0001; measured, not a graded experiment). The planner plans every
 * library version twice: with the loop memory (eval/loop/memory) and without it (today's Brain). It then runs Slither in the sandbox on
 * every version anyway, only to measure what each plan would have wasted or lost. Versions whose text is in the LX-0002 material
 * (run-5 or SolidiFI) are left out. Writes its JSON to stdout; Slither outcomes are cached in <cache.json> (resumable).
 *
 *   npx tsx eval/loop/later-investigation.ts <library entries dir> <run5 flat-index.json> <solidifi-slither.json> <cache.json>
 */
import { existsSync, readFileSync, readdirSync, writeFileSync, renameSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { planInvestigation, type MemoryRecord } from "../../apps/api/src/brain/loop/planner.js";

export const MEMORY_DIR = "eval/loop/memory";
export const loadMemory = (dir = MEMORY_DIR): MemoryRecord[] => readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as MemoryRecord);
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

if (process.argv[1]?.endsWith("later-investigation.ts")) {
  const [entries, flatIndex, solidifi, cachePath] = process.argv.slice(2);
  if (!entries || !flatIndex || !solidifi || !cachePath) { console.error("usage: later-investigation.ts <entries> <flat-index.json> <solidifi-slither.json> <cache.json>"); process.exit(2); }
  const used = new Set<string>([...(JSON.parse(readFileSync(flatIndex, "utf8")) as Array<{ sha256: string }>).map((f) => f.sha256),
    ...(JSON.parse(readFileSync(solidifi, "utf8")) as { files: Array<{ sha256: string }> }).files.map((f) => f.sha256)]);
  const files: Array<{ id: string; text: string; buf: Buffer; sha: string }> = [];
  for (const e of readdirSync(entries).sort()) for (const f of readdirSync(join(entries, e)).filter((x) => x.endsWith(".sol")).sort()) {
    const buf = readFileSync(join(entries, e, f)); const s = sha(buf); if (used.has(s) || files.some((x) => x.sha === s)) continue;
    files.push({ id: `${e}/${f}`, text: buf.toString("utf8"), buf, sha: s });
  }
  const memory = loadMemory();
  await import("../../apps/api/src/engine/tools/tool-host/register.js");
  const { verifyToolsImage } = await import("../../apps/api/src/engine/tools/tools-image.js");
  const { slitherRawRunner } = await import("../../scripts/brain-cycle/cells.js");
  const image = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image"));
  if (!image.ok) { console.error(`[loop] tools image not verified: ${image.reason}`); process.exit(1); }
  const run = slitherRawRunner(image);
  const cache: Record<string, { ok: boolean; code?: string }> = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, "utf8")) : {};
  const rows = [];
  for (const f of files) {
    const withMem = planInvestigation({ path: f.id, text: f.text }, memory); const without = planInvestigation({ path: f.id, text: f.text }, []);
    if (!cache[f.sha]) {
      const r = await run([{ path: f.id.split("/").pop()!, content: f.buf }]);
      if (!r.ok && r.code === "tool_unavailable") { console.error("[loop] tool host unavailable: stopping"); process.exit(1); }
      cache[f.sha] = r.ok ? { ok: true } : { ok: false, code: r.code };
      writeFileSync(`${cachePath}.tmp`, JSON.stringify(cache)); renameSync(`${cachePath}.tmp`, cachePath);
      console.error(`[loop] ${f.id} ${r.ok ? "ran" : r.code}`);
    }
    const truth = cache[f.sha]!.ok ? "ran" : cache[f.sha]!.code === "compile_failed" ? "compile_failed" : "other";
    const sk = (p: typeof withMem) => p.steps.find((s) => s.engine === "slither")!.action === "skip";
    rows.push({ id: f.id, sha256: f.sha, truth, with_memory: { slither: sk(withMem) ? "skip" : "run", retrieved: withMem.retrieved, shadow_leads: withMem.shadow_leads.length, cites: withMem.steps.flatMap((s) => s.cites) },
      without_memory: { slither: sk(without) ? "skip" : "run", retrieved: without.retrieved } });
  }
  const n = (p: (r: (typeof rows)[number]) => boolean) => rows.filter(p).length;
  process.stdout.write(JSON.stringify({ demonstration: "D-0001", kind: "measured demonstration, not a graded experiment", memory: memory.map((m) => m.id), versions: rows.length,
    summary: { compile_failures: n((r) => r.truth === "compile_failed"), successful_runs: n((r) => r.truth === "ran"),
      wasted_runs_without_memory: n((r) => r.truth === "compile_failed" && r.without_memory.slither === "run"), wasted_runs_with_memory: n((r) => r.truth === "compile_failed" && r.with_memory.slither === "run"),
      good_runs_lost_with_memory: n((r) => r.truth === "ran" && r.with_memory.slither === "skip"), plans_that_retrieved_memory: n((r) => r.with_memory.retrieved.length > 0),
      plans_changed_by_memory: n((r) => r.with_memory.slither !== r.without_memory.slither || r.with_memory.shadow_leads > 0), shadow_time_leads: rows.reduce((s, r) => s + r.with_memory.shadow_leads, 0),
      versions_with_shadow_leads: n((r) => r.with_memory.shadow_leads > 0) }, rows }, null, 1) + "\n");
}
