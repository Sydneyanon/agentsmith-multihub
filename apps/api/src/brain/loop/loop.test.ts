import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { STAGES, efficiency, loopView, stageHealth, type Improvement, type Ledger, type LoopEvent, type StageId } from "./loop.js";
import { validateLedger } from "./validate.js";
import { LEGACY_UNVERDICTED_PASS, lessonVerdict, planInvestigation, type MemoryRecord } from "./planner.js";
import { LEDGER } from "./ledger.generated.js";

// Fixture ledgers only; the served ledger is eval/loop/ledger.json (checked at the end of this file).
const NOW = new Date("2026-12-04T20:00:00Z");
const at = (m: number) => new Date(Date.parse("2026-12-04T10:00:00Z") + m * 60_000).toISOString();
/** one completed event per stage, each fed by the previous stage's event; the investigation is fed by the apply event of an earlier cycle */
function cycle(): LoopEvent[] {
  const ev: LoopEvent[] = [{ id: "apply-0", at: at(0), stage: "apply", kind: "completed", detail: "earlier lesson stored", evidence: ["m.json"] }];
  STAGES.forEach((s, i) => ev.push({ id: `${s.id}-1`, at: at(10 + i), stage: s.id, kind: "completed", inputs: [i === 0 ? "apply-0" : `${STAGES[i - 1]!.id}-1`], detail: `${s.label} done`, evidence: [`${s.id}.json`] }));
  return ev;
}
const imp = (id: string, over: Partial<Improvement> = {}): Improvement => ({ id, title: id, target: "structural", problem: "p", hypothesis: "h", candidate: "c", baseline: "b",
  prereg: { path: "x", commit: "abc" }, state: "awaiting_human_approval", maturity: "verified", verdict: "pass", security_capability: true, metrics: {}, result_path: "r.json",
  sentinel: { verdict: "confirmed", path: "s.md", reviewer: "fresh reviewer" }, approval: "awaiting", blocked_by: null, history: [], notes: [], ...over });
const ledger = (over: Partial<Ledger> = {}): Ledger => ({ schema: "agentsmith-loop-ledger/1", generated_at: at(30), events: cycle(), improvements: [imp("LX-A"), imp("LX-B"), imp("LX-C", { verdict: null, state: "blocked", sentinel: null, result_path: null })],
  experience: [{ id: "EXP-A", recorded_at: at(5), source: "LX-A", summary: "s", path: "m.json" }],
  retrievals: [{ id: "R-1", at: at(10), experience: "EXP-A", used_by: "investigate-1", decision: "skip slither", changed_decision: true, measured: "1 wasted run avoided" }],
  weaknesses: [], components: [], priorities: [], audit: "a.md", ...over });
const add = (l: Ledger, e: Partial<LoopEvent> & { id: string; stage: StageId; kind: LoopEvent["kind"]; at: string }): Ledger => ({ ...l, events: [...l.events, { detail: "d", evidence: [], ...e }] });

