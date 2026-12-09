// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { brainHero, engineProposals, heroModel, LIVE_CAP, RING, RING_SPARK, ringHop, stepLabel, type TractKey } from "../src/brain-hero.js";
import { needsYou, overviewCards, overviewTop, questionCards, statusLine, type OverviewInputs } from "../src/overview.js";
import type { Brain, Forge } from "../src/view-brain.js";
import type { LoopData, LoopImprovement } from "../src/view-loop.js";
import type { Mission } from "../src/types.js";

// The merged picture (Brain and Loop tabs): the whole loop as brain regions threaded by one ring, sparks only from stored records.
const fixture = <T,>(f: string): T => JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", f), "utf8")) as T;
const B = fixture<Brain>("brain.json"); const FORGE = fixture<Forge>("forge.json"); // generated_at 2026-12-03T08:00:00Z, window 24 h
const IN = "2026-12-03T02:00:00Z"; const OUT = "2026-11-29T02:00:00Z"; // inside / outside the window
beforeAll(() => { HTMLCanvasElement.prototype.getContext = (() => null) as never; });

const mission = (runs: Array<[string, string | null]>, programmes = 143): Mission => ({ scout: { sweeping: false, last_run: null, next_due_at: null, sources: [],
  recent_runs: runs.map(([started_at, finished_at], i) => ({ id: `r${i}`, status: "succeeded", started_at, finished_at, started_by: "schedule" })), totals: { programmes, active_or_reported: 0, new_7d: 0 } } } as unknown as Mission);
const imp = (id: string, history: Array<[string, string]>, sentinel = false): LoopImprovement => ({ id, title: id, target: "", problem: "p", hypothesis: "", candidate: "", baseline: "", prereg: null, state: history.at(-1)?.[1] ?? "proposed",
  maturity: "proposed", verdict: null, security_capability: true, metrics: {}, result_path: null, sentinel: sentinel ? { verdict: "fail", path: "x", reviewer: "s" } : null, approval: "none", blocked_by: null,
  history: history.map(([at, state]) => ({ at, state, note: "" })), notes: [] });
const loop = (improvements: LoopImprovement[], active = 0): LoopData => ({ generated_at: "2026-12-03T07:00:00Z", now: "2026-12-03T07:00:00Z", stale: false, age_hours: 1, overall: "closed", idle: true, broken_at: { stages: [], connections: [] },
  stages: [], connections: [], efficiency: { operational: { registered: 0, closed: 0, value: null, enough_data: false, label: "", calculation: "", parts: [] }, security: { active, awaiting_approval: [], rule: "r" } },
  improvements, experience: [], retrievals: [], weaknesses: [], components: [], priorities: [{ rank: 1, title: "Grade LX-0007", why: "w", blocked_by: null }], audit: "a", rule: "r" });

