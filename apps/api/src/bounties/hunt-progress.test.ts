import { describe, expect, it } from "vitest";
import { EVENTS_SHOWN, futureOnly, huntProgressBody, latestCounts, pickRuns, submitHuntProgress, summariseFinished, summariseRun, type ProgressEvent } from "./hunt-progress.js";

// Live hunt progress (0056), without a database: the body contract of the claude participant route and the read model of
// GET /v1/hunts/live. Auth, the daily limit, append-only, the route and the rollback are in integration/hunt-progress.integration.test.ts.
const body = (over: Record<string, unknown> = {}) => ({ run_key: "2026-12-09.vault", target: "SYNTHETIC Vault", platform: "Code4rena", mode: "practice", stage: "hunt",
  message: "Reading Vault.sol", counts: { claims: 2, tokens: 1_200_000 }, files_done: 3, files_total: 12, next_run_at: "2026-12-10T02:00:00Z", ...over });
const NOW = new Date("2026-12-09T10:00:00Z");
const at = (minAgo: number) => new Date(NOW.getTime() - minAgo * 60_000).toISOString();
let seq = 0;
const ev = (stage: ProgressEvent["stage"], minAgo: number, over: Partial<ProgressEvent> = {}): ProgressEvent => ({ id: ++seq, run_key: "r1", target: "SYNTHETIC Vault", platform: "Sherlock", mode: "practice",
  stage, message: `${stage} step`, counts: {}, files_done: null, files_total: null, created_at: at(minAgo), ...over });

describe("the submission contract", () => {
  it("accepts the documented body; everything after message may be left out", () => {
    expect(huntProgressBody.parse(body()).counts).toEqual({ claims: 2, tokens: 1_200_000 });
    const minimal = huntProgressBody.parse(body({ counts: undefined, files_done: undefined, files_total: undefined, next_run_at: undefined }));
    expect([minimal.counts, minimal.files_done, minimal.next_run_at]).toEqual([undefined, undefined, undefined]);
    for (const stage of ["pick", "prepare", "hunt", "chain", "prove", "harm", "gate", "seal", "grade", "learn", "done", "stopped"]) expect(() => huntProgressBody.parse(body({ stage }))).not.toThrow();
    expect(() => huntProgressBody.parse(body({ mode: "live", next_run_at: "2026-12-10T02:00:00+01:00", counts: {} }))).not.toThrow();
  });
  for (const [what, over] of [
    ["an unknown field", { extra: 1 }], ["created_by in the body", { created_by: "claude" }], ["an upper-case run key", { run_key: "Run-1" }], ["a two-character run key", { run_key: "ab" }],
    ["a run key starting with a dot", { run_key: ".run" }], ["a run key over 120 characters", { run_key: "a".repeat(121) }], ["an empty target", { target: " " }], ["a target over 120", { target: "x".repeat(121) }],
    ["a platform over 40", { platform: "x".repeat(41) }], ["another mode", { mode: "shadow" }], ["another stage", { stage: "submit" }], ["a message over 200", { message: "x".repeat(201) }],
    ["a two-line message", { message: "first\nsecond" }], ["a tab in the message", { message: "a\tb" }], ["an empty message", { message: "" }],
    ["an unknown count", { counts: { bugs: 1 } }], ["a negative count", { counts: { claims: -1 } }], ["a fractional count", { counts: { proven: 1.5 } }], ["a count as text", { counts: { leads: "3" } }],
    ["negative files", { files_done: -1 }], ["fractional files", { files_total: 2.5 }], ["a date that is not a timestamp", { next_run_at: "tomorrow" }], ["a date without a zone", { next_run_at: "2026-12-10T02:00:00" }],
  ] as const) it(`refuses ${what}`, () => { expect(() => huntProgressBody.parse(body(over as Record<string, unknown>))).toThrow(); });

  it("only claude posts, refused before the database is touched", async () => {
    const pool = { connect: () => { throw new Error("must not connect"); } } as never;
    await expect(submitHuntProgress(pool, { participant: "grok", tokenId: "t" }, huntProgressBody.parse(body()))).rejects.toMatchObject({ code: "participant_not_allowed", status: 403 });
  });
});

