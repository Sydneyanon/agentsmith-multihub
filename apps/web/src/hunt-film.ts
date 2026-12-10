import { h } from "./dom.js";
import { describeError } from "./api.js";
import { relativeTime } from "./format.js";
import { isHuntLive, POLL_MS, span, staleText, whenText, type HuntLiveData } from "./live-hunt.js";
import { isResults, LAST_NIGHT_MS, utcTime, type ResultRun, type ResultsData } from "./view-results.js";
import type { SubmissionList } from "./view-submissions.js";
import { alarmText, beatAt, buildLiveReplay, buildReplay, DIVE, DOORS, doorsOf, failingStep, liveDoors, liveFacts, liveSubtitle, missNights, OUT, packFacts, restSubtitle, SET_TITLE, stepHead, TRAV,
  type DoorSet, type DoorState, type Failing, type LiveFacts, type LiveReplay, type PackFacts, type PracticeReplay, type Replay } from "./hunt-film-model.js";
import { doorOrigin, drawCorridor, drawScene, ease, home, type SceneData } from "./hunt-film-draw.js";
import type { Ctx } from "./ctx.js";

/**
 * Today's top: the nightly hunt as a film (replaces the live hunt panel; the prototype is redesign/matrix-film.html). Two modes from the
 * same scenes:
 *   LIVE   while GET /v1/hunts/live has a running run, the camera walks to the door of the step really running and stays behind it for as
 *          long as it runs (Search loops file after file). No run: the corridor at rest.
 *   REPLAY the last run's results row (GET /v1/hunts/results) cut to about 90 seconds, with chapter buttons and pause. When there is
 *          both a practice run and a real-bounty run, a switch picks "Last practice run" or "Last real bounty".
 * Each run plays in its own door set (hunt-film-model.ts): practice (Choose ... Adjust) or real bounty (Choose, Scope, Search, Prove,
 * Check, Package, Reply, Learn); the top bar says which, in plain words. A real bounty's packages come from the owner-only Submissions
 * list (GET /v1/hunts/submissions, matched by run key), of which the film reads only counts, days waiting, the recorded word and the
 * paid amount. Every name and number comes from those records through hunt-film-model.ts; a missing value is left out, never made up.
 * Claims are never read (not their titles, not their text), and a real bounty's claim counts, files and amounts at risk are never shown.
 * Display only: nothing here starts, stops or submits. All text goes in through textContent; the canvases draw only what the model
 * hands them.
 * The animation runs only while the panel is on screen and the tab is visible; under prefers-reduced-motion it draws still frames.
 */
export interface HuntFilmOpts { pollMs?: number; visible?: () => boolean; schedule?: (f: () => void, ms: number) => void; every?: (f: () => boolean, ms: number) => void; now?: () => Date; reducedMotion?: boolean }
/** results are read on the first poll and then every this many polls */
export const RESULTS_EVERY = 6;

export type Mode = "live" | "rest" | "replay";
export interface Frame { door: number; e: number; u: number; cam: number; sub: string; bad: boolean; card: number }
const stepLine = (door: number, set: DoorSet, failing: Failing | null) => `${stepHead(door, set)}${set === "practice" && failing?.door === door ? " The red door: this step has been failing." : ""}`;
/** the failing step belongs to graded practice nights: a real bounty's doors are never marked with it */
const failFor = (set: DoorSet, failing: Failing | null): Failing | null => (set === "practice" ? failing : null);
const cardAt = (l: number) => { const ca = l - TRAV; return ca > 0.3 && ca < 2.3 ? Math.min(1, (ca - 0.3) * 3, (2.3 - ca) * 2.5) : 0; };

