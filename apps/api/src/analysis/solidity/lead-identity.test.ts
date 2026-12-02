import { describe, expect, it } from "vitest";
import { continuityOf, identifyLead, relationToInvestigation, LEAD_KEY_SCHEMA, LEAD_KEY_SCHEMA_V1, leadKey, leadKeyV1, LeadSourceIndex, resolveIdentities,
  type IdentityRecord, type LeadIdentity, type LeadLocator, type SnapshotKeys } from "./lead-identity.js";
import { computeStructuralAnalysis } from "./pipeline.js";
import type { SharedProtocolModel } from "./shared-model.js";

/**
 * C2, key scheme 2: identity from semantic characteristics (contract, function, class, the root-cause statement), never from a path or
 * a line. Everything here is pure and self-authored: the REAL structural analysis produces the specialists' leads and the shared model;
 * a second engine is represented by what any producer supplies, a POINTER (file and line) to the statement it names.
 */
const REPO = "acme/vault"; const COMMIT = "a".repeat(40); const MANIFEST = "f".repeat(64);
const VAULT = (o: { withdrawTarget?: string } = {}) => `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract Vault {
    address public owner;
    address public partner;
    mapping(address => uint256) public balances;
    mapping(address => uint256) public rewards;

    function deposit() external payable {
        balances[msg.sender] += msg.value;
    }

    function withdraw() external {
        uint256 amount = balances[msg.sender];
        require(amount > 0);
        (bool ok, ) = ${o.withdrawTarget ?? "msg.sender"}.call{value: amount}("");
        require(ok);
        balances[msg.sender] = 0;
    }

    function claim() external {
        uint256 r = rewards[msg.sender];
        require(r > 0);
        (bool ok, ) = msg.sender.call{value: r}("");
        require(ok);
        rewards[msg.sender] = 0;
    }

    function sweep(address payable a, address payable b) external {
        a.send(1);
        b.send(1);
        a.send(1);
    }
}
`;
type World = { ix: LeadSourceIndex; text: string; path: string; model_sha256: string; leads: Array<{ locator: LeadLocator; identity: LeadIdentity }> };
function analyse(text: string, path = "src/Vault.sol", repository = REPO): World {
  const sources = [{ path, text }];
  const a = computeStructuralAnalysis(sources, { snapshot: { repository, commit_sha: COMMIT, manifest_sha256: MANIFEST }, dependencies: null });
  const ix = new LeadSourceIndex(sources, JSON.parse(a.sharedModel!.json) as SharedProtocolModel, { model_sha256: a.sharedModel!.sha256, repository, commit_sha: COMMIT, manifest_sha256: MANIFEST });
  return { ix, text, path, model_sha256: a.sharedModel!.sha256, leads: a.findings.map((f, i) => ({ locator: { class: f.class, contract: f.contract, function: f.function, file: f.file, line: f.line, mechanismLines: [f.line], written: [] }, identity: a.leadIdentities![i]! })) };
}
const lineOf = (w: World, marker: string, nth = 0): number => { const hits = w.text.split("\n").map((l, i) => (l.includes(marker) ? i + 1 : 0)).filter(Boolean); if (hits[nth] === undefined) throw new Error(`marker not found: ${marker}`); return hits[nth]!; };
const specialist = (w: World, cls: string, fn: string): LeadIdentity => { const l = w.leads.find((x) => x.locator.class === cls && x.locator.function === fn); if (!l) throw new Error(`the specialists reported no ${cls} lead in ${fn}`); return l.identity; };
/** what another engine supplies: class, function and pointers to the statements it names */
const other = (w: World, cls: string, fn: string, lines: number[], written: string[] = []): LeadIdentity => identifyLead(w.ix, { class: cls, contract: "Vault", function: fn, file: w.path, line: lines[0] ?? lineOf(w, `function ${fn}(`), mechanismLines: lines, written });
const rec = (id: string, generator: string, i: LeadIdentity): IdentityRecord => ({ hypothesis_id: id, generator, scheme: LEAD_KEY_SCHEMA, lead_key: i.lead_key, anchor: i.anchor, facts: i.facts });
const SNAP = { snapshot_id: "snap-1", repository: REPO, commit_sha: COMMIT };

