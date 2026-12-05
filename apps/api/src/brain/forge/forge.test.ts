import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { CANDIDATES, LOOPS, PROMOTIONS, promotionValid, type Candidate, type Loop } from "./candidates.js";
import { candidateStage, forgeView, lessonStatus, promotionRequest, proposals, selectionValid, weaknesses, type PoolRecord } from "./forge.js";
import { LESSONS } from "./lessons.js";
import { REACH_QUALIFICATIONS } from "./qualification-reach.generated.js";
import { QUALIFICATIONS } from "./qualification.generated.js";
import { REACH_SUITE, reachFixtureId } from "../../../../../scripts/forge-reach-suite.js";
import { H2_ANSWERERS, qualify, recordOf, SUITES, withoutSlither } from "./qualify.js";

const ROOT = resolve(import.meta.dirname, "../../../../..");

describe("Forge: records are derived, never asserted", () => {
  it("the committed qualification record is exactly what the suites produce now (no hand-edited results)", () => {
    // Slither's cells come from the generator's run with the tools image; brain-forge-reach.integration.test.ts re-runs them
    expect(SUITES.map((s) => qualify(ROOT, s))).toEqual(QUALIFICATIONS.map(withoutSlither));
  });
  it("the web panel's Forge snapshot (apps/web/test/fixtures/forge.json) is exactly the record the API serves now", () => {
    const snap = JSON.parse(readFileSync(join(ROOT, "apps/web/test/fixtures/forge.json"), "utf8")) as unknown;
    expect(snap).toEqual(JSON.parse(JSON.stringify(forgeView())));
  });
  it("candidate #1 (H2 v2) qualifies on synthetic twins: fixes both defect cases, loses none", () => {
    const q = QUALIFICATIONS.find((x) => x.suite === "S-H2-STATE")!;
    expect(q.summary).toMatchObject({ cases: 11, incumbent_pass: 9, candidate_pass: 11, regressions: [] });
    expect(q.summary.engines.structural).toEqual({ overlap: 3, "candidate-only": 3, "engine-only": 1, neither: 4 });
    expect(q.summary.fixed.sort()).toEqual(["state2/InheritedLedgerLines.sol", "state2/MultiGateIndirect.sol"]);
    expect(q.verdict).toBe("qualified-for-real-code-measurement");
  });
  it("no lesson is 'helped' from synthetic evidence; statuses follow candidates and qualification", () => {
    const st = Object.fromEntries(LESSONS.map((l) => [l.id, lessonStatus(l).status]));
    expect(st).toEqual({ L1: "fix-qualified-on-synthetic-twins", L2: "fix-qualified-on-synthetic-twins", L3: "fix-qualified-on-synthetic-twins", L4: "open", L5: "fix-built", L6: "open", L7: "fix-qualified-on-synthetic-twins", L8: "open", L9: "fix-qualified-on-synthetic-twins", L10: "open", L11: "open", L12: "fix-built", L13: "open" });
    expect(forgeView().learning).toEqual({ lessons_recorded: 13, lessons_helped_on_real_code: 0, improvements_measured: 0 });
  });
  it("every lesson and weakness points at committed evidence, and every proposal cites what it acts on", () => {
    for (const l of LESSONS) for (const e of l.evidence) expect(existsSync(join(ROOT, e)), `${l.id}: ${e}`).toBe(true);
    const ws = weaknesses(); for (const w of ws) for (const e of w.evidence) expect(existsSync(join(ROOT, e)), `${w.id}: ${e}`).toBe(true);
    const gaps = ["access-control", "arithmetic", "business-logic", "denial-of-service", "front-running", "initializer", "reentrancy", "signature", "time-manipulation"].map((c) => `W-GAP-solidity-${c}`);
    // function-attribution items (counting finding in the file, not the function). No N-30 class-map item is left: the two that fired
    // unmapped detectors fired only Slither informational ones (Grok, 0bd36050 #6), so they are engine candidates (W-GAP signature, initializer)
    const maps = ["nextgen-core-mint-reentrancy", "revert-lend-v3vault-onerc721-reentrancy"].map((m) => `W-LOC-${m}`);
    expect(ws.map((w) => w.id).sort()).toEqual(["W-BLIND-K3", ...gaps, ...maps, "W-MODEL-L1", "W-MODEL-L2", "W-MODEL-L7", "W-OVERLAP-LOOP-1", "W-REACH-CHALLENGE", "W-REACH-FOUNDRY", "W-REACH-LOOP-1", "W-TOOL-L10", "W-TOOL-L13"].sort());
    const ps = proposals(ws); for (const p of ps) { expect(p.addresses.length).toBeGreaterThan(0); for (const a of p.addresses) expect(ws.some((w) => w.id === a)).toBe(true); }
    // PR3 grouped by needed capability, biggest nothing-fired group first; mapping problems go to N-30 as one proposal (PR5)
    expect(ps.map((p) => p.id)).toEqual(["P-MODEL-DEFECT", "P-REACH", ...["reentrancy", "signature", "arithmetic", "front-running", "access-control", "denial-of-service", "initializer", "business-logic", "time-manipulation"].map((c) => `P-CAP-solidity-${c}`), "P-LOC-FUNCTION", "P-OVERLAP"]);
    expect(ps.find((p) => p.id === "P-CAP-solidity-reentrancy")!.addresses).toEqual(["W-BLIND-K3", "W-GAP-solidity-reentrancy"]);
    expect(ps.find((p) => p.id === "P-LOC-FUNCTION")!.addresses).toEqual(maps.filter((w) => w.startsWith("W-LOC-")));
    const loc = ps.find((p) => p.id === "P-LOC-FUNCTION")!.preregistration_draft;
    expect(loc.fixtures).toMatch(/same counting-class finding/); expect(loc.pass_rule).toMatch(/no item that counted before stops counting/); expect(loc.pass_rule).toMatch(/false alarm/);
    // Grok, 0bd36050 #4: every class-map preregistration states a class-precision bound
    const mapW = { id: "W-MAP-x", kind: "mapping", statement: "", metric: { name: "", value: "" }, evidence: [], lessons: [] } as unknown as (typeof ws)[number];
    expect(proposals([mapW]).find((p) => p.id === "P-MAP-N30")!.preregistration_draft.pass_rule).toMatch(/class precision/);
    // Grok, Phase 2 thread #2: extend-existing where Structural or Slither already claim the class, new-engine otherwise
    expect(Object.fromEntries(ps.filter((p) => p.rule === "PR3").map((p) => [p.id.replace("P-CAP-solidity-", ""), p.engine_change!.kind]))).toEqual({ reentrancy: "extend-existing", signature: "new-engine", arithmetic: "new-engine",
      "front-running": "new-engine", "access-control": "extend-existing", "denial-of-service": "new-engine", "business-logic": "new-engine", initializer: "extend-existing", "time-manipulation": "new-engine" });
    expect(ps.find((p) => p.id === "P-CAP-solidity-initializer")!.engine_change!.engines).toEqual(["structural"]);
    for (const c of CANDIDATES) { for (const l of c.acts_on) expect(LESSONS.some((x) => x.id === l)).toBe(true); if (c.proposal) expect(ps.some((p) => p.id === c.proposal)).toBe(true); }
  });
});

