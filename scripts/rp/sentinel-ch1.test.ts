import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { ch1Vars, type Ch1Finding, readTemplate } from "./prompt.js";
import { type Ch1Build, type Ch1Case, type Ch1Input, type Ch1Run, type Ch1World, CH1_TEMPLATE_SHA256, poolProjection, refuteValid, sentinelCh1, TRIAL_AGENT_SHA256, twoByTwo } from "./sentinel-ch1.js";
import { contractSpans, lineCount, rate, removeComments, renderPrompt, sha256, spansOf, TRIAL_AGENT_PATH } from "./trial-core.js";

const REPO = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
const AGENT = readFileSync(join(REPO, TRIAL_AGENT_PATH), "utf8");
const TEMPLATE = readTemplate("ch1");
/** the original file has a comment line (3) inside withdraw; the Target drops it */
const ORIGINAL = "pragma solidity ^0.4.24;\ncontract Bank {\n mapping(address => uint) b;\n function withdraw(uint a) public {\n  // <yes> <report> REENTRANCY\n  msg.sender.call.value(a)();\n  b[msg.sender] -= a;\n }\n function other() public {\n }\n}\n";
const RC = removeComments(ORIGINAL); const TARGET = RC.text;
const FINDING_ORIGINAL = { contract: "Bank", function: "withdraw", lines: [4, 5, 6, 7, 8] };
const FINDING: Ch1Finding = { engine: "Slither", class: "reentrancy", contract: "Bank", function: "withdraw", lines: [4, 5, 6, 7], message: "Reentrancy in Bank.withdraw (Target.sol#4-7)" };
const LAUNCH = { tsk_message_utc: "2026-12-05T10:00:00Z", from_scheduled_wake: false };
const PROMPT_SHA = renderPrompt(TEMPLATE, ch1Vars(TARGET, FINDING)).prompt_sha256;
const MANIFEST_SHA = sha256("manifest");

/** raw.json as the orchestrator stores it: the Agent tool's verbatim result and the subagent's assistant transcript lines */
function rawOf(reply: string, o: { model?: string; toolUses?: number; transcriptToolUse?: boolean; tokens?: number; wall?: number; noUsage?: boolean } = {}): string {
  const usage = `agentId: a1 (for resuming to continue this agent's work if needed) <usage>total_tokens: ${o.tokens ?? 1000}\ntool_uses: ${o.toolUses ?? 0}\nduration_ms: ${o.wall ?? 30_000}</usage>`;
  const lines = [JSON.stringify({ type: "assistant", message: { id: "m1", model: o.model ?? "claude-opus-5-5", content: [{ type: "text", text: reply }] } })];
  if (o.transcriptToolUse) lines.unshift(JSON.stringify({ type: "assistant", message: { id: "m0", model: o.model ?? "claude-opus-5-5", content: [{ type: "tool_use", name: "Read", input: {} }] } }));
  return JSON.stringify({ schema: "agentsmith-trial-raw/1", agent_tool_result: [{ type: "text", text: reply }, ...(o.noUsage ? [] : [{ type: "text", text: usage }])], transcript_assistant_lines: lines });
}

