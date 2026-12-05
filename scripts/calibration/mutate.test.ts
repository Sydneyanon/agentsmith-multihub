import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { acGuard, compileCheck, fixVerified, arCheck, isNoopCall, reGuard, reTransfer, ucRequire } from "./mutate.js";

const v04 = (body: string) => `pragma solidity ^0.4.24;\ncontract C {\n    address owner;\n    mapping(address => uint) bal;\n${body}\n}\n`;

describe("mutation fixed controls (CLAUDE-BRIEF N-13)", () => {
  it("UC-REQUIRE wraps statement-level low-level calls and keeps string literals intact", () => {
    const src = v04('    function f(address w) public {\n        w.call.value(1)(bytes4(keccak256("donate()")));\n        require(w.send(1));\n        bool ok = w.send(2);\n    }');
    const r = ucRequire(src)!;
    expect(r.changed).toEqual([6, 8]);
    expect(r.text.split("\n")[7]).toBe("        bool ok = w.send(2); require(ok);"); // a named result is checked (Grok: 0x663e line 1496)
    expect(ucRequire(v04("    function f(address w) public {\n        bool ok = w.send(2);\n        require(ok);\n    }"))).toBeNull(); // already checked
    expect(r.text.split("\n")[5]).toBe('        require(w.call.value(1)(bytes4(keccak256("donate()"))));');
    const v05 = ucRequire("pragma solidity ^0.5.0;\ncontract C { function f(address payable w) public {\n  w.call(\"\");\n} }")!;
    expect(v05.text).toContain('(bool __mutOk2,) = w.call(""); require(__mutOk2);');
  });
  it("RE-TRANSFER rewrites only unambiguous forms; RE-GUARD locks every state-changing public function of the labelled contract", () => {
    const src = v04('    function w(uint a) public {\n        if(msg.sender.call.value(a)())\n        { bal[msg.sender] -= a; }\n    }\n    function g() public view returns (uint) { return 1; }');
    expect(reTransfer(src)!.text.split("\n")[5]).toBe("        msg.sender.transfer(a); if (true)");
    expect(reTransfer(v04("    function w() public { bool x = msg.sender.call.value(1)(); }"))).toBeNull();
    const g = reGuard(src, { lines: [6], functions: ["w"] })!;
    expect(g.text).toContain("modifier nonReentrant() { require(!__mutLocked); __mutLocked = true; _; __mutLocked = false; }");
    expect(g.text).toContain("function w(uint a) nonReentrant  public {");
    expect(g.text).not.toContain("view returns (uint) nonReentrant");
  });
  it("AC-GUARD makes every state-changing public function of the labelled contract deployer-only; AR-CHECK adds the check before the labelled arithmetic", () => {
    const src = v04("    function setOwner(address o) public { owner = o; }\n    function other() public { }");
    const a = acGuard(src, { lines: [5], functions: ["setOwner"] })!;
    expect(a.text).toContain("function setOwner(address o) public { require(msg.sender == __mutDeployer_C); owner = o; }");
    expect(a.text).toContain("function other() public { require(msg.sender == __mutDeployer_C); }"); // Grok: UpdateBonusCodeAt was missed
    expect(a.text).toContain("contract C { address private __mutDeployer_C = msg.sender;");
    const ar = arCheck(v04("    function t(address to, uint v) public {\n        bal[to] += v;\n    }"), { lines: [6], functions: ["t"] })!;
    expect(ar.text.split("\n")[5]).toBe("        require(bal[to] + (v) >= bal[to]); bal[to] += v;");
    expect(arCheck("pragma solidity ^0.8.0;\ncontract C { uint x; function f(uint v) public { x += v; } }", { lines: [2], functions: ["f"] })).toBeNull();
  });

  it("RE-GUARD puts the lock before the other modifiers (Grok: modifier-reentrancy); AC-GUARD declares the deployer in each guarded contract (Grok: Parity)", () => {
    const m = v04("    function airDrop() hasNoBalance supportsToken  public{\n        tokenBalance[msg.sender] += 20;\n    }\n    modifier hasNoBalance { _; }\n    modifier supportsToken { _; }");
    const g = reGuard(m, { lines: [6], functions: ["airDrop"] })!;
    expect(g.text).toContain("function airDrop() nonReentrant  hasNoBalance supportsToken  public{");
    expect(fixVerified("RE-GUARD", g.text, { lines: [6], functions: ["airDrop"] })).toEqual({ verified: true, problems: [] });
    const two = "pragma solidity ^0.4.24;\ncontract A {\n  function() payable { }\n  function init() { }\n}\ncontract B {\n  function() payable { }\n}";
    const a = acGuard(two, { lines: [4], functions: ["init"] })!;
    expect(a.text).toContain("contract A { address private __mutDeployer_A = msg.sender;");
    expect(a.text).toContain("contract B {\n  function() payable { }"); // B holds no labelled line: untouched
    expect(fixVerified("AC-GUARD", a.text, { lines: [4], functions: ["init"] }).verified).toBe(true);
  });
  it("fixVerified reports a mutant whose fix is incomplete, engine-independently", () => {
    const old = v04("    function airDrop() hasNoBalance publicnonReentrant {\n        x += 1;\n    }\n    modifier hasNoBalance { _; }");
    expect(fixVerified("RE-GUARD", old, { lines: [5], functions: ["airDrop"] }).problems).toEqual(["C.airDrop: the lock is not the first modifier"]);
    expect(fixVerified("UC-REQUIRE", v04("    function f(address w) public {\n        bool res = w.send(1);\n    }"), { lines: [6], functions: ["f"] }).problems)
      .toEqual(["line 6: low-level call or send whose result is not checked"]);
    const ac = v04("    address private __mutDeployer_C = msg.sender;\n    function pop() public { require(msg.sender == __mutDeployer_C); }\n    function update(uint i) public { }");
    expect(fixVerified("AC-GUARD", ac, { lines: [6], functions: ["pop"] }).problems).toEqual(["C.update: not deployer-only"]);
    expect(fixVerified("RE-TRANSFER", v04("    function w() public { msg.sender.call.value(1)(); }"), { lines: [5], functions: ["w"] }).verified).toBe(false);
    expect(fixVerified("AR-CHECK", v04("    function t(uint v) public {\n        x += v;\n    }"), { lines: [6], functions: ["t"] }).problems).toEqual(["line 6: labelled arithmetic without a check"]);
  });

  const MUT = process.env.AGENTSMITH_MUTATION_DIR;
  it.skipIf(!MUT || !existsSync(join(MUT ?? "", "controls.json")))("in a generated set, every mutant differs from its source only on the lines it declares", () => {
    const { controls } = JSON.parse(readFileSync(join(MUT!, "controls.json"), "utf8")) as { controls: Array<{ id: string; changed_lines: number[] }> };
    expect(controls.length).toBeGreaterThanOrEqual(100);
    for (const c of controls) {
      const a = readFileSync(join(MUT!, "entries", c.id, "vulnerable.sol"), "utf8").split("\n"), b = readFileSync(join(MUT!, "entries", c.id, "fixed.sol"), "utf8").split("\n");
      expect(b.length, c.id).toBe(a.length);
      const diff = a.flatMap((x, i) => (x === b[i] ? [] : [i + 1]));
      expect(diff, c.id).toEqual(c.changed_lines);
    }
  });
});

