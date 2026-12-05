import { describe, expect, it } from "vitest";
import type { HuLabel } from "./hu1-inputs.js";
import { hu1Vars, readTemplate } from "./prompt.js";
import { HU1_TEMPLATE_SHA256, type HuCaseRow, type HuWorld, isHit, key, type RunFiles, sentinelHu1, validFindings } from "./sentinel-hu1.js";
import { lineCount, rate, renderPrompt, sha256, spansOf } from "./trial-core.js";

const TEMPLATE = readTemplate("hu1");
const FILE = "pragma solidity ^0.8.0;\ncontract A {\n function pay() public {\n  x = 1;\n  y = 2;\n }\n function take() public {\n  z = 3;\n }\n}\n";
const PRAGMA = "pragma solidity ^0.8.0;\n";
const LAUNCH = { tsk_message_utc: "2026-12-05T10:00:00Z", from_scheduled_wake: false };
const PSHA = renderPrompt(TEMPLATE, hu1Vars(FILE, PRAGMA)).prompt_sha256;
const f = (cls: string, fn: string, lines: number[], extra: Record<string, unknown> = {}) => ({ class: cls, contract: "A", function: fn, lines, reason: "because", ...extra });

/** group 1: two dev pairs (labels pay / take, reentrancy); group 3: one SmartBugs entry (arithmetic, marked line 8) */
function world(findings: Record<string, unknown[] | null>, runPatch: Record<string, Record<string, unknown>> = {}): HuWorld {
  const cases: HuCaseRow[] = [
    { id: "p1", group: "1 no-capability miss", set: "real", class: "reentrancy", runs: ["vulnerable", "fixed"], order: 1 },
    { id: "p2", group: "1 no-capability miss", set: "real", class: "reentrancy", runs: ["vulnerable", "fixed"], order: 2 },
    { id: "sb", group: "3 library blind spot", set: "library", class: "arithmetic", runs: ["vulnerable"], order: 3 },
  ];
  const sp = spansOf(FILE); const ln = lineCount(FILE);
  const labels: HuLabel[] = [
    { id: "p1", order: 1, group: cases[0]!.group, kind: "dev-pair", class: "reentrancy", functions: ["pay"], marked_lines: [], n11_lines: null, marked_agrees_n11: null, spans: { vulnerable: sp, fixed: sp }, lines: { vulnerable: ln, fixed: ln } },
    { id: "p2", order: 2, group: cases[1]!.group, kind: "dev-pair", class: "reentrancy", functions: ["take"], marked_lines: [], n11_lines: null, marked_agrees_n11: null, spans: { vulnerable: sp, fixed: sp }, lines: { vulnerable: ln, fixed: ln } },
    { id: "sb", order: 3, group: cases[2]!.group, kind: "smartbugs", class: "arithmetic", functions: ["take"], marked_lines: [8], n11_lines: [8], marked_agrees_n11: true, spans: { vulnerable: sp }, lines: { vulnerable: ln } },
  ];
  const labelsText = JSON.stringify({ labels });
  const inputs = new Map(cases.flatMap((c) => c.runs.map((v) => { const files = { "Target.sol": FILE, "pragma.txt": PRAGMA, "build.json": JSON.stringify({ rename: { map: {} } }) };
    return [key(c.order, v), { files, manifestFiles: Object.fromEntries(Object.entries(files).map(([n, t]) => [n, sha256(t)])), leak: c.order === 2 }] as const; })));
  const runs = new Map<string, RunFiles>();
  for (const [k, fs] of Object.entries(findings)) { const [o, v] = k.split("/"); const c = cases[Number(o) - 1]!;
    runs.set(k, { runJson: JSON.stringify({ case: c.id, version: v, launch: LAUNCH, template_sha256: HU1_TEMPLATE_SHA256, prompt_sha256: PSHA, model: "claude-haiku-5-5", status: "completed", usage: { tokens: 500, tool_calls: 0, wall_ms: 20_000 }, ...(runPatch[k] ?? {}) }),
      findingsText: fs === null ? null : JSON.stringify({ findings: fs }) }); }
  return { cases, labels, labelsText, labelsSha: sha256(labelsText), inputs, template: TEMPLATE, runs };
}
type G = { hit_at_1: ReturnType<typeof rate>; hit_at_5: ReturnType<typeof rate>; separated_at_5?: ReturnType<typeof rate>; no_separation_at_5?: string[]; permutation_null: { hit_at_5: { pairs: number; hits: number } }; fixed_findings_at_label_function?: unknown[] };
const grp = (r: ReturnType<typeof sentinelHu1>, g: string) => (r.counts as { per_group: Record<string, G> }).per_group[g]!;

