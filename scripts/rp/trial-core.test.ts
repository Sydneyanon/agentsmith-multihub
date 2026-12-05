import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { applyRename, attended, blankComments, changedLines, dist, functionsAt, HAIKU_5_5, type LeakTokens, leakScan, lineCount, markedLines, newcombe, numbered, OPUS_5_5, overlapsLabel, permutationNull, renamePlan, renderPrompt, sha256, spanRule, spansOf, tokenHits, topLevelNames, wilson, words } from "./trial-core.js";

const CFG = JSON.parse(readFileSync(fileURLToPath(new URL("./leak-tokens.json", import.meta.url)), "utf8")) as LeakTokens;
const SRC = `pragma solidity ^0.4.24;
// <yes> <report> REENTRANCY
/* the vulnerable
   version */
contract ReentranceBank {
    mapping(address => uint) balances;
    function withdraw(uint a) public { // fixed here
        msg.sender.call.value(a)();
        balances[msg.sender] -= a;
    }
}
`;

describe("comment blanking keeps line numbers", () => {
  it("blanks // and /* */ comments to spaces, keeps every line break and string", () => {
    const b = blankComments(SRC);
    expect(b.split("\n")).toHaveLength(SRC.split("\n").length);
    expect(b).not.toMatch(/yes|report|vulnerable|fixed here/);
    expect(b.split("\n")[7]).toBe(SRC.split("\n")[7]);
    expect(blankComments('x = "// not a comment";')).toBe('x = "// not a comment";');
    expect(lineCount(b)).toBe(11);
  });
  it("the function spans of the blanked file equal those of the original", () => {
    expect(spansOf(blankComments(SRC))).toEqual(spansOf(SRC));
  });
});

describe("leak scan (C4, U4)", () => {
  it("splits identifiers into words", () => {
    expect(words("withdrawAll")).toEqual(["withdraw", "all"]);
    expect(words("ERC20Token")).toEqual(["erc", "token"]);
    expect(words("__mutLocked3")).toEqual(["mut", "locked"]);
  });
  it("prefix match on words, joined match for long tokens", () => {
    expect(tokenHits("IntegerOverflowMul", CFG.tokens)).toContain("overflow");
    expect(tokenHits("frontRunGuard", CFG.tokens)).toContain("frontrun");
    expect(tokenHits("ReentranceBank", CFG.tokens)).toContain("reentran");
    expect(tokenHits("budget", CFG.tokens)).toEqual([]);
    expect(tokenHits("doSomething", CFG.tokens)).toEqual([]);
  });
  it("flags identifiers and strings, ignores builtin members, keywords and allowed library names", () => {
    const s = leakScan(blankComments(SRC), CFG);
    expect(s.flagged).toBe(true); expect(s.tokens_hit).toEqual(["reentran"]);
    expect(leakScan("uint t = block.timestamp; unchecked { x++; }", CFG).flagged).toBe(false);
    expect(leakScan("using SafeMath for uint; function f() nonReentrant {}", CFG).flagged).toBe(false);
    expect(leakScan('require(ok, "SafeERC20: low-level call failed");', CFG).flagged).toBe(false);
    expect(leakScan('import "@openzeppelin/contracts/utils/math/SafeCast.sol";', CFG).flagged).toBe(false);
    const str = leakScan('require(x, "exploit me");', CFG); expect(str.flagged).toBe(true); expect(str.hits[0]).toMatchObject({ kind: "string", token: "exploit", line: 1 });
    expect(leakScan("uint lastTimestamp;", CFG).tokens_hit).toEqual(["timestamp"]);
    expect(leakScan("uint x = 0xdeadbeef;", CFG).flagged).toBe(false);
  });
  it("flags the mutation generator's __mut identifiers", () => {
    const s = leakScan("bool private __mutLocked; modifier nonReentrant() { require(!__mutLocked); _; }", CFG);
    expect(s.flagged).toBe(true); expect(s.tokens_hit).toEqual(["__mut"]);
  });
});

describe("safe renaming", () => {
  it("finds top-level names only", () => {
    expect(topLevelNames("contract A { struct contract_x {} } library B {} interface C {}").map((t) => t.name)).toEqual(["A", "B", "C"]);
  });
  it("renames leaking top-level names and __mut identifiers, keeping lines, strings and the old-style constructor", () => {
    const src = "pragma solidity ^0.4.19;\ncontract IntegerOverflowMul {\n function IntegerOverflowMul() public {}\n bool __mutLocked;\n string s = \"keep\";\n}\n";
    const p = renamePlan(src, CFG); expect(p.status).toBe("renamed");
    if (p.status !== "renamed") return;
    expect(p.map).toEqual({ IntegerOverflowMul: "Contract1", __mutLocked: "_k1" });
    const out = applyRename(src, p.map);
    expect(out).toContain("contract Contract1"); expect(out).toContain("function Contract1()"); expect(out).toContain("bool _k1;"); expect(out).toContain('"keep"');
    expect(out.split("\n")).toHaveLength(src.split("\n").length);
  });
  it("is unsafe with an import or with the name inside a string; none without a leak", () => {
    expect(renamePlan('import "./x.sol";\ncontract VulnerableBank {}', CFG).status).toBe("unsafe");
    expect(renamePlan('contract VulnerableBank { bytes32 h = keccak256("VulnerableBank"); }', CFG).status).toBe("unsafe");
    expect(renamePlan("contract Bank {}", CFG).status).toBe("none");
  });
});

