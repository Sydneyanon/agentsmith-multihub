import { h } from "./dom.js";
import { describeError } from "./api.js";
import { REFRESH_MS } from "./live.js";
import { compact } from "./live-hunt.js";
import type { Ctx } from "./ctx.js";

/**
 * Results (migration 0057; the agreed phone-first mock-up of 9 Dec 2026): what the nightly hunt scored. The hunt worker posts each run
 * when it is sealed and again when it is graded; this reads GET /v1/hunts/results (owner route) and refreshes while the tab is open.
 * Sections, top to bottom: Last night (with the coverage line) · Where bugs were lost (and, folded, the loss ledger of every graded run) · Same hunt, different rules · Last 7 nights · Scorecard (unseen runs only) · Rule changes ·
 * Claims (practice runs only; a live run's claims are unsubmitted bugs and stay in the hunt report).
 * Nothing is typed in: every word and number comes from that record. A section with no data for it is left out rather than shown as
 * zeros, and a run that is not graded yet says so instead of showing a score. Display only: nothing here starts, adopts or submits.
 * All text goes in through textContent (dom.ts h()).
 */
export type ListKey = "CERTAIN" | "PROBABLE" | "LEADS";
export interface ListResult { count: number; matched: number | null; payout_usd: number | null }
export type Lists = Record<ListKey, ListResult>;
export interface Arm { candidate_id: string; label: string; info_only: boolean; lists: Lists; tokens: number | null }
export interface Claim { id: string; title: string; list: ListKey; proof_replays: boolean; harm_text: string | null; matched: string | null; payout_usd: number | null; note: string | null }
export const MISS_STAGES = ["stone_unturned", "examined_not_suspected", "suspected_dropped", "claimed_not_proven", "proven_judged_out", "caught", "false_in_list"] as const;
export type MissStage = (typeof MISS_STAGES)[number];
export interface MissItem { stage: MissStage; label: string; bugs: number; highs: number; payout_usd: number }
export interface Coverage { stones: number; turned: number; unturned_value: number }
export interface LossLedger { unseen: MissItem[]; practice: MissItem[] }
export interface RuleItem { id: string; label: string; status: "testing" | "waiting" | "needs_owner"; position: number | null }
export interface ResultRun {
  run_key: string; target: string; platform: string; mode: "practice" | "live"; kind: "past" | "shadow" | "holdout" | "hack_replay" | "live";
  sealed_at: string; graded_at: string | null; unseen: boolean; grade_due: string | null;
  judged_total: number | null; caught_total: number | null; claims_total: number; harm_stated: number | null; lists: Lists;
  tokens: number | null; minutes: number | null; arms: Arm[]; claims: Claim[]; rule_queue: RuleItem[] | null;
  miss_breakdown?: MissItem[] | null; coverage?: Coverage | null; posts?: number; updated_at?: string;
}
export type Night = Pick<ResultRun, "run_key" | "target" | "mode" | "kind" | "sealed_at" | "graded_at" | "judged_total" | "caught_total" | "lists" | "miss_breakdown">;
export interface Scorecard { unseen_graded: number; sealed_waiting: number; next_grade_due: string | null; practice_runs: number }
/** the newest run of each mode in full (servers before the film's two door sets do not send it) */
export interface LatestByMode { practice: ResultRun | null; live: ResultRun | null }
export interface ResultsData { now: string; installed?: boolean; latest: ResultRun | null; latest_by_mode?: LatestByMode; nights: Night[]; scorecard: Scorecard; rule_queue: RuleItem[]; loss_ledger?: LossLedger }

export const LISTS: ReadonlyArray<{ key: ListKey; label: string; cls: string }> = [
  { key: "CERTAIN", label: "Certain", cls: "certain" }, { key: "PROBABLE", label: "Probable", cls: "probable" }, { key: "LEADS", label: "Leads", cls: "leads" }];
export const KIND_LABEL: Record<ResultRun["kind"], string> = { past: "Past contest", shadow: "Shadow run", holdout: "Held-out contest", hack_replay: "Hack replay", live: "Live hunt" };
export const EMPTY_TEXT = "No hunt has reported results yet. The first one appears after tonight's run.";
export const LIVE_CLAIMS_TEXT = "Live claims are in the hunt report";
/** "Last night" while the run was sealed within this long; older runs are headed "Latest run" */
export const LAST_NIGHT_MS = 36 * 3600_000;
const SRC = "GET /v1/hunts/results";

