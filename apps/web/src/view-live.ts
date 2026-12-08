import { h } from "./dom.js";

/** several children as one (h() takes nodes and strings, not arrays) */
const frag = (...c: Array<Node | string | null | undefined | false>): DocumentFragment => { const f = document.createDocumentFragment(); for (const x of c) if (x) f.append(x); return f; };
import { errorState } from "./components.js";
import { exactTime, relativeTime } from "./format.js";
import { link } from "./router.js";
import { REFRESH_MS } from "./live.js";
import type { Ctx } from "./ctx.js";
import type { Mission, MissionSource } from "./types.js";
import { isMission, isNew, scoutState, siteOf, sourceState, ringLabel, SWEEP_MS } from "./view-mission.js";
import { VERIF, workingText, type Board, type BoardItem } from "./view-bounty-board.js";
import { loadAutopilot, type Autopilot } from "./view-autopilot.js";
import { isReadiness, type Readiness } from "./readiness.js";
import { derived, ident, live, num, type Source } from "./num.js";
import { mountPipelineScene, mountRadar, type Radar, type Scene } from "./live-scene.js";

/**
 * Live: the whole machine in one living view (TSK, 8 Dec: "it should be alive"). Top to bottom:
 *   1. the bounty pipeline as a constellation: found -> ranked -> queued -> hunting -> proving -> report ready -> submitted. Every
 *      bounty is a star in the furthest stage its records put it in; tap one for its panel. Proving, report ready and submitted have no
 *      feed in the hub yet: they are grey, dashed and labelled "not connected yet", and hold no stars;
 *   2. the scout radar (GET /v1/mission): every platform on the rim, the beam turning at the recorded state's speed, with last and next sweep;
 *   3. the hunt engine on the research box (GET /v1/hunt/status, an exported snapshot): each run and each tool's state, time and raw count;
 *   4. the library and the learn loop (same record): promises, past findings, detectors, proposals and the X-hack inbox.
 * Honesty (the hard rule): motion comes only from records (a live research step, a running scout collection, a fresh snapshot that says
 * a tool is running). Every number is num() with its source. No finding detail is ever shown: bounties are programme facts and status only.
 */

export type StageKey = "found" | "ranked" | "queued" | "hunting" | "proving" | "report" | "submitted";
export interface LiveStage { key: StageKey; label: string; hint: string; wired: boolean; color: string; here: number | null; src: Source | null; live: boolean; items: LiveNode[]; more: number | null }
export interface LiveNode { id: string; label: string; stage: StageKey; reward: number | null; isNew: boolean; working: boolean; liveNow: boolean; item: BoardItem | null; practice: HuntRunLite | null }
export interface HuntToolLite { key: string; label: string; group: "map" | "fuzz" | "prove" | "new"; status: string; seconds: number | null; signals: number | null; signal_word: string }
export interface HuntRunLite { id: string; kind: string; contest: string; commit: string | null; started_at: string | null; finished_at: string | null; state: "finished" | "running" | "stopped"; budget_minutes: number | null; last_activity_at: string | null;
  stages: Array<{ key: string; label: string; status: string; seconds: number | null }>; tools: HuntToolLite[] }
export interface HuntStatus { schema: string; exported_at: string; generated_at: string; served_at: string; fresh_for_s: number; runs: HuntRunLite[]; problems: string[];
  library: { promises: number | null; detectors: number | null; past_findings: number | null; proposals: number | null; x_hacks_inbox: number | null; generated: string | null } }
export interface LiveData { mission: Mission | null; board: Board | null; autopilot: Autopilot | null; hunt: HuntStatus | null; readiness: Readiness | null; now: number }

export const NODE_CAP = 16;
export const STAGE_DEFS: Array<{ key: StageKey; label: string; hint: string; color: string; wired: boolean; reason?: string }> = [
  { key: "found", label: "Found", hint: "Programmes the scout has found on the bounty platforms.", color: "#e8d46a", wired: true },
  { key: "ranked", label: "Ranked", hint: "Given a priority score (reward, code available, fit for our engines).", color: "#9a88ff", wired: true },
  { key: "queued", label: "Queued", hint: "In the autopilot's queue to be hunted next.", color: "#ffad3a", wired: true },
  { key: "hunting", label: "Hunting", hint: "A research run is working on it right now.", color: "#3ad6f0", wired: true },
  { key: "proving", label: "Proving", hint: "Repro must fail on replay, then the submit check.", color: "#3be38a", wired: false, reason: "Proof results are not fed to the hub yet." },
  { key: "report", label: "Report ready", hint: "A written report waiting for TSK.", color: "#e48aff", wired: false, reason: "Reports are not fed to the hub yet." },
  { key: "submitted", label: "Submitted", hint: "Sent to the platform by TSK.", color: "#d6e6ff", wired: false, reason: "Submissions are made by hand and not recorded in the hub yet." },
];

