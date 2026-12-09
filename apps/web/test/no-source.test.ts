// @vitest-environment jsdom
import { beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { brainBody, findingsFunnel, forgePanel, ITEMS_CAP, MIN_REASONING, needsLines, PROGRESS_DAYS, STAGE_STATUS, type Brain, type Forge } from "../src/view-brain.js";
import { renderLoopBody, type LoopData, type LoopImprovement } from "../src/view-loop.js";
import { engineBody } from "../src/view-engine.js";
import { libraryDetectionPanel, readinessBar, type LibraryDetection, type Readiness, type ReadinessGate } from "../src/readiness.js";
import { brainHero } from "../src/brain-hero.js";
import type { Autopilot } from "../src/view-autopilot.js";
import type { Library } from "../src/view-library.js";
import type { PipelineInputs } from "../src/pipeline.js";
import type { Board, BoardItem } from "../src/view-bounty-board.js";
import type { EngineEvaluation, EvalMeasurement } from "../src/types.js";
import { liveInvestigationSection } from "../src/live-investigation.js";
import { fmt, num, staleSince, updatedText, type Fmt } from "../src/num.js";
import type { Ctx } from "../src/ctx.js";
import type { InvModel } from "../src/view-investigation.js";
import type { Mission, MissionRun } from "../src/types.js";
import { CONSTANT, constantsCited, FMT_SHAPE, identProblem, sourceProblem, strayDigits } from "./no-source-walk.js";
import { scan, SCANNED } from "./no-source-static.js";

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
    const d = document.createElement("div"); d.innerHTML = '<p>3 leads</p><p>updated 2026-12-05 08:00:00 UTC · 5 min ago</p><p><span data-src="GET /v1/brain @ 2026-12-05T08:00:00Z">7</span></p><p><span data-ident>run 1a2b3c4d</span></p>';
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

// ---- #8.1 part 2: the Brain page, the Loop page, the readiness bar and the two server TV pages --------------------------------------
const fx = <T,>(f: string): T => JSON.parse(readFileSync(join(import.meta.dirname, "fixtures", f), "utf8")) as T;
const BRAIN = fx<Brain>("brain.json"); const FORGE = fx<Forge>("forge.json"); const AP = fx<Autopilot>("autopilot.json"); const LIB = fx<Library>("library.json");
const NOW = Date.parse("2026-12-05T08:30:00Z"); const iso = (hoursAgo: number) => new Date(NOW - hoursAgo * 3600_000).toISOString();
const B_SRC = `GET /v1/brain @ ${BRAIN.generated_at}`;
const quiet = () => brainHero({ reducedMotion: true, raf: () => 1, caf: () => {}, timeout: () => 0 });
beforeAll(() => { HTMLCanvasElement.prototype.getContext = (() => null) as never; }); // jsdom has no canvas

// a gate whose texts hold digits, as the committed definitions do ("12 of 38", "v2", "0.5.16")
const gate = (id: string, status: ReadinessGate["status"], version = 2): ReadinessGate => ({ id, label: `Gate ${id}: 3 engines agree`, version, status, live: `12 of 38 cases (${id})`, note: "re-read on 5 Dec 2026",
  source: status === "in progress" ? [] : [{ path: "eval/loop/run-2026-12-01.json", commit: "abc1234", sha256: "0".repeat(64) }],
  thresholds: [{ rule: "at least 30 verdicts by a person", set_by: status === "threshold not set" ? null : "TSK", holds: status === "pass" ? true : status === "fail" ? false : null, reading: "12 so far" }] });
// READY is synthetic (made-up gate texts) but internally consistent with the committed definitions (Grok 13 C edit 6): eight gates G1..G8
// as in eval/loop/readiness-gates.json, total 8, passed = the gates with status pass
const READY: Readiness = { schema: "agentsmith-readiness/1", passed: 2, total: 8, rule: "Gates passed out of all 8 gates; threshold not set never counts.", defs: { path: "eval/loop/readiness-gates.json", commit: "abc1234" },
  generated_at: "2026-12-05T08:00:00Z", gates: [gate("G1", "pass"), gate("G2", "pass"), gate("G3", "fail"), gate("G4", "in progress"), gate("G5", "threshold not set"), gate("G6", "in progress"), gate("G7", "threshold not set"), gate("G8", "fail")] };
const R_SRC = "GET /v1/brain/readiness @ 2026-12-05T08:00:00Z";

const meas = (over: Partial<EvalMeasurement> = {}): EvalMeasurement => ({ id: "m1", component: "structural", metric: "recall", set: { id: "q004", description: "31 real bugs", kind: "real" }, numerator: 12, denominator: 38, clusters: null,
  exposure: "e", exposure_evidence: "e", basis: "b", engine_version: "structural-2.3.1", recorded_on: "2026-12-01", source: { path: "eval/engines/structural-2.3.1.json", sha256: "0".repeat(64), pointer: "/0" }, note: null,
  value: 12 / 38, interval95: { lower: 0.175, upper: 0.487 }, one_sided95: { lower: 0.19, upper: 0.46 }, sufficiency: { sufficient: true, missing: [] }, label: "ESTIMATE", band: "needs_improvement", band_reason: "below 50%", progress: null, ...over });
const comp = (id: string, integration: string, measured: boolean) => ({ component: { id, name: `${id}-v2`, kinds: [], deterministic: true, identities: [], stepKeys: [], integration, status: "status 3 of 4", evidence: "e" },
  metrics: [{ metric: "recall", applicable: true, status: measured ? "measured" as const : "not_measured" as const, measurements: measured ? [meas({ component: id })] : [] }], measured: measured ? 1 : 0,
  activity_in_this_database: [{ step_key: "analyze_structure", status: "succeeded", steps: 3, last_at: iso(2) }] });
const EVAL: EngineEvaluation = { version: "eval/3", generated_at: iso(0), read_only: true, thresholds_source: "t", registry: { version: "registry-7", measurements: 42, sources: [], generator: "g" },
  metrics: [{ id: "recall", label: "Real bugs found (recall)", definition: "d", direction: "up", kinds: [], gate: null, gateSource: null }],
  components: [comp("structural", "integrated", true), comp("slither", "optional_stage", false), comp("weirdness", "development_only", false), comp("apex", "restricted_target", false), comp("foundry", "attended_only", false)] as never,
  comparisons: [], questions: [], machines: [{ id: "w1", name: "worker-2", state: "running", detail: "2 sessions on 1 machine", source: "fly/worker-2", build: { commit: "d".repeat(40), image: null, built_at: null },
    last_run: { started_at: iso(1), finished_at: null, status: "running", trigger: "schedule", started_by: "scheduler" } }] };
const SB = { headline: { caught: 4, of: 31, label: "real past bugs caught", basis: "metric 1 on 31 bugs" }, generated_at: "2026-12-05T01:58:40Z", commit: "99e82c5040e31b02364e5f28375a342370fdf319", q004_index_sha256: "2fc9e3f3c8be", heldout: false };
const imp = (over: Partial<LoopImprovement> = {}): LoopImprovement => ({ id: "LX-0001", title: "Time rule 2", target: "solc 0.8.19 vaults", problem: "missed 3 of 7", hypothesis: "h 1", candidate: "structural-time/c1", baseline: "structural-2.3.1", prereg: null,
  state: "failed", maturity: "evaluated_on_unseen_data", verdict: "fail", security_capability: true, metrics: { recall: 0.25 } as never, result_path: "eval/loop/LX-0001/result.json", sentinel: { verdict: "confirmed-with-limits", path: "eval/sentinel/LX-0001.md", reviewer: "r2" },
  approval: "not_requested", blocked_by: null, history: [{ at: iso(5), state: "failed", note: "graded once on 12 cases" }], notes: ["It failed on 2 of 3 repositories."], ...over });
const IDS = ["investigate", "observe", "learn", "weaknesses", "improve", "test", "sentinel", "apply"];
const LOOP: LoopData = { generated_at: iso(13), now: iso(0), stale: true, age_hours: 13, overall: "waiting", idle: true, broken_at: { stages: [], connections: [] },
  stages: IDS.map((id, i) => ({ id, label: id, short: id, health: "working" as const, since: iso(13), reason: `${id}: 3 records, last on day 2`, last: { id: `${id}-${i + 1}`, at: iso(13), detail: `run ${i + 1} wrote 4 rows`, evidence: [`eval/loop/${id}-1.json`], kind: "completed" } })),
  connections: IDS.map((id, i) => ({ from: id, to: IDS[(i + 1) % 8]!, health: "healthy" as const, reason: "seen 2 times", feedback: i === 7 })),
  efficiency: { operational: { registered: 5, closed: 4, value: 0.8, enough_data: true, label: "4 of 5 registered cycles closed", calculation: "closed / registered", parts: [{ id: "LX-0001", verdict: true, sentinel: true, persisted: true, learning_used: false }] as never },
    security: { active: 0, awaiting_approval: ["LX-0001"], graded: { pass: ["LX-0001"], fail: ["LX-0005", "LX-0006"], insufficient: [], inconclusive: [] }, rule: "count only after 2 sign-offs" } },
  improvements: [imp({ state: "awaiting_human_approval", verdict: "pass", approval: "awaiting" }), imp({ id: "LX-0005" }), imp({ id: "LX-0003", state: "blocked", verdict: null, blocked_by: "owner: pin solc 0.5.16" })],
  experience: [{ id: "EXP-0001", recorded_at: iso(12), source: "LX-0001", summary: "2 of 3 timestamps were block.number", path: "eval/loop/EXP-0001.md" }],
  retrievals: [{ id: "R-1", at: iso(11), experience: "EXP-0001", used_by: "run 7", decision: "skip 2 rules", changed_decision: true, measured: "1 fewer false alarm" }],
  weaknesses: [], components: [], priorities: [{ rank: 1, title: "Owner decision on structural-time/c1", why: "Passed 3 of 4 checks.", blocked_by: "owner approval" }, { rank: 2, title: "Approve compiler pins (0.5.16 first)", why: "Biggest gain: 9 repositories.", blocked_by: null }],
  audit: "eval/loop/AUDIT.md", rule: "Read-only.", } as LoopData;
const LOOP_SRC = `GET /v1/loop @ ${LOOP.generated_at}`;
const item = (over: Partial<BoardItem> = {}): BoardItem => ({ id: "00000000-0000-4000-8000-000000000001", project: "Alpha 2", key: null, priority: 50, reward: 1000, status: "active", verification: "official_confirmed",
  eligibility: { tier: "eligible", engineSuitable: true }, has_repository: true, chains: [], first_seen_at: iso(99), sources: [], working: null, ...over });
const BOARD: Board = { total: 2, items: [item(), item({ id: "00000000-0000-4000-8000-000000000002", project: "Beta", has_repository: false })] };
const MISSION = { version: "mission/1", generated_at: iso(0), scout: { sweeping: false, last_run: { id: "r1", trigger: "schedule", started_by: "scheduler", started_at: iso(0.5), finished_at: iso(0.45), status: "succeeded" }, recent_runs: [], next_due_at: null, sources: [],
  totals: { programmes: 40, active_or_reported: 30, new_7d: 3 } }, bounties: { order: "priority", suitable: 0, top: [] }, current: { active: [], last_finished: null },
  replay: { source: { path: "p", sha256: "a".repeat(64), recorded_at: iso(9), result: "PASS" }, label: "R", target: { programme: "T", repository: "a/b", commit: "c".repeat(40) }, stages: [] } } as unknown as Mission;
const INPUTS: PipelineInputs & { scoreboard: typeof SB } = { now: NOW, mission: MISSION, board: BOARD, autopilot: AP, brain: BRAIN, evaluation: EVAL, loop: LOOP, library: LIB, scoreboard: SB } as never;
const NONE: PipelineInputs = { now: NOW, mission: null, board: null, autopilot: null, brain: null, evaluation: null, loop: null, library: null };

const srcOf = (el: Element) => el.getAttribute("data-src");
const nums = (el: Element | null) => [...(el?.querySelectorAll("[data-src]") ?? [])].map((x) => [x.textContent, srcOf(x)]);
/** every constant a page cites is on the CONSTANT list, with its reason */
const constantsListed = (el: ParentNode) => { const listed = new Set(CONSTANT.map(([n]) => n)); return constantsCited(el).filter((n) => !listed.has(n)); };

describe("Brain page: no source, no number", () => {
  const body = () => brainBody(BRAIN, "lead", { engines: EVAL, autopilot: AP, forge: FORGE, library: LIB, readiness: READY, scoreboard: SB as never, loop: LOOP, board: BOARD, mission: MISSION }, quiet());
  it("the whole page from the realistic snapshot: every digit has a source, is a time or is a marked identifier", () => {
    const el = body(); expect(strayDigits(el)).toEqual([]); expect(constantsListed(el)).toEqual([]);
    expect(constantsCited(el)).toEqual(expect.arrayContaining(["PROGRESS_DAYS", "interval95", "started_last_24h"]));
    for (const k of ["challenge", "reproduction", "adjudication", "experience"] as const) expect(strayDigits(brainBody(BRAIN, k, { engines: EVAL, autopilot: AP, forge: FORGE, library: LIB, readiness: READY }))).toEqual([]);
  });
  it("the findings funnel: exact counts, each with the Brain record as its source", () => {
    const f = findingsFunnel(BRAIN); const steps = [...f.querySelectorAll(".bn-fsteps > li")];
    expect(steps.map((li) => li.querySelector(".bn-fl")!.textContent + " " + li.querySelector("b")!.textContent)).toEqual(["Possible bugs raised 58", "Checked automatically 49", "Verified 3", "Confirmed by a person 1"]);
    for (const li of steps) expect(srcOf(li.querySelector("b [data-src], b[data-src]") ?? li.querySelector("b")!.firstElementChild!)).toBe(B_SRC);
    expect(steps[1]!.querySelector("small")!.textContent).toBe("31 of them disproved by a check");
    expect(f.querySelector(".bn-wrong")!.textContent).toBe("Proved wrong: 33 · 31 disproved by a check · 2 false alarms found by a person · 0 withdrawn");
    expect(nums(f.querySelector(".bn-wrong"))).toEqual([["33", B_SRC], ["31", B_SRC], ["2", B_SRC], ["0", B_SRC]]);
    expect(strayDigits(f)).toEqual([]);
  });
  it("the leads and checks sentences: exact text and sources", () => {
    const el = body(); const now = [...el.querySelectorAll('.bn-lines li')].map((li) => li.textContent);
    expect(now).toContain("22 leads still open: 4 not checked yet, 9 checked but unsettled, 9 passed the checks and wait for a test or a person.");
    expect(now).toContain("6 new leads (possible bugs) raised by the engines in the last 24 hours.");
    expect(now).toContain("7 automatic checks run against leads in the last 24 hours.");
    expect(now).toContain("Autopilot is on: it started 2 of up to 5 investigations a day in the last 24 hours.");
    const open = [...el.querySelectorAll(".bn-lines li")].find((li) => li.textContent!.startsWith("22 leads still open"))!;
    expect(nums(open)).toEqual([["22", B_SRC], ["4", B_SRC], ["9", B_SRC], ["9", B_SRC]]);
    const ap = [...el.querySelectorAll(".bn-lines li")].find((li) => li.textContent!.startsWith("Autopilot is on"))!;
    expect(nums(ap).map(([, s]) => s)).toEqual([`GET /v1/autopilot @ ${(AP as unknown as { generated_at?: string }).generated_at ?? "time unknown"}`, `GET /v1/autopilot @ ${(AP as unknown as { generated_at?: string }).generated_at ?? "time unknown"}`, "constant started_last_24h in apps/web/src/view-autopilot.ts (Autopilot.control.started_last_24h)"]);
    const need = needsLines(BRAIN, AP, FORGE).querySelector(".bn-need b")!;
    expect(need.textContent).toBe("11 leads wait for your verdict."); expect(nums(need)).toEqual([["11", B_SRC]]);
    const derivedNeed = needsLines({ ...BRAIN, stages: BRAIN.stages.map((s) => (s.key === "adjudication" ? { ...s, counts: {} } : s)) }, AP, FORGE).querySelector(".bn-need b")!;
    expect(derivedNeed.textContent).toBe("11 leads wait for your verdict."); expect(nums(derivedNeed)).toEqual([["11", `${B_SRC} · derived: verified.reproduced + suspects.survived_challenge`]]);
  });
  it("null records: every part with no record says so in words, and no digit appears", () => {
    const el = brainBody(BRAIN, null, { engines: null, autopilot: null, forge: null, readiness: null });
    expect(strayDigits(el)).toEqual([]);
    expect(el.textContent).toContain("Engine evaluation could not be loaded."); expect(el.textContent).toContain("The Forge is not available from this release.");
    expect(el.querySelector(".rd")!.textContent).toContain("Not available from this release.");
    expect(strayDigits(forgePanel(null))).toEqual([]);
    // a record whose counts are missing shows no data, never a digit
    const hollow = { ...BRAIN, generated_at: undefined, summary: { ...BRAIN.summary, wrong: { ...BRAIN.summary.wrong, total: null } } } as unknown as Brain;
    const f = findingsFunnel(hollow); expect(f.querySelector(".bn-wrong b")!.textContent).toBe("Proved wrong: no data"); expect(strayDigits(f)).toEqual([]);
    expect(srcOf(f.querySelector(".bn-fsteps b [data-src], .bn-fsteps b[data-src]") ?? f.querySelector(".bn-fsteps b")!.firstElementChild!)).toBe("GET /v1/brain @ time unknown");
    // "learned models in use" had a hard-coded 0: no record serves it, so it says no data
    const dl = [...body().querySelectorAll("dt")].find((d) => d.textContent === "learned models in use")!; expect(dl.nextElementSibling!.textContent).toBe("no data");
  });
});

describe("readiness bar: no source, no number", () => {
  it("'N of M gates passed': exact text, each number with the readiness record as its source; gate texts carry their record", () => {
    const el = readinessBar(READY); const c = el.querySelector(".rd-count")!;
    expect(c.textContent).toBe("2 of 8 gates passed"); expect(nums(c)).toEqual([["2", R_SRC], ["8", R_SRC]]);
    expect(srcOf([...el.querySelectorAll(".rd-live [data-src]")][0]!)).toBe(R_SRC);
    expect(strayDigits(el)).toEqual([]);
  });
  it("no record: Not available, no digit; a record without a time says time unknown", () => {
    const none = readinessBar(null); expect(none.textContent).toContain("Not available from this release."); expect(strayDigits(none)).toEqual([]);
    const noTime = readinessBar({ ...READY, generated_at: null }); expect(srcOf(noTime.querySelector(".rd-count [data-src]")!)).toBe("GET /v1/brain/readiness @ time unknown"); expect(strayDigits(noTime)).toEqual([]);
  });
});

describe("library detection (B5, Grok 15 D): no source, no number", () => {
  // the record as apps/api/src/brain/readiness.ts libraryDetection() reads the committed eval/brief/B5/honest-matrix.json
  const LD_SRC = "eval/brief/B5/honest-matrix.json @ abc1234";
  const ld = async (): Promise<LibraryDetection> => {
    const { libraryDetection } = (await import(/* @vite-ignore */ join(import.meta.dirname, "../../api/src/brain/readiness.ts"))) as { libraryDetection: (m: unknown) => LibraryDetection };
    return libraryDetection({ ref: { path: "eval/brief/B5/honest-matrix.json", commit: "abc1234", sha256: "0".repeat(64) }, value: JSON.parse(readFileSync(join(import.meta.dirname, "../../../eval/brief/B5/honest-matrix.json"), "utf8")) });
  };
  it("the headline word for word, with the per-class table next to it; every number has the committed file as its source", async () => {
    const el = libraryDetectionPanel(await ld())!;
    const head = el.querySelector(".ld-headline")!;
    expect(head.textContent).toBe("Library detection (seen data, development set, not a sealed result): 96/143 at the bug line (within 5 lines), strict class; file level 102/143. Union of Structural and Slither.");
    expect(nums(head)).toEqual([["96", LD_SRC], ["143", LD_SRC], ["5", LD_SRC], ["102", LD_SRC], ["143", LD_SRC]]);
    expect(head.nextElementSibling!.querySelector("table")!.classList.contains("ld-class")).toBe(true);
    const rows = [...el.querySelectorAll(".ld-class tbody tr")].map((tr) => [...tr.children].map((c) => c.textContent).join(" "));
    for (const r of ["unchecked-call 52 52", "reentrancy 30 31", "arithmetic 0 15", "time-manipulation 0 5", "denial-of-service 0 6", "front-running 0 4", "other 0 3", "short-addresses 0 1"]) expect(rows).toContain(r);
    expect(el.textContent).toContain("The 143 are labelled entries with code (143 SmartBugs-curated), not the 1072-entry library (919 DeFiHackLabs entries have no code).");
    expect([...el.querySelectorAll(".ld-engine tbody th")].map((x) => x.textContent)).toEqual(["Structural (engine)", "Slither (engine)", "Union of Structural and Slither (union)"]);
    const missed = [...el.querySelectorAll(".ld-missed li")].map((x) => x.textContent);
    expect(missed[0]).toBe("a Slither detector that maps to no class fired (mostly informational: solc-version 43 of 43): 43");
    expect(el.textContent).not.toContain("unmapped");
    expect(el.textContent).toContain("17 of the 47 missed entries have a detector that could plausibly relate to the class (timestamp, tautology, controlled-array-length, calls-loop, low-level-calls).");
    expect(new Set([...el.querySelectorAll("[data-src]")].map(srcOf))).toEqual(new Set([LD_SRC]));
    expect(strayDigits(el)).toEqual([]);
  });
  it("on the Brain page right under the readiness bar; absent from a record without it", async () => {
    const el = brainBody(BRAIN, null, { engines: null, autopilot: null, forge: null, readiness: { ...READY, library_detection: await ld() } });
    expect(el.querySelector(".rd")!.nextElementSibling!.classList.contains("ld")).toBe(true); expect(strayDigits(el)).toEqual([]);
    expect(brainBody(BRAIN, null, { engines: null, autopilot: null, forge: null, readiness: READY }).querySelector(".ld")).toBeNull();
  });
});

describe("Loop page: no source, no number", () => {
  const body = (inp: PipelineInputs & { scoreboard?: never } = INPUTS as never, chain: string | null = "sentinel", sel: string | null = "investigate") => renderLoopBody(inp, sel, () => {}, chain, () => {});
  it("the whole page from realistic records (stale, selected step, selected card): every digit has a source, a time or a marked identifier", () => {
    const el = body(); expect(strayDigits(el)).toEqual([]); expect(constantsListed(el)).toEqual([]);
    for (const sel of IDS) expect(strayDigits(body(INPUTS as never, sel, null))).toEqual([]);
  });
  it("'Proven bug-finding improvements': exact text and the loop record as its source", () => {
    const sec = body().querySelector(".loop-sec")!;
    expect(sec.textContent).toBe("Proven bug-finding improvements0"); expect(nums(sec)).toEqual([["0", LOOP_SRC]]);
    const stale = body().querySelector('[role="alert"]')!; expect(nums(stale)).toEqual([["13", LOOP_SRC]]);
    const chainHead = [...body().querySelectorAll("h2.sec-h")].find((x) => x.textContent!.startsWith("How engine improvements are made"))!;
    expect(chainHead.textContent).toBe("How engine improvements are made (the 8-step loop, run by Claude's sessions)"); expect(nums(chainHead)).toEqual([["8", `${LOOP_SRC} · derived: count of loop stages`]]);
  });
  it("null records: no data or a sentence, never a digit", () => {
    const el = renderLoopBody(NONE, null, () => {}, null, () => {}); expect(strayDigits(el)).toEqual([]);
    expect(strayDigits(renderLoopBody({ ...NONE, loop: LOOP }, null, () => {}, null, () => {}))).toEqual([]);
  });
});

describe("Engine page: no source, no number", () => {
  it("the whole page from realistic records, and with every record missing: every digit has a source, a time or a marked identifier", () => {
    const el = engineBody({ ...INPUTS, forge: FORGE } as never, quiet()); expect(strayDigits(el)).toEqual([]); expect(constantsListed(el)).toEqual([]);
    expect(el.querySelectorAll(".en-funnel li")).toHaveLength(9);
    expect(strayDigits(engineBody({ ...NONE, forge: null }, quiet()))).toEqual([]);
    expect(strayDigits(engineBody({ ...NONE, brain: BRAIN, forge: null }, quiet()))).toEqual([]);
  });
});

describe("the server TV pages: no source, no number", () => {
  // the API's renderers, imported by path at run time (the web typecheck does not cover apps/api)
  const api = (p: string) => import(/* @vite-ignore */ join(import.meta.dirname, "../../api/src", p));
  const page = (html: string) => new DOMParser().parseFromString(html, "text/html");
  it("GET /hub/readiness: the count with its committed source and derivation; gate ids and sources are identifiers", async () => {
    const { renderReadinessTv } = (await api("brain/readiness-tv.ts")) as { renderReadinessTv: (r: Readiness) => string };
    const d = page(renderReadinessTv(READY)); const c = d.querySelector(".count")!;
    expect(c.textContent).toBe("2 of 8 gates passed"); expect(srcOf(c)).toBe("eval/loop/readiness-gates.json @ abc1234 · derived: gates with status pass, of all gates");
    expect(strayDigits(d.body)).toEqual([]);
    expect(strayDigits(page(renderReadinessTv({ ...READY, passed: 0, gates: [] })).body)).toEqual([]);
  });
  it("GET /hub/live-tv: times and names only", async () => {
    const { renderLiveTv } = (await api("mission/live-tv.ts")) as { renderLiveTv: (d: unknown) => string };
    const run = (over: object = {}) => ({ id: "00000000-0000-4000-8000-000000000001", status: "running", repository: "acme2/vault7", bounty_id: "b1", project_name: "Acme 2", started_at: "2026-12-05T08:00:00Z", ended_at: null,
      steps: [{ key: "acquire_repository", status: "succeeded", live: false, started_at: "2026-12-05T08:00:01Z", completed_at: "2026-12-05T08:00:05Z" }, { key: "analyze_structure", status: "running", live: true, started_at: "2026-12-05T08:00:06Z", completed_at: null }], ...over });
    for (const d of [{ generated_at: "2026-12-05T08:01:00Z", active: [run(), run({ bounty_id: null, project_name: null })], last_finished: null },
      { generated_at: "2026-12-05T08:01:00Z", active: [], last_finished: run({ status: "succeeded", ended_at: "2026-12-05T08:20:00Z" }) }, { generated_at: "2026-12-05T08:01:00Z", active: [], last_finished: null }])
      expect(strayDigits(page(renderLiveTv(d)).body)).toEqual([]);
  });
});

describe("static check: no number becomes text without num()", () => {
  it("the view and helper files turn no number into text outside num() and the reviewed allow-list; every allow-list entry is used", () => {
    const r = scan(join(import.meta.dirname, ".."));
    expect(r.findings.map((f) => `${f.file}:${f.line} ${f.what}: ${f.text}`)).toEqual([]);
    expect(r.unused.map((u) => `${u.file}: ${u.line}`)).toEqual([]);
    expect(r.regions.filter((x) => x.to < 0 || !x.reason)).toEqual([]);
  }, 60_000);
});

// ---- Grok 13 C: the walker checks the values it trusts, not only their presence -----------------------------------------------------
const walk = (html: string) => { const d = document.createElement("div"); d.innerHTML = html; return strayDigits(d); };
describe("Grok 13 C edit 1: a data-src follows the grammar, a .num is one formatter shape, a data-ident is a named identifier", () => {
  it("Grok's probes fail: a none, empty or made-up source, and a metric hidden in data-ident", () => {
    for (const probe of ['<span data-src="none">42 leads</span>', '<span data-src="">42 leads</span>', '<span data-src="x">42</span>', '<div data-src="x"><p>9999 bugs</p></div>',
      '<span data-ident>42 leads, 87% caught</span>']) expect(walk(probe), probe).not.toEqual([]);
  });
  it("the grammar: constant on the CONSTANT list, a query at an ISO time or time unknown, a path at a commit or uncommitted, an optional derivation", () => {
    for (const ok of ["constant ITEMS_CAP in apps/web/src/view-brain.ts", "constant intervalMs in apps/web/src/live.ts (livePanel: REFRESH_MS or the page's intervalMs)",
      "GET /v1/brain @ 2026-12-05T08:00:00Z", "GET /v1/brain @ 2026-12-05T08:00:00.123Z", "GET /v1/brain @ time unknown", "GET /v1/loop, GET /v1/brain @ time unknown · derived: count of the items",
      "GET /v1/research/runs/1/investigation @ 2026-12-05T08:00:00Z", "eval/loop/readiness-gates.json @ abc1234", "eval/x.json @ uncommitted", "eval/a.json @ abc1234; eval/b.json @ uncommitted",
      "eval/loop/readiness-gates.json @ abc1234 · derived: gates with status pass, of all gates"]) expect(sourceProblem(ok), ok).toBeNull();
    for (const bad of [null, "", "none", "x", " · derived: a + b", "GET /v1/brain @ 2026-12-05T08:00:00Z · derived: ", "GET /v1/brain", "GET /v1/brain @ yesterday", "GET /v1/brain @ 9999-99-99T00:00:00Z",
      "constant NOT_LISTED in apps/web/src/x.ts", "constant ITEMS_CAP in", "eval/x.json @ main", "eval/x.json @ abc1234 · no source file yet", "a source @ abc1234", "GET /v1/a @ time unknown; eval/x.json @ abc1234"])
      expect(sourceProblem(bad), String(bad)).not.toBeNull();
  });
  it("every named formatter's output has its shape, and a .num outside the shapes fails; a .no-data holds exactly \"no data\"", () => {
    const samples: Record<Fmt, number[]> = { count: [0, 3, -2, 41.6], exact: [0.25, 3, 1e-7, -1.5], ms: [120, 0.4], s: [30, 1.5], pct: [0.5, 1], ordinal: [3], plus: [2], usd: [1000, 2.5], fixed1: [3.14, -2], fixed2: [0.487, 12], pct1: [0.316] };
    expect(Object.keys(FMT_SHAPE).sort()).toEqual(Object.keys(fmt).sort());
    for (const [f, vs] of Object.entries(samples) as Array<[Fmt, number[]]>) for (const v of vs) expect(fmt[f](v)).toMatch(FMT_SHAPE[f]!);
    const S = 'data-src="GET /v1/brain @ time unknown"';
    expect(walk(`<span class="num" ${S}>42</span><span class="num" ${S}>12.5%</span><span class="num no-data">no data</span>`)).toEqual([]);
    expect(walk(`<span class="num" ${S}>42 leads</span>`)).toHaveLength(1);
    expect(walk(`<span class="num no-data" ${S}>0</span>`)).toHaveLength(1);
    expect(walk('<span class="num no-data">No data yet</span>')).toHaveLength(1);
    expect(num(null, null).hasAttribute("data-src")).toBe(false); // no source: no data-src at all, never "none"
  });
  it("identifier shapes pass; a percent, a decimal or a count with a noun in data-ident fails", () => {
    for (const ok of ["1a2b3c4d", "d".repeat(40), "00000000-0000-4000-8000-000000000001", "acme2/vault1", "acme2/vault1 @ abc1234", "eval/loop/run-2026-12-01.json @ abc1234", "Vault.sol:12-34",
      "G4", "v2", "G1 v2", "structural-2.3.1", "0.5.16", "T1", "phase 1", "01", "3.", "10", "LX-0001, LX-0005", "worker-7", "run 1a2b3c4d", "X-STATE-SEQUENCE@2-experiment", "analyze_structure: running"])
      expect(identProblem(ok), ok).toBeNull();
    for (const bad of ["42 leads, 87% caught", "87%", "12.5", "3 Checks", "run took 12.5 s", "4 of 31", "1234"]) expect(identProblem(bad), bad).not.toBeNull();
  });
});

describe("Grok 13 C edit 2: dates are calendar dates in 2020-2099", () => {
  it("impossible or out-of-range dates fail; real ones and relative times pass", () => {
    for (const bad of ["1234-56-78", "9999-99-99", "40 Mar 1234", "2026-13-01", "2026-12-32", "2019-12-05", "2100-01-01", "32 Mar 2026", "5 Oct 1999", "2026-12-05 24:00:00 UTC", "2026-02-30T25:00:00Z"])
      expect(walk(`<p>${bad}</p>`), bad).not.toEqual([]);
    for (const ok of ["2026-12-05", "2020-01-01", "2099-12-31", "5 Oct 2026", "05 Oct 2026", "31 Dec 2099", "2026-12-05 08:00:00 UTC", "2026-12-05T08:00:00Z", "2026-12-05T08:00:00.123Z", "5 min ago", "3 h ago", "99 d ago"])
      expect(walk(`<p>${ok}</p>`), ok).toEqual([]);
  });
});

describe("Grok 13 C edit 3: tooltips", () => {
  it("a title holding a number fails unless its element carries a source in the grammar; times and API routes in a title pass", () => {
    expect(walk('<span title="42 leads">x</span>')).toHaveLength(1);
    expect(walk('<span title="42 leads" data-src="none">x</span>')).toHaveLength(2);
    expect(walk('<span title="42 leads" data-src="GET /v1/brain @ time unknown">x</span>')).toEqual([]);
    expect(walk('<span title="updated 2026-12-05 08:00:00 UTC, 3 h ago">x</span><div title="GET /v1/brain/library, /v1/brain">x</div>')).toEqual([]);
  });
  it("residual for batch 2: aria-label is not checked yet", () => { expect(walk('<span aria-label="42 leads">x</span>')).toEqual([]); });
});

describe("Grok 13 C edit 4: the Brain page claims only what part 2 checks", () => {
  it("the Brain page's sentence is the sourcing rule, and no checked page or TV page claims more", () => {
    const read = (f: string) => readFileSync(join(import.meta.dirname, "../src", f), "utf8");
    expect(read("view-brain.ts")).toContain('"Every number on this page shows its source; a number the page cannot source says no data.');
    const claims = [...SCANNED.map((f) => [f, read(f)]), ...["brain/readiness-tv.ts", "mission/live-tv.ts"].map((f) => [f, readFileSync(join(import.meta.dirname, "../../api/src", f), "utf8")])]
      .flatMap(([f, t]) => [...t!.matchAll(/["`]([^"`\n]*\b(?:every|each|all) (?:number|figure|value)s?\b[^"`\n]*)["`]/gi)].map((m) => `${f}: ${m[1]}`));
    expect(claims).toEqual(["view-brain.ts: Every number on this page shows its source; a number the page cannot source says no data. For the whole pipeline around the Brain, see "]);
  });
});

describe("Grok 13 C edit 5: the page's constants equal the API's", () => {
  it("ITEMS_CAP, PROGRESS_DAYS, MIN_REASONING and the active window of the stage hints are the API's values (apps/api/src/brain/limits.ts)", async () => {
    const api = (await import(/* @vite-ignore */ join(import.meta.dirname, "../../api/src/brain/limits.ts"))) as { RECORDS: number; PROGRESS_DAYS: number; MIN_REASONING: number; ACTIVE_DAYS: number };
    expect(ITEMS_CAP).toBe(api.RECORDS); expect(PROGRESS_DAYS).toBe(api.PROGRESS_DAYS); expect(MIN_REASONING).toBe(api.MIN_REASONING);
    expect(STAGE_STATUS["active"]!.hint).toContain(`last ${api.ACTIVE_DAYS} days`); expect(STAGE_STATUS["idle"]!.hint).toContain(`last ${api.ACTIVE_DAYS} days`);
    const brainTs = readFileSync(join(import.meta.dirname, "../../api/src/brain/brain.ts"), "utf8");
    // the API reads them from limits.ts, not from copies
    expect(brainTs).toContain('from "./limits.js"'); expect(brainTs).not.toMatch(/interval '\d+ days'/); expect(brainTs).toContain("reasoning: text(MIN_REASONING)"); expect(brainTs).toContain("LIMIT ${RECORDS}");
  });
});

describe("Grok 13 C edit 6: the readiness fixture agrees with the committed definitions", () => {
  it("eight gates as in eval/loop/readiness-gates.json, total 8, passed = gates with status pass", () => {
    const defs = JSON.parse(readFileSync(join(import.meta.dirname, "../../../eval/loop/readiness-gates.json"), "utf8")) as { gates?: Array<{ id: string }> } | Array<{ id: string }>;
    const ids = (Array.isArray(defs) ? defs : defs.gates ?? []).map((g) => g.id);
    expect(READY.gates.map((g) => g.id)).toEqual(ids); expect(READY.total).toBe(ids.length); expect(READY.total).toBe(8);
    expect(READY.passed).toBe(READY.gates.filter((g) => g.status === "pass").length);
  });
});
