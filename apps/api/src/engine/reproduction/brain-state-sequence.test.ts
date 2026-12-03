import { describe, expect, it } from "vitest";
import { authorStateSequence, deriveStateSequence, readStateObservations, STATE_SEQUENCE, STATE_SEQUENCE_RULE } from "./brain-state-sequence.js";
import { TEMPLATES } from "./registry.js";
import { cheatcodeViolations, type AbiEntry } from "./template-author.js";

const fn = (name: string, inputs: string[] = []): AbiEntry => ({ type: "function", name, inputs: inputs.map((type) => ({ type })), stateMutability: "nonpayable" });
const o = (d: boolean, aa: boolean, ab: boolean, f: boolean, pa: boolean, pb: boolean) => ({ deployed: d, alone_a: aa, alone_b: ab, first_call_succeeds: f, after_a: pa, after_b: pb });
describe("state-sequence experiment (measurement only): pure parts", () => {
  it("is not a template, runs the control on snapshots before the writer, and uses only allowed cheatcodes", () => {
    expect(Object.keys(TEMPLATES)).not.toContain(STATE_SEQUENCE.id);
    const a = authorStateSequence({ abi: [fn("setPaused", ["bool"]), fn("claim")], bytecode: "6080", writer: "P.setPaused(bool)", guarded: "P.claim()" }); if (!a.ok) throw new Error(a.reason);
    expect(a.content).toContain("MEASUREMENT ONLY, never evidence"); expect(cheatcodeViolations(a.content)).toEqual([]);
    expect(a.content.indexOf("o.alone_b = _try(B, t)")).toBeLessThan(a.content.indexOf("o.first_call_succeeds"));
    expect(authorStateSequence({ abi: [{ type: "constructor", inputs: [{ type: "address" }] }, fn("s"), fn("g")], bytecode: "6080", writer: "P.s()", guarded: "P.g()" })).toMatchObject({ ok: false, reason: expect.stringContaining("constructor") });
  });
  it("derives each outcome by the rule fixed beforehand, with a direction per account", () => {
    expect(Object.keys(STATE_SEQUENCE_RULE)).toEqual(["supported", "not_supported", "abstained"]);
    expect(deriveStateSequence(o(false, false, false, false, false, false))).toMatchObject({ outcome: "abstained" });
    expect(deriveStateSequence(o(true, true, true, false, false, false))).toMatchObject({ outcome: "not_supported", code: "writer_reverts" });
    expect(deriveStateSequence(o(true, true, true, true, false, false))).toMatchObject({ outcome: "supported", code: "availability_locked", direction: { a: "locked", b: "locked" } });
    expect(deriveStateSequence(o(true, false, false, true, true, false))).toMatchObject({ outcome: "supported", code: "availability_unlocked", direction: { a: "unlocked", b: "unchanged" } });
    expect(deriveStateSequence(o(true, true, false, true, false, true))).toMatchObject({ outcome: "supported", code: "availability_changed_both_ways" });
    expect(deriveStateSequence(o(true, true, true, true, true, true))).toMatchObject({ outcome: "not_supported", code: "no_change" });
    expect(deriveStateSequence(o(true, false, false, true, false, false))).toMatchObject({ outcome: "not_supported", code: "no_change_guarded_fails_throughout" });
    const pair = (k: string, v: boolean) => [{ test: `S::test_${k}_yes()`, passed: v, reason: null }, { test: `S::test_${k}_no()`, passed: !v, reason: null }];
    const all = ["deployed", "alone_a", "alone_b", "first_call_succeeds", "after_a", "after_b"].flatMap((k) => pair(k, true));
    expect(readStateObservations(all)).toEqual(o(true, true, true, true, true, true)); expect(readStateObservations(all.slice(2))).toBeNull();
  });
});