describe("Forge: stages rejected and measured-on-real-code", () => {
  const h2 = SUITES[0]!;
  const fake = (over: Partial<Candidate> = {}): Candidate => ({ id: "C-SYNTHETIC", kind: "hypothesis-rule", version: "x", incumbent: "y", acts_on: [], proposal: null, built_in: ["x.ts"], qualification_suite: h2.id, measurement_only: true, note: "test only", ...over });
  it("a deliberately bad candidate (asks nothing) loses cases the incumbent answers: regressions, REJECTED", () => {
    const bad = qualify(ROOT, h2, { incumbent: H2_ANSWERERS.incumbent, candidate: () => [] });
    expect(bad.summary.regressions.sort()).toEqual(["state/InitAgain.sol", "state/PauseCtorArgs.sol", "state/PauseOpen.sol", "state/StartByDesign.sol", "state2/InheritedPause.sol", "state2/MultiGateOpen.sol"]);
    expect(bad.verdict).toBe("rejected");
    expect(candidateStage(fake(), [bad], [])).toMatchObject({ stage: "rejected", evidence: expect.stringMatching(/regressions/) });
  });
  it("a regression rejects even when every case of the candidate is otherwise right (the stage never trusts the verdict alone)", () => {
    const good = qualify(ROOT, h2); const tampered = { ...good, summary: { ...good.summary, regressions: ["state/PauseOpen.sol"] } };
    expect(candidateStage(fake(), [tampered], []).stage).toBe("rejected");
    expect(candidateStage(fake(), [good], []).stage).toBe("qualified-for-real-code-measurement");
  });
  const loop = (selection: Loop["selection"], over: Partial<Loop> = {}): Loop => ({ id: "LOOP-T", date: "2026-12-03", candidate: "C-SYNTHETIC", setting: "development", real_code: true, ran: true, selection, record: "x", metrics: { questions: null, brain_only: null, experiments_run: null, supported: null, abstained: null, seconds_experiments: null, ai_cost_usd: 0 }, outcome: "x", lessons: [], ...over });
  it("measured-on-real-code needs a loop that ran on a selected development repository; a grandfathered or withdrawn loop is not one", () => {
    const good = qualify(ROOT, h2);
    expect(candidateStage(fake(), [good], [loop({ record: "eval/dev-pool/pool.json", repository: "o/r", head: "a".repeat(40) })])).toEqual({ stage: "measured-on-real-code", evidence: "x" });
    expect(candidateStage(fake(), [good], [loop({ grandfathered: "old" })]).stage).toBe("qualified-for-real-code-measurement");
    expect(candidateStage(fake(), [good], [loop({ record: "eval/dev-pool/pool.json", repository: "o/r", head: "a".repeat(40) }, { ran: false })]).stage).toBe("qualified-for-real-code-measurement");
    expect(candidateStage(fake(), [good], [loop({ record: "eval/dev-pool/pool.json", repository: "o/r", head: "a".repeat(40) }, { setting: "synthetic" })]).stage).toBe("qualified-for-real-code-measurement");
  });
  it("candidate reach @2 is qualified on its real-forge suite: every case as labelled, no regression", () => {
    const q = REACH_QUALIFICATIONS[0]!;
    expect(q.suite).toBe(REACH_SUITE.id);
    expect(q.cases.map((c) => c.fixture)).toEqual(REACH_SUITE.cases.map(reachFixtureId));
    expect(q.cases.map((c) => c.expect)).toEqual(REACH_SUITE.cases.map((c) => [c.expect]));
    // the summary and verdict are derived from the rows, never written by hand
    expect(recordOf({ suite: q.suite, candidate: q.candidate, incumbent: q.incumbent }, q.cases.map(({ incumbent_pass: _a, candidate_pass: _b, ...r }) => r))).toEqual(q);
    expect(q.summary).toMatchObject({ cases: 19, candidate_pass: 19, regressions: [] });
    expect(candidateStage(CANDIDATES.find((c) => c.id === "C-X-STATE-SEQUENCE-2")!).stage).toBe("qualified-for-real-code-measurement");
  });
});

