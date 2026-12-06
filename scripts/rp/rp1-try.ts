/**
 * RP-1 reproducer's runner (prereg "Its working area": the pinned forge through the pinned evaluator). Runs the attempt's files against
 * the VULNERABLE file only, with apps/api/src/engine/tools/foundry.ts runForgeTest unchanged and the same call the Sentinel makes
 * (verified tools image, sandbox, offline, matchTest "."). It also prints the Sentinel's static checks as a preview (the Sentinel's
 * real check also compares names with the fixed file, which the reproducer never sees; here the vulnerable file stands in for it).
 * It never reads a fixed file: it refuses a case folder that holds one.
 *
 *   npx tsx scripts/rp/rp1-try.ts <case dir>      case dir = { label.json, target/<path of the vulnerable file>, files/ }
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import { caseFolderRefusal, commonVersions, fixedHashRefusal, pragmaRange, recordedFixedShas } from "./rp1-guard.js";
import { nameOf, staticChecks, type SourceFile } from "./sentinel-rp1.js";

const walk = (d: string, base = d): string[] => readdirSync(d).flatMap((e) => { const p = join(d, e); return statSync(p).isDirectory() ? walk(p, base) : [relative(base, p)]; });

async function main(): Promise<void> {
  const dir = resolve(process.argv[2] ?? ""); if (!process.argv[2] || !existsSync(join(dir, "label.json"))) { console.error("usage: rp1-try.ts <case dir with label.json, target/, files/>"); process.exit(2); }
  const refusal = caseFolderRefusal(walk(dir).map((p) => p.split(sep).join("/"))); if (refusal) { console.error(`refused: ${refusal}`); process.exit(2); }
  const label = JSON.parse(readFileSync(join(dir, "label.json"), "utf8")) as { path: string; contract: string };
  const vulnerable = readFileSync(join(dir, "target", label.path));
  const recorded = recordedFixedShas(resolve(import.meta.dirname, "../../eval/brief/RP-1/cases.json"));
  if (!recorded) { console.error("refused: cases.json is missing or unreadable, so the fixed-file hashes cannot be checked"); process.exit(2); }
  const hashRefusal = fixedHashRefusal(walk(dir).map((p) => ({ path: p, sha256: createHash("sha256").update(readFileSync(join(dir, p))).digest("hex") })), recorded);
  if (hashRefusal) { console.error(`refused: ${hashRefusal}`); process.exit(2); }
  const filesDir = join(dir, "files"); const attempt = existsSync(filesDir) ? walk(filesDir).sort() : [];
  const files: SourceFile[] = attempt.filter((p) => p.endsWith(".sol") || p === "remappings.txt").map((p) => ({ path: p, text: readFileSync(join(filesDir, p), "utf8") }));
  const readme = attempt.includes("README.md") ? readFileSync(join(filesDir, "README.md"), "utf8") : "";
  let proof: { proof_test?: unknown; impact?: unknown } | null = null; try { proof = attempt.includes("proof.json") ? JSON.parse(readFileSync(join(filesDir, "proof.json"), "utf8")) : null; } catch { proof = null; }
  const st = staticChecks({ files, target: { path: label.path, contract: label.contract, vulnerable: vulnerable.toString("utf8"), fixed: vulnerable.toString("utf8") }, readme, proof });
  console.log("== static checks (preview) =="); for (const c of st.checks) console.log(`${c.result.toUpperCase()} ${c.check}: ${c.detail}`);
  if (st.failure) console.log(`static failure: ${st.failure}`);
  const { verifyToolsImage } = await import("../../apps/api/src/engine/tools/tools-image.js");
  const image = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(process.env.HOME ?? "/root", ".cache/agentsmith-tools/image"));
  if (!image.ok) { console.log("tools image does not verify"); process.exit(1); }
  // Grok fe077795 #7 §5: one solc must build the whole import graph (target, every attempt .sol, forge-std); if none can, say so instead of a forge error
  const stdTest = image.forgeStdSrc ? join(image.forgeStdSrc, "Test.sol") : null;
  const ranges: Array<[string, string | null]> = [[`target ${label.path}`, pragmaRange(vulnerable.toString("utf8"))], ...files.filter((f) => f.path.endsWith(".sol")).map((f): [string, string | null] => [f.path, pragmaRange(f.text)]),
    ["forge-std Test.sol", stdTest && existsSync(stdTest) ? pragmaRange(readFileSync(stdTest, "utf8")) : null]];
  const usable = commonVersions(ranges.map(([, r]) => r), image.solc.keys());
  if (!usable.length) { console.log(`== no preview for this compiler ==\nno single pinned solc satisfies every pragma: ${ranges.filter(([, r]) => r).map(([w, r]) => `${w} "${r}"`).join("; ")}. Pinned: ${[...image.solc.keys()].sort().join(", ")}. forge cannot build this here, so no run is shown.`); process.exit(3); }
  await import("../../apps/api/src/engine/tools/tool-host/register.js");
  const { runForgeTest } = await import("../../apps/api/src/engine/tools/foundry.js");
  const support = attempt.filter((p) => !p.startsWith("test/") && p !== "README.md" && p !== "proof.json").map((p) => ({ path: p, content: readFileSync(join(filesDir, p)) }));
  const testFiles = attempt.filter((p) => p.startsWith("test/") && p.endsWith(".sol")).map((p) => ({ path: p, content: readFileSync(join(filesDir, p)) }));
  const r = await runForgeTest({ files: [{ path: label.path, content: vulnerable }, ...support], test: { files: testFiles, matchTest: "." }, forgeBin: image.forgeBin, solcBin: "", image, timeoutMs: 900_000 });
  console.log("== forge on the vulnerable file ==");
  if (!r.ok) { console.log(`not run: ${r.failure.code}\n${r.failure.detail.slice(-4000)}`); process.exit(1); }
  for (const x of r.results) console.log(`${x.passed ? "PASS" : "FAIL"} ${nameOf(x.test)}${x.reason ? `: ${x.reason}` : ""}`);
}
main().catch((e: unknown) => { console.error(`[rp1-try] failed: ${(e as Error)?.message ?? String(e)}`); process.exit(1); });
