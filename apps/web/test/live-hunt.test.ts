// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { boxOf, compact, lastLine, liveHunt, outcomeText, shortSpan, span, staleText, stripModel, tickerLines, whenText, type HuntLiveData, type LiveRun } from "../src/live-hunt.js";
import type { Ctx } from "../src/ctx.js";

// Test fixtures only: made-up records in the shape of GET /v1/hunts/live.
const NOW = Date.parse("2026-12-09T10:00:00Z");
const at = (minAgo: number) => new Date(NOW - minAgo * 60_000).toISOString();
const flush = () => new Promise((r) => setTimeout(r, 0));
const run = (over: Partial<LiveRun> = {}): LiveRun => ({ run_key: "2026-12-09.vault", target: "SYNTHETIC Vault", platform: "Sherlock", mode: "practice", started_at: at(30), last_at: at(1), stage: "prove", stale: false,
  counts: { claims: 3, proven: 1, leads: 7, tokens: 1_234_000 }, files_done: 9, files_total: 12,
  events: [{ at: at(30), stage: "pick", message: "Picked SYNTHETIC Vault" }, { at: at(25), stage: "prepare", message: "Cloned and built" }, { at: at(20), stage: "hunt", message: "Reading Vault.sol" },
    { at: at(12), stage: "chain", message: "Chaining two leads" }, { at: at(5), stage: "prove", message: "Replaying claim 1" }, { at: at(3), stage: "harm", message: "Measuring the loss" }, { at: at(1), stage: "prove", message: "Replaying claim 2" }],
  stages: [{ stage: "pick", first_at: at(30), last_at: at(30) }, { stage: "prepare", first_at: at(25), last_at: at(25) }, { stage: "hunt", first_at: at(20), last_at: at(20) },
    { stage: "chain", first_at: at(12), last_at: at(12) }, { stage: "prove", first_at: at(5), last_at: at(1) }, { stage: "harm", first_at: at(3), last_at: at(3) }], ...over });
const live = (over: Partial<HuntLiveData> = {}): HuntLiveData => ({ now: at(0), installed: true, run: run(), last_finished: null, next_run_at: null, ...over });

const mount = async (replies: Array<unknown | Error>, nowMs = NOW) => {
  let i = 0; const calls: string[] = []; const ticks: Array<() => void> = []; const clocks: Array<() => boolean> = [];
  let clock = nowMs;
  const ctx = { go: () => undefined, api: { get: (p: string) => { calls.push(p); const r = replies[Math.min(i++, replies.length - 1)]; return r instanceof Error ? Promise.reject(r) : Promise.resolve(r); } } } as unknown as Ctx;
  const el = liveHunt(ctx, { schedule: (f) => { ticks.push(f); }, every: (f) => { clocks.push(f); }, now: () => new Date(clock), visible: () => true, reducedMotion: true });
  document.body.replaceChildren(el); await flush(); await flush();
  return { el, calls, poll: async () => { ticks.shift()!(); await flush(); await flush(); }, second: (ms = 1000) => { clock += ms; for (const c of clocks) c(); } };
};

