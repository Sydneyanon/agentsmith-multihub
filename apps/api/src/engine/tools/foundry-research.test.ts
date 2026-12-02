import { describe, expect, it } from "vitest";
import { forgeInvocation, researchFoundryToml } from "./foundry.js";
import type { VerifiedTools } from "./tools-image.js";
import type { CompileProfile } from "../../research-compile-profiles.js";

/**
 * M3 increment C (Forge): the generated foundry.toml comes from the VERIFIED compile profile, not the test pragma or bare defaults. These
 * are pure (no DB, no real forge): they pin what forge receives. The adapter + failure modes are in forge-compile-context.integration.test.ts.
 */
const img = (solc: Record<string, string>, forgeStdSrc?: string): VerifiedTools =>
  ({ ok: true, root: "/img", lockSha256: "0".repeat(64), slitherBin: "/img/slither", forgeBin: "/img/forge", solc: new Map(Object.entries(solc)), manifest: [], ...(forgeStdSrc ? { forgeStdSrc } : {}) });
const profile = (over: Partial<CompileProfile> = {}): CompileProfile => ({
  solc_version: "0.8.24", via_ir: true, optimizer_enabled: true, optimizer_runs: 200, evm_version: "paris",
  remappings: [{ context: null, prefix: "@openzeppelin/", target: "lib/openzeppelin-contracts/", implicit: false }, { context: null, prefix: "forge-std/", target: "lib/forge-std/src/", implicit: true }],
  ...over,
});
const tFile = (pragma: string) => [{ path: "test/Repro.t.sol", content: Buffer.from(`// SPDX-License-Identifier: MIT\npragma solidity ${pragma};\ncontract T {}\n`) }];

describe("M3-C researchFoundryToml: every verified setting is rendered; nothing omitted or silently replaced", () => {
  it("renders solc/via_ir/optimizer/optimizer_runs/evm and both remappings (forge-std bound to the image)", () => {
    const toml = researchFoundryToml(profile(), "/img/solc/0.8.24/solc", true, "/img/forge-std/src");
    expect(toml).toMatch(/^solc = "\/img\/solc\/0\.8\.24\/solc"$/m);
    expect(toml).toMatch(/^via_ir = true$/m);
    expect(toml).toMatch(/^optimizer = true$/m);
    expect(toml).toMatch(/^optimizer_runs = 200$/m);
    expect(toml).toMatch(/^evm_version = "paris"$/m);
    // explicit remapping verbatim; forge-std prefix preserved but bound to the verified image copy, with allow_paths
    expect(toml).toContain('"@openzeppelin/=lib/openzeppelin-contracts/"');
    expect(toml).toContain('"forge-std/=/img/forge-std/src/"');
    expect(toml).toMatch(/^allow_paths = \["\/img\/forge-std\/src"\]$/m);
    // sandbox security identical to the base toml
    expect(toml).toMatch(/^ffi = false$/m); expect(toml).toMatch(/^fs_permissions = \[\]$/m);
    expect(toml).toMatch(/^offline = true$/m); expect(toml).toMatch(/^auto_detect_solc = false$/m);
  });

  it("via_ir off / optimizer off / no evm_version are rendered faithfully (false is not dropped)", () => {
    const toml = researchFoundryToml(profile({ via_ir: false, optimizer_enabled: false, optimizer_runs: 0, evm_version: null }), "/b/solc", true, "/img/fs");
    expect(toml).toMatch(/^via_ir = false$/m);
    expect(toml).toMatch(/^optimizer = false$/m);
    expect(toml).toMatch(/^optimizer_runs = 0$/m);
    expect(toml).not.toMatch(/^evm_version =/m);
  });

  it("changing the stored profile changes the generated config (one source of truth)", () => {
    const a = researchFoundryToml(profile({ optimizer_runs: 200 }), "/b/solc", true, "/img/fs");
    const b = researchFoundryToml(profile({ optimizer_runs: 999 }), "/b/solc", true, "/img/fs");
    expect(a).not.toBe(b);
    expect(b).toMatch(/^optimizer_runs = 999$/m);
  });
});

describe("M3-C forgeInvocation: the verified profile drives solc; the pragma is not consulted", () => {
  it("uses the profile's EXACT solc, not what the pragma would select (no hidden derivation)", () => {
    // image has 0.8.24 and 0.8.13; a ^0.8.0 pragma would select the highest (0.8.24). The profile pins 0.8.13 -> 0.8.13 wins.
    const inv = forgeInvocation({ testFiles: tFile("^0.8.0"), image: img({ "0.8.24": "/b/0.8.24", "0.8.13": "/b/0.8.13" }, "/img/fs"), solcBin: "", forgeBin: "", profile: profile({ solc_version: "0.8.13" }) });
    expect(inv.ok).toBe(true);
    if (!inv.ok) return;
    expect(inv.solcVersion).toBe("0.8.13");
    expect(inv.solcBin).toBe("/b/0.8.13");
    expect(inv.forgeBin).toBe("/img/forge");
    expect(inv.toml).toMatch(/^via_ir = true$/m); // the research toml, not the bare pragma toml
  });

  it("a verified profile requires the image; a solc the image lacks is a clear failure naming the field", () => {
    expect(forgeInvocation({ testFiles: tFile("^0.8.0"), solcBin: "", forgeBin: "", profile: profile() })).toMatchObject({ ok: false, failure: { code: "input_invalid" } });
    const miss = forgeInvocation({ testFiles: tFile("^0.8.0"), image: img({ "0.8.19": "/b/0.8.19" }), solcBin: "", forgeBin: "", profile: profile({ solc_version: "0.8.24" }) });
    expect(miss.ok).toBe(false);
    if (miss.ok) return;
    expect(miss.failure.detail).toContain("field: solc_version");
  });

  it("historical/compat path (no profile) keeps the pragma-derived behavior and the base toml", () => {
    const inv = forgeInvocation({ testFiles: tFile("^0.8.0"), image: img({ "0.8.24": "/b/0.8.24" }), solcBin: "", forgeBin: "" });
    expect(inv.ok).toBe(true);
    if (!inv.ok) return;
    expect(inv.solcVersion).toBe("0.8.24"); // chosen from the pragma
    expect(inv.toml).not.toMatch(/^via_ir =/m); // base foundryToml carries no profile settings
  });
});
