/**
 * The neuron look of the Brain picture (brain-hero.ts), kept apart from what it shows: the colour palette, the soft glowing sprite, the nearest-neighbour synapse lines, the comet-like spark with its
 * trail, and the expanding ripple a region makes when it fires. Nothing here knows what the data means; callers decide what is lit.
 *
 * Timing constants live here too, so a spark crosses a path in the same time on both pages.
 */
export interface P3 { x: number; y: number; z: number }
export interface Grouped extends P3 { r: string }

export const SPARK_CYCLE_MS = 2600; // a real spark loops its path once per this
export const FLASH_MS = 1800; // one firing ripple
export const TRAIL_STEP = 0.018; // gap between trail dots, as a share of the path
export const SWAY_S = 30; // the slow sway of the whole picture
export const SHIMMER = (sec: number, phase: number): number => 0.88 + 0.12 * Math.sin(sec * 0.5 + phase); // faint flicker, decoration only

export function rng(seed: number): () => number { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

export function rgba(color: string, a: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color.trim()) ?? /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(color.trim());
  if (!m) return `rgba(122,140,200,${a})`;
  const v = (x: string) => parseInt(x.length === 1 ? x + x : x, 16);
  return `rgba(${v(m[1]!)},${v(m[2]!)},${v(m[3]!)},${a})`;
}
export const prefersReduced = (): boolean => typeof window !== "undefined" && typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** The palette (CSS custom properties of the page, with these fallbacks). */
export const FALLBACK: Record<string, string> = { "--cyan": "#3ad6f0", "--violet": "#9a88ff", "--green": "#3be38a", "--amber": "#ffad3a", "--red": "#ff3f8e", "--grey": "#5d6a9c", "--text": "#d6e6ff", "--bn-forge": "#ff8a3a", "--bn-engines": "#8fa6ff", "--bn-collect": "#e8d46a", "--bn-proposals": "#e48aff", "--bn-sentinel": "#b9c8e8", "--muted": "#7484bb" };
export function readPalette(el: Element, into: Record<string, string>): void {
  try { const cs = getComputedStyle(el); for (const k of Object.keys(FALLBACK)) { const v = cs.getPropertyValue(k).trim(); if (v) into[k] = v; } } catch { /* keep fallbacks */ }
}

/** A cache of soft glowing dots: white-hot centre, coloured halo, transparent edge. */
export interface Sprites { get(color: string): HTMLCanvasElement; clear(): void }
export function spriteCache(): Sprites {
  const map = new Map<string, HTMLCanvasElement>();
  return {
    clear: () => map.clear(),
    get(color: string): HTMLCanvasElement {
      let s = map.get(color); if (s) return s;
      s = document.createElement("canvas"); s.width = s.height = 64; const g = s.getContext("2d");
      if (g) { const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.14, rgba(color, 0.95)); gr.addColorStop(0.42, rgba(color, 0.28)); gr.addColorStop(1, rgba(color, 0));
        g.fillStyle = gr; g.fillRect(0, 0, 64, 64); }
      map.set(color, s); return s;
    },
  };
}

/** Thin lines from every neuron to its `k` nearest neighbours in the same group (same `r`). */
export function synapses(ns: Grouped[], k = 2): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  ns.forEach((a, i) => {
    const near: Array<[number, number]> = [];
    ns.forEach((b, j) => { if (i === j || a.r !== b.r) return; const d = (a.x - b.x) ** 2 + (a.y - b.y) ** 2 + (a.z - b.z) ** 2; if (near.length < k || d < near[near.length - 1]![1]) { near.push([j, d]); near.sort((p, q) => p[1] - q[1]); if (near.length > k) near.pop(); } });
    for (const [j] of near) out.push([i, j]);
  });
  return out;
}

/** A spark: a white-hot head with a coloured halo and a fading trail behind it. `at(u)` gives the screen point and size factor at path position u (0..1).
 * `size` and `strength` scale it (the Brain uses 1 and 1). Call with the "lighter" blend mode, as the Brain does. */
export function sparkTrail(g: CanvasRenderingContext2D, sprite: (color: string) => HTMLCanvasElement, at: (u: number) => [number, number, number], u: number, color: string, still: boolean, dim = 1, size = 1, strength = 1): void {
  for (let k = still ? 0 : 7; k >= 0; k--) {
    const uu = u - k * TRAIL_STEP; if (uu < 0) continue;
    const [x, y, s] = at(uu); const head = k === 0; const r = (head ? 13 : 7 - k * 0.6) * s * size;
    g.globalAlpha = (head ? 1 : 0.5 * (1 - k / 8)) * dim * strength; g.drawImage(sprite(head ? "#ffffff" : color), x - r, y - r, r * 2, r * 2);
    if (head) { g.globalAlpha *= 0.9; g.drawImage(sprite(color), x - r * 1.8, y - r * 1.8, r * 3.6, r * 3.6); }
  }
}

/** A region firing: a bloom plus an expanding ring. `e` is the remaining life (1 -> 0). Leaves the blend mode as "lighter". */
export function flashRipple(g: CanvasRenderingContext2D, sprite: (color: string) => HTMLCanvasElement, x: number, y: number, color: string, e: number, dim = 1, size = 1): void {
  if (e <= 0) return;
  g.globalAlpha = e * dim; const r = (16 + 10 * (1 - e)) * size; g.drawImage(sprite(color), x - r, y - r, r * 2, r * 2);
  g.globalCompositeOperation = "source-over"; g.globalAlpha = 0.6 * e * dim; g.strokeStyle = color; g.lineWidth = 1; g.beginPath(); g.arc(x, y, (4 + 18 * (1 - e)) * size, 0, Math.PI * 2); g.stroke(); g.globalCompositeOperation = "lighter";
}
