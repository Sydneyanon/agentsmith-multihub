// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { alarmText, beatAt, buildReplay, DOORS, doorOfStage, failingStep, FAIL_MIN_BUGS, FAIL_NIGHTS, fileFromMessage, functionFromMessage, liveDoors, liveFacts, liveSubtitle, missNights,
  restSubtitle, SCENE_SECONDS, TRAV, DIVE } from "../src/hunt-film-model.js";
import { huntFilm, liveFrame, replayFrame, restFrame } from "../src/hunt-film.js";
import type { HuntLiveData, HuntStage, LiveRun } from "../src/live-hunt.js";
import type { Lists, MissItem, ResultRun, ResultsData } from "../src/view-results.js";
import type { Ctx } from "../src/ctx.js";

// Test fixtures only: made-up records in the shape of GET /v1/hunts/live and GET /v1/hunts/results.
const NOW = Date.parse("2026-12-09T10:00:00Z");
const at = (minAgo: number) => new Date(NOW - minAgo * 60_000).toISOString();
const iso = (hoursAgo: number) => new Date(NOW - hoursAgo * 3600_000).toISOString();
const flush = () => new Promise((r) => setTimeout(r, 0));
const run = (over: Partial<LiveRun> = {}): LiveRun => ({ run_key: "2026-12-09.vault", target: "SYNTHETIC Vault", platform: "Sherlock", mode: "practice", started_at: at(90), last_at: at(1), stage: "hunt", stale: false,
  counts: { claims: 2, proven: 1, certain: 1, probable: 1, leads: 4, tokens: 900_000 }, files_done: 7, files_total: 12,
  events: [{ at: at(90), stage: "pick", message: "Picked SYNTHETIC Vault" }, { at: at(80), stage: "prepare", message: "Built" }, { at: at(2), stage: "hunt", message: "Reading src/core/Vault.sol: withdraw()" }],
  stages: [{ stage: "pick", first_at: at(90), last_at: at(90) }, { stage: "prepare", first_at: at(80), last_at: at(80) }, { stage: "hunt", first_at: at(70), last_at: at(2) }], ...over });
const L = (count: number, matched: number | null = null) => ({ count, matched, payout_usd: null });
const lists = (graded: boolean): Lists => ({ CERTAIN: L(2, graded ? 1 : null), PROBABLE: L(3, graded ? 1 : null), LEADS: L(9, graded ? 2 : null) });
const miss = (stage: MissItem["stage"], bugs: number): MissItem => ({ stage, label: `worker label ${stage}`, bugs, highs: 0, payout_usd: 0 });
const result = (over: Partial<ResultRun> = {}): ResultRun => ({ run_key: "2026-12-09.panoptic", target: "SYNTHETIC Panoptic", platform: "Code4rena", mode: "practice", kind: "past",
  sealed_at: iso(6), graded_at: iso(5), unseen: false, grade_due: null, judged_total: 11, caught_total: 3, claims_total: 14, harm_stated: 10, lists: lists(true), tokens: null, minutes: null,
  arms: [{ candidate_id: "strict", label: "Stricter check", info_only: true, lists: { CERTAIN: L(2, 2), PROBABLE: L(4, 3), LEADS: L(8) }, tokens: null }],
  claims: [{ id: "c1", title: "SYNTHETIC SECRET CLAIM TITLE", list: "CERTAIN", proof_replays: true, harm_text: "SYNTHETIC HARM TEXT", matched: "H-01", payout_usd: null, note: null }],
  rule_queue: [{ id: "q", label: "Second reader for proofs", status: "testing", position: null }],
  miss_breakdown: [miss("stone_unturned", 1), miss("examined_not_suspected", 1), miss("proven_judged_out", 4), miss("caught", 3), miss("false_in_list", 1)],
  coverage: { stones: 120, turned: 97, unturned_value: 3 }, ...over });
const night = (h: number, mb: MissItem[] | null, graded = true) => ({ sealed_at: iso(h), graded_at: graded ? iso(h - 1) : null, miss_breakdown: mb });

