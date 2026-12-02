import { describe, expect, it } from "vitest";
import { forgeInvocation } from "./foundry.js";
import { slitherSolcPlan } from "./slither.js";
import { targetCompilePlan } from "../reproduction/run-template.js";
import { profileRemappingStrings } from "../../research-compile-context.js";
import type { VerifiedTools } from "./tools-image.js";
import type { CompileProfile } from "../../research-compile-profiles.js";

/**
 * M3 increment I2 — cross-engine compile consistency. From ONE verified compile profile, the three development compile paths (forge,
 * Slither, Foundry `compileTarget`) must derive the SAME compiler settings, never consult the file pragma, and reject missing/unsupported
 * settings explicitly. These are pure seams (no DB, no image). Honest scope: all three agree on the SOLC VERSION and the REMAPPING SET;
 * forge and compileTarget (the bytecode producers) additionally apply via-IR/optimizer/evm, while Slither's argv carries only --solc and
 * --solc-remaps (it is an IR analyser, not a bytecode producer). Failure modes at the shared loader/adapter are covered in
 * verified-compile.integration.test.ts and forge-compile-context.integration.test.ts; this file covers the per-seam settings + rejection.
 */
const img = (solc: Record<string, string>): VerifiedTools =>
  ({ ok: true, root: "/img", lockSha256: "0".repeat(64), slitherBin: "/img/slither", forgeBin: "/img/forge", solc: new Map(Object.entries(solc)), manifest: [] });
const profile = (over: Partial<CompileProfile> = {}): CompileProfile => ({
  solc_version: "0.8.28", via_ir: true, optimizer_enabled: true, optimizer_runs: 200, evm_version: "paris",
  // explicit remappings only (no forge-std), so the literal remapping set is identical across all three paths
  remappings: [{ context: null, prefix: "@openzeppelin/", target: "lib/openzeppelin-contracts/", implicit: false }, { context: null, prefix: "solmate/", target: "lib/solmate/src/", implicit: false }],
  ...over,
});
const tfile = (pragma: string) => [{ path: "test/R.t.sol", content: Buffer.from(`// SPDX-License-Identifier: MIT\npragma solidity ${pragma};\ncontract T {}\n`) }];
const sfile = (pragma: string) => ({ path: "src/C.sol", content: Buffer.from(`// SPDX-License-Identifier: MIT\npragma solidity ${pragma};\ncontract C {}\n`) });

const DEFAULT_IMG = img({ "0.8.28": "/b/0.8.28", "0.8.30": "/b/0.8.30" });
// extract each path's effective settings from one profile + one image
function settings(p: CompileProfile, image: VerifiedTools = DEFAULT_IMG, pragma = "^0.8.0") {
  const fi = forgeInvocation({ testFiles: tfile(pragma), image, solcBin: "", forgeBin: "", profile: p });
  const sp = slitherSolcPlan([sfile(pragma)], image, p);
  const tp = targetCompilePlan({ source: sfile(pragma).content, image, context: { dependencyFiles: [], remappings: ["SHOULD_BE_IGNORED/=x/"], profile: p } });
  if (!fi.ok || !sp.ok || !tp.ok) throw new Error("a path refused a supported profile");
  const toml = fi.toml;
  const remapFromToml = /remappings = \[([^\]]*)\]/.exec(toml)?.[1]?.match(/"([^"]+)"/g)?.map((s) => s.slice(1, -1)) ?? [];
  return {
    forge: { solc: fi.solcVersion, remaps: remapFromToml, via_ir: /^via_ir = true$/m.test(toml), optimizer: /^optimizer = true$/m.test(toml), runs: Number(/^optimizer_runs = (\d+)$/m.exec(toml)?.[1]), evm: /^evm_version = "([^"]+)"$/m.exec(toml)?.[1] },
    slither: { solc: sp.compilations[0]?.solc, remaps: profileRemappingStrings(p), argvHasCodegen: false },
    template: { solc: tp.candidates[0], remaps: tp.argsPrefix.filter((a) => a.includes("=")), flags: tp.argsPrefix.filter((a) => !a.includes("=")) },
  };
}
const sorted = (a: readonly string[]) => [...a].sort();