describe("Forge: lesson L12 (a development loop on real code needs an all-pass selection record)", () => {
  const pool = JSON.parse(readFileSync(join(ROOT, "eval/dev-pool/pool.json"), "utf8")) as PoolRecord;
  /** loops that predate L12; adding one here is an owner-visible change */
  const GRANDFATHERED = ["LOOP-1", "LOOP-3/1"];
  it("every development loop on real code references a committed selection record whose checks all pass, or is explicitly grandfathered", () => {
    for (const l of LOOPS.filter((x) => x.setting === "development" && x.real_code)) {
      const v = selectionValid(l, l.selection && "record" in l.selection ? (existsSync(join(ROOT, l.selection.record)) ? JSON.parse(readFileSync(join(ROOT, l.selection.record), "utf8")) as PoolRecord : null) : null);
      if (v.grandfathered) { expect(GRANDFATHERED, `${l.id} is grandfathered but postdates L12`).toContain(l.id); expect(v.why[0]!.length).toBeGreaterThan(40); }
      else expect(v, l.id).toMatchObject({ valid: true });
    }
    for (const l of LOOPS) if (l.setting === "synthetic") expect(l.real_code, l.id).toBe(false);
  });
  it("selectionValid: an all-pass candidate is valid; a failed check, an unknown repository or a missing record is not", () => {
    const checks = ["S1", "S2", "S3", "S4", "S5", "S6", "S7"].map((id) => ({ id, pass: true, reason: "" })) as NonNullable<NonNullable<PoolRecord["candidates"]>[number]["checks"]>;
    const doc: PoolRecord = { candidates: [{ repository: "o/r", head: "h", checks }, { repository: "o/s", head: "h", checks: checks.map((c) => (c.id === "S5" ? { ...c, pass: false } : c)) }] };
    const ref = (repository: string) => ({ selection: { record: "eval/dev-pool/pool.json", repository, head: "h" } });
    expect(selectionValid(ref("o/r"), doc).valid).toBe(true);
    expect(selectionValid(ref("o/s"), doc)).toMatchObject({ valid: false, why: [expect.stringMatching(/not every check/)] });
    expect(selectionValid(ref("o/x"), doc).valid).toBe(false);
    expect(selectionValid(ref("o/r"), null).valid).toBe(false);
    expect(selectionValid({ selection: null }, doc).valid).toBe(false);
  });
  it("the committed pool record's selection is valid under L12, is recorded as used, and no loop has claimed it before the owner's review", () => {
    const selected = (pool as { selected?: string | null }).selected;
    if (selected == null) { expect(LOOPS.filter((l) => l.selection && "record" in l.selection)).toEqual([]); return; }
    const c = (pool.candidates ?? []).find((x) => x.repository === selected)!;
    expect(selectionValid({ selection: { record: "eval/dev-pool/pool.json", repository: selected, head: c.head! } }, pool)).toMatchObject({ valid: true });
    const used = JSON.parse(readFileSync(join(ROOT, "eval/dev-pool/used.json"), "utf8")) as { used: Array<{ repository: string }> };
    expect(used.used.map((u) => u.repository)).toContain(selected); // POOL.md section 1
    expect(LOOPS.filter((l) => l.selection && "record" in l.selection)).toEqual([]); // no run without the owner's approval
  });
  it("LOOP-3/1 is registered as withdrawn before running, with lesson L12", () => {
    expect(LOOPS.find((l) => l.id === "LOOP-3/1")).toMatchObject({ setting: "development", real_code: true, ran: false, outcome: "withdrawn before running", lessons: ["L12"] });
    expect(LESSONS.find((l) => l.id === "L12")).toMatchObject({ loop: "LOOP-3/1", cause: "process" });
  });
});