const hashOf = (id: string) => { let x = 2166136261; for (const c of id) x = Math.imul(x ^ c.charCodeAt(0), 16777619) >>> 0; return x; };
/** is the hunt snapshot fresh enough that a "running" in it can be shown as running now? */
export const huntFresh = (hu: HuntStatus | null, now: number): boolean => !!hu && now - Date.parse(hu.exported_at) < hu.fresh_for_s * 1000;
export const liveRuns = (hu: HuntStatus | null, now: number): HuntRunLite[] => (hu && huntFresh(hu, now) ? hu.runs.filter((r) => r.state === "running") : []);

/** Pure: put every bounty in the furthest stage its records support, and count each stage with its source. */
export function buildStages(d: LiveData): LiveStage[] {
  const items = d.board?.items ?? [];
  const bsrc = d.board ? live("GET /v1/bounties/board", d.mission ?? d.board) : null;
  const queue = new Set((d.autopilot?.queue ?? []).filter((q) => !q.active_run).map((q) => q.programme_id));
  const stageOf = (b: BoardItem): StageKey => (b.working ? "hunting" : queue.has(b.id) ? "queued" : b.priority !== null ? "ranked" : "found");
  const node = (b: BoardItem): LiveNode => ({ id: b.id, label: b.project, stage: stageOf(b), reward: b.reward, isNew: isNew(b, d.now), working: !!b.working, liveNow: !!b.working?.live, item: b, practice: null });
  const all = items.map(node);
  const practice: LiveNode[] = liveRuns(d.hunt, d.now).map((r) => ({ id: `practice:${r.id}`, label: r.contest, stage: "hunting", reward: null, isNew: false, working: true, liveNow: true, item: null, practice: r }));
  const order = (a: LiveNode, b: LiveNode) => Number(b.liveNow) - Number(a.liveNow) || Number(b.isNew) - Number(a.isNew) || (b.item?.priority ?? -1) - (a.item?.priority ?? -1);
  return STAGE_DEFS.map((def) => {
    if (!def.wired) return { key: def.key, label: def.label, hint: def.reason ?? def.hint, wired: false, color: def.color, here: null, src: null, live: false, items: [], more: null };
    const mine = [...all.filter((n) => n.stage === def.key), ...(def.key === "hunting" ? practice : [])].sort(order);
    let here: number | null = mine.length; let src: Source | null = bsrc ? derived(bsrc, `board items at stage ${def.key}`) : null;
    if (def.key === "found" && d.board) { here = d.board.total - all.filter((n) => n.stage !== "found").length; src = derived(bsrc, "board total minus the items at a later stage"); }
    if (def.key === "queued") { src = d.autopilot ? derived(live("GET /v1/autopilot", d.autopilot), "queue items not already running") : null; here = d.autopilot?.queue ? d.autopilot.queue.filter((q) => !q.active_run).length : null; }
    if (def.key === "hunting" && practice.length) src = derived(bsrc ?? live("GET /v1/hunt/status", d.hunt), "board items being worked on plus running practice hunts on the box");
    const wired = def.key === "queued" ? !!d.autopilot?.installed : !!d.board;
    const shown = mine.slice(0, NODE_CAP);
    return { key: def.key, label: def.label, hint: wired ? def.hint : `${def.hint} No feed: ${def.key === "queued" ? "the autopilot is not installed" : "the board could not be read"}.`, wired, color: def.color,
      here: wired ? here : null, src: wired ? src : null, live: mine.some((n) => n.liveNow) || (def.key === "found" && !!d.mission?.scout.sweeping), items: shown, more: here !== null && here > shown.length ? here - shown.length : null };
  });
}

