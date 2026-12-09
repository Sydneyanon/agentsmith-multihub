import { h } from "./dom.js";
import { describeError } from "./api.js";
import { exactTime, relativeTime } from "./format.js";
import type { Ctx } from "./ctx.js";

/**
 * Today's top: the nightly hunt, live (TSK, 9 Dec 2026: "a hunt is on: live animated data"). The hunt runs outside the hub (a cloud
 * worker) and posts progress events (migration 0056); this reads GET /v1/hunts/live every POLL_MS while the tab is visible.
 * Display only: it starts, stops and submits nothing. Nothing is typed in: every word and number on it comes from that record, and a
 * record that cannot be read (or is not installed) is named as such. All text goes in through textContent (dom.ts h()).
 *
 * The view is built once per mode (running or idle) and updated in place on every poll, so the page does not jump: the seven stage
 * boxes, six counters, the bar and the six ticker lines keep their nodes; only their text and classes change. A counter that changes
 * counts up to its new value (requestAnimationFrame), a new ticker line slides in, and the current stage pulses (CSS), none of which
 * happens under prefers-reduced-motion.
 */
export const POLL_MS = 10_000;
export const TICKER_LINES = 6;

export type HuntStage = "pick" | "prepare" | "hunt" | "chain" | "prove" | "harm" | "gate" | "seal" | "grade" | "learn" | "done" | "stopped";
export type CountKey = "claims" | "proven" | "certain" | "probable" | "leads" | "tokens";
export type Counts = Partial<Record<CountKey, number>>;
export interface LiveRun { run_key: string; target: string; platform: string; mode: "practice" | "live"; started_at: string; last_at: string; stage: HuntStage; stale: boolean;
  counts: Counts; files_done: number | null; files_total: number | null; events: Array<{ at: string; stage: HuntStage; message: string }>; stages: Array<{ stage: HuntStage; first_at: string; last_at: string }> }
export interface FinishedRun { run_key: string; target: string; platform: string; mode: "practice" | "live"; started_at: string; finished_at: string; stage: HuntStage; counts: Counts; message: string }
export interface HuntLiveData { now: string; installed?: boolean; run: LiveRun | null; last_finished: FinishedRun | null; next_run_at: string | null }

// ------------------------------------------------------------------------------------------------ the model (pure, tested)
/** The seven boxes of the strip and the worker stages each one covers. */
export const STRIP: ReadonlyArray<{ key: string; label: string; stages: readonly HuntStage[] }> = [
  { key: "pick", label: "Pick", stages: ["pick", "prepare"] }, { key: "hunt", label: "Hunt", stages: ["hunt", "chain"] }, { key: "prove", label: "Prove", stages: ["prove", "harm"] },
  { key: "judge", label: "Judge", stages: ["gate"] }, { key: "seal", label: "Seal", stages: ["seal"] }, { key: "grade", label: "Grade", stages: ["grade"] }, { key: "learn", label: "Learn", stages: ["learn"] },
];
export const COUNTERS: ReadonlyArray<{ key: CountKey; label: string }> = [
  { key: "claims", label: "CLAIMS" }, { key: "proven", label: "PROVEN" }, { key: "certain", label: "CERTAIN" }, { key: "probable", label: "PROBABLE" }, { key: "leads", label: "LEADS" }, { key: "tokens", label: "TOKENS" },
];
export const boxOf = (stage: HuntStage): number => STRIP.findIndex((b) => b.stages.includes(stage));

export type BoxState = "done" | "run" | "wait" | "skip";
export interface Box { key: string; label: string; state: BoxState; ms: number | null }
/**
 * Each box: done (with its duration: from its first event to the first event of the next box that started), the one running now
 * (its duration so far), skipped (an earlier box with no event), or waiting.
 */
export function stripModel(run: Pick<LiveRun, "stage" | "stages">, now: number): Box[] {
  const cur = boxOf(run.stage);
  const start = STRIP.map((b) => { const t = run.stages.filter((s) => b.stages.includes(s.stage)).map((s) => Date.parse(s.first_at)); return t.length ? Math.min(...t) : null; });
  return STRIP.map((b, i) => {
    const s = start[i] ?? null;
    if (i === cur) return { key: b.key, label: b.label, state: "run", ms: s === null ? null : Math.max(0, now - s) };
    if (i > cur || cur < 0) return { key: b.key, label: b.label, state: "wait", ms: null };
    if (s === null) return { key: b.key, label: b.label, state: "skip", ms: null };
    const next = start.slice(i + 1, cur + 1).find((x): x is number => x !== null) ?? now;
    return { key: b.key, label: b.label, state: "done", ms: Math.max(0, next - s) };
  });
}

