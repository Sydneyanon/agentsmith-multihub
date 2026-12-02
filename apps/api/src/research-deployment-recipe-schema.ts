import { selectorOf } from "./engine/enforcement/abi.js";
import type { DeploymentRecipe } from "./research-deployment-recipes.js";

/**
 * USX slice I3a — the deployment-recipe SCHEMA and STATIC validation (no script execution; G-D4 is a separate permission). A recipe
 * records how the protocol is assembled — contracts, proxy↔implementation links, initializer calldata, role grants, the diamond
 * facet→selector table, and test doubles — each element carrying PROVENANCE (slice §2.2). It is stored via the existing content-addressed
 * storage (`research-deployment-recipes.ts`, draft 0026), bound to a verified compile profile.
 *
 * This module is PURE: schema typing, well-formedness validation (incl. a no-real-secret guard), function-selector derivation from a
 * compiled ABI, and static validation of the declared facet selector table against the contracts' COMPILED ABIs. What it does NOT do:
 * run USX's deployment scripts or validate against live-deployed bytecode (extcodehash, hasRole, live selector→facet) — that is I3b and
 * requires G-D4. The caller supplies ABIs it obtained by compiling facets in the sandbox (plain compilation, not a deployment run).
 */

export type Provenance =
  | { source: "derived_from_scripts"; file: string; line?: number }
  | { source: "human_supplied"; who: string; when: string; answer: string }
  | { source: "synthetic_test_value"; note: string }
  | { source: "test_double_authored"; note: string };

export type RecipeContract = { name: string; kind: "implementation" | "proxy" | "diamond" | "facet" | "library" | "test_double"; path?: string; address_label: string; constructor_args?: Array<{ value: string; provenance: Provenance }>; provenance: Provenance };
export type ProxyLink = { proxy: string; implementation: string; init_calldata?: { value: string; provenance: Provenance }; provenance: Provenance };
export type RoleGrant = { contract: string; role: string; account_label: string; provenance: Provenance };
export type FacetCut = { diamond: string; facet: string; selectors: string[]; provenance: Provenance };

export type UsxDeploymentRecipe = {
  protocol: string;
  profile_sha256: string;
  contracts: RecipeContract[];
  proxies: ProxyLink[];
  roles: RoleGrant[];
  facets: FacetCut[];
};

const PROV_SOURCES = new Set(["derived_from_scripts", "human_supplied", "synthetic_test_value", "test_double_authored"]);
const isProvenance = (p: unknown): p is Provenance => !!p && typeof p === "object" && PROV_SOURCES.has((p as { source?: string }).source ?? "");
const SELECTOR = /^[0-9a-f]{8}$/; // bytes4, lower hex, no 0x
const PRIVATE_KEY_SHAPE = /^0x[0-9a-fA-F]{64}$/; // 32-byte hex: a private key or raw word; never allowed as an address/account label
const ADDRESS_LABEL = /^[A-Za-z0-9_.$:-]{1,80}$/; // a symbolic label, not a raw address/key

/** Canonical ABI type (tuples expanded) so the function signature — and thus the selector — is exactly solc's. */
export type AbiParam = { type: string; components?: AbiParam[] };
export function canonicalType(p: AbiParam): string {
  if (p.type.startsWith("tuple")) return `(${(p.components ?? []).map(canonicalType).join(",")})${p.type.slice("tuple".length)}`;
  return p.type;
}
export function functionSignature(entry: { name?: string; inputs?: AbiParam[] }): string {
  return `${entry.name ?? ""}(${(entry.inputs ?? []).map(canonicalType).join(",")})`;
}
/** The 4-byte selectors (8-hex, no 0x) of every external/public function in a COMPILED ABI. */
export function selectorsOfAbi(abi: ReadonlyArray<{ type?: string; name?: string; inputs?: AbiParam[] }>): string[] {
  return abi.filter((e) => e.type === "function" && e.name).map((e) => selectorOf(functionSignature(e)));
}

