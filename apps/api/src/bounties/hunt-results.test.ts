import { describe, expect, it } from "vitest";
import { assertNoLiveClaims, buildResults, huntResultsBody, lossLedger, NIGHTS_SHOWN, normLists, scorecard, submitHuntResults, type MissItem, type ResultRun } from "./hunt-results.js";

// Hunt results (0057), without a database: the body contract of the claude participant route (including the live-claims safety rule)
// and the read model of GET /v1/hunts/results. Auth, the upsert, the fixed fields, the daily limit, the route and the rollback are in
// integration/hunt-results.integration.test.ts.
const L = (count: number, matched: number | null = null, payout_usd: number | null = null) => ({ count, matched, payout_usd });
const lists = { CERTAIN: L(1), PROBABLE: L(3), LEADS: L(9) };
const body = (over: Record<string, unknown> = {}) => ({ run_key: "2026-12-09.panoptic", target: "SYNTHETIC Panoptic", platform: "Code4rena", mode: "practice", kind: "past",
  sealed_at: "2026-12-09T03:41:00Z", graded_at: "2026-12-09T03:52:00Z", unseen: false, grade_due: null, judged_total: 11, caught_total: 4, claims_total: 13, harm_stated: 10,
  lists: { CERTAIN: L(1, 1, 4100), PROBABLE: L(3, 1, 2300), LEADS: L(9, 2) }, tokens: 4_200_000, minutes: 378,
  arms: [{ candidate_id: "judge-reasons", label: "Judge reasons", info_only: true, lists: { CERTAIN: L(2, 2), PROBABLE: L(3, 1), LEADS: L(8) }, tokens: 4_000_000 }],
  claims: [{ id: "c1", title: "Last withdrawer is short-paid", list: "CERTAIN", proof_replays: true, harm_text: "1,240 USDC on 50,000", matched: "H-02", payout_usd: 4100, note: null }],
  rule_queue: [{ id: "judge-reasons", label: "Judge reasons", status: "testing", position: null }, { id: "no-hints", label: "No hints", status: "needs_owner" }], ...over });