/** Pure: stage centres (0..1 of the picture) and node offsets (px) for a row (wide) or a column (phone) layout. */
export function layout(stages: LiveStage[], w: number, mode: "row" | "col"): { h: number; centres: Array<[number, number]>; nodes: Map<string, [number, number]>; labels: Array<[number, number]> } {
  const n = stages.length; const h0 = mode === "row" ? 400 : n * 112;
  const centres: Array<[number, number]> = stages.map((_, i) => mode === "row" ? [(i + 0.5) / n, 0.4 + 0.1 * Math.sin(i * 1.25)] : [0.27 + 0.05 * Math.sin(i * 1.4), (i + 0.5) / n]);
  const labels: Array<[number, number]> = centres.map(([x, y]) => mode === "row" ? [x * w, y * h0 + 74] : [x * w + 66, y * h0]);
  const nodes = new Map<string, [number, number]>();
  const R = mode === "row" ? Math.min(58, (w / n) * 0.42) : 46;
  stages.forEach((st, i) => {
    const [cx, cy] = centres[i]!; const seed = hashOf(st.key) % 360;
    st.items.forEach((nd, k) => {
      const a = ((seed + k * 137.508) * Math.PI) / 180; const r = R * Math.sqrt((k + 0.6) / Math.max(NODE_CAP, 8));
      nodes.set(nd.id, [cx * w + Math.cos(a) * r, cy * h0 + Math.sin(a) * r * (mode === "row" ? 1 : 0.9)]);
    });
  });
  return { h: h0, centres, nodes, labels };
}

export type Filter = "all" | "new" | "working" | "code" | "eligible";
export const FILTERS: Array<[Filter, string]> = [["all", "All"], ["new", "New today"], ["working", "Being worked on"], ["code", "Has code"], ["eligible", "Eligible"]];
export const passes = (n: LiveNode, f: Filter): boolean => f === "all" ? true : f === "new" ? n.isNew : f === "working" ? n.working : f === "code" ? !!n.item?.has_repository || !!n.practice
  : !!n.item && n.item.eligibility.tier === "eligible" && n.item.eligibility.engineSuitable;

const STATUS_WORD: Record<string, string> = { ran: "ran", timeout: "hit its time limit", error: "error", skipped: "switched off", did_not_finish: "did not finish (stage crashed)", not_run: "not run", running: "running now", seen: "started (no result recorded)" };
const KIND: Record<string, [string, string]> = { blind: ["BLIND", "A fresh contest the engine had never seen: this is a score."], recheck: ["RECHECK", "A rerun after seeing the answers: not a score."], smoke: ["SMOKE", "A test that the engine runs end to end: not a score."],
  ab: ["A/B", "Old engine against new on the same contest."], rerun: ["RERUN", "A repeat after a fix."], other: ["RUN", ""] };
const GROUPS: Array<[HuntToolLite["group"], string, string]> = [["map", "Map the money", "Where value moves and who controls it"], ["fuzz", "Attack", "Fuzzers hammering the money rules"], ["prove", "Prove", "Symbolic checks and replays"], ["new", "New ideas", "The six new detection stages"]];

function feedChip(name: string, state: "live" | "snapshot" | "off" | "error", note: string): HTMLElement {
  return h("span", { class: `lv2-feed is-${state}`, title: note }, h("i", { "aria-hidden": "true" }), name, h("small", {}, state === "live" ? "live" : state === "snapshot" ? "snapshot" : state === "off" ? "not connected yet" : "can't read"));
}

/** The pipeline constellation: canvas sky + DOM stars (real buttons: tap, keyboard, screen reader). */
function pipeline(d: LiveData, stages: LiveStage[], filter: Filter, onPick: (n: LiveNode) => void, setScene: (s: Scene) => void, width: number): HTMLElement {
  const mode: "row" | "col" = width < 700 ? "col" : "row";
  const L = layout(stages, width, mode);
  setScene({ stages: stages.map((st, i) => ({ x: L.centres[i]![0], y: L.centres[i]![1], wired: st.wired, glow: st.live ? 1 : st.here ? Math.min(0.7, 0.25 + 0.06 * Math.sqrt(st.here)) : 0.1, firing: st.live, color: st.color })),
    links: stages.slice(1).map((st, i) => ({ from: i, to: i + 1, wired: st.wired && stages[i]!.wired, live: st.wired && st.live && st.key === "hunting" })) });
  const canvas = h("canvas", { class: "lv2-sky", "aria-hidden": "true" });
  const stars = stages.flatMap((st) => st.items.map((nd) => {
    const [x, y] = L.nodes.get(nd.id)!; const size = nd.practice ? 14 : nd.reward === null ? 8 : Math.min(15, 7 + Math.log10(Math.max(1, nd.reward)) * 1.3);
    const [vl] = nd.item ? (VERIF[nd.item.verification] ?? [nd.item.verification]) : ["practice contest"];
    const b = h("button", { type: "button", class: `lv2-star st-${st.key}${x < 150 ? " tip-r" : x > width - 150 ? " tip-l" : ""}${nd.isNew ? " is-new" : ""}${nd.liveNow ? " is-live" : ""}${nd.practice ? " is-practice" : ""}${passes(nd, filter) ? "" : " is-dim"}`,
      style: `left:${x}px;top:${y}px;width:${size}px;height:${size}px;--c:${st.color}`, "aria-label": `${nd.label}, ${st.label}${nd.liveNow ? ", being worked on now" : ""}${nd.isNew ? ", new" : ""}` },
      h("span", { class: "lv2-tip", role: "presentation" }, h("strong", { "data-ident": "" }, nd.label), h("span", {}, nd.practice ? "practice hunt on the box · " : "", nd.reward !== null && nd.item ? num(nd.reward, live("GET /v1/bounties/board", d.board), "money") : "reward not stated"),
        h("span", {}, nd.item?.working ? workingText(nd.item.working) : `${st.label.toLowerCase()} · ${vl}`)));
    b.addEventListener("click", () => onPick(nd));
    return b;
  }));
  const labels = stages.map((st, i) => {
    const [x, y] = L.labels[i]!;
    return h("div", { class: `lv2-label${st.wired ? "" : " is-off"}${st.live ? " is-live" : ""} m-${mode}`, style: `left:${x}px;top:${y}px;--c:${st.color}`, title: st.hint },
      h("span", { class: "lv2-ln" }, st.label), st.wired ? h("span", { class: "lv2-lc" }, num(st.here, st.src), " here", st.more ? h("small", {}, " · ", num(st.more, derived(st.src, "here minus the stars drawn")), " not drawn") : null)
        : h("span", { class: "lv2-lc off" }, "not connected yet"),
      st.live ? h("span", { class: "lv2-lnow" }, st.key === "found" ? "scout sweeping now" : "working now") : null);
  });
  return h("div", { class: `lv2-stage-wrap m-${mode}`, style: `height:${L.h}px` }, canvas, ...labels, ...stars);
}