describe("Live hunt: the model", () => {
  it("maps the worker's stages onto seven boxes", () => {
    expect((["pick", "prepare", "hunt", "chain", "prove", "harm", "gate", "seal", "grade", "learn", "done", "stopped"] as const).map(boxOf)).toEqual([0, 0, 1, 1, 2, 2, 3, 4, 5, 6, -1, -1]);
  });
  it("finished boxes are ticked with their duration, the current one runs, a box never entered before the current one is skipped", () => {
    const b = stripModel(run(), NOW);
    expect(b.map((x) => [x.label, x.state])).toEqual([["Pick", "done"], ["Hunt", "done"], ["Prove", "run"], ["Judge", "wait"], ["Seal", "wait"], ["Grade", "wait"], ["Learn", "wait"]]);
    expect(b.map((x) => x.ms)).toEqual([10 * 60_000, 15 * 60_000, 5 * 60_000, null, null, null, null]);
    const skipped = stripModel({ stage: "seal", stages: [{ stage: "pick", first_at: at(30), last_at: at(30) }, { stage: "seal", first_at: at(2), last_at: at(2) }] }, NOW);
    expect(skipped.map((x) => x.state)).toEqual(["done", "skip", "skip", "skip", "run", "wait", "wait"]);
    expect(skipped[0]!.ms).toBe(28 * 60_000);
  });
  it("formats numbers and times compactly and honestly", () => {
    expect([0, 950, 1234, 48_000, 999_499, 1_200_000, 34_500_000, 2_000_000_000].map(compact)).toEqual(["0", "950", "1.2k", "48k", "999k", "1.2M", "35M", "2B"]);
    expect([5_000, 245_000, 3_725_000].map(span)).toEqual(["5s", "4m 05s", "1h 02m"]);
    expect([5_000, 245_000, 3_725_000].map(shortSpan)).toEqual(["5s", "4m", "1h 02m"]);
    expect(whenText("2026-12-10T02:00:00Z")).toMatch(/\(Thu 02:00 UTC\)$/);
    expect(outcomeText({ claims: 1, proven: 0, tokens: 1_500_000 })).toBe("1 claim, 0 proven, 1.5M tokens"); expect(outcomeText({})).toBe("");
    expect(staleText(at(23), NOW)).toBe("No update for 23 min; the worker may have stopped.");
    expect(lastLine({ run_key: "r", target: "SYNTHETIC Vault", platform: "Sherlock", mode: "live", started_at: at(400), finished_at: at(300), stage: "done", counts: { claims: 2, proven: 1 }, message: "m" }, new Date(NOW)))
      .toBe("Last hunt: SYNTHETIC Vault · finished · 2 claims, 1 proven · 5 h ago");
    expect(tickerLines(run()).map((x) => x.message)).toEqual(["Replaying claim 2", "Measuring the loss", "Replaying claim 1", "Chaining two leads", "Reading Vault.sol", "Cloned and built"]);
  });
});

