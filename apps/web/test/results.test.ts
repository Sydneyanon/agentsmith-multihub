// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { allInfoOnly, armRows, claimLines, coverageText, EMPTY_TEXT, missRows, type MissItem, isResults, keyFigures, LIVE_CLAIMS_TEXT, minutesText, ordinal, renderResults, resultsBody, ruleStatus, score, shares, trend, utcDate, utcTime,
  type Lists, type Night, type ResultRun, type ResultsData } from "../src/view-results.js";
import { renderRoute, navSection } from "../src/main.js";
import { parseHash } from "../src/router.js";
import type { Ctx } from "../src/ctx.js";

// Test fixtures only: made-up records in the shape of GET /v1/hunts/results.
const NOW = Date.parse("2026-12-09T10:00:00Z");
const iso = (hoursAgo: number) => new Date(NOW - hoursAgo * 3600_000).toISOString();
const flush = () => new Promise((r) => setTimeout(r, 0));
const L = (count: number, matched: number | null = null, payout_usd: number | null = null) => ({ count, matched, payout_usd });
const lists = (c: [number, number | null, number | null], p: [number, number | null, number | null], l: [number, number | null]): Lists => ({ CERTAIN: L(...c), PROBABLE: L(...p), LEADS: L(l[0], l[1]) });
const graded = lists([1, 1, 4100], [3, 1, 2300], [9, 2]);
const run = (over: Partial<ResultRun> = {}): ResultRun => ({ run_key: "2026-12-09.panoptic", target: "SYNTHETIC Panoptic", platform: "Code4rena", mode: "practice", kind: "past",
  sealed_at: iso(6.3), graded_at: iso(6.1), unseen: false, grade_due: null, judged_total: 11, caught_total: 4, claims_total: 13, harm_stated: 10, lists: graded, tokens: 4_200_000, minutes: 378,
  arms: [{ candidate_id: "judge-reasons", label: "Judge reasons", info_only: true, lists: lists([2, 2, null], [3, 1, null], [8, null]), tokens: null },
    { candidate_id: "repeat-rounds", label: "Repeat rounds", info_only: true, lists: lists([2, 2, null], [5, 2, null], [10, null]), tokens: null }],
  claims: [{ id: "c1", title: "SYNTHETIC last withdrawer is short-paid", list: "CERTAIN", proof_replays: true, harm_text: "1,240 USDC on 50,000", matched: "H-02", payout_usd: 4100, note: "Introduced by a later change." },
    { id: "c2", title: "SYNTHETIC rounding against the seller", list: "PROBABLE", proof_replays: true, harm_text: null, matched: null, payout_usd: null, note: null }],
  rule_queue: null, ...over });
const night = (key: string, h: number, caught: number | null, judged: number | null): Night => ({ run_key: key, target: `SYNTHETIC ${key}`, mode: "practice", kind: "past", sealed_at: iso(h), graded_at: caught === null ? null : iso(h - 0.2),
  judged_total: judged, caught_total: caught, lists: graded });
const data = (over: Partial<ResultsData> = {}): ResultsData => ({ now: iso(0), installed: true, latest: run(), nights: [night("a", 30, 2, 10), night("b", 6, 4, 11)],
  scorecard: { unseen_graded: 0, sealed_waiting: 2, next_grade_due: "2027-02-14T00:00:00.000Z", practice_runs: 7 },
  rule_queue: [{ id: "judge-reasons", label: "Judge reasons", status: "testing", position: null }, { id: "cert", label: "Certain by evidence", status: "waiting", position: 1 }, { id: "no-hints", label: "No hints", status: "needs_owner", position: null }], ...over });
const sections = (el: Element) => [...el.querySelectorAll("section")].map((s) => s.getAttribute("aria-label"));