function scouts(m: Mission | null, board: Board | null, now: number, setRadar: (r: Radar) => void): HTMLElement {
  if (!m) { setRadar({ periodMs: 0, sources: [], blips: [] }); return h("section", { class: "lv2-card lv2-scouts" }, h("h2", {}, "Scouts"), h("p", { class: "muted" }, "Can't read the scout record right now. The radar is stopped.")); }
  const st = scoutState(m, now); const msrc = live("GET /v1/mission", m);
  const sites = m.scout.sources.filter((x) => siteOf(x.name));
  const ang = (i: number) => (360 * i) / Math.max(1, sites.length);
  const fresh = (board?.items ?? []).filter((b) => isNew(b, now)).slice(0, 8);
  const target = board?.items.find((b) => b.working && b.working.live);
  setRadar({ periodMs: st === "stale" ? 0 : SWEEP_MS[st], sources: sites.map((x, i) => ({ angle: ang(i), state: sourceState(x) })),
    blips: [...fresh.map((b, i) => ({ angle: (hashOf(b.id) % 360 + i * 137.5) % 360, r: 0.25 + 0.7 * Math.min(1, (now - Date.parse(b.first_seen_at)) / 86_400_000), lock: false })),
      ...(target ? [{ angle: hashOf(target.id) % 360, r: 0.42, lock: true }] : [])] });
  const word = st === "sweeping" ? "Sweeping now" : st === "alive" ? "On schedule" : "Stale: the last sweep is old or failed";
  const r = m.scout.last_run; const nextIn = m.scout.next_due_at ? Math.max(0, (Date.parse(m.scout.next_due_at) - now) / 1000) : null;
  const row = (x: MissionSource) => { const c = x.last_check; const state = sourceState(x);
    return h("li", { class: `lv2-src is-${state}` }, h("i", { "aria-hidden": "true" }), h("span", { class: "nm", "data-ident": "" }, ringLabel(siteOf(x.name)?.label ?? x.name)),
      h("span", { class: "sub" }, state === "off" ? (x.enabled ? x.access_status.replace(/_/g, " ") : "switched off") : c ? `${c.outcome} ${relativeTime(c.started_at)}` : "not swept yet",
        c && c.programs_added ? h("b", {}, " · new ", num(c.programs_added, msrc)) : null)); };
  return h("section", { class: `lv2-card lv2-scouts is-${st}` },
    h("div", { class: "lv2-card-h" }, h("h2", {}, "Scouts"), h("span", { class: `lv2-pill is-${st === "stale" ? "warn" : "ok"}` }, word)),
    h("div", { class: "lv2-radar-wrap" }, h("canvas", { class: "lv2-radar", role: "img", "aria-label": `Scout radar: ${word}` })),
    h("p", { class: "lv2-line" }, "Platforms watched: ", num(sites.length, derived(msrc, "scout sources that name a website")), " · programmes known: ", num(m.scout.totals.programmes, msrc), " · new this week: ", num(m.scout.totals.new_7d, msrc)),
    h("p", { class: "lv2-line" }, r ? frag("Last sweep ", h("b", {}, relativeTime(r.finished_at ?? r.started_at)), ` (${r.status.replace(/_/g, " ")})`) : "No sweep recorded yet",
      nextIn !== null ? frag(" · next sweep in ", num(nextIn, derived(msrc, "next_due_at minus now"), "dur")) : null),
    h("ul", { class: "lv2-srcs" }, ...sites.map(row)));
}

