import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { CATALOGUE_SCHEMA, CATALOGUE_VERSION, RULE_BY_ID } from "./catalogue.js";
import { generateHarness, HARNESS_DIR, mocksSource, type Harness } from "./harness.js";
import { selectRules, type RuleSelection } from "./select.js";
import { indexProject, loadSurface, type TargetSurface } from "./surface.js";
import { selectSolc } from "../tools/solc-select.js";

/**
 * RULES-1 runner: given a Solidity project directory and a target contract, select the applicable rules, generate one harness per
 * rule, and run Medusa and/or Echidna on it from the VERIFIED tools image, each run inside the C4 sandbox through the project runner
 * (`runFixed` with `sandbox: { image }`: no network, read-only image and snapshot, per-run uid and cgroup), exactly as
 * scripts/calibration/fuzz-smoke.ts does. Echidna runs with a fixed seed; Medusa 1.5.1 has no seed option (recorded as null).
 * Output: a machine-readable result (schema agentsmith-fuzz-rules-result/1), one row per (rule, tool).
 */
export const RESULT_SCHEMA = "agentsmith-fuzz-rules-result/1";
export type FuzzTool = "medusa" | "echidna";
export type Campaign = { medusa: { workers: number; testLimit: number; timeoutS: number; seqLen: number }; echidna: { testLimit: number; seqLen: number; seed: number; workers: number; timeoutMs: number }; harnessWei: string };
/** the default campaign: fixed before the fixture end-to-end runs (eval/brief/RULES-1/README.md) */
export const DEFAULT_CAMPAIGN: Campaign = {
  medusa: { workers: 2, testLimit: 50_000, timeoutS: 120, seqLen: 30 },
  echidna: { testLimit: 50_000, seqLen: 30, seed: 1, workers: 1, timeoutMs: 300_000 },
  harnessWei: "10000000000000000000000", // 10 000 ETH for the harness, so each funded actor gets 1 000
};

export type RunRow = {
  rule: string; slug: string; class: string; tool: FuzzTool; tool_version: string | null; seed: number | null; property: string;
  verdict: "broken" | "held" | "error"; broken: boolean | null; counterexample: string[]; duration_ms: number; exit_code: number | null; timed_out: boolean;
  test_limit: number; seq_len: number; harness_sha256: string; output_sha256: string; error: string | null; output_tail: string[];
};
export type RulesResult = {
  schema: typeof RESULT_SCHEMA; catalogue: { schema: string; version: string }; project: string; contract: string; file: string; solc: string | null;
  tools_lock_sha256: string | null; tools_image_id: string | null; campaign: Campaign;
  constructor: { args: string[] | null; notes: string[]; error: string | null };
  selection: Array<{ rule: string; applicable: boolean; reasons: string[]; missing: string[] }>; runs: RunRow[]; started_at: string; duration_ms: number;
};

