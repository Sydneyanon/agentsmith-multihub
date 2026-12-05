/**
 * Draft a candidate skeleton from a Forge PR3 proposal (apps/api/src/brain/forge/skeleton.ts) and check its fixtures.
 *
 *   npx tsx scripts/forge-skeleton.ts P-CAP-solidity-reentrancy [P-CAP-solidity-signature ...] [--no-compile]
 *
 * Writes, for each proposal, eval/brief/SK-<class>-1/:
 *   skeleton.json      the draft (design inputs, mechanisms, fixtures, metrics, pass rule)
 *   prereg.md          the DRAFT pre-registration text (not frozen)
 *   fixtures.json      sha256 of every fixture file named by the mechanisms (a named file that is missing is an error)
 *   fixture-check.json each fixture compiled with the tools image's pinned solc 0.8.28 in the sandbox (unless --no-compile), and the
 *                      INCUMBENT Structural findings on it. This checks that the fixtures show the gap; it is not a candidate result.
 * Inputs: the committed Forge view on this commit, eval/brief/N-13/rates.json and the per-class counts of eval/brief/Q-017/heldout-manifest.json. No engine candidate exists yet, so nothing is graded.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { proposals } from "../apps/api/src/brain/forge/forge.js";
import { realMisses } from "../apps/api/src/brain/forge/sources.js";
import { barFrom, draftSkeleton, heldoutFrom, renderPrereg } from "../apps/api/src/brain/forge/skeleton.js";
import { analyzeSources } from "../apps/api/src/analysis/solidity/specialists.js";

const ROOT = resolve(new URL("..", import.meta.url).pathname);
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

const ratesPath = "eval/brief/N-13/rates.json";
const ratesRaw = readFileSync(join(ROOT, ratesPath));
const manPath = "eval/brief/Q-017/heldout-manifest.json"; const manRaw = readFileSync(join(ROOT, manPath));
const heldout = heldoutFrom(manRaw.toString("utf8"), `${manPath} (sha256 ${sha(manRaw).slice(0, 16)}…, counts only)`);
const bar = barFrom(ratesRaw.toString("utf8"), `${ratesPath} (sha256 ${sha(ratesRaw).slice(0, 16)}…)`);

const ids = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!ids.length) throw new Error("name at least one P-CAP-* proposal");
const compile = !process.argv.includes("--no-compile");

let image: { ok: true; root: string; solc: Map<string, string> } | null = null;
let runFixed: typeof import("../apps/api/src/engine/tools/run-tool.js").runFixed | null = null;
if (compile) {
  const { verifyToolsImage } = await import("../apps/api/src/engine/tools/tools-image.js");
  const v = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image"));
  if (!v.ok) throw new Error(`tools image not verified: ${v.reason}`);
  image = v; await import("../apps/api/src/engine/tools/tool-host/register.js");
  runFixed = (await import("../apps/api/src/engine/tools/run-tool.js")).runFixed;
}

const all = proposals(); const rm = realMisses();
for (const id of ids) {
  const p = all.find((x) => x.id === id); if (!p) throw new Error(`${id}: no such proposal on this commit`);
  const s = draftSkeleton(p, rm.misses, bar, heldout);
  const dir = join(ROOT, "eval/brief", s.id); const fx = join(dir, "fixtures"); mkdirSync(fx, { recursive: true });
  const files = s.mechanisms.flatMap((m) => m.fixtures);
  for (const f of files) if (!existsSync(join(fx, f.file))) throw new Error(`${s.id}: fixture ${f.file} is named but not written`);
  const fixtures = files.map((f) => ({ ...f, sha256: sha(readFileSync(join(fx, f.file))) }));
  const check = [];
  for (const f of files) {
    const text = readFileSync(join(fx, f.file), "utf8");
    const inc = analyzeSources([{ path: f.file, text }]).findings.map((x) => ({ class: x.class, contract: x.contract, function: x.function, line: x.line }));
    let solc: { version: string; exit: number | null; first_error: string | null } | null = null;
    if (image && runFixed) {
      const r = await runFixed(image.solc.get("0.8.28")!, ["--bin", f.file], { cwd: fx, timeoutMs: 120_000, home: fx, maxBuffer: 4 * 1024 * 1024, sandbox: { image: image.root } });
      solc = { version: "0.8.28", exit: r.exitCode, first_error: r.stderr.split("\n").find((l) => /\bError\b/.test(l)) ?? null };
    }
    check.push({ file: f.file, role: f.role, expect: f.expect, solc, incumbent_structural: inc,
      incumbent_raises_class_at_function: inc.some((x) => x.class === s.capability.replace(/^solidity-/, "") && x.function === f.function) });
  }
  writeFileSync(join(dir, "skeleton.json"), `${JSON.stringify(s, null, 2)}\n`);
  writeFileSync(join(dir, "prereg.md"), renderPrereg(s));
  writeFileSync(join(dir, "fixtures.json"), `${JSON.stringify({ skeleton: s.id, fixtures }, null, 2)}\n`);
  writeFileSync(join(dir, "fixture-check.json"), `${JSON.stringify({ note: "incumbent Structural and solc on the fixtures: a check that the fixtures show the gap, not a candidate result", check }, null, 2)}\n`);
  console.log(`${s.id} (${p.id}, ${s.engine_change.kind}): ${s.design_inputs.length} design inputs, ${s.mechanisms.length} mechanisms, ${files.length} fixtures`);
  for (const c of check) console.log(`  ${c.file} [${c.role}, expect ${c.expect}] solc ${c.solc ? `exit ${c.solc.exit}` : "not run"}; incumbent structural: ${c.incumbent_structural.map((x) => `${x.class}@${x.function}`).join(", ") || "nothing"}`);
}