function toolTile(t: HuntToolLite, src: Source, liveNow: boolean, onTool: (k: string) => void): HTMLElement {
  const running = t.status === "running" && liveNow;
  const b = h("button", { type: "button", class: `lv2-tool g-${t.group} is-${running ? "running" : t.status === "running" ? "seen" : t.status}`, title: STATUS_WORD[t.status] ?? t.status },
    h("i", { "aria-hidden": "true" }), h("span", { class: "tn" }, t.label),
    h("span", { class: "ts" }, running ? "running now" : t.status === "running" ? "was running at the export" : STATUS_WORD[t.status] ?? t.status),
    h("span", { class: "tv" }, t.seconds !== null ? num(t.seconds, src, "dur") : null, t.seconds !== null && t.signals !== null ? " · " : null, t.signals !== null ? frag(num(t.signals, src), ` ${t.signal_word}`) : null));
  b.addEventListener("click", () => onTool(t.key));
  return b;
}

function huntEngine(hu: HuntStatus | null, now: number, sel: string | null, onRun: (id: string) => void, onTool: (k: string) => void): HTMLElement {
  if (!hu) return h("section", { class: "lv2-card lv2-hunt" }, h("h2", {}, "Hunt engine"), h("p", { class: "muted" }, "Can't read the hunt engine record right now."));
  const src = live("GET /v1/hunt/status", hu); const fresh = huntFresh(hu, now);
  const run = hu.runs.find((r) => r.id === sel) ?? hu.runs.find((r) => r.state === "running") ?? hu.runs[0] ?? null;
  const liveNow = !!run && run.state === "running" && fresh;
  const elapsed = run?.started_at ? ((run.finished_at ? Date.parse(run.finished_at) : liveNow ? now : Date.parse(run.last_activity_at ?? run.started_at)) - Date.parse(run.started_at)) / 1000 : null;
  const head = !run ? "No hunt run recorded on the box yet." : liveNow ? "Hunting now" : run.state === "running" ? "Was running at the last export" : run.state === "stopped" ? "Stopped before finishing" : "Finished";
  return h("section", { class: `lv2-card lv2-hunt${liveNow ? " is-live" : ""}` },
    h("div", { class: "lv2-card-h" }, h("h2", {}, "Hunt engine"), h("span", { class: `lv2-pill is-${fresh ? "ok" : "snap"}` }, fresh ? "live snapshot" : "snapshot")),
    h("p", { class: "lv2-snap muted small" }, `Exported from the research box ${relativeTime(hu.exported_at)} (${exactTime(hu.exported_at)}). `,
      fresh ? "Fresh: a tool marked running is running." : "Not a live feed yet: nothing here moves until the box pushes a fresh export."),
    h("div", { class: "lv2-runs", role: "tablist", "aria-label": "Hunt runs" }, ...hu.runs.map((r) => {
      const [k, why] = KIND[r.kind] ?? KIND.other!;
      const b = h("button", { type: "button", role: "tab", "aria-selected": r === run ? "true" : "false", class: `lv2-run k-${r.kind}${r === run ? " is-sel" : ""}${r.state === "running" && fresh ? " is-live" : ""}`, title: why },
        h("span", { class: "rk" }, k), ident(r.contest), h("small", {}, r.state === "finished" ? relativeTime(r.finished_at) : r.state === "running" ? (fresh ? "running" : "running at export") : "stopped"));
      b.addEventListener("click", () => onRun(r.id)); return b;
    })),
    run ? h("div", { class: "lv2-run-head" }, h("span", { class: `lv2-dot${liveNow ? " is-live" : ""}`, "aria-hidden": "true" }), h("strong", {}, head), " · ", ident(run.contest),
      run.commit ? frag(" @ ", ident(run.commit)) : null, elapsed !== null ? frag(" · ", num(elapsed, derived(src, run.finished_at ? "finished_at minus started_at" : "last activity minus started_at"), "dur")) : null,
      run.budget_minutes !== null ? frag(" of a ", num(run.budget_minutes * 60, derived(src, "budget_minutes times sixty"), "dur"), " budget") : null,
      run.kind === "recheck" ? h("span", { class: "lv2-warn" }, " · recheck: not a score") : null) : null,
    run ? h("ol", { class: "lv2-stages" }, ...run.stages.map((sg) => h("li", { class: `is-${sg.status === "running" && !liveNow ? "seen" : sg.status}` }, h("span", {}, sg.label), sg.seconds !== null ? num(sg.seconds, src, "dur") : null))) : null,
    run ? h("div", { class: "lv2-groups" }, ...GROUPS.map(([g, name, sub]) => h("div", { class: `lv2-group g-${g}` }, h("h3", {}, name, h("small", {}, sub)),
      h("div", { class: "lv2-tools" }, ...run.tools.filter((t) => t.group === g).map((t) => toolTile(t, src, liveNow, onTool)))))) : null,
    h("p", { class: "muted small" }, "Counts are raw tool output (flags, breaks, leads), not graded bugs. No finding details are shown here."));
}

