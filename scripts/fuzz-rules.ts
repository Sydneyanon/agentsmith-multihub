/**
 * RULES-1 runner CLI: select the invariant rules that apply to one contract, generate a harness per rule, and run Medusa and/or Echidna
 * on each from the verified tools image, inside the C4 sandbox (no network). Local fixtures and local source trees only.
 *
 *   npx tsx scripts/fuzz-rules.ts --project <dir> --contract <Name> [--file <rel/path.sol>] [--rules R01,R08] [--tools medusa,echidna]
 *        [--ctor-args 'address(tokenA)|address(this)'] [--test-limit N] [--seq-len N] [--seed N] [--medusa-timeout S] [--select-only]
 *        [--out result.json] [--lock deploy/tools/tools.lock.json] [--keep-output <dir>]
 *
 * The image is AGENTSMITH_TOOLS_ROOT (or the lock's image_root). --select-only prints the selection (no tools run). Exit 0 when the
 * run completed (whatever the verdicts), 1 when any run ended in error, 2 on bad arguments.
 */
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { DEFAULT_CAMPAIGN, runRules, type Campaign, type FuzzTool } from "../apps/api/src/engine/fuzz-rules/run.js";
import { selectRules } from "../apps/api/src/engine/fuzz-rules/select.js";
import { loadSurface } from "../apps/api/src/engine/fuzz-rules/surface.js";
import "../apps/api/src/engine/tools/tool-host/register.js";

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const num = (n: string, d: number) => { const v = arg(n); return v === undefined ? d : Number(v); };
const project = arg("--project"); const contract = arg("--contract");
if (!project || !contract) { console.error("usage: --project <dir> --contract <Name> [...] (see the header of scripts/fuzz-rules.ts)"); process.exit(2); }
const rules = arg("--rules")?.split(",").map((s) => s.trim()).filter(Boolean);
const ctorArgs = arg("--ctor-args")?.split("|");
if (process.argv.includes("--select-only")) {
  const s = loadSurface(resolve(project), contract, arg("--file"));
  const r = selectRules(s, { only: rules, ctorArgs });
  console.log(JSON.stringify({ contract: s.contract, file: s.file, constructor: r.ctor, selection: r.selections.map((x) => ({ rule: x.rule, applicable: x.applicable, reasons: x.reasons, missing: x.missing })) }, null, 1));
  process.exit(0);
}
const tools = (arg("--tools")?.split(",") ?? ["medusa", "echidna"]) as FuzzTool[];
if (tools.some((t) => t !== "medusa" && t !== "echidna")) { console.error("--tools takes medusa and/or echidna"); process.exit(2); }
const d = DEFAULT_CAMPAIGN;
const campaign: Campaign = {
  medusa: { ...d.medusa, testLimit: num("--test-limit", d.medusa.testLimit), seqLen: num("--seq-len", d.medusa.seqLen), timeoutS: num("--medusa-timeout", d.medusa.timeoutS) },
  echidna: { ...d.echidna, testLimit: num("--test-limit", d.echidna.testLimit), seqLen: num("--seq-len", d.echidna.seqLen), seed: num("--seed", d.echidna.seed) },
  harnessWei: d.harnessWei,
};
const res = await runRules({ projectDir: resolve(project), contract, file: arg("--file"), rules, tools, campaign, ctorArgs, lockPath: arg("--lock") ? resolve(arg("--lock")!) : undefined, keepOutputDir: arg("--keep-output") });
const out = arg("--out"); if (out) writeFileSync(out, JSON.stringify(res, null, 1) + "\n");
console.log(JSON.stringify({ contract: res.contract, solc: res.solc, applicable: res.selection.filter((s) => s.applicable).map((s) => s.rule),
  runs: res.runs.map((r) => ({ rule: r.rule, tool: r.tool, verdict: r.verdict, ms: r.duration_ms, counterexample: r.counterexample, error: r.error })) }, null, 1));
process.exitCode = res.runs.some((r) => r.verdict === "error") ? 1 : 0;