describe("Results: the model", () => {
  it("caught and wrong count only Certain + Probable, and only once both are graded", () => {
    expect(score(graded)).toEqual({ caught: 2, wrong: 2 });
    expect(score(lists([1, null, null], [3, 1, null], [9, 2]))).toBeNull();
    expect(score(lists([0, 0, null], [0, 0, null], [5, 5]))).toEqual({ caught: 0, wrong: 0 });
  });
  it("one row for the current rules, then each candidate; the best is marked only among graded rows and only when it is a single winner", () => {
    const rows = armRows(run());
    expect(rows.map((r) => [r.label, r.score, r.best])).toEqual([["Current rules", { caught: 2, wrong: 2 }, false], ["Judge reasons", { caught: 3, wrong: 2 }, false], ["Repeat rounds", { caught: 4, wrong: 3 }, true]]);
    // not graded: no best
    const ungraded = run({ lists: lists([1, null, null], [3, null, null], [9, null]), arms: run().arms.map((a) => ({ ...a, lists: lists([2, null, null], [3, null, null], [8, null]) })) });
    expect(armRows(ungraded).map((r) => [r.score, r.best])).toEqual([[null, false], [null, false], [null, false]]);
    // a tie on caught is broken by fewer wrong; a full tie marks nothing
    expect(armRows(run({ arms: [{ ...run().arms[0]!, lists: lists([1, 1, null], [3, 1, null], [0, null]) }, { ...run().arms[1]!, lists: lists([2, 1, null], [1, 1, null], [0, null]) }] })).map((r) => r.best)).toEqual([false, false, true]);
    expect(armRows(run({ arms: [{ ...run().arms[0]!, lists: graded }] })).map((r) => r.best)).toEqual([false, false]);
    expect(allInfoOnly(run().arms)).toBe(true); expect(allInfoOnly([{ ...run().arms[0]!, info_only: false }, run().arms[1]!])).toBe(false); expect(allInfoOnly([])).toBe(false);
    expect(shares(graded)).toEqual({ CERTAIN: 7.7, PROBABLE: 23.1, LEADS: 69.2 }); expect(shares(lists([0, null, null], [0, null, null], [0, null]))).toEqual({ CERTAIN: 0, PROBABLE: 0, LEADS: 0 });
  });
  it("key figures: only what the record holds", () => {
    expect(keyFigures(run())).toEqual([["Caught in Certain + Probable", "2"], ["Wrong claims in Certain + Probable", "2"], ["Payout matched (contest share)", "$6,400"],
      ["Claims with harm stated in numbers", "10 of 13"], ["Tokens · time", "4.2M · 6h 18m"]]);
    expect(keyFigures(run({ lists: lists([1, null, null], [3, null, null], [9, null]), harm_stated: null, tokens: null, minutes: 45 }))).toEqual([["Time", "45m"]]);
    expect(keyFigures(run({ lists: lists([1, null, null], [3, null, null], [9, null]), harm_stated: null, tokens: null, minutes: null }))).toEqual([]);
  });
  it("formats times in UTC, minutes, ordinals, rule states and claim lines", () => {
    expect(utcTime("2026-12-09T03:41:00Z")).toBe("9 Dec 03:41 UTC"); expect(utcDate("2027-02-14T00:00:00.000Z")).toBe("14 Feb 2027");
    expect([45, 60, 378].map(minutesText)).toEqual(["45m", "1h 00m", "6h 18m"]);
    expect([1, 2, 3, 4, 11, 12, 13, 21, 22].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd"]);
    expect(data().rule_queue.map(ruleStatus).map((x) => x.text)).toEqual(["Being tested", "Waiting · 1st", "Needs your word"]);
    expect(ruleStatus({ id: "x", label: "X", status: "waiting", position: null }).text).toBe("Waiting");
    expect(claimLines(run().claims[0]!, true).map((x) => [x.ok, x.text])).toEqual([[true, "Proof replays"], [true, "Harm stated: 1,240 USDC on 50,000"], [true, "Matched judged bug H-02 · payout share $4,100"], [null, "Introduced by a later change."]]);
    expect(claimLines(run().claims[1]!, true).map((x) => x.text)).toEqual(["Proof replays", "Harm not stated in numbers", "No judged match"]);
    expect(claimLines(run().claims[1]!, false).map((x) => x.text)).toEqual(["Proof replays", "Harm not stated in numbers"]); // not graded: no "no match"
  });
  it("the trend keeps the last seven graded nights with a judged total, oldest first", () => {
    const nights = [...Array.from({ length: 9 }, (_, i) => night(`n${i}`, 200 - i * 20, i, 10)), night("waiting", 5, null, null)];
    expect(trend(nights).map((x) => [x.key, x.caught, x.judged])).toEqual([2, 3, 4, 5, 6, 7, 8].map((i) => [`n${i}`, i, 10]));
    expect(trend([night("w", 3, null, null)])).toEqual([]);
  });
  it("recognises the record's shape", () => {
    expect(isResults(data())).toBe(true); expect(isResults(data({ latest: null }))).toBe(true);
    for (const bad of [null, {}, { ...data(), nights: null }, { ...data(), latest: { lists: {} } }, { ...data(), scorecard: undefined }]) expect(isResults(bad)).toBe(false);
  });
});

const miss = (stage: MissItem["stage"], bugs: number, payout_usd: number): MissItem => ({ stage, label: `SYNTHETIC ${stage.replace(/_/g, " ")}`, bugs, highs: 0, payout_usd });
const breakdown: MissItem[] = [miss("caught", 4, 6400), miss("false_in_list", 3, 0), miss("stone_unturned", 3, 9000), miss("examined_not_suspected", 2, 1500), miss("suspected_dropped", 1, 9000), miss("claimed_not_proven", 1, 200), miss("proven_judged_out", 0, 0)];

describe("Results: where bugs were lost, and coverage", () => {
  it("rows in stage order, bars by bugs, caught and false-in-list toned apart; the biggest loss is the most payout among losses, ties by bugs", () => {
    const rows = missRows(breakdown);
    expect(rows.map((m) => [m.stage, m.pct, m.tone, m.biggest])).toEqual([["stone_unturned", 75, "loss", true], ["examined_not_suspected", 50, "loss", false], ["suspected_dropped", 25, "loss", false],
      ["claimed_not_proven", 25, "loss", false], ["proven_judged_out", 0, "loss", false], ["caught", 100, "caught", false], ["false_in_list", 75, "false", false]]);
    // a full tie on payout and bugs marks nothing; caught and false-in-list are never the biggest loss
    expect(missRows([miss("stone_unturned", 1, 50), miss("suspected_dropped", 1, 50), miss("caught", 9, 9000)]).some((m) => m.biggest)).toBe(false);
    expect(missRows([miss("caught", 9, 9000), miss("false_in_list", 5, 0)]).some((m) => m.biggest)).toBe(false);
    expect(missRows(null)).toEqual([]); expect(missRows([])).toEqual([]);
  });
  it("coverage reads as one line, with the never-looked-at part only when there is one", () => {
    expect(coverageText({ stones: 120, turned: 97, unturned_value: 3 })).toEqual({ main: "Functions examined: 97 of 120", warn: "· 3 never looked at" });
    expect(coverageText({ stones: 120, turned: 120, unturned_value: 0 }).warn).toBeNull();
  });
  it("on the page: the coverage line inside Last night, the section right after it, the loss ledger folded under it; hidden without a breakdown", () => {
    const ledger = { unseen: [miss("stone_unturned", 7, 20000)], practice: breakdown };
    const el = resultsBody(data({ latest: run({ miss_breakdown: breakdown, coverage: { stones: 120, turned: 97, unturned_value: 3 } }), loss_ledger: ledger }), NOW);
    expect(sections(el).slice(0, 3)).toEqual(["Last night", "Where bugs were lost", "Same hunt, different rules"]);
    const cov = el.querySelector(".rs-hero .rs-cov")!;
    expect(cov.textContent).toBe("Functions examined: 97 of 120 · 3 never looked at"); expect(cov.querySelector(".rs-warn")!.textContent).toBe(" · 3 never looked at");
    const own = el.querySelector(".rs-misses > .rs-miss")!;
    expect([...own.querySelectorAll(".rs-mrow")].map((x) => [x.querySelector(".rs-mrow-n")!.textContent, x.querySelector(".rs-mrow-r")!.textContent])).toEqual([
      ["SYNTHETIC stone unturnedbiggest loss", "3 · $9,000"], ["SYNTHETIC examined not suspected", "2 · $1,500"], ["SYNTHETIC suspected dropped", "1 · $9,000"], ["SYNTHETIC claimed not proven", "1 · $200"],
      ["SYNTHETIC proven judged out", "0 · $0"], ["SYNTHETIC caught", "4 · $6,400"], ["SYNTHETIC false in list", "3 · $0"]]);
    expect(own.querySelector(".rs-mrow.is-caught")!.getAttribute("data-stage")).toBe("caught"); expect(own.querySelector(".rs-mrow.is-false")!.getAttribute("data-stage")).toBe("false_in_list");
    expect(own.querySelector<HTMLElement>(".rs-mrow.is-caught .rs-mbar i")!.style.width).toBe("100%");
    const fold = el.querySelector<HTMLDetailsElement>(".rs-misses details.rs-ledger")!;
    expect(fold.open).toBe(false); expect(fold.querySelector("summary")!.textContent).toBe("All graded runs");
    expect([...fold.querySelectorAll(".rs-ledger-g > .rs-aside")].map((x) => x.textContent)).toEqual(["Unseen runs", "Practice runs"]);
    // no breakdown (or an empty one): no section; no coverage: no line; an empty ledger: no fold
    for (const mb of [null, [], undefined]) expect(sections(resultsBody(data({ latest: run({ miss_breakdown: mb as MissItem[] | null }) }), NOW))).not.toContain("Where bugs were lost");
    const bare = resultsBody(data({ latest: run({ miss_breakdown: breakdown }), loss_ledger: { unseen: [], practice: [] } }), NOW);
    expect(bare.querySelector(".rs-ledger")).toBeNull(); expect(bare.querySelector(".rs-cov")).toBeNull();
    expect(resultsBody(data({ latest: run({ coverage: { stones: 5, turned: 5, unturned_value: 0 } }) }), NOW).querySelector(".rs-cov")!.textContent).toBe("Functions examined: 5 of 5");
  });
});

describe("Results: the page", () => {
  it("a graded practice run: every section in the agreed order, with the record's words and numbers", () => {
    const el = resultsBody(data(), NOW);
    expect(sections(el)).toEqual(["Last night", "Same hunt, different rules", "Last seven nights", "Scorecard", "Rule changes", "Claims"]);
    const hero = el.querySelector(".rs-hero")!;
    expect(hero.querySelector(".rs-pill")!.textContent).toBe("Practice");
    expect(hero.querySelector(".rs-target")!.textContent).toBe("SYNTHETIC Panoptic · Code4rena");
    expect(hero.querySelector(".rs-sub")!.textContent).toBe("Past contest. Sealed 9 Dec 03:42 UTC, graded 9 Dec 03:54 UTC.");
    expect([...hero.querySelectorAll(".rs-big b")].map((b) => b.textContent)).toEqual(["1", "3", "9"]);
    expect(hero.querySelector(".rs-caught")!.textContent).toBe("Judged bugs caught4 of 11");
    expect(hero.querySelector<HTMLElement>(".rs-meter i")!.style.width).toBe("36%");
    expect([...hero.querySelectorAll(".rs-kv dt")].map((x) => x.textContent)).toContain("Payout matched (contest share)");
    // the arms: current rules first, the best marked, information only
    const arms = el.querySelector(".rs-arms")!;
    expect([...arms.querySelectorAll(".rs-arm")].map((a) => [a.getAttribute("data-arm"), a.querySelector(".rs-arm-r")!.textContent])).toEqual([["current", "2 caught · 2 wrong"], ["judge-reasons", "3 caught · 2 wrong"], ["repeat-rounds", "4 caught · 3 wrong"]]);
    expect(arms.querySelector(".rs-arm.is-best")!.getAttribute("data-arm")).toBe("repeat-rounds"); expect(arms.querySelector(".rs-best")!.textContent).toBe("▲ best tonight");
    expect(arms.querySelector(".rs-pill")!.textContent).toBe("Information only");
    expect(el.querySelector(".rs-trend-p .rs-h")!.textContent).toBe("Last 2 nights");
    expect([...el.querySelectorAll(".rs-col small")].map((x) => x.textContent)).toEqual(["2/10", "4/11"]);
    expect([...el.querySelectorAll(".rs-score dt")].map((x) => x.textContent)).toEqual(["Unseen runs graded", "Sealed, waiting for results", "Next grade due", "Practice runs (never count)"]);
    expect([...el.querySelectorAll(".rs-score dd")].map((x) => x.textContent)).toEqual(["0", "2", "14 Feb 2027", "7"]);
    expect([...el.querySelectorAll(".rs-q")].map((x) => x.textContent)).toEqual(["Judge reasonsBeing tested", "Certain by evidenceWaiting · 1st", "No hintsNeeds your word"]);
    // claims fold closed; "+ 11 more" because the run made 13 and sent 2
    const claims = [...el.querySelectorAll<HTMLDetailsElement>("details.rs-claim")];
    expect(claims.map((c) => [c.open, c.querySelector(".rs-claim-t")!.textContent, c.querySelector(".rs-pill")!.textContent])).toEqual([[false, "SYNTHETIC last withdrawer is short-paid", "Certain"], [false, "SYNTHETIC rounding against the seller", "Probable"]]);
    expect(claims[0]!.querySelector(".rs-claim-b")!.textContent).toContain("Matched judged bug H-02 · payout share $4,100");
    expect(el.querySelector(".rs-claims")!.textContent).toContain("+ 11 more");
    // every number shown in the run's panels carries its source
    for (const b of el.querySelectorAll(".rs-big b, .rs-kv dd, .rs-arm-r, .rs-col small")) expect(b.getAttribute("data-src")).toBe("GET /v1/hunts/results");
  });
  it("not graded yet: no score, no caught bar, no best, no match lines; sections without data are left out", () => {
    const sealedOnly = run({ graded_at: null, unseen: true, kind: "shadow", grade_due: "2027-02-14T00:00:00.000Z", judged_total: null, caught_total: null, harm_stated: null, tokens: null, minutes: null,
      lists: lists([1, null, null], [3, null, null], [9, null]), arms: [{ ...run().arms[0]!, info_only: false, lists: lists([2, null, null], [3, null, null], [8, null]) }], claims: [] });
    const el = resultsBody(data({ latest: sealedOnly, nights: [night("x", 5, null, null)], rule_queue: [] }), NOW);
    expect(sections(el)).toEqual(["Last night", "Same hunt, different rules", "Scorecard"]);
    expect(el.querySelector(".rs-sub")!.textContent).toBe("Shadow run · answers unseen. Sealed 9 Dec 03:42 UTC. Not graded yet; grade due 14 Feb 2027.");
    expect(el.querySelector(".rs-caught")).toBeNull(); expect(el.querySelector(".rs-hero .rs-kv")).toBeNull();
    expect([...el.querySelectorAll(".rs-arm-r")].map((x) => x.textContent)).toEqual(["not graded yet", "not graded yet"]);
    expect(el.querySelector(".rs-arm.is-best")).toBeNull(); expect(el.querySelector(".rs-arms .rs-pill")).toBeNull(); // not every arm is information only
  });
  it("a run without candidates has no comparison; a run older than a night is headed Latest run", () => {
    const el = resultsBody(data({ latest: run({ arms: [], sealed_at: iso(60), graded_at: iso(59) }) }), NOW);
    expect(sections(el)).toEqual(["Latest run", "Last seven nights", "Scorecard", "Rule changes", "Claims"]);
    expect(el.querySelector(".rs-hero .rs-h")!.textContent).toBe("Latest run");
  });
  it("SAFETY: a live run never lists claims here: one line links to the hunt report", () => {
    const el = resultsBody(data({ latest: run({ mode: "live", kind: "live", unseen: true, claims: [] }) }), NOW);
    expect(el.querySelector(".rs-hero")!.classList.contains("is-live")).toBe(true); expect(el.querySelector(".rs-hero .rs-pill")!.textContent).toBe("Live");
    expect(el.querySelector("details.rs-claim")).toBeNull();
    const a = el.querySelector<HTMLAnchorElement>(".rs-claims a.rs-live-link")!;
    expect(a.textContent).toBe(`${LIVE_CLAIMS_TEXT}›`); expect(a.getAttribute("href")).toBe("#/hunts");
    // even if a live record somehow carried claims, none is shown
    expect(resultsBody(data({ latest: run({ mode: "live", kind: "live" }) }), NOW).querySelector("details.rs-claim")).toBeNull();
  });
  it("the designed empty state when no hunt has reported, and a plain line when the record is not installed", () => {
    const el = resultsBody(data({ latest: null, nights: [], rule_queue: [], scorecard: { unseen_graded: 0, sealed_waiting: 0, next_grade_due: null, practice_runs: 0 } }), NOW);
    expect(sections(el)).toEqual(["No results yet"]); expect(el.querySelector(".rs-empty p")!.textContent).toBe(EMPTY_TEXT);
    expect(el.querySelector(".rs-kv")).toBeNull(); // no zeros
    expect(resultsBody(data({ installed: false, latest: null }), NOW).textContent).toBe("▦The results record is not installed on this server yet.");
  });
  it("the tab reads GET /v1/hunts/results, keeps an opened claim open across refreshes, and says so when the record cannot be read", async () => {
    let reply: unknown = data(); const calls: string[] = []; const ticks: Array<() => void> = [];
    const ctx = { go: () => undefined, api: { get: (p: string) => { calls.push(p); return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply); } } } as unknown as Ctx;
    const el = renderResults(ctx, { schedule: (f) => { ticks.push(f); }, visible: () => true, now: () => NOW }); document.body.replaceChildren(el);
    await flush(); await flush();
    expect(calls).toEqual(["/v1/hunts/results"]); expect(el.querySelector("h1")!.textContent).toBe("Results");
    const first = el.querySelector<HTMLDetailsElement>("details.rs-claim")!; first.open = true;
    reply = { ...data(), now: iso(-0.1) }; ticks.shift()!(); await flush(); await flush();
    expect(el.querySelector("details.rs-claim")).toBe(first); expect(first.open).toBe(true); // same record: not redrawn
    reply = data({ latest: null }); ticks.shift()!(); await flush(); await flush();
    expect(el.querySelector(".rs-empty")).not.toBeNull();
    const bad = renderResults({ go: () => undefined, api: { get: () => Promise.reject(new Error("down")) } } as unknown as Ctx, { schedule: () => undefined, visible: () => true });
    document.body.replaceChildren(bad); await flush(); await flush();
    expect(bad.textContent).toContain("Could not read the results");
    document.body.replaceChildren();
  });
  it("is its own place in the navigation", () => {
    expect(navSection(parseHash("#/results"))).toBe("results");
    const ctx = { go: () => undefined, api: { get: () => new Promise(() => undefined) } } as unknown as Ctx;
    expect(renderRoute(ctx, parseHash("#/results")).querySelector("h1")!.textContent).toBe("Results");
  });
});
