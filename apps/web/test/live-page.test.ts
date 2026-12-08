// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { buildStages, FILTERS, huntFresh, layout, liveBody, NODE_CAP, passes, STAGE_DEFS, type HuntStatus, type LiveData } from "../src/view-live.js";
import type { Mission, MissionSource } from "../src/types.js";
import type { Board, BoardItem } from "../src/view-bounty-board.js";
import type { Autopilot } from "../src/view-autopilot.js";
import type { Scene } from "../src/live-scene.js";
import { identProblem, sourceProblem, strayDigits } from "./no-source-walk.js";

// Test fixtures only: made-up records in the real shapes (mission/1, the bounty board, the autopilot, agentsmith-hunt-status/1).
const NOW = Date.parse("2026-12-08T07:00:00Z");
const src = (key: string, name: string, over: Partial<MissionSource> = {}): MissionSource => ({ key, name, enabled: true, access_status: "permitted", programmes: 3, last_success_at: null, consecutive_failures: 0,
  last_check: { outcome: "fetched", started_at: "2026-12-08T06:30:00Z", finished_at: "2026-12-08T06:30:05Z", listings_extracted: 3, programs_added: 2, programs_updated: 1 }, ...over });
const mission = (sweeping = false): Mission => ({ version: "mission/1", generated_at: "2026-12-08T07:00:00Z",
  scout: { sweeping, last_run: { id: "r", trigger: "schedule", started_by: "scheduler", started_at: "2026-12-08T06:30:00Z", finished_at: "2026-12-08T06:31:00Z", status: "succeeded" }, recent_runs: [],
    next_due_at: "2026-12-08T07:30:00Z", sources: [src("sherlock", "Sherlock (audits.sherlock.xyz)"), src("c4", "Code4rena (code4rena.com)", { enabled: false }), src("paste", "Pasted text")], totals: { programmes: 40, active_or_reported: 30, new_7d: 5 } },
  bounties: { order: "priority", suitable: 0, top: [] }, current: { active: [], last_finished: null },
  replay: { source: { path: "x.json", sha256: "ab".repeat(32), recorded_at: "2026-12-02T15:09:23Z", result: "PASS" }, label: "REPLAY", target: { programme: "P", repository: "a/b", commit: "d".repeat(40) }, stages: [] } });
let n = 0;
const item = (over: Partial<BoardItem>): BoardItem => ({ id: `00000000-0000-4000-8000-${String(++n).padStart(12, "0")}`, project: `Project ${n}`, key: null, priority: null, reward: 50000, status: "active", verification: "official_confirmed",
  eligibility: { tier: "eligible", engineSuitable: true }, has_repository: true, chains: [], first_seen_at: "2026-11-01T00:00:00Z", sources: ["sherlock"], working: null, ...over });
const hunting = item({ project: "Hunted", priority: 80, working: { run_id: "run-1", status: "running", repository: "a/b", step: "analyze_structure", step_status: "running", live: true, started_at: "2026-12-08T06:50:00Z" } });
const queued = item({ project: "Queued", priority: 70 });
const ranked = item({ project: "Ranked", priority: 60 });
const found = item({ project: "Found", first_seen_at: "2026-12-08T05:00:00Z" });
const board = (items: BoardItem[], total = items.length + 10): Board => ({ total, items });
const autopilot: Autopilot = { installed: true, policy_version: "p1", queue: [{ programme_id: queued.id, project: "Queued", repository: "a/q", score: 1, components: {}, explanation: [], analysed_before: false, active_run: false }] };
const tool = (key: string, group: "map" | "fuzz" | "prove" | "new", status: string, seconds: number | null, signals: number | null) => ({ key, label: key, group, status, seconds, signals, signal_word: "raw breaks" });
const hunt = (exported: string, state: "finished" | "running"): HuntStatus => ({ schema: "agentsmith-hunt-status/1", exported_at: exported, generated_at: exported, served_at: exported, fresh_for_s: 900, problems: [],
  runs: [{ id: "blind-brix-20261208-144622", kind: "blind", contest: "2025-11-brix-money", commit: "79e36aeda1b0", started_at: "2026-12-08T03:46:22.000Z", finished_at: state === "finished" ? "2026-12-08T04:34:15.000Z" : null, state,
    budget_minutes: 45, last_activity_at: "2026-12-08T04:34:00.000Z", stages: [{ key: "stage1", label: "Map", status: "ok", seconds: 30.1 }, { key: "stage2", label: "Fuzz", status: state === "running" ? "running" : "ok", seconds: null }],
    tools: [tool("moneymap", "map", "ran", 6.5, 96), tool("medusa", "fuzz", state === "running" ? "running" : "ran", state === "running" ? null : 981.5, state === "running" ? null : 4), tool("ityfuzz", "fuzz", "timeout", 232.1, 0), tool("halmos", "prove", "did_not_finish", null, null)] }],
  library: { promises: 65, detectors: 2, past_findings: 731, proposals: 2, x_hacks_inbox: null, generated: "2026-12-08 (Sydney)" } });
const data = (over: Partial<LiveData> = {}): LiveData => ({ mission: mission(), board: board([hunting, queued, ranked, found]), autopilot, hunt: hunt("2026-12-08T05:00:00Z", "finished"), readiness: null, now: NOW, ...over });
let scene: Scene = { stages: [], links: [] };
const ui = { filter: "all" as const, run: null, width: 1100, setFilter: () => {}, pick: () => {}, onRun: () => {}, onTool: () => {}, setScene: (s: Scene) => { scene = s; }, setRadar: () => {} };