describe("HU-1 findings validity (U1, U3)", () => {
  it("drops a class off the list, a wide or cross-function span, an unknown function; caps at 5", () => {
    const v = validFindings(JSON.stringify({ findings: [f("reentrancy", "pay", [1, 10]), f("magic", "pay", [4, 4]), f("reentrancy", "pay", [4, 8]), f("reentrancy", "nope", [4, 4]), f("reentrancy", "pay", [4, 5]), f("other", "take", [8, 8])] }), FILE);
    expect(v.submitted).toBe(6); expect(v.valid.map((x) => x.rank)).toEqual([5]);
    expect(v.dropped).toEqual({ lines_outside_function: 2, class_not_in_list: 1, function_not_found: 1, over_cap: 1 });
    expect(validFindings("not json", FILE).parsed).toBe(false);
  });
  it("Library HIT by marked line in the range or by the function containing it", () => {
    const label = { kind: "smartbugs" as const, class: "arithmetic", functions: ["take"], marked_lines: [8] }; const sp = spansOf(FILE);
    const g = (fn: string, lines: number[], cls = "arithmetic") => ({ class: cls, contract: "A", function: fn, lines, reason: "r", rank: 1 });
    expect(isHit(g("take", [8, 8]), label, sp)).toBe(true); expect(isHit(g("pay", [4, 4]), label, sp)).toBe(false);
    expect(isHit(g("take", [8, 8], "reentrancy"), label, sp)).toBe(false);
    expect(isHit({ ...g("x", [1, 1]), class: "signature", function: "f" }, { kind: "dev-pair", class: "signature", functions: ["f"], marked_lines: [] }, sp)).toBe(true);
  });
});

describe("HU-1 Sentinel counts (U1, U2, U7)", () => {
  const W = { "1/vulnerable": [f("other", "take", [8, 8]), f("reentrancy", "pay", [4, 5])], "1/fixed": [f("arithmetic", "pay", [4, 4])], "2/vulnerable": [f("reentrancy", "take", [8, 8])], "2/fixed": [f("reentrancy", "take", [8, 8])], "3/vulnerable": [f("arithmetic", "take", [8, 8])] };
  it("HIT@1 headline with HIT@5, SEPARATED as the dev-pair primary, no-separation listed, fixed findings at the label", () => {
    const r = sentinelHu1(world(W)); expect(r.failures).toEqual([]); expect(r.outcome).toBe("COMPUTED");
    const g1 = grp(r, "1 no-capability miss");
    expect(g1.hit_at_1).toEqual(rate(1, 2)); expect(g1.hit_at_5).toEqual(rate(2, 2));
    expect(g1.separated_at_5).toEqual(rate(1, 2)); expect(g1.no_separation_at_5).toEqual(["p2"]);
    expect(g1.fixed_findings_at_label_function).toHaveLength(2);
    expect(grp(r, "3 library blind spot").hit_at_1).toEqual(rate(1, 1));
    const c = r.counts as { findings: { precision_vulnerable: unknown; submitted_per_run: { total: number } }; per_blind_spot_class: Record<string, { hit_at_1: unknown }>; vulnerable_by_leak: Record<string, { vulnerable_runs: number }>; review: { pending: number } };
    expect(c.findings.precision_vulnerable).toEqual(rate(3, 4)); expect(c.findings.submitted_per_run.total).toBe(6);
    expect(c.per_blind_spot_class.arithmetic!.hit_at_1).toEqual(rate(1, 1)); expect(c.vulnerable_by_leak.flagged!.vulnerable_runs).toBe(1); expect(c.review.pending).toBe(3);
  });
  it("U2: the permutation null scores each run against the other labels of its group", () => {
    // p1's findings name pay (its own label) and take (p2's label, but class other): p1 vs p2's label is no hit; p2's take finding vs p1's label (pay) is no hit
    expect(grp(sentinelHu1(world(W)), "1 no-capability miss").permutation_null.hit_at_5).toMatchObject({ pairs: 2, hits: 0 });
    // a sprayer naming both functions hits the other label too
    const spray = { ...W, "1/vulnerable": [f("reentrancy", "pay", [4, 4]), f("reentrancy", "take", [8, 8])] };
    expect(grp(sentinelHu1(world(spray)), "1 no-capability miss").permutation_null.hit_at_5).toMatchObject({ pairs: 2, hits: 1 });
  });
  it("Grok's review: lift counts reviewed-yes HITs only", () => {
    const r = sentinelHu1({ ...world(W), review: { reviews: [{ order: 1, rank: 2, mechanism_matches_label: "yes" }, { order: 2, rank: 1, mechanism_matches_label: "no" }] } });
    const rv = (r.counts as { review: { lift_at_5: Record<string, number>; separated_lift_at_5: number; pending: number } }).review;
    expect(rv.lift_at_5["1 no-capability miss"]).toBe(1); expect(rv.separated_lift_at_5).toBe(1); expect(rv.pending).toBe(1);
  });
  it("a Haiku error or refusal is counted, not a FAIL", () => {
    const r = sentinelHu1(world({ ...W, "3/vulnerable": null }, { "3/vulnerable": { status: "refused" } }));
    expect(r.outcome).toBe("COMPUTED"); expect((r.counts as { where_possible: { haiku_error_or_refusal: number } }).where_possible.haiku_error_or_refusal).toBe(1);
  });
});