describe("hunt film: stage to door", () => {
  it("every worker stage maps to its door; done and stopped are no door; Adjust has no stage", () => {
    // a Record over every stage the worker posts: a new stage fails to compile here until it is given a door
    const want: Record<HuntStage, string | -1> = { pick: "Choose", prepare: "Choose", hunt: "Search", chain: "Search", prove: "Prove", harm: "Prove", gate: "Check", seal: "Lock in", grade: "Mark", learn: "Learn", done: -1, stopped: -1 };
    for (const [s, door] of Object.entries(want)) expect(door === -1 ? doorOfStage(s) : DOORS[doorOfStage(s)]!.label, s).toBe(door);
    expect(DOORS.map((d) => d.label)).toEqual(["Choose", "Search", "Prove", "Check", "Lock in", "Mark", "Learn", "Adjust"]);
    expect(DOORS[7]!.stages).toEqual([]);
    expect(doorOfStage("submit")).toBe(-1);
  });
  it("door states: earlier doors done only when they had an event; the running door; later doors not reached; no run, none", () => {
    expect(liveDoors(run())).toEqual(["done", "run", "wait", "wait", "wait", "wait", "wait", "wait"]);
    expect(liveDoors(run({ stage: "seal", stages: [{ stage: "pick", first_at: at(9), last_at: at(9) }, { stage: "gate", first_at: at(5), last_at: at(5) }, { stage: "seal", first_at: at(1), last_at: at(1) }] })))
      .toEqual(["done", "wait", "wait", "done", "run", "wait", "wait", "wait"]);
    expect(liveDoors(null)).toEqual(Array(8).fill("wait"));
    expect(liveDoors(run({ stage: "done" }))).toEqual(Array(8).fill("wait"));
  });
});

describe("hunt film: the failing step", () => {
  it("the door with the most lost bugs over the graded nights is failing when it lost at least 3", () => {
    const f = failingStep([night(30, [miss("proven_judged_out", 2), miss("stone_unturned", 1)]), night(6, [miss("false_in_list", 1), miss("caught", 9), miss("suspected_dropped", 2)])]);
    expect(f).toEqual({ door: 3, key: "check", label: "Check", bugs: 3, nights: 2, hitNights: 2 });
    expect(alarmText(f!)).toBe("Check is the failing step: it lost 3 bugs over the last 2 graded nights.");
  });
  it("stages go to their doors: stone_unturned and examined_not_suspected to Search, suspected_dropped and claimed_not_proven to Prove", () => {
    expect(failingStep([night(5, [miss("stone_unturned", 2), miss("examined_not_suspected", 2), miss("proven_judged_out", 3)])])!.label).toBe("Search");
    expect(failingStep([night(5, [miss("suspected_dropped", 1), miss("claimed_not_proven", 3)])])!.label).toBe("Prove");
  });
  it("below the threshold, a tie, caught bugs, ungraded nights or no breakdown: no door is red", () => {
    expect(FAIL_MIN_BUGS).toBe(3);
    expect(failingStep([night(5, [miss("proven_judged_out", 2)])])).toBeNull();
    expect(failingStep([night(5, [miss("proven_judged_out", 3), miss("stone_unturned", 3)])])).toBeNull();
    expect(failingStep([night(5, [miss("caught", 30)])])).toBeNull();
    expect(failingStep([night(5, [miss("proven_judged_out", 9)], false)])).toBeNull();
    expect(failingStep([night(5, null), night(6, [])])).toBeNull();
    expect(failingStep([])).toBeNull();
  });
  it("only the last seven nights with a breakdown count, newest by seal time", () => {
    expect(FAIL_NIGHTS).toBe(7);
    const old = night(500, [miss("proven_judged_out", 50)]);
    const recent = Array.from({ length: 7 }, (_, i) => night(10 + i * 24, [miss("stone_unturned", 1)]));
    expect(failingStep([old, ...recent])).toMatchObject({ label: "Search", bugs: 7, nights: 7, hitNights: 7 });
    // nights without a breakdown do not use up the window
    expect(failingStep([old, ...recent.slice(0, 6), night(1, null)])).toMatchObject({ label: "Check", bugs: 50, nights: 7 });
  });
  it("the nights come from the feed; the latest run's own breakdown fills in when the feed's night has none", () => {
    const latest = result();
    const d = { latest, nights: [{ run_key: "old", sealed_at: iso(30), graded_at: iso(29) }, { run_key: latest.run_key, sealed_at: latest.sealed_at, graded_at: latest.graded_at }] } as unknown as ResultsData;
    const n = missNights(d);
    expect(n).toHaveLength(2); expect(n[0]!.miss_breakdown).toBeNull(); expect(n[1]!.miss_breakdown).toEqual(latest.miss_breakdown);
    expect(failingStep(n)).toMatchObject({ label: "Check", bugs: 5 });
    expect(missNights({ latest, nights: [] })).toHaveLength(1);
  });
});

