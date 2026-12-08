import { FALLBACK, FLASH_MS, prefersReduced, readPalette, rgba, rng, SPARK_CYCLE_MS, sparkTrail, flashRipple, spriteCache } from "./neuron-kit.js";

/**
 * The pictures of the Live page, drawn with the Brain's own technique (neuron-kit.ts): a constellation sky, the pipeline's stage
 * clusters and their links, and the scout radar. Pixels only: no number is drawn, so every count stays in the sourced DOM beside it.
 *
 * Honest motion (the hard rule): a spark travels a link only when the scene says that link is live (a real record says the stage it
 * feeds is running); a stage fires only when `firing` is set from a record; the radar beam turns only at the period the page passes
 * (from the scout's recorded state) and stops at 0. Not-connected stages and links are grey and dashed and never move. The sky's slow
 * twinkle is decoration and says nothing. Reduced motion draws one still frame; a hidden tab or a removed canvas stops the loop.
 */

export interface SceneStage { x: number; y: number; wired: boolean; glow: number; firing: boolean; color: string }
export interface SceneLink { from: number; to: number; wired: boolean; live: boolean }
export interface Scene { stages: SceneStage[]; links: SceneLink[] }

type Pal = Record<string, string>;
const DPR = () => Math.min(2, (typeof window !== "undefined" && window.devicePixelRatio) || 1);

/** a gently curved path between two points; returns the point at u (0..1) */
export function curve(ax: number, ay: number, bx: number, by: number, bend: number): (u: number) => [number, number] {
  const mx = (ax + bx) / 2, my = (ay + by) / 2; const dx = bx - ax, dy = by - ay; const len = Math.hypot(dx, dy) || 1;
  const cx = mx - (dy / len) * bend, cy = my + (dx / len) * bend;
  return (u) => { const v = 1 - u; return [v * v * ax + 2 * v * u * cx + u * u * bx, v * v * ay + 2 * v * u * cy + u * u * by]; };
}

/** the sky: dim dust, a diagonal Milky Way haze and a few bright stars, painted once per size */
function paintSky(w: number, h: number, dpr: number, pal: Pal): HTMLCanvasElement {
  const c = document.createElement("canvas"); c.width = Math.max(1, Math.round(w * dpr)); c.height = Math.max(1, Math.round(h * dpr));
  const g = c.getContext("2d"); if (!g) return c; g.scale(dpr, dpr);
  const bg = g.createLinearGradient(0, 0, w, h); bg.addColorStop(0, "#040716"); bg.addColorStop(0.55, "#060b22"); bg.addColorStop(1, "#03050f"); g.fillStyle = bg; g.fillRect(0, 0, w, h);
  // the Milky Way: soft overlapping blobs along a diagonal band
  const r = rng(91 + Math.round(w) * 7 + Math.round(h));
  g.globalCompositeOperation = "lighter";
  for (let i = 0; i < 70; i++) {
    const t = r(); const x = t * w * 1.2 - w * 0.1; const y = h * (0.85 - 0.7 * t) + (r() - 0.5) * h * 0.28; const rad = (0.08 + r() * 0.16) * Math.max(w, h) * 0.5;
    const gr = g.createRadialGradient(x, y, 0, x, y, rad); const col = i % 5 === 0 ? pal["--violet"]! : i % 3 === 0 ? "#6f8cff" : "#9fb8ff";
    gr.addColorStop(0, rgba(col, 0.035)); gr.addColorStop(1, rgba(col, 0)); g.fillStyle = gr; g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  const n = Math.round((w * h) / 900);
  for (let i = 0; i < n; i++) {
    const x = r() * w, y = r() * h; const s = Math.pow(r(), 3) * 1.4 + 0.2; const a = 0.15 + r() * 0.5;
    g.fillStyle = r() < 0.08 ? rgba("#ffd9a8", a) : r() < 0.12 ? rgba("#c7b8ff", a) : rgba("#dfe9ff", a); g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill();
  }
  g.globalCompositeOperation = "source-over";
  return c;
}

interface Loop { stop(): void }
/** Shared animation driver: draws `frame(sec)` while visible and attached; reduced motion = one frame. */
function drive(canvas: HTMLCanvasElement, frame: (sec: number, still: boolean) => void): Loop {
  let raf = 0, stopped = false, seen = false;
  const still = prefersReduced();
  const tick = (t: number) => {
    if (stopped) return;
    if (canvas.isConnected) seen = true; else if (seen) { stopped = true; return; }
    if (typeof document === "undefined" || document.visibilityState !== "hidden") frame(t / 1000, still);
    if (!still) raf = requestAnimationFrame(tick);
  };
  if (typeof requestAnimationFrame === "function") raf = requestAnimationFrame(tick);
  const onVis = () => { if (!stopped && still && document.visibilityState === "visible") frame(performance.now() / 1000, true); };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVis);
  return { stop: () => { stopped = true; if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(raf); document.removeEventListener("visibilitychange", onVis); } };
}

