// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { chainList, loopChain, renderLoopData, renderLoopBody, HEALTH, type LoopData } from "../src/view-loop.js";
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
const steps = (d: LoopData, sel: string | null = null) => chainList(d, sel, () => {});
const stepOf = (el: Element, id: string) => el.querySelector(`[data-step="${id}"]`)!.textContent!;

describe("Loop page", () => {
  it("is in the navigation and routed", () => {
    expect(NAV.find((n) => n.id === "loop")).toMatchObject({ hash: "#/loop" }); expect(parseHash("#/loop").name).toBe("loop");
  });
  it("has no starfield: the page opens with the shared status, brain picture and three cards; the 8-step loop is a text list under Details", () => {
    const el = renderLoopData(view(), null, () => {});
    expect(el.querySelector("canvas.plc-canvas")).toBeNull(); expect(el.querySelector(".plc")).toBeNull();
    expect(el.querySelector(".ov > .ov-status")).not.toBeNull(); expect(el.querySelectorAll(".ov-card")).toHaveLength(3);
    const det = el.querySelector<HTMLDetailsElement>("details.ov-details")!; expect(det.open).toBe(false);
    expect(det.querySelectorAll(".loop-steps > li")).toHaveLength(8);
  });
  it("a failed stage reads Failed with a symbol, not colour alone", () => {
    const el = steps(view({ test: "broken" }, { "test->sentinel": "broken" }));
    expect(stepOf(el, "test")).toContain(`${HEALTH.broken.symbol} ${HEALTH.broken.label}`); expect(stepOf(steps(view()), "test")).toContain(HEALTH.working.label);
  });
  it("waiting for approval is shown as Waiting for you with its own symbol", () => {
    expect(stepOf(steps(view({ apply: "waiting" })), "apply")).toContain(`${HEALTH.waiting.symbol} Waiting for you`);
  });
  it("the chain model keeps the ledger health: a stage with no record is not green", () => {
    const d = view({ learn: "unverified" }); d.stages.find((x) => x.id === "learn")!.last = null;
    const m = loopChain(d, NOW); expect(m.stages.find((x) => x.id === "learn")!.status).toBe("unknown"); expect(m.stages.find((x) => x.id === "investigate")!.status).toBe("working");
    expect(m.edges.filter((e) => e.flowing)).toHaveLength(0);
  });
  it("clicking a step selects it; its evidence shows in the improvement-loop section; stale data is announced", () => {
    let picked = ""; const el = chainList(view(), null, (id) => { picked = id; });
    el.querySelector<HTMLButtonElement>('[data-step="sentinel"] button')!.click(); expect(picked).toBe("sentinel");
    expect(renderLoopData(view(), null, () => {}).textContent).not.toContain("ev/sentinel.json");
    const open = renderLoopBody({ now: NOW, mission: null, board: null, autopilot: null, brain: null, evaluation: null, loop: view(), library: null }, null, () => {}, "sentinel");
    expect(open.querySelector('[data-detail="sentinel"]')!.textContent).toContain("ev/sentinel.json");
    expect(renderLoopData(view({}, {}, { stale: true, age_hours: 130 }), null, () => {}).querySelector('[role="alert"]')!.textContent).toMatch(/Stale/);
  });
  it("keeps 'process ran' apart from 'proven': the banner says Not yet, graded attempts are listed but never counted", () => {
    const d = view({}, {}, { efficiency: { ...view().efficiency, security: { active: 0, awaiting_approval: ["LX-0001"], graded: { pass: ["LX-0001"], fail: ["LX-0005", "LX-0006"], insufficient: [], inconclusive: [] }, rule: "r" } } });
    const el = renderLoopData(d, null, () => {});
    // no scoreboard reply here: the card says Can't tell, and a graded PASS (LX-0001) is never shown as an improvement
    expect(el.querySelector('.ov-card[data-card="better"] .ov-v')!.textContent).toBe("Can't tell");
    expect(el.querySelector('.ov-card[data-card="better"] .ov-more')!.textContent).toContain("Proven improvements: 0.");
    const g = el.querySelector(".loop-graded")!;
    expect(g.getAttribute("data-graded")).toBe("3"); expect(g.textContent).toMatch(/1 pass.*2 fail/); expect(g.textContent).toMatch(/Graded is not proven/);
    expect(el.textContent).not.toMatch(/Loop efficiency/); expect(el.textContent).toMatch(/Process completion \(not bug finding\)/);
  });
  it("process completion says 'Not enough data' rather than a number when thin", () => {
    expect(renderLoopData(view(), null, () => {}).querySelector(".loop-bar")!.textContent).toBe("Not enough data");
  });
  it("styles stop all motion under prefers-reduced-motion", () => {
    const css = readFileSync(join(__dirname, "../public/styles.css"), "utf8");
    expect(css).toMatch(/prefers-reduced-motion: reduce/); expect(readFileSync(join(__dirname, "../src/brain-hero.ts"), "utf8")).toMatch(/prefersReduced\(\)/);
  });
});