describe("hunt film: live", () => {
  it("a file or function name only when the progress message carries one", () => {
    expect(fileFromMessage("Reading src/core/Vault.sol: withdraw()")).toBe("Vault.sol");
    expect(fileFromMessage("Reading lib.rs")).toBe("lib.rs");
    expect(fileFromMessage("Reading the code")).toBeNull();
    expect(fileFromMessage("v1.2 build done")).toBeNull();
    expect(functionFromMessage("Reading src/core/Vault.sol: withdraw()")).toBe("withdraw()");
    expect(functionFromMessage("2 claims, 1 proven")).toBeNull();
  });
  it("facts: the file from the newest Search event only; a live run's counts are never kept", () => {
    expect(liveFacts(run())).toMatchObject({ door: 1, file: "Vault.sol", fn: "withdraw()", filesDone: 7, filesTotal: 12, practice: true, counts: { proven: 1 } });
    expect(liveFacts(run({ mode: "live" })).counts).toEqual({});
    expect(liveFacts(run({ stage: "prove" }))).toMatchObject({ door: 2, file: null, fn: null });
    expect(liveFacts(run({ events: [{ at: at(1), stage: "hunt", message: "Reading the code" }] }))).toMatchObject({ file: null, fn: null });
  });
  it("subtitles say what really runs, and nothing the record does not hold", () => {
    expect(liveSubtitle(liveFacts(run()), null)).toBe("Step 2 of 8: search. File 7 of 12: Vault.sol.");
    expect(liveSubtitle(liveFacts(run({ files_total: null, files_done: null, events: [] })), null)).toBe("Step 2 of 8: search. Reading the code, file after file.");
    expect(liveSubtitle(liveFacts(run({ stage: "prove" })), null)).toBe("Step 3 of 8: prove. 1 answer proved so far.");
    expect(liveSubtitle(liveFacts(run({ stage: "prove", mode: "live" })), null)).toBe("Step 3 of 8: prove. Writing tests that show the money lost.");
    const f = failingStep([night(5, [miss("proven_judged_out", 4)])]);
    expect(liveSubtitle(liveFacts(run({ stage: "gate" })), f)).toBe("Step 4 of 8: check. Every proof is read again before it counts. Check is the failing step: it lost 4 bugs over the last 1 graded night.");
    expect(restSubtitle({ next_run_at: null }, () => "x")).toBe("No hunt running.");
    expect(restSubtitle({ next_run_at: "2026-12-10T02:00:00Z" }, () => "Thu 02:00")).toBe("No hunt running. Next hunt: Thu 02:00.");
  });
  it("the camera walks to the running door, dives in and stays; at rest it never goes in", () => {
    const f = liveFacts(run());
    expect(liveFrame(f, -1, 0, null)).toMatchObject({ door: 1, e: 0 });
    expect(liveFrame(f, -1, TRAV + DIVE + 3600, null)).toMatchObject({ door: 1, e: 1, sub: "Step 2 of 8: search. File 7 of 12: Vault.sol." });
    expect(liveFrame(f, -1, TRAV + DIVE + 3600, null).u).toBeLessThan(11);
    const rest = restFrame(0, "No hunt running.", null, false); expect(rest).toMatchObject({ door: -1, e: 0, sub: "No hunt running." });
    const fl = failingStep([night(5, [miss("proven_judged_out", 4)])]);
    expect(restFrame(0, "No hunt running.", fl, true).sub).toBe(`No hunt running. ${alarmText(fl!)}`);
  });
});