describe("Live page: stages follow the records", () => {
  it("every bounty sits at the furthest stage its records support", () => {
    const st = buildStages(data());
    const at = (k: string) => st.find((x) => x.key === k)!.items.map((i) => i.label);
    expect(at("hunting")).toEqual(["Hunted"]); expect(at("queued")).toEqual(["Queued"]); expect(at("ranked")).toEqual(["Ranked"]); expect(at("found")).toEqual(["Found"]);
    // found = board total minus the items at a later stage (the board lists only the top programmes)
    expect(st.find((x) => x.key === "found")!.here).toBe(11);
  });
  it("proving, report ready and submitted have no feed: no stars, no count, labelled not connected", () => {
    for (const k of ["proving", "report", "submitted"]) { const s = buildStages(data()).find((x) => x.key === k)!; expect(s.wired).toBe(false); expect(s.items).toEqual([]); expect(s.here).toBeNull(); }
    const el = liveBody(data(), ui);
    expect([...el.querySelectorAll(".lv2-label.is-off")].map((l) => l.textContent)).toEqual(["Provingnot connected yet", "Report readynot connected yet", "Submittednot connected yet"]);
  });
  it("motion only from records: a spark runs into Hunting only while a research step is live", () => {
    liveBody(data(), ui);
    expect(scene.links.filter((l) => l.live).map((l) => l.to)).toEqual([3]);
    expect(scene.stages.map((s) => s.firing)).toEqual([false, false, false, true, false, false, false]);
    const idle = { ...hunting, working: { ...hunting.working!, live: false } };
    liveBody(data({ board: board([idle, ranked]) }), ui);
    expect(scene.links.some((l) => l.live)).toBe(false); expect(scene.stages.some((s) => s.firing)).toBe(false);
    liveBody(data({ mission: mission(true), board: board([ranked]) }), ui);
    expect(scene.stages[0]!.firing).toBe(true); // the scout is recorded as sweeping
  });
  it("a stale hunt snapshot never shows a tool as running now; a fresh one does, and adds a practice star", () => {
    const stale = data({ hunt: hunt("2026-12-08T04:00:00Z", "running") });
    expect(huntFresh(stale.hunt, NOW)).toBe(false);
    const el = liveBody(stale, ui);
    expect(el.querySelector(".lv2-tool.is-running")).toBeNull(); expect(el.textContent).toContain("was running at the export");
    expect(buildStages(stale).find((s) => s.key === "hunting")!.items.some((i) => i.practice)).toBe(false);
    const fresh = data({ hunt: hunt("2026-12-08T06:55:00Z", "running") });
    const el2 = liveBody(fresh, ui);
    expect(el2.querySelector(".lv2-tool.is-running")?.textContent).toContain("running now");
    expect(buildStages(fresh).find((s) => s.key === "hunting")!.items.map((i) => i.label)).toContain("2025-11-brix-money");
  });
  it("the X-hack inbox is not connected when the record has no inbox", () => {
    const el = liveBody(data(), ui);
    expect(el.querySelector(".n-x")!.textContent).toBe("X-hack inboxnot connected yet");
  });
});

describe("Live page: no source, no number", () => {
  for (const [name, d] of [["wide, busy", data()], ["fresh hunt", data({ hunt: hunt("2026-12-08T06:55:00Z", "running") })], ["nothing readable but the board", data({ mission: null, autopilot: null, hunt: null })]] as const) {
    for (const width of [1100, 390]) it(`${name} at ${width}px: every digit has a source, a time or an identifier shape`, () => {
      const el = liveBody(d, { ...ui, width }); document.body.replaceChildren(el);
      expect(strayDigits(el)).toEqual([]);
      for (const e of el.querySelectorAll("[data-src]")) expect(sourceProblem(e.getAttribute("data-src")), e.getAttribute("data-src") ?? "").toBeNull();
      for (const e of el.querySelectorAll("[data-ident]")) expect(identProblem(e.textContent ?? ""), e.textContent ?? "").toBeNull();
    });
  }
});

describe("Live page: layout and filters", () => {
  it("row and column layouts keep every drawn star inside the picture", () => {
    const many = Array.from({ length: 40 }, () => item({ priority: 10 }));
    const st = buildStages(data({ board: board(many) }));
    expect(st.find((s) => s.key === "ranked")!.items).toHaveLength(NODE_CAP);
    for (const [w, mode] of [[1100, "row"], [360, "col"]] as const) {
      const L = layout(st, w, mode);
      for (const [x, y] of L.nodes.values()) { expect(x).toBeGreaterThan(0); expect(x).toBeLessThan(w); expect(y).toBeGreaterThan(0); expect(y).toBeLessThan(L.h); }
    }
  });
  it("filters dim, never remove, stars", () => {
    expect(FILTERS.map(([f]) => f)).toEqual(["all", "new", "working", "code", "eligible"]);
    const st = buildStages(data()); const nodes = st.flatMap((s) => s.items);
    expect(nodes.filter((x) => passes(x, "working")).map((x) => x.label)).toEqual(["Hunted"]);
    expect(nodes.filter((x) => passes(x, "new")).map((x) => x.label)).toEqual(["Found"]);
    const el = liveBody(data(), { ...ui, filter: "working" });
    expect(el.querySelectorAll(".lv2-star")).toHaveLength(4); expect(el.querySelectorAll(".lv2-star.is-dim")).toHaveLength(3);
  });
  it("the seven stages are in pipeline order", () => {
    expect(STAGE_DEFS.map((s) => s.label)).toEqual(["Found", "Ranked", "Queued", "Hunting", "Proving", "Report ready", "Submitted"]);
  });
});
