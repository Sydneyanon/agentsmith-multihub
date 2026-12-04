import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { initialState, nothingNew, parseState, readState, readStateFromRef, stateJson, writeState, STATE_SCHEMA, type CycleInputs } from "./brain-cycle/state.js";

const dir = mkdtempSync(join(tmpdir(), "brain-cycle-state-")); afterAll(() => rmSync(dir, { recursive: true, force: true }));
const inputs: CycleInputs = { main_sha: "a".repeat(40), library_manifest_hash: "b".repeat(64), candidates: [{ id: "C-1", stage: "built", next_step: "x" }, { id: "C-2", stage: "rejected", next_step: "none" }] };

describe("brain:cycle state (branch brain-cycle/state, file state.json)", () => {
  it("a missing file is the initial state, which is never 'nothing new'", () => {
    const s = readState(join(dir, "missing.json")); expect(s).toEqual(initialState()); expect(nothingNew(s, inputs)).toBe(false);
  });
  it("write then read round-trips byte-identically; 'nothing new' only when commit, manifest and every candidate stage match", () => {
    const p = join(dir, "state.json"); const s = { ...initialState(), ...inputs, records_hash: "c", open_proposals: [{ id: "P", ready: false, next_step: "n" }], runs: 1 };
    writeState(p, s); const back = readState(p); expect(stateJson(back)).toBe(readFileSync(p, "utf8"));
    expect(nothingNew(back, inputs)).toBe(true);
    expect(nothingNew(back, { ...inputs, candidates: [...inputs.candidates].reverse() })).toBe(true); // order does not matter
    expect(nothingNew(back, { ...inputs, main_sha: "d".repeat(40) })).toBe(false);
    expect(nothingNew(back, { ...inputs, library_manifest_hash: "e".repeat(64) })).toBe(false);
    expect(nothingNew(back, { ...inputs, candidates: [{ ...inputs.candidates[0]!, stage: "qualified-for-real-code-measurement" }, inputs.candidates[1]!] })).toBe(false);
  });
  it("a malformed or foreign state file is an error, never a silent reset", () => {
    expect(() => parseState(JSON.stringify({ schema: "other" }))).toThrow(/schema/);
    expect(() => parseState(JSON.stringify({ schema: STATE_SCHEMA, main_sha: 1 }))).toThrow(/malformed/);
    writeFileSync(join(dir, "bad.json"), "{"); expect(() => readState(join(dir, "bad.json"))).toThrow();
  });
  it("reading from a ref that does not exist returns null (the first scheduled run)", () => {
    expect(readStateFromRef(process.cwd(), "refs/heads/no-such-branch-for-test")).toBeNull();
  });
});

describe("brain:cycle never merges, pushes, deploys, promotes or calls an AI API", () => {
  const files = ["scripts/brain-cycle.ts", "scripts/brain-cycle/state.ts", "scripts/brain-cycle/report.ts", "scripts/brain-cycle/cells.ts", "scripts/brain-cycle/engines.ts", ...readdirSync("scripts/library").map((f) => `scripts/library/${f}`)];
  it.each(files)("%s", (f) => {
    const t = readFileSync(f, "utf8").split("\n").filter((l) => !/^\s*(\*|\/\/|\/\*\*)/.test(l)).join("\n");
    for (const bad of [/"merge"/, /"push"/, /"commit"/, /flyctl|fly deploy|"deploy"/, /PROMOTIONS/, /anthropic|openai|claude\.ai|api\.anthropic/i, /\bfetch\(/, /createSelectFork|"forge", *\["test"/, /rpc_?url/i])
      expect(bad.test(t), `${f}: ${bad}`).toBe(false);
  });
});