describe("hunt film: the replay timeline", () => {
  it("eight chapters, about 90 seconds, in door order", () => {
    const rp = buildReplay(result(), [], null);
    expect(rp.chapters.map((c) => c.door)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(rp.chapters.map((c) => c.dur)).toEqual([...SCENE_SECONDS]);
    expect(rp.total).toBeGreaterThan(85); expect(rp.total).toBeLessThan(95);
    for (let i = 1; i < 8; i++) expect(rp.chapters[i]!.start).toBeGreaterThan(rp.chapters[i - 1]!.start);
  });
  it("a graded night: the real numbers, in plain words; the failing Check step's alarm in its chapter", () => {
    const latest = result(); const f = failingStep(missNights({ latest, nights: [] }));
    const rp = buildReplay(latest, [], f); const text = (door: number) => rp.chapters[door]!.beats.map((b) => b.text);
    expect(text(0)).toContain("Target: SYNTHETIC Panoptic on Code4rena, a past contest, for practice.");
    expect(text(1)).toEqual(["Searching the whole target for the next file to read.", "Functions looked at: 97 of 120.", "3 functions never looked at."]);
    expect(text(2)).toContain("14 answers written; 10 state the loss in numbers.");
    expect(text(3)).toEqual(["Every answer is read again before it counts.", "Sorted: 2 sure, 3 likely, 9 hunches.", "Check is the failing step: it lost 5 bugs over the last 1 graded night."]);
    expect(rp.chapters[3]!.beats.at(-1)!.bad).toBe(true);
    expect(text(5)).toContain("Found 3 of 11 judged bugs.");
    expect(text(6)).toContain("Weakest step: check.");
    expect(text(7)).toEqual(["Other rules ran side by side on the same code.", "Stricter check: 5 found. Our rules now: 2.", "Then it all starts again."]);
    expect(rp.facts.misses!.map((m) => m.label)).toEqual(["Never looked at", "Looked at, not suspected", "Proved, then thrown out", "Wrong answers we kept", "Found"]);
    // every beat ends inside its scene
    for (const c of rp.chapters) for (const b of c.beats) expect(b.at, `${c.door}`).toBeLessThan(c.dur);
    // no jargon, and never a claim's text
    const all = JSON.stringify(rp);
    for (const w of ["CERTAIN", "PROBABLE", "LEADS", "SECRET CLAIM", "HARM TEXT", "worker label"]) expect(all).not.toContain(w);
  });
  it("a sealed night not graded yet: Mark and Learn say so plainly, with no score", () => {
    const rp = buildReplay(result({ graded_at: null, judged_total: null, caught_total: null, lists: lists(false), miss_breakdown: null, grade_due: "2027-02-14T00:00:00Z", arms: [] }), [], null);
    expect(rp.facts.graded).toBe(false); expect(rp.facts.found).toBeNull(); expect(rp.facts.misses).toBeNull(); expect(rp.facts.arms).toBeNull();
    expect(rp.chapters[5]!.beats.map((b) => b.text)).toEqual(["Not graded yet, so this night has no score. Grade due 14 Feb 2027."]);
    expect(rp.chapters[6]!.beats.map((b) => b.text)).toEqual(["Not graded yet, so this night has no score. Grade due 14 Feb 2027."]);
    expect(rp.chapters[7]!.beats[0]!.text).toBe("Next rule change: Second reader for proofs (being tested).");
    expect(JSON.stringify(rp)).not.toContain("Found");
  });
  it("graded without a breakdown, without coverage, rules or arms: the scenes fall back to plain lines", () => {
    const rp = buildReplay(result({ miss_breakdown: null, coverage: null, arms: [], rule_queue: null }), [], null);
    expect(rp.chapters[1]!.beats.map((b) => b.text)).toEqual(["Searching the whole target for the next file to read.", "Inside a file. Each line on the floor is one function."]);
    expect(rp.chapters[6]!.beats.map((b) => b.text)).toEqual(["Where the missed bugs were lost was not recorded."]);
    expect(rp.chapters[7]!.beats[0]!.text).toBe("No rule changes recorded.");
    // the feed's own rule queue when the run carries none
    expect(buildReplay(result({ arms: [], rule_queue: null }), [{ id: "x", label: "No hints", status: "needs_owner", position: null }], null).chapters[7]!.beats[0]!.text).toBe("Next rule change: No hints (needs your word).");
  });
  it("frames: the step line while walking, the scene's beat once inside, wrapping at the end", () => {
    const rp = buildReplay(result(), [], null);
    expect(replayFrame(rp, 0, null)).toMatchObject({ door: 0, e: 0, sub: "Step 1 of 8: choose." });
    const c5 = rp.chapters[5]!;
    expect(replayFrame(rp, c5.start + TRAV + DIVE + 5, null)).toMatchObject({ door: 5, e: 1, sub: "Found 3 of 11 judged bugs." });
    expect(replayFrame(rp, rp.total + 0.1, null).door).toBe(0);
    expect(beatAt([{ at: 0, text: "a" }, { at: 2, text: "b" }], 1.9)!.text).toBe("a");
  });
});

describe("hunt film: the panel", () => {
  const mount = async (live: HuntLiveData, results: ResultsData | null) => {
    const ctx = { go: () => undefined, api: { get: (p: string) => p === "/v1/hunts/live" ? Promise.resolve(live) : p === "/v1/hunts/results" && results ? Promise.resolve(results) : Promise.reject(new Error("no")), post: () => Promise.resolve({}) } } as unknown as Ctx;
    const el = huntFilm(ctx, { schedule: () => undefined, every: () => undefined, reducedMotion: true, now: () => new Date(NOW) }); document.body.replaceChildren(el);
    for (let i = 0; i < 4; i++) await flush();
    return el;
  };
  const data = (latest: ResultRun | null): ResultsData => ({ now: iso(0), installed: true, latest, nights: [], scorecard: { unseen_graded: 0, sealed_waiting: 0, next_grade_due: null, practice_runs: 1 }, rule_queue: [] });
  it("accessible: canvases are images with labels, the subtitle is a status line, the steps are real buttons", async () => {
    const el = await mount({ now: iso(0), installed: true, run: null, last_finished: null, next_run_at: null }, null);
    expect([...el.querySelectorAll("canvas")].map((c) => [c.getAttribute("role"), !!c.getAttribute("aria-label")])).toEqual([["img", true], ["img", true]]);
    expect(el.querySelector(".hf-sub")!.getAttribute("role")).toBe("status");
    expect(el.querySelectorAll(".hf-chap button[type=button]")).toHaveLength(8);
    expect(el.querySelector(".hf-sub")!.textContent).toBe("No hunt running.");
    expect(el.dataset.mode).toBe("rest");
    // nothing to replay: the steps are disabled, the replay button hidden
    expect(el.querySelector<HTMLButtonElement>(".hf-step")!.disabled).toBe(true); expect(el.querySelector<HTMLButtonElement>(".hf-mode")!.hidden).toBe(true);
    document.body.replaceChildren();
  });
  it("a hunt in Search: the running door, the file from the progress record; a live run's counts never shown", async () => {
    const el = await mount({ now: iso(0), installed: true, run: run({ mode: "live" }), last_finished: null, next_run_at: null }, null);
    expect(el.dataset.mode).toBe("live");
    expect(el.querySelector(".hf-sub")!.textContent).toBe("Step 2 of 8: search. File 7 of 12: Vault.sol.");
    expect(el.querySelector(".hf-step.is-run")!.getAttribute("data-door")).toBe("search");
    expect(el.querySelector(".hf-step.is-done")!.getAttribute("data-door")).toBe("choose");
    expect(el.querySelector(".hf-note")!.textContent).toMatch(/^Live bounty · /);
    expect(el.textContent).not.toMatch(/proved so far|claims/);
    document.body.replaceChildren();
  });
  it("replay: one tap away, chapter buttons jump, the failing door is marked, and back to now", async () => {
    const el = await mount({ now: iso(0), installed: true, run: null, last_finished: null, next_run_at: null }, data(result()));
    const mode = el.querySelector<HTMLButtonElement>(".hf-mode")!; expect(mode.hidden).toBe(false); expect(mode.textContent).toBe("▶ Watch last night");
    expect(el.querySelector(".hf-step.is-bad")!.getAttribute("data-door")).toBe("check");
    el.querySelector<HTMLButtonElement>('.hf-step[data-door="mark"]')!.click();
    expect(el.dataset.mode).toBe("replay"); expect(el.querySelector(".hf-sub")!.textContent).toBe("Found 3 of 11 judged bugs.");
    expect(el.querySelector('.hf-step[data-door="mark"]')!.getAttribute("aria-current")).toBe("step");
    el.querySelector<HTMLButtonElement>('.hf-step[data-door="check"]')!.click();
    expect(el.querySelector(".hf-sub")!.textContent).toContain("Check is the failing step");
    expect(el.querySelector(".hf-sub")!.classList.contains("is-bad")).toBe(true);
    expect(el.textContent).not.toContain("SYNTHETIC SECRET CLAIM TITLE");
    expect(mode.textContent).toBe("Close replay"); mode.click(); expect(el.dataset.mode).toBe("rest");
    document.body.replaceChildren();
  });
});
