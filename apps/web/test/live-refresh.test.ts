// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ApiError, type Api } from "../src/api.js";
import { h } from "../src/dom.js";
import { isEditing, livePanel, REFRESH_MS, type LiveHandle } from "../src/live.js";
import { renderHome } from "../src/view-home.js";
import { renderReview } from "../src/view-review.js";
import { renderBounties } from "../src/view-bounties.js";
import { renderInvestigations } from "../src/view-investigations.js";
import { renderActivity } from "../src/view-activity.js";
import { renderProjects } from "../src/view-projects.js";
import type { Ctx } from "../src/ctx.js";

/**
 * The pages that used to load once (Home, Review, Bounties, Investigations, Activity, Projects; Engines is in engines.test.ts) now
 * refresh in place every REFRESH_MS with the shared Live/Stale line. These tests pin: the periodic reload, the stale state after a
 * failed refresh (last good view kept), recovery to live after the next success, and that a refresh never throws away the user's work.
 */

type Handler = (path: string, params?: Record<string, unknown>) => unknown;
function fakeCtx(handler: Handler): Ctx & { calls: string[] } {
  const calls: string[] = [];
  const api: Api = {
    get: (async (path: string, params?: Record<string, unknown>) => { calls.push(path); const r = handler(path, params); if (r instanceof Error) throw r; return r; }) as Api["get"],
    post: (async (path: string, body: unknown) => { calls.push(`POST ${path}`); const r = handler(path, body as Record<string, unknown>); if (r instanceof Error) throw r; return r; }) as Api["post"],
  };
  return { api, go: vi.fn(), calls } as never;
}
const count = (c: { calls: string[] }, path: string) => c.calls.filter((p) => p === path).length;
const mount = (el: HTMLElement) => { document.body.append(el); return el; };
const fresh = (el: HTMLElement) => [...el.querySelectorAll(".freshness")] as HTMLElement[];

const OVERVIEW = {
  generated_at: "2026-12-04T10:00:00Z", projects: { total: 2, by_status: { running: 1 } },
  research: { snapshots: { sealed: 0, building: 0 }, evidence_spans: 0, hypotheses: { total: 0, by_status: {} }, evaluations: 0, reviews: {}, events_24h: { research: 0, workflow: 0 } },
  pipeline: { health: { state: "idle", reasons: [] }, steps_queued: 0, steps_running: 0, running_with_expired_lease: 0, live_lease_owners: 0, failed_steps_24h: 0, failed_steps_7d: 0, oldest_queued_age_seconds: null, last_step_success_at: null, steps_by_key_and_status: {} },
  storage: { blobs: 0 },
};
const summary = (id: string, value: string, status = "succeeded") => ({ id, status, created_at: "2026-12-04T09:00:00Z", input: { kind: "idea", value, source: "user" },
  progress: { steps_total: 2, steps_succeeded: 1, steps_failed: 0, current_step: null, current_step_status: null }, hypotheses: { total: 0, by_status: {} }, snapshots: { total: 0, sealed: 0 } });
const detail = (id: string, value: string) => ({ ...summary(id, value), workflow_type: "x", started_at: null, completed_at: null, snapshot_records: [], evaluations: 0, reviews: 0, correlation_id: null,
  created_by: "user", notes: null, steps: [], legacy: { note: "legacy", evidence_snapshots: [], brief: null, leads: [] } });
const ACTIVITY = (n: number, hasMore = false) => ({ items: [{ id: `a${n}`, at: "2026-12-04T09:59:00Z", action: `event_${n}`, entity_type: "run", automation: "automated", actor_id: "worker", step_key: null, reason: null, run_id: null, hypothesis_id: null }],
  limit: 50, has_more: hasMore, next: hasMore ? { before: "2026-12-04T09:00:00Z", before_id: "x" } : null, automation_basis: "basis" });

beforeEach(() => { vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "Date"] }); vi.setSystemTime(new Date("2026-12-04T10:00:00Z")); document.body.replaceChildren(); });
afterEach(() => { document.body.replaceChildren(); vi.useRealTimers(); });