describe("loop acceptance tests", () => {
  it("1. no evidence: every stage Unverified, overall Unverified, no connection claimed", () => {
    const v = loopView(ledger({ events: [], retrievals: [] }), NOW);
    expect(v.stages.every((s) => s.health === "unverified")).toBe(true);
    expect(v.overall).toBe("unverified"); expect(v.connections.every((c) => c.health === "unverified")).toBe(true);
  });
  it("2. a full cycle whose lesson was retrieved by a later investigation is closed; idle means nothing runs", () => {
    const v = loopView(ledger(), NOW);
    expect(v.stages.map((s) => s.health)).toEqual(Array(8).fill("working"));
    expect(v.connections.every((c) => c.health === "healthy")).toBe(true);
    expect(v.overall).toBe("closed"); expect(v.idle).toBe(true);
  });
  it("3. a simulated failure at Test breaks the ring exactly there", () => {
    const v = loopView(add(ledger(), { id: "test-2", stage: "test", kind: "failed", at: at(40), detail: "grader crashed" }), NOW);
    expect(v.overall).toBe("broken"); expect(v.broken_at.stages).toEqual(["test"]);
    expect(v.stages.filter((s) => s.health !== "working").map((s) => s.id)).toEqual(["test"]);
    expect(v.broken_at.connections).toEqual(["test->sentinel"]);
    expect(v.connections.find((c) => c.from === "improve")!.health).toBe("healthy"); // its input still arrived: the break is after it
  });
  it("4. ... and a recorded recovery closes it again", () => {
    let l = add(ledger(), { id: "test-2", stage: "test", kind: "failed", at: at(40), detail: "grader crashed" });
    l = add(l, { id: "test-3", stage: "test", kind: "recovered", at: at(50), inputs: ["improve-1"], detail: "re-run after fix" });
    const v = loopView(l, NOW); expect(v.overall).toBe("closed"); expect(v.broken_at).toEqual({ stages: [], connections: [] });
  });
  it("5. waiting for the owner's approval is Waiting, never Broken", () => {
    const v = loopView(add(ledger(), { id: "apply-2", stage: "apply", kind: "waiting", at: at(40), detail: "promotion of LX-A awaits the owner" }), NOW);
    expect(v.stages.find((s) => s.id === "apply")!.health).toBe("waiting"); expect(v.overall).toBe("waiting"); expect(v.broken_at.stages).toEqual([]);
  });
  it("6. a running stage is Running, and the loop is not idle", () => {
    const v = loopView(add(ledger(), { id: "investigate-2", stage: "investigate", kind: "started", at: new Date(NOW.getTime() - 600_000).toISOString(), detail: "run" }), NOW);
    expect(v.stages[0]!.health).toBe("running"); expect(v.idle).toBe(false); expect(v.overall).toBe("running");
  });
  it("7. a run that started and never finished is Degraded after the stall limit", () => {
    expect(stageHealth([{ id: "x", at: "2026-12-04T00:00:00Z", stage: "observe", kind: "started", detail: "d", evidence: [] }], "observe", NOW).health).toBe("degraded");
  });
  it("8. the feedback connection is not healthy unless a stored lesson was retrieved AND changed a later decision", () => {
    const none = loopView(ledger({ retrievals: [] }), NOW);
    expect(none.connections.find((c) => c.feedback)!.health).toBe("unverified"); expect(none.overall).toBe("open");
    const noChange = loopView(ledger({ retrievals: [{ id: "R", at: at(10), experience: "EXP-A", used_by: "investigate-1", decision: "d", changed_decision: false, measured: "" }] }), NOW);
    expect(noChange.connections.find((c) => c.feedback)!.health).toBe("unverified");
  });
  it("9. efficiency: 'Not enough data' below three registered cycles; operational and security kept apart", () => {
    expect(efficiency(ledger({ improvements: [imp("LX-A")] })).operational).toMatchObject({ value: null, enough_data: false });
    const e = efficiency(ledger());
    expect(e.operational).toMatchObject({ registered: 3, closed: 1, enough_data: true }); expect(e.operational.value).toBeCloseTo(1 / 3);
    expect(e.security).toMatchObject({ active: 0, awaiting_approval: ["LX-A", "LX-B"] }); // awaiting approval is never counted as proven
    // graded attempts are listed by verdict and never added to the proven count
    const g = efficiency(ledger({ improvements: [imp("LX-A"), imp("LX-F", { verdict: "fail", state: "failed" })] })).security;
    expect(g.graded).toMatchObject({ pass: ["LX-A"], fail: ["LX-F"] }); expect(g.active).toBe(0);
  });
  it("10. stale: a ledger older than the limit is flagged", () => {
    expect(loopView(ledger(), new Date("2026-12-09T00:00:00Z")).stale).toBe(true); expect(loopView(ledger(), NOW).stale).toBe(false);
  });
  it("11. no automatic promotion: the validator refuses an active or approved improvement without the owner's approval", () => {
    expect(validateLedger(ledger({ improvements: [imp("LX-A", { state: "active", maturity: "active" })] }))).toContain("LX-A: active without the owner's approval");
    expect(validateLedger(ledger())).toEqual([]);
    expect(validateLedger(add(ledger(), { id: "old", stage: "test", kind: "completed", at: at(1) }))[0]).toMatch(/append-only/);
  });
  it("12. a failed experiment is not repeated without new evidence", () => {
    const failed = imp("LX-F", { candidate: "same", verdict: "fail", state: "failed" });
    expect(validateLedger(ledger({ improvements: [failed, imp("LX-G", { candidate: "same" })] }))).toEqual(["LX-G: repeats LX-F (fail) without naming new evidence"]);
    expect(validateLedger(ledger({ improvements: [failed, imp("LX-G", { candidate: "same", retry_of: "LX-F", new_evidence: "12 newly pinned compilers unblock 156 files" })] }))).toEqual([]);
  });
});

