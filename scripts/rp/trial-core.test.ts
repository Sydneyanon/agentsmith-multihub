import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { agentRaw, applyRename, attended, blankComments, changedLines, contractAt, contractSpans, dist, functionsAt, HAIKU_5_5, type LeakTokens, leakScan, lineCount, lineMapValid, markedLines, newcombe, numbered, OPUS_5_5, overlapsLabel, permutationNull, qualifiedAt, rangeToTarget, removeComments, renamePlan, renderPrompt, replyJson, sha256, spanRule, spansOf, toOriginal, tokenHits, topLevelNames, toTarget, wilson, words } from "./trial-core.js";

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

describe("comment removal with a line map (revision 3, required change 1)", () => {
  /** every Target line that is blank was blank in the original: no line becomes empty because a comment was removed */
  const noNewBlank = (src: string) => { const r = removeComments(src); const o = src.split("\n"); return r.text.replace(/\n$/, "").split("\n").every((l, i) => l.trim() !== "" || o[r.line_map[i]! - 1]!.trim() === ""); };
  it("drops comment-only lines (the SmartBugs annotation above the bug leaves nothing behind) and maps every line back", () => {
    const r = removeComments(SRC);
    expect(r.text).not.toMatch(/yes|report|vulnerable|fixed here/);
    expect(r.text).toBe("pragma solidity ^0.4.24;\ncontract ReentranceBank {\n    mapping(address => uint) balances;\n    function withdraw(uint a) public {\n        msg.sender.call.value(a)();\n        balances[msg.sender] -= a;\n    }\n}\n");
    expect(r.line_map).toEqual([1, 5, 6, 7, 8, 9, 10, 11]);
    expect(noNewBlank(SRC)).toBe(true); expect(lineMapValid(r.line_map, lineCount(r.text), lineCount(SRC))).toBe(true);
    // every kept line without a comment is byte-identical to its original line
    const o = SRC.split("\n"); r.text.split("\n").slice(0, -1).forEach((l, i) => { if (!o[r.line_map[i]! - 1]!.includes("//")) expect(l).toBe(o[r.line_map[i]! - 1]); });
  });
  it("round-trips the line map", () => {
    const r = removeComments(SRC);
    for (let t = 1; t <= r.line_map.length; t++) expect(toTarget(r.line_map, toOriginal(r.line_map, t)!)).toBe(t);
    expect(toTarget(r.line_map, 2)).toBeNull(); expect(toOriginal(r.line_map, 0)).toBeNull(); expect(toOriginal(r.line_map, 99)).toBeNull();
    expect(rangeToTarget(r.line_map, 2, 7)).toEqual([2, 4]); expect(rangeToTarget(r.line_map, 2, 4)).toBeNull();
    expect(lineMapValid([1, 1], 2, 5)).toBe(false); expect(lineMapValid([1, 6], 2, 5)).toBe(false); expect(lineMapValid([1, 2], 3, 5)).toBe(false);
  });
  it("collapses inline residue: no padding where a comment was, a space only between two tokens; strings untouched", () => {
    expect(removeComments("a = 1; // set a\nb/*x*/c;\n  /* lead */ d;\ne /* mid */ f;\ns = \"// not a comment /* */\";\n").text)
      .toBe("a = 1;\nb c;\n  d;\ne f;\ns = \"// not a comment /* */\";\n");
  });
  it("multi-line block comments: inner lines dropped, code on the edge lines kept; blank residue collapsed", () => {
    const src = "x;\n\n/*\n * note\n\n */\n\ny; /* tail\n more */ z;\n// end\n";
    const r = removeComments(src);
    expect(r.text).toBe("x;\n\ny;\nz;\n"); expect(r.line_map).toEqual([1, 2, 8, 9]); expect(noNewBlank(src)).toBe(true);
    expect(removeComments("// SPDX\n\npragma solidity 0.8.0;\n").text).toBe("pragma solidity 0.8.0;\n");
  });
  it("keeps the function spans: the Target's spans map onto the original's", () => {
    const r = removeComments(SRC); const back = spansOf(r.text).map((s) => ({ ...s, start: toOriginal(r.line_map, s.start), end: toOriginal(r.line_map, s.end) }));
    expect(back).toEqual(spansOf(SRC));
  });
});

