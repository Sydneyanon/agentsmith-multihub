import { h } from "./dom.js";
import { ApiError } from "./api.js";
import { relativeTime } from "./format.js";
import { link } from "./router.js";
import { REFRESH_MS } from "./live.js";
import type { Ctx } from "./ctx.js";
import type { Mission, MissionRun } from "./types.js";
import { HUNT_STATUS, word } from "./vocab.js";
import { derived, live, N, nodes, pl, R } from "./num.js";
import { explain } from "./plain.js";
import { loadPipelineInputs, type PipelineInputs } from "./pipeline.js";
import { brainHero, heroModel, type BrainHero } from "./brain-hero.js";
import { isForge, type Forge } from "./view-brain.js";
import { needsYou } from "./overview.js";
import { OVERALL } from "./view-loop.js";
import { isMission } from "./view-mission.js";
import { huntFilm, type HuntFilmOpts } from "./hunt-film.js";
import { boardActions, boardRow, bountySheet, sheetOverlay, workingText, type Board, type BoardItem } from "./view-bounty-board.js";
import { provenText, type HuntReport } from "./view-hunt-reports.js";
import type { ScoutData } from "./view-suggestions.js";
import type { ThreadListItem } from "./view-council.js";
import { todayLine, type SubmissionCounts, type SubmissionList } from "./view-submissions.js";

/**
 * Today, the first page (TSK, 9 Dec 2026: "flow like water"; then "rethink it": the live hunt on top, no old cards). One stream, read
 * top to bottom, every card opens its detail in one tap.
 *   1. The hunt film (hunt-film.ts): the nightly hunt as it runs, behind the door of the step really running, or the corridor at rest,
 *      with last night's replay one tap away (TSK, 9 Dec 2026: the approved "One run, the film" prototype). Under it,
 *      only when something is actually running: the investigations the mission record says are active, bounties the board marks as
 *      worked on, and contests the hunting session is still looking at (runningCards).
 *   2. Needs you: only what is decided the way we work now: hunt reports ready for him, scout suggestions to approve or reject, and
 *      Council threads waiting for his reply with a message in the last 7 days. The older engine's decisions (overview.ts needsYou) and
 *      older threads are not cards: one quiet line says how many are parked and where (More › Older pipeline, Council).
 *   2b. One small line for Submissions (0058), only when there is one: how many are ready to send, how many wait for an answer, and
 *      the total paid; a tap opens Bounties › Submissions.
 *   3. Latest results: the newest hunt reports; its heading opens the Results tab (what the nightly hunt scored).
 *   4. Best bounties: the board's top three rows as slim cards (boardRow, slim: name, amount, two chips); a tap opens the same sheet as the Bounties tab.
 *   5. The pipeline: the Engine page's picture (brain-hero.ts, same records, same honesty rules), compact, with one status line; a tap opens Engine.
 * Nothing here is typed in: a record that cannot be read makes its section say so, and "Nothing needs you" is only said when every
 * record that could hold a decision was read.
 */

export type NeedCard = { key: string; title: string; detail: string; href: string; action: string };
export type RunningCard = { key: string; title: string; detail: string; href: string; done: number | null; total: number | null };
/** What Today reads. `null` means the record could not be read (or is not installed); an empty list means it was read and is empty. */
export interface TodayData {
  now: number;
  mission: Mission | null; board: Board | null; pipe: PipelineInputs | null; forge: Forge | null;
  proposals: ProposalLite[] | null; scout: ScoutData | null; council: ThreadListItem[] | null; reports: HuntReport[] | null;
  /** Submissions' counts (0058); null when they could not be read or are not installed */
  subs?: SubmissionCounts | null;
  /** records that hold decisions and could not be read: named on the page so an empty list is never a false "nothing" */
  unread: string[];
}
export interface ProposalLite { id: string; repository: string; proposed_at: string; expires_at: string; programme?: { project_name?: string } | null; project_name?: string }

