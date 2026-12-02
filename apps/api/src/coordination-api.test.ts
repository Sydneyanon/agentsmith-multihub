import { describe, expect, it } from "vitest";
import type { DependencyManifest } from "./acquisition/dependencies.js";
import type { Investigation } from "./analysis/solidity/lead-identity.js";
import { computeStructuralAnalysis, type DossierEntry } from "./analysis/solidity/pipeline.js";
import type { SharedProtocolModel } from "./analysis/solidity/shared-model.js";
import { dependencyViews, independenceLabel, investigationViews, sharedModelView, STATE_KEYS, STATE_RULES } from "./coordination-api.js";

/** The pure shaping behind GET /v1/research/runs/:id/coordination. The route itself is tested against a real database in integration/. */
const SRC = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
import "missing/Lib.sol";
contract Vault {
    address public owner;
    mapping(address => uint256) public balances;
    function withdraw() external {
        uint256 amount = balances[msg.sender];
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok);
        balances[msg.sender] = 0;
    }
}
`;
const SNAP = { repository: "acme/vault", commit_sha: "a".repeat(40), manifest_sha256: "f".repeat(64) };

describe("coordination view: the shared model", () => {
  const a = computeStructuralAnalysis([{ path: "src/Vault.sol", text: SRC }], { snapshot: SNAP, dependencies: null });
  const doc = JSON.parse(a.sharedModel!.json) as SharedProtocolModel;
  const view = (sealed: typeof SNAP | null) => sharedModelView(doc, a.sharedModel!.sha256, a.sharedModel!.base_sha256, { snapshotId: "s1", sealed, created_at: "2026-11-28T10:00:00.000Z", derived_by: "api" });

  it("every section has its status; an uncomputed one carries its reason; counts are facts by their own status, never a percentage", () => {
    const v = view(SNAP);
    expect(v.sections.map((s) => s.key)).toEqual(["contracts", "functions", "state", "actors_permissions", "assets_accounting", "external_dependencies", "invariants", "upgradeability", "unsupported_features", "unresolved_questions"]);
    for (const s of v.sections) {
      if (s.status === "computed") { expect(s.epistemic, s.key).not.toBeNull(); expect(s.provenance!.analysis.length, s.key).toBeGreaterThan(0); expect(s.reason).toBeNull(); }
      else { expect(s.reason!.length, s.key).toBeGreaterThan(20); expect(s.facts).toBeNull(); expect(s.epistemic).toBeNull(); }
    }
    expect(v.not_computed.map((n) => n.section)).toEqual(expect.arrayContaining(["assets_accounting", "invariants", "actors_permissions.actors", "external_dependencies.dependency_set", "unsupported_features.gate_observations"]));
    const state = v.sections.find((s) => s.key === "state")!; expect(state.facts).toEqual({ parsed: 0, derived: 2, verified: 0, unknown: 0 }); // owner, balances
    const ext = v.sections.find((s) => s.key === "external_dependencies")!; expect(ext.facts).toMatchObject({ unknown: 1 }); // the unresolved import is an `unknown` fact
    expect(v.sections.find((s) => s.key === "contracts")).toMatchObject({ facts: null, in_base: ["components", "inheritance"] }); // its facts live in the base model, and that is said
    expect(v.fact_counts.verified).toBe(0); // nothing is `verified` without an acquired dependency
    expect(v.fact_counts.parsed + v.fact_counts.derived + v.fact_counts.unknown).toBe(v.sections.reduce((n, s) => n + (s.facts ? s.facts.parsed + s.facts.derived + s.facts.unknown : 0), 0));
    expect(JSON.stringify(v)).not.toMatch(/\d\s?%/);
  });

  it("says whether the model is of the run's sealed snapshot, from the two records", () => {
    expect(view(SNAP).snapshot.matches_sealed_snapshot).toBe(true);
    expect(view({ ...SNAP, manifest_sha256: "0".repeat(64) }).snapshot.matches_sealed_snapshot).toBe(false);
    expect(view({ ...SNAP, commit_sha: "b".repeat(40) }).snapshot.matches_sealed_snapshot).toBe(false);
    expect(view(null).snapshot.matches_sealed_snapshot).toBe(false);
  });
});

describe("coordination view: investigations", () => {
  const evaluation = (o: Partial<Investigation["contributions"][number]["evaluations"][number]>) => ({ evaluation_id: "e1", evaluator: "reentrancy-execution-validator@1", analysis_family: "agentsmith-solidity-parser", method: "bounded-execution", outcome: "supports", rationale: "executed", relation: "same-family" as const, relation_to_investigation: "same-family" as const, ...o });
  const contribution = (o: Partial<Investigation["contributions"][number]>): Investigation["contributions"][number] => ({ hypothesis_id: "h1", generator: "solidity-structural-specialists@1", generator_kind: "deterministic_rule", analysis_family: "agentsmith-solidity-parser", method: "structural-rules", produced_by_step: "analyze_structure", claim: "Vault.withdraw makes an external call", evidence: [{ path: "src/Vault.sol", lines: "9-9", role: "primary" }], evaluations: [evaluation({})], ...o });
  const investigation = (o: Partial<Investigation>): Investigation => ({ investigation_id: "k1", lead_key: "k1", key_scheme: "agentsmith-lead-key/2", keyed: true, anchor: { repository: "acme/vault", class: "reentrancy", file: "src/Vault.sol", contract: "Vault", function: "withdraw" },
    identity: { status: "resolved", contract_scope: "", function_signature: "withdraw()", worker_reported_pointers: false, ordinal_dependent: false, mechanism: ["call:low-level-call:msg.sender@withdraw()#0"], pointers: [{ file: "src/Vault.sol", line: 9, written: ["balances"] }], unresolved_reasons: [], model_sha256: "m".repeat(64) }, relationships: [], decisions: [],
    contributions: [contribution({})], generators: ["solidity-structural-specialists@1"], generator_families: ["agentsmith-solidity-parser"], independent_generation: false, corroboration: { same_family: 1, cross_family: 0, unknown_family: 0 }, contradictions: [], assessment: "corroborated_same_family", note: "One hypothesis has this lead key.", ...o });
  const entry = (id: string): DossierEntry => ({ hypothesis_id: id, uncertainty: ["bounded model only"], supporting_evidence: [{ evaluator: "reentrancy-execution-validator", analysis_family: "agentsmith-solidity-parser", relation: "same-family", outcome: "supports", rationale: "r", cited: [{ path: "src/Vault.sol", lines: "9-9" }] }], contradicting_evidence: [], provenance: { claim: "api_derived", evaluations: [] } } as unknown as DossierEntry);

  it("same-family support is labelled same-family corroboration, never independent; cross-family support is support, never confirmation", () => {
    const same = investigationViews({ investigations: [investigation({})], entries: [entry("h1")] }, []).items[0]!;
    expect(same.evidence.supporting).toEqual([expect.objectContaining({ label: "same-family corroboration (NOT independent)", relation_to_investigation: "same-family", cited: [{ path: "src/Vault.sol", lines: "9-9" }] })]);
    expect(same.independence).toMatchObject({ label: "same-family corroboration only: NOT independent", same_family: 1, cross_family: 0 });
    expect(same.independence.note).toMatch(/Nothing is confirmed without a human outcome, and none is recorded/);
    // an evaluator that is cross-family to ITS generator but shares a family with ANOTHER contributing generator stays same-family at the investigation level
    const mixed = investigationViews({ investigations: [investigation({ contributions: [contribution({}), contribution({ hypothesis_id: "h2", generator: "slither@0.11.3", analysis_family: "slither-ir", produced_by_step: "slither_scan", evaluations: [evaluation({ relation: "cross-family", relation_to_investigation: "same-family" })] })], generator_families: ["agentsmith-solidity-parser", "slither-ir"], independent_generation: true, corroboration: { same_family: 2, cross_family: 0, unknown_family: 0 } })], entries: [entry("h1"), entry("h2")] }, []).items[0]!;
    expect(mixed.evidence.supporting.map((e) => [e.generator, e.relation_to_generator, e.label])).toEqual([["solidity-structural-specialists@1", "same-family", "same-family corroboration (NOT independent)"], ["slither@0.11.3", "cross-family", "same-family corroboration (NOT independent)"]]);
    expect(mixed.independence.note).toMatch(/^Generators of different analysis families reported this on their own: independent GENERATION, not validation\./);
    const cross = investigationViews({ investigations: [investigation({ corroboration: { same_family: 0, cross_family: 1, unknown_family: 0 }, contributions: [contribution({ evaluations: [evaluation({ evaluator: "foundry-forge@1", analysis_family: "evm-execution", relation: "cross-family", relation_to_investigation: "cross-family" })] })] })], entries: [entry("h1")] }, []).items[0]!;
    expect(cross.independence.label).toBe("supported by another analysis family than every contributing generator: support, NOT confirmation");
    expect(cross.evidence.supporting[0]!.label).toBe("another analysis family (support, NOT confirmation)");
    // the only uses of "confirm" anywhere in a view say that there is none
    for (const v of [same, mixed, cross]) for (const m of JSON.stringify(v).match(/[^.:"]*confirm[^.:"]*/gi) ?? []) expect(m).toMatch(/NOT confirmation|Nothing is confirmed/);
  });

  it("APEX shadow output can never appear as a lead or as evidence: anything attributed to it is excluded and reported", () => {
    const tainted = investigation({ contributions: [contribution({}), contribution({ hypothesis_id: "h-apex", generator: "apex@0.1", produced_by_step: "apex_shadow", claim: "APEX would have claimed" }), contribution({ hypothesis_id: "h3", evaluations: [evaluation({ evaluator: "apex-shadow@0.1", outcome: "supports" })] })] });
    const onlyApex = investigation({ investigation_id: "k2", contributions: [contribution({ hypothesis_id: "h-apex-2", produced_by_step: "apex_shadow" })] });
    const r = investigationViews({ investigations: [tainted, onlyApex], entries: [] }, []);
    expect(r.items).toHaveLength(1); // an investigation made only of shadow output does not exist as an investigation
    expect(r.items[0]!.engines.map((e) => e.hypothesis_id)).toEqual(["h1", "h3"]);
    const all = [...r.items[0]!.evidence.supporting, ...r.items[0]!.evidence.contradicting, ...r.items[0]!.evidence.other];
    expect(all.map((e) => e.evaluator)).toEqual(["reentrancy-execution-validator@1"]);
    expect(JSON.stringify(r.items)).not.toMatch(/apex/i);
    expect(r.excluded_apex.map((x) => x.hypothesis_id)).toEqual(["h-apex", "h3", "h-apex-2"]);
    for (const x of r.excluded_apex) expect(x.reason).toMatch(/unvalidated, not evidence/);
  });

  it("uncertainty and open questions are listed, with identity doubts among them", () => {
    const u = investigation({ identity: { status: "unresolved", contract_scope: "", function_signature: "withdraw()", worker_reported_pointers: true, ordinal_dependent: false, mechanism: [], pointers: [{ file: "src/Vault.sol", line: 7, written: [] }], unresolved_reasons: ["the producer named a function, not a statement"], model_sha256: null },
      relationships: [{ with: "k9", relationship: "uncertain", rule: "mechanism_not_recorded", reason: "the same function and class are not enough to call them one issue" }] });
    const v = investigationViews({ investigations: [u], entries: [entry("h1")] }, [{ question: "import \"missing/Lib.sol\" is not available", about: "src/Vault.sol", file: "src/Vault.sol" }, { question: "elsewhere", about: "src/Other.sol", file: "src/Other.sol" }]).items[0]!;
    expect(v.identity_status).toBe("unresolved");
    expect(v.uncertainty).toEqual(["bounded model only", "identity: the producer named a function, not a statement", "identity: the same function and class are not enough to call them one issue"]);
    expect(v.unresolved_questions).toEqual(["import \"missing/Lib.sol\" is not available"]);
  });
});

describe("coordination view: dependencies and state rules", () => {
  const manifest = { parent: { repository: "acme/app", commit_sha: "a".repeat(40), tree_sha: "b".repeat(40), manifest_sha256: "f".repeat(64) }, remappings: [], limitations: [],
    dependencies: [
      { kind: "git_submodule", path: "lib/ok", depth: 1, parent: { repository: "acme/app", commit_sha: "a".repeat(40), tree_sha: "b".repeat(40), path_in_parent: "lib/ok" }, declared_url: "https://github.com/o/ok", source_url: "https://github.com/o/ok", repository: "o/ok", pinned_commit: "1".repeat(40), pin_established_by: "gitlink_in_parent_tree", status: "acquired", reason: null, tree_sha: "2".repeat(40), manifest_sha256: "e".repeat(64), file_count: 3, stored_bytes: 10, completeness: "complete", snapshot_id: "snap-ok" },
      { kind: "git_submodule", path: "lib/floating", depth: 1, parent: { repository: "acme/app", commit_sha: "a".repeat(40), tree_sha: "b".repeat(40), path_in_parent: "lib/floating" }, declared_url: "https://github.com/o/floating", source_url: null, repository: null, pinned_commit: null, pin_established_by: null, status: "unpinned", reason: "no gitlink: a branch head is never fetched", tree_sha: null, manifest_sha256: null, file_count: null, stored_bytes: null, completeness: null, snapshot_id: null },
    ],
    packages: [{ name: "@oz/contracts", declared_range: "5.0.2", version: "5.0.2", resolved: "https://registry.npmjs.org/x.tgz", integrity: "sha512-AAAA", pin_established_by: "package-lock.json integrity", status: "pinned_not_acquired", reason: "pinned by the lockfile, but not acquired" }] } as unknown as DependencyManifest;
  const imports = [{ resolution: "dependency", dependency: "lib/ok" }, { resolution: "unresolved", dependency: "lib/floating" }, { resolution: "unresolved", dependency: "lib/floating" }, { resolution: "unresolved", dependency: "node_modules/@oz/contracts" }];

  it("each dependency says what it is, how it was pinned, whether it was acquired or refused and why, and whether analysis or compilation was affected", () => {
    const v = dependencyViews(manifest, imports, { ran: "abstained", abstention: { code: "dependency_unavailable", detail: "cannot compile" }, provided: null });
    expect(v.map((d) => [d.name, d.type, d.status, d.refusal_code])).toEqual([["lib/ok", "git_submodule", "acquired", null], ["lib/floating", "git_submodule", "refused", "unpinned"], ["@oz/contracts", "npm_package", "not_acquired", "package_not_acquired"]]);
    expect(v[0]).toMatchObject({ pinned: "1".repeat(40), pin_established_by: "gitlink_in_parent_tree", refusal_reason: null, hash: expect.stringMatching(/^tree 2{40}; file manifest sha256 e{64}; 3 files$/), provenance: expect.stringMatching(/its own sealed snapshot snap-ok; stored bytes checked against the git objects/) });
    expect(v[0]!.affected.analysis).toMatch(/1 import statement\(s\) of analysed sources resolve into it/);
    expect(v[1]).toMatchObject({ pinned: null, hash: null, refusal_reason: "no gitlink: a branch head is never fetched", affected: { unresolved_imports: 2, analysis: expect.stringMatching(/^AFFECTED: 2 import statement/), compilation: expect.stringMatching(/^AFFECTED: the compiler stage abstained \(dependency_unavailable\)/) } });
    expect(v[2]!.hash).toMatch(/never downloaded, so it was never checked/);
    // where no compiler stage ran, or no import facts exist, the page says not recorded: it never guesses "unaffected"
    const none = dependencyViews(manifest, null, { ran: "did_not_run", abstention: null, provided: null });
    for (const d of none) { expect(d.affected.analysis).toMatch(/^not recorded/); expect(d.affected.compilation).toMatch(/^not recorded/); }
  });

  it("the seven state labels each have a rule, and `tested` and `independently validated` are never implied by execution", () => {
    expect([...STATE_KEYS]).toEqual(["implemented", "tested", "integrated", "available", "executed", "independently_validated", "production_deployed"]);
    for (const k of STATE_KEYS) expect(STATE_RULES[k].length, k).toBeGreaterThan(30);
    expect(STATE_RULES.independently_validated).toMatch(/Never implied by execution/); expect(STATE_RULES.tested).toMatch(/not recorded/);
  });
});

describe("review H3: `independently validated` needs a SUPPORTING evaluation by another family, in this run", () => {
  const c = (o: Partial<{ leads: number; supported: number; disputed: number; contradicted: number; same_family_only: number }>) => ({ leads: 0, supported: 0, disputed: 0, contradicted: 0, same_family_only: 0, ...o });
  it("a lead contradicted by another analysis family never gives a yes; the outcomes are shown", () => {
    const contradicted = independenceLabel("slither", c({ leads: 1, contradicted: 1 }));
    expect(contradicted.value).toBe("no"); // was: yes, because a cross-family evaluation of ANY outcome was counted
    expect(contradicted.evidence).toMatch(/of 1 lead\(s\) of slither in this run .*: 0 supported by another analysis family and not contradicted, 0 supported by another family but also contradicted, 1 contradicted/);
    expect(contradicted.evidence).toMatch(/A contradiction is not validation/);
    expect(independenceLabel("slither", c({ leads: 2, disputed: 1, same_family_only: 1 })).value).toBe("no"); // supported AND contradicted is a dispute, not a validation
    expect(independenceLabel("slither", c({ leads: 3, same_family_only: 3 })).value).toBe("no");
  });
  it("a yes is only for leads supported by another family and not contradicted, and says that it is about those leads", () => {
    const yes = independenceLabel("slither", c({ leads: 3, supported: 1, contradicted: 1 }));
    expect(yes.value).toBe("yes"); expect(yes.evidence).toMatch(/1 supported by another analysis family and not contradicted, 0 supported by another family but also contradicted, 1 contradicted, 0 with same-family corroboration only, 1 with neither/);
    expect(yes.evidence).toMatch(/The yes is for the 1 supported lead\(s\) only: it does not validate the engine in general, and support is not confirmation/);
  });
  it("an engine with no lead in this run reads not recorded, whatever other runs of the database hold", () => {
    expect(independenceLabel("slither", null)).toEqual({ value: "not_recorded", evidence: "slither has no lead in this run, so nothing of it was evaluated here" });
    expect(independenceLabel("slither", c({})).value).toBe("not_recorded");
  });
});