describe("contract spans and qualified names (revision 3)", () => {
  const T = "contract A {\n function f() public {\n }\n}\nlibrary L { function g() internal {} }\ncontract B is A {\n function f() public {\n }\n}\n";
  it("finds top-level contracts with their lines; qualifies functions by the enclosing contract", () => {
    const cs = contractSpans(T); expect(cs.map((c) => [c.kind, c.name, c.start, c.end])).toEqual([["contract", "A", 1, 4], ["library", "L", 5, 5], ["contract", "B", 6, 9]]);
    expect(contractAt(cs, 7)).toBe("B"); expect(contractAt(cs, 99)).toBeNull();
    expect(qualifiedAt(T, [2, 7])).toEqual(["A.f", "B.f"]);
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
  it("dev pairs (open call 1): a hit counts only through the label class or a twin difference; every hit is still recorded", () => {
    const v = "uint startTimestamp; Gnosis.Safe safe; function f() public { uint attackerShare; }";
    const shared = leakScan(v, CFG, { labelClass: "reentrancy", twin: v });
    expect(shared.flagged).toBe(false); expect(shared.hits.length).toBeGreaterThanOrEqual(3); expect(shared.hits.every((h) => h.why === "neither")).toBe(true);
    const byClass = leakScan(v, CFG, { labelClass: "time-manipulation", twin: v });
    expect(byClass.flagged).toBe(true); expect(byClass.tokens_hit).toEqual(["timestamp"]);
    const twinDiff = leakScan(v, CFG, { labelClass: "reentrancy", twin: v.replace("attackerShare", "share") });
    expect(twinDiff.tokens_hit).toEqual(["attack"]); expect(twinDiff.hits.find((h) => h.token === "attack")!.why).toBe("twin_differs");
    expect(Object.keys(CFG.token_classes!).sort()).toEqual([...CFG.tokens].sort());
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
  it("is unsafe with an import or with the name inside a string; none without a leak or with scope none", () => {
    expect(renamePlan('import "./x.sol";\ncontract VulnerableBank {}', CFG).status).toBe("unsafe");
    expect(renamePlan('contract VulnerableBank { bytes32 h = keccak256("VulnerableBank"); }', CFG).status).toBe("unsafe");
    expect(renamePlan("contract Bank {}", CFG).status).toBe("none");
    expect(renamePlan("contract VulnerableBank {}", CFG, "none").status).toBe("none");
  });
  it("scope full (open call 2): every identifier with a hit, by kind; builtin members never renamed", () => {
    const src = "contract IntegerOverflowSingleTransaction {\n uint public count = 1;\n uint lastTimestamp;\n event OverflowSeen(uint v);\n modifier noUnderflow() { _; }\n"
      + " function overflowaddtostate(uint256 input) public noUnderflow { count += input; lastTimestamp = block.timestamp; emit OverflowSeen(count); }\n}\n";
    const p = renamePlan(src, CFG); expect(p.status).toBe("renamed"); if (p.status !== "renamed") return;
    expect(p.map).toEqual({ IntegerOverflowSingleTransaction: "Contract1", lastTimestamp: "v1", OverflowSeen: "Event1", noUnderflow: "mod1", overflowaddtostate: "fn1" });
    const out = applyRename(src, p.map);
    expect(out).toContain("block.timestamp"); expect(out).toContain("v1 = block.timestamp"); expect(out).toContain("function fn1(uint256 input) public mod1"); expect(out).toContain("emit Event1(count)");
    expect(leakScan(out, CFG).flagged).toBe(false);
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
  it("C1: overlap by function (in the labelled contract) or by line; no label is never clean", () => {
    expect(overlapsLabel({ function: "f", lines: [] }, { functions: ["f"], lines: [] })).toBe(true);
    expect(overlapsLabel({ contract: "A", function: "f", lines: [] }, { functions: ["f"], lines: [], qualified: ["A.f"] })).toBe(true);
    expect(overlapsLabel({ contract: "B", function: "f", lines: [] }, { functions: ["f"], lines: [], qualified: ["A.f"] })).toBe(false);
    expect(overlapsLabel({ contract: null, function: "f", lines: [] }, { functions: ["f"], lines: [], qualified: ["A.f"] })).toBe(false);
    expect(overlapsLabel({ contract: "B", function: "f", lines: [3] }, { functions: ["f"], lines: [3], qualified: ["A.f"] })).toBe(true);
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
  it("the raw reply: reply, usage, model and tool uses from the Agent tool's result and the assistant transcript lines", () => {
    const usage = "agentId: x (for resuming to continue this agent's work if needed) <usage>total_tokens: 1234\ntool_uses: 0\nduration_ms: 5678</usage>";
    const line = (content: unknown[], model = "claude-haiku-5-5", id = "m1") => JSON.stringify({ type: "assistant", message: { id, model, content } });
    const raw = (res: unknown, lines: string[]) => JSON.stringify({ schema: "agentsmith-trial-raw/1", agent_tool_result: res, transcript_assistant_lines: lines });
    const ok = agentRaw(raw([{ type: "text", text: "{\"findings\": []}" }, { type: "text", text: usage }], [line([{ type: "text", text: "{\"findings\": []}" }])]));
    expect(ok).toEqual({ reply: "{\"findings\": []}", tokens: 1234, tool_calls: 0, wall_ms: 5678, model: "claude-haiku-5-5", transcript_tool_uses: 0, problems: [] });
    const tools = agentRaw(raw([{ type: "text", text: "a" }, { type: "text", text: usage }], [line([{ type: "tool_use", name: "Read" }], "claude-haiku-5-5", "m0"), line([{ type: "text", text: "a" }])]));
    expect(tools.transcript_tool_uses).toBe(1); expect(tools.problems).toEqual([]);
    expect(agentRaw(raw([{ type: "text", text: "a" }, { type: "text", text: usage }], [line([{ type: "text", text: "b" }])])).problems).toEqual(["the reply differs from the transcript's last assistant message"]);
    expect(agentRaw(raw([{ type: "text", text: "a" }], [line([{ type: "text", text: "a" }], "claude-opus-5-5"), line([{ type: "text", text: "a" }], "claude-haiku-5-5", "m2")])).problems).toEqual(["agent_tool_result has no usage block", "several models in the transcript: claude-haiku-5-5, claude-opus-5-5"]);
    expect(agentRaw(null).problems).toEqual(["raw.json missing"]); expect(agentRaw("{}").problems).toEqual(["raw.json is not schema agentsmith-trial-raw/1"]);
    expect(replyJson(" {\"a\": 1} ")).toEqual({ a: 1 }); expect(replyJson("```json\n{\"a\": 1}\n```")).toEqual({ a: 1 }); expect(replyJson("Here: {\"a\": 1}")).toBeNull();
  });
  it("model ids", () => {
    expect(HAIKU_5_5.test("claude-haiku-5-5")).toBe(true); expect(HAIKU_5_5.test("claude-haiku-5-5-20261101")).toBe(true);
    expect(HAIKU_5_5.test("claude-opus-5-5")).toBe(false); expect(HAIKU_5_5.test("claude-haiku-4-5")).toBe(false);
    expect(OPUS_5_5.test("claude-opus-5-5")).toBe(true);
  });
});
