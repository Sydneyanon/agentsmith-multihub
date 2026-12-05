// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { liveInvestigationSection } from "../src/live-investigation.js";
import { num, staleSince, updatedText } from "../src/num.js";
import type { Ctx } from "../src/ctx.js";
import type { InvModel } from "../src/view-investigation.js";
import type { Mission, MissionRun } from "../src/types.js";
import { strayDigits } from "./no-source-walk.js";

// "No source, no number" (Grok b06039ef #8 item 1, #15 section 8). Fixtures are made-up records in the real shapes.
const flush = () => new Promise((r) => setTimeout(r, 0));
const mrun = (id: string, over: Partial<MissionRun> = {}): MissionRun => ({ id, workflow_type: "repository_research", status: "running", created_at: "2026-12-05T08:00:00Z", started_at: "2026-12-05T08:00:00Z",
  repository: `acme2/vault${id}`, bounty_id: null, project_name: null, steps: [{ key: "acquire_repository", status: "succeeded", started_at: null, completed_at: null, live: false }, { key: "analyze_structure", status: "running", started_at: null, completed_at: null, live: true }], ...over });
const inv: InvModel = { source: "live", repository: "acme2/vault1", commit: "d".repeat(40), functions: null, leads: [], files: [], events: [],
  steps: [{ key: "acquire_repository", status: "succeeded", ms: 120, live: false, started_at: "2026-12-05T08:00:01Z", completed_at: "2026-12-05T08:00:02Z", attempt: 2 } as InvModel["steps"][number],
    { key: "analyze_structure", status: "running", ms: null, live: true, worker: "worker-7" }] };
const ctxOf = (mission: (() => Mission) | null): Ctx => ({ go: () => {}, api: { get: (path: string) => {
  if (!mission) return Promise.reject(new Error("down"));
  return path === "/v1/mission" ? Promise.resolve(mission()) : Promise.resolve(inv);
} } }) as unknown as Ctx;
const mount = async (ctx: Ctx, now = new Date("2026-12-05T08:01:10Z")) => {
  const el = liveInvestigationSection(ctx, { schedule: () => {}, visible: () => true, now: () => now }); document.body.replaceChildren(el); await flush(); await flush(); return el;
};

describe("num() and the panel clock", () => {
  it("a number carries its source; a missing value or source shows no data, never a digit", () => {
    const n = num(42, { path: "eval/x.json", commit: "abc1234" }); expect(n.textContent).toBe("42"); expect(n.dataset.src).toBe("eval/x.json @ abc1234");
    for (const [v, s] of [[null, { query: "q", generated_at: null }], [undefined, { query: "q", generated_at: null }], [Number.NaN, { query: "q", generated_at: null }], [3, null]] as const)
      expect(num(v as number | null | undefined, s).textContent).toBe("no data");
    expect(num(0.5, { query: "q", generated_at: "t" }, "pct").textContent).toBe("50%");
  });
  it("updated: unknown without a record time; stale since record time + cadence", () => {
    expect(updatedText(null)).toBe("updated: unknown"); expect(updatedText("2026-12-05T08:00:00Z")).toBe("updated 2026-12-05 08:00:00 UTC");
    const now = new Date("2026-12-05T08:10:00Z");
    expect(staleSince("2026-12-05T08:09:50Z", 30_000, now)).toBeNull();
    expect(staleSince("2026-12-05T08:00:00Z", 30_000, now)).toBe("stale since 2026-12-05 08:00:30 UTC");
    expect(staleSince(null, 30_000, now)).toBe("stale: the record carries no time");
  });
  it("the walker flags a bare digit and accepts num(), times and marked identifiers", () => {
    const d = document.createElement("div"); d.innerHTML = '<p>3 leads</p><p>updated 2026-12-05 08:00:00 UTC · 5 min ago</p><p><span data-src="x">7</span></p><p><span data-ident>run 1a2b3c4d</span></p>';
    expect(strayDigits(d)).toEqual(["p: 3 leads"]);
  });
});

describe("Live investigation section: no source, no number", () => {
  it("one active run, with a tapped step record: every digit has a source or is a time or an identifier", async () => {
    const el = await mount(ctxOf(() => ({ generated_at: "2026-12-05T08:01:00Z", current: { active: [mrun("1")], last_finished: null } }) as unknown as Mission));
    el.querySelector<HTMLElement>('[data-step="acquire_repository"]')!.click();
    expect(el.querySelector(".lv-record")!.textContent).toContain("duration120 ms");
    expect(el.querySelector('.lv-record [data-src]')!.getAttribute("data-src")).toMatch(/^GET \/v1\/research\/runs\/1\/investigation @ /);
    expect(strayDigits(el)).toEqual([]);
  });
  it("several runs (picker) and the idle state are clean too", async () => {
    const two = await mount(ctxOf(() => ({ generated_at: "2026-12-05T08:01:00Z", current: { active: [mrun("1"), mrun("2", { bounty_id: "b", project_name: "Acme" })], last_finished: null } }) as unknown as Mission));
    expect(strayDigits(two)).toEqual([]);
    const idle = await mount(ctxOf(() => ({ generated_at: "2026-12-05T08:01:00Z", current: { active: [], last_finished: { id: "9", status: "succeeded", ended_at: "2026-12-05T07:00:00Z", repository: "acme2/vault9", bounty_id: null, project_name: null } } }) as unknown as Mission));
    expect(strayDigits(idle)).toEqual([]);
  });
  it("null records: no run list shows no data and no digit; a record without a time says updated: unknown and stale", async () => {
    const down = await mount(ctxOf(null)); expect(down.querySelector(".lv-state")!.textContent).toMatch(/^No data/); expect(strayDigits(down)).toEqual([]);
    const noTime = await mount(ctxOf(() => ({ current: { active: [], last_finished: null } }) as unknown as Mission));
    expect(noTime.querySelector(".lv-upd")!.textContent).toBe("updated: unknown · stale: the record carries no time"); expect(strayDigits(noTime)).toEqual([]);
  });
  it("a record older than two polls says stale since", async () => {
    const el = await mount(ctxOf(() => ({ generated_at: "2026-12-05T08:00:00Z", current: { active: [], last_finished: null } }) as unknown as Mission)), up = el.querySelector(".lv-upd")!.textContent!;
    expect(up).toBe("updated 2026-12-05 08:00:00 UTC · stale since 2026-12-05 08:00:30 UTC");
  });
});