describe("the merged brain: regions and the ring", () => {
  it("the ring threads every region once, in loop order, and closes on Collect", () => {
    expect(RING).toEqual(["collect", "lead", "challenge", "reproduction", "adjudication", "experience", "forge", "proposals", "sentinel", "engines"]);
    const m = heroModel(B, FORGE, null, { mission: mission([]), loop: loop([]) });
    expect(m.regions.map((r) => r.key).sort()).toEqual([...RING].sort());
    // every hop of the ring is a tract (engines -> collect closes it); the two chords (engines -> lead, lessons -> lead) are not ring hops
    const hops = RING.map((k, i) => `${k}-${RING[(i + 1) % RING.length]}`);
    for (const k of hops) expect(m.tracts.find((t) => t.key === k), k).toBeTruthy();
    expect(m.tracts.filter((t) => ringHop(t) < 0).map((t) => t.key).sort()).toEqual(["engines-lead", "experience-lead"]);
  });
  it("the five Brain stages keep their regions and counts; the new regions read the scout and the loop ledger", () => {
    const m = heroModel(B, FORGE, null, { mission: mission([[IN, IN], [OUT, OUT]]), loop: loop([imp("LX-1", [[OUT, "proposed"]], true), imp("LX-2", [[IN, "proposed"]])]) });
    const r = (k: string) => m.regions.find((x) => x.key === k)!;
    for (const st of B.stages) expect([r(st.key).records, r(st.key).recent]).toEqual([st.records, st.fired_24h]);
    expect([r("collect").records, r("collect").recent, r("collect").lit]).toEqual([143, 1, true]); // one scan inside the window, one outside
    expect([r("proposals").records, r("proposals").recent]).toEqual([2, 1]);
    expect([r("sentinel").records, r("sentinel").recent]).toEqual([1, null]); // verdicts carry no time
  });
  it("a missing reply never becomes a number: Collect, Proposals and Sentinel review read dark, with no records and no spark", () => {
    const m = heroModel(B, FORGE, null, {});
    for (const k of ["collect", "proposals", "sentinel"]) { const r = m.regions.find((x) => x.key === k)!; expect([r.records, r.recent, r.lit], k).toEqual([0, null, false]); expect(r.caption).toMatch(/could not be loaded/); }
    for (const k of ["forge-proposals", "proposals-sentinel", "sentinel-engines"]) { const t = m.tracts.find((x) => x.key === k)!; expect([t.fired, t.pulses], k).toEqual([null, 0]); }
    const hero = brainHero({ reducedMotion: true, raf: () => 1, caf: () => {}, timeout: () => 0 }); hero.update(B, FORGE, null);
    expect([...hero.el.querySelectorAll(".bnh-chip.is-dark")].map((c) => (c as HTMLElement).dataset["region"])).toEqual(expect.arrayContaining(["collect", "proposals", "sentinel"]));
  });
});

describe("the merged brain: sparks only from stored records", () => {
  it("a ring hop sparks once per ledger history entry of that hop inside the window, and never for older entries", () => {
    const L = loop([imp("LX-1", [[IN, "proposed"], [IN, "testing"], [IN, "awaiting_sentinel"]]), imp("LX-2", [[OUT, "proposed"], [OUT, "awaiting_sentinel"], [OUT, "active"]]), imp("LX-3", [[IN, "hypothesis"], [IN, "active"]])], 1);
    const m = heroModel(B, FORGE, null, { mission: mission([]), loop: L }); const t = (k: TractKey) => m.tracts.find((x) => x.key === k)!;
    expect([t("forge-proposals").fired, t("proposals-sentinel").fired, t("sentinel-engines").fired]).toEqual([2, 1, 1]);
    const quiet = heroModel(B, FORGE, null, { mission: mission([]), loop: loop([imp("LX-2", [[OUT, "proposed"], [OUT, "awaiting_sentinel"], [OUT, "active"]])], 1) });
    for (const k of ["forge-proposals", "proposals-sentinel", "sentinel-engines"] as TractKey[]) expect(quiet.tracts.find((x) => x.key === k)!.pulses, k).toBe(0);
  });
  it("hops with no linking record never spark, however busy the regions around them are", () => {
    const busy = loop(Array.from({ length: 9 }, (_, i) => imp(`LX-${i}`, [[IN, "proposed"]], true)));
    const m = heroModel(B, FORGE, null, { mission: mission(Array.from({ length: 9 }, () => [IN, IN] as [string, string])), loop: busy });
    for (const k of ["collect-lead", "engines-collect", "experience-forge"] as TractKey[]) { const t = m.tracts.find((x) => x.key === k)!; expect([t.fired, t.pulses], k).toEqual([null, 0]); }
    expect(m.tracts.find((x) => x.key === "forge-proposals")!.pulses).toBe(LIVE_CAP); // 9 in the window, at most 6 drawn; the caption keeps the true count
    expect(m.fired).toBe(B.stages.reduce((a, s) => a + s.fired_24h, 0) + 9 + 9); // the status count is the sum of the stored records of the window
  });
  it("the live state the canvas draws is exactly the model: no tract pulses that the records do not hold", () => {
    const hero = brainHero({ reducedMotion: true, raf: () => 1, caf: () => {}, timeout: () => 0 });
    hero.update(B, FORGE, null, { mission: mission([[IN, IN]]), loop: loop([]) });
    const m = heroModel(B, FORGE, null, { mission: mission([[IN, IN]]), loop: loop([]) });
    expect(hero.state().tractPulses).toEqual(Object.fromEntries(m.tracts.map((t) => [t.key, t.pulses])));
    expect(hero.state().flashes["collect"]).toBe(1); expect(hero.state().flashes["sentinel"]).toBe(0);
  });
});

