import { describe, expect, it } from "vitest";
import { ch1Vars, type Ch1Finding, readTemplate } from "./prompt.js";
import { type Ch1Case, type Ch1Input, type Ch1Run, type Ch1World, CH1_TEMPLATE_SHA256, poolProjection, refuteValid, sentinelCh1, twoByTwo } from "./sentinel-ch1.js";
import { rate, renderPrompt, sha256 } from "./trial-core.js";

const TEMPLATE = readTemplate("ch1");
const TARGET = "pragma solidity ^0.4.24;\ncontract Bank {\n mapping(address => uint) b;\n function withdraw(uint a) public {\n  msg.sender.call.value(a)();\n  b[msg.sender] -= a;\n }\n function other() public {\n }\n}\n";
const FINDING: Ch1Finding = { engine: "Slither", class: "reentrancy", contract: "Bank", function: "withdraw", lines: [4, 5, 6, 7], message: "Reentrancy in Bank.withdraw (Target.sol#4-7)" };
const LAUNCH = { tsk_message_utc: "2026-12-05T10:00:00Z", from_scheduled_wake: false };
const PROMPT_SHA = renderPrompt(TEMPLATE, ch1Vars(TARGET, FINDING)).prompt_sha256;

/** four cases: 1 FA clean, 2 FA clean, 3 real clean, 4 real uncertain; 5 refused by the builder */
function world(verdicts: Record<number, { verdict: string; cites?: number[]; reason?: string } | null>, runPatch: Record<number, Record<string, unknown>> = {}): Ch1World {
  const truth = (o: number) => (o <= 2 ? "false-alarm" : "real") as Ch1Case["truth"];
  const cases: Ch1Case[] = [1, 2, 3, 4, 5].map((o) => ({ id: `slither|mutation|e${o}|${o <= 2 ? "fixed" : "vulnerable"}`, engine: "slither", set: "mutation", version: o <= 2 ? "fixed" : "vulnerable", class: "reentrancy", truth: truth(o), order: o }));
  const inputs = new Map<number, Ch1Input>();
  for (const c of cases) {
    const build = c.order === 5 ? { refused: "re-run outcome quiet differs from the Q-004 cell false-alarm" } : { refused: null, truth_stratum: c.order === 4 ? "uncertain" as const : "clean" as const, leak: { flagged: c.order === 2 } };
    const files: Record<string, string> = c.order === 5 ? { "build.json": JSON.stringify(build) } : { "Target.sol": TARGET, "finding.json": JSON.stringify(FINDING), "build.json": JSON.stringify(build) };
    inputs.set(c.order, { case: c, build, files, manifestFiles: Object.fromEntries(Object.entries(files).map(([f, t]) => [f, sha256(t)])) });
  }
  const runs = new Map<number, Ch1Run>();
  for (const [o, v] of Object.entries(verdicts)) {
    const c = cases[Number(o) - 1]!;
    runs.set(Number(o), { runJson: JSON.stringify({ case: c.id, launch: LAUNCH, template_sha256: CH1_TEMPLATE_SHA256, prompt_sha256: PROMPT_SHA, model: "claude-opus-5-5", status: "completed", usage: { tokens: 1000 * Number(o), tool_calls: 0, wall_ms: 30_000 }, ...(runPatch[Number(o)] ?? {}) }),
      verdictText: v === null ? null : JSON.stringify({ reason: "the balance is debited before any external effect matters", cites: [5], ...v }) });
  }
  return { cases, inputs, template: TEMPLATE, runs, pools: { false_alarm: { by_engine: { slither: 56 } }, real: { by_engine: { slither: 199 } } } };
}
const ALL = { 1: { verdict: "refute" }, 2: { verdict: "keep" }, 3: { verdict: "refute" }, 4: { verdict: "refute" } };