describe("livePanel: holds, manual refresh, recovery", () => {
  it("does not replace the content while the user is editing a field, says so, and resumes once the edit is gone", async () => {
    let n = 0;
    const load = vi.fn(async () => ({ n: ++n }));
    const el = mount(livePanel(load, (d) => h("form", {}, h("input", { name: "q", value: "" }), h("span", { class: "n" }, `render ${d.n}`)), { intervalMs: 1000 }));
    await vi.waitFor(() => expect(el.textContent).toContain("render 1"));
    const input = el.querySelector("input")!; input.value = "half-typed";
    await vi.advanceTimersByTimeAsync(1000);
    expect(load).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain("Refresh paused while you are editing");
    expect(el.querySelector("input")!.value).toBe("half-typed"); // the user's text survives
    input.value = "";
    await vi.advanceTimersByTimeAsync(1000); await vi.waitFor(() => expect(el.textContent).toContain("render 2"));
    expect(el.textContent).not.toContain("Refresh paused");
  });

  it("a long hold turns the line stale (old data is never called live), and the manual refresh overrides the hold", async () => {
    let n = 0; let held = true;
    const handle: LiveHandle = { refresh: () => {} };
    const load = vi.fn(async () => ({ n: ++n }));
    const el = mount(livePanel(load, (d) => document.createTextNode(`render ${d.n}`), { intervalMs: 1000, hold: () => (held ? "while older pages are shown" : null), handle }));
    await vi.waitFor(() => expect(el.textContent).toContain("render 1"));
    await vi.advanceTimersByTimeAsync(3000);
    expect(load).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain("Refresh paused while older pages are shown");
    expect(fresh(el)[0]!.className).toContain("is-stale");
    handle.refresh(); await vi.waitFor(() => expect(el.textContent).toContain("render 2"));
    expect(fresh(el)[0]!.className).toContain("is-live");
    held = false; await vi.advanceTimersByTimeAsync(1000); await vi.waitFor(() => expect(el.textContent).toContain("render 3"));
  });

  it("a failed refresh keeps the last view and says stale; the next success returns to live and clears the error", async () => {
    let n = 0;
    const load = vi.fn(async () => { n += 1; if (n === 2) throw new ApiError(0, "network_error"); return { n }; });
    const el = mount(livePanel(load, (d) => document.createTextNode(`render ${d.n}`), { intervalMs: 1000 }));
    await vi.waitFor(() => expect(el.textContent).toContain("render 1"));
    await vi.advanceTimersByTimeAsync(1000); await vi.waitFor(() => expect(el.textContent).toContain("Stale since"));
    expect(el.textContent).toContain("render 1"); expect(el.textContent).toContain("Last refresh failed");
    await vi.advanceTimersByTimeAsync(1000); await vi.waitFor(() => expect(el.textContent).toContain("render 3"));
    expect(fresh(el)[0]!.className).toContain("is-live");
    expect(el.textContent).not.toContain("Last refresh failed"); expect(el.textContent).not.toContain("Stale since");
  });

  it("a first load that fails shows the error with a retry, and the retry recovers", async () => {
    let n = 0;
    const load = vi.fn(async () => { n += 1; if (n === 1) throw new ApiError(0, "network_error"); return { n }; });
    const el = mount(livePanel(load, (d) => document.createTextNode(`render ${d.n}`), { intervalMs: 1000 }));
    await vi.waitFor(() => expect(el.querySelector("button")).not.toBeNull());
    el.querySelector("button")!.click();
    await vi.waitFor(() => expect(el.textContent).toContain("render 2"));
    expect(fresh(el)[0]!.className).toContain("is-live");
  });

  it("keeps sections the user expanded open across a refresh", async () => {
    let n = 0;
    const el = mount(livePanel(async () => ({ n: ++n }), (d) => h("div", {}, h("details", {}, h("summary", {}, "More"), `inner ${d.n}`)), { intervalMs: 1000 }));
    await vi.waitFor(() => expect(el.textContent).toContain("inner 1"));
    el.querySelector("details")!.open = true;
    await vi.advanceTimersByTimeAsync(1000); await vi.waitFor(() => expect(el.textContent).toContain("inner 2"));
    expect(el.querySelector("details")!.open).toBe(true);
  });

  it("isEditing: focus or a changed value counts; rendered defaults do not", () => {
    const form = mount(h("form", {}, h("input", { value: "prefilled" }), h("select", {}, h("option", { value: "a" }, "a"), h("option", { value: "b" }, "b")), h("input", { type: "checkbox" })));
    expect(isEditing(form)).toBe(false);
    (form.querySelectorAll("input")[1] as HTMLInputElement).checked = true; expect(isEditing(form)).toBe(true);
    (form.querySelectorAll("input")[1] as HTMLInputElement).checked = false; form.querySelector("select")!.selectedIndex = 1; expect(isEditing(form)).toBe(true);
    form.querySelector("select")!.selectedIndex = 0; form.querySelector("input")!.focus(); expect(isEditing(form)).toBe(true);
  });

  it("stops polling once the panel leaves the page", async () => {
    const load = vi.fn(async () => ({}));
    const el = mount(livePanel(load, () => document.createTextNode("x"), { intervalMs: 1000 }));
    await vi.waitFor(() => expect(load).toHaveBeenCalledTimes(1));
    await vi.advanceTimersByTimeAsync(1000); expect(load).toHaveBeenCalledTimes(2);
    el.remove(); await vi.advanceTimersByTimeAsync(5000);
    expect(load.mock.calls.length).toBeLessThanOrEqual(3);
  });
});