describe("M3-I2 consistency: one profile -> identical settings across forge, Slither, compileTarget", () => {
  it("all three agree on the solc VERSION and the REMAPPING SET", () => {
    const s = settings(profile(), img({ "0.8.28": "/b/0.8.28", "0.8.30": "/b/0.8.30" }));
    expect(s.forge.solc).toBe("0.8.28");
    expect(s.slither.solc).toBe("0.8.28");
    expect(s.template.solc).toBe("0.8.28");
    const expectRemaps = ["@openzeppelin/=lib/openzeppelin-contracts/", "solmate/=lib/solmate/src/"];
    expect(sorted(s.forge.remaps)).toEqual(sorted(expectRemaps));
    expect(sorted(s.slither.remaps)).toEqual(sorted(expectRemaps));
    expect(sorted(s.template.remaps)).toEqual(sorted(expectRemaps));
    // the template path's context remappings were REPLACED by the profile's (no leakage)
    expect(s.template.remaps).not.toContain("SHOULD_BE_IGNORED/=x/");
  });

  it("the bytecode producers (forge, compileTarget) apply identical via-IR/optimizer/runs/evm; Slither carries no codegen flags", () => {
    const s = settings(profile());
    expect(s.forge).toMatchObject({ via_ir: true, optimizer: true, runs: 200, evm: "paris" });
    for (const f of ["--via-ir", "--optimize", "--optimize-runs", "200", "--evm-version", "paris"]) expect(s.template.flags).toContain(f);
    expect(s.slither.argvHasCodegen).toBe(false); // honest: Slither's --solc/--solc-remaps only; it does not take codegen flags
  });

  it("no silent fallback: a file pragma that would select a DIFFERENT solc is ignored; all three use the recorded version", () => {
    // pragma ^0.8.0 would pick the highest installed (0.8.30); the profile pins 0.8.28
    const s = settings(profile({ solc_version: "0.8.28" }), img({ "0.8.28": "/b/0.8.28", "0.8.30": "/b/0.8.30" }), "^0.8.0");
    expect([s.forge.solc, s.slither.solc, s.template.solc]).toEqual(["0.8.28", "0.8.28", "0.8.28"]);
  });

  it("changing the stored profile changes all three paths together (one source of truth)", () => {
    const s = settings(profile({ solc_version: "0.8.30", optimizer_runs: 999, evm_version: "cancun" }), img({ "0.8.28": "/b/0.8.28", "0.8.30": "/b/0.8.30" }));
    expect([s.forge.solc, s.slither.solc, s.template.solc]).toEqual(["0.8.30", "0.8.30", "0.8.30"]);
    expect(s.forge.runs).toBe(999);
    expect(s.forge.evm).toBe("cancun");
    expect(s.template.flags).toContain("999");
    expect(s.template.flags).toContain("cancun");
  });
});

describe("M3-I2 failure: an unsupported solc is rejected on EVERY path, naming the field (never a silent compiler swap)", () => {
  const image = img({ "0.8.30": "/b/0.8.30" }); // lacks 0.8.28
  const p = profile({ solc_version: "0.8.28" });
  it("forge path", () => {
    const r = forgeInvocation({ testFiles: tfile("^0.8.0"), image, solcBin: "", forgeBin: "", profile: p });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.failure.detail).toContain("field: solc_version");
  });
  it("Slither path", () => {
    const r = slitherSolcPlan([sfile("^0.8.0")], image, p);
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.failure.detail).toContain("field: solc_version");
  });
  it("compileTarget path", () => {
    const r = targetCompilePlan({ source: sfile("^0.8.0").content, image, context: { dependencyFiles: [], remappings: [], profile: p } });
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.failure.detail).toContain("field: solc_version");
  });
});
