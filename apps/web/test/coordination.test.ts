// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Api } from "../src/api.js";
import type { Ctx } from "../src/ctx.js";
import { coordinationBody, dependenciesCard, enginesCard, investigationsCard, sharedModelCard, statesCard } from "../src/view-coordination.js";
import { renderOperations } from "../src/view-operations.js";
import type { CoordEngine, CoordEvidence, CoordInvestigation, CoordStateLabel, RunCoordination } from "../src/types.js";

/** The coordination panels of the Operations view: every string on the page is a stored value or the words "not recorded". */
const H = (c: string) => c.repeat(64);
const label = (value: CoordStateLabel["value"], evidence: string): CoordStateLabel => ({ value, evidence });
const states = (over: Record<string, CoordStateLabel> = {}) => ({ implemented: label("yes", "this build registers step key analyze_structure"), tested: label("not_recorded", "no record of a test run is stored in the database or in this process's build information"),
  integrated: label("yes", "4 run(s) in this database were created with the stage"), available: label("no", "STRUCTURAL_ANALYSIS_ENABLED is not \"true\" in the API process environment"), executed: label("yes", "4 succeeded step(s) in this database"),
  independently_validated: label("not_recorded", "no independent evaluation of this component is stored"), production_deployed: label("no", "the API process answering this request is labelled \"test\", not production"), ...over });
const engine = (over: Partial<CoordEngine>): CoordEngine => ({ id: "structural_analysis", label: "Structural Analysis", step_key: "analyze_structure", in_run: true, ran: "completed", ran_basis: "step succeeded at 2026-11-28T10:00:00.000Z",
  model: { relation: "builds", consumed_sha256: H("a"), matches_sealed_model: true, detail: "built once from the sealed snapshot and stored by hash" }, result: "8 leads, 24 contracts, 60 functions; 0 parser problems", limitations: ["declared (capability registry): single-function patterns"], basis: "api_derived", source: "workflow_steps analyze_structure", ...over });
const evidence = (over: Partial<CoordEvidence>): CoordEvidence => ({ hypothesis_id: "h1", generator: "solidity-structural-specialists@1", evaluator: "reentrancy-execution-validator@1", analysis_family: "agentsmith-solidity-parser", outcome: "supports", relation_to_generator: "same-family", relation_to_investigation: "same-family",
  label: "same-family corroboration (NOT independent)", rationale: "Executed model: the re-entrant call succeeded.", cited: [{ path: "src/Vault.sol", lines: "20-20" }], ...over });
const investigation = (over: Partial<CoordInvestigation>): CoordInvestigation => ({ investigation_id: H("1"), lead_key: H("1"), key_scheme: "agentsmith-lead-key/2", identity_status: "resolved", anchor: { repository: "acme/vault", class: "reentrancy", file: "src/Vault.sol", contract: "Vault", function: "withdraw" },
  mechanism: ["call:low-level-call:msg.sender@withdraw()#0"], contract_scope: "", pointers: [{ file: "src/Vault.sol", line: 20, written: ["balances"] }, { file: "src/Vault.sol", line: 17, written: ["balances"] }],
  engines: [{ hypothesis_id: "h1", generator: "solidity-structural-specialists@1", analysis_family: "agentsmith-solidity-parser", method: "structural-rules", produced_by_step: "analyze_structure", claim: "Vault.withdraw makes an external call before it updates balances.", cites: [{ path: "src/Vault.sol", lines: "20-20", role: "primary" }], claim_provenance: "api_derived" },
    { hypothesis_id: "h2", generator: "slither@0.11.3", analysis_family: "slither-ir", method: null, produced_by_step: "slither_scan", claim: "Slither reentrancy-eth in Vault.withdraw", cites: [{ path: "src/Vault.sol", lines: "17-22", role: "primary" }], claim_provenance: "worker_reported" }],
  analysis_families: ["agentsmith-solidity-parser", "slither-ir"], independent_generation: true,
  evidence: { supporting: [evidence({}), evidence({ hypothesis_id: "h2", generator: "slither@0.11.3", relation_to_generator: "cross-family" })], contradicting: [], other: [] },
  evaluation_status: "corroborated_same_family", independence: { label: "same-family corroboration only: NOT independent", same_family: 2, cross_family: 0, unknown_family: 0, note: "Generators of different analysis families reported this on their own: independent GENERATION, not validation. Nothing is confirmed without a human outcome, and none is recorded." },
  uncertainty: ["The validator shares the generator's analysis family."], unresolved_questions: ["import \"lib/x.sol\" is not available"], relationships: [{ with: H("2"), relationship: "uncertain", rule: "mechanism_not_recorded", reason: "the same function and class are not enough to call them one issue" }],
  decisions: [{ decision: "merged", relationship: "same_issue", rule: "same_mechanism_anchor", reason: "the leads point at the same root-cause statement", investigations: [H("1")], hypothesis_ids: ["h1", "h2"], facts: {}, provenance: { resolver: "lead-identity-resolver/1", key_scheme: "agentsmith-lead-key/2", snapshot_id: "s1", repository: "acme/vault", commit_sha: "c".repeat(40), model_sha256: H("a") } }],
  contradictions: 0, note: "2 hypotheses from 2 generator(s) point at the same root-cause statement: ONE investigation.", ...over });
