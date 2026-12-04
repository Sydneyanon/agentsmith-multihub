/**
 * LX-0002 part B input: runs the existing sandboxed Slither runner (slitherRawRunner, verified tools image only) on every SolidiFI buggy
 * contract, in a fixed order (folders sorted by name, then buggy_1 .. buggy_50), and records only { id, path, sha256, ok, code }.
 * Never reads the bug logs or the benchmark's published results. Resumable: outcomes already in the output file are kept, not re-run.
 *
 *   npx tsx eval/loop/run-solidifi-slither.ts <SolidiFI checkout> <out.json>
 */
import { existsSync, readFileSync, readdirSync, writeFileSync, renameSync } from "node:fs";
import { createHash } from "node:crypto";
import { homedir } from "node:os";
import { join } from "node:path";
import { verifyToolsImage } from "../../apps/api/src/engine/tools/tools-image.js";
import { slitherRawRunner } from "../../scripts/brain-cycle/cells.js";

export function solidifiOrder(root: string): Array<{ id: string; path: string }> {
  const base = join(root, "buggy_contracts");
  return readdirSync(base).filter((d) => !d.startsWith(".")).sort().flatMap((d) =>
    Array.from({ length: 50 }, (_x, k) => ({ id: `solidifi/${d}/buggy_${k + 1}`, path: join(base, d, `buggy_${k + 1}.sol`) })).filter((f) => existsSync(f.path)));
}

if (process.argv[1]?.endsWith("run-solidifi-slither.ts")) {
  const [root, out] = process.argv.slice(2); if (!root || !out) { console.error("usage: run-solidifi-slither.ts <SolidiFI checkout> <out.json>"); process.exit(2); }
  // Amendment A1 (LX-0002): an entry point that runs tools must register the process host first; without it every run is tool_unavailable.
  await import("../../apps/api/src/engine/tools/tool-host/register.js");
  const image = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image"));
  if (!image.ok) { console.error(`[loop] tools image not verified: ${image.reason}`); process.exit(1); }
  const run = slitherRawRunner(image);
  const prev = existsSync(out) ? (JSON.parse(readFileSync(out, "utf8")) as { files: Array<{ id: string; sha256: string }> }).files : [];
  const done = new Map(prev.map((p) => [p.id, p]));
  const files: unknown[] = [];
  for (const f of solidifiOrder(root)) {
    const buf = readFileSync(f.path); const sha = createHash("sha256").update(buf).digest("hex");
    const old = done.get(f.id); if (old && old.sha256 === sha) { files.push(old); continue; }
    const r = await run([{ path: f.path.split("/").slice(-1)[0]!, content: buf }]);
    files.push({ id: f.id, path: f.path, sha256: sha, ok: r.ok, ...(r.ok ? { solc: [...new Set(r.compilations.map((c) => c.solc))] } : { code: r.code }) });
    writeFileSync(`${out}.tmp`, JSON.stringify({ runner: "slitherRawRunner (verified tools image, sandbox, no network)", files }, null, 1)); renameSync(`${out}.tmp`, out);
    console.error(`[loop] ${f.id} ${r.ok ? "ran" : r.code}`);
    if (!r.ok && r.code === "tool_unavailable") { console.error("[loop] the tool host is unavailable: stopping (an infrastructure failure is not an outcome)"); process.exit(1); }
  }
}