/** four cases: 1 FA clean, 2 FA clean, 3 real clean, 4 real uncertain; 5 refused by the builder */
function world(verdicts: Record<number, { verdict: string; cites?: number[]; reason?: string } | null>, runPatch: Record<number, Record<string, unknown>> = {}, rawPatch: Record<number, Parameters<typeof rawOf>[1]> = {}): Ch1World {
  const truth = (o: number) => (o <= 2 ? "false-alarm" : "real") as Ch1Case["truth"];
  const cases: Ch1Case[] = [1, 2, 3, 4, 5].map((o) => ({ id: `slither|mutation|e${o}|${o <= 2 ? "fixed" : "vulnerable"}`, engine: o === 2 ? "apex" : "slither", set: "mutation", version: o <= 2 ? "fixed" : "vulnerable", class: "reentrancy", truth: truth(o), order: o }));
  const inputs = new Map<number, Ch1Input>();
  for (const c of cases) {
    const build: Ch1Build = c.order === 5 ? { refused: "re-run outcome quiet differs from the Q-004 cell false-alarm" } : { refused: null, truth_stratum: c.order === 4 ? "uncertain" : "clean", leak: { flagged: c.order === 2 },
      line_map: RC.line_map, original: { lines: lineCount(ORIGINAL), function_spans: spansOf(ORIGINAL), contract_spans: contractSpans(ORIGINAL) }, finding_original: FINDING_ORIGINAL, rename: { map: {} } };
    const files: Record<string, string> = c.order === 5 ? { "build.json": JSON.stringify(build) } : { "Target.sol": TARGET, "finding.json": JSON.stringify(FINDING), "build.json": JSON.stringify(build) };
    inputs.set(c.order, { case: c, build, files, manifestFiles: Object.fromEntries(Object.entries(files).map(([f, t]) => [f, sha256(t)])) });
  }
  const runs = new Map<number, Ch1Run>();
  for (const [o, v] of Object.entries(verdicts)) {
    const c = cases[Number(o) - 1]!;
    runs.set(Number(o), { runJson: JSON.stringify({ case: c.id, launch: LAUNCH, template_sha256: CH1_TEMPLATE_SHA256, agent_definition_sha256: TRIAL_AGENT_SHA256, prompt_sha256: PROMPT_SHA, status: "completed", ...(runPatch[Number(o)] ?? {}) }),
      rawText: v === null ? rawOf("I cannot answer that.", rawPatch[Number(o)]) : rawOf(JSON.stringify({ reason: "the balance is debited before any external effect matters", cites: [5], ...v }), { tokens: 1000 * Number(o), ...rawPatch[Number(o)] }) });
  }
  return { cases, manifestSha256: MANIFEST_SHA, inputs, template: TEMPLATE, agentDef: AGENT, runs, strayRuns: [], pools: { false_alarm: { by_engine: { slither: 56 } }, real: { by_engine: { slither: 199 } } } };
}
const run = (w: Ch1World) => sentinelCh1(w, MANIFEST_SHA);
const ALL = { 1: { verdict: "refute" }, 2: { verdict: "keep" }, 3: { verdict: "refute" }, 4: { verdict: "refute" } };

describe("CH-1 Sentinel counts (C1, C2)", () => {
  it("the template and the agent definition on disk are the pinned ones", () => { expect(sha256(TEMPLATE)).toBe(CH1_TEMPLATE_SHA256); expect(sha256(AGENT)).toBe(TRIAL_AGENT_SHA256); });
  it("2x2, lift, harm, J with interval, after-precision and kept-real recall on the clean stratum; uncertain kept apart", () => {
    const r = run(world(ALL)); expect(r.failures).toEqual([]); expect(r.outcome).toBe("COMPUTED");
    const c = r.counts as { headline_clean: ReturnType<typeof twoByTwo>; truth_uncertain: { runs: number }; killed_real: { clean: string[]; uncertain: string[] }; refused_by_builder: number; clean_by_leak: Record<string, unknown>; clean_by_class: Record<string, unknown>; secondary_clean_without_apex: { summary: ReturnType<typeof twoByTwo> }; cost: { tool_calls: { total: number }; tokens: { total: number } } };
    expect(c.headline_clean.matrix).toEqual({ false_alarm_refuted: 1, false_alarm_kept: 1, real_refuted: 1, real_kept: 0 });
    expect(c.headline_clean.lift).toEqual(rate(1, 2)); expect(c.headline_clean.harm).toEqual(rate(1, 1));
    expect(c.headline_clean.youden_j.value).toBe(-0.5); expect(c.headline_clean.after_precision).toEqual(rate(0, 1)); expect(c.headline_clean.kept_real_recall).toEqual(rate(0, 1));
    expect(c.truth_uncertain.runs).toBe(1); expect(c.killed_real).toEqual({ clean: ["slither|mutation|e3|vulnerable"], uncertain: ["slither|mutation|e4|vulnerable"] });
    expect(c.refused_by_builder).toBe(1); expect(Object.keys(c.clean_by_leak)).toEqual(["flagged", "unflagged"]); expect(Object.keys(c.clean_by_class)).toEqual(["reentrancy"]);
    expect(c.secondary_clean_without_apex.summary.matrix).toEqual({ false_alarm_refuted: 1, false_alarm_kept: 0, real_refuted: 1, real_kept: 0 });
    expect(c.cost.tool_calls.total).toBe(0); expect(c.cost.tokens.total).toBe(10_000);
  });
  it("refute-all and keep-all both give J = 0", () => {
    const all = (v: "refute" | "keep") => twoByTwo([{ truth: "false-alarm", verdict: v }, { truth: "real", verdict: v }]).youden_j.value;
    expect(all("refute")).toBe(0); expect(all("keep")).toBe(0);
  });
  it("pool projection shows the real findings lost", () => {
    expect(poolProjection(rate(1, 2), rate(1, 10), 56, 199).estimate).toMatchObject({ real_findings_lost: 19.9, false_alarms_kept: 28 });
    expect(poolProjection(rate(0, 0), rate(0, 0), 1, 1).estimate).toBeNull();
  });
  it("a fenced reply is read; any other prose is not a verdict", () => {
    const fenced = world(ALL); fenced.runs.set(1, { ...fenced.runs.get(1)!, rawText: rawOf("```json\n{\"verdict\": \"refute\", \"reason\": \"r\", \"cites\": [5]}\n```") });
    expect(run(fenced).runs[0]!.verdict).toBe("refute");
    const prose = world(ALL); prose.runs.set(1, { ...prose.runs.get(1)!, rawText: rawOf("I think: {\"verdict\": \"refute\"}") });
    expect(run(prose).runs[0]).toMatchObject({ verdict: "keep", note: expect.stringMatching(/not a valid verdict/) });
  });
});

