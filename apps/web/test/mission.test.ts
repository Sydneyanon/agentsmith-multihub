// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { isMission, isNew, missionBody, scoutState, scoutStrip, sourceState } from "../src/view-mission.js";
import { investigationPanel, liveFrame, replayEvents, replayFrame, T_END, type InvModel } from "../src/view-investigation.js";
import { parseHash } from "../src/router.js";
import type { Mission, MissionSource } from "../src/types.js";
import type { Board, BoardItem } from "../src/view-bounty-board.js";

// Test fixtures only (shapes of mission/1, the bounty board and the investigation model).
const NOW = Date.parse("2026-12-02T19:00:00Z");
const src = (over: Partial<MissionSource>): MissionSource => ({ key: "s", name: "Source", enabled: true, access_status: "permitted", programmes: 3, last_success_at: null, consecutive_failures: 0,
  last_check: { outcome: "fetched", started_at: "2026-12-02T18:00:00Z", finished_at: "2026-12-02T18:00:05Z", listings_extracted: 3, programs_added: 0, programs_updated: 1 }, ...over });
const mission = (over: Partial<Mission["scout"]> = {}): Mission => ({
  version: "mission/1", generated_at: "2026-12-02T19:00:00Z",
  scout: { sweeping: false, last_run: { id: "r", trigger: "schedule", started_by: "scheduler", started_at: "2026-12-02T18:40:00Z", finished_at: "2026-12-02T18:41:00Z", status: "succeeded" },
    recent_runs: [], next_due_at: null, sources: [src({ key: "a" }), src({ key: "b", enabled: false })], totals: { programmes: 4, active_or_reported: 3, new_7d: 2 }, ...over },
  bounties: { order: "priority", suitable: 0, top: [] }, current: { active: [], last_finished: null },
  replay: { source: { path: "docs/research-runs/rehearsal-1/evidence.json", sha256: "ab".repeat(32), recorded_at: "2026-12-02T15:09:23Z", result: "PASS" }, label: "REPLAY of a recorded rehearsal",
    target: { programme: "Rehearsal Vault (sherlock:9901)", repository: "acme/rehearsal-vault", commit: "d".repeat(40) }, stages: [], investigation: { leads: [1, 2, 3] } },
});
const item = (over: Partial<BoardItem>): BoardItem => ({ id: "00000000-0000-4000-8000-000000000001", project: "Alpha", key: null, priority: 50, reward: 100000, status: "active", verification: "official_confirmed",
  eligibility: { tier: "eligible", engineSuitable: true }, has_repository: true, chains: [], first_seen_at: "2026-11-01T00:00:00Z", sources: ["sherlock"], working: null, ...over });
const board = (items: BoardItem[]): Board => ({ total: items.length, items });