function sizer(canvas: HTMLCanvasElement): () => { w: number; h: number; dpr: number; changed: boolean } {
  let lw = 0, lh = 0, ld = 0;
  return () => {
    const w = canvas.clientWidth || canvas.width, h = canvas.clientHeight || canvas.height, dpr = DPR();
    const changed = w !== lw || h !== lh || dpr !== ld;
    if (changed) { canvas.width = Math.max(1, Math.round(w * dpr)); canvas.height = Math.max(1, Math.round(h * dpr)); lw = w; lh = h; ld = dpr; }
    return { w, h, dpr, changed };
  };
}

/** The pipeline sky: stage clusters, links and (only on live links) sparks. `get` is read every frame, so a refresh needs no remount. */
export function mountPipelineScene(canvas: HTMLCanvasElement, get: () => Scene): Loop {
  const g = canvas.getContext("2d"); if (!g) return { stop: () => {} };
  const pal: Pal = { ...FALLBACK }; readPalette(canvas, pal);
  const sprites = spriteCache(); const sprite = (c: string) => sprites.get(c);
  const size = sizer(canvas); let sky: HTMLCanvasElement | null = null;
  const tw = rng(7); const twinkles = Array.from({ length: 26 }, () => ({ x: tw(), y: tw(), p: tw() * 6.28, s: 0.6 + tw() * 1.4 }));
  return drive(canvas, (sec, still) => {
    const { w, h, dpr, changed } = size(); if (changed || !sky) sky = paintSky(w, h, dpr, pal);
    const sc = get();
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = "source-over"; g.drawImage(sky, 0, 0); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    // decoration: a few stars twinkle (says nothing about the system)
    g.globalCompositeOperation = "lighter";
    for (const t of twinkles) { const a = still ? 0.35 : 0.2 + 0.35 * (0.5 + 0.5 * Math.sin(sec * 0.9 + t.p)); g.globalAlpha = a; const r = 3 * t.s; g.drawImage(sprite("#cfe0ff"), t.x * w - r, t.y * h - r, r * 2, r * 2); }
    const P = (i: number): [number, number] => [sc.stages[i]!.x * w, sc.stages[i]!.y * h];
    const bend = Math.min(w, h) * 0.08;
    // links
    for (const l of sc.links) {
      const [ax, ay] = P(l.from), [bx, by] = P(l.to); const at = curve(ax, ay, bx, by, l.from % 2 ? bend : -bend);
      g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
      g.setLineDash(l.wired ? [] : [4, 6]); g.lineWidth = l.wired ? 1.4 : 1; g.strokeStyle = l.wired ? rgba(pal["--cyan"]!, l.live ? 0.55 : 0.22) : rgba(pal["--grey"]!, 0.45);
      g.beginPath(); for (let k = 0; k <= 24; k++) { const [x, y] = at(k / 24); if (k) g.lineTo(x, y); else g.moveTo(x, y); } g.stroke(); g.setLineDash([]);
      if (l.wired && l.live) {
        g.globalCompositeOperation = "lighter";
        const cyc = still ? 0.6 : ((sec * 1000) % SPARK_CYCLE_MS) / SPARK_CYCLE_MS;
        for (const off of [0, 0.5]) { const u = (cyc + off) % 1; sparkTrail(g, sprite, (uu) => { const [x, y] = at(Math.min(1, uu)); return [x, y, 0.7]; }, u, sc.stages[l.to]!.color, still, 0.9, 0.8); }
      }
    }
    // stage clusters: a halo whose brightness is the stage's recorded activity; a ripple only while a record says it is running
    g.globalCompositeOperation = "lighter";
    sc.stages.forEach((s, i) => {
      const [x, y] = P(i); const col = s.wired ? s.color : pal["--grey"]!;
      const base = s.wired ? 0.25 + 0.75 * s.glow : 0.12; const r = Math.min(w, h) * (s.wired ? 0.16 : 0.11) * (0.8 + 0.4 * s.glow);
      g.globalAlpha = base * 0.55; g.drawImage(sprite(col), x - r, y - r, r * 2, r * 2);
      g.globalAlpha = base; const r2 = r * 0.28; g.drawImage(sprite(col), x - r2, y - r2, r2 * 2, r2 * 2);
      if (!s.wired) { g.globalCompositeOperation = "source-over"; g.globalAlpha = 0.6; g.setLineDash([3, 5]); g.strokeStyle = rgba(pal["--grey"]!, 0.7); g.lineWidth = 1; g.beginPath(); g.arc(x, y, r * 0.42, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); g.globalCompositeOperation = "lighter"; }
      if (s.firing) { const e = still ? 0.6 : 1 - (((sec * 1000) + i * 300) % FLASH_MS) / FLASH_MS; flashRipple(g, sprite, x, y, col, e, 1, 1.6); }
    });
    g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
  });
}

export interface RadarSource { angle: number; state: "ok" | "warn" | "off" }
export interface RadarBlip { angle: number; r: number; lock: boolean }
export interface Radar { periodMs: number; sources: RadarSource[]; blips: RadarBlip[] }