describe("Forge: the Brain proposes; it never promotes", () => {
  it("a promotion request is never granted and names what is missing", () => {
    for (const c of CANDIDATES) { const r = promotionRequest(c.id); expect(r.granted).toBe(false); expect(r.ready).toBe(false); expect(r.missing).toContain("the owner's approval"); }
    expect(candidateStage(CANDIDATES.find((c) => c.id === "C-H2-STATE-2")!).stage).toBe("qualified-for-real-code-measurement");
  });
  it("no promotion exists, and an invalid one would not count", () => {
    expect(PROMOTIONS).toEqual([]);
    expect(promotionValid({ candidate: "C-H2-STATE-2", approved_by_owner: { by: "owner", date: "2026-12-03" }, independent_review: { reviewer: "claude", author: "claude", record: "x" }, blind_measurement: "eval/dev/x" }).why)
      .toEqual(["the reviewer is not independent of the author", "no blind measurement record"]);
  });
  it("no code outside candidates.ts writes promotions", () => {
    const files = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? files(join(d, e.name)) : e.name.endsWith(".ts") && !e.name.endsWith(".test.ts") ? [join(d, e.name)] : []);
    const offenders = files(join(ROOT, "apps/api/src")).filter((f) => !f.endsWith("forge/candidates.ts")).filter((f) => /PROMOTIONS\s*(\.push|\[|=)|Promotion\s*=\s*\{/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