/** where the replay is at film time ft (seconds, wraps) */
export function replayFrame(rp: Replay, ft: number, failingAny: Failing | null): Frame {
  const failing = failFor(rp.set, failingAny);
  ft = ((ft % rp.total) + rp.total) % rp.total;
  let cur = 0; for (const c of rp.chapters) if (ft >= c.start) cur = c.door;
  const ch = rp.chapters[cur]!; const l = ft - ch.start; let e = 0, u = 0, cam: number;
  if (l < TRAV) cam = home(cur - 1) + (home(cur) - home(cur - 1)) * ease(l / TRAV);
  else { cam = home(cur); if (l < TRAV + DIVE) e = ease((l - TRAV) / DIVE); else if (l < TRAV + DIVE + ch.dur) { e = 1; u = l - TRAV - DIVE; } else { e = 1 - ease((l - TRAV - DIVE - ch.dur) / OUT); u = ch.dur; } }
  const beat = e > 0.6 ? beatAt(ch.beats, u) : null;
  return { door: cur, e, u, cam, sub: beat ? beat.text : stepLine(cur, rp.set, failing), bad: beat ? !!beat.bad || false : failing?.door === cur, card: cardAt(l) };
}
/** a scene's time in the live film: some scenes hold once their picture is complete, the rest loop */
export function liveU(door: number, x: number, f: LiveFacts, failing: boolean): number {
  if (f.set === "live") {
    switch (doorsOf("live")[door]?.key) {
      case "choose": return Math.min(x, 4);
      case "scope": return x % 7;
      case "search": return x % 11;
      case "prove": return x % 5.3;
      case "check": return x % 3.3;
      case "package": return x % 6;
      default: return x % 7;
    }
  }
  switch (DOORS[door]?.key) {
    case "choose": return Math.min(x, 4);
    case "search": return x % 11;
    case "prove": return f.counts.proven !== undefined ? Math.min(x, 6.6) : x % 5.3;
    case "check": return x % (failing ? 8 : 3.3);
    case "lock": return x % 3.2;
    default: return x;
  }
}
/** where the live film is, `l` seconds after the camera set off from door `from` towards the running door */
export function liveFrame(f: LiveFacts, from: number, l: number, failingAny: Failing | null, pack: PackFacts | null = null): Frame {
  const failing = failFor(f.set, failingAny);
  const door = f.door; let e = 0, u = 0, cam: number;
  if (l < TRAV) cam = home(from) + (home(door) - home(from)) * ease(l / TRAV);
  else { cam = home(door); if (l < TRAV + DIVE) e = ease((l - TRAV) / DIVE); else { e = 1; u = liveU(door, l - TRAV - DIVE, f, failing?.door === door); } }
  return { door, e, u, cam, sub: e > 0.6 ? liveSubtitle(f, failing, pack) : stepLine(door, f.set, failing), bad: failing?.door === door, card: cardAt(l) };
}
/** the corridor at rest: the subtitle says no hunt runs, and every few seconds, when a step is failing, the alarm */
export function restFrame(amb: number, base: string, failing: Failing | null, still: boolean): Frame {
  const alarm = failing && (still ? false : Math.floor(amb / 6) % 2 === 1);
  return { door: -1, e: 0, u: 0, cam: home(-1) + (still ? 0.6 : 0.6 + 0.5 * Math.sin(amb * 0.25)), sub: still && failing ? `${base} ${alarmText(failing)}` : alarm ? alarmText(failing) : base, bad: !!alarm, card: 0 };
}

type Load<T> = { kind: "loading" } | { kind: "data"; d: T; at: Date } | { kind: "error"; error: unknown };
const reducedPref = (): boolean => typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
const DOOR_WORD: Record<DoorState, string> = { done: "done", run: "running now", wait: "not reached" };
const newer = (a: ResultRun | null, b: ResultRun | null): boolean => !!a && (!b || a.sealed_at >= b.sealed_at);

const isSubs = (x: unknown): x is SubmissionList => { const d = x as Partial<SubmissionList> | null; return !!d && typeof d === "object" && typeof d.installed === "boolean" && Array.isArray(d.items); };

