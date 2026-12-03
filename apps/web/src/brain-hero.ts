import { h } from "./dom.js";
import { plural } from "./format.js";
import type { Brain, Forge, StageKey } from "./view-brain.js";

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
 */
export type RegionKey = StageKey | "forge" | "engines";
export type TractKey = "engines-lead" | "lead-challenge" | "challenge-reproduction" | "reproduction-adjudication" | "adjudication-experience" | "experience-lead" | "forge-engines";
export interface HeroRegion { key: RegionKey; name: string; what: string; records: number; recent: number | null; lit: boolean; caption: string; href: string }
export interface HeroTract { key: TractKey; from: RegionKey; to: RegionKey; ever: number; fired: number | null; pulses: number; note: string }
export interface HeroModel { regions: HeroRegion[]; tracts: HeroTract[]; fired: number; windowHours: number; selected: RegionKey | null }
/** `totals`: a region's own count AS OF the end of that week, only where the stored history really holds one (leads stored by then, lessons
 * written by then); every other region shows "—" during a replay, never today's total. */
export interface ReplayFrame { week: string; label: string; text: string; tracts: Partial<Record<TractKey, number>>; flashes: Partial<Record<RegionKey, number>>; wrong: number; totals: Partial<Record<RegionKey, number>> }

export const LIVE_CAP = 6; // sparks drawn per path; the caption and chips always give the true count
export const REPLAY_CAP = 8;
export const FRAME_MS = 2400;
const cap = (n: number, c: number): number => Math.max(0, Math.min(c, Math.floor(n)));

const NAME: Record<RegionKey, [string, string]> = {
  lead: ["Leads", "possible bugs the engines raised"],
  challenge: ["Checks", "automatic checks that try to prove a lead wrong"],
  reproduction: ["Tests", "leads re-run as real exploit tests in Foundry"],
  adjudication: ["Your verdicts", "a person's verdict on a lead"],
  experience: ["Lessons", "records kept from outcomes, to learn from"],
  forge: ["Forge", "where the Brain studies its mistakes and builds better engines"],
  engines: ["Engines", "the analysis engines and agents that feed it leads"],
};
const UNIT: Record<StageKey, string> = { lead: "lead", challenge: "check", reproduction: "test result", adjudication: "verdict", experience: "record" };

