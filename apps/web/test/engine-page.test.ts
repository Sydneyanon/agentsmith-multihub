// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ENGINE_LINKS, funnelModel, funnelSection, improvingSection, renderEngine, scorecardSection } from "../src/view-engine.js";
import { heroModel, brainHero } from "../src/brain-hero.js";
import { renderRoute, navSection } from "../src/main.js";
import { parseHash } from "../src/router.js";
import { NAV } from "../src/vocab.js";
import type { Brain, Forge } from "../src/view-brain.js";
import type { LoopData, LoopImprovement } from "../src/view-loop.js";
import type { OverviewInputs } from "../src/overview.js";
import type { EngineEvaluation, Mission } from "../src/types.js";
import type { Ctx } from "../src/ctx.js";

// Fixtures: the committed brain/forge fixtures and made-up records in the real shapes of GET /v1/loop, /v1/mission and /v1/engine/evaluation.
const fx = <T>(n: string): T => JSON.parse(readFileSync(join(__dirname, "fixtures", `${n}.json`), "utf8")) as T;
const B = fx<Brain>("brain"); const FORGE = fx<Forge>("forge");
const flush = () => new Promise((r) => setTimeout(r, 0));
const quiet = () => brainHero({ reducedMotion: true, raf: () => 1, caf: () => {}, timeout: () => 0 });
beforeAll(() => { HTMLCanvasElement.prototype.getContext = (() => null) as never; });
const imp = (id: string, verdict: string | null, sentinel: boolean): LoopImprovement => ({ id, title: id, target: "", problem: "p", hypothesis: "", candidate: "", baseline: "", prereg: null, state: verdict === "pass" ? "passed" : verdict === "fail" ? "failed" : "testing",
  maturity: "proposed", verdict, security_capability: true, metrics: {}, result_path: null, sentinel: sentinel ? { verdict: "confirmed", path: "p", reviewer: "r" } : null, approval: "not_requested", blocked_by: null, history: [], notes: [] });
const loop = (improvements: LoopImprovement[], active = 0): LoopData => ({ generated_at: B.generated_at, now: B.generated_at, stale: false, age_hours: 1, overall: "closed", idle: true, broken_at: { stages: [], connections: [] },
  stages: [], connections: [], efficiency: { operational: { registered: 4, closed: 3, value: 0.75, enough_data: true, label: "3 of 4", calculation: "c", parts: [] }, security: { active, awaiting_approval: [], rule: "r" } },
  improvements, experience: [], retrievals: [], weaknesses: [], components: [], priorities: [], audit: "eval/loop/AUDIT.md", rule: "r" });
const mission = { generated_at: B.generated_at, scout: { sweeping: false, last_run: null, recent_runs: [], next_due_at: null, sources: [], totals: { programmes: 422, active_or_reported: 300, new_7d: 5 } } } as unknown as Mission;
const inputs = (over: Partial<OverviewInputs> = {}): OverviewInputs => ({ now: Date.parse(B.generated_at), mission, board: null, autopilot: null, brain: B, evaluation: null,
  loop: loop([imp("LX-1", "pass", true), imp("LX-2", "fail", true), imp("LX-3", null, false)], 1), library: null, forge: FORGE, ...over });

describe("Engine: one page instead of Loop, Brain and Sentinel on More", () => {
  it("is routed at #/engine, belongs to More, and is titled Engine", () => {
    expect(parseHash("#/engine").name).toBe("engine"); expect(navSection(parseHash("#/engine"))).toBe("more");
    expect(NAV.find((n) => n.id === "engine")).toMatchObject({ label: "Engine", hash: "#/engine", hidden: true });
    const ctx = { go: () => undefined, api: { get: () => new Promise(() => undefined) } } as unknown as Ctx;
    expect(renderRoute(ctx, parseHash("#/engine")).querySelector("h1")!.textContent).toBe("Engine");
  });
  it("the old routes still work: Brain, its stage pages and lead traces, Loop and Sentinel, each with a small way back to Engine", () => {
    const ctx = { go: () => undefined, api: { get: () => new Promise(() => undefined) } } as unknown as Ctx;
    for (const h of ["#/brain", "#/brain/adjudication", "#/loop", "#/engines", "#/engines/structural"]) {
      const el = renderRoute(ctx, parseHash(h)); expect(el.querySelector("h1"), h).not.toBeNull();
      expect(el.querySelector('a.back-link[href="#/engine"]'), h).not.toBeNull(); expect(el.querySelector("canvas"), h).toBeNull(); // the big picture is on Engine only
    }
    expect(renderRoute(ctx, parseHash("#/brain/trace/abc")).querySelector("h1")!.textContent).toBe("AgentSmith Brain");
  });
  it("links one tap deeper to the bug records, the verdict queue, the loop history and the Sentinel cards", () => {
    expect(ENGINE_LINKS.map((l) => l.href)).toEqual(["#/brain", "#/brain/adjudication", "#/loop", "#/engines"]);
    for (const l of ENGINE_LINKS) expect(l.what.length).toBeGreaterThan(20);
  });
});