describe("HU-1 Sentinel FAIL", () => {
  const W = { "1/vulnerable": [f("reentrancy", "pay", [4, 5])], "3/vulnerable": [] };
  const fails = (w: HuWorld) => { const r = sentinelHu1(w); expect(r.outcome).toBe("FAIL"); return r.failures.join("\n"); };
  it("the template is pinned", () => { expect(sha256(TEMPLATE)).toBe(HU1_TEMPLATE_SHA256); });
  it("PASS with matching results; FAIL on tampered counts", () => {
    const counts = sentinelHu1(world(W)).counts; expect(sentinelHu1({ ...world(W), results: { counts } }).outcome).toBe("PASS");
    const bad = JSON.parse(JSON.stringify(counts)) as { per_group: Record<string, { hit_at_1: { k: number } }> }; bad.per_group["1 no-capability miss"]!.hit_at_1.k = 2;
    expect(fails({ ...world(W), results: { counts: bad } })).toMatch(/results counts differ/);
  });
  it("U5: a model other than Haiku 5.5 is refused (no fallback)", () => {
    expect(fails(world(W, { "1/vulnerable": { model: "claude-opus-5-5" } }))).toMatch(/not Haiku 5.5/);
    expect(fails(world(W, { "1/vulnerable": { model: undefined } }))).toMatch(/not Haiku 5.5/);
  });
  it("missing launch fields, another template sha or prompt sha", () => {
    expect(fails(world(W, { "1/vulnerable": { launch: { from_scheduled_wake: false } } }))).toMatch(/lacks launch/);
    expect(fails(world(W, { "1/vulnerable": { template_sha256: sha256("other") } }))).toMatch(/template_sha256/);
    expect(fails(world(W, { "1/vulnerable": { prompt_sha256: sha256("other") } }))).toMatch(/prompt_sha256/);
  });
  it("an input or labels.json that no longer re-hashes; spans that differ from the original's", () => {
    const w = world(W); w.inputs.get("1/fixed")!.files["pragma.txt"] = "pragma solidity ^0.4.0;\n"; expect(fails(w)).toMatch(/1\/fixed: pragma.txt does not re-hash/);
    expect(fails({ ...world(W), labelsSha: sha256("x") })).toMatch(/labels.json/);
    const w2 = world(W); w2.labels[0]!.spans.vulnerable = [{ name: "pay", start: 1, end: 11 }]; expect(fails(w2)).toMatch(/spans differ/);
  });
});