describe("compile check and no-op calls (Grok, Phase 1 round 2)", () => {
  const SRC = "pragma solidity ^0.4.18;\ncontract C {\n  function f(address a) public {\n    a.call.value(1);\n    a.call(bytes4(1));\n  }\n}\n";
  it("never wraps a low-level call that is not invoked, and fails a control whose labelled line is one", () => {
    expect([isNoopCall("a.call.value(1);"), isNoopCall("a.call.gas(5).value(x(1));"), isNoopCall("a.call.value(1)();"), isNoopCall("a.call(d);")]).toEqual([true, true, false, false]);
    const r = ucRequire(SRC)!; expect(r.changed).toEqual([5]); expect(r.text.split("\n")[3]).toBe("    a.call.value(1);");
    expect(fixVerified("UC-REQUIRE", r.text, { lines: [5], functions: [] }).verified).toBe(true);
    expect(fixVerified("UC-REQUIRE", r.text, { lines: [4], functions: [] }).problems).toEqual(["line 4: the labelled statement is a low-level call that is never invoked (a no-op): no mechanical fix exists"]);
  });
  it("compiles the mutant with the highest pinned solc that compiles the original", () => {
    const calls: string[] = []; const compile = (v: string, src: string) => { calls.push(`${v}:${src}`); return { ok: !src.includes("BAD") && !(v === "0.4.26" && src.includes("OLD")), error: src.includes("BAD") ? "Error: x" : "" }; };
    const orig = "pragma solidity ^0.4.11; // OLD";
    expect(compileCheck(orig, `${orig} fixed`, ["0.4.11", "0.4.26", "0.8.30"], compile)).toEqual({ status: "ok", solc: "0.4.11" });
    expect(compileCheck(orig, `${orig} BAD`, ["0.4.11", "0.4.26"], compile)).toEqual({ status: "fixed-fails", solc: "0.4.11", error: "Error: x" });
    expect(compileCheck("pragma solidity 0.4.9;", "x", ["0.4.11", "0.4.26"], compile).status).toBe("no-pinned-solc");
    expect(compileCheck("pragma solidity ^0.4.11; BAD", "x", ["0.4.11"], compile)).toEqual({ status: "original-fails", tried: ["0.4.11"] });
  });
});

describe("false-alarm rates (CLAUDE-BRIEF N-13 c)", () => {
  it("counts fixed versions flagged with the claimed class over fixed versions analysed, per group, never pooled", async () => {
    const { rates } = await import("./false-alarms.js");
    const c = (entry: string, version: string, engine: string, state: string, outcome: string | null) => ({ entry, version, engine, state, outcome });
    const r = rates([
      c("m1", "vulnerable", "slither", "ran", "detected"), c("m1", "fixed", "slither", "ran", "false-alarm"),
      c("m2", "vulnerable", "slither", "ran", "missed"), c("m2", "fixed", "slither", "ran", "quiet"),
      c("m3", "fixed", "slither", "abstained", null),
      c("s1", "fixed", "slither", "ran", "quiet"), c("s1", "fixed", "apex", "ran", "fired"),
    ], [{ id: "m1", source: "synthetic-mutation", class: "x" }, { id: "m2", source: "synthetic-mutation", class: "x" }, { id: "m3", source: "synthetic-mutation", class: "x" }, { id: "s1", source: "synthetic", class: "x" }]);
    expect(r.mutation!.slither).toMatchObject({ analysed: 2, flagged: 1, rate: 0.5, given_detected: { analysed: 1, flagged: 1, rate: 1 } });
    expect(r.synthetic!.slither).toMatchObject({ analysed: 1, flagged: 0, rate: 0 });
    expect(r.synthetic!.apex).toMatchObject({ kind: "any-flag", analysed: 1, flagged: 1 });
  });
});