describe("the pages that used to go stale now refresh every 15 s with a Live/Stale line", () => {
  it("Home refreshes, keeps the investigation the user selected, and recovers after a failed refresh", async () => {
    let fail = false;
    const c = fakeCtx((path) => fail ? new ApiError(0, "network_error")
      : path.endsWith("/overview") ? OVERVIEW : path.endsWith("/activity") ? ACTIVITY(1)
      : path === "/v1/research/projects" ? { items: [summary("p1", "first lead", "running"), summary("p2", "second lead")], limit: 12, offset: 0, has_more: false }
      : path === "/v1/research/projects/p1" ? detail("p1", "first lead") : path === "/v1/research/projects/p2" ? detail("p2", "second lead") : new Error(path));
    const el = mount(renderHome(c));
    await vi.waitFor(() => expect(el.querySelector(".is-selected")?.getAttribute("data-id")).toBe("p1"));
    expect(fresh(el)[0]!.className).toContain("is-live");
    (el.querySelector('.inv-item[data-id="p2"]') as HTMLButtonElement).click();
    await vi.waitFor(() => expect(count(c, "/v1/research/projects/p2")).toBe(1));
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    await vi.waitFor(() => expect(count(c, "/v1/research/overview")).toBe(3));
    await vi.waitFor(() => expect(el.querySelector(".is-selected")?.getAttribute("data-id")).toBe("p2")); // the selection survives
    expect(el.querySelector(".featured h3")!.textContent).toContain("second lead");
    fail = true; await vi.advanceTimersByTimeAsync(REFRESH_MS);
    await vi.waitFor(() => expect(fresh(el)[0]!.className).toContain("is-stale"));
    expect(el.textContent).toContain("second lead"); // the last good view stays
    fail = false; await vi.advanceTimersByTimeAsync(REFRESH_MS);
    await vi.waitFor(() => expect(fresh(el)[0]!.className).toContain("is-live"));
  });

  it("Review refreshes all three sections; 'approvals not installed' is shown as a state, not an error", async () => {
    const brain = JSON.parse(readFileSync(join(__dirname, "fixtures", "brain.json"), "utf8")) as unknown;
    const c = fakeCtx((path) => path.startsWith("/v1/research/proposals") ? new ApiError(503, "approvals_not_installed", { error: "approvals_not_installed" })
      : path === "/v1/brain" ? brain : path === "/v1/review/findings" ? { snapshots: 0, by_tier: {}, human_review: { available: false, note: "" }, items: [] } : new ApiError(404, "not_found"));
    const el = mount(renderReview(c));
    await vi.waitFor(() => expect(el.textContent).toContain("Approvals are not activated"));
    await vi.waitFor(() => expect(fresh(el).filter((f) => f.className.includes("is-live")).length).toBe(3));
    await vi.advanceTimersByTimeAsync(REFRESH_MS);
    await vi.waitFor(() => expect(count(c, "/v1/review/findings")).toBe(2));
    expect(c.calls.filter((p) => p.startsWith("/v1/research/proposals")).length).toBe(2);
    await vi.waitFor(() => expect(count(c, "/v1/brain")).toBe(2)); // the older engine's decisions refresh too
    expect(fresh(el).every((f) => f.className.includes("is-live"))).toBe(true);
  });

  it("Bounties: the priority board shows Live/Stale and keeps the last board when a refresh fails", async () => {
    let fail = false;
    const c = fakeCtx((path) => (fail ? new ApiError(0, "network_error") : path === "/v1/bounties/board" ? { total: 0, items: [] } : path === "/v1/bounties/scout" ? { runs: [], items: [], gaps: [], rules: { per_day: 50, gap_count: 3, gap_reward_usd: 50000 } } : new Error(path)));
    const el = mount(renderBounties(c, undefined, undefined, {}));
    await vi.waitFor(() => expect(fresh(el)[0]?.className).toContain("is-live"));
    expect((el.querySelector(".sg-compact") as HTMLElement).hidden).toBe(true); // the Scout strip stays hidden while nothing waits
    fail = true; await vi.advanceTimersByTimeAsync(REFRESH_MS);
    await vi.waitFor(() => expect(fresh(el)[0]!.className).toContain("is-stale"));
    fail = false; await vi.advanceTimersByTimeAsync(REFRESH_MS);
    await vi.waitFor(() => expect(fresh(el)[0]!.className).toContain("is-live"));
    expect(count(c, "/v1/bounties/board")).toBe(3);
  });

  it("Bounties: a section tab (collection health) refreshes, and 'Collect now' reloads it at once", async () => {
    const health = { sources: [], runs: [] };
    const c = fakeCtx((path) => path === "/v1/bounties/health" ? health : path === "/v1/bounties/collect" ? { status: "succeeded", checks: [] } : new Error(path));
    const el = mount(renderBounties(c, "health", undefined, {}));
    await vi.waitFor(() => expect(count(c, "/v1/bounties/health")).toBe(1));
    await vi.advanceTimersByTimeAsync(REFRESH_MS); await vi.waitFor(() => expect(count(c, "/v1/bounties/health")).toBe(2));
    [...el.querySelectorAll("button")].find((b) => b.textContent === "Collect now")!.click();
    await vi.waitFor(() => expect(count(c, "/v1/bounties/health")).toBe(3));
    expect(fresh(el)[0]!.className).toContain("is-live");
  });

  it("Bounties: a record's correction form is not wiped by a refresh while the user types", async () => {
    const id = "11111111-1111-4111-8111-111111111111";
    const rec = { id, project_name: "Proj", canonical_key: null, status: "active", status_basis: "listed", verification: "official_confirmed", resolved: {},
      explanation: [], observations: [], changes: [] };
    const c = fakeCtx((path) => (path === `/v1/bounties/${id}` ? rec : new Error(path)));
    const el = mount(renderBounties(c, id, undefined, {}));
    await vi.waitFor(() => expect(el.querySelector("form")).not.toBeNull());
    const text = el.querySelector("form input, form textarea") as HTMLInputElement; text.value = "my correction";
    await vi.advanceTimersByTimeAsync(REFRESH_MS * 2);
    expect(count(c, `/v1/bounties/${id}`)).toBe(1);
    expect((el.querySelector("form input, form textarea") as HTMLInputElement).value).toBe("my correction");
    expect(el.textContent).toContain("Refresh paused while you are editing");
  });

  it("Investigations refreshes and recovers after a failed refresh", async () => {
    let fail = false;
    const c = fakeCtx((path) => fail ? new ApiError(0, "network_error") : path === "/v1/research/snapshots" ? { items: [] } : new Error(path));
    const el = mount(renderInvestigations(c, {}));
    await vi.waitFor(() => expect(el.textContent).toContain("No repository snapshots"));
    fail = true; await vi.advanceTimersByTimeAsync(REFRESH_MS);
    await vi.waitFor(() => expect(fresh(el)[0]!.className).toContain("is-stale"));
    expect(el.textContent).toContain("No repository snapshots");
    fail = false; await vi.advanceTimersByTimeAsync(REFRESH_MS);
    await vi.waitFor(() => expect(fresh(el)[0]!.className).toContain("is-live"));
  });

  it("Activity refreshes the newest page, and holds (saying why) once older pages are loaded", async () => {
    let n = 0;
    const c = fakeCtx((path, params) => (path === "/v1/research/activity" ? (params?.before ? ACTIVITY(100) : ACTIVITY(++n, true)) : new Error(path)));
    const el = mount(renderActivity(c, {}));
    await vi.waitFor(() => expect(el.textContent).toContain("event 1"));
    await vi.advanceTimersByTimeAsync(REFRESH_MS); await vi.waitFor(() => expect(el.textContent).toContain("event 2"));
    [...el.querySelectorAll("button")].find((b) => b.textContent === "Load older")!.click();
    await vi.waitFor(() => expect(el.textContent).toContain("event 100"));
    const before = count(c, "/v1/research/activity");
    await vi.advanceTimersByTimeAsync(REFRESH_MS * 2);
    expect(count(c, "/v1/research/activity")).toBe(before);
    expect(el.textContent).toContain("event 100");
    expect(el.textContent).toContain("Refresh paused while older pages are shown");
  });

  it("Projects: the list refreshes; the intake form beside it is never touched by a refresh", async () => {
    let n = 0;
    const c = fakeCtx((path) => (path === "/v1/research/projects" ? { items: [summary(`p${++n}`, `lead ${n}`)], limit: 25, offset: 0, has_more: false } : new Error(path)));
    const el = mount(renderProjects(c, undefined, {}));
    await vi.waitFor(() => expect(el.textContent).toContain("lead 1"));
    (el.querySelector("#intake-value") as HTMLInputElement).value = "typing";
    await vi.advanceTimersByTimeAsync(REFRESH_MS); await vi.waitFor(() => expect(el.textContent).toContain("lead 2"));
    expect((el.querySelector("#intake-value") as HTMLInputElement).value).toBe("typing");
    expect(fresh(el)[0]!.className).toContain("is-live");
  });

  it("Projects: a project's detail refreshes", async () => {
    let n = 0;
    const c = fakeCtx((path) => (path === "/v1/research/projects/r" ? detail("r", `lead v${++n}`) : new Error(path)));
    const el = mount(renderProjects(c, "r", {}));
    await vi.waitFor(() => expect(el.textContent).toContain("lead v1"));
    await vi.advanceTimersByTimeAsync(REFRESH_MS); await vi.waitFor(() => expect(el.textContent).toContain("lead v2"));
  });
});
