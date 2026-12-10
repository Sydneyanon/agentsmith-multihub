// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { alarmText, beatAt, buildLiveReplay, buildReplay, DOORS, doorOfStage, doorsOf, failingStep, FAIL_MIN_BUGS, FAIL_NIGHTS, fileFromMessage, functionFromMessage, LIVE_DOORS, LIVE_SCENE_SECONDS,
  LIVE_STAGE_DOOR, liveDoors, liveFacts, liveSubtitle, missNights, packFacts, replyLine, restSubtitle, SCENE_SECONDS, setOfMode, TRAV, DIVE } from "../src/hunt-film-model.js";
import { huntFilm, liveFrame, replayFrame, restFrame } from "../src/hunt-film.js";
import type { HuntLiveData, HuntStage, LiveRun } from "../src/live-hunt.js";
import type { Lists, MissItem, ResultRun, ResultsData } from "../src/view-results.js";
import type { SubmissionList, SubmissionRow } from "../src/view-submissions.js";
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
// a real-bounty run and its packages: every field the film must never show carries a SYNTHETIC SECRET marker or a tell-tale number
const LIVE_KEY = "2026-12-08.sample-bounty";
const liveResult = (over: Partial<ResultRun> = {}): ResultRun => result({ run_key: LIVE_KEY, target: "SAMPLE Lending Programme", platform: "SYNTHETIC-PLATFORM-SECRET", mode: "live", kind: "live",
  sealed_at: iso(20), graded_at: null, judged_total: null, caught_total: null, claims_total: 7, harm_stated: 5, lists: { CERTAIN: L(3), PROBABLE: L(5), LEADS: L(6) }, arms: [], claims: [],
  rule_queue: null, miss_breakdown: null, coverage: { stones: 77, turned: 66, unturned_value: 11 }, ...over });
const sub = (status: SubmissionRow["status"], over: Partial<SubmissionRow> = {}): SubmissionRow => ({ package_key: `sample.${status}.${Math.random().toString(36).slice(2, 8)}`,
  programme: "SYNTHETIC SECRET PROGRAMME TEXT", platform: "SYNTHETIC-PLATFORM-SECRET", bounty_program_id: null, run_key: LIVE_KEY, title: "SYNTHETIC SECRET BUG TITLE",
  summary: "SYNTHETIC SECRET ONE-LINE SUMMARY", bug_class: "synthetic-secret-class", amount_at_risk_usd: 987654, status, sent_on: status === "ready" ? null : "2026-11-27",
  platform_ref: "SYNTHETIC-SECRET-REF", outcome_on: ["paid", "duplicate", "rejected", "not_sending"].includes(status) ? "2026-12-05" : null, paid_usd: status === "paid" ? 5000 : null,
  outcome_reason: status === "rejected" ? "SYNTHETIC SECRET REASON" : null, not_sending_reason: status === "not_sending" ? "SYNTHETIC SECRET WHY NOT" : null, has_report: true, has_proof: true,
  extracted_at: null, reduced_at: null, posts: 1, created_at: iso(30), updated_at: iso(2), days_waiting: status === "ready" ? 1 : status === "sent" || status === "more_info" ? 12 : null, ...over });
const subList = (items: SubmissionRow[]): SubmissionList => ({ now: iso(0), installed: true, counts: { ready: 0, waiting: 0, closed: 0, paid_usd: 0 }, items });
const SECRETS = ["SECRET", "SYNTHETIC-PLATFORM", "987654", "987,654", "synthetic-secret-class", "77", "66", "Vault.sol", "withdraw()", "sure", "likely", "hunches", "7 answers", "Lock in", "Mark"];
const noSecrets = (text: string, what: string) => { for (const w of SECRETS) expect(text, `${what}: ${w}`).not.toContain(w); };