export function huntFilm(ctx: Ctx, opts: HuntFilmOpts = {}): HTMLElement {
  const pollMs = opts.pollMs ?? POLL_MS;
  const visible = opts.visible ?? (() => typeof document === "undefined" || document.visibilityState !== "hidden");
  const schedule = opts.schedule ?? ((f, ms) => { setTimeout(f, ms); });
  const now = opts.now ?? (() => new Date());
  const still = opts.reducedMotion ?? reducedPref();

  // ---- the frame
  const cIn = h("canvas", { class: "hf-cv", role: "img", "aria-label": "The scene behind the current door: that step of the hunt at work" });
  const cOut = h("canvas", { class: "hf-cv", role: "img", "aria-label": "A corridor of falling code with eight doors, one per step of the hunt" });
  const inner = h("div", { class: "hf-layer" }, cIn); const outer = h("div", { class: "hf-layer" }, cOut);
  const flash = h("div", { class: "hf-flash", "aria-hidden": "true" });
  const cardN = h("i", {}); const cardT = h("b", {}); const card = h("div", { class: "hf-card", "aria-hidden": "true" }, cardN, cardT);
  const eyebrow = h("span", { class: "hf-eye" }); const clockEl = h("b", { class: "hf-clock" });
  const sub = h("div", { class: "hf-bar hf-sub", role: "status" });
  const stage = h("div", { class: "hf-stage" }, inner, outer, flash, h("div", { class: "hf-fx", "aria-hidden": "true" }), card, h("div", { class: "hf-bar hf-top" }, eyebrow, clockEl), sub);
  const btns = DOORS.map((dr, i) => h("button", { type: "button", class: "hf-step", "data-door": dr.key, onclick: () => jump(i) }, dr.label.split(" ")[0]!));
  const modeBtn = h("button", { type: "button", class: "hf-btn hf-mode", onclick: () => toggleReplay() });
  // the switch between the two replays, shown only in replay when both exist
  const pickBtns: Record<DoorSet, HTMLButtonElement> = {
    practice: h("button", { type: "button", class: "hf-pick-b", "data-set": "practice", onclick: () => pickReplay("practice") }, "Last practice run") as HTMLButtonElement,
    live: h("button", { type: "button", class: "hf-pick-b", "data-set": "live", onclick: () => pickReplay("live") }, "Last real bounty") as HTMLButtonElement,
  };
  const pickBox = h("div", { class: "hf-pick", role: "group", "aria-label": "Which run to replay" }, pickBtns.practice, pickBtns.live);
  const pauseBtn = h("button", { type: "button", class: "hf-btn hf-pause", onclick: () => { paused = !paused; paint(); } });
  const hint = h("span", { class: "hf-hint" });
  const note = h("p", { class: "hf-note" });
  const root = h("section", { class: "hf", "aria-label": "Tonight's hunt as a film" },
    h("div", { class: "hf-screen" }, stage, h("div", { class: "hf-chap", role: "group", "aria-label": "Steps of the hunt" }, ...btns), h("div", { class: "hf-ctl" }, pickBox, modeBtn, pauseBtn, hint)), note);

  // ---- state
  let live: Load<HuntLiveData> = { kind: "loading" }; let results: Load<ResultsData> = { kind: "loading" }; let subs: Load<SubmissionList> = { kind: "loading" };
  let failing: Failing | null = null; let replay: Replay | null = null; let facts: LiveFacts | null = null; let states: DoorState[] = liveDoors(null);
  let replays: { practice: PracticeReplay | null; live: LiveReplay | null } = { practice: null, live: null }; let picked: DoorSet | null = null;
  let livePack: PackFacts | null = null;
  let wantReplay = false; let paused = false; let film = 0; let amb = 0; let last = 0;
  let liveDoor = -1; let liveFrom = -1; let liveSince = 0; let lastSub = ""; let lastCard = -2; let lastCardKey = -2;

  const mode = (): Mode => (wantReplay && replay ? "replay" : facts && facts.door >= 0 ? "live" : "rest");
  const restBase = (): string => live.kind === "error" ? `The live hunt feed could not be read (${describeError(live.error).title}).`
    : live.kind === "loading" ? "Reading the live hunt feed…" : live.d.installed === false ? "Live hunt feed not installed yet." : restSubtitle(live.d, whenText);

  /** the newest run of each mode: the server's own pick, or (an older server) the latest row by its mode */
  const lastOf = (r: ResultsData | null): { practice: ResultRun | null; live: ResultRun | null } => !r ? { practice: null, live: null }
    : r.latest_by_mode ?? { practice: r.latest && r.latest.mode !== "live" ? r.latest : null, live: r.latest?.mode === "live" ? r.latest : null };
  const subsList = (): SubmissionList | null => (subs.kind === "data" ? subs.d : null);
  const derive = () => {
    const r = results.kind === "data" && results.d.installed !== false ? results.d : null;
    failing = r ? failingStep(missNights(r)) : null;
    const last = lastOf(r);
    replays = { practice: last.practice ? buildReplay(last.practice, r!.rule_queue, failing) : null, live: last.live ? buildLiveReplay(last.live, packFacts(subsList(), last.live.run_key)) : null };
    const def: DoorSet = newer(last.live, last.practice) ? "live" : "practice";
    const want = picked ?? def;
    replay = replays[want] ?? replays[want === "live" ? "practice" : "live"];
    const run = live.kind === "data" ? live.d.run : null;
    facts = run ? liveFacts(run) : null; states = liveDoors(run);
    livePack = run && run.mode === "live" ? packFacts(subsList(), run.run_key) : null;
    const door = facts && facts.door >= 0 ? facts.door : -1;
    if (door !== liveDoor) { liveFrom = liveDoor; liveDoor = door; liveSince = amb; }
    if (!replay) wantReplay = false;
  };

  /** the door set on screen: the replay's, the running run's, or practice at rest */
  const setNow = (): DoorSet => { const m = mode(); return m === "replay" ? replay!.set : m === "live" ? facts!.set : "practice"; };
  /** the controls, the chapter buttons and the line under the film */
  const paint = () => {
    const m = mode(); const set = setNow(); const doors = doorsOf(set); const fl = failFor(set, failing);
    root.dataset.mode = m; root.dataset.set = set;
    const both = !!replays.practice && !!replays.live;
    pickBox.hidden = m !== "replay" || !both;
    for (const k of ["practice", "live"] as const) { const on = m === "replay" && replay?.set === k; pickBtns[k].classList.toggle("is-on", on); pickBtns[k].setAttribute("aria-pressed", String(on)); }
    modeBtn.hidden = !replay; modeBtn.textContent = m === "replay" ? (facts && facts.door >= 0 ? "Back to live" : "Close replay") : replay && Date.parse(results.kind === "data" ? results.d.now : now().toISOString()) - Date.parse(replay.sealed_at) < LAST_NIGHT_MS ? "▶ Watch last night" : "▶ Watch the latest run";
    pauseBtn.hidden = m !== "replay" || still; pauseBtn.textContent = paused ? "▶ Play" : "❚❚ Pause"; pauseBtn.setAttribute("aria-pressed", String(paused));
    hint.textContent = !replay ? "No night to replay yet." : m === "replay" ? "Tap a step to jump to it." : "Tap a step to replay last night from there.";
    btns.forEach((b, i) => { b.disabled = !replay; const st = m === "replay" ? null : states[i]!; const bad = fl?.door === i; const dr = doors[i]!;
      const word = dr.label.split(" ")[0]!; if (b.textContent !== word) b.textContent = word; b.dataset.door = dr.key;
      b.className = `hf-step${st === "done" ? " is-done" : st === "run" ? " is-run" : ""}${bad ? " is-bad" : ""}${i === lastCard ? " is-on" : ""}`;
      b.setAttribute("aria-label", `${dr.label}${st ? `: ${DOOR_WORD[st]}` : ""}${bad ? ", failing step" : ""}${replay ? ". Replay from here" : ""}`); });
    const t = now();
    if (m === "replay" && replay) {
      note.textContent = replay.set === "practice" ? `Replay of the practice run on ${replay.name}, sealed ${utcTime(replay.sealed_at)}. ${replay.facts.graded ? "Graded." : "Not graded yet."}`
        : `Replay of the real bounty run on ${replay.name}, sealed ${utcTime(replay.sealed_at)}.`;
      note.className = "hf-note"; }
    else if (m === "live" && live.kind === "data" && live.d.run) { const run = live.d.run; const skew = t.getTime() - live.at.getTime(); const serverNow = Date.parse(live.d.now) + skew;
      const stale = run.stale || serverNow - Date.parse(run.last_at) > 20 * 60_000;
      note.textContent = `${SET_TITLE[facts!.set]} · ${stale ? staleText(run.last_at, serverNow) : `updated ${relativeTime(live.at.toISOString(), t)}`}`; note.className = `hf-note${stale ? " is-stale" : ""}`; }
    else { note.textContent = live.kind === "data" && live.d.last_finished ? `Last hunt: ${live.d.last_finished.target}, ${live.d.last_finished.stage === "stopped" ? "stopped early" : "finished"} ${relativeTime(live.d.last_finished.finished_at, t)}.` : ""; note.className = "hf-note"; }
    note.hidden = !note.textContent;
  };

  const frameNow = (): Frame => {
    const m = mode();
    if (m === "replay") return still ? stillReplay(film) : replayFrame(replay!, film, failing);
    if (m === "live") { const f = liveFrame(facts!, liveFrom, still ? 1e3 : amb - liveSince, failing, livePack); if (still) f.u = liveU(f.door, stillU(f.door), facts!, failing?.door === f.door); f.card = still ? 0 : f.card; return f; }
    return restFrame(amb, restBase(), failing, still);
  };
  /** the representative moment of each scene, for still frames */
  const stillU = (door: number, set: DoorSet = setNow()) => (set === "live" ? [3.6, 5, 3, 6, 5.5, 5, 6, 5.5] : [3.6, 3, 6, 5, 3.4, 5, 4.5, 5.6])[door] ?? 3;
  const stillReplay = (ft: number): Frame => { const f = replayFrame(replay!, ft, failing); const ch = replay!.chapters[f.door]!; const u = Math.min(ch.dur, stillU(f.door));
    const beat = ch.beats.at(-1); return { ...f, e: 1, u, card: 0, sub: beat?.text ?? f.sub, bad: !!beat?.bad }; };

  const render = (f: Frame, t: number, draw = true) => {
    if (f.sub !== lastSub) { sub.textContent = f.sub; lastSub = f.sub; }
    sub.classList.toggle("is-bad", f.bad);
    const m = mode(); const set = setNow(); const doors = doorsOf(set); const fl = failFor(set, failing);
    const head = m === "replay" ? `${SET_TITLE[replay!.set]} · replay · ${replay!.name}` : m === "live" ? `${SET_TITLE[facts!.set]} · live now · ${facts!.target}` : "No hunt running";
    if (eyebrow.textContent !== head) eyebrow.textContent = head;
    const clk = m === "replay" ? `${f.door + 1}/8` : m === "live" && live.kind === "data" && live.d.run ? span(Date.parse(live.d.now) + (now().getTime() - live.at.getTime()) - Date.parse(live.d.run.started_at)) : "";
    if (clockEl.textContent !== clk) clockEl.textContent = clk;
    const cardKey = f.door < 0 ? -1 : f.door + (set === "live" ? 100 : 0);
    if (cardKey !== lastCardKey) { lastCardKey = cardKey; lastCard = f.door; if (f.door >= 0) { cardN.textContent = `0${f.door + 1}`; cardT.textContent = doors[f.door]!.label.toUpperCase(); } card.classList.toggle("is-bad", fl?.door === f.door);
      btns.forEach((b, i) => { b.classList.toggle("is-on", i === f.door); if (i === f.door) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); }); }
    card.style.opacity = String(f.card);
    if (!draw) return;
    // the dive: the corridor zooms on the door and fades, the scene grows out of it
    const W = cOut.clientWidth || 1, H = cOut.clientHeight || 1; const [ox, oy] = f.door >= 0 ? doorOrigin(f.door, W, H) : [50, 50];
    const org = `${ox}% ${oy}%`; outer.style.transformOrigin = org; inner.style.transformOrigin = org;
    flash.style.setProperty("--fx", `${ox}%`); flash.style.setProperty("--fy", `${oy}%`);
    outer.style.transform = `scale(${1 + 10 * f.e ** 3})`; outer.style.opacity = String(1 - ease((f.e - 0.35) / 0.5));
    inner.style.transform = `scale(${0.25 + 0.75 * f.e})`; inner.style.opacity = String(ease((f.e - 0.2) / 0.6));
    flash.style.opacity = String(f.e > 0 && f.e < 1 ? 0.6 * Math.sin(Math.PI * f.e) : 0);
    const shownStates = m === "replay" ? DOORS.map((_, i) => (i < f.door ? "done" : i === f.door ? "run" : "wait") as DoorState) : states;
    const fail = fl?.door ?? -1;
    if (f.e < 0.9) drawCorridor(cOut, t, f.cam + (still ? 0 : Math.sin(t * 0.7) * 0.05), shownStates, fail, f.e > 0, still, doors.map((dr) => dr.label));
    if (f.e > 0.02 && f.door >= 0) {
      const rp = m === "replay" ? replay! : null;
      const S: SceneData = { set, live: m === "live" ? facts : null, replay: rp?.set === "practice" ? rp.facts : null, liveReplay: rp?.set === "live" ? rp.live : null,
        pack: rp?.set === "live" ? rp.live.pack : m === "live" ? livePack : null, failing: fail === f.door, still, failingKey: fl?.key ?? null, failingLabel: fl?.label ?? null };
      drawScene(cIn, f.door, t, f.u, S);
    }
  };

  // ---- the loop: only while on screen, the tab visible and the panel on the page
  let onScreen = true; let raf = 0; let started = false;
  const alive = () => !(started && !root.isConnected);
  const canRun = () => !still && onScreen && visible() && root.isConnected && typeof requestAnimationFrame === "function";
  const frame = (ms: number) => {
    raf = 0; if (!canRun()) return;
    const t = ms / 1000, dt = last ? Math.min(0.05, Math.max(0, t - last)) : 0; last = t; amb += dt; if (mode() === "replay" && !paused) film += dt;
    render(frameNow(), amb); raf = requestAnimationFrame(frame);
  };
  const kick = () => { if (still) { drawStill(); return; } if (!raf && canRun()) { last = 0; raf = requestAnimationFrame(frame); } };
  const drawStill = () => render(frameNow(), 3);

  const jump = (i: number) => {
    if (!replay) return; wantReplay = true; film = replay.chapters[i]!.start + (still || paused ? 0 : 0.6);
    if (still || paused) film = replay.chapters[i]!.start + TRAV + DIVE + Math.min(replay.chapters[i]!.dur, stillU(i, replay.set));
    paint(); if (still || paused) drawStill(); else kick();
  };
  /** the switch: the other replay, from its start (or its first scene's still) */
  const pickReplay = (set: DoorSet) => {
    if (!replays[set]) return; picked = set; replay = replays[set]; wantReplay = true;
    film = still ? replay!.chapters[0]!.start + TRAV + DIVE + stillU(0, set) : 0;
    paint(); if (still) drawStill(); else kick();
  };
  const toggleReplay = () => {
    if (mode() === "replay") { wantReplay = false; paused = false; liveSince = amb; liveFrom = -1; }
    else if (replay) { wantReplay = true; film = still ? replay.chapters[0]!.start + TRAV + DIVE + stillU(0, replay.set) : 0; }
    paint(); if (still) drawStill(); else kick();
  };

  // ---- the records
  let polls = 0;
  const tick = async () => {
    const wantResults = polls % RESULTS_EVERY === 0; polls++;
    const [l, r] = await Promise.all([
      ctx.api.get<unknown>("/v1/hunts/live").then((d) => (isHuntLive(d) ? { kind: "data" as const, d, at: now() } : { kind: "error" as const, error: new Error("unrecognised live hunt record") }), (e: unknown) => ({ kind: "error" as const, error: e })),
      wantResults ? ctx.api.get<unknown>("/v1/hunts/results").then((d) => (isResults(d) ? { kind: "data" as const, d, at: now() } : { kind: "error" as const, error: new Error("unrecognised results record") }), (e: unknown) => ({ kind: "error" as const, error: e })) : Promise.resolve(null),
    ]);
    // a failed read keeps the last good record
    if (l.kind === "data" || live.kind !== "data") live = l;
    if (r && (r.kind === "data" || results.kind !== "data")) results = r;
    // the Submissions list only when a real bounty is on screen or can be replayed (owner route; counts and statuses are all the film reads)
    const needSubs = (live.kind === "data" && live.d.run?.mode === "live") || (results.kind === "data" && !!lastOf(results.d).live);
    if (needSubs && (wantResults || subs.kind === "loading")) {
      const s = await ctx.api.get<unknown>("/v1/hunts/submissions").then((d) => (isSubs(d) ? { kind: "data" as const, d, at: now() } : { kind: "error" as const, error: new Error("unrecognised submissions record") }), (e: unknown) => ({ kind: "error" as const, error: e }));
      if (s.kind === "data" || subs.kind !== "data") subs = s;
    }
    derive(); paint(); if (still) drawStill(); else { render(frameNow(), amb, false); kick(); }
  };
  const loop = () => { if (!alive()) { cleanup(); return; } if (root.isConnected) started = true; if (visible()) void tick(); schedule(loop, pollMs); };

  // ---- on screen, tab visible, size
  let io: IntersectionObserver | null = null;
  if (typeof IntersectionObserver === "function") { io = new IntersectionObserver((es) => { onScreen = es.some((e) => e.isIntersecting); kick(); }); io.observe(stage); }
  const onVis = () => { if (!alive()) { cleanup(); return; } if (visible()) { kick(); void tick(); } };
  const onResize = () => { if (!alive()) { cleanup(); return; } if (still) drawStill(); };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVis);
  if (typeof window !== "undefined") window.addEventListener("resize", onResize);
  const cleanup = () => { io?.disconnect(); io = null; if (raf && typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf); raf = 0;
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVis); if (typeof window !== "undefined") window.removeEventListener("resize", onResize); };

  derive(); paint(); render(frameNow(), 0, false);
  loop();
  // the clock and the line under the film (elapsed time, "updated … ago"), once a second while on the page
  (opts.every ?? ((f, ms) => { const t = setInterval(() => { if (!f()) clearInterval(t); }, ms); }))(() => { if (!alive()) return false; if (visible()) { paint(); if (still && onScreen) drawStill(); else if (!raf) render(frameNow(), amb, false); } return true; }, 1000);
  // the first frame once the panel has a size
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => { if (still) drawStill(); else kick(); });
  return root;
}
