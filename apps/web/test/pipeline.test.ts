// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildPipeline, engineRow, pipelineScene, pipelineVisual, pipelineCards, layout, PSTATUS, AUDIT_NOTES, type PipelineInputs } from "../src/pipeline.js";
import { answer, answerBanner, asks, scoreboard, experimentsView, experimentResult, rightNow } from "../src/headline.js";
import { explain, findTerms } from "../src/plain.js";
import { missionBody } from "../src/view-mission.js";
import type { LoopData, LoopImprovement } from "../src/view-loop.js";
import type { Brain } from "../src/view-brain.js";
import type { Library } from "../src/view-library.js";
import type { EngineEvaluation, Mission } from "../src/types.js";
import type { Board, BoardItem } from "../src/view-bounty-board.js";

const fx = <T>(n: string): T => JSON.parse(readFileSync(join(__dirname, "fixtures", `${n}.json`), "utf8")) as T;
const NOW = Date.parse("2026-12-05T08:30:00Z");
const iso = (hoursAgo: number) => new Date(NOW - hoursAgo * 3600_000).toISOString();

const mission = (over: Partial<Mission["scout"]> = {}): Mission => ({ version: "mission/1", generated_at: iso(0),
  scout: { sweeping: false, last_run: { id: "r", trigger: "schedule", started_by: "scheduler", started_at: iso(0.5), finished_at: iso(0.45), status: "succeeded" }, recent_runs: [], next_due_at: null, sources: [],
    totals: { programmes: 40, active_or_reported: 30, new_7d: 3 }, ...over }, bounties: { order: "priority", suitable: 0, top: [] }, current: { active: [], last_finished: null },
  replay: { source: { path: "p", sha256: "a".repeat(64), recorded_at: iso(9), result: "PASS" }, label: "R", target: { programme: "T", repository: "a/b", commit: "c".repeat(40) }, stages: [] } });
const item = (over: Partial<BoardItem> = {}): BoardItem => ({ id: "00000000-0000-4000-8000-000000000001", project: "Alpha", key: null, priority: 50, reward: 1000, status: "active", verification: "official_confirmed",
  eligibility: { tier: "eligible", engineSuitable: true }, has_repository: true, chains: [], first_seen_at: iso(99), sources: [], working: null, ...over });
const board = (items: BoardItem[]): Board => ({ total: items.length, items });
const comp = (id: string, integration: string, activity: Array<{ step_key: string; status: string; steps: number; last_at: string | null }> | null = []) => ({ component: { id, name: id, kinds: [], deterministic: true, identities: [], stepKeys: [], integration, status: "s", evidence: "e" }, metrics: [], measured: 0, activity_in_this_database: activity });
const evaluation = (comps: ReturnType<typeof comp>[]): EngineEvaluation => ({ version: "v", generated_at: iso(0), read_only: true, thresholds_source: "t", registry: { version: "v", measurements: 0, sources: [], generator: "g" }, metrics: [], components: comps as never, comparisons: [], questions: [], machines: [] });
const ENGINES = [comp("structural", "integrated", [{ step_key: "analyze_structure", status: "succeeded", steps: 3, last_at: iso(2) }]), comp("slither", "optional_stage"), comp("weirdness", "development_only"), comp("apex", "restricted_target"), comp("foundry", "attended_only")];
const imp = (over: Partial<LoopImprovement> = {}): LoopImprovement => ({ id: "LX-0001", title: "Time-manipulation rule", target: "t", problem: "p", hypothesis: "h", candidate: "c", baseline: "b", prereg: null, state: "failed", maturity: "evaluated_on_unseen_data",
  verdict: "fail", security_capability: true, metrics: {}, result_path: null, sentinel: { verdict: "confirmed-with-limits", path: "x", reviewer: "r" }, approval: "not_requested", blocked_by: null, history: [{ at: iso(5), state: "failed", note: "graded once" }], notes: ["It failed on real code."], ...over });