describe("CH-1 Sentinel counts (C1, C2)", () => {
  it("the template on disk is the pinned one", () => { expect(sha256(TEMPLATE)).toBe(CH1_TEMPLATE_SHA256); });
  it("2x2, lift, harm, J with interval, after-precision and kept-real recall on the clean stratum; uncertain kept apart", () => {
    const r = sentinelCh1(world(ALL)); expect(r.outcome).toBe("COMPUTED"); expect(r.failures).toEqual([]);
    const c = r.counts as { headline_clean: ReturnType<typeof twoByTwo>; truth_uncertain: { runs: number }; killed_real: { clean: string[]; uncertain: string[] }; refused_by_builder: number; clean_by_leak: Record<string, unknown> };
    expect(c.headline_clean.matrix).toEqual({ false_alarm_refuted: 1, false_alarm_kept: 1, real_refuted: 1, real_kept: 0 });
    expect(c.headline_clean.lift).toEqual(rate(1, 2)); expect(c.headline_clean.harm).toEqual(rate(1, 1));
    expect(c.headline_clean.youden_j.value).toBe(-0.5); expect(c.headline_clean.after_precision).toEqual(rate(0, 1)); expect(c.headline_clean.kept_real_recall).toEqual(rate(0, 1));
    expect(c.truth_uncertain.runs).toBe(1); expect(c.killed_real).toEqual({ clean: ["slither|mutation|e3|vulnerable"], uncertain: ["slither|mutation|e4|vulnerable"] });
    expect(c.refused_by_builder).toBe(1); expect(Object.keys(c.clean_by_leak)).toEqual(["flagged", "unflagged"]);
  });
  it("refute-all and keep-all both give J = 0", () => {
    const all = (v: "refute" | "keep") => twoByTwo([{ truth: "false-alarm", verdict: v }, { truth: "real", verdict: v }]).youden_j.value;
    expect(all("refute")).toBe(0); expect(all("keep")).toBe(0);
  });
  it("pool projection shows the real findings lost", () => {
    expect(poolProjection(rate(1, 2), rate(1, 10), 56, 199).estimate).toMatchObject({ real_findings_lost: 19.9, false_alarms_kept: 28 });
    expect(poolProjection(rate(0, 0), rate(0, 0), 1, 1).estimate).toBeNull();
  });
});

describe("CH-1 Sentinel validity floor", () => {
  it("a refute must cite a line inside the finding's function or lines", () => {
    expect(refuteValid({ reason: "r", cites: [5] }, TARGET, FINDING)).toBeNull();
    expect(refuteValid({ reason: "r", cites: [9] }, TARGET, FINDING)).toMatch(/inside/);
    expect(refuteValid({ reason: "r", cites: [99] }, TARGET, FINDING)).toMatch(/inside/);
    expect(refuteValid({ reason: "", cites: [5] }, TARGET, FINDING)).toMatch(/reason/);
    expect(refuteValid({ reason: "x".repeat(601), cites: [5] }, TARGET, FINDING)).toMatch(/600/);
    expect(refuteValid({ reason: "r", cites: [] }, TARGET, FINDING)).toMatch(/cited/);
  });
  it("an invalid refute, a run past the cap, an error and a missing verdict count as keep", () => {
    const r = sentinelCh1(world({ 1: { verdict: "refute", cites: [9] }, 2: { verdict: "refute" }, 3: { verdict: "refute" }, 4: null }, { 2: { usage: { wall_ms: 700_000 } }, 3: { status: "error" } }));
    expect(r.outcome).toBe("COMPUTED"); expect(r.runs.map((x) => x.verdict)).toEqual(["keep", "keep", "keep", "keep"]);
    expect((r.counts as { counted_as_keep: unknown[] }).counted_as_keep).toHaveLength(4);
  });
});

describe("CH-1 Sentinel FAIL", () => {
  const fails = (w: Ch1World) => { const r = sentinelCh1(w); expect(r.outcome).toBe("FAIL"); return r.failures.join("\n"); };
  it("PASS when the results file matches; FAIL on any tampered count", () => {
    const counts = sentinelCh1(world(ALL)).counts;
    expect(sentinelCh1({ ...world(ALL), results: { counts } }).outcome).toBe("PASS");
    const bad = JSON.parse(JSON.stringify(counts)) as { headline_clean: { matrix: { false_alarm_refuted: number } } }; bad.headline_clean.matrix.false_alarm_refuted = 2;
    expect(fails({ ...world(ALL), results: { counts: bad } })).toMatch(/results counts differ.*false_alarm_refuted/);
  });
  it("missing launch fields, a scheduled wake", () => {
    expect(fails(world(ALL, { 1: { launch: null } }))).toMatch(/case 1: run.json lacks launch/);
    expect(fails(world(ALL, { 2: { launch: { tsk_message_utc: "2026-12-05T10:00:00Z", from_scheduled_wake: true } } }))).toMatch(/case 2: run.json lacks launch/);
  });
  it("another template sha, a prompt the template and inputs do not reproduce, a template edited on disk", () => {
    expect(fails(world(ALL, { 1: { template_sha256: "0".repeat(64) } }))).toMatch(/template_sha256/);
    expect(fails(world(ALL, { 1: { prompt_sha256: sha256("hand-written") } }))).toMatch(/prompt_sha256/);
    expect(fails({ ...world(ALL), template: `${TEMPLATE}\nextra` })).toMatch(/template sha256/);
  });
  it("a model other than Opus 5.5, a run of a refused case, an input that no longer re-hashes", () => {
    expect(fails(world(ALL, { 1: { model: "claude-haiku-5-5" } }))).toMatch(/not Opus 5.5/);
    expect(fails(world({ ...ALL, 5: { verdict: "keep" } }))).toMatch(/builder refused/);
    const w = world(ALL); w.inputs.get(3)!.files["Target.sol"] = `${TARGET}// edited`; expect(fails(w)).toMatch(/case 3: Target.sol does not re-hash/);
  });
});