describe("CH-1 Sentinel validity floor", () => {
  const orig = { lineMap: RC.line_map, original: { lines: lineCount(ORIGINAL), function_spans: spansOf(ORIGINAL), contract_spans: contractSpans(ORIGINAL) }, finding: FINDING_ORIGINAL };
  it("a refute must cite a line inside the finding's function or lines, mapped through the line map to the original", () => {
    expect(TARGET.split("\n")[4]).toContain("msg.sender.call"); expect(RC.line_map[4]).toBe(6);
    expect(refuteValid({ reason: "r", cites: [5] }, TARGET, FINDING, orig)).toBeNull();
    expect(refuteValid({ reason: "r", cites: [8] }, TARGET, FINDING, orig)).toMatch(/inside/); // Target 8 = original 9, function other
    expect(refuteValid({ reason: "r", cites: [99] }, TARGET, FINDING, orig)).toMatch(/inside/);
    expect(refuteValid({ reason: "", cites: [5] }, TARGET, FINDING, orig)).toMatch(/reason/);
    expect(refuteValid({ reason: "x".repeat(601), cites: [5] }, TARGET, FINDING, orig)).toMatch(/600/);
    expect(refuteValid({ reason: "r", cites: [] }, TARGET, FINDING, orig)).toMatch(/cited/);
  });
  it("an invalid refute, a run past the cap, an error and a reply that is no verdict count as keep", () => {
    const r = run(world({ 1: { verdict: "refute", cites: [8] }, 2: { verdict: "refute" }, 3: { verdict: "refute" }, 4: null }, { 3: { status: "error" } }, { 2: { wall: 700_000 } }));
    expect(r.failures).toEqual([]); expect(r.runs.map((x) => x.verdict)).toEqual(["keep", "keep", "keep", "keep"]);
    expect((r.counts as { counted_as_keep: unknown[] }).counted_as_keep).toHaveLength(4);
  });
});