export const shq = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const strip = (s: string) => s.replace(/\x1b\[[0-9;]*m/g, "");

export function medusaConfig(h: Harness, solcPath: string, c: Campaign, remaps: string[]) {
  const m = c.medusa;
  return {
    fuzzing: {
      workers: m.workers, timeout: m.timeoutS, testLimit: m.testLimit, callSequenceLength: m.seqLen, corpusDirectory: "", coverageEnabled: true, // false crashes Medusa 1.5.1 (FUZZ-TOOLS)
      targetContracts: [h.contract], targetContractsBalances: [c.harnessWei],
      testing: { stopOnFailedTest: true, testAllContracts: false, testViewMethods: true, assertionTesting: { enabled: false }, propertyTesting: { enabled: true, testPrefixes: ["property_"] }, optimizationTesting: { enabled: false } },
      chainConfig: { codeSizeCheckDisabled: true, cheatCodes: { cheatCodesEnabled: false, enableFFI: false } },
    },
    compilation: { platform: "crytic-compile", platformConfig: { target: h.file, solcVersion: "", exportDirectory: "", args: ["--solc", solcPath, ...(remaps.length ? ["--solc-remaps", remaps.join(" ")] : [])] } },
    logging: { level: "info", logDirectory: "", noColor: true },
  };
}
export function echidnaConfig(c: Campaign): string {
  return [`testMode: property`, `prefix: "echidna_"`, `balanceContract: ${c.harnessWei}`, `codeSize: 0xffffffff`, `shrinkLimit: 2000`, `allContracts: false`].join("\n") + "\n";
}

export function sandboxScript(o: { tool: FuzzTool; bin: string; solcPath: string; venvBin: string; h: Harness; c: Campaign; remaps: string[] }): string {
  const e = o.c.echidna;
  const cryticArgs = `--solc ${o.solcPath}${o.remaps.length ? ` --solc-remaps ${o.remaps.join(" ")}` : ""}`;
  const cmd = o.tool === "medusa"
    ? [o.bin, "fuzz", "--config", "medusa.json", "--no-color"]
    : [o.bin, o.h.file, "--contract", o.h.contract, "--config", "echidna.yaml", "--format", "text", "--test-limit", String(e.testLimit), "--seq-len", String(e.seqLen), "--seed", String(e.seed), "--workers", String(e.workers), "--disable-onchain-sources", "--crytic-args", cryticArgs];
  return ["set -eu", "mkdir /agentsmith-work/p", "cp -R /agentsmith-snapshot/. /agentsmith-work/p/", "cd /agentsmith-work/p",
    `PATH=${shq(dirname(o.solcPath))}:${shq(o.venvBin)}:/usr/bin:/bin; export PATH`, `exec ${cmd.map(shq).join(" ")}`].join("\n");
}

/** Pure: verdict on the rule's property from a fuzzer's output and exit code (Medusa: 0 passed, 7 failed; Echidna: 0 passed, 1 failed) */
export function verdictOf(tool: FuzzTool, out: string, exitCode: number | null, property: string): RunRow["verdict"] {
  const o = strip(out);
  if (tool === "medusa") {
    const failed = new RegExp(`\\[FAILED\\] Property Test: \\S*${property}\\(`).test(o); const passed = new RegExp(`\\[PASSED\\] Property Test: \\S*${property}\\(`).test(o);
    if (failed && exitCode === 7) return "broken";
    if (passed && !failed && exitCode === 0) return "held";
    return "error";
  }
  const failed = new RegExp(`^${property}: failed`, "m").test(o); const passed = new RegExp(`^${property}: passing`, "m").test(o);
  if (failed && exitCode === 1) return "broken";
  if (passed && !failed && exitCode === 0) return "held";
  return "error";
}

/** Pure: the (shrunk, for Echidna) call sequence that broke the property */
export function counterexampleOf(tool: FuzzTool, out: string): string[] {
  const lines = strip(out).split("\n");
  if (tool === "medusa") {
    const i = lines.findIndex((l) => /\[Call Sequence\]/.test(l)); if (i < 0) return [];
    const seq: string[] = [];
    for (const l of lines.slice(i + 1)) { if (/^\s*\d+\)\s/.test(l)) seq.push(l.trim().replace(/^\d+\)\s*/, "")); else if (seq.length && /^\s*\[/.test(l)) break; }
    return seq;
  }
  // the LAST "Call sequence" block is the final, shrunk report (an earlier one is printed when the test is first falsified)
  let i = -1; lines.forEach((l, k) => { if (/^\s*Call sequence/i.test(l)) i = k; }); if (i < 0) return [];
  const seq: string[] = [];
  for (const l of lines.slice(i + 1)) { if (!l.trim() || /^\S/.test(l)) break; seq.push(l.trim()); }
  return seq;
}

function readRemaps(dir: string): string[] {
  const p = join(dir, "remappings.txt"); if (!existsSync(p)) return [];
  return readFileSync(p, "utf8").split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#") && /^[^\s=]+=[^\s]+$/.test(l));
}

/** the pinned solc for the target: the highest pinned version its file's pragmas allow, at least 0.6.12 (the harness needs it) */
export function pickSolc(source: string, pinned: readonly string[]): string | null {
  const s = selectSolc(source, pinned.filter((v) => { const [a, b, c] = v.split(".").map(Number); return a! > 0 || b! > 6 || (b === 6 && c! >= 12); }));
  return s.ok ? s.version : null;
}

export type RunOpts = { projectDir: string; contract: string; file?: string | undefined; rules?: string[] | undefined; tools?: FuzzTool[] | undefined; campaign?: Campaign | undefined; ctorArgs?: string[] | undefined; lockPath?: string | undefined; imageRoot?: string | undefined; log?: ((s: string) => void) | undefined; /** write each raw tool output and harness here (debugging) */ keepOutputDir?: string | undefined };