describe("the submission contract", () => {
  it("accepts the documented body; everything optional may be left out", () => {
    expect(huntResultsBody.parse(body()).lists.CERTAIN).toEqual({ count: 1, matched: 1, payout_usd: 4100 });
    const minimal = huntResultsBody.parse({ run_key: "r-1", target: "T", platform: "P", mode: "live", kind: "live", sealed_at: "2026-12-09T03:41:00+01:00", unseen: true, claims_total: 0,
      lists: { CERTAIN: { count: 0 }, PROBABLE: { count: 0 }, LEADS: { count: 0 } } });
    expect([minimal.graded_at, minimal.arms, minimal.claims, minimal.rule_queue]).toEqual([undefined, undefined, undefined, undefined]);
    for (const kind of ["past", "shadow", "holdout", "hack_replay", "live"]) expect(() => huntResultsBody.parse(body({ kind }))).not.toThrow();
    for (const grade_due of ["2027-02-14", "2027-02-14T12:00:00Z", null]) expect(() => huntResultsBody.parse(body({ grade_due }))).not.toThrow();
    expect(() => huntResultsBody.parse(body({ arms: Array.from({ length: 12 }, (_, i) => ({ candidate_id: `a${i}`, label: `A${i}`, info_only: false, lists })) }))).not.toThrow();
    expect(() => huntResultsBody.parse(body({ claims: [], mode: "live", kind: "live" }))).not.toThrow();
  });
  const M = (stage: string, bugs = 1, over: Record<string, unknown> = {}) => ({ stage, label: `SYNTHETIC ${stage}`, bugs, highs: 0, payout_usd: 100 * bugs, ...over });
  it("accepts a miss breakdown (one row per stage, up to seven) and a coverage line; both may be left out", () => {
    const all = ["stone_unturned", "examined_not_suspected", "suspected_dropped", "claimed_not_proven", "proven_judged_out", "caught", "false_in_list"].map((x) => M(x));
    expect(huntResultsBody.parse(body({ miss_breakdown: all, coverage: { stones: 120, turned: 97, unturned_value: 3 } })).miss_breakdown).toHaveLength(7);
    expect(() => huntResultsBody.parse(body({ miss_breakdown: [], coverage: { stones: 0, turned: 0, unturned_value: 0 } }))).not.toThrow();
    const b = huntResultsBody.parse(body()); expect([b.miss_breakdown, b.coverage]).toEqual([undefined, undefined]);
  });
  for (const [what, over] of [
    ["an unknown miss stage", { miss_breakdown: [M("forgot")] }], ["a stage twice", { miss_breakdown: [M("caught"), M("caught")] }], ["a miss label over 60", { miss_breakdown: [M("caught", 1, { label: "x".repeat(61) })] }],
    ["a two-line miss label", { miss_breakdown: [M("caught", 1, { label: "a\nb" })] }], ["negative bugs", { miss_breakdown: [M("caught", -1)] }], ["fractional highs", { miss_breakdown: [M("caught", 1, { highs: 0.5 })] }],
    ["a negative miss payout", { miss_breakdown: [M("caught", 1, { payout_usd: -1 })] }], ["a miss row without payout", { miss_breakdown: [{ stage: "caught", label: "C", bugs: 1, highs: 0 }] }],
    ["an unknown key in a miss row", { miss_breakdown: [M("caught", 1, { extra: 1 })] }],
    ["more functions turned than exist", { coverage: { stones: 3, turned: 4, unturned_value: 0 } }], ["coverage without unturned_value", { coverage: { stones: 3, turned: 2 } }],
    ["an unknown key in coverage", { coverage: { stones: 3, turned: 2, unturned_value: 0, extra: 1 } }], ["negative coverage", { coverage: { stones: 3, turned: 2, unturned_value: -1 } }],
  ] as const) it(`refuses ${what}`, () => { expect(() => huntResultsBody.parse(body(over as Record<string, unknown>))).toThrow(); });
  const claim = (over: Record<string, unknown>) => ({ claims: [{ id: "c", title: "t", list: "LEADS", proof_replays: false, ...over }] });
  for (const [what, over] of [
    ["an unknown field", { extra: 1 }], ["created_by in the body", { created_by: "claude" }], ["an upper-case run key", { run_key: "Run-1" }], ["a two-character run key", { run_key: "ab" }],
    ["an empty target", { target: " " }], ["a target over 120", { target: "x".repeat(121) }], ["a platform over 40", { platform: "x".repeat(41) }], ["another mode", { mode: "shadow" }],
    ["another kind", { kind: "future" }], ["a seal time without a zone", { sealed_at: "2026-12-09T03:41:00" }], ["a grade before the seal", { graded_at: "2026-12-09T03:40:00Z" }],
    ["unseen as text", { unseen: "yes" }], ["a grade-due that is not a date", { grade_due: "soon" }], ["a negative total", { judged_total: -1 }], ["a fractional total", { claims_total: 1.5 }],
    ["claims_total left out", { claims_total: undefined }], ["a list left out", { lists: { CERTAIN: L(1), PROBABLE: L(1) } }], ["an unknown list", { lists: { ...lists, MAYBE: L(1) } }],
    ["matched above count", { lists: { ...lists, CERTAIN: L(1, 2) } }], ["a negative payout", { lists: { ...lists, CERTAIN: L(1, 1, -5) } }], ["an unknown key in a list", { lists: { ...lists, LEADS: { count: 1, extra: 1 } } }],
    ["thirteen arms", { arms: Array.from({ length: 13 }, (_, i) => ({ candidate_id: `a${i}`, label: `A${i}`, info_only: false, lists })) }],
    ["an arm without info_only", { arms: [{ candidate_id: "a", label: "A", lists }] }],
    ["81 claims", { claims: Array.from({ length: 81 }, (_, i) => ({ id: `c${i}`, title: "t", list: "LEADS", proof_replays: false })) }],
    ["a two-line claim title", claim({ title: "a\nb" })], ["a claim title over 160", claim({ title: "x".repeat(161) })], ["a claim in another list", claim({ list: "MAYBE" })],
    ["harm text over 200", claim({ harm_text: "x".repeat(201) })], ["a match over 40", claim({ matched: "x".repeat(41) })], ["a note over 200", claim({ note: "x".repeat(201) })],
    ["a claim without proof_replays", { claims: [{ id: "c", title: "t", list: "LEADS" }] }],
    ["21 rule changes", { rule_queue: Array.from({ length: 21 }, (_, i) => ({ id: `r${i}`, label: "R", status: "waiting" })) }], ["another rule status", { rule_queue: [{ id: "r", label: "R", status: "adopted" }] }],
  ] as const) it(`refuses ${what}`, () => { expect(() => huntResultsBody.parse(body(over as Record<string, unknown>))).toThrow(); });

  it("SAFETY: a live run with claims is refused (live claims belong only in the hunt report); a live run without claims is fine", () => {
    const live = huntResultsBody.parse(body({ mode: "live", kind: "live" }));
    expect(() => assertNoLiveClaims(live)).toThrow(expect.objectContaining({ code: "live_claims_not_allowed", status: 400 }));
    expect(() => assertNoLiveClaims({ mode: "live", claims: [] })).not.toThrow();
    expect(() => assertNoLiveClaims({ mode: "live", claims: undefined })).not.toThrow();
    expect(() => assertNoLiveClaims({ mode: "practice", claims: live.claims })).not.toThrow();
  });
  it("only claude posts, and a live run with claims is refused, both before the database is touched", async () => {
    const pool = { connect: () => { throw new Error("must not connect"); } } as never;
    await expect(submitHuntResults(pool, { participant: "grok", tokenId: "t" }, huntResultsBody.parse(body()))).rejects.toMatchObject({ code: "participant_not_allowed", status: 403 });
    await expect(submitHuntResults(pool, { participant: "claude", tokenId: "t" }, huntResultsBody.parse(body({ mode: "live", kind: "live" })))).rejects.toMatchObject({ code: "live_claims_not_allowed", status: 400 });
  });
});

