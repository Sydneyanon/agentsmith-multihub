import { describe, expect, it } from "vitest";
import { buildInventory, toMarkdown } from "./engines.js";

describe("engine inventory (CLAUDE-BRIEF Q-011)", () => {
  it("is generated from both engine lists and flags the 7-vs-5 difference", () => {
    const inv = buildInventory();
    expect(inv.counts).toEqual({ brain: 7, scoreboard: 5, both: 5 });
    expect(inv.brain_only.sort()).toEqual(["challenge", "claude"]);
    expect(inv.scoreboard_only).toEqual([]);
    expect(inv.rows.filter((r) => r.in_scoreboard).map((r) => r.id).sort()).toEqual(["apex", "foundry", "slither", "structural", "weirdness"]);
    expect(inv.rows.find((r) => r.id === "apex")!.scoreboard!.classes).toEqual([]);
    expect(toMarkdown(inv)).toContain("Brain only: challenge, claude.");
  });
  it("reports an engine only one list has, whichever list it is", () => {
    const b = [{ id: "a", component: "a", capability: null, role: "produce", step: "s", family: null, generators: [], evaluator: null, unattended: true }] as never;
    const r = [{ id: "z", name: "Z", version: "z/1", brain_engine: "z", capability: null, classes: [], applies_to: "", inputs: [], time_cap_ms: null, time_cap_note: "", executes: "yes", enabled_from: "" }] as never;
    const inv = buildInventory(b, r, () => "x");
    expect([inv.brain_only, inv.scoreboard_only, inv.counts]).toEqual([["a"], ["z"], { brain: 1, scoreboard: 1, both: 0 }]);
  });
});
