/**
 * RP-2 change 1 (eval/brief/RP-2/prereg.md, "Build profile, a wrapper"; RP-1 cases 4, 10, 11). DRAFT, awaiting Grok review.
 *
 * A wrapper around the FROZEN evaluator `runForgeTest` (apps/api/src/engine/tools/foundry.ts, sha256 86b9bab5…4b35, not edited) that
 * uses only its existing `compile: { profile }` option. One pre-declared second profile: `via_ir = true`, optimizer on, 200 runs.
 *
 *   (i)   The profile path of foundry.ts does not read the pragma, so the wrapper picks the solc itself: the HIGHEST pinned version that
 *         the vulnerable target's pragma(s), the FIXED twin's pragma(s) (review recommendation (c): the same profile goes on all four
 *         runs, so it must build both twins), every attempt .sol file's pragma(s) and forge-std's `>=0.6.2 <0.9.0` all allow (the
 *         parser is foundry's own solc-select.ts, unchanged). No common version → the default path (no profile). The fixed twin's
 *         pragma only bounds the version; it never takes part in the switch decision.
 *   (ii)  The DEFAULT build is RP-1's call exactly (no profile: foundry.ts's pragma path). The switch to the via_ir profile happens only
 *         when the FIRST run, the vulnerable twin's default build, fails to compile with "stack too deep". The fixed twin is never run
 *         before the decision, and nothing it does changes it. Whatever is decided goes on all four runs (two per twin).
 *   (iii) The build record carries, for the vulnerable and the fixed runs, the profile and its `profileSha256`
 *         (research-compile-profiles.ts canonical hash; null on the default path, which has no profile), for sentinel.json.
 *
 * The forge runner is injected (`Exec`), so the decision is unit-tested without forge; `realExec` binds it to runForgeTest.
 */
import type { CompileProfile } from "../../apps/api/src/research-compile-profiles.js";
import { profileSha256 } from "../../apps/api/src/research-compile-profiles.js";
import { pragmaPredicate, solidityPragmas } from "../../apps/api/src/engine/tools/solc-select.js";
import type { Run } from "./sentinel-rp1.js";
import { nameOf } from "./sentinel-rp1.js";

export const FORGE_STD_PRAGMA = ">=0.6.2 <0.9.0";
export const STACK_TOO_DEEP = /stack too deep/i;
/** the one pre-declared second profile; the forge-std remapping is bound by foundry.ts to the image's verified forge-std */
export const viaIrProfile = (solc: string): CompileProfile => ({ solc_version: solc, via_ir: true, optimizer_enabled: true, optimizer_runs: 200, evm_version: null, remappings: [{ context: null, prefix: "forge-std/", target: "lib/forge-std/src/", implicit: true }] });

/** what runForgeTest returns, reduced to the fields the wrapper reads */
export type RawRun = { ok: true; results: Array<{ test: string; passed: boolean; reason: string | null }> } | { ok: false; failure: { code: string; detail: string } };
export type Exec = (twin: "vulnerable" | "fixed", compile: { profile: CompileProfile } | null) => Promise<RawRun>;
export type SolcPick = { ok: true; version: string; pragmas: string[] } | { ok: false; detail: string };
export type BuildRecord = {
  schema: "agentsmith-rp2-build/1";
  mode: "default" | "via_ir";
  decided_by: "vulnerable default build";
  reason: string;
  default_probe: { built: boolean; code: string | null; stack_too_deep: boolean };
  solc_pick: SolcPick | null;
  runs: { vulnerable: { profile: CompileProfile | null; profileSha256: string | null }; fixed: { profile: CompileProfile | null; profileSha256: string | null } };
};

const parseV = (s: string) => s.split(".").map((x) => Number.parseInt(x, 10)) as [number, number, number];
const cmpV = (a: string, b: string) => { const x = parseV(a); const y = parseV(b); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };

/** (i) the highest pinned solc every pragma allows: the vulnerable target's, the fixed twin's, each attempt .sol file's, and forge-std's */
export function pickSolc(targetSource: string, fixedSource: string, attemptSources: string[], pinned: Iterable<string>): SolcPick {
  const pragmas = [FORGE_STD_PRAGMA, ...[targetSource, fixedSource, ...attemptSources].flatMap((s) => solidityPragmas(s))];
  const preds = pragmas.map((p) => pragmaPredicate(p));
  if (preds.some((p) => p === null)) return { ok: false, detail: `pragma not understood: ${pragmas.filter((_, i) => preds[i] === null).join("; ").slice(0, 200)}` };
  const ok = [...pinned].filter((v) => /^\d+\.\d+\.\d+$/.test(v) && preds.every((p) => p!(parseV(v)))).sort((a, b) => cmpV(b, a));
  return ok.length ? { ok: true, version: ok[0]!, pragmas } : { ok: false, detail: `no pinned solc (${[...pinned].join(", ")}) satisfies ${pragmas.join("; ").slice(0, 200)}` };
}