const DOC = (over: Partial<RunCoordination> = {}): RunCoordination => ({
  version: "run-coordination/1", generated_at: "2026-11-28T10:05:00.000Z", development_only: true, run: { id: "r1", workflow_type: "repository_research", status: "succeeded", repository: "acme/vault", ref: "c".repeat(40), snapshot_id: "s1", snapshot_sealed: true },
  shared_model: { recorded: true, available: true, sha256: H("a"), base_sha256: H("b"), schema: "agentsmith-shared-protocol-model/1", builder: "shared-model-builder/1", verified_on_read: "re-hashed on read", repository: "acme/vault",
    snapshot: { id: "s1", commit_sha: "c".repeat(40), manifest_sha256: H("d"), matches_sealed_snapshot: true }, created_at: "2026-11-28T10:00:00.000Z", built_by: "analyze_structure", derived_by: "api", inputs: 24, dependency_manifest_digest: null,
    sections: [{ key: "state", status: "computed", epistemic: "derived", provenance: { analysis: "structural-analysis", version: "1", method: "declarations as parsed; writers from inlined traces" }, note: "n", reason: null, facts: { parsed: 0, derived: 54, verified: 0, unknown: 0 }, in_base: [] },
      { key: "contracts", status: "computed", epistemic: "parsed", provenance: { analysis: "structural-analysis", version: "3", method: "parse of the sealed sources" }, note: "n", reason: null, facts: null, in_base: ["components", "inheritance"] },
      { key: "invariants", status: "not_computed", epistemic: null, provenance: null, note: null, reason: "no rule-derived or declared invariants exist", facts: null, in_base: [] }],
    not_computed: [{ section: "invariants", reason: "no rule-derived or declared invariants exist" }, { section: "actors_permissions.actors", reason: "the actor set is not derived from authority facts yet" }],
    fact_counts: { parsed: 46, derived: 126, verified: 2, unknown: 9 }, fact_provenance: "every fact carries its own status and the file:line it was read from. None of them means understood." },
  engines: [engine({}), engine({ id: "slither", label: "Slither", step_key: "slither_scan", in_run: true, ran: "abstained", ran_basis: "step succeeded; the tool ABSTAINED (dependency_unavailable)", model: { relation: "reads", consumed_sha256: H("a"), matches_sealed_model: true, detail: "read by hash, re-hashed on read" }, result: "abstained: cannot compile: dependency lib/ghost unavailable", basis: "worker_reported" }),
    engine({ id: "apex_shadow", label: "APEX shadow (measurement only)", step_key: "apex_shadow", in_run: false, ran: "did_not_run", ran_basis: "did not run: APEX is off by default and exists only in a run created for the approved target with a recorded approval",
      model: { relation: "reads", consumed_sha256: "not_recorded", matches_sealed_model: "not_recorded", detail: "not recorded: no shadow report" }, result: "did not run", limitations: [], basis: "not_recorded", source: "workflow_steps apex_shadow" })],
  model_consistency: { recorded_model_sha256: H("a"), consumers_recording_a_hash: ["structural_analysis", "slither"], all_equal: true, note: "each consumer records the hash it read" },
  investigations: { available: true, key_scheme: "agentsmith-lead-key/2", resolver: "lead-identity-resolver/1", items: [investigation({}), investigation({ investigation_id: H("2"), lead_key: H("3"), identity_status: "unresolved", mechanism: [], engines: [investigation({}).engines[1]!], analysis_families: ["slither-ir"], independent_generation: false, evidence: { supporting: [], contradicting: [], other: [] }, evaluation_status: "open",
      independence: { label: "no supporting evaluation recorded", same_family: 0, cross_family: 0, unknown_family: 0, note: "Nothing is confirmed without a human outcome, and none is recorded." }, uncertainty: ["identity: the producer named a function, not a statement"], unresolved_questions: [], relationships: [], decisions: [], note: "No mechanism anchor could be established for this lead." })],
    items_total: 2, decisions: [], decisions_total: 3, relationships_not_listed: 0,
    summary: { hypotheses: 3, investigations: 2, multi_engine: 1, independent_generation: 1, with_contradictions: 0, contradictions: 0, unkeyed: 0, merged: 1, unresolved_identity: 1, legacy_scheme_1: 0, related_pairs: 0, uncertain_pairs: 1, by_assessment: { open: 1, corroborated_same_family: 1 } },
    continuity: { snapshot_id: "s1", ordering: "snapshots of the same repository in the order they were recorded; commit ancestry is not known and not claimed", snapshots_compared: 1, legacy_snapshots_not_comparable: 1,
      leads: [{ lead_key: H("1"), status: "continuing", seen_in: [{ snapshot_id: "s0", commit_sha: "b".repeat(40), file: "src/old/Vault.sol" }], absent_in: [], moved_from: "src/old/Vault.sol", possibly_changed_from: [] }],
      disappeared: [{ lead_key: H("9"), anchor: { class: "access-control", contract: "Vault", function: "configure" }, producing_step_ran_now: true, note: "not reported on this snapshot by analyze_structure. That is NOT evidence that the issue is fixed." }] },
    apex_shadow_exclusion: { hypotheses_by_the_shadow_step: 0, evaluations_by_the_shadow_step: 0, excluded_here: [], note: "APEX shadow: unvalidated, not evidence. Evidence below is recorded evaluations of hypotheses only; the shadow step wrote 0 hypotheses and 0 evaluations in this run." }, source: "the dossier rebuilt now" },
  dependencies: { stage: "succeeded", manifest_digest: H("e"), derived_by: "api", digest_checked: "re-computed on read", counts: { acquired: 1, refused: 1, packages_not_acquired: 1 }, model_uses_this_manifest: true, source: "the acquire_dependencies step's manifest",
    items: [{ name: "lib/vault-lib", type: "git_submodule", parent: "acme/vault@cccc (lib/vault-lib, depth 1)", pinned: "1".repeat(40), pin_established_by: "gitlink_in_parent_tree", status: "acquired", refusal_code: null, refusal_reason: null, hash: `tree ${"2".repeat(40)}; file manifest sha256 ${H("f")}; 3 files`, provenance: "acme/vault-lib at the commit the parent tree's gitlink holds", affected: { analysis: "1 import statement(s) of analysed sources resolve into it", compilation: "its Solidity files were written to the compiler's private working directory (worker-reported)", unresolved_imports: 0 } },
      { name: "lib/unpinned", type: "git_submodule", parent: "acme/vault@cccc (lib/unpinned, depth 1)", pinned: null, pin_established_by: null, status: "refused", refusal_code: "unpinned", refusal_reason: "there is no pinned commit, and a branch head is never fetched", hash: null, provenance: "declared URL https://github.com/acme/unpinned; no pin; nothing was fetched", affected: { analysis: "AFFECTED: 2 import statement(s) of analysed sources could not be resolved", compilation: "not recorded: no compiler-based stage ran in this run", unresolved_imports: 2 } },
      { name: "@oz/contracts", type: "npm_package", parent: "acme/vault@cccc (package.json)", pinned: "5.0.2", pin_established_by: "package-lock.json integrity", status: "not_acquired", refusal_code: "package_not_acquired", refusal_reason: "pinned by the lockfile, but not acquired", hash: "lockfile integrity sha512-AAAA (declared; the package was never downloaded, so it was never checked)", provenance: "package.json range 5.0.2; packages are never fetched", affected: { analysis: "no analysed source imports it", compilation: "not imported by an analysed source", unresolved_imports: 0 } }],
    remappings: [{ remapping: "vault-lib/=lib/vault-lib/src/", declared_in: "remappings.txt:1", resolves_to: { kind: "dependency", path: "lib/vault-lib" }, available: true }], limitations: [{ code: "unpinned", subject: "lib/unpinned", reason: "no gitlink", established_by: "resolver" }] },
  states: { rules: { implemented: "the running build registers the stage", tested: "a stored record of a test run for this build", integrated: "r", available: "r", executed: "r", independently_validated: "r", production_deployed: "r" }, values: {},
    components: [{ id: "structural_analysis", label: "Structural Analysis", labels: states() }, { id: "apex_shadow", label: "APEX shadow (measurement only)", labels: states({ available: label("not_applicable", "no switch makes it generally available"), executed: label("no", "no succeeded apex_shadow step in this database"), independently_validated: label("no", "APEX shadow: unvalidated, not evidence: by its own label") }) }] },
  ...over,
});
afterEach(() => { document.body.replaceChildren(); });
const tones = (el: Element) => [...el.querySelectorAll(".badge")].map((b) => `${b.textContent}|${[...b.classList].find((c) => c.startsWith("tone-"))}`);