describe("Mission Control", () => {
  it("source and scout states follow the recorded runs", () => {
    expect([sourceState(src({})), sourceState(src({ enabled: false })), sourceState(src({ consecutive_failures: 1 }))]).toEqual(["ok", "off", "warn"]);
    expect(scoutState(mission(), NOW)).toBe("alive");
    expect(scoutState(mission({ sweeping: true }), NOW)).toBe("sweeping");
    expect(scoutState(mission(), NOW + 4 * 3600_000)).toBe("stale");
    expect(scoutState(mission({ last_run: null }), NOW)).toBe("stale");
  });

  it("the scout strip names new bounties (first seen in the last 24 h) and otherwise the last scan", () => {
    const fresh = item({ project: "Fresh", first_seen_at: "2026-12-02T12:00:00Z", reward: 75000 });
    expect(isNew(fresh, NOW)).toBe(true); expect(isNew(item({}), NOW)).toBe(false);
    expect(scoutStrip(mission(), board([fresh]), NOW).textContent).toContain("+ new: Fresh · $75k");
    const quiet = scoutStrip(mission(), board([item({})]), NOW);
    expect(quiet.classList.contains("is-alive")).toBe(true); expect(quiet.textContent).toContain("2 new this week");
  });

  it("lists only the bounties being worked on (the ranked list is on Bounties); an active one glows with its step and opens the live investigation; otherwise a labelled replay is offered", () => {
    const w = { run_id: "11111111-1111-4111-8111-111111111111", status: "running", repository: "x/y", step: "challenge_leads", step_status: "running", live: true, started_at: null };
    const picked: string[] = [];
    const el = missionBody(mission(), board([item({ project: "Top", priority: 80 }), item({ id: "00000000-0000-4000-8000-000000000002", project: "Active", working: w })]), (b) => picked.push(b.project), NOW);
    const rows = [...el.querySelectorAll("li.bb-row")];
    expect(rows.map((r) => r.querySelector(".bb-name")!.firstChild!.textContent)).toEqual(["Active"]);
    expect(rows[0]!.querySelector(".bb-rank")!.textContent).toBe("2"); // its rank on the board
    expect(rows[0]!.classList.contains("is-working")).toBe(true);
    expect([...rows[0]!.querySelectorAll(".mc-ph span")].map((s) => s.className)).toEqual(["done", "done", "run", ""]);
    expect(el.textContent).toContain("WORKING ON 1"); expect(el.querySelector(".is-replay")).toBeNull();
    expect(el.querySelector('a[href="#/bounties"]')).not.toBeNull();
    rows[0]!.querySelector("a")!.click(); expect(picked).toEqual(["Active"]);
    const idle = missionBody(mission(), board([item({})]), () => undefined, NOW);
    expect(idle.querySelector("a.is-replay")!.getAttribute("href")).toBe("#/mission/replay");
    expect(idle.textContent).toContain("REPLAY · NOT LIVE"); expect(idle.textContent).toContain("NOTHING BEING INVESTIGATED");
  });

  it("refuses an unrecognised response, and routes runs and the replay", () => {
    expect(isMission(mission())).toBe(true); expect(isMission({})).toBe(false); expect(isMission(null)).toBe(false);
    expect(parseHash("#/mission/run/11111111-1111-4111-8111-111111111111")).toMatchObject({ name: "mission", id: "run", sub: "11111111-1111-4111-8111-111111111111" });
    expect(parseHash("#/mission/replay")).toMatchObject({ name: "mission", id: "replay" });
  });
});

const INV: InvModel = {
  source: "replay", repository: "acme/vault", commit: "d".repeat(40),
  steps: [{ key: "acquire_repository", status: "succeeded", ms: 322, live: false }, { key: "analyze_structure", status: "succeeded", ms: 245, live: false },
    { key: "challenge_leads", status: "succeeded", ms: 339, live: false }, { key: "build_dossier", status: "succeeded", ms: 56, live: false }],
  files: [{ path: "c/Bank.sol", text: "contract Bank {\n  function deposit() external {}\n  function withdrawBad() external {\n    msg.sender.call{value: 1}(\"\");\n  }\n}\n" }],
  functions: ["Bank.deposit", "Bank.withdrawBad"],
  leads: [{ id: "i1", class: "reentrancy", contract: "Bank", function: "withdrawBad", tier: "weakened", claim: "c", spans: [{ path: "c/Bank.sol", a: 4, b: 4 }],
    evals: [{ who: "cond-gas", out: "inconclusive", independence: "same-family" }, { who: "reentrancy-exec", out: "weakens", independence: "same-family" }], reproduced: false, engines: ["structural"], first_seen: null }],
};

