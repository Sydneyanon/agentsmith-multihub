import { describe, expect, it } from "vitest";
import { continuityOf, identifyLead, IDENTITY_BOUNDS, LEAD_KEY_SCHEMA, leadKey, LeadSourceIndex, parameterTypes, resolveIdentities, scanSource,
  type IdentityRecord, type LeadIdentity, type LeadLocator, type SnapshotKeys } from "./lead-identity.js";
import { computeStructuralAnalysis } from "./pipeline.js";
import type { SharedProtocolModel } from "./shared-model.js";

/**
 * Regression tests for the independent review of key scheme 2 (C3.1). Each `describe` names the finding it covers; each test failed on
 * the code the review probed. Pure: the real analysis builds the shared model; pointers are what any producer supplies.
 */
const SNAP = { repository: "acme/v", commit_sha: "a".repeat(40), manifest_sha256: "b".repeat(64) };
function world(sources: Array<{ path: string; text: string }>) {
  const c = computeStructuralAnalysis(sources, { snapshot: SNAP, dependencies: null });
  const ix = new LeadSourceIndex(sources, JSON.parse(c.sharedModel!.json) as SharedProtocolModel, { model_sha256: c.sharedModel!.sha256, ...SNAP });
  return { c, ix };
}
const lineOf = (text: string, needle: string, nth = 0): number => { const hits = text.split("\n").map((l, i) => (l.includes(needle) ? i + 1 : 0)).filter(Boolean); if (hits[nth] === undefined) throw new Error(`no ${needle}`); return hits[nth]!; };
const lead = (ix: LeadSourceIndex, file: string, line: number, o: Partial<LeadLocator> = {}): LeadIdentity => identifyLead(ix, { class: "reentrancy", contract: "Vault", function: "withdraw", file, line, mechanismLines: [line], written: [], ...o });
const rec = (id: string, generator: string, i: LeadIdentity): IdentityRecord => ({ hypothesis_id: id, generator, scheme: LEAD_KEY_SCHEMA, lead_key: i.lead_key, anchor: i.anchor, facts: i.facts });
const S = { snapshot_id: "s", repository: "acme/v", commit_sha: "a".repeat(40) };