/** Well-formedness + a no-real-secret guard. Returns the list of problems (empty = valid). Pure; never runs anything. */
export function validateRecipeShape(recipe: UsxDeploymentRecipe): string[] {
  const errs: string[] = [];
  if (!recipe.protocol) errs.push("protocol is required");
  if (!/^[a-f0-9]{64}$/.test(recipe.profile_sha256 ?? "")) errs.push("profile_sha256 must be a 64-hex string (the compile profile this recipe builds under)");
  const names = new Set<string>();
  for (const c of recipe.contracts ?? []) {
    if (!c.name) errs.push("a contract has no name");
    else { if (names.has(c.name)) errs.push(`duplicate contract name: ${c.name}`); names.add(c.name); }
    if (!isProvenance(c.provenance)) errs.push(`contract ${c.name}: missing/invalid provenance`);
    if (c.address_label && !ADDRESS_LABEL.test(c.address_label)) errs.push(`contract ${c.name}: address_label must be a symbolic label, not a raw address/key`);
    if (c.address_label && PRIVATE_KEY_SHAPE.test(c.address_label)) errs.push(`contract ${c.name}: address_label looks like a private key — never record a real key`);
    for (const a of c.constructor_args ?? []) if (!isProvenance(a.provenance)) errs.push(`contract ${c.name}: a constructor arg has no provenance`);
  }
  const ref = (n: string, where: string) => { if (!names.has(n)) errs.push(`${where} references unknown contract ${n}`); };
  for (const p of recipe.proxies ?? []) { ref(p.proxy, "proxy link"); ref(p.implementation, "proxy link"); if (!isProvenance(p.provenance)) errs.push(`proxy ${p.proxy}: missing provenance`); }
  for (const r of recipe.roles ?? []) {
    ref(r.contract, "role grant"); if (!isProvenance(r.provenance)) errs.push(`role ${r.role} on ${r.contract}: missing provenance`);
    if (PRIVATE_KEY_SHAPE.test(r.account_label ?? "")) errs.push(`role grant on ${r.contract}: account_label looks like a private key`);
  }
  for (const fc of recipe.facets ?? []) {
    ref(fc.diamond, "facet cut"); ref(fc.facet, "facet cut");
    if (!isProvenance(fc.provenance)) errs.push(`facet ${fc.facet}: missing provenance`);
    for (const s of fc.selectors ?? []) if (!SELECTOR.test(s)) errs.push(`facet ${fc.facet}: selector "${s}" is not a 4-byte lower-hex selector`);
  }
  return errs;
}

export type FacetAbi = { facet: string; abi: ReadonlyArray<{ type?: string; name?: string; inputs?: AbiParam[] }> };
export type SelectorIssue = { facet: string; code: "missing_from_abi" | "missing_from_recipe" | "selector_collision"; detail: string };

/**
 * STATIC validation of the declared facet selector table against the facets' COMPILED ABIs (no deployment). Checks, per facet: every
 * declared selector is a real selector of the facet's ABI, every ABI selector is declared, and no selector is claimed by two facets of the
 * same diamond (a diamond must have a unique selector→facet map). Returns the issues (empty = the declared table matches the code).
 */
export function validateFacetSelectors(recipe: UsxDeploymentRecipe, compiled: readonly FacetAbi[]): SelectorIssue[] {
  const issues: SelectorIssue[] = [];
  const abiByFacet = new Map(compiled.map((c) => [c.facet, new Set(selectorsOfAbi(c.abi))]));
  const claimedBy = new Map<string, Map<string, string>>(); // diamond -> (selector -> facet)
  for (const fc of recipe.facets ?? []) {
    const abiSels = abiByFacet.get(fc.facet);
    if (!abiSels) { issues.push({ facet: fc.facet, code: "missing_from_abi", detail: "no compiled ABI was supplied for this facet" }); continue; }
    const declared = new Set(fc.selectors);
    for (const s of declared) if (!abiSels.has(s)) issues.push({ facet: fc.facet, code: "missing_from_abi", detail: `declared selector ${s} is not a function of the compiled ${fc.facet}` });
    for (const s of abiSels) if (!declared.has(s)) issues.push({ facet: fc.facet, code: "missing_from_recipe", detail: `compiled ${fc.facet} has function selector ${s}, not in the recipe's cut` });
    const map = claimedBy.get(fc.diamond) ?? new Map<string, string>(); claimedBy.set(fc.diamond, map);
    for (const s of declared) { const prev = map.get(s); if (prev && prev !== fc.facet) issues.push({ facet: fc.facet, code: "selector_collision", detail: `selector ${s} is claimed by both ${prev} and ${fc.facet} on diamond ${fc.diamond}` }); else map.set(s, fc.facet); }
  }
  return issues;
}

/** A recipe is storable (via research-deployment-recipes.ts) as the content-addressed body; this keeps the typed shape and the stored shape in sync. */
export const asStorable = (recipe: UsxDeploymentRecipe): DeploymentRecipe => recipe as unknown as DeploymentRecipe;