describe("investigation view", () => {
  it("replay: functions are analysed in order, the lead appears with its function, verdicts arrive one by one, the tier is the recorded one", () => {
    const start = replayFrame(INV, 0); expect(start).toMatchObject({ phase: "SEAL", analysed: 0, done: 0 }); expect(start.found).toEqual([false]);
    const mid = replayFrame(INV, 14); expect(mid.phase).toBe("ANALYSE"); expect(mid.found).toEqual([true]); expect(mid.verdict).toEqual([null]);
    const ch = replayFrame(INV, 20); expect(ch.phase).toBe("CHALLENGE"); expect(ch.verdict).toEqual(["pending"]);
    const end = replayFrame(INV, T_END - .01); expect(end.verdict).toEqual(["weakened"]); expect(end.done).toBe(2);
    const log = replayEvents(INV, T_END - .01).map(([, s]) => s);
    expect(log).toContain("[STRUCTURAL·reentrancy] ! Bank.withdrawBad lead"); expect(log).toContain("[reentrancy-exec] ✕ Bank.withdrawBad → weakens (same family)");
  });

  it("live: 'running' only for a step a worker holds; the code shows the lead's lines tagged with its tier", () => {
    const live: InvModel = { ...INV, source: "live", functions: null, steps: [{ key: "acquire_repository", status: "succeeded", ms: 100, live: false }, { key: "analyze_structure", status: "running", ms: null, live: true, worker: "w1" }],
      events: [{ at: "2026-12-02T19:00:00Z", kind: "lead", who: "structural", text: "Bank.withdrawBad · reentrancy lead" }] };
    expect(liveFrame(live).phase).toBe("STRUCTURAL");
    expect(liveFrame({ ...live, steps: [{ key: "analyze_structure", status: "running", ms: null, live: false }] }).phase).toBe("WAITING · STRUCTURAL"); // expired lease is not running
    const p = investigationPanel(live); document.body.append(p.el); p.update(null);
    expect(p.el.querySelector(".ag.run")!.textContent).toContain("running · w1");
    expect(p.el.querySelector(".ag.off")!.textContent).toContain("SLITHER");
    const tagged = [...p.el.querySelectorAll(".iv-l")].find((r) => r.querySelector(".tag"));
    expect(tagged!.textContent).toContain("msg.sender.call"); expect(tagged!.textContent).toContain("✕ WEAKENED");
    expect(p.el.querySelector(".iv-log")!.textContent).toContain("[structural] Bank.withdrawBad · reentrancy lead");
    expect(p.el.querySelector(".iv-counters")!.textContent).toContain("1LEADS");
    p.el.remove();
  });
});

describe("scout radar helpers", () => {
  it("puts only websites on the rim, with short labels", async () => {
    const { siteOf, ringLabel } = await import("../src/view-mission.js");
    expect(siteOf("Sherlock (audits.sherlock.xyz)")).toEqual({ label: "Sherlock", domain: "audits.sherlock.xyz" });
    expect(siteOf("Pasted text import")).toBeNull(); expect(siteOf("Operator correction")).toBeNull();
    expect(ringLabel("Community Bug Bounty Board")).toBe("Bounty Board"); expect(ringLabel("HackenProof")).toBe("HackenProof");
  });
  it("times each ping to the beam crossing, and words the next sweep plainly", async () => {
    const { pingDelay, nextSweep } = await import("../src/view-mission.js");
    for (const [deg, now] of [[0, 0], [90, 1234], [270, 8999]] as const) { const d = pingDelay(deg, 9000, now); expect(d).toBeLessThanOrEqual(0); expect(d).toBeGreaterThanOrEqual(-9000);
      expect((((now + d) % 9000) + 9000) % 9000).toBeCloseTo((deg / 360) * 9000, 6); }
    expect(nextSweep(new Date(NOW + 40 * 60_000).toISOString(), NOW)).toBe("next sweep in 40 min");
    expect(nextSweep(new Date(NOW - 60_000).toISOString(), NOW)).toBe("next sweep due now");
    expect(nextSweep(new Date(NOW + 3 * 3600_000).toISOString(), NOW)).toBe("next sweep in 3 h");
  });
  it("draws a node per website and a blip per new bounty, and no URL box on Mission Control", () => {
    const el = scoutStrip(mission(), board([item({ id: "n1", first_seen_at: new Date(NOW - 3600_000).toISOString() })]), NOW);
    expect(el.querySelectorAll(".mc-scope .node").length).toBe(mission().scout.sources.filter((x) => /\(.+\..+\)$/.test(x.name)).length);
    expect(el.querySelectorAll(".mc-scope .blip")).toHaveLength(1);
  });
});