describe("hunt film: stage to door", () => {
  it("every worker stage maps to its door; done and stopped are no door; Adjust has no stage", () => {
    // a Record over every stage the worker posts: a new stage fails to compile here until it is given a door
    const want: Record<HuntStage, string | -1> = { pick: "Choose", prepare: "Choose", hunt: "Search", chain: "Search", prove: "Prove", harm: "Prove", gate: "Check", seal: "Lock in", grade: "Mark", learn: "Learn", done: -1, stopped: -1 };
    for (const [s, door] of Object.entries(want)) expect(door === -1 ? doorOfStage(s) : DOORS[doorOfStage(s)]!.label, s).toBe(door);
    expect(DOORS.map((d) => d.label)).toEqual(["Choose", "Search", "Prove", "Check", "Lock in", "Mark", "Learn", "Adjust"]);
    expect(DOORS[7]!.stages).toEqual([]);
    expect(doorOfStage("submit")).toBe(-1);
  });
  it("a real bounty has its own eight doors; every worker stage maps onto them; Reply has no stage", () => {
    // a Record over every stage the worker posts, for the live set too: a new stage fails to compile until it is placed
    const want: Record<HuntStage, string | -1> = { pick: "Choose", prepare: "Scope", hunt: "Search", chain: "Search", prove: "Prove", harm: "Prove", gate: "Check", seal: "Package", grade: "Learn", learn: "Learn", done: -1, stopped: -1 };
    for (const [s, door] of Object.entries(want)) expect(door === -1 ? doorOfStage(s, "live") : LIVE_DOORS[doorOfStage(s, "live")]!.label, s).toBe(door);
    expect(Object.keys(LIVE_STAGE_DOOR).sort()).toEqual(Object.keys(want).sort());
    expect(LIVE_DOORS.map((d) => d.label)).toEqual(["Choose", "Scope", "Search", "Prove", "Check", "Package", "Reply", "Learn"]);
    // the doors the worker cannot light during a live run: only Reply (the owner's own step)
    expect(LIVE_DOORS.filter((d) => d.stages.length === 0).map((d) => d.label)).toEqual(["Reply"]);
    expect([setOfMode("live"), setOfMode("practice"), setOfMode(undefined)]).toEqual(["live", "practice", "practice"]);
    expect(doorsOf("live")).toBe(LIVE_DOORS); expect(doorsOf("practice")).toBe(DOORS);
  });
  it("door states: earlier doors done only when they had an event; the running door; later doors not reached; no run, none", () => {
    expect(liveDoors(run())).toEqual(["done", "run", "wait", "wait", "wait", "wait", "wait", "wait"]);
    expect(liveDoors(run({ stage: "seal", stages: [{ stage: "pick", first_at: at(9), last_at: at(9) }, { stage: "gate", first_at: at(5), last_at: at(5) }, { stage: "seal", first_at: at(1), last_at: at(1) }] })))
      .toEqual(["done", "wait", "wait", "done", "run", "wait", "wait", "wait"]);
    expect(liveDoors(null)).toEqual(Array(8).fill("wait"));
    expect(liveDoors(run({ stage: "done" }))).toEqual(Array(8).fill("wait"));
    // a real bounty, in its own door set: hunt is its third door; seal is Package (sixth), never "Lock in"
    expect(liveDoors(run({ mode: "live" }))).toEqual(["done", "done", "run", "wait", "wait", "wait", "wait", "wait"]);
    expect(liveDoors(run({ mode: "live", stage: "seal", stages: [{ stage: "pick", first_at: at(9), last_at: at(9) }, { stage: "seal", first_at: at(1), last_at: at(1) }] })))
      .toEqual(["done", "wait", "wait", "wait", "wait", "run", "wait", "wait"]);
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
    // a real bounty keeps its programme name and step only: no file, function, file count or platform
    expect(liveFacts(run({ mode: "live" }))).toMatchObject({ set: "live", door: 2, file: null, fn: null, filesDone: null, filesTotal: null, platform: "", practice: false, target: "SYNTHETIC Vault" });
    expect(liveFacts(run({ stage: "prove" }))).toMatchObject({ door: 2, file: null, fn: null });
    expect(liveFacts(run({ events: [{ at: at(1), stage: "hunt", message: "Reading the code" }] }))).toMatchObject({ file: null, fn: null });
  });
  it("subtitles say what really runs, and nothing the record does not hold", () => {
    expect(liveSubtitle(liveFacts(run()), null)).toBe("Step 2 of 8: search. File 7 of 12: Vault.sol.");
    expect(liveSubtitle(liveFacts(run({ files_total: null, files_done: null, events: [] })), null)).toBe("Step 2 of 8: search. Reading the code, file after file.");
    expect(liveSubtitle(liveFacts(run({ stage: "prove" })), null)).toBe("Step 3 of 8: prove. 1 answer proved so far.");
    expect(liveSubtitle(liveFacts(run({ stage: "prove", mode: "live" })), null)).toBe("Step 4 of 8: prove. Testing each hunch on a copy of the live chain.");
    const f = failingStep([night(5, [miss("proven_judged_out", 4)])]);
    expect(liveSubtitle(liveFacts(run({ stage: "gate" })), f)).toBe("Step 4 of 8: check. Two judges read each proof alone; it counts only if both agree. Check is the failing step: it lost 4 bugs over the last 1 graded night.");
    // a real bounty: the live door set's words, never the practice failing step, never a file
    const lv = (stage: HuntStage) => liveSubtitle(liveFacts(run({ mode: "live", stage })), f);
    expect(lv("pick")).toBe("Step 1 of 8: choose. Programme: SYNTHETIC Vault, from the live bounty list.");
    expect(lv("prepare")).toBe("Step 2 of 8: scope. Checking the rules: is the code in scope, is the bug type paid, is it known already?");
    expect(lv("hunt")).toBe("Step 3 of 8: search. Reading the code, file after file.");
    expect(lv("gate")).toBe("Step 5 of 8: check. Two judges read each proof alone; it goes on only if both agree.");
    expect(lv("seal")).toBe("Step 6 of 8: package. Writing up the report, ready for you to send.");
    expect(liveSubtitle(liveFacts(run({ mode: "live", stage: "seal" })), null, packFacts(subList([sub("ready"), sub("ready")]), LIVE_KEY))).toBe("Step 6 of 8: package. 2 reports packaged for you so far.");
    expect(lv("learn")).toBe("Step 8 of 8: learn. Reading the answers and taking the lesson.");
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
    // two judges; the real counts; the thrown-out count only because the breakdown records 4 proved bugs lost at Check
    expect(text(3)).toEqual(["Two judges read each proof, each on their own. It counts only if both agree.", "Sorted: 2 sure, 3 likely, 9 hunches.", "4 proved bugs thrown out here that night.",
      "Check is the failing step: it lost 5 bugs over the last 1 graded night."]);
    expect(rp.facts.thrownOut).toBe(4);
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
    expect(rp.facts.graded).toBe(false); expect(rp.facts.found).toBeNull(); expect(rp.facts.misses).toBeNull(); expect(rp.facts.arms).toBeNull(); expect(rp.facts.thrownOut).toBeNull();
    expect(rp.chapters[3]!.beats.map((b) => b.text)).toEqual(["Two judges read each proof, each on their own. It counts only if both agree.", "Sorted: 2 sure, 3 likely, 9 hunches."]);
    expect(rp.chapters[5]!.beats.map((b) => b.text)).toEqual(["Not graded yet, so this night has no score. Grade due 14 Feb 2027."]);
    expect(rp.chapters[6]!.beats.map((b) => b.text)).toEqual(["Not graded yet, so this night has no score. Grade due 14 Feb 2027."]);
    expect(rp.chapters[7]!.beats[0]!.text).toBe("Next rule change: Second reader for proofs (being tested).");
    expect(JSON.stringify(rp)).not.toContain("Found");
  });
  it("graded without a breakdown, without coverage, rules or arms: the scenes fall back to plain lines", () => {
    const rp = buildReplay(result({ miss_breakdown: null, coverage: null, arms: [], rule_queue: null }), [], null);
    // no breakdown: no thrown-out stamp, whatever the night
    expect(rp.facts.thrownOut).toBeNull(); expect(rp.chapters[3]!.beats.some((b) => /thrown out/.test(b.text))).toBe(false);
    expect(buildReplay(result({ miss_breakdown: [miss("caught", 3), miss("stone_unturned", 2)] }), [], null).facts.thrownOut).toBe(0);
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

describe("hunt film: the real-bounty replay", () => {
  const allText = (rp: ReturnType<typeof buildLiveReplay>) => rp.chapters.flatMap((c) => c.beats.map((b) => b.text)).join("\n");
  it("eight chapters in the live door set, about 90 seconds, every beat inside its scene", () => {
    const rp = buildLiveReplay(liveResult(), packFacts(subList([sub("sent")]), LIVE_KEY));
    expect(rp.set).toBe("live"); expect(rp.name).toBe("SAMPLE Lending Programme");
    expect(rp.chapters.map((c) => c.door)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(rp.chapters.map((c) => c.dur)).toEqual([...LIVE_SCENE_SECONDS]);
    expect(rp.total).toBeGreaterThan(85); expect(rp.total).toBeLessThan(95);
    for (const c of rp.chapters) { expect(c.beats.length, `${c.door}`).toBeGreaterThan(0); for (const b of c.beats) expect(b.at, `${c.door}`).toBeLessThan(c.dur); }
    expect(replayFrame(rp, 0, null)).toMatchObject({ door: 0, sub: "Step 1 of 8: choose." });
    expect(replayFrame(rp, rp.chapters[6]!.start + 0.5, null).sub).toBe("Step 7 of 8: reply.");
  });
  it("Reply waiting: the door stays shut and says how many days; Package counts this run's packages only", () => {
    const p = packFacts(subList([sub("sent"), sub("ready", { run_key: "another-run" }), sub("paid", { run_key: null })]), LIVE_KEY)!;
    expect(p).toMatchObject({ total: 1, ready: 0, waiting: 1, closed: 0, replied: 0, longestWait: 12, paidTotal: 0 });
    const rp = buildLiveReplay(liveResult(), p); const text = (door: number) => rp.chapters[door]!.beats.map((b) => b.text);
    expect(text(0)).toEqual(["Choosing a programme from the live bounty list.", "Programme: SAMPLE Lending Programme."]);
    expect(text(5)).toEqual(["The report is written up, ready to send. Only you see it.", "1 report packaged. Now: 1 sent and waiting."]);
    expect(text(6)).toEqual(["You send it yourself. The answer comes back by hand.", "Sent. Waiting 12 days for an answer."]);
    expect(text(7)[0]).toBe("No answer yet, so nothing to learn from yet.");
  });
  it("Reply answered: the recorded word and the paid amount; Learn once the lesson was taken", () => {
    const paid = buildLiveReplay(liveResult(), packFacts(subList([sub("paid", { extracted_at: iso(1), reduced_at: iso(1) })]), LIVE_KEY));
    expect(paid.chapters[6]!.beats.at(-1)!.text).toBe("Paid $5,000.");
    expect(paid.chapters[7]!.beats.map((b) => b.text)).toEqual(["The answer came back and the lesson was taken.", "The report is now cut down to one line.", "Then it all starts again."]);
    const words = (st: SubmissionRow["status"]) => replyLine(packFacts(subList([sub(st)]), LIVE_KEY)!);
    expect([words("duplicate"), words("rejected"), words("more_info"), words("not_sending"), words("ready")]).toEqual(["Duplicate.", "Rejected.", "More information asked.", "Not sent.", "Not sent yet. Ready for 1 day."]);
    expect(replyLine(packFacts(subList([sub("paid"), sub("paid", { paid_usd: 250.5 }), sub("duplicate"), sub("sent")]), LIVE_KEY)!)).toBe("2 paid ($5,251), 1 duplicate, 1 waiting 12 days.");
    expect(replyLine(packFacts(subList([sub("sent", { days_waiting: null })]), LIVE_KEY)!)).toBe("Sent. Waiting for an answer; the days are not recorded.");
    // closed but the lesson not taken yet
    expect(buildLiveReplay(liveResult(), packFacts(subList([sub("rejected")]), LIVE_KEY)).chapters[7]!.beats[0]!.text).toBe("The answer is in. The lesson is taken at the start of the next hunt.");
  });
  it("values not recorded: the scene plays without them and the subtitle says so plainly", () => {
    const none = buildLiveReplay(liveResult(), packFacts(subList([]), LIVE_KEY));
    expect(none.chapters[5]!.beats.map((b) => b.text)).toEqual(["No report from this run is on record."]);
    expect(none.chapters[6]!.beats.map((b) => b.text)).toEqual(["No report was packaged.", "Nothing was sent, so there is no reply to wait for."]);
    const unread = buildLiveReplay(liveResult(), null);
    expect(unread.chapters[5]!.beats[0]!.text).toBe("The packages could not be read, so the film cannot show them.");
    expect(unread.chapters[6]!.beats[0]!.text).toBe("The replies could not be read, so the film cannot show them.");
    expect(unread.chapters[7]!.beats[0]!.text).toBe("Whether a lesson was taken could not be read.");
    expect(packFacts({ installed: false, items: [] }, LIVE_KEY)).toBeNull();
    expect(unread.chapters[1]!.beats.at(-1)!.text).toBe("The answers stay in the private report; the film does not show them.");
    expect(unread.chapters[2]!.beats.at(-1)!.text).toBe("For a real bounty the film does not show which files.");
  });
  it("nothing sensitive anywhere: no claim, title, summary, platform, bug class, amount at risk, reference, reason, file, coverage or claim count", () => {
    const items = (["ready", "sent", "more_info", "paid", "duplicate", "rejected", "not_sending"] as const).map((st) => sub(st));
    const p = packFacts(subList(items), LIVE_KEY)!;
    // the facts carry only status, days, the paid amount and whether a lesson was taken
    for (const r of p.rows) expect(Object.keys(r).sort()).toEqual(["days", "lesson", "paid", "status"]);
    const rp = buildLiveReplay(liveResult(), p);
    noSecrets(allText(rp), "subtitles"); noSecrets(JSON.stringify(rp.live), "facts");
    for (const st of ["ready", "sent", "more_info", "paid", "duplicate", "rejected", "not_sending"] as const) noSecrets(allText(buildLiveReplay(liveResult(), packFacts(subList([sub(st)]), LIVE_KEY))), st);
    // the live view of a running real bounty: every door's subtitle
    for (const stage of ["pick", "prepare", "hunt", "chain", "prove", "harm", "gate", "seal", "grade", "learn"] as const)
      noSecrets(liveSubtitle(liveFacts(run({ mode: "live", stage, target: "SAMPLE Lending Programme" })), failingStep([night(5, [miss("proven_judged_out", 9)])]), p), stage);
  });
});

describe("hunt film: the panel", () => {
  const asked: string[] = [];
  const mount = async (live: HuntLiveData, results: ResultsData | null, subs: SubmissionList | null = null) => {
    asked.length = 0;
    const ctx = { go: () => undefined, api: { get: (p: string) => { asked.push(p); return p === "/v1/hunts/live" ? Promise.resolve(live) : p === "/v1/hunts/results" && results ? Promise.resolve(results)
      : p === "/v1/hunts/submissions" && subs ? Promise.resolve(subs) : Promise.reject(new Error("no")); }, post: () => Promise.resolve({}) } } as unknown as Ctx;
    const el = huntFilm(ctx, { schedule: () => undefined, every: () => undefined, reducedMotion: true, now: () => new Date(NOW) }); document.body.replaceChildren(el);
    for (let i = 0; i < 4; i++) await flush();
    return el;
  };
  const data = (latest: ResultRun | null, byMode?: ResultsData["latest_by_mode"]): ResultsData => ({ now: iso(0), installed: true, latest, ...(byMode ? { latest_by_mode: byMode } : {}), nights: [], scorecard: { unseen_graded: 0, sealed_waiting: 0, next_grade_due: null, practice_runs: 1 }, rule_queue: [] });
  const labels = (el: HTMLElement) => [el.textContent ?? "", ...[...el.querySelectorAll("[aria-label]")].map((x) => x.getAttribute("aria-label") ?? "")].join("\n");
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
  it("a practice hunt in Search: the running door, the file from the progress record, the practice title", async () => {
    const el = await mount({ now: iso(0), installed: true, run: run(), last_finished: null, next_run_at: null }, null);
    expect(el.dataset.mode).toBe("live"); expect(el.dataset.set).toBe("practice");
    expect(el.querySelector(".hf-sub")!.textContent).toBe("Step 2 of 8: search. File 7 of 12: Vault.sol.");
    expect(el.querySelector(".hf-eye")!.textContent).toBe("Practice run · live now · SYNTHETIC Vault");
    expect(el.querySelector(".hf-step.is-run")!.getAttribute("data-door")).toBe("search");
    expect([...el.querySelectorAll(".hf-step")].map((b) => b.textContent)).toEqual(["Choose", "Search", "Prove", "Check", "Lock", "Mark", "Learn", "Adjust"]);
    expect(el.querySelector(".hf-note")!.textContent).toMatch(/^Practice run · /);
    document.body.replaceChildren();
  });
  it("a real bounty running: its own doors and title; no file, no count, nothing from its packages but counts", async () => {
    const ctxSubs = subList([sub("ready"), sub("ready")]);
    const el = await mount({ now: iso(0), installed: true, run: run({ mode: "live", target: "SAMPLE Lending Programme", run_key: LIVE_KEY }), last_finished: null, next_run_at: null }, null, ctxSubs);
    expect(el.dataset.mode).toBe("live"); expect(el.dataset.set).toBe("live");
    expect(el.querySelector(".hf-eye")!.textContent).toBe("Real bounty · live now · SAMPLE Lending Programme");
    expect(el.querySelector(".hf-sub")!.textContent).toBe("Step 3 of 8: search. Reading the code, file after file.");
    expect([...el.querySelectorAll(".hf-step")].map((b) => b.textContent)).toEqual(["Choose", "Scope", "Search", "Prove", "Check", "Package", "Reply", "Learn"]);
    expect(el.querySelector(".hf-step.is-run")!.getAttribute("data-door")).toBe("search");
    expect([...el.querySelectorAll(".hf-step.is-done")].map((b) => b.getAttribute("data-door"))).toEqual(["choose", "scope"]);
    expect(el.querySelector(".hf-note")!.textContent).toMatch(/^Real bounty · /);
    noSecrets(labels(el), "panel");
    expect(el.textContent).not.toMatch(/proved so far|claims|File 7/);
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
  it("replay picks the door set from the run's mode; the switch appears only when both a practice run and a real bounty exist", async () => {
    const idle: HuntLiveData = { now: iso(0), installed: true, run: null, last_finished: null, next_run_at: null };
    // practice only: no switch, practice doors, and the Submissions list is never asked for
    let el = await mount(idle, data(result()));
    el.querySelector<HTMLButtonElement>(".hf-mode")!.click();
    expect(el.dataset.set).toBe("practice"); expect(el.querySelector<HTMLElement>(".hf-pick")!.hidden).toBe(true);
    expect(el.querySelector(".hf-eye")!.textContent).toBe("Practice run · replay · SYNTHETIC Panoptic");
    expect(asked).not.toContain("/v1/hunts/submissions");
    // a real bounty only (an older server: the latest row by its mode): no switch, live doors, nothing invented for practice
    el = await mount(idle, data(liveResult()), subList([sub("sent")]));
    el.querySelector<HTMLButtonElement>(".hf-mode")!.click();
    expect(el.dataset.set).toBe("live"); expect(el.querySelector<HTMLElement>(".hf-pick")!.hidden).toBe(true);
    expect(el.querySelector(".hf-eye")!.textContent).toBe("Real bounty · replay · SAMPLE Lending Programme");
    el.querySelector<HTMLButtonElement>('.hf-step[data-door="reply"]')!.click();
    expect(el.querySelector(".hf-sub")!.textContent).toBe("Sent. Waiting 12 days for an answer.");
    expect(el.querySelector(".hf-card b")!.textContent).toBe("REPLY");
    noSecrets(labels(el), "live replay");
    // both: the newer one plays first; the switch moves between them
    el = await mount(idle, data(liveResult(), { practice: result({ sealed_at: iso(40), graded_at: iso(39) }), live: liveResult() }), subList([sub("paid")]));
    el.querySelector<HTMLButtonElement>(".hf-mode")!.click();
    const pick = el.querySelector<HTMLElement>(".hf-pick")!;
    expect(pick.hidden).toBe(false); expect([...pick.querySelectorAll("button")].map((b) => b.textContent)).toEqual(["Last practice run", "Last real bounty"]);
    expect(el.dataset.set).toBe("live"); expect(pick.querySelector('[data-set="live"]')!.getAttribute("aria-pressed")).toBe("true");
    el.querySelector<HTMLButtonElement>('.hf-step[data-door="reply"]')!.click(); expect(el.querySelector(".hf-sub")!.textContent).toBe("Paid $5,000.");
    pick.querySelector<HTMLButtonElement>('[data-set="practice"]')!.click();
    expect(el.dataset.set).toBe("practice"); expect([...el.querySelectorAll(".hf-step")].map((b) => b.getAttribute("data-door"))).toEqual(["choose", "search", "prove", "check", "lock", "mark", "learn", "adjust"]);
    expect(el.querySelector(".hf-eye")!.textContent).toBe("Practice run · replay · SYNTHETIC Panoptic");
    // the failing step marks practice doors only
    expect(el.querySelector(".hf-step.is-bad")!.getAttribute("data-door")).toBe("check");
    pick.querySelector<HTMLButtonElement>('[data-set="live"]')!.click();
    expect(el.querySelector(".hf-step.is-bad")).toBeNull();
    // closed: the switch goes away
    el.querySelector<HTMLButtonElement>(".hf-mode")!.click(); expect(pick.hidden).toBe(true);
    document.body.replaceChildren();
  });
  it("no real-bounty run ever: there is no real-bounty replay, nothing invented", async () => {
    const el = await mount({ now: iso(0), installed: true, run: null, last_finished: null, next_run_at: null }, data(null), subList([sub("paid")]));
    expect(el.querySelector<HTMLButtonElement>(".hf-mode")!.hidden).toBe(true); expect(el.querySelector<HTMLElement>(".hf-pick")!.hidden).toBe(true);
    const shown = [".hf-eye", ".hf-sub", ".hf-note", ".hf-hint"].map((q) => el.querySelector(q)!.textContent).join(" ");
    expect(shown).not.toMatch(/real bounty|Paid/i); expect(el.dataset.set).toBe("practice");
    document.body.replaceChildren();
  });
});
