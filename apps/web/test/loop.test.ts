// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loopChain, renderLoopData, renderLoopBody, HEALTH, type LoopData } from "../src/view-loop.js";
import { pipelineVisual } from "../src/pipeline.js";
import { parseHash } from "../src/router.js";
import { NAV } from "../src/vocab.js";

// Fixture LoopData only (the shape GET /v1/loop serves); the derivation itself is tested in apps/api/src/brain/loop/loop.test.ts.
const IDS = ["investigate", "observe", "learn", "weaknesses", "improve", "test", "sentinel", "apply"];
function view(health: Record<string, string> = {}, conn: Record<string, string> = {}, over: Partial<LoopData> = {}): LoopData {
  const stages = IDS.map((id) => ({ id, label: id, short: id, health: (health[id] ?? "working") as LoopData["stages"][number]["health"], since: "2026-12-04T10:00:00.000Z", reason: `${id} reason`,
    last: { id: `${id}-1`, at: "2026-12-04T10:00:00.000Z", detail: "d", evidence: [`ev/${id}.json`], kind: "completed" } }));
  const connections = IDS.map((id, i) => ({ from: id, to: IDS[(i + 1) % 8]!, health: (conn[`${id}->${IDS[(i + 1) % 8]}`] ?? "healthy") as LoopData["connections"][number]["health"], reason: "r", feedback: i === 7 }));
  const running = stages.some((x) => x.health === "running"); const broken = stages.filter((x) => x.health === "broken").map((x) => x.id);
  return { generated_at: "2026-12-04T19:00:00.000Z", now: "2026-12-04T20:00:00.000Z", stale: false, age_hours: 1, overall: broken.length ? "broken" : running ? "running" : "closed", idle: !running,
    broken_at: { stages: broken, connections: connections.filter((c) => c.health === "broken").map((c) => `${c.from}->${c.to}`) }, stages, connections,
    efficiency: { operational: { registered: 1, closed: 0, value: null, enough_data: false, label: "Not enough data: 1 of the 3 registered cycles needed", calculation: "closed / registered", parts: [] },
      security: { active: 0, awaiting_approval: [], rule: "r" } },
    improvements: [], experience: [], retrievals: [], weaknesses: [], components: [], priorities: [], audit: "eval/loop/AUDIT.md", rule: "Read-only.", ...over };
}

const NOW = Date.parse("2026-12-04T20:00:00.000Z");
const ring = (d: LoopData) => pipelineVisual(loopChain(d, NOW), { cols: 4 });
const healthOf = (svg: Element, stage: string) => svg.querySelector(`[data-stage="${stage}"]`)!.getAttribute("data-status");

describe("Loop page", () => {
  it("is in the navigation and routed", () => {
    expect(NAV.find((n) => n.id === "loop")).toMatchObject({ hash: "#/loop" }); expect(parseHash("#/loop").name).toBe("loop");
  });
  it("draws eight stages and eight links in the neuron style; idle draws no moving element", () => {
    const svg = ring(view());
    expect(svg.querySelectorAll(".pl-node")).toHaveLength(8); expect(svg.querySelectorAll(".pl-link")).toHaveLength(8);
    expect(svg.querySelectorAll(".pl-cluster")).toHaveLength(8); // each stage is a small cluster of neurons, like a Brain region
    expect(svg.querySelectorAll(".pl-pulse, animateMotion")).toHaveLength(0);
    expect(svg.querySelector('[data-link="apply->investigate"]')!.getAttribute("data-live")).toBe("true");
  });
  it("a failed stage is drawn failed with a symbol, not colour alone; a recovered ledger is whole again", () => {
    const svg = ring(view({ test: "broken" }, { "test->sentinel": "broken" }));
    expect(healthOf(svg, "test")).toBe("failed"); expect(svg.querySelector('[data-link="test->sentinel"]')!.getAttribute("data-live")).toBe("false");
    expect(svg.querySelector('[data-stage="test"] .pl-state')!.textContent).toMatch(/✕ Failed/);
    expect(healthOf(ring(view()), "test")).toBe("working");
  });
  it("waiting for approval is shown as Waiting for you with its own symbol", () => {
    const svg = ring(view({ apply: "waiting" }));
    expect(healthOf(svg, "apply")).toBe("waiting"); expect(svg.querySelector('[data-stage="apply"] .pl-state')!.textContent).toContain(HEALTH.waiting.symbol);
  });
  it("only a running stage animates, and only along its live links", () => {
    const svg = ring(view({ observe: "running" }));
    const moving = [...svg.querySelectorAll(".pl-link")].filter((g) => g.querySelector(".pl-pulse")).map((g) => g.getAttribute("data-link"));
    expect(moving.sort()).toEqual(["investigate->observe", "observe->learn"]);
  });
  it("a stage drawn green is one whose latest event completed; stages with no record are not green", () => {
    const d = view({ learn: "unverified" }); d.stages.find((x) => x.id === "learn")!.last = null;
    const svg = ring(d);
    expect(healthOf(svg, "learn")).toBe("unknown"); expect(svg.querySelector('[data-stage="learn"] .pl-core')!.getAttribute("fill")).not.toBe("#3be38a");
    expect(svg.querySelector('[data-stage="investigate"] .pl-core')!.getAttribute("fill")).toBe("#3be38a");
  });
  it("clicking a stage selects it; its evidence shows in the improvement-loop fold; stale data is announced", () => {
    let picked = ""; const svg = pipelineVisual(loopChain(view(), NOW), { cols: 4, onSelect: (id) => { picked = id; } });
    svg.querySelector('[data-stage="sentinel"]')!.dispatchEvent(new Event("click")); expect(picked).toBe("sentinel");
    expect(renderLoopData(view(), null, () => {}).textContent).not.toContain("ev/sentinel.json");
    const open = renderLoopBody({ now: NOW, mission: null, board: null, autopilot: null, brain: null, evaluation: null, loop: view(), library: null }, null, () => {}, "sentinel");
    expect(open.querySelector('[data-detail="sentinel"]')!.textContent).toContain("ev/sentinel.json");
    expect(renderLoopData(view({}, {}, { stale: true, age_hours: 130 }), null, () => {}).querySelector('[role="alert"]')!.textContent).toMatch(/Stale/);
  });
  it("keeps 'process ran' apart from 'proven': the banner says Not yet, graded attempts are listed but never counted", () => {
    const d = view({}, {}, { efficiency: { ...view().efficiency, security: { active: 0, awaiting_approval: ["LX-0001"], graded: { pass: ["LX-0001"], fail: ["LX-0005", "LX-0006"], insufficient: [], inconclusive: [] }, rule: "r" } } });
    const el = renderLoopData(d, null, () => {});
    expect(el.querySelector(".answer-a")!.textContent).toBe("Not yet: 0 improvements proven.");
    const g = el.querySelector(".loop-graded")!;
    expect(g.getAttribute("data-graded")).toBe("3"); expect(g.textContent).toMatch(/1 pass.*2 fail/); expect(g.textContent).toMatch(/Graded is not proven/);
    expect(el.textContent).not.toMatch(/Loop efficiency/); expect(el.textContent).toMatch(/Process completion \(not bug finding\)/);
  });
  it("process completion says 'Not enough data' rather than a number when thin", () => {
    expect(renderLoopData(view(), null, () => {}).querySelector(".loop-bar")!.textContent).toBe("Not enough data");
  });
  it("styles stop all motion under prefers-reduced-motion", () => {
    const css = readFileSync(join(__dirname, "../public/styles.css"), "utf8");
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{ \.pl-pulse \{ display: none; \}/);
  });
});