describe("H1: overloaded functions are different functions", () => {
  const OVERLOADS = `pragma solidity ^0.8.0;
contract Vault {
  mapping(address => uint256) public balances;
  function deposit() external payable { balances[msg.sender] += msg.value; }
  function withdraw(uint256 amount) external {
    require(balances[msg.sender] >= amount);
    (bool ok, ) = msg.sender.call{value: amount}("");
    require(ok);
    balances[msg.sender] -= amount;
  }
  function withdraw(uint256 amount, address to) external {
    require(balances[msg.sender] >= amount);
    (bool ok, ) = msg.sender.call{value: amount}("");
    require(ok);
    balances[msg.sender] -= amount;
  }
}
`;
  it("the same vulnerable statement in withdraw(uint256) and withdraw(uint256,address) gives two keys and two investigations, never same_issue", () => {
    const { c } = world([{ path: "src/Vault.sol", text: OVERLOADS }]);
    const re = c.findings.map((f, i) => ({ f, id: c.leadIdentities![i]! })).filter((x) => x.f.class === "reentrancy");
    expect(re).toHaveLength(2);
    expect(re.map((x) => x.id.anchor.function)).toEqual(["withdraw(uint256)", "withdraw(uint256,address)"]);
    expect(re.map((x) => x.id.anchor.mechanism)).toEqual([["call:low-level-call:msg.sender@withdraw(uint256)#0"], ["call:low-level-call:msg.sender@withdraw(uint256,address)#0"]]);
    expect(re[0]!.id.lead_key).not.toBe(re[1]!.id.lead_key);
    const r = resolveIdentities(re.map((x, i) => rec(`h${i}`, "solidity-structural-specialists@1", x.id)), S);
    expect(r.groups).toHaveLength(2); expect(r.decisions.some((d) => d.decision === "merged")).toBe(false);
    expect(r.relationships).toEqual([]); // two functions: not even "related"
  });
  it("a lead that names an overloaded function without a pointer into one of its declarations is unresolved, with the reason", () => {
    const { ix } = world([{ path: "src/Vault.sol", text: OVERLOADS }]);
    const nowhere = identifyLead(ix, { class: "reentrancy", contract: "Vault", function: "withdraw", file: "src/Vault.sol", line: 1, mechanismLines: [], written: [] });
    expect(nowhere.anchor).toMatchObject({ function: "withdraw(?)", mechanism_status: "unresolved" });
    expect(nowhere.facts.unresolved_reason).toMatch(/Vault\.withdraw has 2 declarations \(withdraw\(uint256\), withdraw\(uint256,address\)\) and the lead's pointers do not say which/);
    // a function-level lead whose line IS the declaration it means gets that declaration's identity (still no mechanism)
    const second = identifyLead(ix, { class: "reentrancy", contract: "Vault", function: "withdraw(uint256,address)", file: "src/Vault.sol", line: lineOf(OVERLOADS, "function withdraw(uint256 amount, address to)"), mechanismLines: [], written: [] });
    expect(second.anchor).toMatchObject({ function: "withdraw(uint256,address)", mechanism_status: "unresolved" });
  });
  it("parameter types are read as written, without names or data locations", () => {
    expect(parameterTypes("uint256 amount, address payable to, bytes calldata data, uint256[] memory xs, mapping(address => uint256) storage m, IERC20 token")).toBe("uint256,addresspayable,bytes,uint256[],mapping(address=>uint256),IERC20");
    expect(parameterTypes("")).toBe(""); expect(parameterTypes("uint256")).toBe("uint256"); expect(parameterTypes("address")).toBe("address");
  });
});

const TWO = `pragma solidity ^0.8.0;
contract Vault {
  mapping(address => uint256) public balances;
  mapping(address => uint256) public rewards;
  function withdraw(uint256 amount) external {
    (bool ok, ) = msg.sender.call{value: amount}("");
    require(ok);
    balances[msg.sender] -= amount;
    (bool ok2, ) = msg.sender.call{value: amount}("");
    require(ok2);
    rewards[msg.sender] -= amount;
    total -= amount;
    total -= amount;
  }
  uint256 total;
}
`;

describe("M1: a lead that names no affected state does not bridge leads the resolver split", () => {
  const { ix } = world([{ path: "s.sol", text: TWO }]); const at = lineOf(TWO, "bool ok,");
  const a = lead(ix, "s.sol", at, { written: ["balances"] }); const b = lead(ix, "s.sol", at, { written: ["totalSupply"] }); const none = lead(ix, "s.sol", at, { written: [] });
  it("two leads with disjoint affected state stay split when a third lead names none; the third is its own, uncertain, investigation", () => {
    expect(new Set([a.lead_key, b.lead_key, none.lead_key]).size).toBe(1);
    const two = resolveIdentities([rec("h1", "a@1", a), rec("h2", "b@1", b)], S);
    expect(two.groups.map((g) => g.members)).toEqual([["h1"], ["h2"]]);
    const three = resolveIdentities([rec("h1", "a@1", a), rec("h2", "b@1", b), rec("h3", "slither@1", none)], S);
    expect(three.groups.map((g) => g.members).sort()).toEqual([["h1"], ["h2"], ["h3"]]); // was ONE group of three
    expect(three.decisions.some((d) => d.decision === "merged")).toBe(false);
    expect(three.decisions.filter((d) => d.decision === "split")).toHaveLength(3); expect(three.relationships).toHaveLength(3);
    for (const r of three.relationships) expect(r.relationship).toBe("uncertain");
    expect(three.relationships.map((r) => r.rule).sort()).toEqual(["same_statement_disjoint_state", "same_statement_state_not_named", "same_statement_state_not_named"]);
    // the order the records arrive in does not change the result
    const other = resolveIdentities([rec("h3", "slither@1", none), rec("h2", "b@1", b), rec("h1", "a@1", a)], S);
    expect(other.groups.map((g) => [g.investigation_id, g.members])).toEqual(three.groups.map((g) => [g.investigation_id, g.members]));
  });
  it("without a split, a lead that names no state still joins the one group there is", () => {
    const r = resolveIdentities([rec("h1", "a@1", a), rec("h3", "slither@1", none), rec("h4", "c@1", lead(ix, "s.sol", at, { written: ["balances", "x"] }))], S);
    expect(r.groups.map((g) => g.members)).toEqual([["h1", "h4", "h3"].sort()]); expect(r.decisions.map((d) => d.decision)).toEqual(["merged"]);
  });
});

describe("M2: a key that depends on a statement's ordinal is never reported as continuing", () => {
  const snap = (id: string, at: string, ids: LeadIdentity[]): SnapshotKeys => ({ snapshot_id: id, commit_sha: id.repeat(40).slice(0, 40), created_at: at, scheme2_steps: ["analyze_structure"], scheme1_keys: 0,
    scheme2: ids.map((i) => ({ lead_key: i.lead_key, anchor: i.anchor, file: i.facts.file, step_key: "analyze_structure", ordinal_dependent: i.facts.ordinal_dependent })) });
  it("twin statements are marked ordinal-dependent; a unique statement is not", () => {
    const { ix } = world([{ path: "s.sol", text: TWO }]);
    expect(lead(ix, "s.sol", lineOf(TWO, "bool ok,")).facts.ordinal_dependent).toBe(true); expect(lead(ix, "s.sol", lineOf(TWO, "bool ok2")).facts.ordinal_dependent).toBe(true);
    expect(lead(ix, "s.sol", lineOf(TWO, "total -= amount", 1)).facts.ordinal_dependent).toBe(true);
    expect(lead(ix, "s.sol", lineOf(TWO, "require(ok);")).facts.ordinal_dependent).toBe(false);
  });
  it("an identical call inserted above rotates the ordinals: no lead is reported as continuing, each is uncertain with the reason", () => {
    const { ix } = world([{ path: "s.sol", text: TWO }]);
    const a = lead(ix, "s.sol", lineOf(TWO, "bool ok,")); const b = lead(ix, "s.sol", lineOf(TWO, "bool ok2"));
    const INS = TWO.replace("    (bool ok, ) =", "    (bool okN, ) = msg.sender.call{value: amount}(\"\");\n    (bool ok, ) =");
    const { ix: ix2 } = world([{ path: "s.sol", text: INS }]);
    const n0 = lead(ix2, "s.sol", lineOf(INS, "bool okN")); const a2 = lead(ix2, "s.sol", lineOf(INS, "bool ok,")); const b2 = lead(ix2, "s.sol", lineOf(INS, "bool ok2"));
    expect(n0.lead_key).toBe(a.lead_key); expect(a2.lead_key).toBe(b.lead_key); // the rotation itself: the NEW call has the OLD key (an honest limit of an ordinal)
    const r = continuityOf([snap("1", "2026-01-01T00:00:00Z", [a, b]), snap("2", "2026-01-02T00:00:00Z", [n0, a2, b2])], "2")!;
    expect(r.leads.map((l) => l.status)).not.toContain("continuing");
    for (const l of r.leads.filter((x) => x.lead_key === a.lead_key || x.lead_key === b.lead_key)) { expect(l.status).toBe("uncertain"); expect(l.ordinal_dependent).toBe(true); expect(l.note).toMatch(/identical statement.*cannot be told apart from an insertion or removal/); }
  });
  it("a statement that was unique and gains a twin above it: the key that now names the NEW statement is uncertain, not continuing", () => {
    const ONE = TWO.replace("    total -= amount;\n    total -= amount;\n", "    total -= amount;\n");
    const { ix } = world([{ path: "s.sol", text: ONE }]); const before = lead(ix, "s.sol", lineOf(ONE, "total -= amount"));
    expect(before.facts.ordinal_dependent).toBe(false);
    const { ix: ix2 } = world([{ path: "s.sol", text: TWO }]); const first = lead(ix2, "s.sol", lineOf(TWO, "total -= amount", 0)); const second = lead(ix2, "s.sol", lineOf(TWO, "total -= amount", 1));
    expect(first.lead_key).toBe(before.lead_key);
    const r = continuityOf([snap("1", "2026-01-01T00:00:00Z", [before]), snap("2", "2026-01-02T00:00:00Z", [first, second])], "2")!;
    expect(r.leads.find((l) => l.lead_key === before.lead_key)).toMatchObject({ status: "uncertain", ordinal_dependent: true });
    // and a key that is NOT ordinal-dependent on either side still continues
    const u = lead(ix2, "s.sol", lineOf(TWO, "require(ok);"));
    expect(continuityOf([snap("1", "2026-01-01T00:00:00Z", [u]), snap("2", "2026-01-02T00:00:00Z", [u])], "2")!.leads[0]).toMatchObject({ status: "continuing", ordinal_dependent: false });
  });
});

describe("M4: identifying many leads is linear, not a rescan per pointer", () => {
  it("5000 leads with 50 pointers each into one large file are identified in well under a few seconds", () => {
    const body = Array.from({ length: 4000 }, (_, i) => `    v${i % 7} += ${i % 3};`).join("\n");
    const BIG = `pragma solidity ^0.8.0;\ncontract Vault {\n  uint256 v0; uint256 v1; uint256 v2; uint256 v3; uint256 v4; uint256 v5; uint256 v6;\n  function withdraw() external {\n${body}\n  }\n}\n`;
    const ix = new LeadSourceIndex([{ path: "big.sol", text: BIG }], null, { model_sha256: null, ...SNAP });
    const started = Date.now();
    let resolved = 0;
    for (let i = 0; i < 5000; i++) { const lines = Array.from({ length: 50 }, (_, k) => 5 + ((i * 53 + k * 79) % 4000)); if (lead(ix, "big.sol", lines[0]!, { function: "withdraw", mechanismLines: lines }).anchor.mechanism_status === "resolved") resolved += 1; }
    const ms = Date.now() - started;
    expect(resolved).toBe(5000);
    expect(ms).toBeLessThan(8000); // before: every pointer rescanned its function (minutes for this input)
  });
});

describe("M5: every recorded entry can be read back: over-long parts are hashed at write time, never truncated into a collision", () => {
  it("a 301-character function name, long statements and long variable names stay inside the reader's bounds and stay distinct", () => {
    const long = "x".repeat(320); const name = "w".repeat(301);
    const T = `pragma solidity ^0.8.0;\ncontract Vault {\n  uint256 ${long}a; uint256 ${long}b;\n  function ${name}() external {\n    ${long}a = 1;\n    ${long}b = 1;\n  }\n}\n`;
    const ix = new LeadSourceIndex([{ path: "s.sol", text: T }], null, { model_sha256: null, ...SNAP });
    const a = lead(ix, "s.sol", 5, { function: name, written: [`${long}a`] }); const b = lead(ix, "s.sol", 6, { function: name, written: [`${long}b`] });
    for (const i of [a, b]) {
      expect(i.anchor.function.length).toBeLessThanOrEqual(IDENTITY_BOUNDS.function); expect(i.anchor.function).toMatch(/^w{200,}~sha256:[0-9a-f]{64}$/);
      for (const t of i.anchor.mechanism) expect(t.length).toBeLessThanOrEqual(IDENTITY_BOUNDS.token);
      for (const w of i.facts.written) expect(w.length).toBeLessThanOrEqual(IDENTITY_BOUNDS.written);
      expect(i.lead_key).toBe(leadKey(i.anchor));
    }
    expect(a.anchor.mechanism_status).toBe("resolved");
    expect(a.anchor.mechanism[0]).not.toBe(b.anchor.mechanism[0]); // two statements that differ only after 300 characters: was ONE token
    expect(a.lead_key).not.toBe(b.lead_key); expect(a.facts.written[0]).not.toBe(b.facts.written[0]);
    // a function whose name differs only after the bound is another function
    const other = identifyLead(ix, { class: "reentrancy", contract: "Vault", function: `${name}z`, file: "s.sol", line: 5, mechanismLines: [], written: [] });
    expect(other.anchor.function).not.toBe(a.anchor.function);
  });
  it("more pointers, tokens or variables than the reader accepts are bounded with a stated remainder", () => {
    const { ix } = world([{ path: "s.sol", text: TWO }]);
    const many = lead(ix, "s.sol", lineOf(TWO, "bool ok,"), { written: Array.from({ length: 80 }, (_, i) => `v${String(i).padStart(3, "0")}`), mechanismLines: Array.from({ length: 200 }, (_, i) => i + 1) });
    expect(many.facts.written).toHaveLength(IDENTITY_BOUNDS.written_count); expect(many.facts.written.at(-1)).toMatch(/^more:31~sha256:[0-9a-f]{64}$/);
    expect(many.facts.mechanism_lines.length).toBeLessThanOrEqual(IDENTITY_BOUNDS.pointers);
  });
});

describe("L3 / L4: strings and comments are not code", () => {
  it("`//`, `;`, `{` inside a string literal do not break a statement, and a comment does not either", () => {
    const U = `pragma solidity ^0.8.0;\ncontract Vault {\n  uint total;\n  function withdraw() external {\n    string memory s = "http://a; {"; total = 1;\n    emit Log("x // not a comment",\n      total); /* ; { */ total = 2;\n  }\n  event Log(string a, uint b);\n}\n`;
    const { code, shape } = scanSource(U);
    expect(code).toContain('"http://a; {"'); expect(shape).not.toContain("http://a"); expect(shape.split("\n").length).toBe(U.split("\n").length); expect(shape).not.toContain("not a comment"); expect(code).not.toContain("/* ; { */");
    const ix = new LeadSourceIndex([{ path: "s.sol", text: U }], null, { model_sha256: null, ...SNAP });
    expect(ix.statementAt("s.sol", 5)).toMatchObject({ start: 5, end: 5, text: 'stringmemorys="http://a;{";total=1;' }); // the string is kept in the text, whole
    expect(ix.statementAt("s.sol", 6)).toMatchObject({ start: 6, end: 7 }); expect(ix.statementAt("s.sol", 7)).toMatchObject({ start: 6, end: 7 }); // the `//` in the string did not cut the statement
    expect(ix.statementAt("s.sol", 6)!.text).toBe('emitLog("x//notacomment",total);total=2;');
  });
  it("a string or a comment that reads `contract Vault` does not declare a contract: the name stays unambiguous", () => {
    const fake = [{ path: "src/V.sol", text: TWO }, { path: "src/O.sol", text: 'pragma solidity ^0.8.0;\n// contract Vault { }\n/* library Vault {} */\ncontract Other { string public s = "the contract Vault { is here"; }\n' }];
    const { ix } = world(fake);
    expect(ix.declaringFiles("Vault")).toEqual(["src/V.sol"]);
    const i = lead(ix, "src/V.sol", lineOf(TWO, "bool ok,"));
    expect(i.anchor.contract_scope).toBe(""); // was "src/V.sol": the fake declaration made the path part of the identity
    expect(i.lead_key).toBe(lead(world([{ path: "moved/V.sol", text: TWO }]).ix, "moved/V.sol", lineOf(TWO, "bool ok,")).lead_key); // so a file move keeps the key
  });
});

describe("L2: a worker's pointer cannot be labelled with another contract or function", () => {
  const { ix } = world([{ path: "s.sol", text: TWO.replace("  uint256 total;\n", "  uint256 total;\n  function other() external {\n    total = 7;\n  }\n") }]);
  const text = TWO.replace("  uint256 total;\n", "  uint256 total;\n  function other() external {\n    total = 7;\n  }\n");
  it("a worker-reported pointer outside the function (or contract) the lead names leaves the mechanism unresolved, with the reason", () => {
    const call = lineOf(text, "bool ok,");
    const honest = lead(ix, "s.sol", call, { pointerSource: "worker_reported" });
    expect(honest.anchor.mechanism_status).toBe("resolved"); expect(honest.facts.pointer_source).toBe("worker_reported");
    const mislabelled = lead(ix, "s.sol", call, { function: "other", pointerSource: "worker_reported" });
    expect(mislabelled.anchor).toMatchObject({ function: "other()", mechanism_status: "unresolved", mechanism: [] });
    expect(mislabelled.facts.unresolved_reason).toMatch(/the worker's pointer s\.sol:\d+ does not lie inside Vault\.other\(\) \(it lies in Vault\.withdraw\(uint256\)\)/);
    const wrongContract = lead(ix, "s.sol", call, { contract: "Elsewhere", pointerSource: "worker_reported" });
    expect(wrongContract.anchor.mechanism_status).toBe("unresolved");
    // so a worker cannot make its lead merge with the specialists' lead of ANOTHER function by pointing at that function's statement
    const victim = lead(ix, "s.sol", lineOf(text, "total = 7;"), { function: "other" });
    const forged = lead(ix, "s.sol", lineOf(text, "total = 7;"), { function: "withdraw", pointerSource: "worker_reported" });
    expect(forged.anchor.mechanism_status).toBe("unresolved"); expect(forged.lead_key).not.toBe(victim.lead_key);
  });
  it("the API's own pointers are recorded as api_derived (the default)", () => { expect(lead(ix, "s.sol", lineOf(text, "bool ok,")).facts.pointer_source).toBe("api_derived"); });
});
