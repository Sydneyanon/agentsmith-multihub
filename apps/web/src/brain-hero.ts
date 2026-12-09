import { h } from "./dom.js";
import { plural } from "./format.js";
import { derived, I, live, N, nodes, num, pl, plainOf, R, srcText, stepNo, T, type Rich, type Source } from "./num.js";
import { FALLBACK, FLASH_MS, SHIMMER, SPARK_CYCLE_MS, flashRipple, prefersReduced, readPalette, rng, spriteCache, sparkTrail, synapses } from "./neuron-kit.js";
import type { Brain, Forge, StageKey } from "./view-brain.js";
import type { LoopData } from "./view-loop.js";
import type { Mission } from "./types.js";

/**
 * The living brain: a canvas picture of the truth loop drawn as a brain of glowing neurons. It is honest by construction:
 *
 *   - a region's brightness is its real record count (log-scaled); a region with no records is drawn dark grey;
 *   - a BRIGHT spark travelling along a path is one record written in the last `window_hours` (from `flow[].fired_24h`, and the lead
 *     stage's `fired_24h` for the engines feeding it); a bright flash inside a region is one of that stage's own records of the window;
 *   - the only other motion is a faint, slow shimmer and a gentle sway of the whole picture: decoration, and the caption says so;
 *   - "Replay the last weeks" plays the stored weekly `history`: each week's sparks are that week's real counts;
 *   - prefers-reduced-motion gives a still picture (no animation loop); the loop pauses while the tab is hidden and stops once the
 *     picture leaves the page.
 *
 * The whole loop is drawn in one picture (the Brain and Loop tabs share it): Collect -> Leads -> Checks -> Tests -> Your verdicts ->
 * Lessons -> Forge -> Proposals -> Sentinel review -> Engines -> Collect, threaded by a faint ring in that order (`RING`). A ring hop
 * sparks only where a stored record of that hop exists in the window; hops with no linking record (Collect -> Leads, Lessons -> Forge,
 * Engines -> Collect) and regions whose records carry no time (Forge, Sentinel review) never spark.
 */
export type RegionKey = StageKey | "forge" | "engines" | "collect" | "proposals" | "sentinel";
export type TractKey = "engines-lead" | "lead-challenge" | "challenge-reproduction" | "reproduction-adjudication" | "adjudication-experience" | "experience-lead"
  | "collect-lead" | "experience-forge" | "forge-proposals" | "proposals-sentinel" | "sentinel-engines" | "engines-collect";
/** The loop in order; the ring threads the regions in this order and closes back on Collect. */
export const RING: RegionKey[] = ["collect", "lead", "challenge", "reproduction", "adjudication", "experience", "forge", "proposals", "sentinel", "engines"];
/** The other replies the picture reads besides the Brain: the scout (Collect) and the committed loop ledger (Proposals, Sentinel review). */
export interface HeroExtra { mission?: Mission | null; loop?: LoopData | null }
/** `caption` is the plain text of `captionRich`; `src` and `recentSrc` are the sources of `records` and `recent` (the chips render them through num()) */
export interface HeroRegion { key: RegionKey; name: string; what: string; records: number; recent: number | null; lit: boolean; caption: string; href: string; lastAt?: string | null; captionRich: Rich; src: Source | null; recentSrc: Source | null }
export interface HeroTract { key: TractKey; from: RegionKey; to: RegionKey; ever: number; fired: number | null; pulses: number; note: string }
export interface HeroModel { regions: HeroRegion[]; tracts: HeroTract[]; fired: number; windowHours: number; selected: RegionKey | null; latest: RegionKey | null; firedSrc: Source | null; windowSrc: Source }
/** `totals`: a region's own count AS OF the end of that week, only where the stored history really holds one (leads stored by then, lessons
 * written by then); every other region shows "—" during a replay, never today's total. */
export interface ReplayFrame { week: string; label: string; text: string; tracts: Partial<Record<TractKey, number>>; flashes: Partial<Record<RegionKey, number>>; wrong: number; totals: Partial<Record<RegionKey, number>>;
  /** `text` with its numbers' sources, and the source of each region's total as of that week */
  textRich: Rich; totalsSrc: Partial<Record<RegionKey, Source | null>> }

export const LIVE_CAP = 6; // sparks drawn per path; the caption and chips always give the true count
export const REPLAY_CAP = 8;
export const FRAME_MS = 2400;
const cap = (n: number, c: number): number => Math.max(0, Math.min(c, Math.floor(n)));
const latestOf = (xs: Array<string | null | undefined>): string | null => xs.filter((x): x is string => !!x && !Number.isNaN(Date.parse(x))).sort((a, b) => Date.parse(a) - Date.parse(b)).pop() ?? null;
/** Short step names for the numbered labels and the step strip (Grok #9: "1 Collect → 2 Leads → … → 10 Engines"). */
export const STEP_NAME: Record<RegionKey, string> = { collect: "Collect", lead: "Leads", challenge: "Checks", reproduction: "Tests", adjudication: "Your verdicts", experience: "Lessons",
  forge: "Forge", proposals: "Proposals", sentinel: "Sentinel", engines: "Engines" };
/** "3 Checks": the region's place in the loop and its short name. */
export const stepLabel = (k: RegionKey): string => `${RING.indexOf(k) + 1} ${STEP_NAME[k]}`;
/** Spark size on ring hops versus the brain's own dots (Grok #9 item 8: the moving work stands out). */
export const RING_SPARK = 1.35;
const CHEVRON_MS = 9000; const CHEVRONS_PER_HOP = 3;

const NAME: Record<RegionKey, [string, string]> = {
  lead: ["Leads", "possible bugs the engines raised"],
  challenge: ["Checks", "automatic checks that try to prove a lead wrong"],
  reproduction: ["Tests", "leads re-run as real exploit tests in Foundry"],
  adjudication: ["Your verdicts", "a person's verdict on a lead"],
  experience: ["Lessons", "records kept from outcomes, to learn from"],
  forge: ["Forge", "where the Brain studies its mistakes and builds better engines"],
  engines: ["Engines", "the analysis engines and agents that feed it leads"],
  collect: ["Collect", "bounty programmes the scout records"],
  proposals: ["Proposals", "engine changes proposed and tested (the LX experiments)"],
  sentinel: ["Sentinel review", "an independent re-check of an engine change"],
};
const UNIT: Record<StageKey, string> = { lead: "lead", challenge: "check", reproduction: "test result", adjudication: "verdict", experience: "record" };