/** one evaluator result reduced to what the Sentinel's rule reads (as sentinel-rp1's `once`) */
export function toRun(r: RawRun): Run {
  if (!r.ok) return { built: false, code: r.failure.code, detail: r.failure.detail.slice(-1000), setUpFailed: false, results: [] };
  const results = r.results.map((x) => ({ name: nameOf(x.test), passed: x.passed, reason: x.reason })).sort((a, b) => a.name.localeCompare(b.name));
  return { built: true, code: null, setUpFailed: results.some((x) => x.name === "setUp" && !x.passed), results };
}
export const isStackTooDeep = (r: RawRun) => !r.ok && r.failure.code === "compile_failed" && STACK_TOO_DEEP.test(r.failure.detail);

/** (ii) the four runs: vulnerable default first; via_ir on all four only if that build failed with "stack too deep" */
export async function buildTwins(exec: Exec, ctx: { targetSource: string; fixedSource: string; attemptSources: string[]; pinned: Iterable<string> }): Promise<{ v: [Run, Run]; f: [Run, Run]; build: BuildRecord }> {
  const probe = await exec("vulnerable", null);
  const default_probe = { built: probe.ok, code: probe.ok ? null : probe.failure.code, stack_too_deep: isStackTooDeep(probe) };
  const record = (mode: BuildRecord["mode"], reason: string, solc_pick: SolcPick | null, profile: CompileProfile | null): BuildRecord => {
    const sha = profile ? profileSha256(profile) : null;
    return { schema: "agentsmith-rp2-build/1", mode, decided_by: "vulnerable default build", reason, default_probe, solc_pick, runs: { vulnerable: { profile, profileSha256: sha }, fixed: { profile, profileSha256: sha } } };
  };
  if (default_probe.stack_too_deep) {
    const pick = pickSolc(ctx.targetSource, ctx.fixedSource, ctx.attemptSources, ctx.pinned);
    if (pick.ok) {
      const profile = viaIrProfile(pick.version); const c = { profile };
      const v: [Run, Run] = [toRun(await exec("vulnerable", c)), toRun(await exec("vulnerable", c))];
      const f: [Run, Run] = [toRun(await exec("fixed", c)), toRun(await exec("fixed", c))];
      return { v, f, build: record("via_ir", "the vulnerable default build failed with stack too deep", pick, profile) };
    }
    // no solc for the profile: stay on the default path, whose vulnerable build already failed (NOT PROVEN, build failed)
    const v: [Run, Run] = [toRun(probe), toRun(await exec("vulnerable", null))];
    const f: [Run, Run] = [toRun(await exec("fixed", null)), toRun(await exec("fixed", null))];
    return { v, f, build: record("default", `stack too deep, but no via_ir profile: ${pick.detail}`, pick, null) };
  }
  const v: [Run, Run] = [toRun(probe), toRun(await exec("vulnerable", null))];
  const f: [Run, Run] = [toRun(await exec("fixed", null)), toRun(await exec("fixed", null))];
  return { v, f, build: record("default", default_probe.built ? "the vulnerable default build compiled" : `the vulnerable default build failed (${default_probe.code}), not with stack too deep`, null, null) };
}

/** bind `Exec` to the frozen runForgeTest with the same call sentinel-rp1 makes (pinned image, sandbox, offline, matchTest ".") */
export async function realExec(input: { targetPath: string; vulnerable: Buffer; fixed: Buffer; support: Array<{ path: string; content: Buffer }>; testFiles: Array<{ path: string; content: Buffer }>; toolsRoot: string }): Promise<{ exec: Exec; pinned: string[] } | { error: string }> {
  const { verifyToolsImage } = await import("../../apps/api/src/engine/tools/tools-image.js");
  const image = verifyToolsImage(input.toolsRoot);
  if (!image.ok) return { error: "the pinned tools image does not verify" };
  await import("../../apps/api/src/engine/tools/tool-host/register.js");
  const { runForgeTest } = await import("../../apps/api/src/engine/tools/foundry.js");
  const exec: Exec = async (twin, compile) => {
    const r = await runForgeTest({ files: [{ path: input.targetPath, content: twin === "vulnerable" ? input.vulnerable : input.fixed }, ...input.support], test: { files: input.testFiles, matchTest: "." }, forgeBin: image.forgeBin, solcBin: "", image, timeoutMs: 900_000, ...(compile ? { compile } : {}) });
    return r.ok ? { ok: true, results: r.results } : { ok: false, failure: { code: r.failure.code, detail: r.failure.detail } };
  };
  return { exec, pinned: [...image.solc.keys()] };
}
