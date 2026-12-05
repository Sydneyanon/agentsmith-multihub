// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { AGENT_STAGES, currentStep, liveInvestigationSection, pickRun, runLabel, stepRecord } from "../src/live-investigation.js";
import type { Ctx } from "../src/ctx.js";
import type { InvModel } from "../src/view-investigation.js";
import type { Mission, MissionRun } from "../src/types.js";

// Test fixtures only (made-up runs in the shapes of mission/1 and the investigation model).
const mrun = (id: string, over: Partial<MissionRun> = {}): MissionRun => ({ id, workflow_type: "repository_research", status: "running", created_at: "2026-12-05T08:00:00Z", started_at: "2026-12-05T08:00:00Z",
  repository: `acme/${id}`, bounty_id: null, project_name: null, steps: [{ key: "acquire_repository", status: "succeeded", started_at: null, completed_at: null, live: false }, { key: "analyze_structure", status: "running", started_at: null, completed_at: null, live: true }], ...over });
const inv = (repo: string): InvModel => ({ source: "live", repository: repo, commit: "d".repeat(40), functions: null, leads: [], files: [], events: [],
  steps: [{ key: "acquire_repository", status: "succeeded", ms: 120, live: false, started_at: "2026-12-05T08:00:01Z", completed_at: "2026-12-05T08:00:02Z", attempt: 1 } as InvModel["steps"][number],
    { key: "analyze_structure", status: "running", ms: null, live: true, worker: "w1" }] });
const mission = (active: MissionRun[], last: Mission["current"]["last_finished"] = null) => ({ generated_at: "2026-12-05T08:01:00Z", current: { active, last_finished: last } }) as unknown as Mission;

function fakeCtx(m: () => Mission) {
  const calls: Array<{ method: string; path: string }> = [];
  const api = new Proxy({}, { get: (_t, method: string) => (path: string) => {
    calls.push({ method, path });
    if (method !== "get") return Promise.reject(new Error("not allowed"));
    if (path === "/v1/mission") return Promise.resolve(m());
    const id = /^\/v1\/research\/runs\/([^/]+)\/investigation$/.exec(path)?.[1]; return id ? Promise.resolve(inv(`acme/${id}`)) : Promise.reject(new Error("unexpected"));
  } });
  return { ctx: { api, go: () => {} } as unknown as Ctx, calls };
}
const flush = () => new Promise((r) => setTimeout(r, 0));
const mount = (ctx: Ctx) => { const timers: Array<() => void> = []; const el = liveInvestigationSection(ctx, { schedule: (f) => { timers.push(f); }, visible: () => true }); document.body.replaceChildren(el); return { el, timers }; };