describe("Engine: the page, top to bottom", () => {
  it("status line, the picture once at full size, then the funnel, Is it improving, the scorecard and the deeper links", async () => {
    const replies: Record<string, unknown> = { "/v1/brain": B, "/v1/brain/forge": FORGE, "/v1/mission": mission, "/v1/loop": loop([imp("LX-1", "pass", true)]) };
    const ctx = { go: () => undefined, api: { get: (p: string) => (p in replies ? Promise.resolve(replies[p]) : Promise.reject(new Error("not served"))) } } as unknown as Ctx;
    const el = renderEngine(ctx, { hero: quiet() }); document.body.replaceChildren(el);
    for (let i = 0; i < 8; i++) await flush();
    expect(el.querySelectorAll("canvas.bnh-canvas")).toHaveLength(1);
    expect(el.querySelector(".bnh")!.closest(".td-hero")).toBeNull(); // full size: not Today's compact strip
    expect(el.querySelector(".ov-status")!.textContent).toMatch(/records in the last 24 hours/);
    const order = [...el.querySelectorAll(".en > *")].map((x) => x.getAttribute("aria-label") ?? x.className);
    expect(order).toEqual(["ov", "Where things drop out", "Is it improving", "Engine scorecard", "One tap deeper"]);
    expect(el.querySelector('[aria-label="Engine scorecard"]')!.textContent).toContain("The engine evaluation could not be read.");
    document.body.replaceChildren();
  });
});

describe("Engine: the funnel", () => {
  it("uses the picture's own counts, in the loop's order, and gives a share only where both counts are of the same thing", () => {
    const i = inputs(); const f = funnelModel(B, FORGE, i);
    const pic = heroModel(B, FORGE, null, { mission, loop: i.loop });
    for (const r of [...f.bug, ...f.change]) expect(r.count).toBe(pic.regions.find((x) => x.key === r.key)!.records);
    expect(f.bug.map((r) => r.key)).toEqual(["lead", "challenge", "reproduction", "adjudication", "experience"]);
    expect(f.change.map((r) => r.key)).toEqual(["forge", "proposals", "sentinel", "engines"]);
    expect(f.collect!.records).toBe(422);
    const share = (k: string) => [...f.bug, ...f.change].find((r) => r.key === k)!.share;
    expect(share("challenge")).toMatchObject({ n: 49, of: 58 }); expect(share("reproduction")).toMatchObject({ n: 6, of: 49 });
    expect(share("adjudication")).toMatchObject({ n: 3, of: 14 }); // 3 verdicts, 11 leads still waiting for a person
    expect(share("lead")).toBeNull(); expect(share("experience")).toBeNull(); expect(share("forge")).toBeNull();
    expect(share("sentinel")).toMatchObject({ n: 2, of: 3 }); expect(share("engines")).toMatchObject({ n: 1, of: 2 });
  });
  it("draws plain bars with the count and the share; a stage with no record says no records; an unread record says so", () => {
    const el = funnelSection(inputs());
    const row = (k: string) => el.querySelector(`li[data-stage="${k}"]`)!;
    expect(row("challenge").querySelector(".en-n")!.textContent).toBe("61 checks");
    expect(row("challenge").querySelector(".en-share")!.textContent).toBe("84% · 49 of 58 leads got an automatic check");
    expect(row("adjudication").querySelector(".en-share")!.textContent).toBe("21% · 3 of 14 leads that reached you have your verdict");
    expect(row("challenge").querySelector(".en-bar i")!.getAttribute("style")).toMatch(/width: ?100%/);
    const none = funnelSection(inputs({ loop: loop([]) }));
    expect(none.querySelector('li[data-stage="proposals"] .en-n')!.textContent).toBe("no records");
    expect(none.querySelector('li[data-stage="proposals"]')!.classList.contains("is-dark")).toBe(true);
    expect(none.querySelector('li[data-stage="sentinel"] .en-share')!.textContent).toBe("Nothing reached the step before.");
    expect(funnelSection(inputs({ loop: null })).querySelector('li[data-stage="proposals"] .en-n')!.textContent).toBe("no data");
    expect(funnelSection(inputs({ brain: null })).textContent).toContain("The Brain record could not be read");
  });
});

describe("Engine: is it improving, and the scorecard", () => {
  it("the loop record's figures, without a trend line; an unread record says so", () => {
    const el = improvingSection(inputs());
    expect(el.querySelectorAll(".ov-card")).toHaveLength(2); expect(el.querySelector('.ov-card[data-card="found"]')).toBeNull();
    expect(el.textContent).toContain("1 passed their test, 1 failed, 1 not graded yet.");
    expect(el.textContent).toContain("75% (3 of 4 attempts went through every record-keeping step).");
    expect(el.querySelector("svg, canvas, polyline")).toBeNull();
    expect(improvingSection(inputs({ loop: null })).textContent).toContain("Experiment results so far: the loop record could not be read.");
  });
  it("names the engines with a measured result and those with none, linking each to its Sentinel card", () => {
    const meas = { metric: "recall", numerator: 12, denominator: 38, value: 12 / 38, engine_version: "s-1", recorded_on: "2026-12-01", label: "ESTIMATE", source: { path: "p" } };
    const comp = (id: string, measured: boolean) => ({ component: { id, name: id.toUpperCase(), integration: "integrated" }, metrics: [{ metric: "recall", applicable: true, status: measured ? "measured" : "not_measured", measurements: measured ? [meas] : [] }] });
    const e = { generated_at: B.generated_at, metrics: [{ id: "recall", label: "Real bugs found" }], components: [comp("structural", true), comp("slither", false), comp("apex", false)] } as unknown as EngineEvaluation;
    const el = scorecardSection(e);
    expect(el.querySelector(".en-lede")!.textContent).toBe("1 of 3 engines and services have a measured result. There is no overall score.");
    expect(el.querySelector(".en-score a")!.getAttribute("href")).toBe("#/engines/structural");
    expect(el.querySelector(".en-score")!.textContent).toBe("STRUCTURALReal bugs found: 31.6% (12 of 38)ESTIMATE");
    expect([...el.querySelectorAll("p a.link")].map((a) => a.getAttribute("href"))).toEqual(["#/engines/slither", "#/engines/apex"]);
    expect(scorecardSection(null).textContent).toContain("could not be read");
  });
});