describe("planner uses loop memory (and only cites what it used)", () => {
  const mem: MemoryRecord[] = [
    { id: "EXP-0002", kind: "slither-compile-experience", recorded_at: at(0), source: "LX-0002", summary: "s", records: [1, 2, 3].map((i) => ({ id: `r${i}`, family: "0.5", outcome: "compile_failed" as const })) },
    { id: "EXP-0001", kind: "lesson", recorded_at: at(0), source: "LX-0001", summary: "s", lesson: { blind_spot: "no time rule", candidate: "structural-time/c1", candidate_state: "awaiting approval", claim_limit: "injected patterns only" } }];
  const file = { path: "a.sol", text: "pragma solidity ^0.5.0;\ncontract C { address w;\n function p() public { if (now % 2 == 0) { w = msg.sender; } } }" };
  it("without memory it plans like today's Brain", () => {
    const p = planInvestigation(file, []);
    expect(p.steps.map((s) => `${s.engine}:${s.action}`)).toEqual(["structural:run", "slither:run"]); expect(p.retrieved).toEqual([]);
  });
  it("with memory it skips the failing family and adds labelled shadow leads, citing both records", () => {
    const p = planInvestigation(file, mem);
    expect(p.steps.find((s) => s.engine === "slither")).toMatchObject({ action: "skip", cites: ["EXP-0002"] });
    expect(p.shadow_leads.map((l) => `${l.line}:${l.kind}`).sort()).toEqual(["3:exact-time", "3:time-as-chance"]); // `now % 2 == 0` is both
    expect(p.retrieved.sort()).toEqual(["EXP-0001", "EXP-0002"]);
  });
  it("a later FAILED lesson stops the candidate: no shadow leads, and the plan says which failure it learned from", () => {
    const failed: MemoryRecord = { id: "EXP-0003", kind: "lesson", recorded_at: at(1), source: "LX-0003", summary: "s",
      lesson: { blind_spot: "no time rule", candidate: "structural-time/c1", candidate_state: "failed", claim_limit: "0 of 40 real labels", verdict: "fail", evidence: "real audited contracts", experiment: "LX-0003" } };
    const p = planInvestigation(file, [...mem, failed]);
    expect(p.shadow_leads).toEqual([]);
    expect(p.steps.find((s) => s.engine === "structural-time/c1")).toMatchObject({ action: "skip", cites: ["EXP-0001", "EXP-0003"] });
    expect(p.avoided).toEqual([{ what: "structural-time/c1", cites: ["EXP-0001", "EXP-0003"], why: "LX-0003 fail" }]);
  });
  it("order matters: a pass recorded after a failure is the one that counts", () => {
    const failed: MemoryRecord = { id: "EXP-0003", kind: "lesson", recorded_at: at(0), source: "LX-0003", summary: "s",
      lesson: { blind_spot: "b", candidate: "structural-time/c1", candidate_state: "failed", claim_limit: "c", verdict: "fail" } };
    const passed: MemoryRecord = { id: "EXP-0009", kind: "lesson", recorded_at: at(2), source: "LX-0009", summary: "s",
      lesson: { blind_spot: "b", candidate: "structural-time/c1", candidate_state: "passed", claim_limit: "c", verdict: "pass" } };
    expect(planInvestigation(file, [failed, passed]).steps.find((s) => s.engine === "structural-time/c1")?.action).toBe("shadow");
  });
  it("a passed token-return lesson adds labelled shadow leads on discarded token returns only", () => {
    const tok: MemoryRecord = { id: "EXP-0005", kind: "lesson", recorded_at: at(1), source: "LX-0005", summary: "s",
      lesson: { blind_spot: "unchecked-call misses token returns", candidate: "unchecked-call/token-return/c1", candidate_state: "passed, awaiting the owner", claim_limit: "c", verdict: "pass" } };
    const f = { path: "t.sol", text: "pragma solidity ^0.8.0;\ninterface I { function transfer(address,uint) external returns (bool); }\ncontract T { I t;\n function a(uint v) external { t.transfer(msg.sender, v); }\n function b(uint v) external { require(t.transfer(msg.sender, v)); }\n function c(uint v) external { payable(msg.sender).transfer(v); } }" };
    const p = planInvestigation(f, [tok]);
    expect(p.shadow_leads).toEqual([{ line: 4, kind: "unchecked-transfer", candidate: "unchecked-call/token-return/c1" }]);
    expect(planInvestigation(f, []).shadow_leads).toEqual([]);
  });
  it("a graded policy lesson replaces the learned table: R0 skips only when no pinned compiler fits, and the plan records what it avoided", () => {
    const pol: MemoryRecord = { id: "EXP-0004", kind: "policy-lesson", recorded_at: at(1), source: "LX-0004", summary: "s",
      policy: { experiment: "LX-0004", verdict: "fail", use: "R0", pinned_solc: ["0.4.26", "0.8.30"], finding: "the learned policies did not beat the fixed rule" } };
    const p = planInvestigation(file, [...mem, pol]); // ^0.5.0: no pinned 0.5 compiler
    expect(p.steps.find((s) => s.engine === "slither")).toMatchObject({ action: "skip", cites: ["EXP-0004"] });
    const p8 = planInvestigation({ path: "b.sol", text: "pragma solidity ^0.8.0; contract B {}" }, [...mem, pol]);
    expect(p8.steps.find((s) => s.engine === "slither")?.action).toBe("run");
    expect(p.avoided[0]).toMatchObject({ what: "brain-select/slither-compile/c1 alone (LX-0002)", cites: ["EXP-0004"] });
  });
  it("a lesson without a verdict is NOT a pass, unless it is on the legacy allow-list (EXP-0001 from LX-0001)", () => {
    const lesson = { blind_spot: "b", candidate: "structural-time/c1", candidate_state: "s", claim_limit: "c" };
    const noVerdict: MemoryRecord = { id: "EXP-0099", kind: "lesson", recorded_at: at(3), source: "LX-0099", summary: "s", lesson };
    expect(lessonVerdict(noVerdict)).toBe("no_verdict");
    const p = planInvestigation(file, [noVerdict]);
    expect(p.shadow_leads).toEqual([]); expect(p.steps.find((s) => s.engine === "structural-time/c1")?.action).toBe("skip");
    // the exemption is keyed on id AND source: a new record cannot borrow it
    expect(lessonVerdict({ ...noVerdict, id: "EXP-0001" })).toBe("no_verdict");
    expect(lessonVerdict({ ...noVerdict, id: "EXP-0001", source: "LX-0001" })).toBe("pass");
    // a B11 memory proposal carries verdict not_graded: never a pass
    const proposal: MemoryRecord = { ...noVerdict, lesson: { ...lesson, verdict: "not_graded" } };
    expect(planInvestigation(file, [proposal]).steps.find((s) => s.engine === "structural-time/c1")?.action).toBe("skip");
  });
  it("a record with recorded_at null sorts as the oldest and never overrides a dated lesson", () => {
    const dated: MemoryRecord = { id: "EXP-0003", kind: "lesson", recorded_at: at(1), source: "LX-0003", summary: "s",
      lesson: { blind_spot: "b", candidate: "structural-time/c1", candidate_state: "failed", claim_limit: "c", verdict: "fail" } };
    const undated: MemoryRecord = { id: "EXP-0009", kind: "lesson", recorded_at: null, source: "LX-0009", summary: "s",
      lesson: { blind_spot: "b", candidate: "structural-time/c1", candidate_state: "passed", claim_limit: "c", verdict: "pass" } };
    expect(planInvestigation(file, [undated, dated]).steps.find((s) => s.engine === "structural-time/c1")?.action).toBe("skip");
  });
  it("committed loop memory: every lesson without a verdict is on the legacy allow-list, so current behaviour is unchanged", () => {
    const dir = join(dirname(fileURLToPath(import.meta.url)), "../../../../../eval/loop/memory");
    const recs = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(dir, f), "utf8")) as MemoryRecord);
    const unverdicted = recs.filter((m) => m.kind === "lesson" && !m.lesson?.verdict).map((m) => `${m.id}|${m.source}`);
    expect(unverdicted).toEqual(["EXP-0001|LX-0001"]);
    expect(unverdicted.every((k) => LEGACY_UNVERDICTED_PASS.has(k))).toBe(true);
  });
});

describe("the served ledger", () => {
  it("is valid and claims no promotion", () => {
    expect(validateLedger(LEDGER)).toEqual([]);
    expect(LEDGER.improvements.filter((i) => i.state === "active" || i.approval === "approved")).toEqual([]);
  });
});