describe("spans, the span rule and label overlap", () => {
  const T = "contract A {\n function f() public {\n  uint x;\n }\n function g() public {\n  uint y;\n }\n}\n";
  const spans = spansOf(T);
  it("U3: lines must sit inside the named function", () => {
    expect(spanRule(spans, 8, "f", [2, 4])).toEqual({ ok: true });
    expect(spanRule(spans, 8, "f", [3, 3])).toEqual({ ok: true });
    expect(spanRule(spans, 8, "f", [1, 8])).toEqual({ ok: false, reason: "lines_outside_function" });
    expect(spanRule(spans, 8, "f", [3, 6])).toEqual({ ok: false, reason: "lines_outside_function" });
    expect(spanRule(spans, 8, "h", [3, 3])).toEqual({ ok: false, reason: "function_not_found" });
    expect(spanRule(spans, 8, "f", [3, 99])).toEqual({ ok: false, reason: "lines_outside_file" });
    expect(spanRule(spans, 8, "f", [4, 3])).toEqual({ ok: false, reason: "bad_lines" });
    expect(spanRule(spans, 8, "f", [3])).toEqual({ ok: false, reason: "bad_lines" });
  });
  it("C1: overlap by function or by line; no label is never clean", () => {
    expect(overlapsLabel({ function: "f", lines: [] }, { functions: ["f"], lines: [] })).toBe(true);
    expect(overlapsLabel({ function: "g", lines: [3] }, { functions: ["f"], lines: [3] })).toBe(true);
    expect(overlapsLabel({ function: "g", lines: [6] }, { functions: ["f"], lines: [3] })).toBe(false);
    expect(overlapsLabel({ function: "f", lines: [3] }, null)).toBe(false);
  });
  it("diffs twins and finds the enclosing functions", () => {
    const B = T.replace("uint y;", "uint y = 1;");
    const d = changedLines(T, B); expect(d).toEqual({ a: [6], b: [6] });
    expect(functionsAt(spans, d.a)).toEqual(["g"]);
  });
  it("reads SmartBugs <yes> <report> marks", () => {
    expect(markedLines("a\n  // <yes> <report> ARITHMETIC\n\n  x += 1;\ny; // <yes> <report> DOS\n")).toEqual([4, 5]);
  });
});

describe("statistics", () => {
  it("Wilson 95%", () => {
    expect(wilson(0, 10)).toEqual([0, 0.2775]);
    expect(wilson(5, 10)).toEqual([0.2366, 0.7634]);
    expect(wilson(10, 10)).toEqual([0.7225, 1]);
    expect(wilson(0, 0)).toBeNull();
  });
  it("Newcombe interval for lift minus harm (Youden J)", () => {
    const refuteAll = newcombe(37, 37, 37, 37)!; expect(refuteAll[0]).toBeLessThan(0); expect(refuteAll[1]).toBeGreaterThan(0);
    const good = newcombe(30, 37, 1, 37)!; expect(good[0]).toBeGreaterThan(0.5); expect(good[1]).toBeLessThan(1);
    expect(newcombe(1, 0, 1, 2)).toBeNull();
  });
  it("U2 permutation null is exhaustive within groups", () => {
    // run i hits label j when i and j are both even
    const r = permutationNull([[0, 1, 2, 3], [4, 5]], (i, j) => i % 2 === 0 && j % 2 === 0);
    expect(r.pairs).toBe(12 + 2); expect(r.hits).toBe(2); expect(r.rate).toBe(0.1429);
  });
  it("distributions", () => { expect(dist([3, 1, 2, 10])).toEqual({ n: 4, total: 16, min: 1, median: 2.5, max: 10 }); expect(dist([]).median).toBeNull(); });
});

describe("prompts, launch and model", () => {
  it("renders the template with the inputs only", () => {
    const r = renderPrompt("A {{X}} B {{Y}}", { X: "1", Y: "2" });
    expect(r.prompt).toBe("A 1 B 2"); expect(r.template_sha256).toBe(sha256("A {{X}} B {{Y}}")); expect(r.prompt_sha256).toBe(sha256("A 1 B 2"));
    expect(() => renderPrompt("A {{X}}", {})).toThrow(/missing X/);
    expect(() => renderPrompt("A {{X}}", { X: "1", EXTRA: "hand-written" })).toThrow(/unused EXTRA/);
    expect(numbered("a\nb\n")).toBe("1| a\n2| b");
  });
  it("attended launch fields", () => {
    expect(attended({ tsk_message_utc: "2026-12-05T10:00:00Z", from_scheduled_wake: false })).toBe(true);
    expect(attended({ tsk_message_utc: "2026-12-05T10:00:00Z" })).toBe(false);
    expect(attended({ tsk_message_utc: "soon", from_scheduled_wake: false })).toBe(false);
    expect(attended(null)).toBe(false);
  });
  it("model ids", () => {
    expect(HAIKU_5_5.test("claude-haiku-5-5")).toBe(true); expect(HAIKU_5_5.test("claude-haiku-5-5-20261101")).toBe(true);
    expect(HAIKU_5_5.test("claude-opus-5-5")).toBe(false); expect(HAIKU_5_5.test("claude-haiku-4-5")).toBe(false);
    expect(OPUS_5_5.test("claude-opus-5-5")).toBe(true);
  });
});