function library(hu: HuntStatus | null, rd: Readiness | null): HTMLElement {
  const src = hu ? live("GET /v1/hunt/status", hu) : null; const L = hu?.library;
  const node = (key: string, label: string, v: number | null | undefined, word: string, off = false) => h("div", { class: `lv2-ln-node n-${key}${off || v === null || v === undefined ? " is-off" : ""}` },
    h("span", { class: "nl" }, label), off || v === null || v === undefined ? h("span", { class: "nv off" }, "not connected yet") : h("span", { class: "nv" }, num(v, src), h("small", {}, ` ${word}`)));
  const steps = ["Hunt", "Miss autopsy", "Proposals", "Detectors", "Library"];
  const flow = h("ol", { class: "lv2-flow", "aria-label": "The learning loop" }, ...steps.flatMap((t, i) => [i ? h("li", { class: "arrow", "aria-hidden": "true" }, "→") : null, h("li", {}, t)]), h("li", { class: "arrow", "aria-hidden": "true" }, "↺"), h("li", { class: "back" }, "next hunt"));
  return h("section", { class: "lv2-card lv2-lib" },
    h("div", { class: "lv2-card-h" }, h("h2", {}, "Library & learning loop"), rd ? h("span", { class: "lv2-pill is-snap" }, "Live-ready gates: ", num(rd.passed, live("GET /v1/brain/readiness", rd)), " of ", num(rd.total, live("GET /v1/brain/readiness", rd))) : null),
    h("p", { class: "muted small" }, "Every hunt reads the library first. Misses go through the autopsy, become proposals, and the good ones become detectors and library entries."),
    flow,
    h("div", { class: "lv2-loop" },
      node("lib", "Promises", L?.promises, "in the library"), node("hunt", "Past findings", L?.past_findings, "studied"),
      node("aut", "Proposals", L?.proposals, "waiting for review"), node("det", "Detectors", L?.detectors, "added"),
      node("x", "X-hack inbox", L?.x_hacks_inbox, "new hacks", L?.x_hacks_inbox === null)),
    L?.generated ? h("p", { class: "muted small" }, "Library built ", L.generated.replace(/\s*\(.*\)$/, ""), ".") : null);
}

function bountyPanel(nd: LiveNode, d: LiveData, close: () => void): HTMLElement {
  const b = nd.item; const src = live("GET /v1/bounties/board", d.board);
  const st = STAGE_DEFS.find((x) => x.key === nd.stage)!;
  const rows: Array<[string, Node | string]> = b ? [
    ["Stage", st.label], ["Reward", b.reward === null ? "not stated" : num(b.reward, src, "money")], ["Priority", b.priority === null ? "not scored" : num(b.priority, src, "fixed1")],
    ["Verification", (VERIF[b.verification] ?? [b.verification.replace(/_/g, " ")])[0]], ["Eligibility", b.eligibility.tier.replace(/_/g, " ")],
    ["Code", b.has_repository ? "repository mapped" : "no repository yet"], ["Platforms", b.sources.join(", ") || "—"], ["Chains", b.chains.join(", ") || "—"],
    ["First seen", relativeTime(b.first_seen_at)], ["Research", b.working ? workingText(b.working) : "not being worked on"],
  ] : nd.practice ? [["Stage", "Hunting (practice contest on the box)"], ["Contest", ident(nd.practice.contest)], ["Started", relativeTime(nd.practice.started_at)]] : [];
  return h("div", { class: "lv2-panel", role: "dialog", "aria-label": nd.label },
    h("button", { class: "lv2-x", type: "button", "aria-label": "Close", onclick: close }, "×"),
    h("p", { class: "lv2-pk" }, h("i", { style: `--c:${st.color}` }), st.label.toUpperCase(), nd.liveNow ? " · WORKING NOW" : "", nd.isNew ? " · NEW" : ""),
    h("h2", { "data-ident": "" }, nd.label), h("dl", {}, ...rows.flatMap(([k, v]) => [h("dt", {}, k), h("dd", {}, v)])),
    h("p", { class: "muted small" }, "Status only. Findings are never shown on this page."),
    h("div", { class: "lv2-actions" }, b ? h("a", { class: "btn btn-primary", href: link("bounties", b.id) }, "Full details ▸") : null,
      b?.working ? h("a", { class: "btn", href: `#/mission/run/${encodeURIComponent(b.working.run_id)}` }, "Watch the investigation ▸") : null));
}

