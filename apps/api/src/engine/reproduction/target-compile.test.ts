import { describe, expect, it } from "vitest";
import { profileSolcArgs, targetCompilePlan } from "./run-template.js";
import type { VerifiedTools } from "../tools/tools-image.js";
import type { CompileProfile } from "../../research-compile-profiles.js";

/**
 * M3 increment E (Foundry templates / compileTarget): the target is compiled with the DEPLOYED build profile (recorded solc +
 * via-IR/optimizer/evm + remappings), not the pragma-selected solc with defaults. Pure seams; no image, no solc. Real compilation is in
 * real-image-verified-compile.integration.test.ts.
 */
const img = (solc: Record<string, string>): VerifiedTools =>
  ({ ok: true, root: "/img", lockSha256: "0".repeat(64), slitherBin: "/img/slither", forgeBin: "/img/forge", solc: new Map(Object.entries(solc)), manifest: [] });
const profile = (over: Partial<CompileProfile> = {}): CompileProfile => ({
  solc_version: "0.8.28", via_ir: true, optimizer_enabled: true, optimizer_runs: 200, evm_version: "paris",
  remappings: [{ context: null, prefix: "@openzeppelin/", target: "lib/openzeppelin-contracts/", implicit: false }],
  ...over,
});
const src = (pragma: string) => Buffer.from(`// SPDX-License-Identifier: MIT\npragma solidity ${pragma};\ncontract C {}\n`);

describe("M3-E profileSolcArgs: every recorded setting becomes a solc flag; nothing omitted", () => {
  it("via-IR, optimizer, runs and evm map to flags; false/null are omitted (solc defaults), nothing invented", () => {
    expect(profileSolcArgs(profile())).toEqual(["--via-ir", "--optimize", "--optimize-runs", "200", "--evm-version", "paris"]);
    expect(profileSolcArgs(profile({ via_ir: false, optimizer_enabled: false, optimizer_runs: 0, evm_version: null }))).toEqual([]);
    expect(profileSolcArgs(profile({ via_ir: false }))).toEqual(["--optimize", "--optimize-runs", "200", "--evm-version", "paris"]);
  });
});

describe("M3-E targetCompilePlan: the verified profile drives solc, not the pragma", () => {
  it("with a profile: the recorded solc is the ONLY candidate (no pragma, no fallback); prefix = remappings + flags", () => {
    const plan = targetCompilePlan({ source: src("^0.8.0"), image: img({ "0.8.28": "/b/0.8.28", "0.8.30": "/b/0.8.30" }), context: { dependencyFiles: [], remappings: ["ignored/=x/"], profile: profile() } });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.candidates).toEqual(["0.8.28"]); // not the highest the pragma allows (0.8.30); the recorded one
    expect(plan.argsPrefix).toEqual(["@openzeppelin/=lib/openzeppelin-contracts/", "--via-ir", "--optimize", "--optimize-runs", "200", "--evm-version", "paris"]);
    expect(plan.argsPrefix).not.toContain("ignored/=x/"); // the profile's remappings replace the context's
  });

  it("a solc the image lacks is a clear failure naming the field", () => {
    const plan = targetCompilePlan({ source: src("^0.8.0"), image: img({ "0.8.30": "/b/0.8.30" }), context: { dependencyFiles: [], remappings: [], profile: profile({ solc_version: "0.8.28" }) } });
    expect(plan.ok).toBe(false);
    if (plan.ok) return;
    expect(plan.failure.detail).toContain("field: solc_version");
  });

  it("without a profile: the pre-existing pragma selection and the context's remappings are kept (temporary compat)", () => {
    const plan = targetCompilePlan({ source: src("^0.8.0"), image: img({ "0.8.28": "/b/0.8.28", "0.8.30": "/b/0.8.30" }), context: { dependencyFiles: [], remappings: ["@oz/=lib/oz/"] } });
    expect(plan.ok).toBe(true);
    if (!plan.ok) return;
    expect(plan.candidates[0]).toBe("0.8.30"); // highest the pragma allows
    expect(plan.argsPrefix).toEqual(["@oz/=lib/oz/"]);
    expect(plan.argsPrefix).not.toContain("--via-ir");
  });
});