/** What the picture shows, from the records only. Pure, so the honesty rules can be tested without a canvas. */
export function heroModel(b: Brain, forge: Forge | null, selected: RegionKey | null = null): HeroModel {
  const st = (k: StageKey) => b.stages.find((x) => x.key === k)!;
  const win = b.window_hours;
  const regions: HeroRegion[] = b.stages.map((s) => {
    const [name, what] = NAME[s.key];
    const recent = s.fired_24h > 0 ? `, ${s.fired_24h} in the last ${win} h` : `, none in the last ${win} h`;
    const caption = s.records > 0 ? `${s.title} · ${what}: ${plural(s.records, UNIT[s.key])} stored${recent}.` : `${s.title} · ${what}: nothing recorded yet.`;
    return { key: s.key, name, what, records: s.records, recent: s.fired_24h, lit: s.records > 0, caption, href: `#/brain/${s.key}` };
  });
  const lessons = forge?.learning.lessons_recorded ?? 0; const building = forge?.candidates.length ?? 0;
  regions.push({ key: "forge", name: NAME.forge[0], what: NAME.forge[1], records: lessons, recent: null, lit: lessons + building > 0, href: "",
    caption: forge ? `Forge · ${NAME.forge[1]}: ${plural(lessons, "lesson")}, ${plural(building, "engine")} in progress (see “How it's getting better”). Its records carry no time, so it never sparks.` : "Forge · not available from this release." });
  const sources = b.sources.length;
  regions.push({ key: "engines", name: NAME.engines[0], what: NAME.engines[1], records: sources, recent: null, lit: sources > 0, href: "#/engines",
    caption: sources ? `Engines · ${sources} ${sources === 1 ? "engine or agent" : "engines or agents"} produced the stored leads; ${st("lead").fired_24h} leads came in the last ${win} h.` : "Engines · no engine has produced a stored lead yet." });
  const tract = (key: TractKey, from: RegionKey, to: RegionKey, ever: number, fired: number | null, note: string): HeroTract => ({ key, from, to, ever, fired, pulses: fired === null ? 0 : cap(fired, LIVE_CAP), note });
  const tracts: HeroTract[] = [
    tract("engines-lead", "engines", "lead", st("lead").records, st("lead").fired_24h, "engines write leads"),
    ...b.flow.map((f) => tract(`${f.from}-${f.to}` as TractKey, f.from, f.to, f.ever, f.fired_24h, f.note ?? "")),
    tract("forge-engines", "forge", "engines", building, null, "the Forge builds engines; its records carry no time"),
  ];
  return { regions, tracts, fired: b.stages.reduce((a, s) => a + s.fired_24h, 0), windowHours: win, selected };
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
  const rows = b.history.slice(-weeks); const gen = new Date(b.generated_at).getTime(); const skipped = b.history.length - rows.length;
  return rows.map((w, i) => {
    const start = new Date(`${w.week}T00:00:00Z`).getTime(); const end = start + 7 * 86_400_000;
    const covered = !Number.isNaN(start) && start >= gen - 29 * 86_400_000;
    const challenged = covered ? b.progress.filter((p) => { const t = new Date(`${p.day}T00:00:00Z`).getTime(); return t >= start && t < end; }).reduce((a, p) => a + p.challenged, 0) : null;
    const prevLessons = i > 0 ? rows[i - 1]!.cumulative_lessons : b.history[b.history.length - rows.length - 1]?.cumulative_lessons ?? 0;
    const lessons = Math.max(0, w.cumulative_lessons - prevLessons);
    const tracts: Partial<Record<TractKey, number>> = { "engines-lead": w.leads, "challenge-reproduction": w.verified, "reproduction-adjudication": w.adjudicated, "adjudication-experience": lessons };
    if (challenged !== null) tracts["lead-challenge"] = challenged;
    const text = `Week of ${weekLabel(w.week)}: ${plural(w.leads, "lead")} raised${challenged !== null ? `, ${challenged} checked` : ""}. Of them, so far: ${w.wrong} proved wrong, ${w.verified} verified, ${w.adjudicated} judged by a person. ${plural(lessons, "lesson")} written.`;
    const leadsByThen = b.history.slice(0, skipped + i + 1).reduce((a, x) => a + x.leads, 0);
    return { week: w.week, label: `Week of ${weekLabel(w.week)}`, text, tracts, flashes: { lead: w.leads, experience: lessons }, wrong: w.wrong, totals: { lead: leadsByThen, experience: w.cumulative_lessons } };
  });
}

// ---- geometry: a brain seen from the side (front to the left), x right, y down, z across the hemispheres
interface P3 { x: number; y: number; z: number }
interface Neuron extends P3 { r: RegionKey; phase: number; size: number }
const ANCHOR: Record<RegionKey, P3> = {
  lead: { x: -0.74, y: -0.04, z: 0 }, challenge: { x: -0.3, y: -0.52, z: 0 }, reproduction: { x: 0.34, y: -0.5, z: 0 }, adjudication: { x: 0.8, y: -0.02, z: 0 },
  experience: { x: -0.04, y: 0.3, z: 0 }, forge: { x: 0.62, y: 0.43, z: 0 }, engines: { x: 0.37, y: 0.9, z: 0 } };
const LABEL_AT: Record<RegionKey, [number, number, CanvasTextAlign]> = { lead: [-1.02, -0.36, "left"], challenge: [-0.42, -0.84, "center"], reproduction: [0.42, -0.84, "center"], adjudication: [1.02, -0.36, "right"],
  experience: [-0.5, 0.62, "center"], forge: [1.02, 0.5, "right"], engines: [0.62, 1.02, "left"] };
const STAGES: StageKey[] = ["lead", "challenge", "reproduction", "adjudication", "experience"];

