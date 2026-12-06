import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { materialise, runFixed, SANDBOX_SNAPSHOT, sha256 } from "../../tools/run-tool.js";
import type { VerifiedTools } from "../../tools/tools-image.js";
import type { AbiEntry } from "../template-author.js";
import { configSettings, FOUNDRY_ENGINE_2, planSolc, resolveClosure, settingsArgs, type Abstain2, type ClosureEntry, type CompilerSettings, type Layout, type Remapping, type SourceFile } from "./project.js";

/**
 * FOUNDRY/2 (candidate), the compile half: the target contract of a multi-file project, compiled in the C4 sandbox (verified image, no
 * network, read-only sources) from ONLY its import closure, with the remappings and solc the project half chose. Differences from the
 * frozen `compileTarget` (run-template.ts), each one a cause of the Phase B abstentions (eval/brief/FOUNDRY-2/README.md):
 *   - the closure is resolved from the whole snapshot (the frozen cycle step passes the target file alone);
 *   - solc gets `--allow-paths <snapshot mount>`: without it every solc before 0.8.8 refuses a remapped file ("File outside of allowed
 *     directories"), which was 25 of the 31 Phase B compile abstentions;
 *   - solc is chosen from every closure file's pragma, not the target's alone;
 *   - the project config's optimizer / via-IR / evm settings are applied where present, and a "Stack too deep" is retried with the
 *     optimizer, then with via-IR where that solc has it (recorded as `stack_retry`);
 *   - every failure is a named abstention (`import_unresolved`, `solc_not_pinned`, `pragma_conflict`, `compile_error` with the first
 *     compiler error, ...), never `old_solidity_not_compiled`.
 * The success shape is the frozen `CompiledTarget` plus a `project` record, so the frozen template author and forge runner take it as is.
 */
export const MAX_SOLC_ATTEMPTS = 3;
export type ProjectRecord = {
  engine: typeof FOUNDRY_ENGINE_2; layout: Layout; root: string; target_unit: string; closure: ClosureEntry[]; closure_sha256: string;
  remappings: Remapping[]; settings: CompilerSettings; settings_skipped: string[]; case_folded: Array<{ import: string; unit: string; path: string }>;
  pragmas: Array<{ unit: string; pragmas: string[] }>;
  /** set when the plain compile hit "Stack too deep" and a retry with the optimizer (and via-IR) compiled it */ stack_retry: null | "optimize" | "optimize+via-ir";
};
export type ProjectCompiled = {
  ok: true; abi: AbiEntry[]; bytecode: string; solc: string; solcSha256: string; sourceSha256: string; stdoutSha256: string; args: string[]; exitCode: number | null;
  failedAttempts: Array<{ solc: string; detail: string }>; contracts?: Record<string, { bin: string }>; project: ProjectRecord;
};
export type ProjectCompileFailure = { ok: false; abstain: Abstain2; failedAttempts: Array<{ solc: string; detail: string }>; project: Partial<ProjectRecord> };

const viaIrCapable = (v: string) => { const [a, b, c] = v.split(".").map(Number) as [number, number, number]; return a > 0 || b > 8 || (b === 8 && c >= 13); };
/** the first compiler error and its location (`--> file:line:col`), never the quoted source line */
const firstError = (stderr: string): string => {
  const lines = stderr.split("\n"); const i = lines.findIndex((l) => /(^|\s)(\w*Error|Error):/.test(l));
  if (i < 0) return (stderr.trim().split("\n").slice(-1)[0] ?? "").slice(0, 400);
  const at = /^\s*-->/.test(lines[i + 1] ?? "") ? ` ${lines[i + 1]!.trim()}` : "";
  return `${lines[i]!.trim()}${at}`.replace(/\s+/g, " ").slice(0, 400);
};