describe("Live hunt: the view", () => {
  it("running: title, PRACTICE pill, target and platform, the strip, counters, files bar, ticker, elapsed time and the live line", async () => {
    const { el, calls } = await mount([live()]);
    expect(calls).toEqual(["/v1/hunts/live"]);
    expect(el.querySelector(".lh-title")!.textContent).toBe("LIVE HUNT");
    expect(el.querySelector(".lh-pill")!.textContent).toBe("PRACTICE");
    expect(el.querySelector(".lh-target")!.textContent).toBe("SYNTHETIC VaultSherlock");
    expect([...el.querySelectorAll(".lh-strip .ag")].map((b) => `${b.className}:${b.textContent}`)).toEqual(["ag done:PICK✓ 10m", "ag done:HUNT✓ 15m", "ag run:PROVE5m", "ag wait:JUDGEqueued", "ag wait:SEALqueued", "ag wait:GRADEqueued", "ag wait:LEARNqueued"]);
    expect([...el.querySelectorAll(".lh-c")].map((c) => c.textContent)).toEqual(["3CLAIMS", "1PROVEN", "—CERTAIN", "—PROBABLE", "7LEADS", "1.2MTOKENS"]);
    expect(el.querySelector(".lh-c b")!.getAttribute("data-src")).toBe(`GET /v1/hunts/live @ ${at(0)}`);
    expect(el.querySelector(".lh-bar-l")!.textContent).toBe("9 of 12 files");
    expect(el.querySelectorAll(".lh-tick li")).toHaveLength(6);
    expect(el.querySelector(".lh-tick li")!.textContent).toMatch(/Replaying claim 2$/);
    expect(el.querySelector(".lh-el")!.textContent).toBe("30m 00s");
    expect(el.querySelector(".lh-fresh")!.textContent).toBe("Live: refreshed just now; server time 2026-12-09 10:00:00 UTC; refreshes every 10 s while this tab is open.");
    expect(el.classList.contains("is-stale")).toBe(false);
  });
  it("updates in place: the same nodes, a new ticker line slides in, the clock ticks every second", async () => {
    const next = live({ now: at(-0.5), run: run({ counts: { claims: 4, proven: 2, leads: 7, tokens: 1_300_000 }, last_at: at(-0.5),
      events: [...run().events, { at: at(-0.5), stage: "prove", message: "Claim 3 replayed" }] }) });
    const m = await mount([live(), next]);
    const box = m.el.querySelector(".lh-strip .ag")!; const counter = m.el.querySelector(".lh-c")!; const oldLine = m.el.querySelector(".lh-tick li")!;
    await m.poll();
    expect(m.el.querySelector(".lh-strip .ag")).toBe(box); expect(m.el.querySelector(".lh-c")).toBe(counter);
    expect(counter.textContent).toBe("4CLAIMS");
    const lines = [...m.el.querySelectorAll(".lh-tick li")];
    expect(lines[0]!.textContent).toMatch(/Claim 3 replayed$/); expect(lines[1]).toBe(oldLine); expect(lines).toHaveLength(6);
    m.second(); expect(m.el.querySelector(".lh-el")!.textContent).toBe("30m 31s"); // the server said 30 s later, then one second ticked
  });
  it("LIVE mode, stale: an amber line, the pulse stops", async () => {
    const { el } = await mount([live({ run: run({ mode: "live", stale: true, last_at: at(23) }) })]);
    expect(el.querySelector(".lh-pill")!.textContent).toBe("LIVE"); expect(el.classList.contains("is-livemode")).toBe(true);
    expect(el.classList.contains("is-stale")).toBe(true);
    expect(el.querySelector(".lh-stale")!.textContent).toBe("No update for 23 min; the worker may have stopped.");
    expect(el.querySelector(".lh-strip .ag.run")!.classList.contains("is-still")).toBe(true);
  });
  it("no files total: no bar; no counts: dashes, never a made-up zero", async () => {
    const { el } = await mount([live({ run: run({ files_total: null, files_done: null, counts: {} }) })]);
    expect((el.querySelector(".lh-bar") as HTMLElement).hidden).toBe(true);
    expect([...el.querySelectorAll(".lh-c b")].map((b) => b.textContent)).toEqual(["—", "—", "—", "—", "—", "—"]);
  });
  it("idle: one calm card with the next hunt (never invented) and the last finished hunt linking to Hunts", async () => {
    const f = { run_key: "r", target: "SYNTHETIC Vault", platform: "Sherlock", mode: "practice" as const, started_at: at(400), finished_at: at(300), stage: "done" as const, counts: { claims: 2, proven: 1 }, message: "m" };
    const { el } = await mount([live({ run: null, last_finished: f, next_run_at: "2026-12-10T02:00:00Z" })]);
    expect(el.querySelector(".lh-idle-t")!.textContent).toBe("No hunt running.");
    expect(el.querySelector(".lh-next")!.textContent).toMatch(/^Next hunt: .+ \(Thu 02:00 UTC\)$/);
    expect(el.querySelector("a.lh-last")!.getAttribute("href")).toBe("#/hunts");
    expect(el.querySelector("a.lh-last")!.textContent).toBe("Last hunt: SYNTHETIC Vault · finished · 2 claims, 1 proven · 5 h ago›");
    const bare = await mount([live({ run: null })]);
    expect((bare.el.querySelector(".lh-next") as HTMLElement).hidden).toBe(true); expect(bare.el.querySelector("a.lh-last")).toBeNull();
    expect(bare.el.textContent).not.toMatch(/Next hunt/);
  });
  it("names an uninstalled feed and an unreadable one plainly", async () => {
    expect((await mount([{ now: at(0), run: null, last_finished: null, next_run_at: null, installed: false }])).el.querySelector(".lh-idle-t")!.textContent).toBe("Live hunt feed not installed yet.");
    expect((await mount([new Error("down")])).el.querySelector(".lh-idle-t")!.textContent).toMatch(/^The live hunt feed could not be read \(/);
    expect((await mount([{ nonsense: true }])).el.querySelector(".lh-idle-t")!.textContent).toMatch(/^The live hunt feed could not be read/);
  });
  it("switches from running to idle when the run finishes, and back", async () => {
    const m = await mount([live(), live({ run: null, next_run_at: null }), live()]);
    expect(m.el.querySelector(".lh-run")).not.toBeNull();
    await m.poll(); expect(m.el.querySelector(".lh-run")).toBeNull(); expect(m.el.querySelector(".lh-idle-t")!.textContent).toBe("No hunt running.");
    await m.poll(); expect(m.el.querySelector(".lh-run")).not.toBeNull();
  });
  it("puts text in through textContent only: markup in a record stays text", async () => {
    const { el } = await mount([live({ run: run({ target: "<img src=x onerror=alert(1)>", events: [{ at: at(1), stage: "hunt", message: "<b>bold</b>" }] }) })]);
    expect(el.querySelector("img, b b")).toBeNull(); expect(el.querySelector(".lh-target b")!.textContent).toBe("<img src=x onerror=alert(1)>");
    const src = readFileSync(join(__dirname, "..", "src", "live-hunt.ts"), "utf8");
    expect(src).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML/);
  });
});