// ------------------------------------------------------------------------------------------------ the model (pure, tested)
/** A Council thread waiting for the owner is a card only while its last message is this recent. */
export const THREAD_FRESH_MS = 7 * 24 * 3600_000;
const waitingForOwner = (d: TodayData) => (d.council ?? []).filter((x) => x.status === "open" && x.waiting_for.includes("owner"));
const isFresh = (t: ThreadListItem, now: number) => { const at = Date.parse(t.last_message_at ?? ""); return Number.isFinite(at) && now - at <= THREAD_FRESH_MS; };

/** Every card for "Needs you", in the order he would act on them: only what is decided the way we work now. */
export function needCards(d: TodayData): NeedCard[] {
  const out: NeedCard[] = [];
  // TSK, 9 Dec 2026: research proposals from the older built-in pipeline (the bounty bridge) are not how hunts start any more, and the
  // older engine's decisions (loop, Brain, Forge: overview.ts needsYou) are not cards either. They stay readable under More › Older pipeline.
  for (const r of (d.reports ?? []).filter((x) => x.status === "ready_for_owner")) out.push({ key: `report-${r.slug}`, title: `Hunt report ready: ${r.title}`,
    detail: `${provenText(r)} proven · read it and decide whether to submit`, href: link("hunts", r.slug), action: "Read" });
  for (const s of (d.scout?.items ?? []).filter((x) => x.status === "suggested")) out.push({ key: `scout-${s.id}`, title: `Scout suggestion: ${s.title}`,
    detail: `${s.max_reward_text || "Reward not stated"} · approve or reject it`, href: link("bounties", "scout"), action: "Decide" });
  for (const t of waitingForOwner(d).filter((x) => isFresh(x, d.now))) out.push({ key: `council-${t.id}`, title: `Council: ${t.title}`,
    detail: `Waiting for your reply · last message ${relativeTime(t.last_message_at, new Date(d.now))}`, href: link("council", t.id), action: "Reply" });
  return out;
}

/** What Needs you leaves out on purpose: the older engine's decisions and Council threads quiet for more than 7 days. */
export function parked(d: TodayData): { decisions: number; threads: number } {
  return { decisions: d.pipe ? needsYou({ ...d.pipe, forge: d.forge }).length : 0, threads: waitingForOwner(d).filter((x) => !isFresh(x, d.now)).length };
}
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const runTitle = (r: Pick<MissionRun, "project_name" | "repository">) => r.project_name ?? r.repository ?? "Investigation";
/** The step a run is on: the first running step, else the first one not finished. */
function runStep(r: MissionRun): MissionRun["steps"][number] | null {
  return r.steps.find((s) => s.status === "running") ?? r.steps.find((s) => s.status !== "succeeded") ?? null;
}
/** Every card for "Running now": active investigations, then bounties the board marks as worked on (not already listed), then live hunts. */
export function runningCards(d: TodayData): RunningCard[] {
  const out: RunningCard[] = []; const seen = new Set<string>();
  for (const r of d.mission?.current.active ?? []) {
    seen.add(r.id); const st = runStep(r); const done = r.steps.filter((s) => s.status === "succeeded").length;
    const what = st ? workingText({ run_id: r.id, status: r.status, repository: r.repository ?? "", step: st.key, step_status: st.status, live: !!st.live, started_at: r.started_at }) : r.status.replace(/_/g, " ");
    out.push({ key: `run-${r.id}`, title: runTitle(r), detail: `${r.steps.length ? `Step ${Math.min(done + 1, r.steps.length)} of ${r.steps.length} · ` : ""}${what}${r.started_at ? ` · started ${relativeTime(r.started_at, new Date(d.now))}` : ""}`,
      href: `#/mission/run/${r.id}`, done, total: r.steps.length || null });
  }
  for (const b of (d.board?.items ?? []).filter((x) => x.working && !seen.has(x.working.run_id))) {
    const w = b.working!; out.push({ key: `run-${w.run_id}`, title: b.project, detail: `Being investigated · ${workingText(w)}`, href: `#/mission/run/${w.run_id}`, done: null, total: null });
  }
  for (const r of (d.reports ?? []).filter((x) => x.status === "hunting")) out.push({ key: `hunt-${r.slug}`, title: `Hunting: ${r.title}`,
    detail: `${word(HUNT_STATUS, r.status).label} · ${r.platform} · updated ${relativeTime(r.created_at, new Date(d.now))}`, href: link("hunts", r.slug), done: null, total: null });
  return out;
}

