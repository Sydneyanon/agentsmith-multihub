/**
 * FUZZ-TOOLS smoke test: Medusa and Echidna from the VERIFIED side-by-side image (deploy/tools/tools.lock.fuzz.json), each run inside the
 * C4 sandbox (no network, read-only image and snapshot, per-run uid and cgroup), on two synthetic fixtures written for this test
 * (scripts/calibration/fuzz-fixtures/): CapBroken, whose invariant `count <= CAP` a short campaign must break, and CapHolds, where it holds.
 * No external, eval or library data; nothing is downloaded; the image is used read-only.
 *
 *   npx tsx scripts/calibration/fuzz-smoke.ts [--lock deploy/tools/tools.lock.fuzz.json] [--image <dir>] [--out <file.json>]
 *
 * The image is the lock's image_root unless --image (or AGENTSMITH_TOOLS_ROOT) names another. Exit 0 only when every run gives the
 * expected verdict (Broken: failed for both tools; Holds: passed for both).
 *
 * Inside the sandbox the snapshot (fixture + Medusa config) is read-only, and crytic-compile writes crytic-export/ next to its target,
 * so the command first copies the snapshot into the private workspace. Both fuzzers compile through crytic-compile from the Slither
 * virtualenv; PATH puts the pragma-selected pinned solc FIRST, ahead of the virtualenv's solc-select shim (which would try the network).
 */
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type FuzzTool = "medusa" | "echidna";
export type Verdict = "failed" | "passed" | "error";
export const FIXTURES = [
  { file: "CapBroken.sol", contract: "CapBroken", expected: "failed" as const },
  { file: "CapHolds.sol", contract: "CapHolds", expected: "passed" as const },
];
/** campaign sizes (Echidna refuses --seed with --timeout, so its campaign is bounded by --test-limit alone, and is reproducible by seed): small enough for a smoke test, large enough that the broken invariant is found (it needs one call with by > 10) */
export const CAMPAIGN = { medusa: { workers: 2, testLimit: 20_000, timeoutS: 90, seqLen: 20 }, echidna: { testLimit: 20_000, seqLen: 20, seed: 1 } };
export const PROPERTY = { medusa: "property_count_within_cap", echidna: "echidna_count_within_cap" } as const;

/** single-quote a word for /bin/sh */
export const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;

/** Medusa project config (merged by Medusa over its defaults): property testing only, no corpus directory; its coverage reports land in the sandbox workspace, which is deleted after the run; slither from PATH */
export function medusaConfig(target: string, contract: string, solcPath: string) {
  const c = CAMPAIGN.medusa;
  return {
    fuzzing: { workers: c.workers, timeout: c.timeoutS, testLimit: c.testLimit, callSequenceLength: c.seqLen, corpusDirectory: "", coverageEnabled: true, // false crashes Medusa 1.5.1 (nil CoverageTracer in FuzzerWorker.run, found by this smoke test)
      targetContracts: [contract],
      testing: { stopOnFailedTest: true, assertionTesting: { enabled: false }, propertyTesting: { enabled: true, testPrefixes: ["property_"] }, optimizationTesting: { enabled: false } } },
    compilation: { platform: "crytic-compile", platformConfig: { target, solcVersion: "", exportDirectory: "", args: ["--solc", solcPath] } },
    logging: { level: "info", logDirectory: "", noColor: true },
  };
}

/** the /bin/sh script run in the sandbox: copy the read-only snapshot to the workspace, pinned solc first on PATH, exec the fuzzer */
export function sandboxScript(o: { tool: FuzzTool; bin: string; solcPath: string; venvBin: string; file: string; contract: string }): string {
  const c = CAMPAIGN.echidna;
  const cmd = o.tool === "medusa"
    ? [o.bin, "fuzz", "--config", "medusa.json", "--no-color"]
    : [o.bin, o.file, "--contract", o.contract, "--format", "text", "--test-limit", String(c.testLimit), "--seq-len", String(c.seqLen), "--seed", String(c.seed), "--workers", "1", "--crytic-args", `--solc ${o.solcPath}`];
  return ["set -eu", "mkdir /agentsmith-work/p", "cp -R /agentsmith-snapshot/. /agentsmith-work/p/", "cd /agentsmith-work/p",
    `PATH=${shq(dirname(o.solcPath))}:${shq(o.venvBin)}:/usr/bin:/bin; export PATH`, `exec ${cmd.map(shq).join(" ")}`].join("\n");
}

/** Pure: the verdict on one property from a fuzzer's output and exit code (Medusa: 0 passed, 7 test failed; Echidna: 0 passed, 1 failed) */
export function verdict(tool: FuzzTool, out: string, exitCode: number | null): Verdict {
  const p = PROPERTY[tool];
  if (tool === "medusa") {
    const failed = new RegExp(`\\[FAILED\\] Property Test: \\S*${p}\\(`).test(out); const passed = new RegExp(`\\[PASSED\\] Property Test: \\S*${p}\\(`).test(out);
    if (failed && exitCode === 7) return "failed";
    if (passed && !failed && exitCode === 0) return "passed";
    return "error";
  }
  const failed = new RegExp(`^${p}: failed!`, "m").test(out); const passed = new RegExp(`^${p}: passing`, "m").test(out);
  if (failed && exitCode === 1) return "failed";
  if (passed && !failed && exitCode === 0) return "passed";
  return "error";
}

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, "..", "..");

