/**
 * Synthetic cases for RB-SINK/1, written from the rule text (eval/brief/B9/step3-randomness-rule.md) and its resolutions
 * (step3-rule-resolutions.md, R-numbers below) only. No library, mutation or real-pair source is used here.
 */
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { PINNED_FILES, PINNED_INPUTS, buildManifest, clopperPearson, criteria, measureSet, missesMoved, pinProblems, rbSink, type FileReport, type InputName } from "./rb-sink.js";
import type { Cell } from "./n30.js";

/** a contract with state `players` (array), `bets` (mapping), `winner`, `seed`, `last`, and the given function bodies */
const C = (fns: string, extra = "") => `pragma solidity ^0.4.24;\ncontract Game {\n  address[] players;\n  mapping(uint => address) bets;\n  address winner;\n  uint seed;\n  uint last;\n  ${extra}\n${fns}\n}\n`;
const marks = (src: string) => rbSink(src).status === "marked";
const kinds = (src: string) => rbSink(src).detail.flatMap((d) => d.sinks.map((s) => `${s.kind}:${s.effects.join("+")}`));

describe("clause 1: sources", () => {
  const sink = (expr: string) => C(`function play(uint g) public { if (uint(${expr}) % 10 == g) { winner = msg.sender; } }`);
  it.each(["block.timestamp", "now", "block.number", "blockhash(block.number - 1)", "block.blockhash(block.number - 1)", "block.difficulty", "block.prevrandao"])("%s is a source", (s) => {
    expect(marks(sink(s))).toBe(true);
  });
  it.each(["block.coinbase", "block.gaslimit", "block.basefee", "msg.value", "msg.sender", "tx.origin", "tx.gasprice", "gasleft()", "seed"])("%s is not a source", (s) => {
    expect(marks(sink(s))).toBe(false);
  });
  it("R3: `now` declared as a name is not the source", () => {
    expect(marks(C(`function play(uint g) public { uint now = g; if (now % 10 == g) { winner = msg.sender; } }`))).toBe(false);
  });
  it("R3: block.blockhash is a source only as a call", () => {
    expect(marks(C(`function play() public { if (uint(keccak256(abi.encodePacked(block.blockhash(1)))) % 2 == 0) { winner = msg.sender; } }`))).toBe(true);
  });
});

describe("clause 2: taint", () => {
  it("passes through arithmetic, bitwise, conversions, keccak256 / sha3 / sha256 / ripemd160, abi.encode / encodePacked", () => {
    for (const w of ["uint256(keccak256(abi.encodePacked(now, msg.sender)))", "uint(sha3(block.difficulty))", "uint(sha256(abi.encode(block.number)))",
      "uint(ripemd160(abi.encodePacked(now)))", "(block.number * 7 + 3) ^ 5", "uint8(uint256(blockhash(block.number - 1)) >> 3)", "~block.number"]) {
      expect(marks(C(`function play() public { uint r = ${w}; players.push(players[r % 3]); }`)), w).toBe(true);
    }
  });
  it("passes through no other call", () => {
    expect(marks(C(`function mix(uint x) internal pure returns (uint) { return x; }\nfunction play() public { uint r = mix(block.number); winner = players[r % 3]; }`))).toBe(false);
  });
  it("R4: a comparison, a conditional expression, an index or a member access does not pass taint", () => {
    expect(marks(C(`function play() public { uint r = block.number > 5 ? 1 : 0; winner = players[r]; }`))).toBe(false);
    expect(marks(C(`function play() public { address a = players[block.number % 2]; uint k = uint(a); }`))).toBe(false);
  });
  it("a local is tainted from its first tainted assignment in source order, not before", () => {
    expect(marks(C(`function play() public { uint r = 0; winner = players[r]; r = block.number; }`))).toBe(false);
    expect(marks(C(`function play() public { uint r = 0; r = block.number; winner = players[r]; }`))).toBe(true);
    expect(marks(C(`function play() public { uint r; r += block.number; winner = players[r]; }`))).toBe(true);
  });
  it("a function parameter is never tainted, even when assigned", () => {
    expect(marks(C(`function play(uint r) public { winner = players[r]; }`))).toBe(false);
    expect(marks(C(`function play(uint r) public { r = block.number; winner = players[r]; }`))).toBe(false);
  });
  it("a state variable is never tainted, even after a tainted write (the write is an effect, not a source)", () => {
    // seed = block.number writes state, but no sink: nothing marks
    expect(marks(C(`function play() public { seed = block.number; winner = players[seed]; }`))).toBe(false);
    expect(marks(C(`function play() public { seed = block.number; }`))).toBe(false);
  });
  it("R5: a write into a local's element does not taint the local", () => {
    expect(marks(C(`function play() public { uint[] memory a = new uint[](1); a[0] = block.number; winner = players[a[0]]; }`))).toBe(false);
  });
  it("R5: tuple declarations and assignments are taken element by element", () => {
    expect(marks(C(`function play() public { (uint a, uint b) = (block.number, 1); winner = players[a]; }`))).toBe(true);
    expect(marks(C(`function play() public { (uint a, uint b) = (block.number, 1); winner = players[b]; }`))).toBe(false);
  });
  it("calls, modifiers and inherited bodies are not followed", () => {
    expect(marks(C(`function rnd() internal view returns (uint) { return block.number; }\nfunction play() public { winner = players[rnd()]; }`))).toBe(false); // rnd has a source but no sink; play's index is a call
    expect(rbSink(C(`function rnd() internal view returns (uint) { return block.number; }\nfunction play() public { winner = players[rnd()]; }`)).functions).toEqual([]);
    expect(marks(C(`modifier lucky() { require(block.number % 2 == 0); winner = msg.sender; _; }\nfunction play() public lucky { }`))).toBe(false); // R2: a modifier is not an F
  });
});