/** The newest hunt reports first. */
export const latestReports = (reports: HuntReport[], n = 3): HuntReport[] => [...reports].sort((a, b) => b.created_at.localeCompare(a.created_at)).slice(0, n);

// ------------------------------------------------------------------------------------------------ the view
const secHead = (title: string, extra: Node | null = null): HTMLElement => h("h2", { class: "td-h" }, h("span", {}, title), extra);
const more = (href: string, text: string): HTMLElement => h("a", { class: "td-more", href }, text);
const quiet = (text: string): HTMLElement => h("p", { class: "td-quiet" }, text);

/** The one quiet line under Needs you when something was left out on purpose; null when nothing was. Not counted in the badge. */
export function parkedLine(d: TodayData): HTMLElement | null {
  const p = parked(d); if (!p.decisions && !p.threads) return null;
  const parts: Node[] = [];
  if (p.decisions) parts.push(document.createTextNode(`${plural(p.decisions, "older-engine decision is", "older-engine decisions are")} parked under `), h("a", { href: "#/review" }, "More › Older pipeline"));
  if (p.threads) parts.push(document.createTextNode(`${p.decisions ? "; " : ""}${plural(p.threads, "Council thread", "Council threads")} quiet for over a week ${p.threads === 1 ? "is" : "are"} in `), h("a", { href: "#/council" }, "Council"));
  return h("p", { class: "td-note td-parked" }, ...parts, ".");
}

export function needsSection(d: TodayData): HTMLElement {
  const cards = needCards(d);
  return h("section", { class: "td-sec td-needs", "aria-label": "Needs you" },
    secHead("Needs you", cards.length ? h("span", { class: "td-count" }, String(cards.length)) : null),
    cards.length ? h("div", { class: "td-list" }, ...cards.map((c) => h("a", { class: "td-card is-need", href: c.href, "data-need": c.key },
      h("span", { class: "td-t" }, h("b", {}, ...explain(c.title)), h("small", {}, ...explain(c.detail))), h("span", { class: "td-act" }, c.action))))
      : quiet(d.unread.length ? "Nothing waiting in the records that could be read." : "Nothing needs you"),
    d.unread.length ? h("p", { class: "td-note" }, `Could not check: ${d.unread.join(", ")}.`) : null,
    parkedLine(d));
}

/**
 * Old-engine investigations and contests still being hunted, under the live hunt, only while something runs. Nothing running is no
 * box at all (the live hunt card says what is happening); the recorded replay is reachable from More › Mission Control.
 */
export function runningSection(d: TodayData): HTMLElement | null {
  const cards = runningCards(d);
  if (!cards.length) return !d.mission && !d.board ? h("p", { class: "td-note td-running" }, "Could not read which investigations are running.") : null;
  return h("section", { class: "td-sec td-running", "aria-label": "Also running" }, secHead("Also running"),
    h("div", { class: "td-list" }, ...cards.map((c) => h("a", { class: "td-card", href: c.href, "data-run": c.key },
      h("span", { class: "td-t" }, h("b", {}, c.title), h("small", {}, c.detail),
        c.total ? h("span", { class: "td-bar", role: "img", "aria-label": `${c.done} of ${c.total} steps done` }, h("i", { style: `width:${Math.round(((c.done ?? 0) / c.total) * 100)}%` })) : null),
      h("span", { class: "td-chev", "aria-hidden": "true" }, "›")))));
}

/** The one line under the picture: the loop record's overall word, and the records written in the picture's window. */
export function pipelineLine(d: TodayData): HTMLElement {
  const p = d.pipe; const lp = p?.loop ?? null;
  const overall = lp ? OVERALL[lp.overall]?.label ?? lp.overall : null;
  const count = p?.brain ? (() => { const m = heroModel(p.brain, d.forge, null, { mission: p.mission, loop: lp }); const B = live("GET /v1/brain", p.brain);
    return R`${pl(N(m.fired, derived(B, "sum of the records written in the window across the picture's regions")), "record")} in the last ${N(m.windowHours, B)} hours`; })() : null;
  return h("div", { class: "td-pipe-line", role: "status" },
    h("span", { class: "td-t" }, h("b", { class: `td-sync tone-${lp ? OVERALL[lp.overall]?.tone ?? "grey" : "grey"}` }, overall ?? "Loop record not available"),
      count ? h("small", {}, ...nodes(count)) : h("small", {}, "The Brain record could not be read.")),
    h("span", { class: "td-more" }, "Open the engine ›"));
}