function toolPanel(key: string, hu: HuntStatus, close: () => void): HTMLElement {
  const src = live("GET /v1/hunt/status", hu); const label = hu.runs.flatMap((r) => r.tools).find((t) => t.key === key)?.label ?? key;
  return h("div", { class: "lv2-panel", role: "dialog", "aria-label": label },
    h("button", { class: "lv2-x", type: "button", "aria-label": "Close", onclick: close }, "×"),
    h("p", { class: "lv2-pk" }, "TOOL HISTORY"), h("h2", {}, label),
    h("table", { class: "lv2-hist" }, h("tr", {}, h("th", {}, "Run"), h("th", {}, "State"), h("th", {}, "Time"), h("th", {}, "Count")),
      ...hu.runs.map((r) => { const t = r.tools.find((x) => x.key === key); const [k] = KIND[r.kind] ?? KIND.other!;
        return h("tr", {}, h("td", {}, h("span", { class: "rk" }, k), " ", ident(r.contest)), h("td", {}, t ? STATUS_WORD[t.status] ?? t.status : "—"),
          h("td", {}, t && t.seconds !== null ? num(t.seconds, src, "dur") : "—"), h("td", {}, t && t.signals !== null ? frag(num(t.signals, src), ` ${t.signal_word}`) : "—")); })),
    h("p", { class: "muted small" }, "Raw counts from each run, not graded bugs. Blind runs are the only scores."));
}

export function liveBody(d: LiveData, ui: { filter: Filter; run: string | null; width: number; setFilter: (f: Filter) => void; pick: (n: LiveNode) => void; onRun: (id: string) => void; onTool: (k: string) => void; setScene: (s: Scene) => void; setRadar: (r: Radar) => void }): HTMLElement {
  const stages = buildStages(d);
  const huFresh = huntFresh(d.hunt, d.now);
  const working = stages.find((x) => x.key === "hunting")!;
  const feeds = h("div", { class: "lv2-feeds" },
    feedChip("Scouts", d.mission ? "live" : "error", "GET /v1/mission"), feedChip("Bounty board", d.board ? "live" : "error", "GET /v1/bounties/board"),
    feedChip("Autopilot queue", d.autopilot?.installed ? "live" : "off", "GET /v1/autopilot"), feedChip("Hunt engine", d.hunt ? (huFresh ? "live" : "snapshot") : "error", "GET /v1/hunt/status (exported from the box)"),
    feedChip("Proofs & reports", "off", "No feed yet"), feedChip("X-hack inbox", d.hunt?.library.x_hacks_inbox != null ? "snapshot" : "off", "hunt-library/inbox/x-hacks.jsonl"));
  const headline = working.live ? h("p", { class: "lv2-now is-live" }, h("span", { class: "lv2-dot is-live" }), " Working now on ", ...working.items.filter((n) => n.liveNow).slice(0, 3).flatMap((n, i) => [i ? ", " : "", h("b", { "data-ident": "" }, n.label)]))
    : h("p", { class: "lv2-now" }, h("span", { class: "lv2-dot" }), d.mission?.scout.sweeping ? " The scout is sweeping the platforms now." : " Nothing is being hunted right now. The scout keeps sweeping on its schedule.");
  return h("div", { class: "lv2" },
    feeds, headline,
    h("section", { class: "lv2-hero", "aria-label": "Bounty pipeline" },
      h("div", { class: "lv2-hero-h" }, h("h2", {}, "Bounty pipeline"), h("div", { class: "lv2-filters", role: "group", "aria-label": "Filter the stars" },
        ...FILTERS.map(([f, label]) => h("button", { type: "button", class: `lv2-f${ui.filter === f ? " is-on" : ""}`, "aria-pressed": ui.filter === f ? "true" : "false", onclick: () => ui.setFilter(f) }, label)))),
      pipeline(d, stages, ui.filter, ui.pick, ui.setScene, ui.width),
      h("p", { class: "muted small lv2-hint" }, "Each star is a bounty, sitting at the furthest stage its records show. Tap one for its details. Grey dashed stages have no feed yet.")),
    h("div", { class: "lv2-grid" }, scouts(d.mission, d.board, d.now, ui.setRadar), library(d.hunt, d.readiness)),
    huntEngine(d.hunt, d.now, ui.run, ui.onRun, ui.onTool));
}