async function main(): Promise<void> {
  const lockPath = arg("--lock") ?? join(REPO, "deploy", "tools", "tools.lock.fuzz.json");
  const { verifyToolsImage, readToolsLock, toolsImageId } = await import("../../apps/api/src/engine/tools/tools-image.js");
  const { selectSolc } = await import("../../apps/api/src/engine/tools/solc-select.js");
  const lock = readToolsLock(lockPath);
  const root = arg("--image") ?? process.env.AGENTSMITH_TOOLS_ROOT?.trim() ?? (lock.lock as unknown as { image_root: string }).image_root;
  const image = verifyToolsImage(root, lockPath); if (!image.ok) throw new Error(`tools image not verified: ${image.reason}`);
  if (!image.fuzzers?.medusa || !image.fuzzers.echidna) throw new Error(`the image at ${root} has no verified medusa and echidna (lock ${lock.sha256.slice(0, 12)}…)`);
  await import("../../apps/api/src/engine/tools/tool-host/register.js");
  const { runFixed } = await import("../../apps/api/src/engine/tools/run-tool.js");
  const version = (n: string) => image.manifest.find((m) => m.name === n)!;
  const rows = [];
  for (const fx of FIXTURES) {
    const src = readFileSync(join(HERE, "fuzz-fixtures", fx.file));
    const sel = selectSolc(src.toString("utf8"), [...image.solc.keys()]); if (!sel.ok) throw new Error(`${fx.file}: no pinned solc for its pragma`);
    const solcPath = image.solc.get(sel.version)!;
    for (const tool of ["medusa", "echidna"] as const) {
      const dir = mkdtempSync(join(tmpdir(), "fuzz-smoke-"));
      try {
        writeFileSync(join(dir, fx.file), src);
        if (tool === "medusa") writeFileSync(join(dir, "medusa.json"), JSON.stringify(medusaConfig(fx.file, fx.contract, solcPath), null, 1));
        const script = sandboxScript({ tool, bin: image.fuzzers[tool]!, solcPath, venvBin: dirname(image.slitherBin), file: fx.file, contract: fx.contract });
        console.error(`[fuzz-smoke] ${tool} ${version(tool).version} on ${fx.contract} (solc ${sel.version}) in the sandbox`);
        const r = await runFixed("/bin/sh", ["-c", script], { cwd: dir, timeoutMs: 300_000, home: tmpdir(), maxBuffer: 16 * 1024 * 1024, sandbox: { image: image.root } });
        if (r.spawnError) throw new Error(`${tool} did not start in the sandbox (${r.spawnError}): ${r.stderr.slice(-500)}`);
        const out = `${r.stdout}\n${r.stderr}`;
        const v = r.timedOut ? "error" : verdict(tool, out, r.exitCode);
        rows.push({ tool, tool_version: version(tool).version, tool_sha256: version(tool).sha256, fixture: fx.file, contract: fx.contract, fixture_sha256: sha(src), solc: sel.version,
          property: PROPERTY[tool], expected: fx.expected, verdict: v, ok: v === fx.expected, exit_code: r.exitCode, timed_out: r.timedOut, duration_ms: r.durationMs,
          sandbox: r.sandbox ?? null, output_sha256: sha(out), output_tail: out.replace(/\x1b\[[0-9;]*m/g, "").split("\n").filter((l) => l.trim()).slice(-25) });
        console.error(`[fuzz-smoke]   verdict ${v} (expected ${fx.expected}), exit ${r.exitCode}, ${r.durationMs} ms`);
      } finally { rmSync(dir, { recursive: true, force: true }); }
    }
  }
  const doc = { schema: "agentsmith-fuzz-smoke/1", data_kind: "synthetic", note: "two synthetic fixtures written for this smoke test; no external, eval or library data",
    tools_lock: lockPath.slice(REPO.length + 1), tools_lock_sha256: lock.sha256, image_root: image.root, tools_image_id: toolsImageId(image), campaign: CAMPAIGN,
    all_ok: rows.every((r) => r.ok), runs: rows };
  const out = arg("--out"); if (out) writeFileSync(out, JSON.stringify(doc, null, 1) + "\n");
  console.log(JSON.stringify({ all_ok: doc.all_ok, runs: rows.map((r) => ({ tool: r.tool, contract: r.contract, expected: r.expected, verdict: r.verdict, exit: r.exit_code, ms: r.duration_ms })) }, null, 1));
  process.exitCode = doc.all_ok ? 0 : 1;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
