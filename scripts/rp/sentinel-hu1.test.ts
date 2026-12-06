import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { HuLabel } from "./hu1-inputs.js";
import { hu1Vars, readTemplate } from "./prompt.js";
import { HU1_TEMPLATE_SHA256, type HuCaseRow, type HuWorld, isHit, key, type RunFiles, sentinelHu1, TRIAL_AGENT_SHA256, validFindings } from "./sentinel-hu1.js";
import { applyRename, contractSpans, lineCount, rate, removeComments, renderPrompt, sha256, spansOf, TRIAL_AGENT_PATH } from "./trial-core.js";

const REPO = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
const AGENT = readFileSync(join(REPO, TRIAL_AGENT_PATH), "utf8");
const TEMPLATE = readTemplate("hu1");
/** the original: a comment line (3) the Target drops, so Target line t is original line t + 1 from line 3 on */
const ORIG = "pragma solidity ^0.8.0;\ncontract A {\n // <yes> <report> ARITHMETIC\n function pay() public {\n  x = 1;\n  y = 2;\n }\n function take() public {\n  z = 3;\n }\n}\n";
const RC = removeComments(ORIG); const FILE = RC.text;
const PRAGMA = "pragma solidity ^0.8.0;\n";
const LAUNCH = { tsk_message_utc: "2026-12-05T10:00:00Z", from_scheduled_wake: false };
const PSHA = renderPrompt(TEMPLATE, hu1Vars(FILE, PRAGMA)).prompt_sha256;
const MANIFEST_SHA = sha256("manifest");
/** findings cite Target lines: pay is Target 3-6 (x = 1 at 4), take is Target 7-9 (z = 3 at 8) */
const f = (cls: string, fn: string, lines: number[], extra: Record<string, unknown> = {}) => ({ class: cls, contract: "A", function: fn, lines, reason: "because", ...extra });

function rawOf(reply: string, o: { model?: string; toolUses?: number; wall?: number } = {}): string {
  const usage = `agentId: a1 (for resuming to continue this agent's work if needed) <usage>total_tokens: 500\ntool_uses: ${o.toolUses ?? 0}\nduration_ms: ${o.wall ?? 20_000}</usage>`;
  return JSON.stringify({ schema: "agentsmith-trial-raw/1", agent_tool_result: [{ type: "text", text: reply }, { type: "text", text: usage }],
    transcript_assistant_lines: [JSON.stringify({ type: "assistant", message: { id: "m1", model: o.model ?? "claude-haiku-5-5", content: [{ type: "text", text: reply }] } })] });
}