function rng(seed: number): () => number { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function cerebrum(x: number, y: number, z: number): number { // < 1 inside; the value says how deep
  if (Math.abs(z) < 0.05 || y > 0.56 || (x > 0.34 && y > 0.24)) return 9;
  const main = x * x + ((y + 0.05) / 0.68) ** 2 + (z / 0.8) ** 2;
  const temporal = ((x + 0.08) / 0.62) ** 2 + ((y - 0.3) / 0.3) ** 2 + (z / 0.72) ** 2;
  return Math.min(main, temporal);
}
export function buildNeurons(total: number, seed = 7): Neuron[] {
  const r = rng(seed); const out: Neuron[] = [];
  const add = (p: P3, reg: RegionKey) => out.push({ ...p, r: reg, phase: r() * Math.PI * 2, size: 0.7 + r() * 0.9 });
  const nCortex = Math.round(total * 0.78), nCb = Math.round(total * 0.12), nStem = total - nCortex - nCb;
  let guard = 0;
  while (out.length < nCortex && guard++ < total * 400) {
    const p = { x: r() * 2.1 - 1.05, y: r() * 1.5 - 0.8, z: r() * 1.7 - 0.85 }; const d = cerebrum(p.x, p.y, p.z);
    if (d > 1 || (d < 0.6 && r() > 0.22)) continue; // mostly cortex, some depth
    let best: StageKey = "lead", bd = Infinity;
    for (const k of STAGES) { const a = ANCHOR[k]; const dd = (p.x - a.x) ** 2 + (p.y - a.y) ** 2; if (dd < bd) { bd = dd; best = k; } }
    add(p, best);
  }
  guard = 0; const cbStart = out.length;
  while (out.length - cbStart < nCb && guard++ < total * 400) {
    const p = { x: 0.62 + (r() * 2 - 1) * 0.34, y: 0.42 + (r() * 2 - 1) * 0.21, z: (r() * 2 - 1) * 0.6 };
    if (((p.x - 0.62) / 0.34) ** 2 + ((p.y - 0.42) / 0.21) ** 2 + (p.z / 0.6) ** 2 <= 1 && p.y > 0.27) add(p, "forge");
  }
  for (let i = 0; i < nStem; i++) { const s = r(); const a = r() * Math.PI * 2, rad = 0.11 * Math.sqrt(r()); add({ x: 0.26 + 0.14 * s + rad * Math.cos(a), y: 0.38 + 0.64 * s, z: rad * Math.sin(a) }, "engines"); }
  return out;
}
function synapses(ns: Neuron[], k = 2): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  ns.forEach((a, i) => {
    const near: Array<[number, number]> = [];
    ns.forEach((b, j) => { if (i === j || a.r !== b.r) return; const d = (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2; if (near.length < k || d < near[near.length - 1]![1]) { near.push([j, d]); near.sort((p, q) => p[1] - q[1]); if (near.length > k) near.pop(); } });
    for (const [j] of near) out.push([i, j]);
  });
  return out;
}
const BEND: Partial<Record<TractKey, P3>> = { "engines-lead": { x: -0.55, y: 0.85, z: 0 }, "experience-lead": { x: -0.5, y: 0.25, z: 0 }, "forge-engines": { x: 0.62, y: 0.78, z: 0 } };
function tractPath(t: HeroTract, steps = 48): P3[] {
  const a = ANCHOR[t.from], b = ANCHOR[t.to]; const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: 0 };
  const len = Math.hypot(m.x, m.y + 0.05) || 1; const c = BEND[t.key] ?? { x: m.x + (m.x / len) * 0.28, y: m.y + ((m.y + 0.05) / len) * 0.28, z: 0 };
  const out: P3[] = [];
  for (let i = 0; i <= steps; i++) { const u = i / steps, v = 1 - u; out.push({ x: v * v * a.x + 2 * u * v * c.x + u * u * b.x, y: v * v * a.y + 2 * u * v * c.y + u * u * b.y, z: 0.0 }); }
  return out;
}

export interface BrainHeroOptions { reducedMotion?: boolean; raf?: (cb: (t: number) => void) => number; caf?: (id: number) => void; now?: () => number; timeout?: (cb: () => void, ms: number) => unknown }
export interface BrainHero { el: HTMLElement; update(b: Brain, forge: Forge | null, selected: RegionKey | null): void; startReplay(): void; stopReplay(): void;
  state(): { running: boolean; still: boolean; mode: "live" | "replay"; frame: number | null; frames: number; tractPulses: Partial<Record<TractKey, number>>; flashes: Partial<Record<RegionKey, number>> } }