describe("the results read model", () => {
  let seq = 0;
  const row = (key: string, sealed: string, over: Partial<ResultRun> = {}): ResultRun & { id: number } => ({ id: ++seq, run_key: key, target: `SYNTHETIC ${key}`, platform: "Sherlock", mode: "practice", kind: "past",
    sealed_at: sealed, graded_at: null, unseen: false, grade_due: null, judged_total: null, caught_total: null, claims_total: 0, harm_stated: null, lists: normLists(lists), tokens: null, minutes: null,
    arms: [], claims: [], rule_queue: null, miss_breakdown: null, coverage: null, posts: 1, updated_at: sealed, ...over });
  it("the scorecard counts unseen runs only, with the earliest grade due among the ones waiting; practice runs are counted apart", () => {
    expect(scorecard([
      { unseen: true, graded_at: "2026-12-01T00:00:00.000Z", grade_due: "2026-11-01T00:00:00.000Z" }, { unseen: true, graded_at: null, grade_due: "2027-03-01T00:00:00.000Z" },
      { unseen: true, graded_at: null, grade_due: "2027-02-14T00:00:00.000Z" }, { unseen: true, graded_at: null, grade_due: null }, { unseen: false, graded_at: null, grade_due: "2026-01-01T00:00:00.000Z" }, { unseen: false, graded_at: "2026-12-02T00:00:00.000Z", grade_due: null },
    ])).toEqual({ unseen_graded: 1, sealed_waiting: 3, next_grade_due: "2027-02-14T00:00:00.000Z", practice_runs: 2 });
    expect(scorecard([])).toEqual({ unseen_graded: 0, sealed_waiting: 0, next_grade_due: null, practice_runs: 0 });
  });
  it("latest is the newest sealed run in full; nights are the newest fourteen, newest last; the rule queue comes from the newest run that carried one", () => {
    const rows = Array.from({ length: 16 }, (_, i) => row(`r${String(i).padStart(2, "0")}`, new Date(Date.UTC(2026, 10, 20 + i, 3)).toISOString(),
      i === 13 ? { rule_queue: [{ id: "q", label: "Q", status: "waiting", position: 1 }] } : i === 15 ? { arms: [{ candidate_id: "a", label: "A", info_only: true, lists: normLists(lists), tokens: null }] } : {}));
    const r = buildResults([...rows].reverse(), new Date("2026-12-09T10:00:00Z"));
    expect(r.installed).toBe(true);
    expect(r.latest).toMatchObject({ run_key: "r15", arms: [{ candidate_id: "a" }] }); expect(r.latest).not.toHaveProperty("id");
    expect(r.nights).toHaveLength(NIGHTS_SHOWN); expect(r.nights[0]!.run_key).toBe("r02"); expect(r.nights.at(-1)!.run_key).toBe("r15");
    expect(Object.keys(r.nights[0]!).sort()).toEqual(["caught_total", "graded_at", "judged_total", "kind", "lists", "miss_breakdown", "mode", "run_key", "sealed_at", "target"]);
    expect(r.rule_queue).toEqual([{ id: "q", label: "Q", status: "waiting", position: 1 }]);
    // each night carries its own miss breakdown (stage counts only), or null when the run posted none
    const mb = [{ stage: "proven_judged_out" as const, label: "Proven, judged out", bugs: 2, highs: 1, payout_usd: 900 }];
    const withMiss = buildResults([row("m1", "2026-12-08T03:00:00.000Z", { miss_breakdown: mb }), row("m2", "2026-12-09T03:00:00.000Z")], new Date());
    expect(withMiss.nights.map((n) => n.miss_breakdown)).toEqual([mb, null]);
    // an empty queue posted later still counts as the newest queue
    expect(buildResults([...rows, row("r99", "2026-12-30T03:00:00.000Z", { rule_queue: [] })], new Date()).rule_queue).toEqual([]);
    // same seal time: the later row wins
    const t = "2026-12-09T03:00:00.000Z"; expect(buildResults([row("a1", t), row("a2", t)], new Date()).latest!.run_key).toBe("a2");
    expect(buildResults([], new Date("2026-12-09T10:00:00Z"))).toEqual({ now: "2026-12-09T10:00:00.000Z", installed: true, latest: null, latest_by_mode: { practice: null, live: null }, nights: [], scorecard: { unseen_graded: 0, sealed_waiting: 0, next_grade_due: null, practice_runs: 0 }, rule_queue: [], loss_ledger: { unseen: [], practice: [] } });
  });
  it("the newest run of each mode in full: the last practice run stays reachable when a live run is newer, and the other way round", () => {
    const rows = [row("p1", "2026-12-07T03:00:00.000Z"), row("p2", "2026-12-08T03:00:00.000Z", { coverage: { stones: 9, turned: 8, unturned_value: 1 } }), row("l1", "2026-12-09T03:00:00.000Z", { mode: "live", kind: "live" })];
    const r = buildResults(rows, new Date());
    expect(r.latest!.run_key).toBe("l1");
    expect(r.latest_by_mode.practice).toMatchObject({ run_key: "p2", coverage: { stones: 9 } }); expect(r.latest_by_mode.practice).not.toHaveProperty("id");
    expect(r.latest_by_mode.live).toMatchObject({ run_key: "l1", mode: "live", claims: [] });
    expect(buildResults(rows.slice(0, 2), new Date()).latest_by_mode).toMatchObject({ practice: { run_key: "p2" }, live: null });
  });
  it("the loss ledger sums each stage over graded runs only, unseen and practice apart, in stage order, labelled by the newest run", () => {
    const m = (stage: MissItem["stage"], bugs: number, payout_usd: number, label: string = stage): MissItem => ({ stage, label, bugs, highs: bugs > 1 ? 1 : 0, payout_usd });
    const g = "2026-12-01T04:00:00.000Z";
    const rows = [
      { unseen: false, graded_at: g, sealed_at: "2026-12-01T03:00:00.000Z", miss_breakdown: [m("caught", 2, 500, "old caught"), m("stone_unturned", 3, 1000.5)] },
      { unseen: false, graded_at: g, sealed_at: "2026-12-02T03:00:00.000Z", miss_breakdown: [m("stone_unturned", 1, 200.25), m("caught", 1, 100, "Caught")] },
      { unseen: false, graded_at: null, sealed_at: "2026-12-03T03:00:00.000Z", miss_breakdown: [m("caught", 9, 9)] }, // not graded: not counted
      { unseen: true, graded_at: g, sealed_at: "2026-12-01T03:00:00.000Z", miss_breakdown: [m("false_in_list", 2, 0)] },
      { unseen: true, graded_at: g, sealed_at: "2026-12-01T03:00:00.000Z", miss_breakdown: null },
    ];
    expect(lossLedger(rows)).toEqual({
      practice: [{ stage: "stone_unturned", label: "stone_unturned", bugs: 4, highs: 1, payout_usd: 1200.75 }, { stage: "caught", label: "Caught", bugs: 3, highs: 1, payout_usd: 600 }],
      unseen: [{ stage: "false_in_list", label: "false_in_list", bugs: 2, highs: 1, payout_usd: 0 }] });
    expect(lossLedger([])).toEqual({ unseen: [], practice: [] });
  });
  it("a list left partial reads as not graded (matched and payout null)", () => {
    expect(normLists({ CERTAIN: { count: 2 }, PROBABLE: { count: 1, matched: 0 } } as never)).toEqual({ CERTAIN: { count: 2, matched: null, payout_usd: null }, PROBABLE: { count: 1, matched: 0, payout_usd: null }, LEADS: { count: 0, matched: null, payout_usd: null } });
  });
});
