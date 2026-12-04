// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { loopRing, renderLoopData, HEALTH, type LoopData } from "../src/view-loop.js";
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
const healthOf = (svg: Element, stage: string) => svg.querySelector(`[data-stage="${stage}"]`)!.getAttribute("data-health");

describe("Loop tab", () => {
  it("is in the navigation and routed", () => {
    expect(NAV.find((n) => n.id === "loop")).toMatchObject({ hash: "#/loop" }); expect(parseHash("#/loop").name).toBe("loop");
  });
  it("draws eight segments and eight connections; idle draws no moving element", () => {
    const svg = loopRing(view(), () => {});
    expect(svg.querySelectorAll(".ring-seg")).toHaveLength(8); expect(svg.querySelectorAll(".ring-conn")).toHaveLength(8);
    expect(svg.querySelectorAll(".conn-pulse, animateMotion")).toHaveLength(0);
    expect(svg.querySelector(".conn-feedback")!.getAttribute("data-health")).toBe("healthy");
  });
  it("a failed stage is drawn cut at that stage and connection; the recovered state is whole again", () => {
    const svg = loopRing(view({ test: "broken" }, { "test->sentinel": "broken" }), () => {});
    expect(healthOf(svg, "test")).toBe("broken"); expect(svg.querySelector('[data-conn="test->sentinel"]')!.getAttribute("data-health")).toBe("broken");
    expect(svg.querySelectorAll('.ring-seg[data-health="broken"]')).toHaveLength(1);
    expect(svg.querySelector('[data-stage="test"] .seg-symbol')!.textContent).toBe("✕"); // a symbol, not colour alone
    expect(svg.querySelector('[data-conn="test->sentinel"] .conn-mark')!.textContent).toBe("✕");
    const again = loopRing(view(), () => {});
    expect(healthOf(again, "test")).toBe("working"); expect(again.querySelectorAll('[data-health="broken"]')).toHaveLength(0);
  });
  it("waiting for approval is shown as Waiting with its own symbol", () => {
    const svg = loopRing(view({ apply: "waiting" }), () => {});
    expect(healthOf(svg, "apply")).toBe("waiting"); expect(svg.querySelector('[data-stage="apply"] .seg-symbol')!.textContent).toBe(HEALTH.waiting.symbol);
  });
  it("only a running stage animates, and only on its healthy connections", () => {
    const svg = loopRing(view({ observe: "running" }), () => {});
    const moving = [...svg.querySelectorAll(".ring-conn")].filter((g) => g.querySelector(".conn-pulse")).map((g) => g.getAttribute("data-conn"));
    expect(moving.sort()).toEqual(["investigate->observe", "observe->learn"]);
  });
  it("clicking a segment opens its evidence; stale data is announced", () => {
    let picked = ""; const svg = loopRing(view(), (id) => { picked = id; });
    svg.querySelector('[data-stage="sentinel"]')!.dispatchEvent(new Event("click")); expect(picked).toBe("sentinel");
    expect(renderLoopData(view(), "sentinel", () => {}).querySelector('[data-detail="sentinel"]')!.textContent).toContain("ev/sentinel.json");
    expect(renderLoopData(view({}, {}, { stale: true, age_hours: 130 }), null, () => {}).querySelector('[role="alert"]')!.textContent).toMatch(/Stale/);
  });
  it("keeps 'connected' apart from 'proven': the ring core shows both, and graded attempts are listed but never counted", () => {
    const d = view({}, {}, { efficiency: { ...view().efficiency, security: { active: 0, awaiting_approval: ["LX-0001"], graded: { pass: ["LX-0001"], fail: ["LX-0005", "LX-0006"], insufficient: [], inconclusive: [] }, rule: "r" } } });
    const svg = loopRing(d, () => {});
    expect(svg.querySelector('[data-core="operational"]')!.textContent).toBe("8 of 8 links carry output");
    expect(svg.querySelector('[data-core="security"]')!.textContent).toBe("0 proven security improvements");
    const g = renderLoopData(d, null, () => {}).querySelector(".loop-graded")!;
    expect(g.getAttribute("data-graded")).toBe("3"); expect(g.textContent).toMatch(/1 pass.*2 fail/); expect(g.textContent).toMatch(/Graded is not proven/);
  });
  it("efficiency says 'Not enough data' rather than a number when thin", () => {
    expect(renderLoopData(view(), null, () => {}).querySelector(".loop-bar")!.textContent).toBe("Not enough data");
  });
  it("styles stop all motion under prefers-reduced-motion", () => {
    const css = readFileSync(join(__dirname, "../public/styles.css"), "utf8");
    expect(css).toMatch(/prefers-reduced-motion: reduce\) \{ \.conn-pulse \{ display: none; \}/);
  });
});
