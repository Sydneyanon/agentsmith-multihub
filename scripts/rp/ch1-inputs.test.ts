import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { apexCandidates, blindFile, type Candidate, caseDir, chooseFinding, labelFor, type LockDoc, lockSubset, restrictImage, shownFinding, slitherCandidates, structuralCandidates } from "./ch1-inputs.js";
import type { LeakTokens } from "./trial-core.js";

const CFG = JSON.parse(readFileSync(fileURLToPath(new URL("./leak-tokens.json", import.meta.url)), "utf8")) as LeakTokens;

describe("CH-1 finding candidates and the finding rule", () => {
  it("Structural: only the label class's findings, with the claim as message", () => {
    const raw = JSON.stringify({ findings: [{ class: "reentrancy", contract: "B", function: "w", line: 9, claim: "re-enters" }, { class: "tx-origin", contract: "B", function: "o", line: 3, claim: "x" }] });
    expect(structuralCandidates(raw, ["reentrancy"])).toEqual([{ class: "reentrancy", contract: "B", function: "w", lines: [9], message: "re-enters" }]);
  });
  it("Slither: lines from non-contract elements only", () => {
    const d = [{ check: "reentrancy-eth", bugClass: "reentrancy", description: "Reentrancy in B.w (contracts/x_vulnerable.sol#5-9)\n", elements: [{ type: "contract", name: "B", contract: "B", lines: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] }, { type: "function", name: "w", contract: "B", lines: [5, 6, 7, 8, 9] }] },
      { check: "solc-version", bugClass: null, description: "x", elements: [] }];
    expect(slitherCandidates(d, ["reentrancy"])).toEqual([{ class: "reentrancy", check: "reentrancy-eth", contract: "B", function: "w", lines: [5, 6, 7, 8, 9], message: "Reentrancy in B.w (contracts/x_vulnerable.sol#5-9)" }]);
  });
  it("APEX: every violation, no lines", () => {
    const c = apexCandidates([{ contract: "B", function: "w", candidate: "c", family: "fam", invariant: "inv", path: [{ actor: "alice", call: "w()", value: "0" }] }]);
    expect(c[0]).toMatchObject({ contract: "B", function: "w", lines: [] }); expect(c[0]!.message).toContain("alice calls w()");
  });
  it("prefers a candidate overlapping the label, then the first line", () => {
    const a: Candidate = { class: "r", contract: "B", function: "f", lines: [3], message: "a" }; const b: Candidate = { class: "r", contract: "B", function: "g", lines: [20], message: "b" };
    expect(chooseFinding([a, b], { functions: ["g"], lines: [] })).toEqual({ chosen: b, overlap: true });
    expect(chooseFinding([b, a], { functions: ["h"], lines: [] })).toEqual({ chosen: a, overlap: false });
    expect(chooseFinding([a], null)).toEqual({ chosen: a, overlap: false });
    expect(chooseFinding([], null)).toEqual({ chosen: null, overlap: false });
  });
  it("shows the finding with Target.sol for the engine's path and renamed contracts and functions", () => {
    const f = shownFinding("slither", { class: "reentrancy", contract: "ReentranceBank", function: "w", lines: [5], message: "Reentrancy in ReentranceBank.w (contracts/sb-x_vulnerable.sol#5)" }, "contracts/sb-x_vulnerable.sol", { ReentranceBank: "Contract1" });
    expect(f).toEqual({ engine: "Slither", class: "reentrancy", contract: "Contract1", function: "w", lines: [5], message: "Reentrancy in Contract1.w (Target.sol#5)" });
    expect(shownFinding("slither", { class: "arithmetic", contract: "C", function: "overflowAdd", lines: [], message: "C.overflowAdd" }, "p", { overflowAdd: "fn1" })).toMatchObject({ function: "fn1", message: "C.fn1" });
    expect(shownFinding("apex", { class: "x", contract: "constructor", function: null, lines: [], message: "m" }, "p", {}).contract).toBe("constructor");
  });
  it("revision 3: the finding's lines and the message's line references are Target lines through the line map", () => {
    const lineMap = [1, 2, 4, 5, 6, 8, 9]; // original lines 3 and 7 were comment-only
    const f = shownFinding("slither", { class: "reentrancy", contract: "B", function: "w", lines: [4, 5, 6, 7, 8], message: "Reentrancy in B.w (contracts/x.sol#4-8): call (contracts/x.sol#6); also contracts/x.sol:9 and contracts/x.sol#7" }, "contracts/x.sol", {}, lineMap);
    expect(f.lines).toEqual([3, 4, 5, 6]); expect(f.message).toBe("Reentrancy in B.w (Target.sol#3-6): call (Target.sol#5); also Target.sol:7 and Target.sol#7"); expect(f.unmapped).toBe(1);
  });
  it("names case folders by order only", () => { expect(caseDir(7)).toBe("007"); });
});

