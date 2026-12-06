import { describe, expect, it } from "vitest";
import { huLabel, pragmaLine } from "./hu1-inputs.js";

describe("HU-1 labels and pragma", () => {
  const v = "pragma solidity ^0.4.19;\ncontract A {\n function f() public {\n  // <yes> <report> ARITHMETIC\n  x += 1;\n  y += 1;\n }\n}\n";
  it("SmartBugs: annotation lines united with vulnerabilities.json lines; agreement recorded", () => {
    const l = huLabel({ id: "sb", group: "3", set: "library", class: "arithmetic", runs: ["vulnerable"], order: 1 }, { vulnerable: v }, { n11Lines: [5, 6] });
    expect(l).toMatchObject({ kind: "smartbugs", marked_lines: [5, 6], annotation_lines: [5], n11_lines: [5, 6], marked_agrees_n11: false, functions: ["f"], qualified: ["A.f"] });
    expect(l.spans.vulnerable).toEqual([{ name: "f", start: 3, end: 7 }]); expect(l.contract_spans.vulnerable).toEqual([{ kind: "contract", name: "A", start: 2, end: 8 }]);
  });
  it("dev pair: the label functions; synthetic: the twin diff", () => {
    expect(huLabel({ id: "d", group: "1", set: "real", class: "reentrancy", label_function: "f, g", runs: ["vulnerable", "fixed"], order: 2 }, { vulnerable: v, fixed: v }, { devContract: "A" })).toMatchObject({ kind: "dev-pair", functions: ["f", "g"], qualified: ["A.f", "A.g"], marked_lines: [] });
    expect(huLabel({ id: "s", group: "3", set: "library", class: "arithmetic", runs: ["vulnerable"], order: 3 }, { vulnerable: v }, { syntheticFixed: v.replace("y += 1;", "y = y + 1;") })).toMatchObject({ kind: "synthetic", marked_lines: [6], functions: ["f"] });
  });
  it("pragma line", () => { expect(pragmaLine(v)).toBe("pragma solidity ^0.4.19;"); expect(pragmaLine("contract A {}")).toBe("none"); });
});