describe("CH-1 Sentinel FAIL", () => {
  const fails = (w: Ch1World, pinned = MANIFEST_SHA) => { const r = sentinelCh1(w, pinned); expect(r.outcome).toBe("FAIL"); return r.failures.join("\n"); };
  it("PASS when the results file matches; FAIL on any tampered count", () => {
    const counts = run(world(ALL)).counts;
    expect(run({ ...world(ALL), results: { counts } }).outcome).toBe("PASS");
    const bad = JSON.parse(JSON.stringify(counts)) as { headline_clean: { matrix: { false_alarm_refuted: number } } }; bad.headline_clean.matrix.false_alarm_refuted = 2;
    expect(fails({ ...world(ALL), results: { counts: bad } })).toMatch(/results counts differ.*false_alarm_refuted/);
  });
  it("an input manifest other than the pinned one", () => { expect(fails(world(ALL), sha256("other"))).toMatch(/input manifest sha256 .* is not the pinned/); });
  it("missing launch fields, a scheduled wake", () => {
    expect(fails(world(ALL, { 1: { launch: null } }))).toMatch(/case 1: run.json lacks launch/);
    expect(fails(world(ALL, { 2: { launch: { tsk_message_utc: "2026-12-05T10:00:00Z", from_scheduled_wake: true } } }))).toMatch(/case 2: run.json lacks launch/);
  });
  it("another template or agent sha, a prompt the template and inputs do not reproduce, a template or agent edited on disk", () => {
    expect(fails(world(ALL, { 1: { template_sha256: "0".repeat(64) } }))).toMatch(/template_sha256/);
    expect(fails(world(ALL, { 1: { agent_definition_sha256: "0".repeat(64) } }))).toMatch(/agent_definition_sha256/);
    expect(fails(world(ALL, { 1: { prompt_sha256: sha256("hand-written") } }))).toMatch(/prompt_sha256/);
    expect(fails({ ...world(ALL), template: `${TEMPLATE}\nextra` })).toMatch(/template sha256/);
    expect(fails({ ...world(ALL), agentDef: AGENT.replace("tools: []", "tools: Read") })).toMatch(/trial agent definition/);
  });
  it("the model comes from raw.json: another model, no model, or a raw.json that is missing", () => {
    expect(fails(world(ALL, {}, { 1: { model: "claude-haiku-5-5" } }))).toMatch(/claude-haiku-5-5 \(from raw.json\) is not Opus 5.5/);
    expect(fails(world(ALL, { 1: { model: "claude-opus-5-5" } }, { 1: { model: "claude-sonnet-5-5" } }))).toMatch(/case 1: model claude-sonnet-5-5/); // an orchestrator field is ignored
    const w = world(ALL); w.runs.set(1, { ...w.runs.get(1)!, rawText: null }); expect(fails(w)).toMatch(/case 1: raw.json: raw.json missing/);
  });
  it("isolation: a tool-use count that is missing or not exactly 0 is refused", () => {
    expect(fails(world(ALL, {}, { 1: { toolUses: 1 } }))).toMatch(/case 1: tool-use count 1/);
    expect(fails(world(ALL, {}, { 1: { transcriptToolUse: true } }))).toMatch(/case 1: tool-use count 0 \(usage\) \/ 1 \(transcript\)/);
    expect(fails(world(ALL, {}, { 1: { noUsage: true } }))).toMatch(/case 1: .*no usage block[\s\S]*tool-use count null/);
  });
  it("a run of a refused case, a run folder for no case, an input that no longer re-hashes", () => {
    expect(fails(world({ ...ALL, 5: { verdict: "keep" } }))).toMatch(/builder refused/);
    expect(fails({ ...world(ALL), strayRuns: ["notes"] })).toMatch(/run folder notes names no case/);
    const w9 = world(ALL); w9.runs.set(9, w9.runs.get(1)!); expect(fails(w9)).toMatch(/run folder 009 names no case/);
    const w = world(ALL); w.inputs.get(3)!.files["Target.sol"] = `${TARGET}// edited`; expect(fails(w)).toMatch(/case 3: Target.sol does not re-hash/);
  });
  it("a Target whose line map, spans or shown lines do not map onto the original file", () => {
    const w = world(ALL); w.inputs.get(1)!.build.line_map = RC.line_map.slice(1); expect(fails(w)).toMatch(/case 1: line map invalid/);
    const w2 = world(ALL); w2.inputs.get(1)!.build.finding_original = { ...FINDING_ORIGINAL, lines: [4, 5, 6, 7, 8, 9] }; expect(fails(w2)).toMatch(/case 1: the shown finding's lines/);
    const w3 = world(ALL); w3.inputs.get(1)!.build.original = { lines: lineCount(ORIGINAL), function_spans: spansOf(ORIGINAL).map((s) => ({ ...s, end: s.end + 1 })), contract_spans: contractSpans(ORIGINAL) }; expect(fails(w3)).toMatch(/case 1: function spans differ/);
  });
});
