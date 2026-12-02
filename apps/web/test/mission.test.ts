// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { countUp, feedAlive, isMission, missionBody, playReplay, runStages, sourceState } from "../src/view-mission.js";
import type { Mission, MissionSource } from "../src/types.js";

// Test fixture only (shape of mission/1); production values come from GET /v1/mission.
const src = (over: Partial<MissionSource>): MissionSource => ({ key: "s", name: "Source", enabled: true, access_status: "permitted", programmes: 3, last_success_at: null, consecutive_failures: 0,
  last_check: { outcome: "fetched", started_at: "2026-12-02T18:00:00Z", finished_at: "2026-12-02T18:00:05Z", listings_extracted: 3, programs_added: 0, programs_updated: 1 }, ...over });
const NOW = Date.parse("2026-12-02T19:00:00Z");
const base = (): Mission => ({
  version: "mission/1", generated_at: "2026-12-02T19:00:00Z",
  scout: { sweeping: false, last_run: { id: "r", trigger: "schedule", started_by: "scheduler", started_at: "2026-12-02T18:00:00Z", finished_at: "2026-12-02T18:01:00Z", status: "succeeded" },
    recent_runs: [], next_due_at: null, sources: [src({ key: "a", name: "Alpha" }), src({ key: "b", name: "Beta", enabled: false }), src({ key: "c", name: "Gamma", consecutive_failures: 2 })],
    totals: { programmes: 42, active_or_reported: 30, new_7d: 4 } },
  bounties: { order: "priority", suitable: 2, top: [
    { id: "p1", project: "Top Protocol", key: "k1", verification: "official_confirmed", priority: 80, reward: "250000", has_repository: true, repositories: [] },
    { id: "p2", project: "Second", key: "k2", verification: "official_confirmed", priority: 40, reward: null, has_repository: false, repositories: [] }] },
  current: { active: [], last_finished: null },
  replay: { source: { path: "docs/research-runs/rehearsal-1/evidence.json", sha256: "ab".repeat(32), recorded_at: "2026-12-02T15:09:23.143Z", result: "PASS" },
    label: "REPLAY of a recorded rehearsal: a synthetic fixture repository on an isolated network. Not a real bounty and not live.",
    target: { programme: "Rehearsal Vault (sherlock:9901)", repository: "acme/rehearsal-vault", commit: "d29c288638ebee10d330912515f5d98cb1bf1404" },
    stages: [{ key: "scout", title: "Scout finds the programme", recorded_ms: 272, facts: [["Programme", "Rehearsal Vault"]], pointer: "p" },
      { key: "investigate", title: "Investigation", recorded_ms: 906, facts: [["Leads (structural)", "18"]], pointer: "p" }] },
});

afterEach(() => { vi.useRealTimers(); });