// ------------------------------------------------------------------------------------------------ the model (pure, tested)
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const two = (n: number) => String(n).padStart(2, "0");
/** "9 Dec 03:41 UTC" */
export function utcTime(iso: string): string { const d = new Date(iso); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${two(d.getUTCHours())}:${two(d.getUTCMinutes())} UTC`; }
/** "14 Feb 2027" */
export function utcDate(iso: string): string { const d = new Date(iso); return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; }
/** "$6,400" */
export const usd = (n: number): string => `$${Math.round(n).toLocaleString("en-US")}`;
/** 378 → "6h 18m"; 45 → "45m" */
export const minutesText = (m: number): string => (m < 60 ? `${m}m` : `${Math.floor(m / 60)}h ${two(m % 60)}m`);
/** 1 → "1st", 2 → "2nd", 11 → "11th" */
export function ordinal(n: number): string { const t = n % 100; const s = t >= 11 && t <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"; return `${n}${s}`; }

/** caught and wrong over Certain + Probable only; null while either list is not graded */
export function score(l: Lists): { caught: number; wrong: number } | null {
  const c = l.CERTAIN; const p = l.PROBABLE;
  if (c.matched === null || p.matched === null) return null;
  return { caught: c.matched + p.matched, wrong: c.count - c.matched + (p.count - p.matched) };
}
export interface ArmRow { key: string; label: string; lists: Lists; current: boolean; info_only: boolean; score: { caught: number; wrong: number } | null; best: boolean }
/**
 * One row for the run's own lists ("Current rules"), then one per candidate. The best row is marked only when graded: the most caught,
 * then the fewest wrong, among at least two graded rows, and only when exactly one row is best.
 */
export function armRows(run: Pick<ResultRun, "lists" | "arms">): ArmRow[] {
  const rows: ArmRow[] = [{ key: "current", label: "Current rules", lists: run.lists, current: true, info_only: false, score: score(run.lists), best: false },
    ...run.arms.map((a) => ({ key: a.candidate_id, label: a.label, lists: a.lists, current: false, info_only: a.info_only, score: score(a.lists), best: false }))];
  const graded = rows.filter((r) => r.score);
  if (graded.length >= 2) {
    const better = (a: ArmRow, b: ArmRow) => b.score!.caught - a.score!.caught || a.score!.wrong - b.score!.wrong;
    const sorted = [...graded].sort(better);
    if (better(sorted[0]!, sorted[1]!) !== 0) sorted[0]!.best = true;
  }
  return rows;
}
/** "Information only" when every candidate is information only */
export const allInfoOnly = (arms: Arm[]): boolean => arms.length > 0 && arms.every((a) => a.info_only);
/** each list's share of the row's claims, in percent (all zero when the row has no claims) */
export function shares(l: Lists): Record<ListKey, number> {
  const total = l.CERTAIN.count + l.PROBABLE.count + l.LEADS.count;
  const pct = (n: number) => (total ? Math.round((n / total) * 1000) / 10 : 0);
  return { CERTAIN: pct(l.CERTAIN.count), PROBABLE: pct(l.PROBABLE.count), LEADS: pct(l.LEADS.count) };
}

/** Last night's key figures: only those the record holds */
export function keyFigures(run: ResultRun): Array<[string, string]> {
  const out: Array<[string, string]> = [];
  const s = score(run.lists);
  if (s) out.push(["Caught in Certain + Probable", String(s.caught)], ["Wrong claims in Certain + Probable", String(s.wrong)]);
  const pays = LISTS.map((x) => run.lists[x.key].payout_usd).filter((x): x is number => x !== null);
  if (pays.length) out.push(["Payout matched (contest share)", usd(pays.reduce((a, b) => a + b, 0))]);
  if (run.harm_stated !== null) out.push(["Claims with harm stated in numbers", `${run.harm_stated} of ${run.claims_total}`]);
  if (run.tokens !== null && run.minutes !== null) out.push(["Tokens · time", `${compact(run.tokens)} · ${minutesText(run.minutes)}`]);
  else if (run.tokens !== null) out.push(["Tokens", compact(run.tokens)]);
  else if (run.minutes !== null) out.push(["Time", minutesText(run.minutes)]);
  return out;
}

/** the last seven graded nights (oldest first) with a judged total, for the bar chart */
export function trend(nights: Night[], n = 7): Array<{ key: string; caught: number; judged: number; title: string }> {
  return nights.filter((x) => x.graded_at && x.judged_total !== null && x.caught_total !== null).slice(-n)
    .map((x) => ({ key: x.run_key, caught: x.caught_total!, judged: x.judged_total!, title: `${x.target} · sealed ${utcTime(x.sealed_at)}` }));
}

/** the miss rows in stage order, each with its bar share (by bugs) and the one biggest loss marked */
export interface MissRow extends MissItem { pct: number; biggest: boolean; tone: "caught" | "false" | "loss" }
export function missRows(items: MissItem[] | null | undefined): MissRow[] {
  const rows = [...(items ?? [])].filter((m) => MISS_STAGES.includes(m.stage)).sort((a, b) => MISS_STAGES.indexOf(a.stage) - MISS_STAGES.indexOf(b.stage));
  const max = Math.max(1, ...rows.map((m) => m.bugs));
  const losses = rows.filter((m) => m.stage !== "caught" && m.stage !== "false_in_list" && (m.payout_usd > 0 || m.bugs > 0));
  const worse = (a: MissItem, b: MissItem) => b.payout_usd - a.payout_usd || b.bugs - a.bugs;
  const ranked = [...losses].sort(worse);
  const top = ranked[0] && (!ranked[1] || worse(ranked[0], ranked[1]) !== 0) ? ranked[0].stage : null;
  return rows.map((m) => ({ ...m, pct: Math.round((m.bugs / max) * 1000) / 10, biggest: m.stage === top, tone: m.stage === "caught" ? "caught" : m.stage === "false_in_list" ? "false" : "loss" }));
}
/** "Functions examined: 97 of 120" and, when something was never looked at, "· 3 never looked at" */
export function coverageText(c: Coverage): { main: string; warn: string | null } {
  return { main: `Functions examined: ${c.turned} of ${c.stones}`, warn: c.unturned_value > 0 ? `· ${c.unturned_value} never looked at` : null };
}

export function ruleStatus(q: RuleItem): { text: string; cls: string } {
  if (q.status === "testing") return { text: "Being tested", cls: "is-test" };
  if (q.status === "needs_owner") return { text: "Needs your word", cls: "is-owner" };
  return { text: q.position !== null ? `Waiting · ${ordinal(q.position)}` : "Waiting", cls: "is-wait" };
}

/** a claim's lines when opened: proof, harm, the judged match (only once graded), the note */
export function claimLines(c: Claim, graded: boolean): Array<{ ok: boolean | null; text: string }> {
  const out: Array<{ ok: boolean | null; text: string }> = [
    { ok: c.proof_replays, text: c.proof_replays ? "Proof replays" : "Proof does not replay" },
    c.harm_text ? { ok: true, text: `Harm stated: ${c.harm_text}` } : { ok: false, text: "Harm not stated in numbers" }];
  if (c.matched) out.push({ ok: true, text: `Matched judged bug ${c.matched}${c.payout_usd !== null ? ` · payout share ${usd(c.payout_usd)}` : ""}` });
  else if (graded) out.push({ ok: false, text: "No judged match" });
  if (c.note) out.push({ ok: null, text: c.note });
  return out;
}

export function isResults(x: unknown): x is ResultsData {
  const d = x as Partial<ResultsData> | null;
  return !!d && typeof d === "object" && typeof d.now === "string" && Array.isArray(d.nights) && Array.isArray(d.rule_queue) && !!d.scorecard && typeof d.scorecard === "object"
    && (d.latest === null || (typeof d.latest === "object" && !!d.latest?.lists && Array.isArray(d.latest?.arms) && Array.isArray(d.latest?.claims)));
}

// ------------------------------------------------------------------------------------------------ the view
const n = (v: number | string): HTMLElement => h("b", { "data-src": SRC }, String(v));
const panelHead = (title: string, extra: Node | null = null): HTMLElement => h("div", { class: "rs-row" }, h("h2", { class: "rs-h" }, title), extra);
const pill = (text: string, cls: string): HTMLElement => h("span", { class: `rs-pill ${cls}` }, text);
const kv = (rows: Array<[string, string]>): HTMLElement => h("dl", { class: "rs-kv" }, ...rows.flatMap(([k, v]) => [h("dt", {}, k), h("dd", { "data-src": SRC }, v)]));

export function lastNight(run: ResultRun, now: number): HTMLElement {
  const recent = now - Date.parse(run.sealed_at) < LAST_NIGHT_MS;
  const when = run.graded_at ? `Sealed ${utcTime(run.sealed_at)}, graded ${utcTime(run.graded_at)}.`
    : `Sealed ${utcTime(run.sealed_at)}. Not graded yet${run.grade_due ? `; grade due ${utcDate(run.grade_due)}` : ""}.`;
  const caught = run.graded_at && run.judged_total !== null && run.caught_total !== null ? (() => {
    const pct = run.judged_total ? Math.min(100, Math.round((run.caught_total / run.judged_total) * 100)) : 0;
    const label = `${run.caught_total} of ${run.judged_total}`;
    return h("div", { class: "rs-caught" }, h("div", { class: "rs-row small" }, h("span", {}, "Judged bugs caught"), h("span", { class: "rs-num", "data-src": SRC }, label)),
      h("div", { class: "rs-meter", role: "img", "aria-label": `${label} judged bugs caught` }, h("i", { style: `width:${pct}%` })));
  })() : null;
  const figs = keyFigures(run);
  return h("section", { class: `rs-panel rs-hero${run.mode === "live" ? " is-live" : ""}`, "aria-label": recent ? "Last night" : "Latest run" },
    panelHead(recent ? "Last night" : "Latest run", pill(run.mode === "live" ? "Live" : "Practice", run.mode === "live" ? "is-live" : "is-practice")),
    h("div", {}, h("p", { class: "rs-target" }, `${run.target} · ${run.platform}`),
      h("p", { class: "rs-sub" }, `${KIND_LABEL[run.kind]}${run.unseen ? " · answers unseen" : ""}. ${when}`)),
    h("div", { class: "rs-big" }, ...LISTS.map((l) => h("div", { class: `rs-${l.cls}` }, n(run.lists[l.key].count), h("span", {}, l.label)))),
    caught, run.coverage ? (() => { const t = coverageText(run.coverage);
      return h("p", { class: "rs-cov", "data-src": SRC }, t.main, t.warn ? h("span", { class: "rs-warn" }, ` ${t.warn}`) : null); })() : null,
    figs.length ? kv(figs) : null);
}

const missList = (items: MissItem[] | null | undefined, label: string): HTMLElement | null => {
  const rows = missRows(items); if (!rows.length) return null;
  return h("div", { class: "rs-miss", role: "list", "aria-label": label }, ...rows.map((m) => h("div", { class: `rs-mrow is-${m.tone}${m.biggest ? " is-biggest" : ""}`, role: "listitem", "data-stage": m.stage },
    h("span", { class: "rs-mrow-n" }, m.label, m.biggest ? h("small", { class: "rs-biggest" }, "biggest loss") : null),
    h("span", { class: "rs-mrow-r", "data-src": SRC }, `${m.bugs} · ${usd(m.payout_usd)}`),
    h("span", { class: "rs-mbar", "aria-hidden": "true" }, h("i", { style: `width:${m.pct}%` })))));
};
/** Where bugs were lost: the latest run's breakdown; under it, folded, every graded run's ledger (unseen and practice apart) */
export function missSection(run: ResultRun, ledger: LossLedger | undefined): HTMLElement | null {
  const own = missList(run.miss_breakdown, "This run");
  if (!own) return null;
  const groups = [ledger?.unseen?.length ? h("div", { class: "rs-ledger-g" }, h("p", { class: "rs-aside" }, "Unseen runs"), missList(ledger.unseen, "Unseen runs")) : null,
    ledger?.practice?.length ? h("div", { class: "rs-ledger-g" }, h("p", { class: "rs-aside" }, "Practice runs"), missList(ledger.practice, "Practice runs")) : null].filter((x): x is HTMLDivElement => !!x);
  return h("section", { class: "rs-panel rs-misses", "aria-label": "Where bugs were lost" },
    panelHead("Where bugs were lost", h("span", { class: "rs-aside" }, "bugs · payout")), own,
    groups.length ? h("details", { class: "rs-ledger" }, h("summary", {}, "All graded runs"), ...groups) : null);
}

export function armsSection(run: ResultRun): HTMLElement | null {
  if (!run.arms.length) return null;
  const rows = armRows(run);
  return h("section", { class: "rs-panel rs-arms", "aria-label": "Same hunt, different rules" },
    panelHead("Same hunt, different rules", allInfoOnly(run.arms) ? pill("Information only", "is-wait") : null),
    h("div", {}, ...rows.map((r) => { const s = shares(r.lists);
      return h("div", { class: `rs-arm${r.best ? " is-best" : ""}${r.current ? " is-current" : ""}`, "data-arm": r.key },
        h("span", { class: "rs-arm-n" }, r.label, r.best ? h("small", { class: "rs-best" }, "▲ best tonight") : null),
        h("span", { class: "rs-arm-r", "data-src": SRC }, r.score ? `${r.score.caught} caught · ${r.score.wrong} wrong` : "not graded yet"),
        h("div", { class: "rs-bar", role: "img", "aria-label": `${r.label}: ${r.lists.CERTAIN.count} certain, ${r.lists.PROBABLE.count} probable, ${r.lists.LEADS.count} leads` },
          h("span", { class: "s-c", style: `width:${s.CERTAIN}%` }), h("span", { class: "s-p", style: `width:${s.PROBABLE}%` }), h("span", { class: "s-l", style: `width:${s.LEADS}%` }))); })),
    h("div", { class: "rs-legend" }, h("span", {}, h("i", { class: "s-c" }), "Certain"), h("span", {}, h("i", { class: "s-p" }), "Probable"), h("span", {}, h("i", { class: "s-l" }), "Leads")),
    h("p", { class: "rs-note" }, "“Caught” and “wrong” count only claims in Certain + Probable."));
}

export function trendSection(nights: Night[]): HTMLElement | null {
  const t = trend(nights); if (!t.length) return null;
  const max = Math.max(1, ...t.map((x) => x.judged));
  return h("section", { class: "rs-panel rs-trend-p", "aria-label": "Last seven nights" },
    panelHead(t.length === 1 ? "Last graded night" : `Last ${t.length} nights`, h("span", { class: "rs-aside" }, "judged bugs caught / total")),
    h("div", { class: "rs-trend", role: "img", "aria-label": `Judged bugs caught per night: ${t.map((x) => `${x.caught} of ${x.judged}`).join(", ")}` },
      ...t.map((x) => h("div", { class: "rs-col", title: x.title, "data-night": x.key },
        h("div", { class: "rs-stack", style: `height:${Math.max(6, Math.round((x.judged / max) * 72))}px` }, h("i", { style: `height:${x.judged ? Math.round((x.caught / x.judged) * 100) : 0}%` })),
        h("small", { "data-src": SRC }, `${x.caught}/${x.judged}`)))));
}

export function scorecardSection(s: Scorecard): HTMLElement {
  const rows: Array<[string, string]> = [["Unseen runs graded", String(s.unseen_graded)], ["Sealed, waiting for results", String(s.sealed_waiting)]];
  if (s.next_grade_due) rows.push(["Next grade due", utcDate(s.next_grade_due)]);
  rows.push(["Practice runs (never count)", String(s.practice_runs)]);
  return h("section", { class: "rs-panel rs-score", "aria-label": "Scorecard" }, panelHead("Scorecard", h("span", { class: "rs-aside" }, "unseen runs only")), kv(rows));
}

export function rulesSection(q: RuleItem[]): HTMLElement | null {
  if (!q.length) return null;
  return h("section", { class: "rs-panel rs-rules", "aria-label": "Rule changes" }, panelHead("Rule changes"),
    h("div", {}, ...q.map((x) => { const st = ruleStatus(x); return h("div", { class: "rs-q", "data-rule": x.id }, h("span", {}, x.label), pill(st.text, st.cls)); })));
}

export function claimsSection(run: ResultRun): HTMLElement | null {
  if (run.mode === "live") return h("section", { class: "rs-panel rs-claims", "aria-label": "Claims" }, panelHead("Claims"),
    h("a", { class: "rs-live-link", href: "#/hunts" }, h("span", {}, LIVE_CLAIMS_TEXT), h("span", { class: "td-chev", "aria-hidden": "true" }, "›")));
  if (!run.claims.length) return null;
  const graded = !!run.graded_at; const label = LISTS.reduce((m, l) => ({ ...m, [l.key]: l }), {} as Record<ListKey, (typeof LISTS)[number]>);
  const more = run.claims_total - run.claims.length;
  return h("section", { class: "rs-panel rs-claims", "aria-label": "Claims" },
    panelHead("Claims", h("span", { class: "rs-aside" }, "tap to open")),
    h("div", {}, ...run.claims.map((c) => h("details", { class: "rs-claim", "data-claim": c.id },
      h("summary", {}, h("span", { class: "rs-claim-t" }, c.title), pill(label[c.list].label, `is-${label[c.list].cls}`)),
      h("div", { class: "rs-claim-b" }, ...claimLines(c, graded).map((x) => h("p", {}, x.ok === null ? null : h("span", { class: x.ok ? "rs-ok" : "rs-no", "aria-hidden": "true" }, x.ok ? "✓ " : "✗ "), x.text)))))),
    more > 0 ? h("p", { class: "rs-aside" }, `+ ${more} more`) : null);
}

export function emptyState(text = EMPTY_TEXT): HTMLElement {
  return h("section", { class: "rs-panel rs-empty", "aria-label": "No results yet" }, h("span", { class: "rs-empty-i", "aria-hidden": "true" }, "▦"), h("p", {}, text));
}

/** the whole page body from one record */
export function resultsBody(d: ResultsData, now: number): HTMLElement {
  if (d.installed === false) return h("div", { class: "rs-body" }, emptyState("The results record is not installed on this server yet."));
  const run = d.latest;
  if (!run) return h("div", { class: "rs-body" }, emptyState());
  return h("div", { class: "rs-body" }, lastNight(run, now), missSection(run, d.loss_ledger), armsSection(run), trendSection(d.nights), scorecardSection(d.scorecard), rulesSection(d.rule_queue), claimsSection(run));
}

export function renderResults(ctx: Ctx, opts: { schedule?: (f: () => void, ms: number) => void; visible?: () => boolean; now?: () => number } = {}): HTMLElement {
  const schedule = opts.schedule ?? ((f, ms) => { setTimeout(f, ms); });
  const visible = opts.visible ?? (() => typeof document === "undefined" || document.visibilityState !== "hidden");
  const now = opts.now ?? (() => Date.now());
  const body = h("div", { class: "rs-slot" }, h("p", { class: "td-quiet", role: "status" }, "Reading the results…"));
  const root = h("div", { class: "view results" }, h("div", { class: "td-head" }, h("h1", {}, "Results")), body);
  let shown = ""; let started = false;
  const load = async () => {
    try {
      const d = await ctx.api.get<unknown>("/v1/hunts/results");
      if (!isResults(d)) { body.replaceChildren(h("p", { class: "td-quiet", role: "alert" }, "The server answered with an unrecognised results record.")); shown = ""; return; }
      // redraw only when the record changed, so an opened claim stays open across refreshes
      const key = JSON.stringify({ ...d, now: undefined });
      if (key !== shown) { shown = key; body.replaceChildren(resultsBody(d, now())); }
    } catch (e) { if (!shown) body.replaceChildren(h("p", { class: "td-quiet", role: "alert" }, `Could not read the results (${describeError(e).title}).`)); }
  };
  const tick = () => { if (started && !root.isConnected) return; if (root.isConnected) started = true; if (visible()) void load(); schedule(tick, REFRESH_MS); };
  tick();
  return root;
}