function loop(over: Partial<LoopData> = {}): LoopData {
  const ids = ["investigate", "observe", "learn", "weaknesses", "improve", "test", "sentinel", "apply"];
  return { generated_at: iso(13), now: iso(0), stale: false, age_hours: 13, overall: "waiting", idle: true, broken_at: { stages: [], connections: [] },
    stages: ids.map((id) => ({ id, label: id, short: id, health: "working" as const, since: iso(13), reason: "r", last: { id: `${id}-1`, at: iso(13), detail: "d", evidence: [], kind: "completed" } })),
    connections: ids.map((id, i) => ({ from: id, to: ids[(i + 1) % 8]!, health: "healthy" as const, reason: "r", feedback: i === 7 })),
    efficiency: { operational: { registered: 5, closed: 4, value: 0.8, enough_data: true, label: "4 of 5", calculation: "c", parts: [] }, security: { active: 0, awaiting_approval: ["LX-0001"], rule: "r" } },
    improvements: [imp({ id: "LX-0001", candidate: "structural-time/c1", state: "awaiting_human_approval", verdict: "pass", approval: "awaiting" }), imp({ id: "LX-0005" }), imp({ id: "LX-0006" }), imp({ id: "LX-0003", state: "blocked", verdict: null, blocked_by: "owner: pin solc" }), imp({ id: "LX-0002", security_capability: false })],
    experience: [{ id: "EXP-0001", recorded_at: iso(12), source: "LX-0001", summary: "s", path: "p" }], retrievals: [{ id: "R-1", at: iso(11), experience: "EXP-0001", used_by: "d", decision: "x", changed_decision: true, measured: "m" }],
    weaknesses: [], components: [], priorities: [{ rank: 1, title: "Owner decision on structural-time/c1", why: "Passed with limits.", blocked_by: "owner approval" }, { rank: 2, title: "Approve compiler pins (0.5.16 first)", why: "Biggest gain.", blocked_by: "owner approval" }, { rank: 3, title: "Harder test", why: "w", blocked_by: null }],
    audit: "eval/loop/AUDIT.md", rule: "r", ...over };
}
function inputs(over: Partial<PipelineInputs> = {}): PipelineInputs {
  return { now: NOW, mission: mission(), board: board([item(), item({ id: "00000000-0000-4000-8000-000000000002", project: "Beta", has_repository: false })]), autopilot: fx("autopilot"), brain: fx<Brain>("brain"), evaluation: evaluation(ENGINES), loop: loop(), library: fx<Library>("library"), ...over };
}
const stage = (i: PipelineInputs, id: string) => buildPipeline(i).stages.find((x) => x.id === id)!;