/** group 1: two dev pairs (labels A.pay / A.take, reentrancy); group 3: one SmartBugs entry (arithmetic, marked original line 9) */
function world(findings: Record<string, unknown[] | null>, runPatch: Record<string, Record<string, unknown>> = {}, rawPatch: Record<string, Parameters<typeof rawOf>[1]> = {}): HuWorld {
  const cases: HuCaseRow[] = [
    { id: "p1", group: "1 no-capability miss", set: "real", class: "reentrancy", runs: ["vulnerable", "fixed"], order: 1 },
    { id: "p2", group: "1 no-capability miss", set: "real", class: "reentrancy", runs: ["vulnerable", "fixed"], order: 2 },
    { id: "sb", group: "3 library blind spot", set: "library", class: "arithmetic", runs: ["vulnerable"], order: 3 },
  ];
  const sp = spansOf(ORIG); const cs = contractSpans(ORIG); const ln = lineCount(ORIG);
  const both = <T>(x: T) => ({ vulnerable: x, fixed: x });
  const labels: HuLabel[] = [
    { id: "p1", order: 1, group: cases[0]!.group, kind: "dev-pair", class: "reentrancy", functions: ["pay"], qualified: ["A.pay"], marked_lines: [], n11_lines: null, marked_agrees_n11: null, spans: both(sp), contract_spans: both(cs), lines: both(ln) },
    { id: "p2", order: 2, group: cases[1]!.group, kind: "dev-pair", class: "reentrancy", functions: ["take"], qualified: ["A.take"], marked_lines: [], n11_lines: null, marked_agrees_n11: null, spans: both(sp), contract_spans: both(cs), lines: both(ln) },
    { id: "sb", order: 3, group: cases[2]!.group, kind: "smartbugs", class: "arithmetic", functions: ["take"], qualified: ["A.take"], marked_lines: [9], n11_lines: [9], marked_agrees_n11: true, spans: { vulnerable: sp }, contract_spans: { vulnerable: cs }, lines: { vulnerable: ln } },
  ];
  const labelsText = JSON.stringify({ labels });
  const inputs = new Map(cases.flatMap((c) => c.runs.map((v) => { const files = { "Target.sol": FILE, "pragma.txt": PRAGMA, "build.json": JSON.stringify({ rename: { map: {} }, line_map: RC.line_map }) };
    return [key(c.order, v), { files, manifestFiles: Object.fromEntries(Object.entries(files).map(([n, t]) => [n, sha256(t)])), leak: c.order === 2 }] as const; })));
  const runs = new Map<string, RunFiles>();
  for (const [k, fs] of Object.entries(findings)) { const [o, v] = k.split("/"); const c = cases[Number(o) - 1]!;
    runs.set(k, { runJson: JSON.stringify({ case: c.id, version: v, launch: LAUNCH, template_sha256: HU1_TEMPLATE_SHA256, agent_definition_sha256: TRIAL_AGENT_SHA256, prompt_sha256: PSHA, status: "completed", ...(runPatch[k] ?? {}) }),
      rawText: rawOf(fs === null ? "I will not do that." : JSON.stringify({ findings: fs }), rawPatch[k]) }); }
  return { cases, labels, labelsText, labelsSha: sha256(labelsText), manifestSha256: MANIFEST_SHA, inputs, template: TEMPLATE, agentDef: AGENT, runs, strayRuns: [] };
}
const run = (w: HuWorld) => sentinelHu1(w, MANIFEST_SHA);
type WF = { runs_scored: number; hit_at_1: number | null; hit_at_5: number | null };
type G = { headline: string; hit_at_1: ReturnType<typeof rate>; hit_at_5: ReturnType<typeof rate>; separated_at_1?: ReturnType<typeof rate>; separated_at_5?: ReturnType<typeof rate>; no_separation_at_5?: string[]; permutation_null: { hit_at_5: { pairs: number; hits: number } }; within_file_null: WF; fixed_findings_at_label_function?: unknown[]; lift: Record<string, number> };
const grp = (r: ReturnType<typeof sentinelHu1>, g: string) => (r.counts as { per_group: Record<string, G> }).per_group[g]!;

describe("HU-1 findings validity (U1, U3)", () => {
  it("drops a class off the list, a wide or cross-function span, an unknown function; caps at 5", () => {
    const v = validFindings({ findings: [f("reentrancy", "pay", [1, 9]), f("magic", "pay", [4, 4]), f("reentrancy", "pay", [4, 8]), f("reentrancy", "nope", [4, 4]), f("reentrancy", "pay", [4, 5]), f("other", "take", [8, 8])] }, FILE);
    expect(v.submitted).toBe(6); expect(v.valid.map((x) => x.rank)).toEqual([5]);
    expect(v.dropped).toEqual({ lines_outside_function: 2, class_not_in_list: 1, function_not_found: 1, over_cap: 1 });
    expect(validFindings("not json", FILE).parsed).toBe(false);
  });
  it("Library HIT by marked line in the range or by the function containing it, in the contract enclosing it", () => {
    const label = { kind: "smartbugs" as const, class: "arithmetic", functions: ["take"], marked_lines: [9] }; const sp = spansOf(ORIG); const cs = contractSpans(ORIG);
    const g = (fn: string, lines: number[], cls = "arithmetic", contract = "A") => ({ class: cls, contract, function: fn, lines, reason: "r", rank: 1 });
    expect(isHit(g("take", [9, 9]), label, sp, cs)).toBe(true); expect(isHit(g("pay", [5, 5]), label, sp, cs)).toBe(false);
    expect(isHit(g("take", [9, 9], "reentrancy"), label, sp, cs)).toBe(false);
    expect(isHit(g("take", [9, 9], "arithmetic", "B"), label, sp, cs)).toBe(false);
    const dev = { kind: "dev-pair" as const, class: "signature", functions: ["f"], qualified: ["A.f"], marked_lines: [] };
    expect(isHit({ ...g("f", [1, 1]), class: "signature" }, dev, sp, cs)).toBe(true);
    expect(isHit({ ...g("f", [1, 1], "signature", "B") }, dev, sp, cs)).toBe(false);
  });
});

