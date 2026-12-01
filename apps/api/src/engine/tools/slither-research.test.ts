import { describe, expect, it } from "vitest";
import { SLITHER_ARGS, slitherSolcPlan } from "./slither.js";
import { profileRemappingStrings } from "../../research-compile-context.js";
import type { VerifiedTools } from "./tools-image.js";
import type { CompileProfile } from "../../research-compile-profiles.js";

/**
 * M3 increment D (Slither): with a VERIFIED compile profile, one recorded solc compiles every file (no per-file pragma, no fallback) and
 * the profile's recorded remappings are used. Pure (no DB, no real slither): pins what Slither receives. Adapter + failure modes are in
 * verified-compile.integration.test.ts.
 */
const img = (solc: Record<string, string>): VerifiedTools =>
  ({ ok: true, root: "/img", lockSha256: "0".repeat(64), slitherBin: "/img/slither", forgeBin: "/img/forge", solc: new Map(Object.entries(solc)), manifest: [] });
const profile = (over: Partial<CompileProfile> = {}): CompileProfile => ({
  solc_version: "0.8.24", via_ir: true, optimizer_enabled: true, optimizer_runs: 200, evm_version: "paris",
  remappings: [{ context: null, prefix: "@openzeppelin/", target: "lib/openzeppelin-contracts/", implicit: false }, { context: null, prefix: "forge-std/", target: "lib/forge-std/src/", implicit: true }],
  ...over,
});
const f = (path: string, pragma: string) => ({ path, content: Buffer.from(`// SPDX-License-Identifier: MIT\npragma solidity ${pragma};\ncontract C {}\n`) });

describe("M3-D slitherSolcPlan: the verified profile picks one solc for every file", () => {
  it("every file uses the profile's EXACT solc, one candidate, no fallback — regardless of the file's pragma", () => {
    const image = img({ "0.8.24": "/b/0.8.24", "0.8.19": "/b/0.8.19" });
    // two files with different pragmas that would pick different solc versions; the profile pins 0.8.19 for both.
    const plan = slitherSolcPlan([f("src/A.sol", "^0.8.0"), f("src/B.sol", "0.8.24")], image, profile({ solc_version: "0.8.19" }));
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    for (const p of ["src/A.sol", "src/B.sol"]) {
      expect(plan.solcFor.get(p)).toEqual(["/b/0.8.19"]); // one candidate -> no lower-version fallback
      expect(plan.compilations.find((c) => c.path === p)?.solc).toBe("0.8.19");
    }
  });

  it("a solc the pinned image lacks is a clear failure naming the field (not a silent omission)", () => {
    const plan = slitherSolcPlan([f("src/A.sol", "^0.8.0")], img({ "0.8.19": "/b/0.8.19" }), profile({ solc_version: "0.8.24" }));
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.failure.detail).toContain("field: solc_version");
  });

  it("without a profile, the pre-existing per-file pragma selection is kept (documented temporary compat)", () => {
    const plan = slitherSolcPlan([f("src/A.sol", "^0.8.0")], img({ "0.8.24": "/b/0.8.24", "0.8.19": "/b/0.8.19" }));
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    // the pragma ^0.8.0 selects the highest pinned (0.8.24); compat behaviour unchanged
    expect(plan.compilations.find((c) => c.path === "src/A.sol")?.solc).toBe("0.8.24");
  });

  it("the profile's recorded remappings (explicit + implicit) are what Slither's --solc-remaps carries", () => {
    const remaps = profileRemappingStrings(profile());
    expect(remaps).toContain("@openzeppelin/=lib/openzeppelin-contracts/");
    expect(remaps).toContain("forge-std/=lib/forge-std/src/");
    const args = SLITHER_ARGS("src", "/b/0.8.24", remaps);
    expect(args).toContain("--solc-remaps");
    expect(args[args.indexOf("--solc-remaps") + 1]).toBe("@openzeppelin/=lib/openzeppelin-contracts/ forge-std/=lib/forge-std/src/");
  });
});