describe("clause 3: sinks", () => {
  it("(s1) modulo: the tainted left operand of % or %=", () => {
    expect(kinds(C(`function pick() public view returns (uint) { return block.number % 5; }`))).toContain("s1:e3");
    expect(kinds(C(`function pick() public view returns (uint) { uint x = block.number; x %= 5; return x; }`)).some((k) => k.startsWith("s1"))).toBe(true);
    expect(marks(C(`function pick() public view returns (uint) { return 5 % block.number; }`))).toBe(false); // right operand only
  });
  it("(s2) selection: an array index, state or local; a mapping, a parameter array or bytes is not", () => {
    expect(kinds(C(`function play() public { winner = players[block.number]; }`))).toContain("s2:e2");
    expect(marks(C(`function play() public { address[] memory ps = players; winner = ps[block.number]; }`))).toBe(true);
    expect(marks(C(`function play() public { winner = bets[block.number]; }`))).toBe(false);
    expect(marks(C(`function play(address[] ps) public { winner = ps[block.number]; }`))).toBe(false);
    expect(marks(C(`function play() public { bytes memory b = new bytes(2); seed = uint(b[block.number]); }`))).toBe(false);
  });
  it("(s2) resolves an array declared in a base contract of the same file", () => {
    const src = `pragma solidity ^0.4.24;\ncontract Base { address[] players; address winner; }\ncontract Game is Base { function play() public { winner = players[block.number]; } }\n`;
    expect(marks(src)).toBe(true);
  });
  it("(s3) guess: == or != with a tainted operand (any source, timestamp included)", () => {
    expect(kinds(C(`function play(uint g) public payable { require(uint(blockhash(block.number - 1)) == g); msg.sender.transfer(1 ether); }`))).toContain("s3:e1");
    expect(marks(C(`function play(uint g) public { if (now != g) { winner = msg.sender; } }`))).toBe(true);
  });
  it("(s4) draw: < <= > >= with a non-timestamp source", () => {
    for (const op of ["<", "<=", ">", ">="]) expect(marks(C(`function play() public { if (uint(blockhash(block.number - 1)) % 100 ${op} 50) { winner = msg.sender; } }`)), op).toBe(true);
    expect(kinds(C(`function play() public { if (block.difficulty > 7) { winner = msg.sender; } }`))).toContain("s4:e1");
  });
  it("(s4) a timestamp-only comparison is not a sink: it is left to TM-GATE/1", () => {
    expect(marks(C(`function claim() public { require(block.timestamp >= last + 1 days); winner = msg.sender; }`))).toBe(false);
    expect(marks(C(`function claim() public { uint t = now; if (t > last) { winner = msg.sender; } }`))).toBe(false);
    expect(rbSink(C(`function claim() public { require(now >= last); winner = msg.sender; }`)).detail).toEqual([]);
    // a timestamp mixed with another source is a draw
    expect(marks(C(`function claim() public { if (now + block.number > last) { winner = msg.sender; } }`))).toBe(true);
  });
  it("a source with no sink does not mark (deadlines, epochs, logs)", () => {
    expect(marks(C(`function start() public { last = block.timestamp; seed = block.number; }`))).toBe(false);
    expect(marks(C(`function now2() public view returns (uint) { return block.number; }`))).toBe(false);
  });
});