describe("the live read model", () => {
  it("the running run is the newest non-final run inside six hours; the finished one is the newest done or stopped run", () => {
    expect(pickRuns([{ run_key: "a", stage: "hunt", created_at: at(5) }, { run_key: "b", stage: "done", created_at: at(60) }, { run_key: "c", stage: "prove", created_at: at(30) }], NOW))
      .toEqual({ running: "a", finished: "b" });
    // a run silent for more than six hours is no longer shown as running; a newer finished run does not hide an older running one
    expect(pickRuns([{ run_key: "old", stage: "hunt", created_at: at(6 * 60 + 1) }], NOW)).toEqual({ running: null, finished: null });
    expect(pickRuns([{ run_key: "f", stage: "stopped", created_at: at(1) }, { run_key: "r", stage: "seal", created_at: at(10) }], NOW)).toEqual({ running: "r", finished: "f" });
    expect(pickRuns([], NOW)).toEqual({ running: null, finished: null });
  });
  it("summarises a run: stage times, the latest value of each count, files, newest events oldest first, stale after 20 minutes", () => {
    const events = [ev("pick", 50, { counts: { tokens: 10 } }), ev("prepare", 45, { files_total: 12 }), ev("hunt", 40, { counts: { claims: 1, leads: 4 }, files_done: 2 }), ev("hunt", 30, { counts: { claims: 3 }, files_done: 7 }), ev("prove", 25, { counts: { proven: 1 }, message: "replaying claim 1", mode: "live" })];
    const r = summariseRun(events, NOW)!;
    expect(r).toMatchObject({ run_key: "r1", stage: "prove", mode: "live", started_at: at(50), last_at: at(25), stale: true, files_done: 7, files_total: 12, counts: { tokens: 10, claims: 3, leads: 4, proven: 1 } });
    expect(r.stages).toEqual([{ stage: "pick", first_at: at(50), last_at: at(50) }, { stage: "prepare", first_at: at(45), last_at: at(45) }, { stage: "hunt", first_at: at(40), last_at: at(30) }, { stage: "prove", first_at: at(25), last_at: at(25) }]);
    expect(r.events.map((e) => e.message)).toEqual(["pick step", "prepare step", "hunt step", "hunt step", "replaying claim 1"]);
    expect(summariseRun(events, new Date(NOW.getTime() - 10 * 60_000))!.stale).toBe(false);
    expect(summariseRun([], NOW)).toBeNull();
  });
  it("keeps only the newest events, oldest first, and orders same-instant events by id", () => {
    const many = Array.from({ length: EVENTS_SHOWN + 5 }, (_, i) => ev("hunt", 100 - i, { message: `m${i}` }));
    const r = summariseRun([...many].reverse(), NOW)!;
    expect(r.events).toHaveLength(EVENTS_SHOWN); expect(r.events[0]!.message).toBe("m5"); expect(r.events.at(-1)!.message).toBe(`m${EVENTS_SHOWN + 4}`);
    const t = at(3); const same = [ev("seal", 0, { created_at: t, message: "second", id: 20 }), ev("seal", 0, { created_at: t, message: "first", id: 10 })];
    expect(summariseRun(same, NOW)!.events.map((e) => e.message)).toEqual(["first", "second"]);
    expect(latestCounts([ev("hunt", 1, { counts: { claims: 5 } }), ev("hunt", 2, { counts: { claims: 9, tokens: 3 } })])).toEqual({ claims: 5, tokens: 3 });
  });
  it("summarises a finished run and shows next_run_at only while it is in the future", () => {
    const f = summariseFinished([ev("grade", 90, { counts: { claims: 2, proven: 1 } }), ev("done", 80, { message: "2 claims, 1 proven" })])!;
    expect(f).toEqual({ run_key: "r1", target: "SYNTHETIC Vault", platform: "Sherlock", mode: "practice", started_at: at(90), finished_at: at(80), stage: "done", counts: { claims: 2, proven: 1 }, message: "2 claims, 1 proven" });
    expect(futureOnly("2026-12-10T02:00:00.000Z", NOW)).toBe("2026-12-10T02:00:00.000Z");
    expect(futureOnly(at(1), NOW)).toBeNull(); expect(futureOnly(null, NOW)).toBeNull();
  });
});