/** 950 → "950", 1 234 → "1.2k", 48 000 → "48k", 1 200 000 → "1.2M" */
export function compact(n: number): string {
  const unit = (v: number, u: string) => `${v < 10 ? (Math.round(v * 10) / 10).toString() : Math.round(v).toString()}${u}`;
  if (n < 1000) return String(Math.round(n));
  if (n < 999_500) return unit(n / 1000, "k");
  if (n < 999_500_000) return unit(n / 1e6, "M");
  return unit(n / 1e9, "B");
}
/** "45s", "4m 05s", "1h 02m" */
export function span(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
  return `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`;
}
/** "4m", "1h 02m": a box's duration, short */
export const shortSpan = (ms: number): string => { const s = Math.floor(ms / 1000); return s < 60 ? `${s}s` : s < 3600 ? `${Math.floor(s / 60)}m` : `${Math.floor(s / 3600)}h ${String(Math.floor((s % 3600) / 60)).padStart(2, "0")}m`; };
/** "22:14" in the viewer's own time zone */
export const clock = (iso: string): string => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
/** "Thu 03:00 (Thu 02:00 UTC)": the viewer's time first, UTC beside it */
export function whenText(iso: string): string {
  const d = new Date(iso);
  const local = d.toLocaleString([], { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false });
  const utc = d.toLocaleString("en-GB", { weekday: "short", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" });
  return `${local} (${utc} UTC)`;
}
/** "2 claims, 1 proven, 1.2M tokens", from what the record holds; nothing for a count it does not hold */
export function outcomeText(c: Counts): string {
  const parts: string[] = [];
  if (c.claims !== undefined) parts.push(`${c.claims} claim${c.claims === 1 ? "" : "s"}`);
  if (c.proven !== undefined) parts.push(`${c.proven} proven`);
  if (c.tokens !== undefined) parts.push(`${compact(c.tokens)} tokens`);
  return parts.join(", ");
}
/** The idle card's one line about the last finished hunt. */
export function lastLine(f: FinishedRun, now: Date): string {
  const out = outcomeText(f.counts);
  return `Last hunt: ${f.target} · ${f.stage === "stopped" ? "stopped early" : "finished"}${out ? ` · ${out}` : ""} · ${relativeTime(f.finished_at, now)}`;
}
export const staleText = (lastAt: string, now: number): string => `No update for ${Math.max(1, Math.round((now - Date.parse(lastAt)) / 60_000))} min; the worker may have stopped.`;
/** the newest TICKER_LINES events, newest first, each with a stable key */
export const tickerLines = (run: Pick<LiveRun, "events">): Array<{ key: string; at: string; message: string }> =>
  run.events.slice(-TICKER_LINES).reverse().map((e) => ({ key: `${e.at}|${e.stage}|${e.message}`, at: e.at, message: e.message }));

export function isHuntLive(x: unknown): x is HuntLiveData {
  const d = x as Partial<HuntLiveData> | null;
  return !!d && typeof d === "object" && typeof d.now === "string" && (d.run === null || (typeof d.run === "object" && Array.isArray(d.run?.events) && Array.isArray(d.run?.stages)))
    && (d.last_finished === null || typeof d.last_finished === "object");
}

// ------------------------------------------------------------------------------------------------ the view
export interface LiveHuntOpts { pollMs?: number; visible?: () => boolean; schedule?: (f: () => void, ms: number) => void; every?: (f: () => boolean, ms: number) => void; now?: () => Date; reducedMotion?: boolean }
type State = { kind: "data"; d: HuntLiveData; at: Date } | { kind: "error"; error: unknown } | { kind: "loading" };

const SRC = "GET /v1/hunts/live";
const reduced = (): boolean => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A counter cell: counts up to a new value; under reduced motion, or on the first value, it is set at once. */
function counterCell(label: string, still: boolean) {
  const val = h("b", {}, "—"); const el = h("div", { class: "lh-c" }, val, h("span", {}, label));
  let shown: number | null = null; let frame = 0;
  const show = (n: number | null, key: CountKey) => { val.textContent = n === null ? "—" : key === "tokens" ? compact(n) : String(Math.round(n)); };
  return { el, set(n: number | null, key: CountKey, src: string) {
    if (n === null) { val.removeAttribute("data-src"); } else val.dataset.src = src;
    if (n === shown) return;
    const from = shown; shown = n;
    if (frame && typeof cancelAnimationFrame === "function") cancelAnimationFrame(frame);
    if (from === null || n === null || still || typeof requestAnimationFrame !== "function") { show(n, key); return; }
    el.classList.remove("is-bump"); void el.offsetWidth; el.classList.add("is-bump");
    const t0 = performance.now(); const dur = 700;
    const step = (t: number) => { const k = Math.min(1, (t - t0) / dur); const e = 1 - (1 - k) ** 3; show(from + (n - from) * e, key); if (k < 1) frame = requestAnimationFrame(step); else frame = 0; };
    frame = requestAnimationFrame(step);
  } };
}

export function liveHunt(ctx: Ctx, opts: LiveHuntOpts = {}): HTMLElement {
  const pollMs = opts.pollMs ?? POLL_MS;
  const visible = opts.visible ?? (() => typeof document === "undefined" || document.visibilityState !== "hidden");
  const schedule = opts.schedule ?? ((f, ms) => { setTimeout(f, ms); });
  const every = opts.every ?? ((f, ms) => { const t = setInterval(() => { if (!f()) clearInterval(t); }, ms); });
  const now = opts.now ?? (() => new Date());
  const still = opts.reducedMotion ?? reduced();
  const root = h("section", { class: "lh is-loading", "aria-label": "Live hunt" });
  const fresh = h("p", { class: "freshness small lh-fresh", role: "status", "aria-live": "polite" });
  let state: State = { kind: "loading" }; let mode: "run" | "idle" | null = null; let started = false;

  // ---- running: built once, updated in place
  const pill = h("span", { class: "lh-pill" }); const elapsed = h("span", { class: "lh-el", "aria-label": "Time since the hunt started" });
  const target = h("b", { class: "lh-target-n" }); const platform = h("small", {});
  const boxes = STRIP.map((b) => { const small = h("small", {}, "queued"); const el = h("div", { class: "ag", "data-box": b.key }, h("b", {}, b.label.toUpperCase()), small); return { el, small }; });
  const bar = h("i", {}); const barLabel = h("small", { class: "lh-bar-l" }); const barBox = h("div", { class: "lh-bar", role: "img" }, h("span", {}, bar), barLabel);
  const counters = COUNTERS.map((c) => ({ key: c.key, cell: counterCell(c.label, still) }));
  const ticker = h("ul", { class: "lh-tick", "aria-label": "What the hunt did last", "aria-live": "polite" });
  const staleLine = h("p", { class: "lh-stale", role: "status" });
  const runView = h("div", { class: "lh-run" },
    h("div", { class: "lh-head" }, h("span", { class: "lh-dot", "aria-hidden": "true" }), h("b", { class: "lh-title" }, "LIVE HUNT"), pill, elapsed),
    h("div", { class: "lh-target" }, target, platform),
    h("div", { class: "lh-strip", "aria-label": "Hunt stages" }, ...boxes.map((b) => b.el)),
    barBox, staleLine,
    h("div", { class: "lh-counters" }, ...counters.map((c) => c.cell.el)),
    ticker);
  const lines = new Map<string, HTMLElement>();

  // ---- idle: one calm card
  const idleTitle = h("p", { class: "lh-idle-t" }); const idleNext = h("p", { class: "lh-next" }); const idleLast = h("div", {});
  const idleView = h("div", { class: "lh-idle" }, h("div", { class: "lh-head" }, h("span", { class: "lh-dot is-off", "aria-hidden": "true" }), h("b", { class: "lh-title" }, "LIVE HUNT")), idleTitle, idleNext, idleLast);

  const setMode = (m: "run" | "idle") => { if (mode === m) return; mode = m; root.replaceChildren(m === "run" ? runView : idleView, fresh); };

  /** what depends on the clock: elapsed time, the running box, the stale line, the freshness line */
  const paint = () => {
    const t = now();
    if (state.kind === "data" && state.d.run) {
      const run = state.d.run; const skew = t.getTime() - state.at.getTime(); const serverNow = Date.parse(state.d.now) + skew;
      elapsed.textContent = span(serverNow - Date.parse(run.started_at));
      stripModel(run, serverNow).forEach((b, i) => {
        const x = boxes[i]!; const st = run.stale && b.state === "run" ? "run is-still" : b.state;
        x.el.className = `ag ${st}`;
        x.small.textContent = b.state === "done" ? `✓ ${b.ms === null ? "done" : shortSpan(b.ms)}` : b.state === "run" ? (b.ms === null ? "now" : shortSpan(b.ms)) : b.state === "skip" ? "skipped" : "queued";
        x.el.setAttribute("aria-label", `${b.label}: ${x.small.textContent}`);
      });
      const stale = run.stale || serverNow - Date.parse(run.last_at) > 20 * 60_000;
      root.classList.toggle("is-stale", stale);
      staleLine.textContent = stale ? staleText(run.last_at, serverNow) : "";
    }
    fresh.replaceChildren();
    if (state.kind === "data") {
      const age = t.getTime() - state.at.getTime(); const old = age > 2 * pollMs;
      fresh.className = `freshness small lh-fresh ${old ? "is-stale" : "is-live"}`;
      fresh.append(h("span", { class: "live-dot", "aria-hidden": "true" }), old ? `Stale: last read ${relativeTime(state.at.toISOString(), t)}; server time ${exactTime(state.d.now)}.`
        : `Live: refreshed ${relativeTime(state.at.toISOString(), t)}; server time ${exactTime(state.d.now)}; refreshes every ${pollMs / 1000} s while this tab is open.`);
    }
  };

  const showRun = (d: HuntLiveData, run: LiveRun) => {
    setMode("run");
    root.classList.toggle("is-livemode", run.mode === "live");
    pill.textContent = run.mode === "live" ? "LIVE" : "PRACTICE"; pill.className = `lh-pill is-${run.mode}`;
    target.textContent = run.target; platform.textContent = run.platform;
    const src = `${SRC} @ ${d.now}`;
    for (const c of counters) c.cell.set(run.counts[c.key] ?? null, c.key, src);
    if (run.files_total !== null && run.files_total > 0) {
      const done = Math.min(run.files_done ?? 0, run.files_total);
      barBox.hidden = false; bar.style.width = `${Math.round((done / run.files_total) * 100)}%`;
      barLabel.textContent = `${done} of ${run.files_total} files`; barBox.setAttribute("aria-label", barLabel.textContent);
    } else { barBox.hidden = true; }
    const want = tickerLines(run); const keep = new Set(want.map((x) => x.key));
    for (const k of [...lines.keys()]) if (!keep.has(k)) lines.delete(k);
    const first = lines.size === 0;
    const nodes = want.map((x) => {
      const had = lines.get(x.key);
      if (had) { had.classList.remove("is-new"); return had; }
      const li = h("li", { class: first || still ? "" : "is-new" }, h("time", { datetime: x.at }, clock(x.at)), h("span", {}, x.message));
      lines.set(x.key, li); return li;
    });
    ticker.replaceChildren(...nodes);
  };
  const showIdle = (title: string, d: HuntLiveData | null) => {
    setMode("idle");
    idleTitle.textContent = title;
    idleNext.textContent = d?.next_run_at ? `Next hunt: ${whenText(d.next_run_at)}` : ""; idleNext.hidden = !d?.next_run_at;
    const f = d?.last_finished ?? null;
    idleLast.replaceChildren(...(f ? [h("a", { class: "lh-last", href: "#/hunts" }, h("span", {}, lastLine(f, now())), h("span", { class: "td-chev", "aria-hidden": "true" }, "›"))] : []));
  };

  const render = () => {
    root.classList.remove("is-loading");
    if (state.kind === "error") { showIdle(`The live hunt feed could not be read (${describeError(state.error).title}).`, null); paint(); return; }
    if (state.kind !== "data") return;
    const d = state.d;
    if (d.installed === false) showIdle("Live hunt feed not installed yet.", null);
    else if (d.run) showRun(d, d.run);
    else showIdle("No hunt running.", d);
    paint();
  };

  const tick = async () => {
    try {
      const d = await ctx.api.get<unknown>("/v1/hunts/live");
      state = isHuntLive(d) ? { kind: "data", d, at: now() } : { kind: "error", error: new Error("The server answered with an unrecognised live hunt record.") };
    } catch (e) { if (state.kind !== "data") state = { kind: "error", error: e }; }
    render();
  };
  const loop = () => {
    if (started && !root.isConnected) return; if (root.isConnected) started = true;
    if (visible()) void tick();
    schedule(loop, pollMs);
  };
  showIdle("Reading the live hunt feed…", null);
  loop();
  // the clock: once a second while the hero is on the page (elapsed time, the running box, the freshness line)
  every(() => { if (started && !root.isConnected) return false; if (visible()) paint(); return true; }, 1000);
  if (typeof document !== "undefined") {
    const onVisible = () => { if (started && !root.isConnected) { document.removeEventListener("visibilitychange", onVisible); return; } if (document.visibilityState === "visible" && root.isConnected) void tick(); };
    document.addEventListener("visibilitychange", onVisible);
  }
  return root;
}
