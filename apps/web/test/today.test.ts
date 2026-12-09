// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { bestSection, latestReports, needCards, needsSection, parked, pipelineLine, renderToday, resultsSection, runningCards, runningSection, THREAD_FRESH_MS, type TodayData } from "../src/view-today.js";
import { olderDecisions } from "../src/view-review.js";
import { needsYou } from "../src/overview.js";
import { MORE, renderMore } from "../src/view-more.js";
import { ENGINE_LINKS } from "../src/view-engine.js";
import { navSection, renderRoute } from "../src/main.js";
import { parseHash } from "../src/router.js";
import { NAV } from "../src/vocab.js";
import { TABS } from "../src/view-bounties.js";
import { brainHero } from "../src/brain-hero.js";
import type { Brain } from "../src/view-brain.js";
import type { Mission, MissionRun } from "../src/types.js";
import { boardRow, type Board, type BoardItem } from "../src/view-bounty-board.js";
import type { HuntReport } from "../src/view-hunt-reports.js";
import type { ScoutData, Suggestion } from "../src/view-suggestions.js";
import type { ThreadListItem } from "../src/view-council.js";
import type { Ctx } from "../src/ctx.js";

// Test fixtures only: made-up records in the real shapes of the endpoints Today reads.
const fx = <T>(n: string): T => JSON.parse(readFileSync(join(__dirname, "fixtures", `${n}.json`), "utf8")) as T;
const NOW = Date.parse("2026-12-09T10:00:00Z");
const iso = (hoursAgo: number) => new Date(NOW - hoursAgo * 3600_000).toISOString();
const flush = () => new Promise((r) => setTimeout(r, 0));

const run = (id: string, over: Partial<MissionRun> = {}): MissionRun => ({ id, workflow_type: "repository_research", status: "running", created_at: iso(1), started_at: iso(1), repository: "acme/vault", bounty_id: null, project_name: "Vault",
  steps: [{ key: "acquire_repository", status: "succeeded", started_at: null, completed_at: null, live: false }, { key: "analyze_structure", status: "running", started_at: null, completed_at: null, live: true },
    { key: "challenge_leads", status: "queued", started_at: null, completed_at: null, live: false }, { key: "build_dossier", status: "queued", started_at: null, completed_at: null, live: false }], ...over });
const mission = (active: MissionRun[] = []): Mission => ({ version: "mission/1", generated_at: iso(0),
  scout: { sweeping: false, last_run: null, recent_runs: [], next_due_at: null, sources: [], totals: { programmes: 4, active_or_reported: 3, new_7d: 1 } }, bounties: { order: "priority", suitable: 0, top: [] },
  current: { active, last_finished: null }, replay: { source: { path: "p", sha256: "a".repeat(64), recorded_at: iso(9), result: "PASS" }, label: "R", target: { programme: "T", repository: "a/b", commit: "c".repeat(40) }, stages: [] } });
const item = (i: number, over: Partial<BoardItem> = {}): BoardItem => ({ id: `00000000-0000-4000-8000-00000000000${i}`, project: `Bounty ${i}`, key: null, priority: 80 - i, reward: 1000 * i, status: "active", verification: "official_confirmed",
  eligibility: { tier: "eligible", engineSuitable: true }, has_repository: true, chains: [], first_seen_at: iso(99), sources: [], working: null, ...over });
const board = (items: BoardItem[], total = items.length): Board => ({ total, items });
const report = (slug: string, over: Partial<HuntReport> = {}): HuntReport => ({ id: slug, slug, version: 1, title: `Contest ${slug}`, platform: "Sherlock", contest_url: "https://example.invalid/c", status: "nothing_found", pool_usd: null,
  est_payout_usd: null, summary: "s", claims: [], tokens_used: null, created_at: iso(5), proven_claims: 0, total_claims: 0, ...over });
const suggestion = (id: string, status: Suggestion["status"]): Suggestion => ({ id, title: `Suggested ${id}`, url: null, source_url: "https://example.invalid/p", platform: "X", max_reward_text: "$50k", scope_summary: "", code_url: null,
  deadline: null, kind: "contract", needed_capability: "solidity", created_at: iso(3), status, decided_at: null, decision_note: null, program_id: null, next: "none", coverage: { covered: true, engines: [], reason: "r" } });