export function bestSection(d: TodayData, onPick: (b: BoardItem) => void): HTMLElement {
  const b = d.board; const items = b?.items.slice(0, 3) ?? [];
  const top = b?.items.find((i) => i.priority !== null)?.priority ?? 0;
  return h("section", { class: "td-sec td-best", "aria-label": "Best bounties" },
    secHead("Best bounties", b ? more("#/bounties", `All ${b.total} ›`) : null),
    !b ? quiet("Could not read the bounty list.") : items.length ? h("ol", { class: "bb-list td-rows" }, ...items.map((x, i) => boardRow(x, i + 1, top, new Set(), onPick, { slim: true })))
      : quiet("No bounties yet."));
}

export function resultsSection(d: TodayData): HTMLElement {
  const r = d.reports;
  return h("section", { class: "td-sec td-results", "aria-label": "Latest results" },
    secHead("Latest results", more("#/results", "Results ›")),
    r === null ? quiet("Could not read the hunt reports.") : !r.length ? quiet("No hunt reports yet.")
      : h("div", { class: "td-list" }, ...latestReports(r).map((x) => { const w = word(HUNT_STATUS, x.status);
        return h("a", { class: "td-card", href: link("hunts", x.slug), "data-report": x.slug },
          h("span", { class: "td-t" }, h("b", {}, x.title), h("small", {}, `${x.platform} · ${w.label} · ${relativeTime(x.created_at, new Date(d.now))}`)),
          h("span", { class: `td-res tone-${w.tone}` }, x.total_claims ? `${provenText(x)} proven` : "No claims", x.est_payout_usd !== null ? h("small", {}, `est. $${Math.round(x.est_payout_usd).toLocaleString("en-US")}`) : null),
          h("span", { class: "td-chev", "aria-hidden": "true" }, "›")); })));
}

/** The one Submissions line under Needs you; null when there is no submission or they could not be read (said nowhere else: it is a line, not a decision record). */
export function subsLine(d: TodayData): HTMLElement | null {
  const text = todayLine(d.subs ?? null);
  return text ? h("a", { class: `td-note td-subs${(d.subs?.ready ?? 0) > 0 ? " has-ready" : ""}`, href: link("bounties", "submissions") }, text, h("span", { "aria-hidden": "true" }, " ›")) : null;
}

/** Reads everything Today shows, in parallel. A record that fails becomes null; it never throws. */
export async function loadToday(ctx: Ctx): Promise<TodayData> {
  const q = <T>(p: Promise<T>): Promise<T | null> => p.then((v) => v, () => null);
  const [mission, board, forge, proposals, scout, council, reports, subs] = await Promise.all([
    q(ctx.api.get<unknown>("/v1/mission")).then((m) => (isMission(m) ? m : null)),
    q(ctx.api.get<Board>("/v1/bounties/board")).then((b) => (b && Array.isArray(b.items) ? b : null)),
    q(ctx.api.get<unknown>("/v1/brain/forge")).then((f) => (isForge(f) ? f : null)),
    // approvals not installed is a state, not a failure: nothing can wait for a signature then
    ctx.api.get<{ installed?: boolean; items?: ProposalLite[] }>("/v1/research/proposals?state=open").then((x) => (x.installed === false ? [] : x.items ?? []),
      (e: unknown) => { const b = e instanceof ApiError ? (e.body as { error?: string } | undefined) : undefined; return b?.error === "approvals_not_installed" ? [] : null; }),
    q(ctx.api.get<ScoutData>("/v1/bounties/scout")).then((x) => (x && Array.isArray(x.items) ? x : null)),
    q(ctx.api.get<{ installed?: boolean; items?: ThreadListItem[] }>("/v1/council/threads")).then((x) => (!x ? null : x.installed === false ? [] : Array.isArray(x.items) ? x.items : null)),
    q(ctx.api.get<{ items: HuntReport[] }>("/v1/bounties/reports")).then((x) => (x && Array.isArray(x.items) ? x.items : null)),
    q(ctx.api.get<SubmissionList>("/v1/hunts/submissions")).then((x) => (x && x.installed && x.counts ? x.counts : null)),
  ]);
  const pipe = await loadPipelineInputs(ctx, { mission, board });
  // the older engine's decisions are not cards any more, so an unreadable loop or Brain record does not make "Needs you" unsure
  const unread = [scout === null ? "scout suggestions" : null, reports === null ? "hunt reports" : null, council === null ? "Council" : null].filter((x): x is string => !!x);
  return { now: Date.now(), mission, board, pipe, forge, proposals, scout, council, reports, subs, unread };
}

