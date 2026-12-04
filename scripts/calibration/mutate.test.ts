import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { acGuard, arCheck, reGuard, reTransfer, ucRequire } from "./mutate.js";

const v04 = (body: string) => `pragma solidity ^0.4.24;\ncontract C {\n    address owner;\n    mapping(address => uint) bal;\n${body}\n}\n`;

describe("mutation fixed controls (CLAUDE-BRIEF N-13)", () => {
  it("UC-REQUIRE wraps statement-level low-level calls and keeps string literals intact", () => {
    const src = v04('    function f(address w) public {\n        w.call.value(1)(bytes4(keccak256("donate()")));\n        require(w.send(1));\n        bool ok = w.send(2);\n    }');
    const r = ucRequire(src)!;
    expect(r.changed).toEqual([6]);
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
    expect(g.text).toContain("function w(uint a) public nonReentrant {");
    expect(g.text).not.toContain("view returns (uint) nonReentrant");
  });
  it("AC-GUARD guards exactly the labelled functions; AR-CHECK adds the check before the labelled arithmetic", () => {
    const src = v04("    function setOwner(address o) public { owner = o; }\n    function other() public { }");
    const a = acGuard(src, { lines: [5], functions: ["setOwner"] })!;
    expect(a.text).toContain("function setOwner(address o) public { require(msg.sender == __mutDeployer); owner = o; }");
    expect(a.text).toContain("function other() public { }");
    expect(a.text).toContain("contract C { address private __mutDeployer = msg.sender;");
    const ar = arCheck(v04("    function t(address to, uint v) public {\n        bal[to] += v;\n    }"), { lines: [6], functions: ["t"] })!;
    expect(ar.text.split("\n")[5]).toBe("        require(bal[to] + (v) >= bal[to]); bal[to] += v;");
    expect(arCheck("pragma solidity ^0.8.0;\ncontract C { uint x; function f(uint v) public { x += v; } }", { lines: [2], functions: ["f"] })).toBeNull();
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