/** What the picture shows, from the records only. Pure, so the honesty rules can be tested without a canvas. */
/**
 * The Forge's engine proposals from missed real bugs (PR3, one per needed capability), split by the change they ask for:
 * extend an engine that already claims the class, or build a new one. Proposals only: none is built, graded or promoted.
 */
export function engineProposals(forge: Forge | null): { extend: string[]; build: string[] } | null {
  if (!forge) return null;
  const cap = forge.proposals.filter((p) => p.engine_change); const name = (id: string) => id.replace(/^P-CAP-solidity-/, "").replace(/-/g, " ");
  return { extend: cap.filter((p) => p.engine_change!.kind === "extend-existing").map((p) => name(p.id)), build: cap.filter((p) => p.engine_change!.kind === "new-engine").map((p) => name(p.id)) };
}
const engineProposalLine = (forge: Forge | null): Rich => {
  const e = engineProposals(forge); if (!e || !(e.extend.length + e.build.length)) return [];
  return R` The Forge proposes ${pl(N(e.extend.length + e.build.length, derived(live("GET /v1/brain/forge", forge), "count of proposals with an engine change")), "engine change")} from real bugs the engines missed: extend an engine for ${e.extend.join(", ") || "none"}; a new engine for ${e.build.join(", ") || "none"}. Proposals only, none built yet.`;
};
export function heroModel(b: Brain, forge: Forge | null, selected: RegionKey | null = null, extra: HeroExtra = {}): HeroModel {
  const st = (k: StageKey) => b.stages.find((x) => x.key === k)!;
  const B = live("GET /v1/brain", b); const F = live("GET /v1/brain/forge", forge); const win = b.window_hours; const W = N(win, B);
  const capt = (c: Rich) => ({ captionRich: c, caption: plainOf(c) });
  const regions: HeroRegion[] = b.stages.map((s) => {
    const [name, what] = NAME[s.key];
    const recent = s.fired_24h > 0 ? R`, ${N(s.fired_24h, B)} in the last ${W} h` : R`, none in the last ${W} h`;
    return { key: s.key, name, what, records: s.records, recent: s.fired_24h, lit: s.records > 0, href: `#/brain/${s.key}`, lastAt: s.last_at, src: B, recentSrc: B,
      ...capt(s.records > 0 ? R`${s.title} · ${what}: ${pl(N(s.records, B), UNIT[s.key])} stored${recent}.` : [`${s.title} · ${what}: nothing recorded yet.`]) };
  });
  const lessons = forge?.learning.lessons_recorded ?? 0; const building = forge?.candidates.length ?? 0;
  const buildingN = N(forge?.candidates.length ?? 0, derived(F, "count of candidates"));
  regions.push({ key: "forge", name: NAME.forge[0], what: NAME.forge[1], records: lessons, recent: null, lit: lessons + (forge?.candidates.length ?? 0) > 0, href: "", src: forge ? F : null, recentSrc: null,
    ...capt(forge ? R`Forge · ${NAME.forge[1]}: ${pl(N(lessons, F), "lesson")}, ${pl(buildingN, "engine")} in progress (see “How it's getting better”). Its records carry no time, so it never sparks.` : ["Forge · not available from this release."]) });
  const sources = b.sources.length; const SRC = derived(B, "count of sources (engines and agents with stored leads)");
  regions.push({ key: "engines", name: NAME.engines[0], what: NAME.engines[1], records: sources, recent: null, lit: sources > 0, href: "#/engines", src: SRC, recentSrc: null,
    ...capt(sources ? R`Engines · ${N(sources, SRC)} ${sources === 1 ? "engine or agent" : "engines or agents"} produced the stored leads; ${N(st("lead").fired_24h, B)} leads came in the last ${W} h.` : ["Engines · no engine has produced a stored lead yet."]) });
  // Collect: the scout's programmes; a flash is one scan the scout recorded in the window.
  const m = extra.mission ?? null; const end = Date.parse(b.generated_at);
  const inWin = (at: string | null | undefined): boolean => { const t = at ? Date.parse(at) : NaN; return !Number.isNaN(t) && !Number.isNaN(end) && t <= end && t > end - win * 3_600_000; };
  if (m) { const programmes = m.scout.totals.programmes; const scans = m.scout.recent_runs.filter((r) => inWin(r.finished_at ?? r.started_at)).length;
    const M = live("GET /v1/mission", m); const SC = derived(M, "count of scout.recent_runs inside the Brain record's window");
    regions.push({ key: "collect", name: NAME.collect[0], what: NAME.collect[1], records: programmes, recent: scans, lit: programmes > 0, href: "#/mission", lastAt: latestOf(m.scout.recent_runs.map((r) => r.finished_at ?? r.started_at)), src: M, recentSrc: SC,
      ...capt(programmes ? R`Collect · ${NAME.collect[1]}: ${pl(N(programmes, M), "programme")} stored; ${pl(N(scans, SC), "scan")} in the last ${W} h.` : ["Collect · the scout has recorded no programme yet."]) });
  } else regions.push({ key: "collect", name: NAME.collect[0], what: NAME.collect[1], records: 0, recent: null, lit: false, href: "#/mission", src: null, recentSrc: null, ...capt(["Collect · the scout record could not be loaded, so this shows no records."]) });
  // Proposals and Sentinel review: the committed loop ledger. A hop sparks for each ledger history entry of that hop inside the window.
  const lp = extra.loop ?? null; const imps = lp?.improvements ?? [];
  const hops = (states: string[]): number => imps.reduce((a, x) => a + x.history.filter((e) => states.includes(e.state) && inWin(e.at)).length, 0);
  const proposed = lp ? hops(["proposed", "hypothesis"]) : null; const toSentinel = lp ? hops(["awaiting_sentinel"]) : null; const madeActive = lp ? hops(["active"]) : null;
  const reviewed = imps.filter((x) => x.sentinel).length; const active = lp?.efficiency.security.active ?? 0;
  const historyAt = (states: string[]) => latestOf(imps.flatMap((x) => x.history.filter((e) => states.includes(e.state)).map((e) => e.at)));
  const L = live("GET /v1/loop", lp); const IMPS = lp ? derived(L, "count of improvements") : null; const PROP = lp ? derived(L, "count of improvement history entries proposed or hypothesis inside the window") : null;
  const REV = lp ? derived(L, "count of improvements with a Sentinel review") : null;
  regions.push({ key: "proposals", name: NAME.proposals[0], what: NAME.proposals[1], records: imps.length, recent: proposed, lit: imps.length > 0, href: "#/loop", lastAt: lp ? historyAt(["proposed", "hypothesis"]) : null, src: IMPS, recentSrc: PROP,
    ...capt(R`${lp ? (imps.length ? R`Proposals · ${NAME.proposals[1]}: ${pl(N(imps.length, IMPS), "experiment")} on record; ${N(proposed, PROP)} proposed in the last ${W} h.` : "Proposals · no experiment on record yet.") : "Proposals · the loop record could not be loaded, so this shows no records."}${engineProposalLine(forge)}`) });
  regions.push({ key: "sentinel", name: NAME.sentinel[0], what: NAME.sentinel[1], records: reviewed, recent: null, lit: reviewed > 0, href: "#/loop", src: REV, recentSrc: null,
    ...capt(lp ? R`Sentinel review · ${NAME.sentinel[1]}: ${pl(N(reviewed, REV), "change")} reviewed. Its verdicts carry no time, so it never sparks.` : ["Sentinel review · the loop record could not be loaded, so this shows no records."]) });
  const tract = (key: TractKey, from: RegionKey, to: RegionKey, ever: number, fired: number | null, note: string): HeroTract => ({ key, from, to, ever, fired, pulses: fired === null ? 0 : cap(fired, LIVE_CAP), note });
  const tracts: HeroTract[] = [
    tract("collect-lead", "collect", "lead", 0, null, "no stored record links a scan to a lead, so this hop never sparks"),
    tract("engines-lead", "engines", "lead", st("lead").records, st("lead").fired_24h, "engines write leads"),
    ...b.flow.map((f) => tract(`${f.from}-${f.to}` as TractKey, f.from, f.to, f.ever, f.fired_24h, f.note ?? "")),
    tract("experience-forge", "experience", "forge", lessons, null, "the Forge studies the lessons; its records carry no time"),
    tract("forge-proposals", "forge", "proposals", imps.length, proposed, "an engine change proposed (ledger history)"),
    tract("proposals-sentinel", "proposals", "sentinel", reviewed, toSentinel, "an engine change sent for review (ledger history)"),
    tract("sentinel-engines", "sentinel", "engines", active, madeActive, "an engine change made active (ledger history)"),
    tract("engines-collect", "engines", "collect", 0, null, "no stored record links an engine run to the next scan, so this hop never sparks"),
  ];
  // the stage where the latest real record landed (a stored timestamp; regions whose records carry no time never qualify)
  const timed = regions.filter((r) => r.lastAt && !Number.isNaN(Date.parse(r.lastAt)) && (Number.isNaN(end) || Date.parse(r.lastAt) <= end));
  const latest = timed.length ? timed.reduce((a, r) => (Date.parse(r.lastAt!) > Date.parse(a.lastAt!) ? r : a)).key : null;
  return { regions, tracts, fired: regions.reduce((a, r) => a + (r.recent ?? 0), 0), windowHours: win, selected, latest, windowSrc: B,
    firedSrc: derived(B, "sum of the records written in the window across the picture's regions: stages (fired_24h), scans (GET /v1/mission), proposals (GET /v1/loop)") };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const weekLabel = (w: string): string => { const d = new Date(`${w}T00:00:00Z`); return Number.isNaN(d.getTime()) ? w : `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };

/**
 * The replay: one frame per stored week (the last 12). Each history row is the leads stored that week and where they stand now, plus
 * the lessons actually written that week, so a frame's sparks are: leads stored (engines -> lead), leads checked (lead -> challenge,
 * only where the 30-day daily record covers the whole week, otherwise not drawn), leads later verified (challenge -> reproduction),
 * leads later judged by a person (reproduction -> adjudication) and lessons written (adjudication -> experience). Leads later proved
 * wrong flash red in Checks. Nothing is interpolated or invented.
 */
export function replayFrames(b: Brain, weeks = 12): ReplayFrame[] {
  const rows = b.history.slice(-weeks); const gen = new Date(b.generated_at).getTime(); const skipped = b.history.length - rows.length; const B = live("GET /v1/brain", b);
  return rows.map((w, i) => {
    const start = new Date(`${w.week}T00:00:00Z`).getTime(); const end = start + 7 * 86_400_000;
    const covered = !Number.isNaN(start) && start >= gen - 29 * 86_400_000;
    const challenged = covered ? b.progress.filter((p) => { const t = new Date(`${p.day}T00:00:00Z`).getTime(); return t >= start && t < end; }).reduce((a, p) => a + p.challenged, 0) : null;
    const prevLessons = i > 0 ? rows[i - 1]!.cumulative_lessons : b.history[b.history.length - rows.length - 1]?.cumulative_lessons ?? 0;
    const lessons = Math.max(0, w.cumulative_lessons - prevLessons);
    const tracts: Partial<Record<TractKey, number>> = { "engines-lead": w.leads, "challenge-reproduction": w.verified, "reproduction-adjudication": w.adjudicated, "adjudication-experience": lessons };
    if (challenged !== null) tracts["lead-challenge"] = challenged;
    const textRich = R`Week of ${weekLabel(w.week)}: ${pl(N(w.leads, B), "lead")} raised${challenged !== null ? R`, ${N(challenged, derived(B, "sum of progress[].challenged over the days of that week"))} checked` : null}. Of them, so far: ${N(w.wrong, B)} proved wrong, ${N(w.verified, B)} verified, ${N(w.adjudicated, B)} judged by a person. ${pl(N(lessons, derived(B, "that week's cumulative_lessons minus the week before")), "lesson")} written.`;
    const leadsByThen = b.history.slice(0, skipped + i + 1).reduce((a, x) => a + x.leads, 0);
    return { week: w.week, label: `Week of ${weekLabel(w.week)}`, text: plainOf(textRich), textRich, tracts, flashes: { lead: w.leads, experience: lessons }, wrong: w.wrong,
      totals: { lead: leadsByThen, experience: w.cumulative_lessons }, totalsSrc: { lead: derived(B, "sum of history[].leads up to that week"), experience: B } };
  });
}

// ---- geometry: a brain seen from the side (front to the left), x right, y down, z across the hemispheres
interface P3 { x: number; y: number; z: number }
interface Neuron extends P3 { r: RegionKey; phase: number; size: number }
const ANCHOR: Record<RegionKey, P3> = {
  lead: { x: -0.74, y: -0.04, z: 0 }, challenge: { x: -0.3, y: -0.52, z: 0 }, reproduction: { x: 0.34, y: -0.5, z: 0 }, adjudication: { x: 0.8, y: -0.02, z: 0 },
  experience: { x: -0.04, y: 0.3, z: 0 }, forge: { x: 0.62, y: 0.43, z: 0 }, engines: { x: 0.37, y: 0.9, z: 0 },
  collect: { x: -0.62, y: 0.34, z: 0 }, proposals: { x: 0.98, y: 0.74, z: 0 }, sentinel: { x: 0.72, y: 1.0, z: 0 } };
const LABEL_AT: Record<RegionKey, [number, number, CanvasTextAlign]> = { lead: [-1.02, -0.36, "left"], challenge: [-0.42, -0.84, "center"], reproduction: [0.42, -0.84, "center"], adjudication: [1.02, -0.36, "right"],
  experience: [0.02, 0.66, "center"], forge: [1.02, 0.5, "right"], engines: [0.24, 1.06, "right"], collect: [-1.02, 0.6, "left"], proposals: [1.08, 0.86, "right"], sentinel: [0.84, 1.14, "left"] };
const CORTEX: RegionKey[] = ["lead", "challenge", "reproduction", "adjudication", "experience", "collect"];


function cerebrum(x: number, y: number, z: number): number { // < 1 inside; the value says how deep
  if (Math.abs(z) < 0.05 || y > 0.56 || (x > 0.34 && y > 0.24)) return 9;
  const main = x * x + ((y + 0.05) / 0.68) ** 2 + (z / 0.8) ** 2;
  const temporal = ((x + 0.08) / 0.62) ** 2 + ((y - 0.3) / 0.3) ** 2 + (z / 0.72) ** 2;
  return Math.min(main, temporal);
}
export function buildNeurons(total: number, seed = 7): Neuron[] {
  const r = rng(seed); const out: Neuron[] = [];
  const add = (p: P3, reg: RegionKey) => out.push({ ...p, r: reg, phase: r() * Math.PI * 2, size: 0.7 + r() * 0.9 });
  const nCortex = Math.round(total * 0.74), nCb = Math.round(total * 0.11), nBall = Math.round(total * 0.04), nStem = total - nCortex - nCb - 2 * nBall;
  let guard = 0;
  while (out.length < nCortex && guard++ < total * 400) {
    const p = { x: r() * 2.1 - 1.05, y: r() * 1.5 - 0.8, z: r() * 1.7 - 0.85 }; const d = cerebrum(p.x, p.y, p.z);
    if (d > 1 || (d < 0.6 && r() > 0.22)) continue; // mostly cortex, some depth
    let best: RegionKey = "lead", bd = Infinity;
    for (const k of CORTEX) { const a = ANCHOR[k]; const dd = (p.x - a.x) ** 2 + (p.y - a.y) ** 2; if (dd < bd) { bd = dd; best = k; } }
    add(p, best);
  }
  guard = 0; const cbStart = out.length;
  while (out.length - cbStart < nCb && guard++ < total * 400) {
    const p = { x: 0.62 + (r() * 2 - 1) * 0.34, y: 0.42 + (r() * 2 - 1) * 0.21, z: (r() * 2 - 1) * 0.6 };
    if (((p.x - 0.62) / 0.34) ** 2 + ((p.y - 0.42) / 0.21) ** 2 + (p.z / 0.6) ** 2 <= 1 && p.y > 0.27) add(p, "forge");
  }
  for (let i = 0; i < nStem; i++) { const s = r(); const a = r() * Math.PI * 2, rad = 0.11 * Math.sqrt(r()); add({ x: 0.26 + 0.14 * s + rad * Math.cos(a), y: 0.38 + 0.64 * s, z: rad * Math.sin(a) }, "engines"); }
  for (const k of ["proposals", "sentinel"] as const) { const c = ANCHOR[k]; // two small ganglia outside the brain, on the way back to the engines
    for (let i = 0; i < nBall; i++) { const u = r() * 2 - 1, a = r() * Math.PI * 2, rad = 0.12 * Math.cbrt(r()); const q = Math.sqrt(1 - u * u); add({ x: c.x + rad * q * Math.cos(a), y: c.y + rad * u, z: rad * q * Math.sin(a) * 1.4 }, k); } }
  return out;
}
const BEND: Partial<Record<TractKey, P3>> = { "engines-lead": { x: -0.55, y: 0.85, z: 0 }, "experience-lead": { x: -0.5, y: 0.25, z: 0 } };
/** The ring: a closed Catmull-Rom curve through the regions in loop order. `ringSegment(i)` is the hop RING[i] -> RING[i+1]. */
function ringSegment(i: number, steps = 32): P3[] {
  const n = RING.length; const p = (k: number) => ANCHOR[RING[((k % n) + n) % n]!];
  const p0 = p(i - 1), p1 = p(i), p2 = p(i + 1), p3 = p(i + 2); const out: P3[] = [];
  for (let j = 0; j <= steps; j++) { const t = j / steps, t2 = t * t, t3 = t2 * t;
    const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
    out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y), z: 0 }); }
  return out;
}
export const ringHop = (t: Pick<HeroTract, "from" | "to">): number => { const i = RING.indexOf(t.from); return i >= 0 && RING[(i + 1) % RING.length] === t.to ? i : -1; };
function tractPath(t: HeroTract, steps = 48): P3[] {
  const hop = ringHop(t); if (hop >= 0) return ringSegment(hop, steps);
  const a = ANCHOR[t.from], b = ANCHOR[t.to]; const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: 0 };
  const len = Math.hypot(m.x, m.y + 0.05) || 1; const c = BEND[t.key] ?? { x: m.x + (m.x / len) * 0.28, y: m.y + ((m.y + 0.05) / len) * 0.28, z: 0 };
  const out: P3[] = [];
  for (let i = 0; i <= steps; i++) { const u = i / steps, v = 1 - u; out.push({ x: v * v * a.x + 2 * u * v * c.x + u * u * b.x, y: v * v * a.y + 2 * u * v * c.y + u * u * b.y, z: 0.0 }); }
  return out;
}

export interface BrainHeroOptions { /** the picture's height for a given width (Today's compact strip); default: the full picture */ height?: (width: number) => number; reducedMotion?: boolean; raf?: (cb: (t: number) => void) => number; caf?: (id: number) => void; now?: () => number; timeout?: (cb: () => void, ms: number) => unknown }
export interface BrainHero { el: HTMLElement; update(b: Brain, forge: Forge | null, selected: RegionKey | null, extra?: HeroExtra): void; startReplay(): void; stopReplay(): void;
  state(): { running: boolean; still: boolean; mode: "live" | "replay"; frame: number | null; frames: number; tractPulses: Partial<Record<TractKey, number>>; flashes: Partial<Record<RegionKey, number>> } }

const TONE_VAR: Record<RegionKey, string> = { lead: "--cyan", challenge: "--violet", reproduction: "--green", adjudication: "--amber", experience: "--red", forge: "--bn-forge", engines: "--bn-engines",
  collect: "--bn-collect", proposals: "--bn-proposals", sentinel: "--bn-sentinel" };

/** The hero component. `update` may be called on every live refresh: the picture, its geometry and a running replay are kept. */
export function brainHero(opts: BrainHeroOptions = {}): BrainHero {
  const still = opts.reducedMotion ?? prefersReduced();
  const raf = opts.raf ?? ((cb) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(cb) : 0));
  const caf = opts.caf ?? ((id) => { if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(id); });
  const now = opts.now ?? (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
  const later = opts.timeout ?? ((cb, ms) => setTimeout(cb, ms));

  const canvas = h("canvas", { class: "bnh-canvas", role: "img", "aria-label": "The Brain" }) as HTMLCanvasElement;
  const status = h("p", { class: "bnh-status", role: "status" });
  const date = h("p", { class: "bnh-date", "aria-live": "polite", hidden: true });
  const caption = h("p", { class: "bnh-caption", "aria-live": "polite" });
  const replayBtn = h("button", { class: "btn bnh-replay", type: "button" }, "▶ Replay the last weeks") as HTMLButtonElement;
  const chips = h("div", { class: "bnh-chips", role: "group", "aria-label": "Brain regions" });
  // the loop as one line under the picture (shown on phones): tap a step to highlight its region; the latest real record's step is marked
  const steps = h("ol", { class: "bnh-steps", "aria-label": "The loop, in order" });
  const el = h("section", { class: `bnh${still ? " is-still" : ""}`, "aria-label": "The living brain" },
    h("div", { class: "bnh-stage" }, canvas, status, date), steps, h("div", { class: "bnh-bar" }, caption, replayBtn), chips);

  let model: HeroModel | null = null; let brain: Brain | null = null; let frames: ReplayFrame[] = [];
  let hover: RegionKey | null = null; let pinned: RegionKey | null = null;
  let mode: "live" | "replay" = "live"; let replayAt = 0; let frameIdx: number | null = null; let replayRun = 0;
  let rafId = 0; let running = false; let connectedOnce = false; let ctx: CanvasRenderingContext2D | null | undefined;
  let neurons: Neuron[] = []; let edges: Array<[number, number]> = []; let paths: Map<TractKey, P3[]> = new Map(); const ringSegments = RING.map((_, i) => ringSegment(i));
  let W = 0, H = 0, dpr = 1; const screen = { x: new Float32Array(0), y: new Float32Array(0), d: new Float32Array(0) };
  let colors: Record<string, string> = { ...FALLBACK }; const sprites = spriteCache(); const sprite = (c: string) => sprites.get(c);
  let pointer = { x: 0, y: 0, tx: 0, ty: 0 };

  const regionOf = (k: RegionKey) => model?.regions.find((r) => r.key === k) ?? null;
  const maxRecords = () => Math.max(1, ...(model?.regions.map((r) => r.records) ?? [1]));
  const intensity = (k: RegionKey): number => { const r = regionOf(k); if (!r || !r.lit) return 0; return 0.38 + 0.62 * (Math.log1p(r.records) / Math.log1p(maxRecords())); };
  const focus = () => hover ?? pinned ?? model?.selected ?? null;

  function currentPulses(): Partial<Record<TractKey, number>> {
    if (!model) return {};
    if (mode === "replay" && frameIdx !== null) { const f = frames[frameIdx]; const o: Partial<Record<TractKey, number>> = {}; if (f) for (const [k, v] of Object.entries(f.tracts)) o[k as TractKey] = cap(v ?? 0, REPLAY_CAP); return o; }
    return Object.fromEntries(model.tracts.map((t) => [t.key, t.pulses]));
  }
  function currentFlashes(): Partial<Record<RegionKey, number>> {
    if (!model) return {};
    if (mode === "replay" && frameIdx !== null) { const f = frames[frameIdx]; return f ? { lead: cap(f.flashes.lead ?? 0, REPLAY_CAP), experience: cap(f.flashes.experience ?? 0, REPLAY_CAP), challenge: cap(f.wrong, REPLAY_CAP) } : {}; }
    return Object.fromEntries(model.regions.map((r) => [r.key, cap(r.recent ?? 0, 8)]));
  }

  function setCaption(): void {
    if (!model) return;
    const f = focus(); const r = f ? regionOf(f) : null;
    caption.replaceChildren();
    if (mode === "replay" && frameIdx !== null && frames[frameIdx]) caption.append(...nodes(frames[frameIdx]!.textRich), " Each bright spark is one of those records; the faint flicker and the slow sway are only decoration.");
    else if (r) caption.append(...nodes(r.captionRich), r.href ? " " : "", r.href ? h("a", { class: "link", href: r.href }, r.key === "engines" ? "Sentinel ▸" : "Its records ▸") : "");
    else caption.append(...nodes(model.fired
      ? R`Each bright spark is a record written in the last ${N(model.windowHours, model.windowSrc)} hours (the count is in the status line above). The numbered ring shows the order of the loop; its moving chevrons, the faint flicker and the slow sway are only decoration. Dark areas have no records yet.`
      : R`Quiet: nothing was written in the last ${N(model.windowHours, model.windowSrc)} hours, so no bright spark moves. The numbered ring shows the order of the loop; its chevrons and the faint flicker are only decoration. Replay the last weeks to see stored activity.`));
    for (const c of chips.querySelectorAll<HTMLElement>(".bnh-chip")) c.classList.toggle("is-focus", c.dataset["region"] === f);
    for (const c of steps.querySelectorAll<HTMLElement>(".bnh-step")) { c.classList.toggle("is-focus", c.dataset["region"] === f); c.querySelector("button")?.setAttribute("aria-pressed", String(pinned === c.dataset["region"])); }
  }
  function setStatus(): void {
    if (!model) return;
    // the count is in the page's status line above, not repeated here; a replay names its frame (a position label) of the stored weeks
    status.replaceChildren(...nodes(mode === "replay" ? R`REPLAY · ${frameIdx === null ? "" : R`${I(`${frameIdx + 1}`)} / ${N(frames.length, derived(model.windowSrc, "count of replayed weeks (history, the last 12)"))}`}` : model.fired ? ["LIVE"] : R`LIVE · quiet for ${N(model.windowHours, model.windowSrc)} h`));
    status.className = `bnh-status${model.fired && mode === "live" ? " is-firing" : ""}`;
    syncChips(); date.hidden = mode !== "replay" || frameIdx === null; date.textContent = mode === "replay" && frameIdx !== null ? frames[frameIdx]?.label ?? "" : "";
    canvas.setAttribute("aria-label", mode === "replay" ? `Replay: ${frames[frameIdx ?? 0]?.text ?? ""}` : `The Brain: ${model.regions.map((r) => `${r.name} ${r.records}`).join(", ")}. ${model.fired} records in the last ${model.windowHours} hours.`);
  }
  function renderSteps(): void {
    if (!model) return;
    steps.replaceChildren(...RING.map((k) => h("li", { class: `bnh-step${model!.latest === k ? " is-latest" : ""}${focus() === k ? " is-focus" : ""}`, "data-region": k, style: `--tone: var(${TONE_VAR[k]})` },
      h("button", { type: "button", "aria-pressed": String(pinned === k), title: model!.latest === k ? "The latest real record landed here" : "", onclick: () => { pinned = pinned === k ? null : k; setCaption(); drawIfStill(); } },
        h("span", {}, stepNo(RING.indexOf(k) + 1), ` ${STEP_NAME[k]}`), model!.latest === k ? h("span", { class: "sr-only" }, " (latest record)") : null))));
  }
  function renderChips(): void {
    if (!model) return;
    chips.replaceChildren(...model.regions.map((r) => h("button", { type: "button", class: `bnh-chip ${r.lit ? "is-lit" : "is-dark"}`, "data-region": r.key, "data-records": r.records,
      "data-pulses": model!.tracts.filter((t) => t.to === r.key).reduce((a, t) => a + t.pulses, 0), style: `--tone: var(${TONE_VAR[r.key]})`,
      onclick: () => { pinned = pinned === r.key ? null : r.key; setCaption(); drawIfStill(); } },
      h("span", { class: "bnh-dot", "aria-hidden": "true" }), h("span", {}, r.name), h("b", {}, num(r.records, r.src)), r.recent ? h("small", {}, num(r.recent, r.recentSrc, "plus")) : null)));
  }

  // ---- drawing
  function readColors(): void { readPalette(el, colors); sprites.clear(); }
  function size(): boolean {
    const w = Math.round(canvas.clientWidth || el.clientWidth || 0); if (!w) return false;
    const hh = Math.round(opts.height ? opts.height(w) : Math.max(w < 560 ? 250 : 300, Math.min(600, w < 560 ? w * 0.76 : w * 0.5)));
    dpr = Math.min(2, typeof devicePixelRatio === "number" ? devicePixelRatio : 1);
    if (w !== W || hh !== H) { W = w; H = hh; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); canvas.style.height = `${H}px`;
      const total = W < 560 ? 420 : W < 1000 ? 620 : 820; if (neurons.length !== total) { neurons = buildNeurons(total); edges = synapses(neurons); screen.x = new Float32Array(total); screen.y = new Float32Array(total); screen.d = new Float32Array(total); } }
    return true;
  }
  function project(p: P3, yaw: number, pitch: number): [number, number, number, number] {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const x1 = p.x * cy + p.z * sy, z1 = -p.x * sy + p.z * cy; const y2 = p.y * cp - z1 * sp, z2 = p.y * sp + z1 * cp;
    const f = 3.4 / (3.4 + z2); const s = Math.min(W / 2.55, H / 2.2);
    return [W / 2 + x1 * s * f, H * 0.45 + y2 * s * f, f, z2];
  }
  function draw(t: number): void {
    if (ctx === undefined) { try { ctx = canvas.getContext("2d"); } catch { ctx = null; } if (ctx) readColors(); }
    if (!ctx || !model || !size()) return;
    const g = ctx; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    pointer.x += (pointer.tx - pointer.x) * 0.06; pointer.y += (pointer.ty - pointer.y) * 0.06;
    const sec = t / 1000; const yaw = (still ? 0.32 : 0.36 * Math.sin(sec * (2 * Math.PI) / 30) + 0.1) + pointer.x * 0.25; const pitch = 0.16 + pointer.y * 0.12;
    const f = focus(); const dim = (k: RegionKey) => (f && f !== k ? 0.4 : 1);
    for (let i = 0; i < neurons.length; i++) { const [x, y, , z] = project(neurons[i]!, yaw, pitch); screen.x[i] = x; screen.y[i] = y; screen.d[i] = Math.max(0.25, Math.min(1, 0.75 - z * 0.45)); }
    const col = (k: RegionKey) => (regionOf(k)?.lit ? colors[TONE_VAR[k]]! : colors["--grey"]!);
    // synapses
    g.lineWidth = 0.6; g.globalCompositeOperation = "source-over";
    for (const k of Object.keys(ANCHOR) as RegionKey[]) {
      const I = intensity(k); g.strokeStyle = col(k); g.globalAlpha = (I ? 0.08 + 0.2 * I : 0.06) * dim(k); g.beginPath();
      for (const [a, b] of edges) { if (neurons[a]!.r !== k) continue; g.moveTo(screen.x[a]!, screen.y[a]!); g.lineTo(screen.x[b]!, screen.y[b]!); }
      g.stroke();
    }
    // the ring: one faint closed curve threading the regions in loop order (decoration of order only, never a record)
    // the ring: a clearly visible closed curve threading the regions in loop order, each hop a gradient between its two stages'
    // colours, with a soft glow; chevrons along it show the direction (Collect -> ... -> Engines -> Collect). Decoration of ORDER only:
    // its brightness and motion never stand for a record (still under prefers-reduced-motion).
    { g.save(); g.lineWidth = 2.5; g.lineCap = "round"; g.lineJoin = "round"; g.shadowBlur = 8;
      for (let i = 0; i < RING.length; i++) {
        const a = RING[i]!, b = RING[(i + 1) % RING.length]!; const pts = ringSegments[i]!.map((p) => project(p, yaw, pitch));
        const [x0, y0] = pts[0]!, [x1, y1] = pts[pts.length - 1]!; const grad = g.createLinearGradient(x0, y0, x1, y1);
        grad.addColorStop(0, col(a)); grad.addColorStop(1, col(b));
        g.globalAlpha = 0.5 * Math.min(dim(a), dim(b)); g.strokeStyle = grad; g.shadowColor = col(a); g.beginPath(); pts.forEach(([x, y], j) => (j ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
      }
      g.shadowBlur = 0; g.lineWidth = 1.6;
      const shift = still ? 0.5 : (t / CHEVRON_MS) % 1; // static chevrons under reduced motion
      for (let i = 0; i < RING.length; i++) {
        const seg = ringSegments[i]!; const a = RING[i]!;
        for (let c = 0; c < CHEVRONS_PER_HOP; c++) {
          const u = (c + shift) / CHEVRONS_PER_HOP; const j = Math.min(seg.length - 2, Math.floor(u * (seg.length - 1)));
          const p = project(seg[j]!, yaw, pitch), q = project(seg[j + 1]!, yaw, pitch); const ang = Math.atan2(q[1] - p[1], q[0] - p[0]); const r = 4.5 * p[2];
          g.globalAlpha = 0.75 * dim(a); g.strokeStyle = col(a); g.beginPath();
          g.moveTo(p[0] - r * Math.cos(ang - 0.65), p[1] - r * Math.sin(ang - 0.65)); g.lineTo(p[0], p[1]); g.lineTo(p[0] - r * Math.cos(ang + 0.65), p[1] - r * Math.sin(ang + 0.65)); g.stroke();
        }
      }
      g.restore(); }
    // tracts (paths between regions): lit when anything ever moved on them, dashed when nothing has
    const pulsesNow = currentPulses();
    for (const tr of model.tracts) {
      const pts = paths.get(tr.key)!.map((p) => project(p, yaw, pitch)); const lit = tr.ever > 0;
      g.globalAlpha = (lit ? 0.38 : 0.2) * Math.min(dim(tr.from), dim(tr.to)); g.strokeStyle = lit ? col(tr.to) : colors["--grey"]!; g.lineWidth = lit ? 1.3 : 1; g.setLineDash(lit ? [] : [3, 6]);
      g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.setLineDash([]);
    }
    // neurons: brightness = the region's record count; the ambient shimmer is slow and faint (decoration only)
    g.globalCompositeOperation = "lighter";
    const order = Array.from(neurons.keys()).sort((a, b) => screen.d[a]! - screen.d[b]!);
    for (const i of order) {
      const n = neurons[i]!; const I = intensity(n.r); const d = screen.d[i]!; const shimmer = still ? 1 : SHIMMER(sec, n.phase);
      const a = (I ? 0.22 + 0.6 * I : 0.16) * d * shimmer * dim(n.r); const r = (I ? 4 + 5 * I : 3) * n.size * (0.6 + 0.5 * d);
      g.globalAlpha = a; g.drawImage(sprite(col(n.r)), screen.x[i]! - r, screen.y[i]! - r, r * 2, r * 2);
    }
    // real activity: flashes inside regions and sparks along tracts
    const flashes = currentFlashes(); const phaseT = mode === "replay" ? (now() - replayAt) % FRAME_MS : t;
    for (const [k, count] of Object.entries(flashes) as Array<[RegionKey, number]>) {
      if (!count) continue; const members = neurons.map((n, i) => (n.r === k ? i : -1)).filter((i) => i >= 0); if (!members.length) continue;
      const color = mode === "replay" && k === "challenge" ? colors["--red"]! : col(k);
      for (let j = 0; j < count; j++) {
        const i = members[(j * 97 + 13) % members.length]!; const p = still ? 0.35 : ((phaseT / FLASH_MS + j / count) % 1); const e = Math.max(0, 1 - p * 1.6);
        flashRipple(g, sprite, screen.x[i]!, screen.y[i]!, color, e, dim(k));
      }
    }
    const ORDER: TractKey[] = ["collect-lead", "engines-lead", "lead-challenge", "challenge-reproduction", "reproduction-adjudication", "adjudication-experience", "experience-lead", "experience-forge", "forge-proposals", "proposals-sentinel", "sentinel-engines", "engines-collect"];
    for (const tr of model.tracts) {
      const n = pulsesNow[tr.key] ?? 0; if (!n) continue; const pts = paths.get(tr.key)!; const color = col(tr.to);
      for (let j = 0; j < n; j++) {
        let u: number;
        if (still) u = (j + 0.5) / n;
        else if (mode === "replay") { const delay = ORDER.indexOf(tr.key) * 260 + (j / n) * 700; u = (phaseT - delay) / 1100; if (u < 0 || u > 1) continue; }
        else u = ((t / SPARK_CYCLE_MS) + j / n) % 1;
        sparkTrail(g, sprite, (uu) => { const q = project(pts[Math.min(pts.length - 1, Math.floor(uu * (pts.length - 1)))]!, yaw, pitch); return [q[0], q[1], q[2]]; }, u, color, still, Math.min(dim(tr.from), dim(tr.to)), ringHop(tr) >= 0 ? RING_SPARK : 1);
      }
    }
    // labels
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; const small = W < 560;
    for (const r of model.regions) {
      const [lx, ly, align] = LABEL_AT[r.key]; const [x, y] = project({ x: lx, y: ly, z: 0 }, still ? 0.32 : 0.1, 0.16);
      const xx = Math.max(8, Math.min(W - 8, x)); const yy = Math.max(14, Math.min(H - 20, y)); g.textAlign = align;
      g.font = `600 ${small ? 10 : 11.5}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`; g.globalAlpha = (r.lit ? 1 : 0.6) * (f && f !== r.key ? 0.45 : 1);
      const label = `${RING.indexOf(r.key) + 1} ${small && r.key === "sentinel" ? "SENTINEL" : r.name.toUpperCase()}`; // numbered in loop order; kept inside the picture, whatever its alignment
      const tw = g.measureText(label).width; const left = align === "left" ? xx : align === "right" ? xx - tw : xx - tw / 2; const xs = xx + Math.max(0, 8 - left) - Math.max(0, left + tw - (W - 8));
      g.fillStyle = r.lit ? colors[TONE_VAR[r.key]]! : colors["--muted"]!; g.shadowColor = "rgba(0,0,0,.85)"; g.shadowBlur = 6; g.fillText(label, xs, yy);
      g.font = `${small ? 10 : 12}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`; g.fillStyle = colors["--text"]!; g.fillText(shown(r), xs, yy + (small ? 13 : 15)); g.shadowBlur = 0;
    }
    g.globalAlpha = 1;
  }
  /** The number a region shows: today's record count live; during a replay its count as of that week, or "—" where no history exists. */
  function shown(r: HeroRegion): string {
    if (mode === "replay" && frameIdx !== null) { const v = frames[frameIdx]?.totals[r.key]; return v === undefined ? "—" : `${v} by then`; }
    return r.lit ? String(r.records) : "no records";
  }
  function syncChips(): void {
    if (!model) return;
    for (const c of chips.querySelectorAll<HTMLElement>(".bnh-chip")) {
      const r = model.regions.find((x) => x.key === c.dataset["region"]); const b = c.querySelector("b"); const sm = c.querySelector("small");
      if (r && b) { const f = mode === "replay" && frameIdx !== null ? frames[frameIdx] : undefined; const v = f ? f.totals[r.key] : r.records;
        b.replaceChildren(v === undefined ? "—" : num(v, f ? f.totalsSrc[r.key] ?? null : r.src)); }
      if (sm) sm.hidden = mode === "replay";
    }
  }
  const drawIfStill = () => { if (still || !running) draw(now()); };

  function loop(t: number): void {
    rafId = 0;
    if (el.isConnected) connectedOnce = true; else if (connectedOnce) { running = false; return; } // left the page: stop for good
    if (typeof document !== "undefined" && document.visibilityState === "hidden") { running = false; return; } // resumed by visibilitychange
    if (mode === "replay") { const idx = Math.floor((now() - replayAt) / FRAME_MS); if (idx >= frames.length) { stopReplay(); } else if (idx !== frameIdx) { frameIdx = idx; setStatus(); setCaption(); } }
    draw(t); rafId = raf(loop);
  }
  function start(): void { if (still || running) return; running = true; rafId = raf(loop); }
  if (typeof document !== "undefined") {
    const onVis = () => { if (connectedOnce && !el.isConnected) { document.removeEventListener("visibilitychange", onVis); return; } if (document.visibilityState === "visible") start(); };
    document.addEventListener("visibilitychange", onVis);
  }
  if (typeof ResizeObserver === "function") new ResizeObserver(() => drawIfStill()).observe(canvas);

  // ---- pointer: hover a region for its caption, tap to pin it
  const regionAt = (cx: number, cy: number): RegionKey | null => { let best = -1, bd = 30 * 30; for (let i = 0; i < neurons.length; i++) { const d = (screen.x[i]! - cx) ** 2 + (screen.y[i]! - cy) ** 2; if (d < bd) { bd = d; best = i; } } return best >= 0 ? neurons[best]!.r : null; };
  const local = (e: PointerEvent): [number, number] => { const r = canvas.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  canvas.addEventListener("pointermove", (e) => { const [x, y] = local(e); pointer.tx = W ? (x / W - 0.5) : 0; pointer.ty = H ? (y / H - 0.5) : 0; if (e.pointerType === "mouse") { const k = regionAt(x, y); if (k !== hover) { hover = k; setCaption(); drawIfStill(); } } });
  canvas.addEventListener("pointerleave", () => { pointer.tx = pointer.ty = 0; if (hover) { hover = null; setCaption(); drawIfStill(); } });
  canvas.addEventListener("click", (e) => { const [x, y] = local(e as PointerEvent); const k = regionAt(x, y); pinned = k && k !== pinned ? k : null; setCaption(); drawIfStill(); });

  // ---- replay
  function stepStill(run: number): void { if (mode !== "replay" || run !== replayRun) return; frameIdx = frameIdx === null ? 0 : frameIdx + 1; if (frameIdx >= frames.length) { stopReplay(); return; } setStatus(); setCaption(); draw(now()); later(() => stepStill(run), FRAME_MS); }
  function startReplay(): void {
    if (!brain || !frames.length) return;
    mode = "replay"; replayAt = now(); replayRun++; frameIdx = 0; pinned = null; hover = null; replayBtn.textContent = "■ Stop the replay"; el.classList.add("is-replay");
    setStatus(); setCaption();
    if (still) { frameIdx = null; stepStill(replayRun); } else start();
  }
  function stopReplay(): void { mode = "live"; frameIdx = null; replayRun++; replayBtn.textContent = "▶ Replay the last weeks"; el.classList.remove("is-replay"); setStatus(); setCaption(); drawIfStill(); }
  replayBtn.addEventListener("click", () => (mode === "replay" ? stopReplay() : startReplay()));

  function update(b: Brain, forge: Forge | null, selected: RegionKey | null, extra: HeroExtra = {}): void {
    brain = b; model = heroModel(b, forge, selected, extra); frames = replayFrames(b);
    paths = new Map(model.tracts.map((t) => [t.key, tractPath(t)]));
    replayBtn.disabled = frames.length === 0; replayBtn.title = frames.length ? `Plays ${plural(frames.length, "stored week")} of records, one week at a time` : "No weekly history is stored yet";
    // the tooltip names the count of stored weeks: the button carries its source (the walker checks title attributes, Grok 13 C edit 3)
    if (frames.length) replayBtn.setAttribute("data-src", srcText(derived(model.windowSrc, "count of replayed weeks (history, the last 12)")!)); else replayBtn.removeAttribute("data-src");
    if (!frames.length) replayBtn.textContent = "No weeks to replay yet";
    else if (mode !== "replay") replayBtn.textContent = "▶ Replay the last weeks";
    renderChips(); renderSteps(); setStatus(); setCaption();
    if (still) { later(() => draw(now()), 0); } else start();
  }
  return { el, update, startReplay, stopReplay,
    state: () => ({ running, still, mode, frame: frameIdx, frames: frames.length, tractPulses: currentPulses(), flashes: currentFlashes() }) };
}