/** The scout radar: platforms on the rim, a beam that turns only at the recorded period (0 = stopped), pings as the beam passes. */
export function mountRadar(canvas: HTMLCanvasElement, get: () => Radar): Loop {
  const g = canvas.getContext("2d"); if (!g) return { stop: () => {} };
  const pal: Pal = { ...FALLBACK }; readPalette(canvas, pal);
  const sprites = spriteCache(); const sprite = (c: string) => sprites.get(c);
  const size = sizer(canvas);
  return drive(canvas, (sec, still) => {
    const { w, h, dpr } = size(); const rd = get();
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.42; const cyan = pal["--cyan"]!;
    const core = g.createRadialGradient(cx, cy, 0, cx, cy, R * 1.15); core.addColorStop(0, rgba(cyan, 0.16)); core.addColorStop(1, rgba(cyan, 0)); g.fillStyle = core; g.fillRect(0, 0, w, h);
    g.strokeStyle = rgba(cyan, 0.25); g.lineWidth = 1;
    for (const k of [1, 0.75, 0.5, 0.25]) { g.setLineDash(k === 1 ? [] : [2, 4]); g.beginPath(); g.arc(cx, cy, R * k, 0, Math.PI * 2); g.stroke(); }
    g.setLineDash([]); g.strokeStyle = rgba(cyan, 0.12); g.beginPath(); g.moveTo(cx - R, cy); g.lineTo(cx + R, cy); g.moveTo(cx, cy - R); g.lineTo(cx, cy + R); g.stroke();
    for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2; const l = i % 6 ? 3 : 7; g.strokeStyle = rgba(cyan, i % 6 ? 0.25 : 0.5); g.beginPath(); g.moveTo(cx + Math.sin(a) * (R + 2), cy - Math.cos(a) * (R + 2)); g.lineTo(cx + Math.sin(a) * (R + 2 + l), cy - Math.cos(a) * (R + 2 + l)); g.stroke(); }
    // beam angle in degrees, clockwise from 12 o'clock, from the wall clock so a refresh never makes it jump
    const period = rd.periodMs; const beam = period > 0 ? (still ? 300 : ((Date.now() % period) / period) * 360) : -1;
    const toXY = (deg: number, r: number): [number, number] => [cx + Math.sin((deg * Math.PI) / 180) * r, cy - Math.cos((deg * Math.PI) / 180) * r];
    if (beam >= 0) {
      for (let i = 0; i < 30; i++) {
        const a0 = beam - i * 2, a1 = beam - (i + 1) * 2; g.fillStyle = rgba(cyan, 0.3 * (1 - i / 30) ** 2);
        g.beginPath(); g.moveTo(cx, cy); const [x0, y0] = toXY(a0, R); g.lineTo(x0, y0); const [x1, y1] = toXY(a1, R); g.lineTo(x1, y1); g.closePath(); g.fill();
      }
      const [bx, by] = toXY(beam, R); g.strokeStyle = rgba("#e9fbff", 0.85); g.lineWidth = 1.5; g.beginPath(); g.moveTo(cx, cy); g.lineTo(bx, by); g.stroke();
    }
    // a ping: bright just after the beam passes the bearing, fading over a quarter turn
    const ping = (deg: number) => { if (beam < 0) return 0; const d = (((beam - deg) % 360) + 360) % 360; return d < 90 ? 1 - d / 90 : 0; };
    g.globalCompositeOperation = "lighter";
    for (const s of rd.sources) {
      const [x, y] = toXY(s.angle, R); const col = s.state === "ok" ? pal["--green"]! : s.state === "warn" ? pal["--amber"]! : pal["--grey"]!;
      const p = s.state === "off" ? 0 : ping(s.angle); g.globalAlpha = s.state === "off" ? 0.35 : 0.55 + 0.45 * p; const r = 7 + 9 * p;
      g.drawImage(sprite(col), x - r, y - r, r * 2, r * 2);
      if (p > 0.05) { g.globalAlpha = 0.5 * p; g.strokeStyle = col; g.beginPath(); g.arc(x, y, 6 + 14 * (1 - p), 0, Math.PI * 2); g.stroke(); }
    }
    for (const b of rd.blips) {
      const [x, y] = toXY(b.angle, R * b.r); const p = b.lock ? 1 : Math.max(0.35, ping(b.angle)); const col = b.lock ? cyan : pal["--amber"]!;
      g.globalAlpha = p; const r = b.lock ? 10 : 6 + 6 * p; g.drawImage(sprite(col), x - r, y - r, r * 2, r * 2);
      if (b.lock) { g.globalCompositeOperation = "source-over"; g.strokeStyle = rgba(cyan, 0.9); g.lineWidth = 1.2; const q = 11; for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { g.beginPath(); g.moveTo(x + sx * q, y + sy * (q - 5)); g.lineTo(x + sx * q, y + sy * q); g.lineTo(x + sx * (q - 5), y + sy * q); g.stroke(); } g.globalCompositeOperation = "lighter"; }
    }
    g.globalAlpha = 0.9; g.drawImage(sprite(cyan), cx - 8, cy - 8, 16, 16);
    g.globalAlpha = 1; g.globalCompositeOperation = "source-over";
  });
}