const scout = (items: Suggestion[]): ScoutData => ({ runs: [], items, gaps: [], rules: { per_day: 3, gap_count: 3, gap_reward_usd: 100000 } });
const thread = (id: string, waiting: string[], status: "open" | "closed" = "open", lastHoursAgo = 2): ThreadListItem => ({ id, kind: "chat", title: `Thread ${id}`, private: true, limits: { max_ai_streak: 2, max_refine_exchanges: 3 },
  created_at: iso(10), status, killed: false, last_message_at: iso(lastHoursAgo), message_count: 4, waiting_for: waiting, exchanges: 0, last_author: "claude" });
const data = (over: Partial<TodayData> = {}): TodayData => ({ now: NOW, mission: mission(), board: board([]), pipe: null, forge: null, proposals: [], scout: scout([]), council: [], reports: [], unread: [], ...over });

describe("Today: navigation", () => {
  it("five places; the empty hash and unknown routes land on Today; old links keep working", () => {
    expect(NAV.filter((n) => !n.hidden).map((n) => [n.id, n.hash])).toEqual([["today", "#/today"], ["bounties", "#/bounties"], ["hunts", "#/hunts"], ["results", "#/results"], ["more", "#/more"]]);
    expect(parseHash("#/results").name).toBe("results");
    expect(parseHash("").name).toBe("today"); expect(parseHash("#/").name).toBe("today");
    expect(parseHash("#/mission/run/r1")).toMatchObject({ name: "mission", id: "run", sub: "r1" });
    expect(parseHash("#/mission/replay")).toMatchObject({ name: "mission", id: "replay" });
  });
  it("each page lights the place it belongs to", () => {
    const at = (hash: string) => navSection(parseHash(hash));
    expect([at(""), at("#/bounties"), at("#/bounties/scout"), at("#/bounties/reports"), at("#/hunts"), at("#/hunts/x"), at("#/results")]).toEqual(["today", "bounties", "bounties", "hunts", "hunts", "hunts", "results"]);
    for (const h of ["#/mission", "#/mission/run/r1", "#/review", "#/council", "#/engine", "#/engines", "#/brain", "#/loop", "#/control", "#/operations", "#/more"]) expect(at(h)).toBe("more");
  });
});