describe("clause 4: effects", () => {
  it("(e1) require / assert gate: the region is the rest of F", () => {
    expect(marks(C(`function play(uint g) public { require(block.number % 7 == g); winner = msg.sender; }`))).toBe(true);
    expect(marks(C(`function play(uint g) public { assert(block.number % 7 == g); msg.sender.transfer(1); }`))).toBe(true);
    expect(marks(C(`function play(uint g) public { winner = msg.sender; require(block.number % 7 == g); }`))).toBe(false); // the write is before L
  });
  it("(e1) if / else if: the branches, and the rest of F when a branch exits early", () => {
    expect(marks(C(`function play(uint g) public { if (block.number % 7 == g) { winner = msg.sender; } }`))).toBe(true);
    expect(marks(C(`function play(uint g) public { if (g == 1) { } else if (block.number % 7 == g) { msg.sender.send(1); } }`))).toBe(true);
    expect(marks(C(`function play(uint g) public { if (block.number % 7 != g) { return; } winner = msg.sender; }`))).toBe(true);
    expect(marks(C(`function play(uint g) public { if (block.number % 7 != g) { throw; } winner = msg.sender; }`))).toBe(true);
    expect(marks(C(`function play(uint g) public { if (block.number % 7 != g) { require(false); } winner = msg.sender; }`))).toBe(true);
    expect(marks(C(`function play(uint g) public { if (block.number % 7 != g) { g = 2; } winner = msg.sender; }`))).toBe(false); // no early exit
  });
  it("(e1) loops and the conditional expression", () => {
    expect(marks(C(`function play() public { uint i = 0; while (i < block.number % 3) { players.push(msg.sender); i++; } }`))).toBe(true);
    expect(marks(C(`function play() public { winner = block.number % 2 == 0 ? msg.sender : address(0); }`))).toBe(true);
    expect(marks(C(`function play() public view returns (address) { address w = block.number % 2 == 0 ? msg.sender : address(0); }`))).toBe(false);
  });
  it("(e1) a gate whose region has no value transfer and no state write does not count", () => {
    expect(marks(C(`event Win(address);\nfunction play(uint g) public { if (block.number % 7 == g) { emit Win(msg.sender); } }`))).toBe(false);
    expect(marks(C(`function play(uint g) public { uint w; if (block.number % 7 == g) { w = 1; } }`))).toBe(false); // a local write
  });
  it("(e1) value transfers: transfer / send with one argument, call value (both syntaxes), selfdestruct; a token transfer is not one", () => {
    const g = (eff: string) => C(`function play(uint g) public { if (block.number % 7 == g) { ${eff}; } }`, "Token token;");
    expect(marks(g("msg.sender.transfer(1 ether)"))).toBe(true);
    expect(marks(g("msg.sender.send(1 ether)"))).toBe(true);
    expect(marks(g("msg.sender.call.value(1 ether)()"))).toBe(true);
    expect(marks(g("msg.sender.call{value: 1 ether}(\"\")"))).toBe(true);
    expect(marks(g("selfdestruct(msg.sender)"))).toBe(true);
    expect(marks(g("token.transfer(msg.sender, 1)"))).toBe(false);
    expect(marks(g("token.transferFrom(this, msg.sender, 1)"))).toBe(false);
  });
  it("(e1) state writes: assignment ops, ++, --, delete, push, pop, storage pointers; not memory or local writes", () => {
    const g = (eff: string, pre = "") => C(`struct S { uint a; }\nS[] ss;\nfunction play(uint g) public { ${pre} if (block.number % 7 == g) { ${eff}; } }`);
    for (const eff of ["seed += 1", "seed++", "--seed", "delete winner", "players.push(msg.sender)", "players.pop()", "ss[0].a = 1", "bets[1] = msg.sender"]) expect(marks(g(eff)), eff).toBe(true);
    expect(marks(g("p.a = 1", "S storage p = ss[0];"))).toBe(true);
    expect(marks(g("m.a = 1", "S memory m = ss[0];"))).toBe(false);
    expect(marks(g("g = 1"))).toBe(false); // a parameter
  });
  it("(e2) the choice is the recipient or amount of a value transfer, or the value or an index of a state write", () => {
    expect(kinds(C(`function play() public { players[block.number % players.length].transfer(1 ether); }`))).toContain("s1:e2");
    expect(marks(C(`function play() public { msg.sender.transfer((block.number % 3) * 1 ether); }`))).toBe(true);
    expect(marks(C(`function play() public { uint w = block.number % 3; bets[w] = msg.sender; }`))).toBe(true);
    expect(marks(C(`function play() public { uint w = block.number % 3; seed = w; }`))).toBe(true);
    expect(marks(C(`function play() public { uint w = block.number % 3; uint z = w + 1; winner = players[z - 1]; }`))).toBe(true);
    expect(marks(C(`function play() public { uint w = block.number % 3; uint z = w + 1; }`))).toBe(false); // locals only
  });
  it("(e2) a choice that reaches an effect only through a call argument does not count (R9)", () => {
    expect(marks(C(`function f(uint x) internal returns (uint) { return 1; }\nfunction play() public { seed = f(block.number % 3); }`))).toBe(false);
  });
  it("(e3) a return of the choice, or an assignment to the named return variable", () => {
    expect(kinds(C(`function rnd() internal view returns (uint) { return uint(keccak256(abi.encodePacked(now))) % 100; }`))).toContain("s1:e3");
    expect(marks(C(`function rnd() internal view returns (uint r) { r = block.number % 100; }`))).toBe(true);
    expect(marks(C(`function rnd() internal view returns (bool) { return block.number % 2 == 0; }`))).toBe(true);
    expect(marks(C(`function rnd() internal view returns (uint) { uint x = block.number % 100; return 7; }`))).toBe(false);
  });
});