describe("Mission Control", () => {
  it("source state: disabled or not permitted is off; failures are a warning; otherwise ok", () => {
    expect(sourceState(src({}))).toBe("ok");
    expect(sourceState(src({ enabled: false }))).toBe("off");
    expect(sourceState(src({ access_status: "blocked_terms" }))).toBe("off");
    expect(sourceState(src({ consecutive_failures: 1 }))).toBe("warn");
    expect(sourceState(src({ last_check: { ...src({}).last_check!, outcome: "failed" } }))).toBe("warn");
  });

  it("the radar sweeps only while a collection is recorded as running; the feed line flows only after a recent successful collection", () => {
    const m = base();
    expect(missionBody(m, { replaying: false }, () => {}, NOW).querySelector(".radar")!.classList.contains("is-sweeping")).toBe(false);
    m.scout.sweeping = true;
    expect(missionBody(m, { replaying: false }, () => {}, NOW).querySelector(".radar")!.classList.contains("is-sweeping")).toBe(true);
    expect(feedAlive(base(), NOW)).toBe(true);
    expect(feedAlive(base(), NOW + 4 * 3600_000)).toBe(false);
    const failed = base(); failed.scout.last_run!.status = "failed";
    expect(feedAlive(failed, NOW)).toBe(false);
  });

  it("lists bounties in the order given (priority), with reward, mapping state and a link to the bounty", () => {
    const el = missionBody(base(), { replaying: false }, () => {}, NOW);
    const rows = [...el.querySelectorAll(".mc-bounty")];
    expect(rows.map((r) => r.querySelector(".mc-bname")!.textContent)).toEqual(["Top Protocol $250k", "Second reward not stated"]);
    expect(rows[0]!.querySelector("a")!.getAttribute("href")).toBe("#/bounties/p1");
    expect(rows[1]!.textContent).toContain("no repo yet");
  });

  it("idle: says nothing is being investigated, the work line does not flow, and offers a replay", () => {
    const el = missionBody(base(), { replaying: false }, () => {}, NOW);
    expect(el.textContent).toContain("Nothing is being investigated");
    expect(el.querySelectorAll(".mc-link")[1]!.classList.contains("is-flowing")).toBe(false);
    expect(el.querySelector(".mc-replay-btn")).not.toBeNull();
  });

  it("an active run shows its steps: done, live (only with a live lease), next, failed", () => {
    const m = base();
    m.current.active = [{ id: "run1", workflow_type: "repository_research", status: "running", created_at: "2026-12-02T18:50:00Z", started_at: "2026-12-02T18:50:00Z", repository: "acme/x", bounty_id: "p1", project_name: "Top Protocol",
      steps: [{ key: "acquire_repository", status: "succeeded", started_at: null, completed_at: null, live: null }, { key: "analyze_structure", status: "running", started_at: null, completed_at: null, live: true },
        { key: "challenge_leads", status: "running", started_at: null, completed_at: null, live: false }, { key: "build_dossier", status: "failed", started_at: null, completed_at: null, live: null }] }];
    expect(runStages(m.current.active[0]!).map((s) => s.state)).toEqual(["done", "live", "next", "failed"]);
    const el = missionBody(m, { replaying: false }, () => {}, NOW);
    expect(el.textContent).toContain("Top Protocol"); expect(el.textContent).not.toContain("Nothing is being investigated");
    expect(el.querySelectorAll(".mc-link")[1]!.classList.contains("is-flowing")).toBe(true);
  });

  it("the replay is always labelled, names its source, and steps through the recorded stages", () => {
    vi.useFakeTimers();
    const box = document.createElement("div"); document.body.append(box);
    let done = false;
    playReplay(box, base(), () => { done = true; }, 100);
    expect(box.querySelector(".replay-banner")!.textContent).toMatch(/^REPLAY of a recorded rehearsal/);
    expect(box.textContent).toContain("docs/research-runs/rehearsal-1/evidence.json");
    const states = () => [...box.querySelectorAll(".mc-track li")].map((li) => li.className);
    expect(states()).toEqual(["t-live", "t-next"]);
    vi.advanceTimersByTime(100); expect(states()).toEqual(["t-done", "t-live"]);
    expect(box.textContent).toContain("recorded 906 ms");
    vi.advanceTimersByTime(100); expect(states()).toEqual(["t-done", "t-done"]); expect(done).toBe(true);
    expect(box.textContent).toContain("Replay complete · recorded result PASS");
    box.remove();
  });

  it("refuses an unrecognised response instead of half-rendering it", () => {
    expect(isMission(base())).toBe(true);
    for (const bad of [null, {}, { scout: {}, bounties: { top: [] }, current: {}, replay: { stages: [] } }, { ...base(), current: undefined }]) expect(isMission(bad)).toBe(false);
  });

  it("count-up ends on the exact value and leaves text untouched", () => {
    expect(countUp(document.createElement("dd"), "complete", 100).textContent).toBe("complete");
    expect(countUp(document.createElement("dd"), "18", 0).textContent).toBe("18");
  });
});