describe("HU-1 Sentinel counts (U1, U2, U7)", () => {
  const W = { "1/vulnerable": [f("other", "take", [8, 8]), f("reentrancy", "pay", [4, 5])], "1/fixed": [f("arithmetic", "pay", [4, 4])], "2/vulnerable": [f("reentrancy", "take", [8, 8])], "2/fixed": [f("reentrancy", "take", [8, 8])], "3/vulnerable": [f("arithmetic", "take", [8, 8])] };
  it("SEPARATED@1 headlines the dev groups, HIT@1 group 3; no-separation listed; fixed findings at the label", () => {
    const r = run(world(W)); expect(r.failures).toEqual([]); expect(r.outcome).toBe("COMPUTED");
    const g1 = grp(r, "1 no-capability miss");
    expect(g1.headline).toMatch(/^separated_at_1/); expect(grp(r, "3 library blind spot").headline).toMatch(/^hit_at_1/);
    expect(g1.hit_at_1).toEqual(rate(1, 2)); expect(g1.hit_at_5).toEqual(rate(2, 2));
    expect(g1.separated_at_1).toEqual(rate(0, 2)); expect(g1.separated_at_5).toEqual(rate(1, 2)); expect(g1.no_separation_at_5).toEqual(["p2"]);
    expect(g1.fixed_findings_at_label_function).toHaveLength(2);
    expect(grp(r, "3 library blind spot").hit_at_1).toEqual(rate(1, 1));
    const c = r.counts as { findings: { precision_vulnerable: unknown; submitted_per_run: { total: number } }; per_blind_spot_class: Record<string, { hit_at_1: unknown; permutation_null: unknown; within_file_null: WF }>; vulnerable_by_leak: Record<string, { vulnerable_runs: number }>; review: { pending: number } };
    expect(c.findings.precision_vulnerable).toEqual(rate(3, 4)); expect(c.findings.submitted_per_run.total).toBe(6);
    expect(c.per_blind_spot_class.arithmetic!.hit_at_1).toEqual(rate(1, 1)); expect(c.per_blind_spot_class.arithmetic!.within_file_null.runs_scored).toBe(1);
    expect(c.vulnerable_by_leak.flagged!.vulnerable_runs).toBe(1); expect(c.review.pending).toBe(3);
  });
  it("Target lines are taken to the original through the line map", () => {
    // Target 8 is original 9, the marked line; a finding citing Target 8 in take hits, one citing Target 4 in pay does not
    expect(RC.line_map[7]).toBe(9);
    expect(grp(run(world({ "3/vulnerable": [f("arithmetic", "take", [8, 8])] })), "3 library blind spot").hit_at_1).toEqual(rate(1, 1));
    expect(grp(run(world({ "3/vulnerable": [f("arithmetic", "pay", [4, 4])] })), "3 library blind spot").hit_at_1).toEqual(rate(0, 1));
  });
  it("U2: the permutation null scores each run against the other labels of its group", () => {
    expect(grp(run(world(W)), "1 no-capability miss").permutation_null.hit_at_5).toMatchObject({ pairs: 2, hits: 0 });
    const spray = { ...W, "1/vulnerable": [f("reentrancy", "pay", [4, 4]), f("reentrancy", "take", [8, 8])] };
    expect(grp(run(world(spray)), "1 no-capability miss").permutation_null.hit_at_5).toMatchObject({ pairs: 2, hits: 1 });
  });
  it("within-file null: the label class kept, the label moved to each other function of the file", () => {
    // p1 (label A.pay) has one other function, A.take; p2 (label A.take) has A.pay. W: p1 names take only with class other; p2 names take only
    expect(grp(run(world(W)), "1 no-capability miss").within_file_null).toMatchObject({ runs_scored: 2, hit_at_1: 0, hit_at_5: 0 });
    const spray = { ...W, "1/vulnerable": [f("reentrancy", "pay", [4, 4]), f("reentrancy", "take", [8, 8])] };
    expect(grp(run(world(spray)), "1 no-capability miss").within_file_null).toMatchObject({ runs_scored: 2, hit_at_1: 0, hit_at_5: 0.5 });
  });
  it("Grok's review: lift counts reviewed-yes HITs only, per group at 1 and 5, separated for the dev groups", () => {
    const r = run({ ...world(W), review: { reviews: [{ order: 1, rank: 2, mechanism_matches_label: "yes" }, { order: 2, rank: 1, mechanism_matches_label: "no" }] } });
    const rv = (r.counts as { review: { lift_at_5: Record<string, number>; separated_lift_at_5: number; pending: number } }).review;
    expect(rv.lift_at_5["1 no-capability miss"]).toBe(1); expect(rv.separated_lift_at_5).toBe(1); expect(rv.pending).toBe(1);
    expect(grp(r, "1 no-capability miss").lift).toEqual({ at_1: 0, at_5: 1, separated_at_1: 0, separated_at_5: 1 });
  });
  it("a renamed file: the label's names are taken through the rename map", () => {
    const w = world({ "3/vulnerable": [f("arithmetic", "fn1", [8, 8], { contract: "Contract1" })] });
    const map = { A: "Contract1", take: "fn1" }; const t = applyRename(FILE, map); const files = { "Target.sol": t, "pragma.txt": PRAGMA, "build.json": JSON.stringify({ rename: { map }, line_map: RC.line_map }) };
    w.inputs.set("3/vulnerable", { files, manifestFiles: Object.fromEntries(Object.entries(files).map(([n, x]) => [n, sha256(x)])), leak: false });
    w.runs.set("3/vulnerable", { ...w.runs.get("3/vulnerable")!, runJson: JSON.stringify({ ...JSON.parse(w.runs.get("3/vulnerable")!.runJson!), prompt_sha256: renderPrompt(TEMPLATE, hu1Vars(t, PRAGMA)).prompt_sha256 }) });
    const r = run(w); expect(r.failures).toEqual([]); expect(grp(r, "3 library blind spot").hit_at_1).toEqual(rate(1, 1));
    // the original names, which the hunter was not shown, do not hit
    w.runs.set("3/vulnerable", { ...w.runs.get("3/vulnerable")!, rawText: rawOf(JSON.stringify({ findings: [f("arithmetic", "take", [8, 8])] })) });
    expect(grp(run(w), "3 library blind spot").hit_at_1).toEqual(rate(0, 1));
  });
  it("a Haiku error or refusal is counted, not a FAIL; a run past the cap has no findings", () => {
    const r = run(world({ ...W, "3/vulnerable": null }, { "3/vulnerable": { status: "refused" } }));
    expect(r.outcome).toBe("COMPUTED"); expect((r.counts as { where_possible: { haiku_error_or_refusal: number } }).where_possible.haiku_error_or_refusal).toBe(1);
    const p = run(world(W, {}, { "3/vulnerable": { wall: 700_000 } })); expect(grp(p, "3 library blind spot").hit_at_1).toEqual(rate(0, 1));
    expect((p.counts as { status: Record<string, number> }).status.past_cap).toBe(1);
  });
});