describe("coordination panels: the shared protocol model", () => {
  it("shows identity (schema and hash), repository, sealed snapshot, creation time, each section's status, and counts by status without any percentage", () => {
    const el = sharedModelCard(DOC()); const t = el.textContent ?? "";
    expect(t).toContain("agentsmith-shared-protocol-model/1"); expect(t).toContain(H("a")); expect(t).toContain("acme/vault"); expect(t).toContain("c".repeat(40)); expect(t).toContain("2026-11-28 10:00:00 UTC");
    expect(t).toMatch(/is the run's sealed snapshot/); expect(t).toMatch(/derived by the API/);
    expect([...el.querySelectorAll(".coord-counts li")].map((li) => li.textContent)).toEqual(["parsed 46", "derived 126", "verified 2", "unknown 9"]);
    expect(el.querySelector('[data-section="state"]')!.textContent).toMatch(/computed · derived/); expect(el.querySelector('[data-section="state"]')!.textContent).toMatch(/facts: 54 derived/);
    expect(el.querySelector('[data-section="contracts"]')!.textContent).toMatch(/facts are the base model's components, inheritance/);
    expect(el.querySelector('[data-section="invariants"]')!.textContent).toMatch(/not computed/); expect(el.querySelector('[data-section="invariants"]')!.textContent).toMatch(/reason: no rule-derived or declared invariants exist/);
    expect(t).toMatch(/Not computed, with reasons \(2\)/); expect(t).toMatch(/actors_permissions\.actors: the actor set is not derived/);
    expect(t).not.toMatch(/%/); expect(t).toMatch(/None of them means understood/);
  });
  it("a model that is not recorded, not readable, or of another snapshot is said to be so, and nothing else is shown", () => {
    expect(sharedModelCard(DOC({ shared_model: { recorded: false, reason: "not recorded: this run has no structural-analysis stage" } })).textContent).toMatch(/Not recorded.*this run has no structural-analysis stage/);
    const refused = sharedModelCard(DOC({ shared_model: { recorded: true, available: false, sha256: H("a"), reason: "REFUSED on read: the shared protocol model does not match the hash it was read by" } }));
    expect(refused.textContent).toMatch(/not available.*REFUSED on read/); expect(refused.querySelector(".coord-sections")).toBeNull(); expect(tones(refused).some((x) => x.endsWith("tone-green"))).toBe(false);
    const d = DOC(); if (d.shared_model.recorded && d.shared_model.available) d.shared_model.snapshot.matches_sealed_snapshot = false;
    expect(tones(sharedModelCard(d))).toContain("NOT the run's sealed snapshot|tone-red");
  });
});

describe("coordination panels: engine consumption", () => {
  it("an engine that did not run reads 'Did not run', dashed and grey: never operational, never green", () => {
    const el = enginesCard(DOC()); const apex = el.querySelector('[data-engine="apex_shadow"]')!;
    expect(apex.className).toContain("engine-did_not_run"); expect(tones(apex)).toEqual(["Did not run|tone-grey"]);
    expect(apex.textContent).toMatch(/did not run: APEX is off by default/); expect(apex.textContent).not.toMatch(/operational|Completed/i);
    expect(apex.textContent).toMatch(/model consumednot recorded/); expect(apex.textContent).toMatch(/input matches the sealed modelnot recorded/); expect(apex.textContent).toMatch(/Limitations: not recorded\./);
  });
  it("an engine that ran shows the hash it consumed, whether its input matched, how it ended and its limitations; abstained is not completed", () => {
    const el = enginesCard(DOC()); const sa = el.querySelector('[data-engine="structural_analysis"]')!; const sl = el.querySelector('[data-engine="slither"]')!;
    expect(tones(sa)).toEqual(["Completed|tone-green", "derived by the API|tone-green", "yes|tone-green"]); expect(sa.textContent).toContain(H("a").slice(0, 20)); expect(sa.textContent).toMatch(/model built/); expect(sa.textContent).toMatch(/Limitations \(1\)/);
    expect(tones(sl)).toEqual(["Abstained|tone-violet", "reported by the worker|tone-amber", "yes|tone-green"]); expect(sl.textContent).toMatch(/abstained: cannot compile: dependency lib\/ghost unavailable/);
    expect(el.textContent).toMatch(/consumers that recorded a hash: 2/); expect(tones(el)).toContain("all read that model|tone-green");
    const bad = DOC(); bad.engines[1]!.model.matches_sealed_model = false; bad.model_consistency.all_equal = false;
    expect(tones(enginesCard(bad))).toEqual(expect.arrayContaining(["NO|tone-red", "NOT all the same model|tone-red"]));
  });
});

describe("coordination panels: shared investigations", () => {
  it("shows the key and scheme, contributing engines and families, separate evidence records, status, decisions and uncertainty", () => {
    const el = investigationsCard(DOC()); el.querySelectorAll("details").forEach((d) => { d.open = true; });
    const inv = el.querySelector(`[data-investigation="${H("1")}"]`)!; const t = inv.textContent ?? "";
    expect(t).toMatch(/Vault\.withdraw · reentrancy/); expect(t).toContain("agentsmith-lead-key/2"); expect(t).toContain(H("1").slice(0, 16)); expect(t).toContain("call:low-level-call:msg.sender@withdraw()#0");
    expect(t).toMatch(/src\/Vault\.sol:20 \(names balances\) · src\/Vault\.sol:17 \(names balances\) · pointers only, not the identity/);
    expect(t).toMatch(/solidity-structural-specialists@1 · family agentsmith-solidity-parser · step analyze_structure/); expect(t).toMatch(/slither@0\.11\.3 · family slither-ir · step slither_scan · claim worker reported/);
    expect(t).toMatch(/Supporting evidence \(separate records\) \(2\)/); expect(t).toMatch(/Contradicting evidence \(separate records\) \(0\)/);
    expect(t).toMatch(/Uncertainty \(1\)/); expect(t).toMatch(/Unresolved questions about this code \(from the shared model\) \(1\)/);
    expect(t).toMatch(/Identity-resolution decisions \(1\)/); expect(t).toMatch(/merged.*same_issue.*rule same mechanism anchor · lead-identity-resolver\/1/);
    expect(t).toMatch(/uncertain Vault\.withdraw \(reentrancy; slither\) · rule mechanism not recorded/); // the related investigation is named, not merged
    expect(el.textContent).toMatch(/3 hypotheses are 2 investigations · merged 1 · identity unresolved 1/);
    expect(tones(el.querySelector(`[data-investigation="${H("2")}"]`)!)).toContain("identity unresolved|tone-amber");
  });
  it("same-family support is labelled same-family corroboration, in amber; the page never calls it independent or confirmed", () => {
    const el = investigationsCard(DOC()); const inv = el.querySelector(`[data-investigation="${H("1")}"]`)!;
    expect(tones(inv).filter((x) => x.startsWith("same-family corroboration"))).toEqual(["same-family corroboration only: NOT independent|tone-amber", "same-family corroboration (NOT independent)|tone-amber", "same-family corroboration (NOT independent)|tone-amber"]);
    expect(inv.textContent).toMatch(/independent generation, not validation/);
    for (const m of (el.textContent ?? "").match(/[^.·]*confirm[^.·]*/gi) ?? []) expect(m).toMatch(/Nothing is confirmed|NOT confirmation/);
    expect(el.textContent).not.toMatch(/independent(ly)? (confirmation|confirmed|validated)/i);
    const cross = DOC(); if (cross.investigations.available) { const i = cross.investigations.items[0]!; i.independence = { ...i.independence, label: "supported by another analysis family than every contributing generator: support, NOT confirmation", cross_family: 1 }; i.evidence.supporting = [evidence({ evaluator: "foundry-forge@1", relation_to_investigation: "cross-family", label: "another analysis family (support, NOT confirmation)" })]; }
    expect(tones(investigationsCard(cross))).toEqual(expect.arrayContaining(["another analysis family (support, NOT confirmation)|tone-cyan"])); // support from another family is cyan, never green
  });
  it("the APEX shadow is named as excluded, and nothing of it is listed as evidence", () => {
    const el = investigationsCard(DOC());
    expect(el.querySelector(".coord-apex-note")!.textContent).toMatch(/^APEX shadow: unvalidated, not evidence\. Evidence below is recorded evaluations of hypotheses only/);
    for (const li of el.querySelectorAll(".coord-inv")) expect(li.textContent).not.toMatch(/apex/i);
  });
  it("continuity across snapshots says what was compared and what cannot be; unavailable investigations say why", () => {
    const t = investigationsCard(DOC()).textContent ?? "";
    expect(t).toMatch(/commit ancestry is not known and not claimed\. Compared with 1 earlier snapshot\(s\); 1 earlier snapshot\(s\) carry scheme-1 keys only and are not comparable/);
    expect(t).toMatch(/continuing Vault\.withdraw.*seen in 1 earlier snapshot\(s\) · pointer moved from src\/old\/Vault\.sol/); expect(t).toMatch(/not reported now Vault\.configure \(access-control\).*NOT evidence that the issue is fixed/);
    expect(investigationsCard(DOC({ investigations: { available: false, reason: "not recorded: the snapshot is not sealed yet" } })).textContent).toMatch(/Not recorded.*the snapshot is not sealed yet/);
  });
});

describe("coordination panels: dependencies and state labels", () => {
  it("each dependency shows type, parent, pin, acquired or refused with the reason, hash, provenance, and the effect on analysis and compilation", () => {
    const el = dependenciesCard(DOC()); const ok = el.querySelector('[data-dependency="lib/vault-lib"]')!; const un = el.querySelector('[data-dependency="lib/unpinned"]')!; const pkg = el.querySelector('[data-dependency="@oz/contracts"]')!;
    expect(tones(ok)).toEqual(["git submodule|tone-grey", "acquired|tone-green"]); expect(ok.textContent).toContain("1".repeat(40)); expect(ok.textContent).toMatch(/established by gitlink in parent tree/); expect(ok.textContent).toMatch(/tree 2{40}; file manifest sha256 f{64}/);
    expect(tones(un)).toEqual(["git submodule|tone-grey", "refused|tone-amber", "unpinned|tone-amber"]); expect(un.textContent).toMatch(/pinned commitnone: unpinned/); expect(un.textContent).toMatch(/hashnot recorded: nothing was acquired/);
    expect(un.textContent).toMatch(/refusal reasonthere is no pinned commit, and a branch head is never fetched/); expect(un.textContent).toMatch(/analysisAFFECTED: 2 import statement/); expect(un.textContent).toMatch(/compilationnot recorded: no compiler-based stage ran/);
    expect(tones(pkg)).toEqual(["npm package|tone-grey", "not acquired|tone-grey", "package not acquired|tone-amber"]); expect(pkg.textContent).toMatch(/pinned version5\.0\.2/); expect(pkg.textContent).toMatch(/never downloaded, so it was never checked/);
    expect(el.textContent).toMatch(/1 acquired · 1 refused · 1 packages not acquired/); expect(el.textContent).not.toMatch(/%/);
    const none = dependenciesCard(DOC({ dependencies: { stage: "not_in_run", reason: "not recorded: this run was created without the dependency stage", items: [] } }));
    expect(none.textContent).toMatch(/No dependency stage in this run.*this run was created without the dependency stage/); expect(none.querySelector(".coord-deps")).toBeNull();
  });
  it("seven separate labels per component, each with its evidence; 'not recorded' is amber and nothing is green without a yes", () => {
    const el = statesCard(DOC()); const sa = el.querySelector('[data-component="structural_analysis"]')!; const apex = el.querySelector('[data-component="apex_shadow"]')!;
    expect([...sa.querySelectorAll(".coord-state")].map((s) => s.getAttribute("data-state"))).toEqual(["implemented", "tested", "integrated", "available", "executed", "independently_validated", "production_deployed"]);
    expect(tones(sa)).toEqual(["yes|tone-green", "not recorded|tone-amber", "yes|tone-green", "no|tone-grey", "yes|tone-green", "not recorded|tone-amber", "no|tone-grey"]);
    expect(sa.querySelector('[data-state="tested"]')!.textContent).toMatch(/no record of a test run is stored/);
    expect(tones(apex)).toEqual(["yes|tone-green", "not recorded|tone-amber", "yes|tone-green", "not applicable|tone-grey", "no|tone-grey", "no|tone-grey", "no|tone-grey"]);
    expect([...el.querySelectorAll('.coord-state[data-value="yes"] .badge')].every((b) => b.classList.contains("tone-green"))).toBe(true);
    expect([...el.querySelectorAll('.coord-state:not([data-value="yes"]) .badge')].some((b) => b.classList.contains("tone-green"))).toBe(false);
    // a label the backend did not send is shown as not recorded, never filled in
    const d = DOC(); delete (d.states.components[0]!.labels as Record<string, unknown>)["executed"];
    const cell = statesCard(d).querySelector('[data-component="structural_analysis"] [data-state="executed"]')!;
    expect(cell.getAttribute("data-value")).toBe("not_recorded"); expect(tones(cell)).toEqual(["not recorded|tone-amber"]); expect(cell.textContent).toMatch(/no evidence was returned for this label/);
  });
});

describe("coordination panels in the Operations view", () => {
  it("the whole view has no percentage; an unrecognised answer shows nothing rather than a guess", () => {
    const el = coordinationBody(DOC());
    expect(el.textContent).not.toMatch(/\d\s?%/); expect(el.textContent).toMatch(/Development view\./);
    expect(el.querySelectorAll(".coord-panel")).toHaveLength(5);
    expect(coordinationBody({ version: "x" } as unknown as RunCoordination).textContent).toMatch(/Coordination view unrecognised.*Nothing is shown rather than a guess/);
  });
  it("the Operations route reads the coordination document of the selected run, read-only", async () => {
    const calls: string[] = [];
    const ctx: Ctx = { go: vi.fn(), api: { post: (async (path: string) => { calls.push(`POST ${path}`); return {}; }) as Api["post"], get: (async (path: string) => {
      calls.push(path);
      if (path.endsWith("/coordination")) return DOC();
      if (path === "/v1/research/projects") return { items: [{ id: "r1", workflow_type: "repository_research", status: "succeeded", created_at: "2026-11-28T09:00:00Z", input: { value: "acme/vault" } }], limit: 50, offset: 0, has_more: false };
      if (path === "/v1/research/timeline") return { items: [], limit: 60, has_more: false, next: null, decisions: { available: false, note: "n" }, sources: ["audit_events"] };
      if (path === "/v1/engine/components") return { generated_at: "2026-11-28T10:00:00Z", rules: {}, components: [] };
      return { version: "other" };
    }) as Api["get"] } };
    const el = renderOperations(ctx, { run: "r1" }); document.body.append(el);
    await vi.waitFor(() => expect(el.querySelector(".coord-grid")).not.toBeNull());
    expect(calls).toContain("/v1/research/runs/r1/coordination"); expect(calls.some((c) => c.startsWith("POST"))).toBe(false);
    expect(el.querySelector(".coord-title")!.textContent).toBe("Shared model, engines and investigations");
    expect(el.querySelector(".coord-section .freshness")!.textContent).toMatch(/server time 2026-11-28 10:05:00 UTC/);
  });
});