export async function runRules(o: RunOpts): Promise<RulesResult> {
  const t0 = Date.now(); const log = o.log ?? ((s: string) => console.error(`[fuzz-rules] ${s}`));
  const c = o.campaign ?? DEFAULT_CAMPAIGN; const tools = o.tools ?? ["medusa", "echidna"];
  const { verifyToolsImage, readToolsLock, toolsImageId, TOOLS_LOCK_PATH } = await import("../tools/tools-image.js");
  const lockPath = o.lockPath ?? TOOLS_LOCK_PATH; const lock = readToolsLock(lockPath);
  const root = o.imageRoot ?? process.env.AGENTSMITH_TOOLS_ROOT?.trim() ?? (lock.lock as unknown as { image_root: string }).image_root;
  const image = verifyToolsImage(root, lockPath); if (!image.ok) throw new Error(`tools image not verified: ${image.reason}`);
  if (!image.fuzzers?.medusa || !image.fuzzers.echidna) throw new Error(`the image at ${root} has no verified medusa and echidna`);
  // The tool host is registered by the CALLER (scripts/fuzz-rules.ts, scripts/fuzz-rules-e2e.ts), as in scripts/calibration/fuzz-smoke.ts:
  // the production build must not reach tool-host (build-output.test.ts).
  const { runFixed } = await import("../tools/run-tool.js");

  const idx = indexProject(o.projectDir);
  const surface: TargetSurface = loadSurface(o.projectDir, o.contract, o.file, idx);
  const { ctor, selections } = selectRules(surface, { only: o.rules, ctorArgs: o.ctorArgs });
  const solc = pickSolc(surface.pragmaSource, [...image.solc.keys()]);
  const remaps = readRemaps(o.projectDir);
  const result: RulesResult = {
    schema: RESULT_SCHEMA, catalogue: { schema: CATALOGUE_SCHEMA, version: CATALOGUE_VERSION }, project: o.projectDir, contract: surface.contract, file: surface.file, solc,
    tools_lock_sha256: lock.sha256, tools_image_id: toolsImageId(image), campaign: c,
    constructor: "error" in ctor ? { args: null, notes: [], error: ctor.error } : { args: ctor.exprs, notes: ctor.notes, error: null },
    selection: selections.map((s) => ({ rule: s.rule, applicable: s.applicable, reasons: s.reasons, missing: s.missing })), runs: [], started_at: new Date(t0).toISOString(), duration_ms: 0,
  };
  if (!solc) { log(`no pinned solc >= 0.6.12 satisfies ${surface.file}'s pragma: nothing run`); result.duration_ms = Date.now() - t0; return result; }
  const solcPath = image.solc.get(solc)!;
  const version = (n: string) => image.manifest.find((m) => m.name === n)?.version ?? null;

  for (const sel of selections.filter((s: RuleSelection) => s.applicable)) {
    const rule = RULE_BY_ID.get(sel.rule)!;
    const dir = mkdtempSync(join(tmpdir(), "fuzz-rules-"));
    try {
      // the project's .sol files (and remappings) + the harness; the sandbox sees this directory read-only
      for (const f of idx.files) { mkdirSync(dirname(join(dir, f)), { recursive: true }); cpSync(join(o.projectDir, f), join(dir, f)); }
      if (remaps.length) cpSync(join(o.projectDir, "remappings.txt"), join(dir, "remappings.txt"));
      const targetImport = relative(HARNESS_DIR, surface.file).split("\\").join("/");
      const h = generateHarness({ surface, selection: sel, ctor, solc, targetImport: targetImport.startsWith(".") ? targetImport : `./${targetImport}` });
      mkdirSync(join(dir, HARNESS_DIR), { recursive: true });
      writeFileSync(join(dir, HARNESS_DIR, "RulesMocks.sol"), mocksSource());
      writeFileSync(join(dir, h.file), h.source);
      for (const tool of tools) {
        if (tool === "medusa") writeFileSync(join(dir, "medusa.json"), JSON.stringify(medusaConfig(h, solcPath, c, remaps), null, 1));
        else writeFileSync(join(dir, "echidna.yaml"), echidnaConfig(c));
        const script = sandboxScript({ tool, bin: image.fuzzers[tool]!, solcPath, venvBin: dirname(image.slitherBin), h, c, remaps });
        log(`${rule.id} ${rule.slug}: ${tool} on ${surface.contract} (solc ${solc})`);
        const timeoutMs = tool === "medusa" ? (c.medusa.timeoutS + 120) * 1000 : c.echidna.timeoutMs;
        const r = await runFixed("/bin/sh", ["-c", script], { cwd: dir, timeoutMs, home: tmpdir(), maxBuffer: 32 * 1024 * 1024, sandbox: { image: image.root } });
        const out = `${r.stdout}\n${r.stderr}`;
        if (o.keepOutputDir) { mkdirSync(o.keepOutputDir, { recursive: true }); writeFileSync(join(o.keepOutputDir, `${surface.contract}-${rule.id}-${tool}.txt`), strip(out)); writeFileSync(join(o.keepOutputDir, `${surface.contract}-${rule.id}.sol`), h.source); }
        const property = tool === "medusa" ? h.properties.medusa : h.properties.echidna;
        const v = r.spawnError || r.timedOut ? "error" : verdictOf(tool, out, r.exitCode, property);
        const tail = strip(out).split("\n").filter((l) => l.trim()).slice(-30);
        result.runs.push({
          rule: rule.id, slug: rule.slug, class: rule.class, tool, tool_version: version(tool), seed: tool === "echidna" ? c.echidna.seed : null, property, verdict: v,
          broken: v === "error" ? null : v === "broken", counterexample: v === "broken" ? counterexampleOf(tool, out) : [], duration_ms: r.durationMs, exit_code: r.exitCode,
          timed_out: r.timedOut, test_limit: tool === "medusa" ? c.medusa.testLimit : c.echidna.testLimit, seq_len: tool === "medusa" ? c.medusa.seqLen : c.echidna.seqLen,
          harness_sha256: h.sha256, output_sha256: sha(out), error: v === "error" ? (r.spawnError ?? (r.timedOut ? "timeout" : `exit ${r.exitCode}; no verdict line`)) : null, output_tail: v === "error" ? tail : tail.slice(-8),
        });
        log(`  ${v} (exit ${r.exitCode}, ${r.durationMs} ms)`);
      }
    } finally { rmSync(dir, { recursive: true, force: true }); }
  }
  result.duration_ms = Date.now() - t0;
  return result;
}
