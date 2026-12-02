import { describe, expect, it } from "vitest";
import { canonicalType, functionSignature, selectorsOfAbi, validateFacetSelectors, validateRecipeShape, type UsxDeploymentRecipe } from "./research-deployment-recipe-schema.js";

/** USX slice I3a: the deployment-recipe schema, its well-formedness + no-real-secret guard, and function-selector derivation. Pure. */
const PROF = "a".repeat(64);
const prov = { source: "derived_from_scripts", file: "script/Deploy.s.sol", line: 10 } as const;
const baseRecipe = (over: Partial<UsxDeploymentRecipe> = {}): UsxDeploymentRecipe => ({
  protocol: "usx", profile_sha256: PROF,
  contracts: [
    { name: "TreasuryDiamond", kind: "diamond", address_label: "diamond", provenance: prov },
    { name: "AssetManagerAllocatorFacet", kind: "facet", path: "src/AssetManagerAllocatorFacet.sol", address_label: "facetA", provenance: prov },
  ],
  proxies: [], roles: [], facets: [{ diamond: "TreasuryDiamond", facet: "AssetManagerAllocatorFacet", selectors: ["a9059cbb"], provenance: prov }],
  ...over,
});

describe("I3a selector derivation matches solc (keccak of the canonical signature)", () => {
  it("computes 4-byte selectors, expanding tuples canonically", () => {
    expect(functionSignature({ name: "transfer", inputs: [{ type: "address" }, { type: "uint256" }] })).toBe("transfer(address,uint256)");
    expect(selectorsOfAbi([{ type: "function", name: "transfer", inputs: [{ type: "address" }, { type: "uint256" }] }])).toEqual(["a9059cbb"]);
    // tuple + tuple[] expand to the exact solc signature
    expect(canonicalType({ type: "tuple", components: [{ type: "address" }, { type: "uint256" }] })).toBe("(address,uint256)");
    expect(canonicalType({ type: "tuple[]", components: [{ type: "address" }, { type: "uint256" }] })).toBe("(address,uint256)[]");
    expect(functionSignature({ name: "cut", inputs: [{ type: "tuple[]", components: [{ type: "address" }, { type: "bytes4[]" }] }] })).toBe("cut((address,bytes4[])[])");
    // only functions contribute (events/constructors ignored)
    expect(selectorsOfAbi([{ type: "event", name: "E", inputs: [] }, { type: "constructor", inputs: [{ type: "address" }] }, { type: "function", name: "x", inputs: [] }])).toEqual([selectorsOfAbi([{ type: "function", name: "x", inputs: [] }])[0]]);
  });
});

describe("I3a validateRecipeShape: well-formed + provenance + no real secrets", () => {
  it("accepts a well-formed recipe", () => { expect(validateRecipeShape(baseRecipe())).toEqual([]); });

  it("requires a profile link and provenance on every element", () => {
    expect(validateRecipeShape(baseRecipe({ profile_sha256: "nope" }))).toContain("profile_sha256 must be a 64-hex string (the compile profile this recipe builds under)");
    const noProv = baseRecipe(); (noProv.contracts[0] as { provenance?: unknown }).provenance = { source: "guessed" };
    expect(validateRecipeShape(noProv).some((e) => e.includes("missing/invalid provenance"))).toBe(true);
  });

  it("references must resolve to declared contracts", () => {
    const r = baseRecipe({ roles: [{ contract: "Ghost", role: "ADMIN", account_label: "owner", provenance: prov }] });
    expect(validateRecipeShape(r).some((e) => e.includes("references unknown contract Ghost"))).toBe(true);
  });

  it("rejects a private-key-shaped value in an address/account field (never record a real key)", () => {
    const key = "0x" + "1".repeat(64);
    const r = baseRecipe({ roles: [{ contract: "TreasuryDiamond", role: "ADMIN", account_label: key, provenance: prov }] });
    expect(validateRecipeShape(r).some((e) => e.includes("looks like a private key"))).toBe(true);
  });

  it("facet selectors must be 4-byte lower-hex", () => {
    const r = baseRecipe(); r.facets[0]!.selectors = ["0xa9059cbb", "ZZZZ"];
    const errs = validateRecipeShape(r);
    expect(errs.some((e) => e.includes("not a 4-byte lower-hex selector"))).toBe(true);
  });
});

describe("I3a validateFacetSelectors: the declared cut must match the compiled ABI (static, no deployment)", () => {
  const abi = [{ type: "function", name: "transfer", inputs: [{ type: "address" }, { type: "uint256" }] }, { type: "function", name: "approve", inputs: [{ type: "address" }, { type: "uint256" }] }];
  it("passes when the declared selectors exactly equal the ABI's function selectors", () => {
    const sels = selectorsOfAbi(abi);
    const r = baseRecipe({ facets: [{ diamond: "TreasuryDiamond", facet: "AssetManagerAllocatorFacet", selectors: sels, provenance: prov }] });
    expect(validateFacetSelectors(r, [{ facet: "AssetManagerAllocatorFacet", abi }])).toEqual([]);
  });
  it("flags a declared selector absent from the ABI, and an ABI selector missing from the recipe", () => {
    const r = baseRecipe({ facets: [{ diamond: "TreasuryDiamond", facet: "AssetManagerAllocatorFacet", selectors: ["a9059cbb", "deadbeef"], provenance: prov }] });
    const issues = validateFacetSelectors(r, [{ facet: "AssetManagerAllocatorFacet", abi }]);
    expect(issues.some((i) => i.code === "missing_from_abi" && i.detail.includes("deadbeef"))).toBe(true);
    expect(issues.some((i) => i.code === "missing_from_recipe")).toBe(true); // approve() not declared
  });
  it("detects a selector claimed by two facets of one diamond (unique selector->facet required)", () => {
    const r = baseRecipe({
      contracts: [...baseRecipe().contracts, { name: "RewardDistributorFacet", kind: "facet", address_label: "facetB", provenance: prov }],
      facets: [
        { diamond: "TreasuryDiamond", facet: "AssetManagerAllocatorFacet", selectors: ["a9059cbb"], provenance: prov },
        { diamond: "TreasuryDiamond", facet: "RewardDistributorFacet", selectors: ["a9059cbb"], provenance: prov },
      ],
    });
    const issues = validateFacetSelectors(r, [{ facet: "AssetManagerAllocatorFacet", abi: [abi[0]!] }, { facet: "RewardDistributorFacet", abi: [abi[0]!] }]);
    expect(issues.some((i) => i.code === "selector_collision")).toBe(true);
  });
});