export async function compileProject(input: {
  files: readonly SourceFile[]; path: string; contract: string; image: VerifiedTools; timeoutMs?: number;
  /** remappings the caller already knows (e.g. a dependency manifest's), after the project's own */ remappings?: readonly string[];
  withContracts?: boolean;
}): Promise<ProjectCompiled | ProjectCompileFailure> {
  const failedAttempts: Array<{ solc: string; detail: string }> = [];
  const cl = resolveClosure(input.files, input.path, input.remappings ? { callerRemappings: input.remappings } : {});
  if (!cl.ok) return { ok: false, abstain: cl.abstain, failedAttempts, project: { engine: FOUNDRY_ENGINE_2 } };
  const byPath = new Map(input.files.map((f) => [f.path.replace(/\\/g, "/").replace(/^\.\//, ""), f.content] as const));
  const sources = cl.units.map((u) => ({ unit: u.unit, path: u.path, content: byPath.get(u.path)! }));
  const settings = configSettings(input.files, cl.layout);
  const targetUnit = cl.units.find((u) => u.path === input.path.replace(/^\.\//, ""))!.unit;
  const base: Partial<ProjectRecord> = { engine: FOUNDRY_ENGINE_2, layout: cl.layout, root: cl.root, target_unit: targetUnit, closure: cl.units, remappings: cl.remappings, settings, case_folded: cl.caseFolded,
    closure_sha256: sha256(cl.units.map((u) => `${u.unit}\t${u.sha256}\n`).join("")) };
  const plan = planSolc(sources.map((s) => ({ unit: s.unit, text: s.content.toString("utf8") })), [...input.image.solc.keys()], settings.solc);
  if (!plan.ok) return { ok: false, abstain: plan.abstain, failedAttempts, project: base };
  base.pragmas = plan.pragmas;
  const remapArgs = cl.remappings.map((r) => `${r.context ? `${r.context}:` : ""}${r.prefix}=${r.target}`);
  // only the closure, under its unit names (a case-folded import is materialised under the spelling the import uses)
  const work = materialise(sources.map((s) => ({ path: s.unit, content: s.content })));
  const home = mkdtempSync(join(tmpdir(), "agentsmith-tool-home-"));
  try {
    for (const v of plan.candidates.slice(0, MAX_SOLC_ATTEMPTS)) {
      const bin = input.image.solc.get(v)!; const st = settingsArgs(settings, v);
      // "Stack too deep": retried with the optimizer, then (solc >= 0.8.13) with via-IR as well; recorded as `stack_retry`
      const retries: Array<{ tag: ProjectRecord["stack_retry"]; flags: string[] }> = [{ tag: null, flags: st.args }];
      if (!st.args.includes("--optimize")) retries.push({ tag: "optimize", flags: [...st.args, "--optimize"] });
      if (!st.args.includes("--via-ir") && viaIrCapable(v)) retries.push({ tag: "optimize+via-ir", flags: [...st.args.filter((a) => a !== "--optimize"), "--optimize", "--via-ir"] });
      for (const [i, step] of retries.entries()) {
        const args = [...remapArgs, "--allow-paths", SANDBOX_SNAPSHOT, ...step.flags, "--combined-json", "abi,bin", targetUnit];
        const r = await runFixed(bin, args, { cwd: work.dir, timeoutMs: input.timeoutMs ?? 120_000, home, sandbox: { image: input.image.root } });
        if (r.spawnError) return { ok: false, abstain: { code: "tool_failed", reason: `${r.spawnError}: ${r.stderr.slice(0, 300)}` }, failedAttempts, project: base };
        if (r.timedOut) return { ok: false, abstain: { code: "timeout", reason: `solc ${v} timed out` }, failedAttempts, project: base };
        let doc: { contracts?: Record<string, { abi?: unknown; bin?: string }> } | null = null;
        try { doc = JSON.parse(r.stdout); } catch { doc = null; }
        const stderr = r.stderr.split(work.dir).join("<project>");
        if (r.exitCode !== 0 || !doc?.contracts) {
          const detail = firstError(stderr) || `exit ${r.exitCode}`; failedAttempts.push({ solc: `${v}${step.tag ? `+${step.tag}` : ""}`, detail });
          if (/Stack too deep/i.test(stderr) && i + 1 < retries.length) continue;
          break;
        }
        const entry = doc.contracts[`${targetUnit}:${input.contract}`];
        if (!entry) {
          const here = Object.keys(doc.contracts).filter((k) => k.startsWith(`${targetUnit}:`)).map((k) => k.slice(targetUnit.length + 1));
          return { ok: false, abstain: { code: "contract_not_found", reason: `${input.contract} is not a contract of ${input.path} (it declares: ${here.join(", ") || "none"})` }, failedAttempts, project: base };
        }
        const abi = (typeof entry.abi === "string" ? JSON.parse(entry.abi) : entry.abi) as AbiEntry[];
        const contracts = input.withContracts ? { contracts: Object.fromEntries(Object.entries(doc.contracts).map(([k, c]) => [k, { bin: String(c.bin ?? "") }])) } : {};
        const project: ProjectRecord = { ...(base as ProjectRecord), pragmas: plan.pragmas, settings_skipped: st.skipped, stack_retry: step.tag };
        return { ok: true, ...contracts, abi, bytecode: String(entry.bin ?? ""), solc: v, solcSha256: input.image.manifest.find((m) => m.name === "solc" && m.version === v)!.sha256,
          sourceSha256: sha256(byPath.get(input.path.replace(/^\.\//, ""))!), stdoutSha256: sha256(r.stdout), args, exitCode: r.exitCode, failedAttempts, project };
      }
    }
    const last = failedAttempts[failedAttempts.length - 1];
    return { ok: false, abstain: { code: "compile_error", reason: `solc ${plan.candidates.slice(0, MAX_SOLC_ATTEMPTS).join(", ")} did not compile ${input.path}: ${last?.detail ?? "no output"}` }, failedAttempts, project: base };
  } finally { work.cleanup(); rmSync(home, { recursive: true, force: true }); }
}