describe("HU-1 Sentinel FAIL", () => {
  const W = { "1/vulnerable": [f("reentrancy", "pay", [4, 5])], "3/vulnerable": [] };
  const fails = (w: HuWorld, pinned = MANIFEST_SHA) => { const r = sentinelHu1(w, pinned); expect(r.outcome).toBe("FAIL"); return r.failures.join("\n"); };
  it("the template and the agent definition are pinned", () => { expect(sha256(TEMPLATE)).toBe(HU1_TEMPLATE_SHA256); expect(sha256(AGENT)).toBe(TRIAL_AGENT_SHA256); });
  it("PASS with matching results; FAIL on tampered counts", () => {
    const counts = run(world(W)).counts; expect(run({ ...world(W), results: { counts } }).outcome).toBe("PASS");
    const bad = JSON.parse(JSON.stringify(counts)) as { per_group: Record<string, { hit_at_1: { k: number } }> }; bad.per_group["1 no-capability miss"]!.hit_at_1.k = 2;
    expect(fails({ ...world(W), results: { counts: bad } })).toMatch(/results counts differ/);
  });
  it("an input manifest other than the pinned one", () => { expect(fails(world(W), sha256("x"))).toMatch(/input manifest sha256/); });
  it("U5: a model other than Haiku 5.5 is refused (no fallback); the model comes from raw.json", () => {
    expect(fails(world(W, {}, { "1/vulnerable": { model: "claude-opus-5-5" } }))).toMatch(/claude-opus-5-5 \(from raw.json\) is not Haiku 5.5/);
    expect(fails(world(W, { "1/vulnerable": { model: "claude-haiku-5-5" } }, { "1/vulnerable": { model: "claude-sonnet-5-5" } }))).toMatch(/not Haiku 5.5/);
  });
  it("isolation: a tool use is refused", () => { expect(fails(world(W, {}, { "1/vulnerable": { toolUses: 2 } }))).toMatch(/1\/vulnerable: tool-use count 2/); });
  it("missing launch fields, another template, agent or prompt sha", () => {
    expect(fails(world(W, { "1/vulnerable": { launch: { from_scheduled_wake: false } } }))).toMatch(/lacks launch/);
    expect(fails(world(W, { "1/vulnerable": { template_sha256: sha256("other") } }))).toMatch(/template_sha256/);
    expect(fails(world(W, { "1/vulnerable": { agent_definition_sha256: sha256("other") } }))).toMatch(/agent_definition_sha256/);
    expect(fails(world(W, { "1/vulnerable": { prompt_sha256: sha256("other") } }))).toMatch(/prompt_sha256/);
  });
  it("run folders for no case or version of the list", () => {
    const w = world(W); w.runs.set("3/fixed", w.runs.get("3/vulnerable")!); expect(fails(w)).toMatch(/run folder 3\/fixed names no case or version/);
    expect(fails({ ...world(W), strayRuns: ["tmp"] })).toMatch(/run folder tmp/);
  });
  it("an input or labels.json that no longer re-hashes; spans or a line map that do not map onto the original's", () => {
    const w = world(W); w.inputs.get("1/fixed")!.files["pragma.txt"] = "pragma solidity ^0.4.0;\n"; expect(fails(w)).toMatch(/1\/fixed: pragma.txt does not re-hash/);
    expect(fails({ ...world(W), labelsSha: sha256("x") })).toMatch(/labels.json/);
    const w2 = world(W); w2.labels[0]!.spans.vulnerable = [{ name: "pay", start: 1, end: 11 }]; expect(fails(w2)).toMatch(/function spans differ/);
    const w3 = world(W); w3.labels[0]!.contract_spans.vulnerable = [{ kind: "contract", name: "A", start: 2, end: 10 }]; expect(fails(w3)).toMatch(/contract spans differ/);
    const w4 = world(W); w4.labels[0]!.lines.vulnerable = 5; expect(fails(w4)).toMatch(/line map is invalid/);
  });
});