describe("CH-1 label locations (C1)", () => {
  it("dev pair: the labelled functions in the labelled contract", () => { expect(labelFor({ set: "real", version: "fixed" }, { devFunction: "a, b", devContract: "V" })).toEqual({ functions: ["a", "b"], lines: [], qualified: ["V.a", "V.b"] }); });
  it("mutation fixed: labelled functions and only the changed lines inside them", () => {
    const fixed = "contract A {\n modifier g() { _; }\n function f() g public {\n  x;\n }\n function h() g public {\n }\n}\n";
    const vul = "contract A {\n\n function f() public {\n  x;\n }\n function h() public {\n }\n}\n";
    expect(labelFor({ set: "mutation", version: "fixed" }, { mutation: { changed: [2, 4, 6], fixedText: fixed, vulText: vul, n11: { lines: [4], functions: ["f"] } } })).toEqual({ functions: ["f"], lines: [4], qualified: ["A.f"] });
    expect(labelFor({ set: "mutation", version: "vulnerable" }, { mutation: { changed: [2], fixedText: fixed, vulText: vul, n11: { lines: [4], functions: ["f"] } } })).toEqual({ functions: ["f"], lines: [4], qualified: ["A.f"] });
  });
  it("synthetic twin: the differing lines and their functions; nothing: null", () => {
    const v = "contract A {\n function f() public {\n  a;\n }\n}\n"; const x = v.replace("a;", "b;");
    expect(labelFor({ set: "library", version: "fixed" }, { synthetic: { vulnerable: v, fixed: x } })).toEqual({ functions: ["f"], lines: [3], qualified: ["A.f"] });
    expect(labelFor({ set: "library", version: "vulnerable" }, {})).toBeNull();
  });
});

describe("C3: the Q-004 lock as a byte-identical subset", () => {
  const art = (name: string, version: string, sha = "s") => ({ name, version, install: { sha256: sha } });
  const q: LockDoc = { artifacts: [art("forge", "1"), art("solc", "0.4.26")], python_packages: { a: 1 }, image_root: "/r" };
  it("accepts an active lock that only adds solc versions", () => {
    expect(lockSubset(q, { ...q, artifacts: [...q.artifacts, art("solc", "0.8.20")] })).toEqual({ ok: true, extra: ["solc@0.8.20"] });
  });
  it("refuses a changed artifact, a missing one, other additions or changed Python packages", () => {
    expect(lockSubset(q, { ...q, artifacts: [art("forge", "1", "other"), art("solc", "0.4.26")] }).ok).toBe(false);
    expect(lockSubset(q, { ...q, artifacts: [art("forge", "1")] }).ok).toBe(false);
    expect(lockSubset(q, { ...q, artifacts: [...q.artifacts, art("slither", "2")] }).ok).toBe(false);
    expect(lockSubset(q, { ...q, python_packages: { a: 2 } }).ok).toBe(false);
  });
  it("restricts the image's solc set and manifest", () => {
    const im = { solc: new Map([["0.4.26", "/a"], ["0.8.20", "/b"]]), manifest: [{ name: "solc", version: "0.4.26" }, { name: "solc", version: "0.8.20" }, { name: "forge", version: "1" }], other: 1 };
    const r = restrictImage(im, q); expect([...r.solc.keys()]).toEqual(["0.4.26"]); expect(r.manifest.map((m) => `${m.name}@${m.version}`)).toEqual(["solc@0.4.26", "forge@1"]); expect(r.other).toBe(1);
  });
});

describe("C4: blinding a file (comments removed, leak flag, rename with compile check)", () => {
  const src = "pragma solidity ^0.4.19;\n// vulnerable\ncontract IntegerOverflowMul {\n uint c;\n function run(uint i) public { c *= i; }\n}\n";
  it("renames when the renamed file compiles with the solc that compiles the original; the comment line is dropped and mapped", async () => {
    const r = await blindFile(src, CFG, () => ({ ok: true, error: "" }), ["0.4.26"]);
    expect(r.rename).toMatchObject({ status: "renamed", map: { IntegerOverflowMul: "Contract1" }, solc: "0.4.26" });
    expect(r.leak_before.flagged).toBe(true); expect(r.leak.flagged).toBe(false); expect(r.text).not.toContain("vulnerable");
    expect(r.text.split("\n")).toHaveLength(src.split("\n").length - 1); expect(r.line_map).toEqual([1, 3, 4, 5, 6]);
  });
  it("a dev pair is never renamed and its hits count only through the label class or a twin difference", async () => {
    const v = "pragma solidity 0.8.20;\nimport \"./x.sol\";\ncontract Vault {\n uint startTimestamp;\n function exploitableWithdraw() public {}\n}\n";
    const r = await blindFile(v, CFG, () => ({ ok: true, error: "" }), ["0.8.20"], { scope: "none", dev: { labelClass: "reentrancy", twinOriginal: v.replace("exploitableWithdraw", "withdraw") } });
    expect(r.rename.status).toBe("none"); expect(r.leak.tokens_hit).toEqual(["exploit"]);
    const same = await blindFile(v, CFG, () => ({ ok: true, error: "" }), ["0.8.20"], { scope: "none", dev: { labelClass: "reentrancy", twinOriginal: v } });
    expect(same.leak.flagged).toBe(false); expect(same.leak.hits.length).toBe(2);
  });
  it("keeps the blanked original when the renamed file does not compile, or no compiler exists", async () => {
    const r = await blindFile(src, CFG, (_v, s) => ({ ok: !s.includes("Contract1"), error: "Error: x" }), ["0.4.26"]);
    expect(r.rename.status).toBe("compile-failed"); expect(r.text).toContain("IntegerOverflowMul"); expect(r.leak.flagged).toBe(true);
    expect((await blindFile(src, CFG, null, [])).rename.status).toBe("compile-failed");
  });
});