describe("lead identity, key scheme 2", () => {
  const w = analyse(VAULT());

  it("the anchor is semantic: class, contract, function and the root-cause statement; no path and no line is hashed", () => {
    const id = specialist(w, "reentrancy", "withdraw");
    expect(id.scheme).toBe(LEAD_KEY_SCHEMA);
    expect(id.anchor).toEqual({ repository: REPO, class: "reentrancy", contract: "Vault", contract_scope: "", function: "withdraw()", mechanism_status: "resolved", mechanism: ["call:low-level-call:msg.sender@withdraw()#0"] }); // the function is its declaration: name and parameter types
    expect(id.lead_key).toBe(leadKey(id.anchor));
    expect(JSON.stringify(id.anchor)).not.toMatch(/src\/Vault\.sol|\.sol/);
    // the pointer, the affected state the rule names and what the anchor was resolved against are RECORDED beside the key
    expect(id.facts).toEqual({ file: "src/Vault.sol", line: lineOf(w, "msg.sender.call{value: amount}"), mechanism_lines: [lineOf(w, "msg.sender.call{value: amount}")], written: ["balances"], unresolved_reason: null, pointer_source: "api_derived", ordinal_dependent: false,
      resolved_against: { model_sha256: w.model_sha256, repository: REPO, commit_sha: COMMIT, manifest_sha256: MANIFEST } });
  });

  it("1. the same issue on different lines has the same key", () => {
    const shifted = analyse("// a new header comment\n\n\n" + VAULT().replace("contract Vault {", "contract Vault {\n    uint256 public added; // an unrelated declaration\n"));
    const a = specialist(w, "reentrancy", "withdraw"); const b = specialist(shifted, "reentrancy", "withdraw");
    expect(b.facts.line).toBe(a.facts.line + 5);
    expect(b.lead_key).toBe(a.lead_key);
    expect(shifted.leads.map((l) => l.identity.lead_key).sort()).toEqual(w.leads.map((l) => l.identity.lead_key).sort()); // every lead of the file, not only this one
  });

  it("2. the same issue after the file is moved or renamed has the same key (scheme 1 broke here)", () => {
    const moved = analyse(VAULT(), "contracts/core/VaultV1.sol");
    const a = specialist(w, "reentrancy", "withdraw"); const b = specialist(moved, "reentrancy", "withdraw");
    expect(b.facts.file).toBe("contracts/core/VaultV1.sol");
    expect(b.lead_key).toBe(a.lead_key);
    const v1 = (file: string) => leadKeyV1({ repository: REPO, class: "reentrancy", file, contract: "Vault", function: "withdraw" });
    expect(v1("contracts/core/VaultV1.sol")).not.toBe(v1("src/Vault.sol")); // the defect of scheme 1, kept visible
  });

  it("3. two distinct issues of one class in one function are two investigations with a recorded `related` relationship (scheme 1 gave them one key)", () => {
    // three unchecked sends in sweep(): to a, to b, and to a again. The specialists report the first; another engine reports all three.
    const first = specialist(w, "unchecked-call", "sweep");
    const s = [0, 1, 2].map((n) => other(w, "unchecked-call", "sweep", [lineOf(w, ".send(1);", n)]));
    expect(s.map((x) => x.anchor.mechanism[0])).toEqual(["call:send:a@sweep(addresspayable,addresspayable)#0", "call:send:b@sweep(addresspayable,addresspayable)#0", "call:send:a@sweep(addresspayable,addresspayable)#1"]); // the same call twice is told apart by its ordinal in the function
    expect(new Set(s.map((x) => x.lead_key)).size).toBe(3);
    expect(s[0]!.lead_key).toBe(first.lead_key);
    const v1 = leadKeyV1({ repository: REPO, class: "unchecked-call", file: "src/Vault.sol", contract: "Vault", function: "sweep" });
    expect([v1, v1, v1]).toHaveLength(3); // scheme 1: one key for all three
    const r = resolveIdentities([rec("h-own", "solidity-structural-specialists@1", first), ...s.map((x, i) => rec(`h-b${i}`, "engine-b@1", x))], SNAP);
    expect(r.groups.map((g) => g.members)).toHaveLength(3);
    expect(r.groups.find((g) => g.lead_key === first.lead_key)!.members.sort()).toEqual(["h-b0", "h-own"]);
    expect(r.relationships).toHaveLength(3);
    for (const rel of r.relationships) expect(rel).toMatchObject({ relationship: "related", rule: "same_function_same_class_different_mechanism" });
    const kept = r.decisions.filter((d) => d.decision === "kept_separate");
    expect(kept).toHaveLength(3);
    expect(kept[0]).toMatchObject({ relationship: "related", facts: { contract: "Vault", function: "sweep(addresspayable,addresspayable)", shared_statements: [] }, provenance: { resolver: "lead-identity-resolver/1", key_scheme: LEAD_KEY_SCHEMA, snapshot_id: "snap-1", commit_sha: COMMIT, model_sha256: w.model_sha256 } });
  });

  it("4. two similar issues in different functions are never merged, and no relationship is claimed", () => {
    const a = specialist(w, "reentrancy", "withdraw"); const b = specialist(w, "reentrancy", "claim");
    expect(a.anchor.mechanism).toEqual(["call:low-level-call:msg.sender@withdraw()#0"]); expect(b.anchor.mechanism).toEqual(["call:low-level-call:msg.sender@claim()#0"]);
    expect(a.lead_key).not.toBe(b.lead_key);
    const r = resolveIdentities([rec("h1", "solidity-structural-specialists@1", a), rec("h2", "solidity-structural-specialists@1", b)], SNAP);
    expect(r.groups).toHaveLength(2); expect(r.relationships).toEqual([]); expect(r.decisions).toEqual([]);
  });

  it("5. two engines, the same issue: one investigation, merged by a recorded decision; each hypothesis stays its own", () => {
    const own = specialist(w, "reentrancy", "withdraw");
    const b = other(w, "reentrancy", "withdraw", [lineOf(w, "msg.sender.call{value: amount}")], ["balances", "totalHeld"]); // names one more variable: still the same statement
    expect(b.lead_key).toBe(own.lead_key);
    const r = resolveIdentities([rec("h-own", "solidity-structural-specialists@1", own), rec("h-b", "slither@0.11.3", b)], SNAP);
    expect(r.groups).toEqual([expect.objectContaining({ investigation_id: own.lead_key, lead_key: own.lead_key, status: "resolved", members: ["h-b", "h-own"] })]);
    expect(r.decisions).toEqual([expect.objectContaining({ decision: "merged", relationship: "same_issue", rule: "same_mechanism_anchor", hypothesis_ids: ["h-b", "h-own"],
      facts: expect.objectContaining({ mechanism: ["call:low-level-call:msg.sender@withdraw()#0"], members: [expect.objectContaining({ generator: "slither@0.11.3", written: ["balances", "totalHeld"] }), expect.objectContaining({ generator: "solidity-structural-specialists@1", written: ["balances"] })] }) })]);
    // a pointer anywhere inside a statement that spans several lines resolves to that statement
    const multi = analyse(VAULT().replace('(bool ok, ) = msg.sender.call{value: amount}("");', "(bool ok, ) = msg.sender\n            .call{value: amount}(\n                \"\"\n            );"));
    const start = lineOf(multi, "(bool ok, ) = msg.sender");
    expect(new Set([start, start + 1, start + 3].map((n) => other(multi, "reentrancy", "withdraw", [n]).lead_key))).toEqual(new Set([specialist(multi, "reentrancy", "withdraw").lead_key]));
  });

  it("6. two engines, related but distinct: never merged; a lead with no statement is `uncertain`, with the reason", () => {
    const own = specialist(w, "reentrancy", "withdraw");
    const elsewhere = other(w, "reentrancy", "withdraw", [lineOf(w, "balances[msg.sender] = 0;")]); // the same function and class, another statement
    const functionOnly = other(w, "reentrancy", "withdraw", []); // a function-level detector: no statement named
    const otherClass = other(w, "unchecked-call", "withdraw", [lineOf(w, "msg.sender.call{value: amount}")]); // another claim about the same statement
    expect(functionOnly.anchor).toMatchObject({ mechanism_status: "unresolved", mechanism: [] });
    expect(functionOnly.facts.unresolved_reason).toMatch(/named a function, not a statement/);
    expect(new Set([own.lead_key, elsewhere.lead_key, functionOnly.lead_key, otherClass.lead_key]).size).toBe(4);
    const r = resolveIdentities([rec("h-own", "solidity-structural-specialists@1", own), rec("h-else", "engine-b@1", elsewhere), rec("h-fn", "engine-b@1", functionOnly), rec("h-fn2", "engine-c@1", functionOnly), rec("h-class", "engine-b@1", otherClass)], SNAP);
    expect(r.groups).toHaveLength(5); // nothing merged: the two function-level leads share a key and STILL stay apart
    expect(r.groups.filter((g) => g.status === "unresolved").map((g) => g.members)).toEqual([["h-fn"], ["h-fn2"]]);
    const between = (x: string, y: string) => r.relationships.find((q) => { const ids = [r.groups.find((g) => g.investigation_id === q.a)!.members[0], r.groups.find((g) => g.investigation_id === q.b)!.members[0]]; return ids.includes(x) && ids.includes(y); });
    expect(between("h-own", "h-else")).toMatchObject({ relationship: "related", rule: "same_function_same_class_different_mechanism" });
    expect(between("h-own", "h-fn")).toMatchObject({ relationship: "uncertain", rule: "mechanism_not_recorded", reason: expect.stringMatching(/not enough to call them one issue/) });
    expect(between("h-fn", "h-fn2")).toMatchObject({ relationship: "uncertain", rule: "mechanism_not_recorded" });
    expect(between("h-own", "h-class")).toMatchObject({ relationship: "related", rule: "same_statement_different_class" });
    expect(r.decisions.filter((d) => d.decision === "unresolved").map((d) => d.hypothesis_ids)).toEqual([["h-fn"], ["h-fn2"]]);
    expect(r.decisions.some((d) => d.decision === "merged")).toBe(false);
  });

  it("overlapping but unequal mechanisms are `uncertain`; the same statement with disjoint affected state is SPLIT", () => {
    const own = specialist(w, "reentrancy", "withdraw"); const call = lineOf(w, "msg.sender.call{value: amount}");
    const wider = other(w, "reentrancy", "withdraw", [call, lineOf(w, "balances[msg.sender] = 0;")]);
    const r1 = resolveIdentities([rec("h-own", "a@1", own), rec("h-wide", "b@1", wider)], SNAP);
    expect(r1.groups).toHaveLength(2);
    expect(r1.relationships).toEqual([expect.objectContaining({ relationship: "uncertain", rule: "overlapping_mechanism" })]);
    const disjoint = other(w, "reentrancy", "withdraw", [call], ["rewards"]);
    expect(disjoint.lead_key).toBe(own.lead_key);
    const r2 = resolveIdentities([rec("h-own", "a@1", own), rec("h-dis", "b@1", disjoint)], SNAP);
    expect(r2.groups.map((g) => [g.investigation_id, g.members])).toEqual([[own.lead_key, ["h-dis"]], [`${own.lead_key}:split:1`, ["h-own"]]]); // parts are ordered by hypothesis id, so the ids do not depend on the order the records arrive in
    expect(r2.decisions).toEqual([expect.objectContaining({ decision: "split", relationship: "uncertain", rule: "same_statement_disjoint_state", facts: expect.objectContaining({ written_a: ["rewards"], written_b: ["balances"] }) })]);
  });

  it("a contract name declared in two files: the declaring file enters the anchor, and is said to", () => {
    const two = [{ path: "src/a/Vault.sol", text: VAULT() }, { path: "src/b/Vault.sol", text: VAULT() }];
    const a = computeStructuralAnalysis(two, { snapshot: { repository: REPO, commit_sha: COMMIT, manifest_sha256: MANIFEST }, dependencies: null });
    const re = a.findings.map((f, i) => ({ f, id: a.leadIdentities![i]! })).filter((x) => x.f.class === "reentrancy" && x.f.function === "withdraw");
    expect(re.map((x) => x.id.anchor.contract_scope).sort()).toEqual(["src/a/Vault.sol", "src/b/Vault.sol"]);
    expect(re.map((x) => x.id.anchor.contract)).toEqual(["Vault", "Vault"]);
    expect(re[0]!.id.lead_key).not.toBe(re[1]!.id.lead_key); // two contracts, two issues: never one
  });

  it("key-version compatibility: a scheme-1 record is read as scheme 1, grouped as recorded and labelled legacy; never merged with scheme 2", () => {
    const own = specialist(w, "reentrancy", "withdraw");
    const a1 = { repository: REPO, class: "reentrancy", file: "src/Vault.sol", contract: "Vault", function: "withdraw" };
    const old = (id: string, generator: string): IdentityRecord => ({ hypothesis_id: id, generator, scheme: LEAD_KEY_SCHEMA_V1, lead_key: leadKeyV1(a1), anchor_v1: a1 });
    const r = resolveIdentities([rec("h-new", "a@1", own), old("h-old1", "a@1"), old("h-old2", "slither@0.11.3"), { hypothesis_id: "h-none", generator: "a@1", scheme: "none" }, { hypothesis_id: "h-v9", generator: "a@1", scheme: "unknown", lead_key: "0".repeat(64), named: "agentsmith-lead-key/9" }], SNAP);
    expect(r.groups.map((g) => [g.status, g.key_scheme, g.members])).toEqual(expect.arrayContaining([["resolved", LEAD_KEY_SCHEMA, ["h-new"]], ["legacy", LEAD_KEY_SCHEMA_V1, ["h-old1", "h-old2"]], ["unkeyed", "none", ["h-none"]], ["unkeyed", "agentsmith-lead-key/9", ["h-v9"]]]));
    expect(r.groups).toHaveLength(4);
    const legacy = r.decisions.find((d) => d.decision === "legacy")!;
    expect(legacy).toMatchObject({ rule: "legacy_key_scheme_1", relationship: "uncertain", provenance: { key_scheme: LEAD_KEY_SCHEMA_V1 } });
    expect(legacy.reason).toMatch(/NOT established/); expect(legacy.reason).toMatch(/not re-derived under scheme 2/);
    expect(r.relationships).toEqual([]); // no relationship is claimed between schemes
    expect(leadKeyV1(a1)).not.toBe(own.lead_key);
  });
});

