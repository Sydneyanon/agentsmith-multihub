import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import "../../engine/tools/tool-host/register.js";
import { inputManifestSha256, sha256 } from "../../engine/tools/run-tool.js";
import { verifiedTools } from "../../engine/tools/tools-image.js";
import { prepareTools, readBundleDir, validateBundle, type Mode } from "./validate.js";

/**
 * CLI of the USX vertical-slice bundle validator (eval/usx-vs/validate-bundle.sh calls this).
 *   validate-bundle <bundle-dir> --set S1|S2|example [--out report.json]
 * Writes the JSON report (to --out, default stdout), prints `report sha256 <hex>` and the validator sha256 on stderr, and exits 0 only
 * if every check passed (1: a check failed; 2: usage or tools error). Needs the verified tools image (AGENTSMITH_TOOLS_ROOT, default
 * ~/.cache/agentsmith-tools/image) and root (the no-network sandbox).
 */
const HERE = fileURLToPath(new URL(".", import.meta.url));
const REPO = join(HERE, "../../../../..");
/** the files whose sha256 is "the validator's sha256" (§2.8 commitment): this kit and the E-ALLOW module it calls */
export const VALIDATOR_FILES = [
  "eval/usx-vs/validate-bundle.sh",
  "apps/api/src/benchmark/usx-vs/validate-bundle-main.ts", "apps/api/src/benchmark/usx-vs/validate.ts", "apps/api/src/benchmark/usx-vs/schemas.ts",
  "apps/api/src/benchmark/usx-vs/diff.ts", "apps/api/src/benchmark/usx-vs/hygiene.ts", "apps/api/src/benchmark/usx-vs/state-diff.ts",
  "apps/api/src/engine/enforcement/abi.ts", "apps/api/src/engine/enforcement/policy.ts", "apps/api/src/engine/enforcement/e-allow.ts", "apps/api/src/engine/enforcement/e-allow-run.ts",
];
export const validatorSha256 = () => inputManifestSha256(VALIDATOR_FILES.map((p) => ({ path: p, content: readFileSync(join(REPO, p)) })));

async function main(argv: string[]): Promise<number> {
  const args = [...argv]; let dir: string | null = null; let mode: Mode | null = null; let out: string | null = null;
  while (args.length) { const a = args.shift()!; if (a === "--set") { const v = args.shift(); if (v === "S1" || v === "S2" || v === "example") mode = v; else { console.error("--set takes S1, S2 or example"); return 2; } } else if (a === "--out") out = args.shift() ?? null; else if (!dir) dir = a; else { console.error(`unexpected argument ${a}`); return 2; } }
  if (!dir || !mode) { console.error("usage: validate-bundle <bundle-dir> --set S1|S2|example [--out report.json]"); return 2; }
  const base = process.env.USXVS_CWD?.trim() || process.cwd(); dir = resolve(base, dir); if (out) out = resolve(base, out);
  if (!existsSync(dir)) { console.error(`no bundle directory ${dir}`); return 2; }
  const root = process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image");
  const image = verifiedTools({ AGENTSMITH_TOOLS_ROOT: root });
  if (!image.ok) { console.error(`tools image not verified: ${image.reason}`); return 2; }
  if (!image.forgeStdSrc) { console.error("the verified tools image has no forge-std"); return 2; }
  if (process.getuid?.() !== 0) { console.error("the sandbox needs root"); return 2; }
  const tools = await prepareTools(image);
  const { files, refused } = readBundleDir(dir);
  const report = await validateBundle(files, refused, { mode, tools });
  const body = JSON.stringify({ ...report, validator_sha256: validatorSha256() }, null, 2) + "\n";
  if (out) writeFileSync(out, body); else process.stdout.write(body);
  console.error(`report sha256 ${sha256(body)}\nvalidator sha256 ${validatorSha256()}\n${report.checks.map((c) => `${c.id.padEnd(4)} ${c.status}`).join("\n")}\n${report.summary.pass ? "ALL CHECKS PASS" : `FAILED: ${report.summary.failed.join(", ")}`}`);
  return report.summary.pass ? 0 : 1;
}
main(process.argv.slice(2)).then((c) => process.exit(c), (e) => { console.error(e instanceof Error ? e.stack : e); process.exit(2); });