export function renderToday(ctx: Ctx, opts: { hero?: BrainHero; live?: HuntFilmOpts } = {}): HTMLElement {
  const overlay = sheetOverlay();
  const msg = h("div", { class: "bb-msg", role: "status" });
  // one slot per section; each fades in once, when its first content arrives, and is then updated in place (no replayed motion)
  const slot = () => h("div", { class: "td-slot" });
  const needs = slot(); const subsSlot = slot(); const running = slot(); const best = slot(); const results = slot(); const pipeSlot = slot();
  const fill = (el: HTMLElement, node: Node | null) => { el.replaceChildren(...(node ? [node] : [])); if (node && !el.classList.contains("is-in")) el.classList.add("is-in"); };
  // one picture per visit, updated in place on every refresh (as on the Engine page); compact on Today, the full picture is on Engine
  const hero = opts.hero ?? brainHero({ height: (w) => (w < 560 ? 240 : 260) });
  const line = h("div", {});
  const heroBox = h("div", { class: "td-hero" });
  const pipe = h("section", { class: "td-sec td-pipe", "aria-label": "The pipeline" }, secHead("Pipeline", more("#/engine", "Engine ›")),
    h("div", { class: "td-pipe-card", role: "link", tabindex: "0", "aria-label": "Open the engine",
      onclick: () => { location.hash = "#/engine"; }, onkeydown: (e: Event) => { if ((e as KeyboardEvent).key === "Enter") location.hash = "#/engine"; } }, heroBox, line));
  const root = h("div", { class: "view today" },
    h("div", { class: "td-head" }, h("h1", {}, "Today"), h("span", { class: "td-chip-slot" })),
    msg, huntFilm(ctx, opts.live), running, needs, subsSlot, results, best, pipeSlot, overlay.el);
  const act = boardActions(ctx, (node) => msg.replaceChildren(typeof node === "string" ? h("p", { class: "small" }, node) : node), () => void load(), overlay.close);
  const pick = (b: BoardItem) => { if (b.working) { location.hash = `#/mission/run/${b.working.run_id}`; return; } overlay.open(bountySheet(b, overlay.close, act)); };
  const load = async (): Promise<void> => {
    const d = await loadToday(ctx);
    fill(needs, needsSection(d)); fill(subsSlot, subsLine(d)); fill(running, runningSection(d)); if (!pipeSlot.firstChild) fill(pipeSlot, pipe);
    if (d.pipe?.brain) { hero.update(d.pipe.brain, d.forge, null, { mission: d.pipe.mission, loop: d.pipe.loop }); if (!heroBox.contains(hero.el)) heroBox.replaceChildren(hero.el); }
    else heroBox.replaceChildren(h("p", { class: "td-quiet" }, "The pipeline picture needs the Brain record, which could not be read."));
    line.replaceChildren(pipelineLine(d)); fill(best, bestSection(d, pick)); fill(results, resultsSection(d));
  };
  let started = false;
  const tick = () => { if (started && !root.isConnected) return; if (root.isConnected) started = true;
    if (typeof document === "undefined" || (document.visibilityState !== "hidden" && !overlay.isOpen())) void load().catch(() => undefined); setTimeout(tick, REFRESH_MS); };
  tick();
  return root;
}