function rgba(color: string, a: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color.trim()) ?? /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(color.trim());
  if (!m) return `rgba(122,140,200,${a})`;
  const v = (x: string) => parseInt(x.length === 1 ? x + x : x, 16);
  return `rgba(${v(m[1]!)},${v(m[2]!)},${v(m[3]!)},${a})`;
}
const prefersReduced = (): boolean => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const FALLBACK: Record<string, string> = { "--cyan": "#3ad6f0", "--violet": "#9a88ff", "--green": "#3be38a", "--amber": "#ffad3a", "--red": "#ff3f8e", "--grey": "#5d6a9c", "--text": "#d6e6ff", "--bn-forge": "#ff8a3a", "--bn-engines": "#8fa6ff", "--muted": "#7484bb" };
const TONE_VAR: Record<RegionKey, string> = { lead: "--cyan", challenge: "--violet", reproduction: "--green", adjudication: "--amber", experience: "--red", forge: "--bn-forge", engines: "--bn-engines" };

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
  const el = h("section", { class: `bnh${still ? " is-still" : ""}`, "aria-label": "The living brain" },
    h("div", { class: "bnh-stage" }, canvas, status, date), h("div", { class: "bnh-bar" }, caption, replayBtn), chips);

  let model: HeroModel | null = null; let brain: Brain | null = null; let frames: ReplayFrame[] = [];
  let hover: RegionKey | null = null; let pinned: RegionKey | null = null;
  let mode: "live" | "replay" = "live"; let replayAt = 0; let frameIdx: number | null = null; let replayRun = 0;
  let rafId = 0; let running = false; let connectedOnce = false; let ctx: CanvasRenderingContext2D | null | undefined;
  let neurons: Neuron[] = []; let edges: Array<[number, number]> = []; let paths: Map<TractKey, P3[]> = new Map();
  let W = 0, H = 0, dpr = 1; const screen = { x: new Float32Array(0), y: new Float32Array(0), d: new Float32Array(0) };
  let colors: Record<string, string> = { ...FALLBACK }; const sprites = new Map<string, HTMLCanvasElement>();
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
    if (mode === "replay" && frameIdx !== null && frames[frameIdx]) caption.append(frames[frameIdx]!.text, " Each bright spark is one of those records; the faint flicker and the slow sway are only decoration.");
    else if (r) caption.append(r.caption, r.href ? " " : "", r.href ? h("a", { class: "link", href: r.href }, r.key === "engines" ? "Sentinel ▸" : "Its records ▸") : "");
    else caption.append(model.fired
      ? `Each bright spark is a record written in the last ${model.windowHours} hours (${model.fired} in all). The faint flicker and the slow sway are only decoration. Dark areas have no records yet.`
      : `Quiet: nothing was written in the last ${model.windowHours} hours, so no bright spark moves. The faint flicker is only decoration. Replay the last weeks to see stored activity.`);
    for (const c of chips.querySelectorAll<HTMLElement>(".bnh-chip")) c.classList.toggle("is-focus", c.dataset["region"] === f);
  }
  function setStatus(): void {
    if (!model) return;
    status.textContent = mode === "replay" ? `REPLAY · ${frameIdx === null ? "" : `${frameIdx + 1} / ${frames.length}`}` : model.fired ? `LIVE · ${plural(model.fired, "record")} in the last ${model.windowHours} h` : `LIVE · quiet for ${model.windowHours} h`;
    status.className = `bnh-status${model.fired && mode === "live" ? " is-firing" : ""}`;
    syncChips(); date.hidden = mode !== "replay" || frameIdx === null; date.textContent = mode === "replay" && frameIdx !== null ? frames[frameIdx]?.label ?? "" : "";
    canvas.setAttribute("aria-label", mode === "replay" ? `Replay: ${frames[frameIdx ?? 0]?.text ?? ""}` : `The Brain: ${model.regions.map((r) => `${r.name} ${r.records}`).join(", ")}. ${model.fired} records in the last ${model.windowHours} hours.`);
  }
  function renderChips(): void {
    if (!model) return;
    chips.replaceChildren(...model.regions.map((r) => h("button", { type: "button", class: `bnh-chip ${r.lit ? "is-lit" : "is-dark"}`, "data-region": r.key, "data-records": r.records,
      "data-pulses": model!.tracts.filter((t) => t.to === r.key).reduce((a, t) => a + t.pulses, 0), style: `--tone: var(${TONE_VAR[r.key]})`,
      onclick: () => { pinned = pinned === r.key ? null : r.key; setCaption(); drawIfStill(); } },
      h("span", { class: "bnh-dot", "aria-hidden": "true" }), h("span", {}, r.name), h("b", {}, String(r.records)), r.recent ? h("small", {}, `+${r.recent}`) : null)));
  }

  // ---- drawing
  function readColors(): void {
    try { const cs = getComputedStyle(el); for (const k of Object.keys(FALLBACK)) { const v = cs.getPropertyValue(k).trim(); if (v) colors[k] = v; } } catch { /* keep fallbacks */ }
    sprites.clear();
  }
  function sprite(color: string): HTMLCanvasElement {
    let s = sprites.get(color); if (s) return s;
    s = document.createElement("canvas"); s.width = s.height = 64; const g = s.getContext("2d");
    if (g) { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.14, rgba(color, 0.95)); gr.addColorStop(0.42, rgba(color, 0.28)); gr.addColorStop(1, rgba(color, 0));
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
    sprites.set(color, s); return s;
  }
  function size(): boolean {
    const w = Math.round(canvas.clientWidth || el.clientWidth || 0); if (!w) return false;
    const hh = Math.round(Math.max(300, Math.min(600, w < 560 ? w * 0.92 : w * 0.5)));
    dpr = Math.min(2, typeof devicePixelRatio === "number" ? devicePixelRatio : 1);
    if (w !== W || hh !== H) { W = w; H = hh; canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); canvas.style.height = `${H}px`;
      const total = W < 560 ? 420 : W < 1000 ? 620 : 820; if (neurons.length !== total) { neurons = buildNeurons(total); edges = synapses(neurons); screen.x = new Float32Array(total); screen.y = new Float32Array(total); screen.d = new Float32Array(total); } }
    return true;
  }
  function project(p: P3, yaw: number, pitch: number): [number, number, number, number] {
    const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const x1 = p.x * cy + p.z * sy, z1 = -p.x * sy + p.z * cy; const y2 = p.y * cp - z1 * sp, z2 = p.y * sp + z1 * cp;
    const f = 3.4 / (3.4 + z2); const s = Math.min(W / 2.55, H / 2.2);
    return [W / 2 + x1 * s * f, H * 0.47 + y2 * s * f, f, z2];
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
      const n = neurons[i]!; const I = intensity(n.r); const d = screen.d[i]!; const shimmer = still ? 1 : 0.88 + 0.12 * Math.sin(sec * 0.5 + n.phase);
      const a = (I ? 0.22 + 0.6 * I : 0.16) * d * shimmer * dim(n.r); const r = (I ? 4 + 5 * I : 3) * n.size * (0.6 + 0.5 * d);
      g.globalAlpha = a; g.drawImage(sprite(col(n.r)), screen.x[i]! - r, screen.y[i]! - r, r * 2, r * 2);
    }
    // real activity: flashes inside regions and sparks along tracts
    const flashes = currentFlashes(); const phaseT = mode === "replay" ? (now() - replayAt) % FRAME_MS : t;
    for (const [k, count] of Object.entries(flashes) as Array<[RegionKey, number]>) {
      if (!count) continue; const members = neurons.map((n, i) => (n.r === k ? i : -1)).filter((i) => i >= 0); if (!members.length) continue;
      const color = mode === "replay" && k === "challenge" ? colors["--red"]! : col(k);
      for (let j = 0; j < count; j++) {
        const i = members[(j * 97 + 13) % members.length]!; const p = still ? 0.35 : ((phaseT / 1800 + j / count) % 1); const e = Math.max(0, 1 - p * 1.6);
        if (e <= 0) continue; g.globalAlpha = e * dim(k); const r = 16 + 10 * (1 - e); g.drawImage(sprite(color), screen.x[i]! - r, screen.y[i]! - r, r * 2, r * 2);
        g.globalCompositeOperation = "source-over"; g.globalAlpha = 0.6 * e * dim(k); g.strokeStyle = color; g.lineWidth = 1; g.beginPath(); g.arc(screen.x[i]!, screen.y[i]!, 4 + 18 * (1 - e), 0, Math.PI * 2); g.stroke(); g.globalCompositeOperation = "lighter";
      }
    }
    const ORDER: TractKey[] = ["engines-lead", "lead-challenge", "challenge-reproduction", "reproduction-adjudication", "adjudication-experience", "experience-lead", "forge-engines"];
    for (const tr of model.tracts) {
      const n = pulsesNow[tr.key] ?? 0; if (!n) continue; const pts = paths.get(tr.key)!; const color = col(tr.to);
      for (let j = 0; j < n; j++) {
        let u: number;
        if (still) u = (j + 0.5) / n;
        else if (mode === "replay") { const delay = ORDER.indexOf(tr.key) * 260 + (j / n) * 700; u = (phaseT - delay) / 1100; if (u < 0 || u > 1) continue; }
        else u = ((t / 2600) + j / n) % 1;
        for (let k = still ? 0 : 7; k >= 0; k--) {
          const uu = u - k * 0.018; if (uu < 0) continue; const idx = Math.min(pts.length - 1, Math.floor(uu * (pts.length - 1)));
          const [x, y, s] = project(pts[idx]!, yaw, pitch); const head = k === 0; const r = (head ? 13 : 7 - k * 0.6) * s;
          g.globalAlpha = (head ? 1 : 0.5 * (1 - k / 8)) * Math.min(dim(tr.from), dim(tr.to)); g.drawImage(sprite(head ? "#ffffff" : color), x - r, y - r, r * 2, r * 2);
          if (head) { g.globalAlpha *= 0.9; g.drawImage(sprite(color), x - r * 1.8, y - r * 1.8, r * 3.6, r * 3.6); }
        }
      }
    }
    // labels
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; const small = W < 560;
    for (const r of model.regions) {
      const [lx, ly, align] = LABEL_AT[r.key]; const [x, y] = project({ x: lx, y: ly, z: 0 }, still ? 0.32 : 0.1, 0.16);
      const xx = Math.max(8, Math.min(W - 8, x)); const yy = Math.max(14, Math.min(H - 20, y)); g.textAlign = align;
      g.font = `600 ${small ? 10 : 11.5}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`; g.globalAlpha = (r.lit ? 1 : 0.6) * (f && f !== r.key ? 0.45 : 1);
      g.fillStyle = r.lit ? colors[TONE_VAR[r.key]]! : colors["--muted"]!; g.shadowColor = "rgba(0,0,0,.85)"; g.shadowBlur = 6; g.fillText(r.name.toUpperCase(), xx, yy);
      g.font = `${small ? 10 : 12}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`; g.fillStyle = colors["--text"]!; g.fillText(shown(r), xx, yy + (small ? 13 : 15)); g.shadowBlur = 0;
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
      if (r && b) b.textContent = mode === "replay" && frameIdx !== null ? (frames[frameIdx]?.totals[r.key] ?? "—").toString() : String(r.records);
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

  function update(b: Brain, forge: Forge | null, selected: RegionKey | null): void {
    brain = b; model = heroModel(b, forge, selected); frames = replayFrames(b);
    paths = new Map(model.tracts.map((t) => [t.key, tractPath(t)]));
    replayBtn.disabled = frames.length === 0; replayBtn.title = frames.length ? `Plays ${plural(frames.length, "stored week")} of records, one week at a time` : "No weekly history is stored yet";
    if (!frames.length) replayBtn.textContent = "No weeks to replay yet";
    else if (mode !== "replay") replayBtn.textContent = "▶ Replay the last weeks";
    renderChips(); setStatus(); setCaption();
    if (still) { later(() => draw(now()), 0); } else start();
  }
  return { el, update, startReplay, stopReplay,
    state: () => ({ running, still, mode, frame: frameIdx, frames: frames.length, tractPulses: currentPulses(), flashes: currentFlashes() }) };
}