describe("the pipeline model is honest", () => {
  it("has the eight steps in order, start to finish, with the next task feeding back to the start", () => {
    const m = buildPipeline(inputs());
    expect(m.stages.map((x) => x.id)).toEqual(["discover", "select", "plan", "engines", "evidence", "verify", "learn", "next"]);
    expect(m.edges).toHaveLength(8); expect(m.edges[7]).toMatchObject({ from: "next", to: "discover", back: true, live: false });
  });
  it("a record that cannot be loaded makes its step 'Can't tell', never a guess", () => {
    const i = inputs({ mission: null, brain: null, evaluation: null, loop: null, board: null });
    for (const id of ["discover", "select", "plan", "engines", "evidence", "verify", "learn", "next"]) expect(stage(i, id).status).toBe("unknown");
  });
  it("is green only where a stored record shows output; the scout is green when its last sweep succeeded recently, and not when it is old or failed", () => {
    expect(stage(inputs(), "discover").status).toBe("working");
    expect(stage(inputs({ mission: mission({ last_run: { id: "r", trigger: "t", started_by: "s", started_at: iso(30), finished_at: iso(30), status: "succeeded" } }) }), "discover").status).toBe("partial");
    expect(stage(inputs({ mission: mission({ last_run: { id: "r", trigger: "t", started_by: "s", started_at: iso(1), finished_at: iso(1), status: "failed" } }) }), "discover").status).toBe("failed");
    expect(stage(inputs({ mission: mission({ last_run: null }) }), "discover").status).toBe("idle");
    expect(stage(inputs({ mission: mission({ sweeping: true }) }), "discover")).toMatchObject({ status: "running", running: true });
  });
  it("shows running only when a record says so, and flows only along live links that touch a running step", () => {
    const idle = buildPipeline(inputs()); expect(idle.stages.some((x) => x.running)).toBe(false); expect(idle.edges.some((e) => e.flowing)).toBe(false);
    const w = { run_id: "r", status: "running", repository: "a/b", step: "challenge_leads", step_status: "running", live: true, started_at: null };
    const busy = buildPipeline(inputs({ board: board([item({ working: w })]) }));
    expect(busy.stages.find((x) => x.id === "select")).toMatchObject({ status: "running", running: true }); expect(busy.edges.find((e) => e.from === "select")).toMatchObject({ live: true, flowing: true });
    expect(busy.edges.find((e) => e.from === "evidence")!.flowing).toBe(false);
  });
  it("the autopilot being off is 'Waiting for you', not a failure, and the link into the Brain is not drawn live", () => {
    const off = inputs({ autopilot: { installed: true, policy_version: "p", control: { enabled: false, daily_cap: 5, started_last_24h: 0 } } });
    expect(stage(off, "select").status).toBe("waiting"); expect(buildPipeline(off).edges.find((e) => e.from === "select")!.live).toBe(false);
  });
  it("the five engines are listed by their integration: only 'integrated' counts as running in production; the rest are partial or not wired", () => {
    const st = stage(inputs(), "engines"); expect(st.engines!.map((e) => e.id)).toEqual(["structural", "slither", "weirdness", "apex", "foundry"]);
    expect(Object.fromEntries(st.engines!.map((e) => [e.id, e.status]))).toEqual({ structural: "working", slither: "partial", weirdness: "not_wired", apex: "partial", foundry: "not_wired" });
    expect(st.status).toBe("partial"); expect(st.now).toContain("1 of 5 engines run by themselves in production");
    expect(stage(inputs({ evaluation: evaluation(ENGINES.map((c, k) => (k === 0 ? comp("structural", "integrated", [{ step_key: "a", status: "running", steps: 1, last_at: iso(0) }]) : c))) }), "engines")).toMatchObject({ status: "running", running: true });
    expect(engineRow("structural", "Structural", inputs({ evaluation: null })).status).toBe("unknown");
  });
  it("Sentinel is never shown as an automatic gate, and the audit limits are labelled as not live", () => {
    const v = stage(inputs(), "verify"); expect(v.status).toBe("partial"); expect(v.audit).toBe(AUDIT_NOTES.verify);
    expect(buildPipeline(inputs()).edges.find((e) => e.from === "evidence")!.live).toBe(false);
    const cards = pipelineCards(buildPipeline(inputs()), NOW); expect(cards.textContent).toMatch(/Known limit \(audit 5 Dec 2026, not live\)/);
    expect(stage(inputs({ loop: loop({ improvements: [] }) }), "verify").status).toBe("not_wired");
  });
  it("findings come from the Brain record; a reproduced lead is not called a confirmed bug", () => {
    const e = stage(inputs(), "evidence"); expect(e.findings).toMatch(/reproduced by a test/); expect(e.findings).toMatch(/confirmed by a person/);
    const b = fx<Brain>("brain"); b.summary.verified.confirmed_by_a_person = 0; expect(stage(inputs({ brain: b }), "evidence").findings).toContain("no confirmed real bug yet");
  });
  it("draws one node per step with data-status and a symbol, pulses only on flowing links, and dashes links that are not connected", () => {
    const model = buildPipeline(inputs()); const svg = pipelineVisual(model, { cols: 4 }); const scene = pipelineScene(model, 4);
    expect(svg.querySelectorAll(".pl-hit")).toHaveLength(8); expect(svg.querySelectorAll(".pl-eng-hit")).toHaveLength(5);
    expect(svg.querySelectorAll("[data-link][data-flowing='true']")).toHaveLength(0); expect(svg.querySelector('[data-link="evidence->verify"]')!.getAttribute("data-live")).toBe("false");
    expect(scene.links.find((l) => l.from === "evidence" && l.to === "verify")!.live).toBe(false);
    expect(scene.nodes.find((n) => n.id === "engines")!.label).toContain(PSTATUS.partial.symbol);
    const picked: string[] = []; pipelineVisual(buildPipeline(inputs()), { onSelect: (id) => picked.push(id) }).querySelector('[data-stage="learn"]')!.dispatchEvent(new Event("click")); expect(picked).toEqual(["learn"]);
  });
  it("lays out as a snake so the loop closes, for both the wide and the narrow layout", () => {
    for (const cols of [4, 2]) { const L = layout(8, cols); expect(L.pts).toHaveLength(8); expect(L.pts[7]!.x).toBe(L.pts[0]!.x); expect(L.pts[7]!.y).toBeGreaterThan(L.pts[0]!.y); }
  });
  it("says what is happening right now in one sentence", () => {
    expect(rightNow(buildPipeline(inputs()), loop())).toBe("Nothing is running right now. The system is waiting for you on 2 decisions.");
    expect(rightNow(buildPipeline(inputs({ mission: mission({ sweeping: true }) })), loop())).toMatch(/^Running now: Find bounties/);
  });
});