describe("Today: needs you", () => {
  it("collects what is decided the way we work now, each with a link to where he decides", () => {
    const d = data({
      proposals: [{ id: "p1", repository: "acme/vault", proposed_at: iso(2), expires_at: iso(-20), programme: { project_name: "Vault" } }],
      scout: scout([suggestion("s1", "suggested"), suggestion("s2", "listed")]),
      reports: [report("ready", { status: "ready_for_owner", proven_claims: 1, total_claims: 2 }), report("done")],
      council: [thread("t1", ["owner"]), thread("t2", ["grok"]), thread("t3", ["owner"], "closed")],
    });
    const cards = needCards(d);
    expect(cards.map((c) => [c.title, c.href])).toEqual([
      ["Hunt report ready: Contest ready", "#/hunts/ready"], ["Scout suggestion: Suggested s1", "#/bounties/scout"], ["Council: Thread t1", "#/council/t1"]]);
    const el = needsSection(d);
    expect(el.querySelector(".td-count")!.textContent).toBe("3");
    expect([...el.querySelectorAll("a.td-card.is-need")].map((a) => a.getAttribute("href"))).toEqual(["#/hunts/ready", "#/bounties/scout", "#/council/t1"]);
    expect(el.querySelector(".td-act")!.textContent).toBe("Read");
    expect(el.querySelector(".td-parked")).toBeNull(); // nothing parked, no line
  });
  it("the older engine's decisions and Council threads quiet for over a week are not cards: one quiet line says where they are", () => {
    const brain = fx<Brain>("brain");
    const pipe = { now: NOW, mission: null, board: null, autopilot: null, brain, evaluation: null, loop: null, library: null };
    const old = needsYou({ ...pipe, forge: null });
    expect(old.some((n) => n.href === "#/brain/adjudication" && /wait/.test(n.text))).toBe(true); // the fixture holds leads waiting for a verdict
    const d = data({ pipe, council: [thread("fresh", ["owner"]), thread("stale", ["owner"], "open", THREAD_FRESH_MS / 3600_000 + 1)] });
    expect(needCards(d).map((c) => c.key)).toEqual(["council-fresh"]);
    expect(needCards(d).some((c) => c.href === "#/brain/adjudication" || /APEX|go live|compiler|verdict/i.test(c.title))).toBe(false);
    expect(parked(d)).toEqual({ decisions: old.length, threads: 1 });
    const el = needsSection(d);
    expect(el.querySelector(".td-count")!.textContent).toBe("1"); // the badge counts cards only
    const line = el.querySelector(".td-parked")!;
    expect(line.textContent).toBe(`${old.length} older-engine decision${old.length === 1 ? " is" : "s are"} parked under More › Older pipeline; 1 Council thread quiet for over a week is in Council.`);
    expect([...line.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(["#/review", "#/council"]);
    // only parked items: "Nothing needs you", with the line under it
    const none = needsSection(data({ pipe }));
    expect(none.querySelector(".td-quiet")!.textContent).toBe("Nothing needs you"); expect(none.querySelector(".td-count")).toBeNull();
    expect(none.querySelector(".td-parked a")!.getAttribute("href")).toBe("#/review");
  });
  it("the older engine's decisions have a home: a folded section on the Older pipeline page, with their links", () => {
    const brain = fx<Brain>("brain");
    const list = needsYou({ now: NOW, mission: null, board: null, autopilot: null, brain, evaluation: null, loop: null, library: null, forge: null });
    const el = olderDecisions(list);
    expect([...el.querySelectorAll("a.td-card")].map((a) => a.getAttribute("href"))).toEqual(list.map((n) => n.href ?? "#/engine"));
    expect(olderDecisions([]).textContent).toContain("asks nothing of you");
  });
  it("says “Nothing needs you” only when every record was read; otherwise names what could not be checked", () => {
    expect(needsSection(data()).querySelector(".td-quiet")!.textContent).toBe("Nothing needs you");
    const partial = needsSection(data({ scout: null, unread: ["scout suggestions"] }));
    expect(partial.textContent).not.toContain("Nothing needs you"); expect(partial.textContent).toContain("Could not check: scout suggestions.");
  });
});

describe("Today: also running (under the live hunt)", () => {
  it("active investigations with their step, board bounties being worked on, and contests still being hunted", () => {
    const w = { run_id: "r2", status: "running", repository: "x/y", step: "challenge_leads", step_status: "running", live: true, started_at: null };
    const d = data({ mission: mission([run("r1")]), board: board([item(1, { working: { ...w, run_id: "r1" } }), item(2, { project: "Other", working: w })]),
      reports: [report("live", { status: "hunting" })] });
    const cards = runningCards(d);
    expect(cards.map((c) => [c.title, c.href])).toEqual([["Vault", "#/mission/run/r1"], ["Other", "#/mission/run/r2"], ["Hunting: Contest live", "#/hunts/live"]]);
    expect(cards[0]!.detail).toMatch(/^Step 2 of 4 · analysing/); expect([cards[0]!.done, cards[0]!.total]).toEqual([1, 4]);
    const el = runningSection(d)!;
    expect(el.querySelectorAll("a.td-card")).toHaveLength(3); expect(el.querySelector(".td-bar")!.getAttribute("aria-label")).toBe("1 of 4 steps done");
  });
  it("nothing running is no box and no replay link (the live hunt card says what is happening); unreadable records are named", () => {
    expect(runningSection(data())).toBeNull();
    expect(runningSection(data({ mission: null, board: null }))!.textContent).toBe("Could not read which investigations are running.");
  });
});

describe("Today: best bounties and latest results", () => {
  it("the board's top three rows, the same row as the Bounties tab, and a link to all of them", () => {
    const picked: string[] = [];
    const el = bestSection(data({ board: board([item(1), item(2), item(3), item(4)], 422) }), (b) => picked.push(b.project));
    expect([...el.querySelectorAll("li.bb-row .bb-name")].map((n) => n.firstChild!.textContent)).toEqual(["Bounty 1", "Bounty 2", "Bounty 3"]);
    expect(el.querySelector('a.td-more[href="#/bounties"]')!.textContent).toBe("All 422 ›");
    el.querySelector<HTMLAnchorElement>("li.bb-row a")!.click(); expect(picked).toEqual(["Bounty 1"]);
    expect(bestSection(data({ board: null }), () => undefined).textContent).toContain("Could not read the bounty list.");
  });
  it("slim cards on Today: name, the amount on the right, at most two chips by importance; no rank, bar or priority (the Bounties tab keeps the full row)", () => {
    const hack = "hack boost +5 (5 per recent hack, at most 10): Example was hacked on 2026-12-06 in the same kind of code (bridge)";
    const el = bestSection(data({ board: board([
      item(1, { reward: 1_000_000, bond: { text: "1337 SAFE" }, has_repository: false }),
      item(2, { reward: 500_000, hack_boost: hack, hunt: { selected: true, decided_by: "owner", decided_at: iso(1), bond_acknowledged: false }, bond: { text: null } }),
      item(3, { reward: null }),
    ]) }), () => undefined);
    const rows = [...el.querySelectorAll("li.bb-row")];
    for (const r of rows) { expect(r.classList.contains("is-slim")).toBe(true); expect(r.querySelector(".bb-rank, .bb-bar")).toBeNull(); expect(r.textContent).not.toMatch(/priority|unscored/); }
    expect(rows.map((r) => r.querySelector(".bb-amt")!.textContent)).toEqual(["$1M", "$500k", "reward not stated"]);
    expect(rows.map((r) => [...r.querySelectorAll(".bb-meta .badge")].map((c) => c.textContent))).toEqual([
      ["bond required", "no repo yet"], ["hunting", "recent hack +5"], ["repo mapped"]]);
    // the same item on the Bounties tab still draws every chip, the bar and the priority
    const full = boardRow(item(2, { hack_boost: hack, hunt: { selected: true, decided_by: "owner", decided_at: iso(1), bond_acknowledged: false }, bond: { text: null } }), 1, 80, new Set());
    expect(full.querySelector(".bb-bar")).not.toBeNull(); expect(full.textContent).toContain("priority 78.0");
    expect([...full.querySelectorAll(".bb-meta .badge")].map((c) => c.textContent)).toEqual(["hunting", "official", "eligible", "bond required", "repo mapped", "recent hack +5"]);
  });
  it("the newest hunt reports, with what each report says and nothing invented", () => {
    const r = [report("old", { created_at: iso(50) }), report("new", { created_at: iso(1), proven_claims: 2, total_claims: 3, est_payout_usd: 13100, status: "ready_for_owner" }), report("mid", { created_at: iso(10) }), report("older", { created_at: iso(90) })];
    expect(latestReports(r).map((x) => x.slug)).toEqual(["new", "mid", "old"]);
    const el = resultsSection(data({ reports: r }));
    const first = el.querySelector("a.td-card")!;
    expect(first.getAttribute("href")).toBe("#/hunts/new"); expect(first.querySelector(".td-res")!.textContent).toBe("2 of 3 provenest. $13,100");
    expect(el.querySelectorAll("a.td-card")[1]!.querySelector(".td-res")!.textContent).toBe("No claims"); // no payout field, none shown
    // the section's heading opens the Results tab
    expect(el.querySelector(".td-h a.td-more")!.getAttribute("href")).toBe("#/results"); expect(el.querySelector(".td-h a.td-more")!.textContent).toBe("Results ›");
    expect(resultsSection(data({ reports: [] })).querySelector('.td-h a.td-more[href="#/results"]')).not.toBeNull();
    expect(resultsSection(data({ reports: null })).textContent).toContain("Could not read the hunt reports.");
    expect(resultsSection(data({ reports: [] })).textContent).toContain("No hunt reports yet.");
  });
});

describe("Today: the pipeline strip", () => {
  it("one status line from the loop and Brain records; says so when they cannot be read", () => {
    const brain = fx<Brain>("brain");
    const line = pipelineLine(data({ pipe: { now: NOW, mission: null, board: null, autopilot: null, brain, evaluation: null, loop: null, library: null } }));
    expect(line.textContent).toMatch(/^Loop record not available\d+ records? in the last \d+ hoursOpen the engine ›$/);
    expect(line.querySelector("[data-src]")).not.toBeNull(); // the count carries its source
    expect(pipelineLine(data()).textContent).toContain("The Brain record could not be read.");
  });
  it("the page draws the real brain picture, compact, and a tap on it opens the Engine page", async () => {
    const brain = fx<Brain>("brain");
    const replies: Record<string, unknown> = { "/v1/mission": mission([run("r1")]), "/v1/bounties/board": board([item(1), item(2)]), "/v1/brain": brain,
      "/v1/research/proposals?state=open": { installed: false }, "/v1/bounties/scout": scout([suggestion("s1", "suggested")]), "/v1/council/threads": { installed: true, items: [] }, "/v1/bounties/reports": { items: [report("a")] },
      "/v1/hunts/live": { now: iso(0), installed: true, run: null, last_finished: null, next_run_at: null } };
    const ctx = { go: () => undefined, api: { get: (p: string) => (p in replies ? Promise.resolve(replies[p]) : Promise.reject(new Error("not served"))), post: () => Promise.resolve({}) } } as unknown as Ctx;
    const hero = brainHero({ reducedMotion: true, timeout: () => undefined });
    const el = renderToday(ctx, { hero, live: { schedule: () => undefined, every: () => undefined, reducedMotion: true } }); document.body.replaceChildren(el);
    for (let i = 0; i < 6; i++) await flush();
    expect(el.querySelector("h1")!.textContent).toBe("Today");
    expect(el.querySelector(".td-hero canvas.bnh-canvas")).not.toBeNull();
    // top to bottom: the hunt film, what else runs, Needs you, Latest results, Best bounties, the pipeline
    const order = [".hf", ".td-running", ".td-needs", ".td-results", ".td-best", ".td-pipe"].map((q) => el.querySelector(q)!);
    for (let i = 1; i < order.length; i++) expect(order[i - 1]!.compareDocumentPosition(order[i]!) & Node.DOCUMENT_POSITION_FOLLOWING, `${i}`).toBeTruthy();
    expect(el.querySelector(".hf .hf-sub")!.textContent).toBe("No hunt running.");
    expect(el.querySelector(".hf .hf-sub")!.getAttribute("role")).toBe("status");
    // the Brain's waiting leads are parked, not a card
    expect([...el.querySelectorAll(".td-needs a.td-card")].map((a) => a.getAttribute("href"))).toEqual(["#/bounties/scout"]);
    expect(el.querySelector(".td-needs .td-parked a")!.getAttribute("href")).toBe("#/review");
    expect(el.querySelector(".td-running a.td-card")!.getAttribute("href")).toBe("#/mission/run/r1");
    expect(el.querySelector('a[href="#/mission/replay"]')).toBeNull();
    expect(el.querySelectorAll(".td-best li.bb-row")).toHaveLength(2);
    location.hash = ""; el.querySelector<HTMLElement>(".td-pipe-card")!.click(); expect(location.hash).toBe("#/engine");
    expect(el.querySelector(".td-pipe .td-h a.td-more")!.getAttribute("href")).toBe("#/engine");
    // a tapped bounty opens the same sheet as the Bounties tab
    el.querySelector<HTMLAnchorElement>(".td-best li.bb-row a")!.click();
    expect(el.querySelector(".bb-sheet h2")!.textContent).toContain("Bounty 1");
    document.body.replaceChildren();
  });
});

describe("More", () => {
  it("every page that left navigation is reachable from More (Brain, Loop and Sentinel through Engine), and every Bounties section too", () => {
    const hrefs = MORE.flatMap((g) => g.links.map((l) => l.href));
    const reach = [...hrefs, ...(hrefs.includes("#/engine") ? ENGINE_LINKS.map((l) => l.href) : [])];
    for (const n of NAV.filter((x) => x.hidden)) expect(reach).toContain(n.hash);
    for (const h of ["#/brain", "#/brain/adjudication", "#/loop", "#/engines"]) expect(reach).toContain(h);
    for (const [k] of TABS.filter(([k]) => k !== "priority")) expect(hrefs).toContain(`#/bounties/${k}`);
    expect(hrefs).toContain("#/operations");
    expect(MORE.find((g) => g.title === "Engine health")!.links.map((l) => [l.label, l.href])).toEqual([["Engine", "#/engine"]]);
    for (const h of ["#/loop", "#/brain", "#/engines"]) expect(hrefs).not.toContain(h); // one Engine entry instead of three
    const el = renderMore();
    expect(el.querySelectorAll("a.more-link")).toHaveLength(hrefs.length);
    for (const a of el.querySelectorAll("a.more-link")) expect(a.querySelector("small")!.textContent!.length).toBeGreaterThan(0);
  });
  it("the Hunts tab shows the hunt reports panel", () => {
    const ctx = { go: () => undefined, api: { get: () => new Promise(() => undefined) } } as unknown as Ctx;
    const el = renderRoute(ctx, parseHash("#/hunts"));
    expect(el.querySelector("h1")!.textContent).toBe("Hunts"); expect(el.textContent).toContain("Hunt reports");
  });
});
