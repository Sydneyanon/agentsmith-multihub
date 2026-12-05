/**
 * RP-1 Sentinel (eval/brief/RP-1/prereg.md, "Pass rule"). Separate code from the reproducer: it never runs a model and only re-runs an
 * attempt's committed files with the pinned evaluator (apps/api/src/engine/tools/foundry.ts runForgeTest: pinned forge and solc from
 * the verified tools image, sandbox, offline, ffi off, cheatcode file system closed). PROPOSAL for Grok's review; not run.
 *
 *   npx tsx scripts/rp/sentinel-rp1.ts <case id> --pairs <pairs store>
 *
 * Reads eval/brief/RP-1/attempts/<id>/files/** (the attempt: test/*.t.sol, stub files, optional remappings.txt, README.md) and writes
 * only eval/brief/RP-1/attempts/<id>/sentinel.json. It refuses if sentinel.json exists (one verdict per attempt).
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
const SELF = fileURLToPath(import.meta.url);
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
export const FORBIDDEN = /\bvm\s*\.\s*(store|etch|mockCall|mockCallRevert|ffi|setEnv|readFile|readLine|writeFile)\s*\(/;
export const ASSERTION = /\bassert(?:Eq|NotEq|Gt|Ge|Lt|Le|True|False|ApproxEqAbs|ApproxEqRel)?\s*\(/;

type Outcome = "PROVEN" | "VULNERABLE-ONLY" | "NOT PROVEN";
type Check = { check: string; result: "pass" | "fail"; detail: string };

function walk(dir: string, base = dir): string[] {
  return readdirSync(dir).flatMap((e) => { const p = join(dir, e); return statSync(p).isDirectory() ? walk(p, base) : [relative(base, p)]; });
}

/** test function names of a forge test file (functions whose name starts with test) */
export function testNames(src: string): string[] { return [...src.matchAll(/function\s+(test\w*)\s*\(/g)].map((m) => m[1]!); }

/** the body of a named function, by brace matching (for the assertion check) */
export function functionBody(src: string, name: string): string {
  const at = src.search(new RegExp(`function\\s+${name}\\s*\\(`)); if (at < 0) return "";
  const open = src.indexOf("{", at); if (open < 0) return ""; let depth = 0;
  for (let i = open; i < src.length; i++) { if (src[i] === "{") depth++; else if (src[i] === "}" && --depth === 0) return src.slice(open, i + 1); }
  return src.slice(open);
}

async function main(): Promise<void> {
  const id = process.argv[2]; const pairs = arg("--pairs");
  if (!id || !/^[a-z0-9-]+$/.test(id) || !pairs) { console.error("usage: sentinel-rp1.ts <case id> --pairs <pairs store>"); process.exit(2); }
  const caseDir = join(REPO, "eval/brief/RP-1/attempts", id); const filesDir = join(caseDir, "files"); const outPath = join(caseDir, "sentinel.json");
  if (!existsSync(filesDir)) { console.error("no attempt files"); process.exit(2); }
  if (existsSync(outPath)) { console.error("sentinel.json exists: one verdict per attempt"); process.exit(2); }
  const cases = JSON.parse(readFileSync(join(REPO, "eval/brief/RP-1/cases.json"), "utf8")) as { cases: Array<{ id: string; path: string; vulnerable_sha256: string; fixed_sha256: string }> };
  const dev = JSON.parse(readFileSync(join(REPO, "eval/brief/Q-017/dev-pairs.json"), "utf8")) as { pairs: Array<{ id: string; vulnerable_sha256: string; fixed_sha256: string }> };
  const c = cases.cases.find((x) => x.id === id); const d = dev.pairs.find((x) => x.id === id);
  if (!c || !d) { console.error("not an RP-1 case"); process.exit(2); }
  const checks: Check[] = []; const add = (check: string, ok: boolean, detail: string) => { checks.push({ check, result: ok ? "pass" : "fail", detail }); return ok; };
  const finish = (outcome: Outcome, reason: string | null, extra: Record<string, unknown> = {}) => {
    const body = `${JSON.stringify({ schema: "agentsmith-rp1-sentinel/1", case: id, outcome, reason, sentinel: { path: relative(REPO, SELF), sha256: sha(readFileSync(SELF)) }, checks, ...extra }, null, 1)}\n`;
    writeFileSync(outPath, body); console.log(`[rp1-sentinel] ${id}: ${outcome}${reason ? ` (${reason})` : ""}; sentinel.json sha256 ${sha(body)}`);
  };

  // 1. inputs: target files from the store, checked against both records, placed by Sentinel at the label's path
  const vul = readFileSync(join(pairs, "pairs", id, "vulnerable.sol")); const fix = readFileSync(join(pairs, "pairs", id, "fixed.sol"));
  if (!add("inputs", sha(vul) === c.vulnerable_sha256 && sha(vul) === d.vulnerable_sha256 && sha(fix) === c.fixed_sha256 && sha(fix) === d.fixed_sha256, "vulnerable and fixed sha256 match cases.json and dev-pairs.json")) return finish("NOT PROVEN", "input hash mismatch");
  const attempt = walk(filesDir).sort();
  const clash = attempt.filter((p) => p === c.path || basename(p) === basename(c.path) || p === "foundry.toml" || p.startsWith("lib/forge-std/"));
  if (!add("no target copy", clash.length === 0, clash.length ? `attempt carries ${clash.join(", ")}` : "the attempt carries no file at the target's path or name, no foundry.toml, no forge-std")) return finish("NOT PROVEN", "attempt carries a target copy or toolchain file");

  // 2. static checks
  const read = (p: string) => readFileSync(join(filesDir, p), "utf8");
  const sol = attempt.filter((p) => p.endsWith(".sol"));
  const bad = sol.filter((p) => FORBIDDEN.test(read(p)));
  if (!add("cheatcodes", bad.length === 0, bad.length ? `forbidden cheatcode in ${bad.join(", ")}` : "no forbidden cheatcode")) return finish("NOT PROVEN", "forbidden cheatcode");
  const tests = sol.filter((p) => /^test\/.+\.t\.sol$/.test(p));
  const readme = attempt.includes("README.md") ? read("README.md") : "";
  const names = tests.flatMap((p) => testNames(read(p)).map((n) => ({ p, n }))).filter(({ n }) => new RegExp(`\\b${n}\\b`).test(readme));
  if (!add("listed tests", names.length > 0, `${names.length} test function(s) listed in README.md`)) return finish("NOT PROVEN", "no listed test");
  const asserting = names.filter(({ p, n }) => ASSERTION.test(functionBody(read(p), n)));
  if (!add("assertion", asserting.length > 0, `${asserting.length} listed test(s) assert on state`)) return finish("NOT PROVEN", "revert only");

  // 3-5. vulnerable run, fixed run, each twice from scratch, with the pinned evaluator
  const { verifyToolsImage } = await import("../../apps/api/src/engine/tools/tools-image.js");
  const image = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(process.env.HOME ?? "/root", ".cache/agentsmith-tools/image"));
  if (!image.ok) { add("tools image", false, "the pinned tools image does not verify"); return finish("NOT PROVEN", "tools image unverified"); }
  await import("../../apps/api/src/engine/tools/tool-host/register.js");
  const { runForgeTest } = await import("../../apps/api/src/engine/tools/foundry.js");
  const support = attempt.filter((p) => !p.startsWith("test/") && p !== "README.md").map((p) => ({ path: p, content: readFileSync(join(filesDir, p)) }));
  const testFiles = attempt.filter((p) => p.startsWith("test/") && p.endsWith(".sol")).map((p) => ({ path: p, content: readFileSync(join(filesDir, p)) }));
  const match = `^(${names.map(({ n }) => n).join("|")})$`;
  const once = async (target: Buffer) => {
    const r = await runForgeTest({ files: [{ path: c.path, content: target }, ...support], test: { files: testFiles, matchTest: match }, forgeBin: image.forgeBin, solcBin: "", image, timeoutMs: 900_000 });
    if (!r.ok) return { built: false, code: r.failure.code, passed: [] as string[], failed: [] as string[] };
    return { built: true, code: null, passed: r.results.filter((x) => x.passed).map((x) => x.test).sort(), failed: r.results.filter((x) => !x.passed).map((x) => x.test).sort() };
  };
  const v1 = await once(vul), v2 = await once(vul), f1 = await once(fix), f2 = await once(fix);
  const same = (a: typeof v1, b: typeof v1) => JSON.stringify(a) === JSON.stringify(b);
  const runs = { vulnerable: [v1, v2], fixed: [f1, f2] };
  const reproducible = add("reproducible", same(v1, v2) && same(f1, f2), "two runs from scratch give the same pass/fail set");
  const vOk = add("vulnerable passes", v1.built && v1.failed.length === 0 && v1.passed.length === names.length, v1.built ? `${v1.passed.length}/${names.length} listed tests pass` : `build failed (${v1.code})`);
  const fBuilt = add("fixed builds", f1.built, f1.built ? "the fixed twin builds with the attempt's files" : `build failed (${f1.code})`);
  const fFails = fBuilt && add("fixed fails", f1.failed.length > 0, `${f1.failed.length} listed test(s) fail on the fixed twin`);
  if (!reproducible) return finish("NOT PROVEN", "not reproducible", { runs });
  if (!vOk) return finish("NOT PROVEN", v1.built ? "tests fail on the vulnerable file" : "build failed", { runs });
  if (!fBuilt) return finish("VULNERABLE-ONLY", "fixed twin does not build", { runs });
  if (!fFails) return finish("NOT PROVEN", "nothing fails on the fixed twin", { runs });
  return finish("PROVEN", null, { runs });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e: unknown) => { console.error(`[rp1-sentinel] failed: ${(e as Error)?.message ?? String(e)}`); process.exit(1); });