describe("the visible loop: numbered steps, the strip and the latest record", () => {
  it("steps are numbered 1 to 10 in ring order, and ring sparks are larger than brain dots", () => {
    expect(RING.map(stepLabel)).toEqual(["1 Collect", "2 Leads", "3 Checks", "4 Tests", "5 Your verdicts", "6 Lessons", "7 Forge", "8 Proposals", "9 Measured", "10 Engines"]);
    expect(RING_SPARK).toBeGreaterThan(1);
  });
  it("latest is the stage whose stored record is newest; with no timed record it is null", () => {
    const later = "2026-12-03T07:30:00Z";
    expect(heroModel(B, FORGE, null, { mission: mission([[later, later]]), loop: loop([]) }).latest).toBe("collect");
    const none = heroModel({ ...B, stages: B.stages.map((s) => ({ ...s, last_at: null })) } as Brain, FORGE, null, { mission: null, loop: null });
    expect(none.latest).toBeNull();
  });
  it("the strip lists the ten steps in order, marks the latest, and a tap highlights that region (tap again to clear)", () => {
    const hero = brainHero({ reducedMotion: true, raf: () => 1, caf: () => {}, timeout: () => 0 });
    const later = "2026-12-03T07:30:00Z";
    hero.update(B, FORGE, null, { mission: mission([[later, later]]), loop: loop([]) });
    const steps = [...hero.el.querySelectorAll<HTMLElement>(".bnh-step")];
    expect(steps.map((x) => x.querySelector("button")!.firstChild!.textContent)).toEqual(RING.map(stepLabel));
    expect(steps.filter((x) => x.classList.contains("is-latest")).map((x) => x.dataset["region"])).toEqual(["collect"]);
    const tests = steps.find((x) => x.dataset["region"] === "reproduction")!.querySelector("button")!;
    tests.click();
    expect(hero.el.querySelector(".bnh-step.is-focus")?.getAttribute("data-region")).toBe("reproduction");
    expect(tests.getAttribute("aria-pressed")).toBe("true");
    tests.click();
    expect(tests.getAttribute("aria-pressed")).toBe("false");
  });
});

describe("the Proposals region names the Forge's engine proposals", () => {
  it("extend-existing and new-engine proposals from the Forge record, and a missing Forge reply adds nothing", () => {
    expect(engineProposals(FORGE)).toEqual({ extend: ["reentrancy", "access control", "initializer"], build: ["signature", "arithmetic", "front running", "denial of service", "business logic", "time manipulation"] });
    const cap = heroModel(B, FORGE, null, { mission: mission([]), loop: loop([]) }).regions.find((r) => r.key === "proposals")!.caption;
    expect(cap).toContain("The Forge proposes 9 engine changes from real bugs the engines missed: extend an engine for reentrancy, access control, initializer; a new engine for signature");
    expect(cap).toContain("Proposals only, none built yet.");
    expect(heroModel(B, null, null, { mission: mission([]), loop: loop([]) }).regions.find((r) => r.key === "proposals")!.caption).not.toContain("Forge proposes");
  });
});