describe("Live investigation section (Grok b06039ef #15, #17)", () => {
  it("labels: a bounty link makes LIVE with the project; anything else is TEST", () => {
    expect(runLabel({ bounty_id: "b", project_name: "Acme" })).toEqual({ kind: "LIVE", text: "LIVE · Acme" });
    expect(runLabel({ bounty_id: null, project_name: null })).toEqual({ kind: "TEST", text: "TEST" });
    expect(currentStep(mrun("a"))).toBe("STRUCTURAL running");
    expect(pickRun([mrun("a"), mrun("b")], "b")).toBe("b"); expect(pickRun([mrun("a")], "gone")).toBe("a"); expect(pickRun([], "a")).toBeNull();
  });
  it("one run: shows its panel; several: a picker, and a tap switches the run; the agent stages say not recorded", async () => {
    let active = [mrun("one")]; const { ctx } = fakeCtx(() => mission(active)); const { el, timers } = mount(ctx); await flush(); await flush();
    expect(el.querySelector(".lv-pick")!.children).toHaveLength(0); expect(el.querySelector(".lv-state")!.textContent).toContain("TEST acme/one");
    expect(el.querySelector(".iv")).not.toBeNull();
    expect([...el.querySelectorAll(".lv-agents .ag")].map((a) => a.textContent)).toEqual(AGENT_STAGES.map((a) => `${a}not recorded for this run`));
    active = [mrun("one"), mrun("two", { bounty_id: "b", project_name: "Acme" })]; timers.shift()!(); await flush(); await flush();
    const chips = [...el.querySelectorAll<HTMLButtonElement>(".lv-chip")]; expect(chips.map((c) => c.querySelector("b")!.textContent)).toEqual(["TEST", "LIVE · Acme"]);
    chips[1]!.click(); await flush(); await flush();
    expect(el.querySelector(".lv-state")!.textContent).toContain("LIVE · Acme acme/two");
  });
  it("tapping a stage shows its record, and tapping again hides it", async () => {
    const { ctx } = fakeCtx(() => mission([mrun("one")])); const { el } = mount(ctx); await flush(); await flush();
    const ag = el.querySelector<HTMLElement>('.ag[data-step="acquire_repository"]')!; ag.click();
    expect(el.querySelector(".lv-record")!.textContent).toContain("ACQUIRE · the record"); expect(el.querySelector(".lv-record")!.textContent).toContain("duration120 ms");
    ag.click(); expect(el.querySelector(".lv-record")!.children).toHaveLength(0);
    expect(stepRecord({ key: "analyze_structure", status: "running", ms: null, live: true, worker: "w1" })).toContainEqual(["worker", "w1"]);
  });
  it("idle shows the last completed run once; with no run record at all it says so and shows no replay", async () => {
    const a = fakeCtx(() => mission([], { id: "done1", status: "succeeded", ended_at: "2026-12-05T07:00:00Z", repository: "acme/done1", bounty_id: null, project_name: null }));
    const x = mount(a.ctx); await flush(); await flush();
    expect(x.el.querySelector(".lv-state")!.textContent).toContain("Idle. Nothing is running. Last completed: TEST acme/done1");
    x.timers.shift()!(); await flush(); await flush();
    expect(a.calls.filter((c) => c.path.endsWith("/investigation"))).toHaveLength(1); // rendered once, not polled
    const b = fakeCtx(() => mission([])); const y = mount(b.ctx); await flush(); await flush();
    expect(y.el.querySelector(".lv-state")!.textContent).toBe("Idle. Nothing is running, and there is no run record yet."); expect(y.el.querySelector(".iv")).toBeNull();
  });
  it("display only: every request is a GET to /v1/mission or a run's investigation record", async () => {
    const { ctx, calls } = fakeCtx(() => mission([mrun("one"), mrun("two")])); const { el, timers } = mount(ctx); await flush(); await flush();
    el.querySelectorAll<HTMLButtonElement>(".lv-chip").forEach((c) => c.click()); el.querySelector<HTMLElement>(".ag[data-step]")!.click(); timers.shift()!(); await flush(); await flush();
    expect(calls.length).toBeGreaterThan(3);
    for (const c of calls) { expect(c.method).toBe("get"); expect(c.path).toMatch(/^\/v1\/mission$|^\/v1\/research\/runs\/[^/]+\/investigation$/); }
  });
  it("the run list failing shows no data, not a stale number", async () => {
    const ctx = { api: { get: () => Promise.reject(new Error("down")) }, go: () => {} } as unknown as Ctx; const { el } = mount(ctx); await flush(); await flush();
    expect(el.querySelector(".lv-state")!.textContent).toMatch(/^No data: the run list could not be loaded/);
  });
  it("motion is CSS only and reduced motion turns it off (Grok #17 (i), #22)", () => {
    const src = readFileSync(join(import.meta.dirname, "../src/live-investigation.ts"), "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(src).not.toMatch(/setInterval|requestAnimationFrame/); // the only timer is the poll scheduler
    expect(src.match(/setTimeout\(/g) ?? []).toHaveLength(1);
    const css = readFileSync(join(import.meta.dirname, "../public/styles.css"), "utf8");
    const run = /\.iv \.ag\.run \{[^}]*animation:\s*([\w-]+)/.exec(css); expect(run).not.toBeNull();
    expect(css).toContain(`@keyframes ${run![1]} {`);
    const reduced = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{([\s\S]*?)\}\s*\}/g)].map((m) => m[1]!);
    expect(reduced.some((r) => r.includes(".iv .ag.run") && /animation:\s*none\s*!important/.test(r))).toBe(true);
  });
});