async function loadAll(ctx: Ctx): Promise<LiveData> {
  const opt = <T>(p: Promise<T>): Promise<T | null> => p.then((x) => x, () => null);
  const [mission, board, autopilot, hunt, readiness] = await Promise.all([opt(ctx.api.get<unknown>("/v1/mission")), opt(ctx.api.get<Board>("/v1/bounties/board")), loadAutopilot(ctx),
    opt(ctx.api.get<HuntStatus>("/v1/hunt/status")), opt(ctx.api.get<unknown>("/v1/brain/readiness"))]);
  return { mission: isMission(mission) ? mission : null, board: board && Array.isArray(board.items) ? board : null, autopilot,
    hunt: hunt && Array.isArray(hunt.runs) && typeof hunt.exported_at === "string" ? hunt : null, readiness: isReadiness(readiness) ? readiness : null, now: Date.now() };
}

export function renderLive(ctx: Ctx): HTMLElement {
  const body = h("div", {}, h("p", { class: "muted" }, "Loading the machine…"));
  const stamp = h("span", { class: "small muted" });
  const overlay = h("div", { class: "lv2-overlay" });
  const root = h("div", { class: "view lv2-view" }, h("div", { class: "view-head lv2-head" }, h("h1", {}, "Live"), h("span", { class: "live-dot", title: "Refreshes every 15 s" }), stamp,
    h("p", { class: "muted small lv2-sub" }, "The whole machine, right now. Things move only when a record says they are running.")), body, overlay);
  let data: LiveData | null = null; let filter: Filter = "all"; let run: string | null = null; let lastWidth = 0;
  let scene: Scene = { stages: [], links: [] }; let radar: Radar = { periodMs: 0, sources: [], blips: [] };
  let loops: Array<{ stop(): void }> = [];
  const close = () => overlay.replaceChildren();
  const open = (el: HTMLElement) => overlay.replaceChildren(h("div", { class: "lv2-scrim", onclick: close }), el);
  const draw = () => {
    if (!data) return;
    const width = body.clientWidth || root.clientWidth || 1000; lastWidth = width;
    loops.forEach((l) => l.stop()); loops = [];
    body.replaceChildren(liveBody(data, { filter, run, width, setFilter: (f) => { filter = f; draw(); }, pick: (n) => open(bountyPanel(n, data!, close)), onRun: (id) => { run = id; draw(); },
      onTool: (k) => { if (data?.hunt) open(toolPanel(k, data.hunt, close)); }, setScene: (sc) => { scene = sc; }, setRadar: (r) => { radar = r; } }));
    const sky = body.querySelector<HTMLCanvasElement>(".lv2-sky"); if (sky) loops.push(mountPipelineScene(sky, () => scene));
    const rc = body.querySelector<HTMLCanvasElement>(".lv2-radar"); if (rc) loops.push(mountRadar(rc, () => radar));
  };
  const load = (): Promise<void> => loadAll(ctx).then((d) => {
    if (!d.mission && !d.board && !d.hunt) { body.replaceChildren(errorState(new Error("None of the Live records could be read."), () => void load())); return; }
    data = d; stamp.textContent = `updated ${exactTime(d.mission?.generated_at ?? new Date(d.now).toISOString())}`; draw();
  }, (e: unknown) => body.replaceChildren(errorState(e, () => void load())));
  let started = false;
  const tick = () => { if (started && !root.isConnected) { loops.forEach((l) => l.stop()); return; } if (root.isConnected) started = true; if (document.visibilityState !== "hidden" && !overlay.childElementCount) void load(); setTimeout(tick, REFRESH_MS); };
  // redraw only when the width really changes (a phone's address bar showing or hiding changes the height, not the width), debounced
  let resizeT: ReturnType<typeof setTimeout> | null = null;
  const onResize = () => { if (!root.isConnected) { window.removeEventListener("resize", onResize); return; } if (resizeT) clearTimeout(resizeT);
    resizeT = setTimeout(() => { if (Math.abs(body.clientWidth - lastWidth) > 4) draw(); }, 150); };
  if (typeof window !== "undefined") window.addEventListener("resize", onResize);
  tick();
  return root;
}
