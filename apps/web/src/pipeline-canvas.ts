import { h } from "./dom.js";
import { FALLBACK, FLASH_MS, rgba, SHIMMER, SPARK_CYCLE_MS, SWAY_S, flashRipple, prefersReduced, readPalette, rng, sparkTrail, spriteCache, synapses, type Grouped, type P3 } from "./neuron-kit.js";

/**
 * The pipeline picture, drawn the way the Brain page draws its neurons (same neuron-kit: palette, glowing sprites, synapse lines,
 * comet sparks, firing ripples, slow sway, 30 s sway period, 2.6 s spark loop, pause when the tab is hidden, still when the visitor
 * prefers reduced motion). Each step is a small cluster of neurons around a numbered core; the links between them are curved paths.
 *
 * It is honest by construction, in the same way as the Brain:
 *   - a cluster's brightness comes from the step's real status (`glow`, decided in pipeline.ts from stored records); a step that is not wired in,
 *     not built or unreadable is grey, dashed and does not flicker;
 *   - it only FIRES (ripples) when a record says the step is running right now;
 *   - bright sparks travel only along a connected link that touches a running step;
 *   - the only other motion is a faint, slow guide: one dim trace that walks the steps in order and loops back to the start. It stops and
 *     fades out at the first link that is not connected, so it shows where the chain breaks. The caption says it is only a guide;
 *   - under prefers-reduced-motion nothing moves (one still picture, arrowheads show the direction).
 * This module knows nothing about bounties or engines: pipeline.ts turns the records into a `Scene`.
 */
export interface SceneEngine { id: string; abbr: string; glow: number; fire: boolean; dashed: boolean; tone: string; title: string }
export interface SceneNode { id: string; step: number; name: string; label: string; status: string; tone: string; glow: number; fire: boolean; dashed: boolean; aria: string; title: string; engines?: SceneEngine[] | undefined }
export interface SceneLink { from: string; to: string; live: boolean; flowing: boolean; back: boolean; note: string }
export interface Scene { nodes: SceneNode[]; links: SceneLink[]; pts: Array<{ x: number; y: number }>; w: number; h: number; cols: number }
export interface CanvasOpts { selected?: string | null; onSelect?: (id: string) => void; reducedMotion?: boolean; raf?: (cb: (t: number) => void) => number; now?: () => number }
export interface PipelineCanvas {
  el: HTMLElement;
  state(): { running: boolean; still: boolean; sparks: Record<string, number>; firing: string[]; lit: string[]; dormant: string[]; guideStopsAt: string | null };
}

export const LINK_MS = 1500; // the guide spends this long on each link
export const GUIDE_PAUSE_MS = 2200;
const BASE_R = 46, ENG_R = 12;

/** Which links the guide trace may cross: from the first link, up to (not including) the first one that is not connected. */
export function guideLinks(links: SceneLink[]): { crossing: number; stopsAt: number | null } {
  const i = links.findIndex((l) => !l.live);
  return i < 0 ? { crossing: links.length, stopsAt: null } : { crossing: i, stopsAt: i };
}

interface Group { key: string; node: number; cx: number; cy: number; R: number; n: number; glow: number; fire: boolean; dashed: boolean; tone: string; eng: boolean; z: number }
interface Neuron extends Grouped { phase: number; size: number; g: number; star: string; anchor: boolean; tw: number }

/** The starfield palette: mostly cool white and pale blue-silver, a few warm and violet stars. Status is never told by these hues. */
const STARS = ["#eef3ff", "#dfe8ff", "#cfdcf7", "#c3d2f2", "#e8ecf6", "#d8e2ff", "#fff1dc", "#e4dcff"];
const STAR_W = [22, 20, 16, 12, 12, 10, 5, 3];
const DORMANT_STAR = "#666d88"; const LINK_LIT = "#c9d6f2";
/** A faint tint per status tone, for the halo, ripple, ring and status line only (the label's words say the status). */
const TINT: Record<string, string> = { "--cyan": "#bfe6ff", "--green": "#c6f0de", "--amber": "#f6dfb8", "--violet": "#dad0ff", "--red": "#ffc4d8", "--grey": "#8a93b3" };
const tintOf = (tone: string): string => TINT[tone] ?? "#c9d6f2";