describe("files", () => {
  it("unparsed: not well-formed, or no contract; it is not marked", () => {
    expect(rbSink("contract A { function f() public { if (block.number % 2 == 0) { x = 1; }").status).toBe("unparsed");
    expect(rbSink("pragma solidity ^0.8.0;\n").status).toBe("unparsed");
    expect(rbSink(C("")).status).toBe("clean");
  });
  it("comments and strings never mark (the lexer drops them)", () => {
    expect(marks(C(`// winner = players[block.number % 3];\nfunction f() public { string memory s = "players[block.number % 3]"; }`))).toBe(false);
  });
  it("reports the marking function as Contract.name", () => {
    expect(rbSink(C(`function play() public { winner = players[block.number % 3]; }`)).functions).toEqual(["Game.play"]);
  });
  it("assembly and functions without a body are skipped", () => {
    expect(marks(C(`function f() public { assembly { let x := mod(number(), 3) } }`))).toBe(false);
    expect(marks(`pragma solidity ^0.8.0;\ninterface I { function f() external returns (uint); }\n`)).toBe(false);
  });
});

describe("metrics", () => {
  it("Clopper-Pearson 95%: n/n lower bound is 0.025^(1/n); 6/6 clears 0.5, 5/5 does not", () => {
    expect(clopperPearson(6, 6)!.lower).toBeCloseTo(0.025 ** (1 / 6), 6);
    expect(clopperPearson(6, 6)!.lower).toBeGreaterThan(0.5);
    expect(clopperPearson(5, 5)!.lower).toBeCloseTo(0.4782, 3);
    expect(clopperPearson(3, 3)!.lower).toBeCloseTo(0.2924, 3);
    expect(clopperPearson(0, 4)!.upper).toBeCloseTo(1 - 0.025 ** (1 / 4), 6);
    expect(clopperPearson(8, 9)!.lower).toBeGreaterThan(0.5);
    expect(clopperPearson(0, 0)).toBeNull();
  });
  const f = (check: string, cls: string | null) => ({ check, class: cls, function: "Game.play", lines: [5] });
  const cell = (entry: string, version: "vulnerable" | "fixed", findings: ReturnType<typeof f>[] = [], state = "ran"): Cell => ({ entry, version, engine: "slither", state, findings });
  const rep = (status: FileReport["status"], functions: string[] = []): FileReport => ({ status, functions, detail: [] });
  const entries = [{ id: "r1", class: "bad-randomness" }, { id: "r2", class: "bad-randomness" }, { id: "r3", class: "bad-randomness" }, { id: "x1", class: "reentrancy" }, { id: "x2", class: "arithmetic" }];
  const cells = [cell("r1", "vulnerable", [f("weak-prng", "weak-randomness")]), cell("r2", "vulnerable"), cell("r3", "vulnerable"), cell("x1", "vulnerable"), cell("x2", "vulnerable", [], "compile_failed"),
    cell("r1", "fixed"), cell("x1", "fixed")];
  const marksMap = new Map([["r2|vulnerable", rep("marked", ["Game.play"])], ["x1|vulnerable", rep("marked")], ["r1|fixed", rep("marked")], ["x1|fixed", rep("marked")], ["r3|vulnerable", rep("unparsed")], ["x2|vulnerable", rep("marked")]]);
  it("candidate = incumbent weak-prng or a rule mark, only where Slither ran; precision, recall, prevalence, fixed fires", () => {
    const m = measureSet(cells, entries, marksMap);
    expect(m.precision.incumbent).toMatchObject({ marked: 1, of_class: 1 });
    expect(m.precision.candidate).toMatchObject({ marked: 3, of_class: 2, ids: ["r1", "r2", "x1"] });
    expect(m.precision.rule_added).toMatchObject({ marked: 2, of_class: 1 });
    expect(m.prevalence_null).toEqual({ ran: 4, of_class: 3, share: 0.75 });
    expect(m.recall.incumbent.detected).toBe(1); expect(m.recall.candidate.detected).toBe(2);
    expect(m.unparsed.ids).toEqual(["r3|vulnerable"]);
    // own-class false alarm: r1 fixed is bad-randomness and marked; x1 fixed is marked but the rule counts for bad-randomness only
    expect(m.false_alarms_own_class.incumbent.flagged).toBe(0); expect(m.false_alarms_own_class.candidate.flagged).toBe(1);
    expect(m.rule_fixed_fires).toMatchObject({ n: 2, of: 2, by_class: { "bad-randomness": 1, reentrancy: 1 } });
    const v = criteria(m);
    expect(v.verdict).toBe("INSUFFICIENT"); expect(v.noisy).toBe(true); expect(v.adoptable_without_call).toBe(false);
  });
  it("criteria: PASS needs CP lower > 0.5; a point estimate alone is PASS (point estimate); undefined incumbent precision fails criterion 3 (R17)", () => {
    const mk = (n: number, k: number, incK: number, incN: number, prevK: number, prevN: number, recInc: number, recCand: number) => ({
      precision: { candidate: { marked: n, of_class: k, share: k / n, cp95: clopperPearson(k, n) }, incumbent: { marked: incN, of_class: incK, share: incN ? incK / incN : null } },
      prevalence_null: { ran: prevN, of_class: prevK, share: prevK / prevN }, recall: { incumbent: { detected: recInc }, candidate: { detected: recCand } },
      false_alarms_own_class: { incumbent: { rate: 0 }, candidate: { rate: 0 } } }) as unknown as Parameters<typeof criteria>[0];
    expect(criteria(mk(6, 6, 1, 2, 6, 100, 1, 6)).verdict).toBe("PASS");
    expect(criteria(mk(7, 5, 1, 2, 6, 100, 1, 6)).verdict).toBe("PASS (point estimate)");
    expect(criteria(mk(7, 3, 1, 2, 6, 100, 1, 6)).verdict).toBe("FAIL");
    expect(criteria(mk(6, 6, 0, 0, 6, 100, 0, 6)).verdict).toBe("FAIL");
    expect(criteria(mk(6, 6, 1, 2, 6, 100, 6, 6)).verdict).toBe("FAIL"); // recall not above
    expect(criteria(mk(5, 5, 1, 2, 6, 100, 1, 5)).verdict).toBe("INSUFFICIENT");
  });
  it("misses moved: only a bad-randomness miss can move; function when a marking function is the labelled one", () => {
    const real = [cell("p1", "vulnerable"), cell("p2", "vulnerable"), cell("p3", "vulnerable"), cell("p4", "vulnerable", [], "compile_failed")];
    const mm = new Map([["p1|vulnerable", rep("marked", ["Lottery.draw"])], ["p2|vulnerable", rep("marked", ["Lottery.other"])], ["p3|vulnerable", rep("marked", ["X.draw"])], ["p4|vulnerable", rep("marked", ["X.draw"])]]);
    const r = missesMoved(real, [{ id: "p1", class: "bad-randomness", function: "draw(uint256)" }, { id: "p2", class: "bad-randomness", function: "Lottery.draw" },
      { id: "p3", class: "reentrancy", function: "draw" }, { id: "p4", class: "bad-randomness", function: "draw" }], mm);
    expect(r.changed).toBe(2); expect(r.slither_ran).toBe(3);
    expect(r.moved).toEqual([{ id: "p1", incumbent: "none", candidate: "function" }, { id: "p2", incumbent: "none", candidate: "file" }]);
  });
});