describe("the top of the Engine page", () => {
  const inputs = (over: Partial<OverviewInputs> = {}): OverviewInputs => ({ now: Date.parse(B.generated_at), mission: mission([[IN, IN]]), board: null, autopilot: null, brain: B, evaluation: null, loop: loop([]), library: null, forge: FORGE, ...over });
  it("the needs card lists exactly what the status line counts, one line each with its link, never an empty box", () => {
    const L = { ...loop([]), priorities: [] } as LoopData;
    const i = inputs({ loop: L }); const n = needsYou(i).length;
    const top = overviewTop(i, brainHero({ reducedMotion: true, raf: () => 1, caf: () => {}, timeout: () => 0 }));
    expect(n).toBeGreaterThan(0);
    expect(statusLine(i)).toContain(`${n} thing${n === 1 ? "" : "s"} need${n === 1 ? "s" : ""} you.`);
    const items = top.querySelectorAll(".ov-needs li"); expect(items).toHaveLength(n);
    for (const li of items) expect(li.querySelector("a")?.getAttribute("href")).toMatch(/^#\//);
    expect(top.querySelector(".ov-needs h2")!.textContent).toBe(`What needs you? (${n})`);
    expect(top.querySelector("details.ov-needs")).toBeNull(); // not folded: a folded box read as empty on a phone
  });
  it("one status line, then the needs card only when something needs you, then the picture; the question cards render on their own", () => {
    const top = overviewTop(inputs(), brainHero({ reducedMotion: true, raf: () => 1, caf: () => {}, timeout: () => 0 }));
    expect(statusLine(inputs())).toMatch(/^(Collecting|Working|Quiet)\. \d+ records in the last 24 hours\. (Nothing needs you\.|\d+ things? needs? you\.)$/);
    expect(!!top.querySelector(".ov-needs")).toBe(needsYou(inputs()).length > 0);
    const noBrain = overviewTop(inputs({ brain: null }), brainHero({ reducedMotion: true, raf: () => 1, caf: () => {}, timeout: () => 0 }));
    expect(noBrain.querySelector(".ov-needs")).toBeNull(); expect(statusLine(inputs({ brain: null }))).toContain("Nothing needs you.");
    expect(top.querySelector("canvas.bnh-canvas")).not.toBeNull(); expect(top.querySelectorAll(".ov-card")).toHaveLength(0);
    const cards = [...questionCards(inputs()).querySelectorAll(".ov-card")]; expect(cards).toHaveLength(3);
    for (const c of cards) { expect(c.querySelector("h2")!.textContent).toMatch(/\?$/); expect(c.querySelectorAll(".ov-v")).toHaveLength(1); expect(c.querySelector("details.ov-more > summary")!.textContent).toMatch(/^Show more/); }
  });
  const SB = { headline: { caught: 4, of: 31, label: "real past bugs caught", basis: "metric 1" }, generated_at: "2026-12-05T01:58:40Z", commit: "99e82c5040e31b02364e5f28375a342370fdf319", q004_index_sha256: "2fc9e3f3c8be", heldout: false };
  it("every card number is a stored count, and a reply that did not load shows Can't tell, never a number", () => {
    const c = overviewCards(inputs({ scoreboard: SB }));
    expect(c.map((x) => x.value)).toEqual([String(B.stages[0]!.records), "4 of 31", "0"]);
    expect(c[1]!.sentence).toBe("Real past bugs caught. Starting line. No engine change has passed yet.");
    expect(overviewCards(inputs({ scoreboard: SB, loop: loop([], 2) }))[1]!.sentence).toBe("Real past bugs caught. 2 engine changes have passed since.");
    expect(overviewCards(inputs({ brain: null, loop: null })).map((x) => x.value)).toEqual([null, null, null]); // no scoreboard reply either
    const top = questionCards(inputs({ loop: null }));
    expect(top.querySelector('.ov-card[data-card="better"] .ov-v')!.textContent).toBe("Can't tell");
    expect(top.querySelector('.ov-card[data-card="better"] .ov-more')!.textContent).not.toContain("Improvements proven"); // not repeated below the card's own number
  });
});