function bezier(a: P3, c: P3, b: P3, steps = 48): P3[] {
  const out: P3[] = [];
  for (let i = 0; i <= steps; i++) { const u = i / steps, v = 1 - u; out.push({ x: v * v * a.x + 2 * u * v * c.x + u * u * b.x, y: v * v * a.y + 2 * u * v * c.y + u * u * b.y, z: 0 }); }
  return out;
}

export function pipelineCanvas(scene: Scene, opts: CanvasOpts = {}): PipelineCanvas {
  const still = opts.reducedMotion ?? prefersReduced();
  const raf = opts.raf ?? ((cb) => (typeof requestAnimationFrame === "function" ? requestAnimationFrame(cb) : 0));
  const now = opts.now ?? (() => (typeof performance !== "undefined" ? performance.now() : Date.now()));
  const idx = new Map(scene.nodes.map((n, i) => [n.id, i] as const));
  const small = (): boolean => W < 560;

  const canvas = h("canvas", { class: "plc-canvas", "aria-hidden": "true" }) as HTMLCanvasElement;
  const hits = scene.nodes.map((n, i) => h("button", { type: "button", class: `pl-hit${opts.selected === n.id ? " is-selected" : ""}`, "data-stage": n.id, "data-status": n.status, "aria-label": n.aria, title: n.title,
    style: `left:${(scene.pts[i]!.x / scene.w * 100).toFixed(2)}%;top:${(scene.pts[i]!.y / scene.h * 100).toFixed(2)}%`,
    onclick: () => opts.onSelect?.(n.id), onpointerenter: () => { hover = n.id; drawIfStill(); }, onpointerleave: () => { if (hover === n.id) hover = null; drawIfStill(); },
    onfocus: () => { hover = n.id; drawIfStill(); }, onblur: () => { if (hover === n.id) hover = null; drawIfStill(); } }));
  const engHits = scene.nodes.flatMap((n, i) => (n.engines ?? []).map((e, k, all) => h("span", { class: "pl-eng-hit", role: "img", "data-engine": e.id, "data-glow": e.glow.toFixed(2), "aria-label": e.title, title: e.title,
    style: `left:${((scene.pts[i]!.x + (k - (all.length - 1) / 2) * engSpacing()) / scene.w * 100).toFixed(2)}%;top:${((scene.pts[i]!.y - 76) / scene.h * 100).toFixed(2)}%` })));
  const links = h("ul", { class: "pl-sr", "aria-label": "How the steps connect" }, ...scene.links.map((l) => h("li", { "data-link": `${l.from}->${l.to}`, "data-live": String(l.live), "data-flowing": String(l.flowing) },
    `${scene.nodes[idx.get(l.from)!]!.name} to ${scene.nodes[idx.get(l.to)!]!.name}: ${l.live ? "connected" : "not connected"}. ${l.note}`)));
  const fired = scene.links.filter((l) => l.flowing).length;
  const caption = h("p", { class: "plc-caption", "aria-live": "polite" }, fired
    ? `Bright sparks travel along ${fired === 1 ? "a link" : `${fired} links`} that touch a step running right now. The faint white trace is only a guide to the order of the steps; it stops where the chain is not connected. Glow shows how much a step has produced; grey and dashed means not wired in, not built or unreadable.`
    : `Quiet: no step is running, so no bright spark moves. The faint white trace is only a guide to the order of the steps (it ends at the first link that is not connected, then starts again). Glow shows how much a step has produced; grey and dashed means not wired in, not built or unreadable.`);
  const el = h("div", { class: `plc${still ? " is-still" : ""}`, role: "group", "aria-label": "The system from finding a bounty to the next task. Each step shows whether it is running, has produced output, or is not wired in." },
    h("div", { class: "plc-stage" }, canvas, ...hits, ...engHits, links), caption);

  function engSpacing(): number { return scene.cols === 4 ? 38 : 36; }

  // ---- geometry (scene units; z = depth inside a cluster)
  let hover: string | null = null; let W = 0, H = 0, dpr = 1, k = 1; let ctx: CanvasRenderingContext2D | null | undefined;
  let groups: Group[] = []; let neurons: Neuron[] = []; let edges: Array<[number, number]> = []; let screen = { x: new Float32Array(0), y: new Float32Array(0), d: new Float32Array(0) };
  let paths: Array<{ link: SceneLink; pts: P3[] }> = []; let engPaths: Array<{ node: number; eng: number; pts: P3[] }> = [];
  const colors: Record<string, string> = { ...FALLBACK }; const sprites = spriteCache(); const sprite = (c: string) => sprites.get(c);
  let pointer = { x: 0, y: 0, tx: 0, ty: 0 }; let rafId = 0; let running = false; let connectedOnce = false; let detached = 0;
  const cx0 = scene.w / 2, cy0 = scene.h / 2;
  const guide = guideLinks(scene.links);

  function buildGroups(): void {
    groups = []; const eps = engSpacing();
    scene.nodes.forEach((n, i) => {
      const p = scene.pts[i]!; groups.push({ key: n.id, node: i, cx: p.x, cy: p.y, R: BASE_R, n: 0, glow: n.glow, fire: n.fire, dashed: n.dashed, tone: n.tone, eng: false, z: 0 });
      (n.engines ?? []).forEach((e, kk, all) => groups.push({ key: `${n.id}:${e.id}`, node: i, cx: p.x + (kk - (all.length - 1) / 2) * eps, cy: p.y - 76, R: ENG_R, n: 0, glow: e.glow, fire: e.fire, dashed: e.dashed, tone: e.tone, eng: true, z: 0 }));
    });
    // link paths: curved like the Brain's tracts; the loop-back leaves the last step and bulges out to the left so it passes beside the others
    const gap = BASE_R + 6;
    paths = scene.links.map((l) => {
      const a = scene.pts[idx.get(l.from)!]!, b = scene.pts[idx.get(l.to)!]!;
      if (l.back) { const bulge = Math.max(90, Math.min(a.x, b.x) - 20); const s0 = { x: a.x, y: a.y > b.y ? a.y - gap : a.y + gap, z: 0 }; const e0 = { x: b.x, y: a.y > b.y ? b.y + gap : b.y - gap, z: 0 };
        return { link: l, pts: bezier(s0, { x: Math.min(a.x, b.x) - bulge, y: (a.y + b.y) / 2, z: 0 }, e0) }; }
      const dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy) || 1, ux = dx / d, uy = dy / d;
      const s0 = { x: a.x + ux * gap, y: a.y + uy * gap, z: 0 }, e0 = { x: b.x - ux * gap, y: b.y - uy * gap, z: 0 };
      return { link: l, pts: bezier(s0, { x: (s0.x + e0.x) / 2 - uy * 16, y: (s0.y + e0.y) / 2 + ux * 16, z: 0 }, e0) };
    });
    engPaths = []; scene.nodes.forEach((n, i) => (n.engines ?? []).forEach((_, kk, all) => { const g = groups.find((q) => q.key === `${n.id}:${n.engines![kk]!.id}`)!; const p = scene.pts[i]!;
      engPaths.push({ node: i, eng: kk, pts: bezier({ x: g.cx, y: g.cy + ENG_R, z: 0 }, { x: (g.cx + p.x) / 2, y: (g.cy + p.y) / 2 - 10, z: 0 }, { x: p.x, y: p.y - 22, z: 0 }, 24) }); void all; }));
  }
  buildGroups();

  function buildNeurons(): void {
    const r = rng(7); neurons = [];
    for (const g of groups) {
      const n = g.eng ? (small() ? 14 : 22) : small() ? 90 : 150; g.n = n; const anchors = g.eng ? 1 : 4;
      for (let j = 0; j < n; j++) {
        // a dense core thinning outwards (like a globular cluster), sizes from a power law so most stars are tiny and a few are bright
        const a = r() * Math.PI * 2, rad = g.eng ? 2 + (g.R + 2) * Math.pow(r(), 0.8) : 17 + (g.R + 8 - 17) * Math.pow(r(), 0.9); const zz = (r() * 2 - 1) * g.R * 0.8;
        let pick = r() * 100, ci = 0; while (ci < STARS.length - 1 && pick > STAR_W[ci]!) { pick -= STAR_W[ci]!; ci++; }
        const anchor = j < anchors;
        neurons.push({ x: g.cx + Math.cos(a) * rad, y: g.cy + Math.sin(a) * rad * 0.85, z: zz, r: g.key, phase: r() * Math.PI * 2, size: anchor ? 1.6 + r() * 0.5 : 0.35 + Math.pow(r(), 3) * 1.25, g: groups.indexOf(g), star: anchor ? "#f4f7ff" : STARS[ci]!, anchor, tw: r() });
      }
    }
    edges = synapses(neurons, 2).filter(([a, b]) => { const p = neurons[a]!, q = neurons[b]!; return (p.anchor || q.anchor || p.size > 0.8 || q.size > 0.8) && Math.hypot(p.x - q.x, p.y - q.y) < 26; }); // constellation lines: only between the brighter stars
    bgStars = []; const rb = rng(11); const nb = small() ? 160 : 340;
    for (let i = 0; i < nb; i++) { const u = rb(); const band = (rb() + rb() + rb()) / 3 - 0.5; bgStars.push({ x: u, y: 1 - u + band * 0.9 + (rb() - 0.5) * 0.25, s: 0.3 + Math.pow(rb(), 4) * 1.2, a: 0.15 + rb() * 0.35, ph: rb() * 6.28, tw: rb() < 0.18 }); }
    bgCache = null; screen = { x: new Float32Array(neurons.length), y: new Float32Array(neurons.length), d: new Float32Array(neurons.length) };
  }
  let builtFor = -1;
  let bgStars: Array<{ x: number; y: number; s: number; a: number; ph: number; tw: boolean }> = []; let bgCache: HTMLCanvasElement | null = null;
  /** The Milky Way: a soft diagonal haze and a field of tiny dim stars, painted once per size into an offscreen canvas. */
  function background(): HTMLCanvasElement | null {
    if (bgCache || typeof document === "undefined") return bgCache;
    const c = document.createElement("canvas"); const pad = 24; c.width = Math.round((W + pad * 2) * dpr); c.height = Math.round((H + pad * 2) * dpr); const b = c.getContext("2d"); if (!b) return null;
    b.setTransform(dpr, 0, 0, dpr, 0, 0); const BW = W + pad * 2, BH = H + pad * 2;
    const haze = (fx: number, fy: number, rad: number, color: string, a: number): void => { const gr = b.createRadialGradient(fx * BW, fy * BH, 0, fx * BW, fy * BH, rad); gr.addColorStop(0, rgba(color, a)); gr.addColorStop(1, rgba(color, 0)); b.fillStyle = gr; b.fillRect(0, 0, BW, BH); };
    const R0 = Math.max(BW, BH);
    for (let i = 0; i <= 8; i++) { const u = i / 8; haze(u, 1 - u + 0.04 * Math.sin(i * 1.7), R0 * (0.16 + 0.05 * Math.sin(i)), i % 3 === 1 ? "#8a7cff" : i % 4 === 2 ? "#ffcf9a" : "#7f9cff", 0.065); }
    haze(0.5, 0.5, R0 * 0.35, "#a9b8ff", 0.035);
    for (const st of bgStars) { if (st.tw) continue; b.globalAlpha = st.a; b.fillStyle = st.s > 1 ? "#f2f5ff" : "#c9d4f0"; b.beginPath(); b.arc(st.x * BW, st.y * BH, st.s, 0, Math.PI * 2); b.fill(); }
    bgCache = c; return c;
  }

  function size(): boolean {
    const w = Math.round(canvas.clientWidth || el.clientWidth || 0); if (!w) return false;
    dpr = Math.min(2, typeof devicePixelRatio === "number" ? devicePixelRatio : 1);
    if (w !== W) { bgCache = null; W = w; k = W / scene.w; H = Math.round(scene.h * k); canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr); canvas.style.height = `${H}px`; }
    const bucket = small() ? 1 : 2; if (bucket !== builtFor) { builtFor = bucket; buildNeurons(); }
    return true;
  }
  function project(p: P3, yaw: number, pitch: number): [number, number, number] {
    const X = p.x - cx0, Y = p.y - cy0; const c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
    const x1 = X * c + p.z * s, z1 = -X * s + p.z * c; const y2 = Y * cp - z1 * sp, z2 = Y * sp + z1 * cp; const f = 3.4 / (3.4 + z2 / 500);
    return [(cx0 + x1 * f) * k, (cy0 + y2 * f) * k, f];
  }

  const col = (g: Group): string => (g.glow > 0 ? tintOf(g.tone) : DORMANT_STAR); // tint: halo, ripple, ring only
  const lineCol = (g: Group): string => (g.glow > 0 ? LINK_LIT : DORMANT_STAR);
  const dimOf = (key: string): number => { const f = hover ?? null; return f && f !== key.split(":")[0] ? 0.5 : 1; };

  function draw(t: number): void {
    if (ctx === undefined) { try { ctx = canvas.getContext("2d"); } catch { ctx = null; } if (ctx) { readPalette(el, colors); sprites.clear(); } }
    if (!ctx || !size()) return;
    const g = ctx; g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    pointer.x += (pointer.tx - pointer.x) * 0.06; pointer.y += (pointer.ty - pointer.y) * 0.06;
    const sec = t / 1000; const yaw = (still ? 0 : 0.1 * Math.sin(sec * (2 * Math.PI) / SWAY_S)) + pointer.x * 0.1; const pitch = (still ? 0 : 0.04 * Math.sin(sec * (2 * Math.PI) / (SWAY_S * 0.7))) + pointer.y * 0.06;
    const bg = background(); if (bg) { g.globalAlpha = 1; g.drawImage(bg, -24 - yaw * 60 - pointer.x * 8, -24 - pitch * 60 - pointer.y * 8, W + 48, H + 48); }
    g.globalCompositeOperation = "lighter";
    for (const st of bgStars) { if (!st.tw) continue; const tw = still ? 0.6 : 0.5 + 0.5 * Math.sin(sec * 1.3 + st.ph); g.globalAlpha = st.a * tw * 0.9; const rr = 2 + st.s * 2.2; g.drawImage(sprite("#dfe8ff"), st.x * W - yaw * 50 - rr, st.y * H - rr, rr * 2, rr * 2); }
    g.globalCompositeOperation = "source-over";
    const sz = 0.8 + 0.2 * Math.min(1.2, k); // neuron sizes follow the picture's scale, a little less than linearly so they stay visible on a phone
    for (let i = 0; i < neurons.length; i++) { const n = neurons[i]!; const [x, y] = project(n, yaw, pitch); screen.x[i] = x; screen.y[i] = y; screen.d[i] = Math.max(0.35, Math.min(1, 0.8 - n.z / 50 * 0.35)); }
    // synapses inside each cluster (dashed where the step is dormant)
    g.lineWidth = 0.7; g.globalCompositeOperation = "source-over";
    g.lineWidth = 0.5; groups.forEach((gr, gi) => { g.strokeStyle = lineCol(gr); g.globalAlpha = (gr.glow ? 0.07 + 0.2 * gr.glow : 0.08) * dimOf(gr.key); g.setLineDash(gr.dashed ? [2, 4] : []); g.beginPath();
      for (const [a, b] of edges) { if (neurons[a]!.g !== gi) continue; g.moveTo(screen.x[a]!, screen.y[a]!); g.lineTo(screen.x[b]!, screen.y[b]!); } g.stroke(); });
    g.setLineDash([]);
    // links: solid and lit when connected, dashed grey when not; the engine satellites hang off their step the same way
    const colorOf = (key: string): Group => groups.find((q) => q.key === key)!;
    for (const { link, pts } of paths) {
      const to = colorOf(link.to), from = colorOf(link.from); const lit = link.live; const use = to.glow > 0 ? to : from; const proj = pts.map((p) => project(p, yaw, pitch));
      g.globalAlpha = (lit ? 0.55 : 0.34) * Math.min(dimOf(link.from), dimOf(link.to)); g.strokeStyle = lit ? LINK_LIT : DORMANT_STAR; void use; g.lineWidth = lit ? 1.7 : 1.2; g.setLineDash(lit ? [] : [4, 6]);
      g.beginPath(); proj.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.setLineDash([]);
      // an arrowhead part-way along, so the direction reads even when nothing moves
      const m = Math.floor(proj.length * 0.62); const [x, y] = proj[m]!; const [x0, y0] = proj[m - 2]!; const ang = Math.atan2(y - y0, x - x0); const L = 6 + 2 * k;
      g.beginPath(); g.moveTo(x - Math.cos(ang - 0.5) * L, y - Math.sin(ang - 0.5) * L); g.lineTo(x, y); g.lineTo(x - Math.cos(ang + 0.5) * L, y - Math.sin(ang + 0.5) * L); g.globalAlpha = (lit ? 0.9 : 0.5) * Math.min(dimOf(link.from), dimOf(link.to)); g.lineWidth = 1.5; g.stroke();
    }
    for (const ep of engPaths) { const gr = groups.find((q) => q.key === `${scene.nodes[ep.node]!.id}:${scene.nodes[ep.node]!.engines![ep.eng]!.id}`)!; const proj = ep.pts.map((p) => project(p, yaw, pitch));
      g.globalAlpha = (gr.glow ? 0.3 : 0.22) * dimOf(gr.key); g.strokeStyle = lineCol(gr); g.lineWidth = 1; g.setLineDash(gr.dashed ? [2, 4] : []); g.beginPath(); proj.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); g.setLineDash([]); }
    // neurons: brightness comes from the step's real status; the shimmer is slow and faint (decoration only), and dormant steps do not shimmer
    g.globalCompositeOperation = "lighter";
    const order = Array.from(neurons.keys()).sort((a, b) => screen.d[a]! - screen.d[b]!);
    for (const i of order) {
      // brightness and twinkle carry the status: brighter for more output, a quicker deeper twinkle when running, dormant stars dim and still
      const n = neurons[i]!; const gr = groups[n.g]!; const I = gr.glow; const d = screen.d[i]!;
      const tw = still || !I ? 1 : gr.fire ? 0.6 + 0.4 * Math.sin(sec * (2.2 + n.tw * 2.5) + n.phase) : SHIMMER(sec * (0.8 + n.tw * 1.6), n.phase) * (0.9 + 0.1 * Math.sin(sec * 0.9 + n.phase * 2));
      const a = Math.min(1, (I ? 0.22 + 0.72 * I : 0.14) * d * tw * dimOf(gr.key) * (n.anchor ? 1.3 : 1)); const r = (I ? 2.6 + 3.4 * I : 2.2) * n.size * (0.65 + 0.45 * d) * sz * (gr.eng ? 0.85 : 1);
      g.globalAlpha = a; g.drawImage(sprite(I ? n.star : DORMANT_STAR), screen.x[i]! - r, screen.y[i]! - r, r * 2, r * 2);
      if (n.anchor && I) { g.globalAlpha = a * 0.5; const L = r * 2.2; g.drawImage(sprite(tintOf(gr.tone)), screen.x[i]! - L, screen.y[i]! - L, L * 2, L * 2);
        g.globalCompositeOperation = "source-over"; g.strokeStyle = "#eef3ff"; g.lineWidth = 0.6; g.globalAlpha = a * 0.45; g.beginPath(); g.moveTo(screen.x[i]! - L * 1.3, screen.y[i]!); g.lineTo(screen.x[i]! + L * 1.3, screen.y[i]!); g.moveTo(screen.x[i]!, screen.y[i]! - L * 1.3); g.lineTo(screen.x[i]!, screen.y[i]! + L * 1.3); g.stroke(); g.globalCompositeOperation = "lighter"; }
    }
    // the guide: faint, slow, in pipeline order; arrives (and brightens a step that already glows), crosses live links, fizzles at the first link that is not connected
    const gcycle = (guide.crossing + (guide.stopsAt === null ? 0 : 1)) * LINK_MS + GUIDE_PAUSE_MS; const gt = still ? -1 : t % gcycle;
    const arrive = (nodeIdx: number, since: number): void => { const gr = groups.find((q) => q.node === nodeIdx && !q.eng)!; if (!gr.glow || since < 0 || since > 700) return;
      const [x, y] = project({ x: gr.cx, y: gr.cy, z: 0 }, yaw, pitch); const e = 1 - since / 700; g.globalAlpha = 0.5 * e * dimOf(gr.key); const r = (BASE_R + 6 * (1 - e)) * k; g.drawImage(sprite(col(gr)), x - r, y - r, r * 2, r * 2); };
    if (gt >= 0) {
      arrive(idx.get(scene.links[0]?.from ?? scene.nodes[0]!.id) ?? 0, gt);
      for (let i = 0; i < paths.length; i++) {
        const el0 = gt - i * LINK_MS; if (el0 < 0 || i > guide.crossing) continue; const { link, pts } = paths[i]!;
        if (el0 >= LINK_MS) { if (link.live) arrive(idx.get(link.to)!, el0 - LINK_MS); continue; } // already crossed: only the arrival glow is left
        const u = el0 / LINK_MS;
        if (link.live) sparkTrail(g, sprite, (uu) => project(pts[Math.min(pts.length - 1, Math.floor(uu * (pts.length - 1)))]!, yaw, pitch), u, "#cfe3ff", false, 1, 0.75, 0.8);
        else if (i === guide.stopsAt) { const fade = 1 - u; sparkTrail(g, sprite, (uu) => project(pts[Math.min(pts.length - 1, Math.floor(uu * 0.42 * (pts.length - 1)))]!, yaw, pitch), u * 0.9, "#8fa0d0", false, 1, 0.65 * (0.4 + 0.6 * fade), fade); }
      }
    }
    // real activity: a running step fires (ripples inside its cluster)
    const phaseT = t;
    groups.forEach((gr, gi) => {
      if (!gr.fire) return; const members: number[] = []; neurons.forEach((n, i) => { if (n.g === gi) members.push(i); }); if (!members.length) return; const count = gr.eng ? 2 : 3; const color = col(gr);
      for (let j = 0; j < count; j++) { const i = members[(j * 97 + 13) % members.length]!; const p = still ? 0.35 : ((phaseT / FLASH_MS + j / count) % 1); const e = Math.max(0, 1 - p * 1.6);
        flashRipple(g, sprite, screen.x[i]!, screen.y[i]!, color, e, dimOf(gr.key) * (gr.eng ? 0.6 : 0.7), gr.eng ? 0.4 : 0.75); }
    });
    // real activity: bright sparks along connected links that touch a running step (and from a running engine into its step)
    for (const { link, pts } of paths) {
      if (!link.flowing) continue; const to = colorOf(link.to), from = colorOf(link.from); const color = col(to.glow > 0 ? to : from); const n = 3;
      for (let j = 0; j < n; j++) { const u = still ? (j + 0.5) / n : ((t / SPARK_CYCLE_MS) + j / n) % 1;
        sparkTrail(g, sprite, (uu) => project(pts[Math.min(pts.length - 1, Math.floor(uu * (pts.length - 1)))]!, yaw, pitch), u, color, still, Math.min(dimOf(link.from), dimOf(link.to))); }
    }
    for (const ep of engPaths) { const e = scene.nodes[ep.node]!.engines![ep.eng]!; if (!e.fire) continue; const gr = groups.find((q) => q.key === `${scene.nodes[ep.node]!.id}:${e.id}`)!; const color = col(gr);
      for (let j = 0; j < 2; j++) { const u = still ? (j + 0.5) / 2 : ((t / SPARK_CYCLE_MS) + j / 2) % 1;
        sparkTrail(g, sprite, (uu) => project(ep.pts[Math.min(ep.pts.length - 1, Math.floor(uu * (ep.pts.length - 1)))]!, yaw, pitch), u, color, still, dimOf(gr.key), 0.7); } }
    // cores, numbers and labels
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1; const sm = small();
    scene.nodes.forEach((n, i) => {
      const gr = groups.find((q) => q.node === i && !q.eng)!; const c = tintOf(n.tone); const colr = gr.glow > 0 ? c : DORMANT_STAR; const dim = dimOf(gr.key);
      const [x, y] = project({ x: gr.cx, y: gr.cy, z: 0 }, yaw, pitch);
      g.globalCompositeOperation = "lighter"; g.globalAlpha = (gr.glow ? 0.18 + 0.4 * gr.glow : 0.05) * dim; const hr = 36 * k * (gr.fire && !still ? 1 + 0.08 * Math.sin(sec * (2 * Math.PI) / 1.8) : 1); g.drawImage(sprite(colr), x - hr, y - hr, hr * 2, hr * 2);
      g.globalCompositeOperation = "source-over"; g.globalAlpha = dim; const cr = 14 * Math.max(0.85, k); g.beginPath(); g.arc(x, y, cr, 0, Math.PI * 2); g.fillStyle = "#070c26"; g.fill();
      g.setLineDash(gr.dashed ? [3, 3] : []); g.strokeStyle = colr; g.lineWidth = gr.fire && !still ? 2.2 + 1.4 * (0.5 + 0.5 * Math.sin(sec * (2 * Math.PI) / 1.8)) : 2.2; g.shadowColor = colr; g.shadowBlur = gr.glow ? 10 * gr.glow : 0; g.stroke(); g.shadowBlur = 0; g.setLineDash([]);
      if (opts.selected === n.id) { g.strokeStyle = "#ffffff"; g.globalAlpha = 0.85 * dim; g.lineWidth = 1.5; g.beginPath(); g.arc(x, y, cr + 7, 0, Math.PI * 2); g.stroke(); }
      g.globalAlpha = dim; g.fillStyle = colors["--text"]!; g.font = `700 ${sm ? 12 : 13}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(String(n.step), x, y + 0.5);
      g.textBaseline = "alphabetic"; g.shadowColor = "rgba(0,0,0,.85)"; g.shadowBlur = 6; g.globalAlpha = (gr.glow ? 1 : 0.75) * dim;
      g.font = `600 ${sm ? 10.5 : 11.5}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`; g.fillStyle = gr.glow ? "#e6ecff" : colors["--muted"]!; void c; g.fillText(n.name.toUpperCase(), x, y + 62 * k + 4);
      g.font = `${sm ? 10 : 11}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`; g.fillStyle = gr.glow ? tintOf(n.tone) : colors["--muted"]!; g.fillText(n.label, x, y + 62 * k + 19); g.shadowBlur = 0;
      (n.engines ?? []).forEach((e) => { const eg = groups.find((q) => q.key === `${n.id}:${e.id}`)!; const [ex, ey] = project({ x: eg.cx, y: eg.cy, z: 0 }, yaw, pitch);
        g.globalAlpha = (eg.glow ? 1 : 0.7) * dimOf(eg.key); g.font = `600 ${sm ? 9 : 10}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`; g.fillStyle = eg.glow ? tintOf(e.tone) : colors["--muted"]!; g.shadowColor = "rgba(0,0,0,.85)"; g.shadowBlur = 5; g.fillText(e.abbr, ex, ey - ENG_R * k - 5); g.shadowBlur = 0; });
    });
    g.globalAlpha = 1;
  }
  const drawIfStill = (): void => { if (still || !running) draw(now()); };

  function loop(t: number): void {
    rafId = 0;
    if (el.isConnected) { connectedOnce = true; detached = 0; } else if (connectedOnce || ++detached > 90) { running = false; return; } // left the page (or never joined it): stop for good
    if (typeof document !== "undefined" && document.visibilityState === "hidden") { running = false; return; }
    draw(t); rafId = raf(loop);
  }
  function start(): void { if (still || running) return; running = true; rafId = raf(loop); }
  if (typeof document !== "undefined") {
    const onVis = (): void => { if (connectedOnce && !el.isConnected) { document.removeEventListener("visibilitychange", onVis); return; } if (document.visibilityState === "visible") start(); };
    document.addEventListener("visibilitychange", onVis);
  }
  if (typeof ResizeObserver === "function") new ResizeObserver(() => drawIfStill()).observe(canvas);
  el.addEventListener("pointermove", (e) => { const r = canvas.getBoundingClientRect(); pointer.tx = r.width ? ((e as PointerEvent).clientX - r.left) / r.width - 0.5 : 0; pointer.ty = r.height ? ((e as PointerEvent).clientY - r.top) / r.height - 0.5 : 0; });
  el.addEventListener("pointerleave", () => { pointer.tx = pointer.ty = 0; });
  if (still) setTimeout(() => draw(now()), 0); else start();

  return { el, state: () => ({ running, still,
    sparks: Object.fromEntries(scene.links.filter((l) => l.flowing).map((l) => [`${l.from}->${l.to}`, 3])),
    firing: scene.nodes.filter((n) => n.fire).map((n) => n.id), lit: scene.nodes.filter((n) => n.glow > 0).map((n) => n.id), dormant: scene.nodes.filter((n) => n.glow === 0).map((n) => n.id),
    guideStopsAt: guide.stopsAt === null ? null : `${scene.links[guide.stopsAt]!.from}->${scene.links[guide.stopsAt]!.to}` }) };
}