describe("run guard", () => {
  const sha = (s: string) => createHash("sha256").update(s).digest("hex");
  const setup = () => {
    const root = mkdtempSync(join(tmpdir(), "rbsink-")); const files: Record<string, string> = {};
    for (const f of PINNED_FILES) { mkdirSync(join(root, f, ".."), { recursive: true }); writeFileSync(join(root, f), `x ${f}`); files[f] = sha(`x ${f}`); }
    const inputs = {} as Record<InputName, string>; const ipins: Record<string, string> = {};
    for (const k of PINNED_INPUTS) { const p = join(root, `${k}.json`); writeFileSync(p, `{"k":"${k}"}`); inputs[k] = p; ipins[k] = sha(`{"k":"${k}"}`); }
    return { root, files, inputs, ipins };
  };
  it("refuses without the plan json, and with a missing, malformed or drifted pin; passes when every pin matches", () => {
    const { root, files, inputs, ipins } = setup();
    expect(pinProblems(root, inputs)[0]).toMatch(/does not exist/);
    const write = (o: unknown) => writeFileSync(join(root, "eval/brief/B9/step3-dev-plan.json"), JSON.stringify(o));
    write({ files, inputs: ipins }); expect(pinProblems(root, inputs)).toEqual([]);
    write({ files: { ...files, "scripts/calibration/rb-sink.ts": "0".repeat(64) }, inputs: ipins }); expect(pinProblems(root, inputs).join()).toMatch(/rb-sink\.ts.*does not match/);
    write({ files, inputs: { ...ipins, source_manifest: "nope" } }); expect(pinProblems(root, inputs).join()).toMatch(/source_manifest: pin is not/);
    const { source_manifest: _drop, ...rest } = ipins; write({ files, inputs: rest }); expect(pinProblems(root, inputs).join()).toMatch(/source_manifest/);
  });
  it("the manifest is built from entries and store files only", () => {
    const store = mkdtempSync(join(tmpdir(), "rbstore-")); mkdirSync(join(store, "e/a"), { recursive: true }); writeFileSync(join(store, "e/a/v.sol"), "contract A {}");
    const rows = buildManifest({ library: { entries: [{ id: "a", class: "x", parts: { vulnerable_code: { where: "e/a/v.sol" }, fixed_code: { where: "e/a/missing.sol" } } }], store },
      mutation: { entries: [], store }, real: { entries: [], store } });
    expect(rows).toEqual([{ set: "library", entry: "a", version: "vulnerable", where: "e/a/v.sol", sha256: sha("contract A {}") }]);
  });
});