describe("the answer, scoreboard, decisions and experiments are derived, not typed in", () => {
  it("says 'Not yet' while nothing is proven, counting only bug-finding attempts, and 'Yes' only when the record says so", () => {
    const a = answer(loop(), NOW); expect(a.headline).toBe("Not yet: 0 improvements proven."); expect(a.tone).toBe("amber");
    expect(a.detail).toContain("4 attempts"); expect(a.detail).toContain("2 failed their test"); expect(a.detail).toContain("1 passed a test and waits for your decision"); expect(a.detail).toContain("1 blocked");
    const proven = loop(); proven.efficiency.security.active = 2; expect(answer(proven, NOW)).toMatchObject({ headline: "Yes: 2 improvements proven.", tone: "green" });
    expect(answer(null, NOW).headline).toBe("Can't tell yet."); expect(answerBanner(loop(), NOW).textContent).toContain("Are we getting better at finding real bugs?");
  });
  it("the scoreboard has six cards and shows 'Not measured yet' where the API has no number", () => {
    const sc = scoreboard(inputs()); expect(sc.map((c) => c.id)).toEqual(["found", "missed", "alarms", "repro", "proven", "caught"]);
    expect(sc.find((c) => c.id === "caught")!.value).toBeNull(); expect(sc.find((c) => c.id === "proven")!.value).toBe("0");
    const none = scoreboard(inputs({ library: null, brain: null, loop: null }));
    expect(none.map((c) => c.value)).toEqual([null, null, null, null, null, null]);
    const lib = fx<Library>("library"); const s = scoreboard(inputs());
    const det = lib.map.filter((r) => r.engines_claiming.includes("structural")).reduce((a, r) => a + r.engines.structural.detected, 0);
    expect(s.find((c) => c.id === "found")!.value).toMatch(new RegExp(`^${det} of `));
  });
  it("owner decisions become plain questions and are display only", () => {
    const a = asks(loop()); expect(a.map((x) => x.question)).toEqual(["Should “structural-time/c1” go live?", "Do you approve compiler pins (0.5.16 first)?"]);
    expect(asks(null)).toEqual([]);
    const l = loop({ priorities: [] }); expect(asks(l).map((x) => x.question)).toEqual(["Should Time-manipulation rule go live?"]); // an awaiting change nobody else asked about is still asked
  });
  it("experiments read 'Tried, Result, Why' with the code in small grey text", () => {
    const el = experimentsView(loop()); const first = el.querySelector('[data-exp="LX-0001"]')!;
    expect(first.textContent).toMatch(/Tried .*Time-manipulation rule/); expect(first.textContent).toContain("Passed its test; waiting for you"); expect(first.querySelector("small.code-tag")!.textContent).toBe("LX-0001");
    expect(first.textContent).toContain("Independent review: The independent reviewer confirms the result, but only within stated limits.");
    expect(experimentResult(imp({ state: "blocked", verdict: null }))[0]).toBe("Blocked: can't be tested yet");
    expect(el.textContent).toContain("(not a bug-finding change)");
  });
  it("jargon gets a focusable explanation and record codes shrink, without changing the words", () => {
    const nodes = explain("LX-0004 used Slither on a solc 0.5.16 proposal"); const host = document.createElement("p"); host.append(...nodes.filter((n): n is string | Node => n !== null && n !== undefined && n !== false && typeof n !== "number"));
    expect(host.textContent).toBe("LX-0004 used Slither on a solc 0.5.16 proposal"); expect(host.querySelector("small.code-tag")!.textContent).toBe("LX-0004");
    expect([...host.querySelectorAll(".gl")].map((x) => x.textContent)).toEqual(["Slither", "solc 0.5.16"]); expect(host.querySelector(".gl")!.getAttribute("tabindex")).toBe("0");
    expect(findTerms("nothing special here")).toEqual([]);
  });
});

describe("Mission Control carries the pipeline summary", () => {
  it("opens with the honest answer and the whole system in one picture, then the scout", () => {
    const el = missionBody(mission(), board([item()]), () => undefined, NOW, null, () => undefined, inputs());
    expect(el.querySelector(".answer-a")!.textContent).toBe("Not yet: 0 improvements proven."); expect(el.querySelectorAll(".plc .pl-hit")).toHaveLength(8);
    expect(el.querySelector(".mc-pipeline")!.textContent).toContain("Right now:");
    expect(missionBody(mission(), board([item()]), () => undefined, NOW).querySelector(".mc-pipeline")).toBeNull();
  });
});