describe("lead identity across snapshots (continuityOf)", () => {
  const snap = (id: string, at: string, leads: LeadIdentity[], o: Partial<SnapshotKeys> = {}): SnapshotKeys => ({ snapshot_id: id, commit_sha: id.repeat(40).slice(0, 40), created_at: at, scheme2_steps: ["analyze_structure"],
    scheme2: leads.map((l) => ({ lead_key: l.lead_key, anchor: l.anchor, file: l.facts.file, step_key: "analyze_structure", ordinal_dependent: l.facts.ordinal_dependent })), scheme1_keys: 0, ...o });
  const v1 = analyse(VAULT()); const K = specialist(v1, "reentrancy", "withdraw");

  it("7. an issue that changes slightly is NOT continued: a new key, with the lead it may have come from marked `uncertain`", () => {
    const v2 = analyse(VAULT({ withdrawTarget: "payable(msg.sender)" })); const changed = specialist(v2, "reentrancy", "withdraw");
    expect(changed.lead_key).not.toBe(K.lead_key);
    const r = continuityOf([snap("1", "2026-01-01T00:00:00Z", v1.leads.map((l) => l.identity)), snap("2", "2026-01-02T00:00:00Z", v2.leads.map((l) => l.identity))], "2")!;
    const c = r.leads.find((l) => l.lead_key === changed.lead_key)!;
    expect(c.status).toBe("first_seen");
    expect(c.possibly_changed_from).toEqual([{ lead_key: K.lead_key, relationship: "uncertain", rule: "same_function_and_class_changed_mechanism", reason: expect.stringMatching(/not established, so the two are not joined/),
      removed_tokens: ["call:low-level-call:msg.sender@withdraw()#0"], added_tokens: ["call:low-level-call:payable(msg.sender)@withdraw()#0"] }]);
    expect(r.disappeared.map((d) => d.lead_key)).toContain(K.lead_key);
    // the untouched lead of claim() simply continues
    expect(r.leads.find((l) => l.lead_key === specialist(v2, "reentrancy", "claim").lead_key)).toMatchObject({ status: "continuing", possibly_changed_from: [] });
  });

  it("8. an issue that disappears and later reappears is the same key again, with the snapshots it was absent from", () => {
    const fixed = analyse(VAULT().replace('(bool ok, ) = msg.sender.call{value: amount}("");\n        require(ok);\n        balances[msg.sender] = 0;', 'balances[msg.sender] = 0;\n        (bool ok, ) = msg.sender.call{value: amount}("");\n        require(ok);'));
    expect(fixed.leads.some((l) => l.identity.lead_key === K.lead_key)).toBe(false);
    const hist = [snap("1", "2026-01-01T00:00:00Z", v1.leads.map((l) => l.identity)), snap("2", "2026-01-02T00:00:00Z", fixed.leads.map((l) => l.identity)), snap("3", "2026-01-03T00:00:00Z", analyse("\n\n" + VAULT(), "src/moved/Vault.sol").leads.map((l) => l.identity))];
    expect(continuityOf(hist, "2")!.disappeared).toEqual([expect.objectContaining({ lead_key: K.lead_key, producing_step_ran_now: true, note: expect.stringMatching(/NOT evidence that the issue is fixed/) })]);
    const again = continuityOf(hist, "3")!.leads.find((l) => l.lead_key === K.lead_key)!;
    expect(again).toMatchObject({ status: "reappeared", first_seen: { snapshot_id: "1" }, absent_in: [expect.objectContaining({ snapshot_id: "2" })], moved_from: "src/Vault.sol" });
    expect(again.seen_in.map((s) => s.snapshot_id)).toEqual(["1"]);
  });

  it("review M2: a key that names a statement by its ordinal is `uncertain` across snapshots, never `continuing`", () => {
    const ord = (o: SnapshotKeys) => { for (const k of o.scheme2) if (k.lead_key === K.lead_key) k.ordinal_dependent = true; return o; };
    for (const [first, second] of [[true, false], [false, true], [true, true]]) {
      const a = snap("1", "2026-01-01T00:00:00Z", [K]); const b = snap("2", "2026-01-02T00:00:00Z", [K]);
      const c = continuityOf([first ? ord(a) : a, second ? ord(b) : b], "2")!.leads.find((l) => l.lead_key === K.lead_key)!;
      expect(c.status, `${first}/${second}`).toBe("uncertain"); expect(c.ordinal_dependent).toBe(true); expect(c.note).toMatch(/NOT claimed to be the same issue/);
    }
    expect(continuityOf([snap("1", "2026-01-01T00:00:00Z", [K]), snap("2", "2026-01-02T00:00:00Z", [K])], "2")!.leads.find((l) => l.lead_key === K.lead_key)!.status).toBe("continuing");
  });

  it("is honest about what it cannot compare: scheme-1 snapshots, and an engine that did not run", () => {
    const legacy: SnapshotKeys = { snapshot_id: "0", commit_sha: "0".repeat(40), created_at: "2025-12-31T00:00:00Z", scheme2_steps: [], scheme2: [], scheme1_keys: 4 };
    const r = continuityOf([legacy, snap("1", "2026-01-01T00:00:00Z", [K])], "1")!;
    expect(r).toMatchObject({ snapshots_compared: 0, legacy_snapshots_not_comparable: 1 });
    expect(r.leads[0]).toMatchObject({ status: "first_seen", seen_in: [] }); // "first seen under scheme 2", not "new": the legacy snapshot is counted, not reinterpreted
    expect(r.ordering).toMatch(/commit ancestry is not known and not claimed/);
    const bySlither = { ...snap("1", "2026-01-01T00:00:00Z", [K]), scheme2_steps: ["analyze_structure", "slither_scan"] }; bySlither.scheme2[0]!.step_key = "slither_scan";
    const gone = continuityOf([bySlither, snap("2", "2026-01-02T00:00:00Z", [])], "2")!.disappeared[0]!;
    expect(gone).toMatchObject({ producing_step_ran_now: false, note: expect.stringMatching(/did not record leads on this snapshot: its absence says nothing/) });
    expect(continuityOf([snap("1", "2026-01-01T00:00:00Z", [K])], "missing")).toBeNull();
  });
});

describe("review M6: an investigation with a contributing generator of unknown family is never cross-family", () => {
  it("caps the relation at unknown-family when any generator's family is not recorded", () => {
    const fams = new Set(["static-structural"]);
    expect(relationToInvestigation("cross-family", "dynamic-execution", fams, true)).toBe("unknown-family"); // was: cross-family
    expect(relationToInvestigation("cross-family", "dynamic-execution", fams, false)).toBe("cross-family");
    expect(relationToInvestigation("cross-family", "static-structural", fams, true)).toBe("same-family"); // shares a known family: still same-family
    expect(relationToInvestigation("abstention", null, fams, true)).toBe("abstention");
    expect(relationToInvestigation("unknown-family", null, fams, false)).toBe("unknown-family");
  });
});
