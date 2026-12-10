import type { DoorSet, DoorState, LiveFacts, LiveReplayFacts, PackFacts, ReplayFacts } from "./hunt-film-model.js";
import { DOORS, REPLIED, OUTCOME_WORD } from "./hunt-film-model.js";
import { usd } from "./view-results.js";

/**
 * The hunt film's drawing (ported from the approved prototype, redesign/matrix-film.html): a glyph atlas drawn with drawImage, thick
 * code rain, a perspective corridor of code with eight doors, and one scene behind each door. Drawing only: every name and number it
 * draws is handed in (SceneData), and where a value is missing the scene plays without it. The glyphs themselves are decoration.
 * Two scene sets, as the model's two door sets: practice (SCENES) and real bounty (LIVE_SCENES). A real-bounty scene draws only the
 * programme name, package counts, days waiting, the recorded word and the paid amount; never a claim, a file or an amount at risk.
 */
const G = "ｱｲｳｴｵｶｷｸｹｺｻｼｽｾｿﾀﾁﾂﾃﾄﾅﾆﾇﾈﾉﾊﾋﾌﾍﾎﾏﾐﾑﾒﾓﾔﾕﾗﾘﾜ0123456789:=+*<>Z"; const GL = G.length;
const FONT = "ui-monospace, Menlo, Consolas, monospace";
const GREEN = "#00ff66", WHITE = "#eafff2", RED = "#ff2a4d", AMBER = "#ffc53a", MID = "#35c46a", DIM = "#17713a";
type X = CanvasRenderingContext2D;
interface Atlas { c: HTMLCanvasElement; cw: number; ch: number }

export function hash(a: number, b: number, c: number): number {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const fr = (v: number) => v - Math.floor(v);
export const cl = (u: number) => Math.max(0, Math.min(1, u));
export const ease = (u: number) => { u = cl(u); return u * u * (3 - 2 * u); };
/** sizes the canvas to its box at the device pixel ratio, capped at 2; 0 when it has no size (hidden, or no layout) */
export function fit(c: HTMLCanvasElement): number {
  const d = Math.min(typeof devicePixelRatio === "number" && devicePixelRatio > 0 ? devicePixelRatio : 1, 2); const w = c.clientWidth, h = c.clientHeight;
  if (!w || !h) return 0; const W = Math.round(w * d), H = Math.round(h * d);
  if (c.width !== W || c.height !== H) { c.width = W; c.height = H; } return d;
}
function atlas(rgb: string, d: number): Atlas | null {
  const cw = Math.round(14 * d), ch = Math.round(16 * d), c = document.createElement("canvas"); c.width = cw * GL; c.height = ch * 6;
  const x = c.getContext("2d"); if (!x) return null; const A = [0.2, 0.36, 0.55, 0.78, 1];
  x.font = `700 ${Math.round(ch * 0.8)}px ${FONT}`; x.textAlign = "center"; x.textBaseline = "middle";
  for (let l = 0; l < 6; l++) for (let g = 0; g < GL; g++) { x.globalAlpha = l < 5 ? A[l]! : 1; x.fillStyle = l < 5 ? rgb : WHITE; x.fillText(G[g]!, g * cw + cw / 2, l * ch + ch / 2); }
  return { c, cw, ch };
}
let AT: Atlas | null = null, ATR: Atlas | null = null, atD = 0;
function atl(d: number): boolean { if (atD !== d || !AT) { AT = atlas(GREEN, d); ATR = atlas(RED, d); atD = d; } return !!AT && !!ATR; }
const glyph = (i: number) => G[((i % GL) + GL) % GL]!;

function T(x: X, s: string, X0: number, Y: number, size: number, col: string, align: CanvasTextAlign = "center", glow = 0): void {
  x.font = `700 ${Math.round(size)}px ${FONT}`; x.textAlign = align; x.textBaseline = "middle"; x.shadowColor = col; x.shadowBlur = glow; x.fillStyle = col; x.fillText(s, X0, Y); x.shadowBlur = 0;
}
/** the text cut with an ellipsis to fit max px at the given size */
function clip(x: X, s: string, size: number, max: number): string {
  x.font = `700 ${Math.round(size)}px ${FONT}`; if (x.measureText(s).width <= max) return s;
  let lo = 0, hi = s.length; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (x.measureText(`${s.slice(0, m)}…`).width <= max) lo = m; else hi = m - 1; }
  return `${s.slice(0, lo)}…`;
}
/** a font size at most `size` at which the text fits max px */
function fitSize(x: X, s: string, size: number, max: number, min: number): number {
  x.font = `700 ${Math.round(size)}px ${FONT}`; const w = x.measureText(s).width; return w <= max ? size : Math.max(min, size * (max / w));
}
function box(x: X, X0: number, Y: number, w: number, h: number, col: string, lw: number, glow = 0): void {
  x.strokeStyle = col; x.lineWidth = lw; x.shadowColor = col; x.shadowBlur = glow; x.strokeRect(X0, Y, w, h); x.shadowBlur = 0;
}
function dim(x: X, W: number, H: number, a: number): void { x.globalAlpha = 1; x.fillStyle = `rgba(0,0,0,${a})`; x.fillRect(0, 0, W, H); }

// ---------- thick rain
function rain(x: X, W: number, H: number, t: number, at: Atlas, d: number): void {
  const cw = 7 * d, ch = 9 * d, cols = Math.ceil(W / cw), rows = Math.ceil(H / ch);
  for (let c = 0; c < cols; c++) {
    const n = 1.4 + hash(c, 1, 0) * 2.2, v = 0.1 + hash(c, 2, 0) * 0.32, ph = hash(c, 3, 0), cb = 0.6 + 0.4 * hash(c, 4, 0);
    for (let r = 0; r < rows; r++) {
      const p = fr((r / rows) * n - t * v + ph); if (p < 0.1) continue;
      const lvl = p > 0.975 ? 5 : Math.min(4, Math.floor(Math.pow(p, 1.15) * cb * 6)), g = Math.floor(hash(c, r, 1) * GL + Math.floor(t * 4 * hash(c, r, 2))) % GL;
      x.drawImage(at.c, g * at.cw, lvl * at.ch, at.cw, at.ch, c * cw, r * ch, cw, ch);
    }
  }
}

// ---------- the corridor of code
const HH = 1.25, DZ = 0.26, FAR = 20;
/** the focal length: the prototype's W * .62, kept from growing past the frame's height on a wide screen */
export const focal = (W: number, H: number) => Math.min(W, H * 0.96) * 0.62;
type Proj = (xw: number, yw: number, z: number) => [number, number, number];
function corridor(x: X, W: number, H: number, cam: number, t: number, at: Atlas, seed: number): Proj {
  const cx = W / 2, cy = H / 2, f = focal(W, H); x.globalAlpha = 1; x.fillStyle = "#000"; x.fillRect(0, 0, W, H);
  const k0 = Math.ceil((cam + 0.3) / DZ), k1 = Math.floor((cam + FAR) / DZ);
  const put = (sx: number, sy: number, px: number, a: number, head: boolean, k: number, r: number, w: number) => {
    if (a < 0.07) return; const lvl = head && a > 0.5 ? 5 : Math.min(4, Math.floor(a * 5)), g = Math.floor(hash(k, r, w) * GL + Math.floor(t * 3 * hash(r, k, 9))) % GL;
    x.drawImage(at.c, g * at.cw, lvl * at.ch, at.cw, at.ch, sx - px / 2, sy - px * 0.57, px, px * 1.14);
  };
  for (let k = k1; k >= k0; k--) {
    const z = k * DZ - cam, s = f / z, fade = Math.min(1, (1 - z / FAR) * 1.7), px = Math.max(1.5, s * 0.17), ks = k + seed * 977; if (fade <= 0) continue;
    for (let side = -1; side <= 1; side += 2) {
      const sx = cx + side * s; if (sx < -px || sx > W + px) continue; const v = 0.2 + hash(ks, 7, side) * 0.45, ph = hash(ks, 3, side);
      for (let r = 0; r < 14; r++) { const sy = cy + (-HH + (r + 0.5) * 0.1786) * s; if (sy < -px || sy > H + px) continue; const p = fr(r / 14 - t * v + ph); put(sx, sy, px, (p > 0.94 ? 1 : 0.15 + p * p * 0.85) * fade, p > 0.94, ks, r, side); }
    }
    for (let w = -1; w <= 1; w += 2) {
      const fy = cy + w * HH * s; if (fy < -px || fy > H + px) continue;
      for (let c = 0; c < 12; c++) { const gx = cx + (-1 + (c + 0.5) * 0.1667) * s, p2 = fr(-k * 0.05 - t * (0.25 + hash(c, 5, w) * 0.35) + hash(c, 2, w)); put(gx, fy, px, (p2 > 0.95 ? 0.9 : 0.1 + p2 * p2 * 0.55) * fade, p2 > 0.95, ks, c + 20, w); }
    }
  }
  x.globalAlpha = 1; return (xw, yw, z) => [cx + (xw * f) / z, cy + (yw * f) / z, f / z];
}

export const dz = (i: number) => 3 + i * 1.7;
export const home = (i: number) => (i < 0 ? -1.4 : dz(i) - 2.3);
/** where a door sits on screen from its home position, in percent of the frame (the dive zooms on it) */
export function doorOrigin(i: number, W: number, H: number): [number, number] {
  const f = focal(W, H), side = i % 2 ? 1 : -1;
  return [50 + (side * 100 * f) / (2.3 * W), 50 + (100 * 0.325 * f) / (2.3 * H)];
}

/** the corridor with its eight doors: states, the failing door in red (it flickers), names on the doors until the camera goes in */
export function drawOuter(x: X, W: number, H: number, t: number, d: number, cam: number, states: DoorState[], failing: number, inside: boolean, still: boolean, labels: readonly string[] = DOORS.map((dr) => dr.label)): void {
  if (!AT) return; const P = corridor(x, W, H, cam, t, AT, 0);
  const rnd = (i: number) => (still ? hash(i, 77, 3) : Math.random());
  for (let i = labels.length - 1; i >= 0; i--) {
    const st = i === failing ? "fail" : states[i] === "done" ? "ok" : states[i] === "run" ? "live" : "wait";
    const side = i % 2 ? 1 : -1; let z1 = dz(i) - 0.5 - cam; const z2 = dz(i) + 0.5 - cam; if (z2 < 0.25) continue; z1 = Math.max(0.22, z1);
    const col = { ok: GREEN, live: WHITE, fail: RED, wait: "#0f5a2b" }[st], fail = st === "fail", zm = (z1 + z2) / 2;
    let fade = Math.min(1, (1 - zm / FAR) * 2.2); const jx = fail && rnd(i) < 0.25 ? (rnd(i + 9) - 0.5) * 10 * d : 0; if (fail && rnd(i + 3) < 0.08) fade *= 0.3;
    const a = P(side, HH, z1), b = P(side, HH, z2), c = P(side, -0.6, z2), e = P(side, -0.6, z1);
    x.beginPath(); x.moveTo(a[0] + jx, a[1]); x.lineTo(b[0] + jx, b[1]); x.lineTo(c[0] + jx, c[1]); x.lineTo(e[0] + jx, e[1]); x.closePath(); x.globalAlpha = fade; x.shadowBlur = 0;
    if (st === "live") { const g = x.createLinearGradient(a[0], 0, b[0], 0); g.addColorStop(0, "rgba(200,255,220,.95)"); g.addColorStop(1, "rgba(0,255,102,.55)"); x.fillStyle = g; }
    else x.fillStyle = fail ? "rgba(70,0,14,.92)" : "rgba(0,8,3,.92)";
    x.fill(); x.strokeStyle = col; x.shadowColor = col; x.shadowBlur = (st === "wait" ? 0 : st === "live" ? 36 : 18) * d; x.lineWidth = Math.max(1.2, 2.4 * d * Math.min(3.5, 4 / zm)); x.stroke(); x.shadowBlur = 0;
    if (fail && !still && Math.random() < 0.3) { x.fillStyle = "rgba(255,42,77,.7)"; x.fillRect(Math.min(a[0], b[0]) - 12 * d, c[1] + Math.random() * (b[1] - c[1]), Math.abs(b[0] - a[0]) + 24 * d, (1 + Math.random() * 4) * d); }
    const m = P(side, -0.6, zm), fz = Math.min(17 * d, m[2] * 0.2), name = labels[i]!.toUpperCase();
    if (fz >= 5 && z1 > 0.3 && !inside) {
      x.font = `700 ${Math.round(fz)}px ${FONT}`; const tw = x.measureText(name).width, lx = Math.max(tw / 2 + 4 * d, Math.min(W - tw / 2 - 4 * d, m[0])), ly = m[1] - fz * 0.9;
      x.fillStyle = "rgba(0,0,0,.8)"; x.fillRect(lx - tw / 2 - 4 * d, ly - fz * 0.75, tw + 8 * d, fz * 1.5); T(x, name, lx, ly, fz, st === "wait" ? DIM : col);
    }
  }
  x.globalAlpha = 1;
}

/** a file's corridor: its functions as floor lines and a gate at the end, named only when the record names a function or file */
const FLOORS = 4; export const ENDZ = 4 + 3 * (FLOORS - 1);
const VC = [GREEN, AMBER, "#ffffff"];
function fileCor(x: X, W: number, H: number, t: number, d: number, cam: number, kind: number, word: string, names: Array<string | null>): void {
  if (!AT) return; corridor(x, W, H, cam, t, AT, 5); const cx = W / 2, cy = H / 2, f = focal(W, H);
  for (let i = FLOORS - 1; i >= 0; i--) {
    const gz = 4 + i * 3 - cam; if (gz < 0.3) continue; const last = i === FLOORS - 1, col = last ? VC[kind]! : VC[0]!, sc = f / gz, fade = Math.min(1, (1 - gz / FAR) * 2);
    const L = cx - sc, R = cx + sc, B = cy + HH * sc, Tp = cy - HH * sc;
    x.globalAlpha = fade; x.strokeStyle = col; x.shadowColor = col;
    if (!last) { x.lineWidth = Math.max(1, 1.4 * d * Math.min(3, 4 / gz)); x.shadowBlur = 6 * d; x.beginPath(); x.moveTo(L, B); x.lineTo(R, B); x.stroke(); }
    else { const pu = word ? 1 + 0.25 * Math.sin(t * 7) : 1; x.lineWidth = Math.max(1.5, 2.4 * d * Math.min(4, 5 / gz)) * pu; x.shadowBlur = 22 * d * pu; x.strokeRect(L, Tp, R - L, B - Tp); x.globalAlpha = fade * (word ? 0.1 : 0.05); x.fillStyle = col; x.fillRect(L, Tp, R - L, B - Tp); x.globalAlpha = fade; }
    x.shadowBlur = 0; const name = names[i] ?? null; const fz = Math.min(15 * d, sc * 0.17);
    if (name && fz >= 6) { const s = clip(x, name, fz, W * 0.8), ly = last ? Tp + (B - Tp) * 0.16 : B - fz; x.font = `700 ${Math.round(fz)}px ${FONT}`; const tw = x.measureText(s).width; x.fillStyle = "rgba(0,0,0,.78)"; x.fillRect(cx - tw / 2 - 4 * d, ly - fz * 0.7, tw + 8 * d, fz * 1.4); T(x, s, cx, ly, fz, col); }
    if (last && word) T(x, word, cx, cy, fitSize(x, word, 32 * d, W * 0.8, 12 * d), col, "center", 22 * d);
  }
  x.globalAlpha = 1;
}

// ---------- the eight scenes
export interface SceneData {
  /** which door set the scene belongs to */
  set: DoorSet;
  live: LiveFacts | null; replay: ReplayFacts | null;
  /** a real-bounty replay: programme name and seal time only */
  liveReplay: LiveReplayFacts | null;
  /** a real-bounty run's packages (counts, days waiting, words, paid amounts); null when not read */
  pack: PackFacts | null;
  /** this door is the failing step */
  failing: boolean;
  /** the failing step's door key and name, for the Learn scene (null: no failing step) */
  failingKey: string | null; failingLabel: string | null;
  still: boolean;
}
type Scene = (x: X, W: number, H: number, t: number, u: number, d: number, S: SceneData) => void;
const decor = (n: number, seed: number, t: number) => Array.from({ length: n }, (_, i) => glyph(Math.floor(hash(i, seed, 5) * GL + Math.floor(t * 9 * hash(seed, i, 1))))).join("");

const choose: Scene = (x, W, H, t, u, d, S) => {
  rain(x, W, H, t, AT!, d); dim(x, W, H, 0.72);
  const target = S.replay?.target ?? S.liveReplay?.programme ?? S.live?.target ?? null, rh = 40 * d, cy = H * 0.47, done = u >= 3.4;
  // the rows rolling past are glyph noise, never other projects' names; the one that stops is the real target
  for (let k = -5; k <= 5; k++) { if (k === 0) continue; const y = cy + k * rh - ((u * 3) % 1) * rh * (done ? 0 : 1), a = 1 - Math.abs(y - cy) / (rh * 5); if (a <= 0) continue; x.globalAlpha = a * (done ? 0.12 : 0.7); T(x, decor(9 + (k & 3), k + 50, t), W / 2, y, 17 * d, GREEN); }
  x.globalAlpha = 1;
  if (target) { const shown = [...target].map((ch, i) => (u > 0.6 + i * (2.6 / Math.max(8, target.length)) ? ch : ch === " " ? " " : glyph(Math.floor(hash(i, Math.floor(t * 12), 4) * GL)))).join("");
    const fs = fitSize(x, target, 19 * d, W * 0.72, 12 * d), s = clip(x, shown, fs, W * 0.72); T(x, s, W / 2, cy, fs, done ? "#ffffff" : GREEN, "center", done ? 14 * d : 0); }
  else T(x, decor(10, 3, t), W / 2, cy, 19 * d, GREEN);
  box(x, W * 0.12, cy - rh * 0.55, W * 0.76, rh * 1.1, done ? "#ffffff" : GREEN, (done ? 3 : 1.5) * d, done ? 20 * d : 6 * d);
  if (done && target) { T(x, S.set === "live" ? "PROGRAMME CHOSEN" : "TARGET CHOSEN", W / 2, cy - rh * 1.3, 11 * d, GREEN);
    const pl = S.set === "live" ? "from the live bounty list" : S.replay?.platform ?? S.live?.platform ?? ""; if (pl) T(x, clip(x, pl, 9 * d, W * 0.8), W / 2, cy + rh * 1.25, 9 * d, MID); }
};

const search: Scene = (x, W, H, t, u, d, S) => {
  const LX = 0.66 * W, LY = 0.42 * H, zin = ease((u - 3.6) / 1.2);
  const file = S.live?.file ?? null, fn = S.live?.fn ?? null;
  if (zin > 0) fileCor(x, W, H, t, d, -1 + (ENDZ - 1.75 + 1) * ease((u - 3.6) / 6.6) + Math.sin(t * 0.8) * 0.04, 0, "", [null, null, null, fn ?? file]);
  if (zin < 1) {
    x.save(); x.globalAlpha = 1 - ease((zin - 0.3) / 0.6); const s = 1 + 12 * zin * zin * zin, sh = !S.still && u > 2.2 && u < 2.6 ? 5 * d : 0;
    x.translate(LX + (Math.random() - 0.5) * sh, LY + (Math.random() - 0.5) * sh); x.scale(s, s); x.translate(-LX, -LY); x.fillStyle = "#000"; x.fillRect(0, 0, W, H); rain(x, W, H, t, S.failing ? ATR! : AT!, d);
    let px: number, py: number; if (u < 1.1) { const a = ease(u / 1.1); px = 0.25 + 0.15 * a; py = 0.72 - 0.44 * a; } else { const b = ease((u - 1.1) / 1.1); px = 0.4 + (0.66 - 0.4) * b; py = 0.28 + (0.42 - 0.28) * b; }
    const cx = px * W, cy = py * H, locking = u >= 2.2 && u < 2.9, locked = u >= 2.9, size = (locked ? 66 : locking ? 66 + 36 * (1 - (u - 2.2) / 0.7) : 108) * d;
    const col = locking && Math.floor(u * 14) % 2 ? "#ffffff" : locked ? WHITE : "#9dffc4";
    x.globalCompositeOperation = "lighter"; x.fillStyle = locked ? "rgba(140,255,180,.28)" : "rgba(0,255,102,.1)"; x.fillRect(cx - size / 2, cy - size / 2, size, size); box(x, cx - size / 2, cy - size / 2, size, size, col, 6 * d, 26 * d);
    x.globalCompositeOperation = "source-over"; box(x, cx - size / 2, cy - size / 2, size, size, "rgba(255,255,255,.6)", 1.5 * d);
    x.strokeStyle = col; x.lineWidth = d; const ga = x.globalAlpha; x.globalAlpha = ga * 0.5; x.beginPath(); x.moveTo(0, cy); x.lineTo(cx - size / 2, cy); x.moveTo(cx + size / 2, cy); x.lineTo(W, cy); x.moveTo(cx, 0); x.lineTo(cx, cy - size / 2); x.moveTo(cx, cy + size / 2); x.lineTo(cx, H); x.stroke(); x.globalAlpha = ga;
    if (u >= 2.2 && zin < 0.3) {
      const txt = clip(x, locked ? (file ? `LOCKED · ${file}` : "LOCKED") : "LOCKING…", 11 * d, W - 20 * d); x.font = `700 ${11 * d}px ${FONT}`;
      const tw = x.measureText(txt).width + 12 * d, tx = Math.max(4 * d, Math.min(W - tw - 4 * d, cx - tw / 2)), ty = cy + size / 2 + 8 * d;
      x.fillStyle = "rgba(0,0,0,.85)"; x.fillRect(tx, ty, tw, 20 * d); box(x, tx, ty, tw, 20 * d, col, d); T(x, txt, tx + 6 * d, ty + 10.5 * d, 11 * d, col, "left");
    }
    x.restore();
  }
};

const prove: Scene = (x, W, H, t, u, d, S) => {
  const big = S.replay ? String(S.replay.answers) : S.live?.counts.proven !== undefined ? String(S.live.counts.proven) : null;
  const ok = u > 5.4 && big !== null;
  fileCor(x, W, H, t, d, ENDZ - 1.75, ok ? 2 : 1, "", [null, null, null, null]); dim(x, W, H, ok ? 0.5 : 0.62);
  // the test being written: glyph lines (decoration, never words), one more every .72 s
  if (!ok || u < 6.4) { const n = Math.min(7, Math.floor(u / 0.72) + 1); for (let i = 0; i < n; i++) T(x, `${i ? "  " : "> "}${decor(10 + ((i * 7) % 13), i + 20, i === n - 1 ? t : 0)}`, W * 0.07, H * 0.2 + i * 19 * d, 10 * d, i === n - 1 ? WHITE : MID, "left"); }
  if (ok) { T(x, big!, W / 2, H * 0.47, 44 * d, "#ffffff", "center", 18 * d); T(x, S.replay ? "ANSWERS WRITTEN" : "PROVED SO FAR", W / 2, H * 0.47 + 38 * d, 11 * d, GREEN, "center", 6 * d); }
  if (S.set === "live") {
    // a real bounty: the test runs on a local copy of the chain; a wall stands between it and the real one
    const by = H * 0.6, bw = W * 0.38, bh = 54 * d, pulse = S.still ? 1 : 0.6 + 0.4 * Math.sin(t * 4);
    x.fillStyle = "rgba(0,0,0,.85)"; x.fillRect(W * 0.07, by, bw, bh); box(x, W * 0.07, by, bw, bh, GREEN, 2 * d, 10 * d * pulse);
    T(x, "LOCAL COPY", W * 0.07 + bw / 2, by + 20 * d, fitSize(x, "LOCAL COPY", 11 * d, bw - 8 * d, 7 * d), GREEN); T(x, "tests run here", W * 0.07 + bw / 2, by + 38 * d, 8 * d, MID);
    x.fillStyle = "rgba(0,0,0,.85)"; x.fillRect(W * 0.55, by, bw, bh); box(x, W * 0.55, by, bw, bh, DIM, 1.5 * d);
    T(x, "REAL CHAIN", W * 0.55 + bw / 2, by + 20 * d, fitSize(x, "REAL CHAIN", 11 * d, bw - 8 * d, 7 * d), DIM); T(x, "nothing sent", W * 0.55 + bw / 2, by + 38 * d, 8 * d, DIM);
    x.strokeStyle = RED; x.lineWidth = 2 * d; x.beginPath(); x.moveTo(W / 2, by - 6 * d); x.lineTo(W / 2, by + bh + 6 * d); x.stroke();
  }
};

/** one judge's panel: reads the proof alone (a moving line over glyph rows), behind its own wall */
function judge(x: X, X0: number, Y: number, w: number, h: number, t: number, d: number, n: number, reading: boolean, seed: number): void {
  x.fillStyle = "rgba(0,0,0,.85)"; x.fillRect(X0, Y, w, h); box(x, X0, Y, w, h, reading ? MID : GREEN, 2 * d, reading ? 4 * d : 12 * d);
  T(x, `JUDGE ${n}`, X0 + w / 2, Y + 15 * d, fitSize(x, `JUDGE ${n}`, 11 * d, w - 10 * d, 7 * d), WHITE, "center", 6 * d);
  T(x, "works alone", X0 + w / 2, Y + 30 * d, fitSize(x, "works alone", 8 * d, w - 10 * d, 6 * d), MID);
  const rows = Math.max(2, Math.floor((h - 50 * d) / (13 * d)));
  for (let i = 0; i < rows; i++) T(x, decor(Math.max(4, Math.floor(w / (7 * d))), i + seed, 0), X0 + w / 2, Y + 46 * d + i * 13 * d, 8 * d, DIM);
  if (reading) { const sy = Y + 40 * d + fr(t * (0.7 + seed * 0.01) + seed * 0.37) * (h - 48 * d); x.fillStyle = "rgba(0,255,102,.5)"; x.fillRect(X0 + 6 * d, sy, w - 12 * d, 2 * d); }
}
const check: Scene = (x, W, H, t, u, d, S) => {
  const r = S.replay, c = S.live?.counts, practice = S.set === "practice";
  const thrown = practice && r && r.thrownOut ? r.thrownOut : 0;
  const stampAt = 5.2, stamp = practice && (thrown > 0 || S.failing) && u > stampAt;
  const red = S.failing && u > 3.4, sh = !S.still && stamp && u < stampAt + 0.4 ? 6 * d : 0;
  x.save(); x.translate((Math.random() - 0.5) * sh, (Math.random() - 0.5) * sh);
  rain(x, W, H, t, red ? ATR! : AT!, d); dim(x, W, H, 0.66);
  // two judges, each reading the proof alone; a wall between them (neither sees the other's verdict)
  const jw = W * 0.4, jh = H * 0.25, jy = H * 0.1, reading = u < 3.4 || !r;
  judge(x, W * 0.07, jy, jw, jh, t, d, 1, reading, 11); judge(x, W * 0.53, jy, jw, jh, t, d, 2, reading, 37);
  x.strokeStyle = DIM; x.lineWidth = 2 * d; x.setLineDash([4 * d, 4 * d]); x.beginPath(); x.moveTo(W / 2, jy - 4 * d); x.lineTo(W / 2, jy + jh + 4 * d); x.stroke(); x.setLineDash([]);
  const both = "IT PASSES ONLY IF BOTH AGREE"; T(x, both, W / 2, jy + jh + 16 * d, fitSize(x, both, 10 * d, W * 0.9, 7 * d), GREEN);
  // three bins (practice only): sure, likely, hunches; numbers only when the record holds them
  if (practice) {
    const nums: Array<number | null> = r ? [r.sure, r.likely, r.hunches] : [c?.certain ?? null, c?.probable ?? null, c?.leads ?? null];
    const by = H * 0.45, bh = H * 0.16, bw = W * 0.27, gap = W * 0.035, bx0 = (W - 3 * bw - 2 * gap) / 2;
    ["SURE", "LIKELY", "HUNCHES"].forEach((lab, i) => {
      const X0 = bx0 + i * (bw + gap), a = r ? ease((u - 2 - i * 0.4) / 0.6) : 1, col = i === 0 ? "#ffffff" : i === 1 ? GREEN : AMBER;
      x.fillStyle = "rgba(0,0,0,.8)"; x.fillRect(X0, by, bw, bh); box(x, X0, by, bw, bh, col, 1.5 * d, 6 * d);
      T(x, lab, X0 + bw / 2, by + 13 * d, 8 * d, MID); const n = nums[i]; if (n !== null && n !== undefined && a > 0) { x.globalAlpha = a; T(x, String(n), X0 + bw / 2, by + bh * 0.62, 22 * d, col, "center", 10 * d); x.globalAlpha = 1; }
    });
  } else {
    const s2 = "THE COUNTS STAY PRIVATE"; T(x, s2, W / 2, H * 0.55, fitSize(x, s2, 11 * d, W * 0.86, 7 * d), MID);
  }
  if (stamp) {
    // the stamp only from the record: how many proved bugs the judges threw out that night, or the failing step
    const txt = thrown > 0 ? `${thrown} PROVED ${thrown === 1 ? "BUG" : "BUGS"} THROWN OUT` : "FAILING STEP";
    const k = S.still ? 1 : 1 + 1.6 * (1 - ease((u - stampAt) / 0.3)), sw = Math.min(W * 0.9, 300 * d), fs = fitSize(x, txt, 18 * d, sw - 16 * d, 9 * d);
    x.save(); x.translate(W / 2, H * 0.73); x.rotate(-0.1); x.scale(k, k);
    x.fillStyle = "rgba(0,0,0,.85)"; x.fillRect(-sw / 2, -22 * d, sw, 44 * d); box(x, -sw / 2, -22 * d, sw, 44 * d, RED, 3 * d, 18 * d); T(x, txt, 0, 1 * d, fs, RED, "center", 14 * d); x.restore();
    if (!S.still) for (let q = 0; q < 3; q++) if (Math.random() < 0.4) { x.fillStyle = "rgba(255,42,77,.55)"; x.fillRect(0, Math.random() * H, W, (1 + Math.random() * 5) * d); }
  }
  x.restore();
};

const lock: Scene = (x, W, H, t, u, d, S) => {
  rain(x, W, H, t, AT!, d); dim(x, W, H, 0.74); const r = S.replay, n = Math.floor(64 * ease(u / 3)), done = !!r && u > 3.3, cy = H * 0.46;
  T(x, done ? "SEALED" : "SEALING OUR ANSWERS", W / 2, cy - 78 * d, (done ? 24 : 12) * d, done ? "#ffffff" : GREEN, "center", done ? 18 * d : 0);
  // glyphs settle one by one (decoration: not a real seal)
  const step = Math.min(17 * d, (W * 0.84) / 16);
  for (let i = 0; i < 64; i++) { const set = i < n; const ch = glyph(Math.floor(hash(i, set ? 4 : Math.floor(t * 14), 3) * GL)); T(x, ch, W / 2 + ((i % 16) - 7.5) * step, cy - 30 * d + Math.floor(i / 16) * 22 * d, 14 * d, set ? WHITE : DIM, "center", set ? 6 * d : 0); }
  const g = (1 - ease((u - 2.6) / 0.7)) * W * 0.3 * (r ? 1 : 0.4); box(x, W * 0.08 - g, cy - 50 * d, W * 0.84 + 2 * g, 100 * d, done ? "#ffffff" : GREEN, (done ? 3 : 1.5) * d, done ? 20 * d : 4 * d);
  if (r) T(x, clip(x, `${r.answers} answer${r.answers === 1 ? "" : "s"} · ${sealClock(r.sealed_at)}`, 10 * d, W * 0.9), W / 2, cy + 72 * d, 10 * d, MID);
};
const sealClock = (iso: string) => { const dt = new Date(iso); const two = (v: number) => String(v).padStart(2, "0"); return `${two(dt.getUTCHours())}:${two(dt.getUTCMinutes())}:${two(dt.getUTCSeconds())} UTC`; };

const mark: Scene = (x, W, H, t, u, d, S) => {
  rain(x, W, H, t, AT!, d); dim(x, W, H, 0.78); const r = S.replay;
  if (r && !r.graded) {
    const cy = H * 0.45; x.fillStyle = "rgba(0,0,0,.85)"; x.fillRect(W * 0.1, cy - 46 * d, W * 0.8, 92 * d); box(x, W * 0.1, cy - 46 * d, W * 0.8, 92 * d, AMBER, 2 * d, 10 * d);
    T(x, "NOT GRADED YET", W / 2, cy - 8 * d, fitSize(x, "NOT GRADED YET", 20 * d, W * 0.7, 10 * d), AMBER, "center", 8 * d); T(x, "no score for this night", W / 2, cy + 20 * d, 9 * d, MID); return;
  }
  if (!r || r.judged === null || r.found === null) {
    // live: the matching runs, no numbers until the record has them
    T(x, "MATCHING OUR ANSWERS", W / 2, H * 0.2, 11 * d, GREEN);
    for (let i = 0; i < 24; i++) { const col = i % 6, row = Math.floor(i / 6), on = fr(t * 0.4 + hash(i, 2, 2)) > 0.8; const bw = W * 0.12, X0 = W * 0.13 + col * W * 0.125, Y = H * 0.3 + row * 30 * d;
      x.fillStyle = "rgba(0,0,0,.8)"; x.fillRect(X0, Y, bw - 4 * d, 20 * d); box(x, X0, Y, bw - 4 * d, 20 * d, on ? WHITE : DIM, 1.2 * d, on ? 8 * d : 0); }
    return;
  }
  // one cell per judged bug (at most 60 drawn); found ones light up one by one, the rest turn red at the end
  const judged = r.judged, found = Math.min(r.found, judged), shownN = Math.min(judged, 60), cols = Math.min(10, Math.max(4, Math.ceil(Math.sqrt(shownN * 1.6)))), rows = Math.ceil(shownN / cols) || 1;
  const gw = W * 0.84, cw = gw / cols, ch = Math.min(26 * d, (H * 0.42) / rows), X0 = (W - gw) / 2, Y0 = H * 0.2, end = u > 4.6;
  const lit = Math.min(found, Math.floor(ease((u - 1) / 3.2) * (found + 0.999)));
  T(x, "PUBLISHED BUGS", W / 2, Y0 - 14 * d, 9 * d, MID);
  for (let i = 0; i < shownN; i++) { const c = i % cols, rr = Math.floor(i / cols), hit = i < lit, col = hit ? WHITE : end ? RED : DIM;
    x.fillStyle = "rgba(0,0,0,.8)"; x.fillRect(X0 + c * cw + 2 * d, Y0 + rr * ch + 2 * d, cw - 4 * d, ch - 4 * d); box(x, X0 + c * cw + 2 * d, Y0 + rr * ch + 2 * d, cw - 4 * d, ch - 4 * d, col, 1.2 * d, hit ? 8 * d : 0); }
  if (judged > shownN) T(x, `+${judged - shownN} more`, W / 2, Y0 + rows * ch + 10 * d, 8 * d, MID);
  if (u > 1.2) { const s = `FOUND ${end ? found : lit} OF ${judged}`; T(x, s, W / 2, H * 0.79, fitSize(x, s, 20 * d, W * 0.9, 10 * d), "#ffffff", "center", 14 * d); }
};

const learn: Scene = (x, W, H, t, u, d, S) => {
  rain(x, W, H, t, AT!, d); dim(x, W, H, 0.78); const r = S.replay;
  if (r && (!r.graded || !r.misses)) { const s = !r.graded ? "NOT GRADED YET" : "NOT RECORDED"; T(x, s, W / 2, H * 0.45, fitSize(x, s, 20 * d, W * 0.8, 10 * d), AMBER, "center", 8 * d); return; }
  if (!r) { T(x, "TRACING MISSED BUGS", W / 2, H * 0.45, 13 * d, GREEN, "center", 8 * d); for (let i = 0; i < 4; i++) { const w = W * 0.7 * (0.3 + 0.7 * fr(t * 0.15 + hash(i, 1, 1))); x.fillStyle = GREEN; x.globalAlpha = 0.35; x.fillRect(W * 0.15, H * 0.55 + i * 18 * d, w, 8 * d); x.globalAlpha = 1; } return; }
  const bars = r.misses!.filter((m) => m.stage !== "caught" && m.bugs > 0);
  const head = "WHERE THE MISSED BUGS WERE LOST"; T(x, head, W / 2, H * 0.14, fitSize(x, head, 10 * d, W * 0.9, 7 * d), GREEN);
  if (!bars.length) { T(x, "NOTHING LOST", W / 2, H * 0.45, 18 * d, "#ffffff", "center", 10 * d); return; }
  const max = Math.max(...bars.map((b) => b.bugs)), rowH = Math.min(50 * d, (H * 0.56) / bars.length), top = H * 0.22, maxW = W * 0.72;
  bars.forEach((b, i) => {
    const a = ease((u - 0.6 - i * 0.5) / 0.9), y = top + i * rowH, red = S.failingKey !== null && b.door === S.failingKey && u > 3.8, col = red ? RED : GREEN;
    T(x, clip(x, b.label, 10 * d, W * 0.84), W * 0.08, y, 10 * d, red ? "#ffd9df" : MID, "left");
    x.fillStyle = col; x.shadowColor = col; x.shadowBlur = (red ? 18 : 8) * d; x.fillRect(W * 0.08, y + 9 * d, Math.max(2 * d, (maxW * b.bugs) / max) * a, Math.min(12 * d, rowH * 0.3)); x.shadowBlur = 0;
    if (a > 0.9) T(x, String(b.bugs), W * 0.08 + (maxW * b.bugs) / max + 12 * d, y + 15 * d, 13 * d, "#ffffff", "left");
  });
  if (S.failingLabel && u > 3.8) { const s = `WEAKEST STEP: ${S.failingLabel.toUpperCase()}`; T(x, s, W / 2, H * 0.84, fitSize(x, s, 15 * d, W * 0.9, 8 * d), RED, "center", 12 * d); }
};

const adjust: Scene = (x, W, H, t, u, d, S) => {
  rain(x, W, H, t, AT!, d); dim(x, W, H, 0.74); const r = S.replay, cy = H * 0.44;
  if (r?.arms) {
    const a = r.arms, win = a.best.found > a.now && u > 3.6;
    ([[0.07, "OUR RULES NOW", a.now, false], [0.53, a.best.label.toUpperCase(), a.best.found, true]] as const).forEach(([px, lab, n, other]) => {
      const hot = other && win, col = hot ? "#ffffff" : GREEN, X0 = W * px, w = W * 0.4; x.fillStyle = "rgba(0,0,0,.8)"; x.fillRect(X0, cy - 80 * d, w, 160 * d); box(x, X0, cy - 80 * d, w, 160 * d, col, (hot ? 3 : 1.5) * d, hot ? 20 * d : 5 * d);
      T(x, clip(x, lab, 8 * d, w - 10 * d), X0 + w / 2, cy - 60 * d, 8 * d, MID); const shown = u > 1.2 ? String(n) : ""; if (shown) T(x, shown, X0 + w / 2, cy, 54 * d, col, "center", hot ? 20 * d : 8 * d);
      T(x, "bugs found", X0 + w / 2, cy + 46 * d, 9 * d, MID); T(x, "same code", X0 + w / 2, cy + 60 * d, 8 * d, DIM);
    });
  } else if (r && r.rules.length) {
    T(x, "RULE CHANGES", W / 2, H * 0.18, 11 * d, GREEN);
    r.rules.forEach((q, i) => { const y = H * 0.28 + i * 56 * d, a = ease((u - 0.4 - i * 0.6) / 0.6); x.globalAlpha = a; x.fillStyle = "rgba(0,0,0,.8)"; x.fillRect(W * 0.08, y, W * 0.84, 44 * d); box(x, W * 0.08, y, W * 0.84, 44 * d, i ? GREEN : "#ffffff", 1.5 * d, 6 * d);
      T(x, clip(x, q.label, 11 * d, W * 0.76), W * 0.12, y + 15 * d, 11 * d, "#ffffff", "left"); T(x, q.status, W * 0.12, y + 31 * d, 9 * d, MID, "left"); x.globalAlpha = 1; });
  } else if (r) T(x, "NO RULE CHANGES", W / 2, H * 0.44, fitSize(x, "NO RULE CHANGES", 18 * d, W * 0.8, 9 * d), MID, "center", 8 * d);
  if (u > 5.4) T(x, "NEXT RUN ▶", W / 2, H * 0.82, 16 * d, "#ffffff", "center", 14 * d);
};

export const SCENES: readonly Scene[] = [choose, search, prove, check, lock, mark, learn, adjust];

// ---------- the real-bounty scenes (Scope, Package, Reply, Learn; Choose, Search, Prove and Check are shared)
const scope: Scene = (x, W, H, t, u, d, S) => {
  rain(x, W, H, t, AT!, d); dim(x, W, H, 0.76);
  // the programme's rules being read: three questions, never their answers (those stay in the private report)
  const pw = W * 0.84, px = (W - pw) / 2, py = H * 0.14, ph = H * 0.56;
  x.fillStyle = "rgba(0,0,0,.85)"; x.fillRect(px, py, pw, ph); box(x, px, py, pw, ph, GREEN, 2 * d, 8 * d);
  const head = "THE PROGRAMME'S RULES"; T(x, head, W / 2, py + 18 * d, fitSize(x, head, 11 * d, pw - 16 * d, 7 * d), WHITE);
  for (let i = 0; i < 5; i++) T(x, decor(Math.floor(pw / (8 * d)), i + 90, 0), W / 2, py + 38 * d + i * 12 * d, 8 * d, DIM);
  const qs = ["CODE IN SCOPE?", "BUG TYPE PAID?", "KNOWN ALREADY?"], qy = py + 110 * d, step = Math.min(34 * d, (ph - 120 * d) / 3);
  qs.forEach((q, i) => {
    const a = ease((u - 0.8 - i * 0.9) / 0.6), on = !S.still && Math.floor(u * 1.4) % 3 === i; x.globalAlpha = a;
    box(x, px + 14 * d, qy + i * step - 11 * d, pw - 28 * d, 22 * d, on ? WHITE : MID, 1.2 * d, on ? 8 * d : 0);
    T(x, q, px + 24 * d, qy + i * step, fitSize(x, q, 11 * d, pw - 60 * d, 7 * d), on ? WHITE : GREEN, "left"); x.globalAlpha = 1;
  });
  const sy = py + 30 * d + fr(t * 0.5) * (ph - 40 * d); x.fillStyle = "rgba(0,255,102,.35)"; x.fillRect(px + 6 * d, sy, pw - 12 * d, 2 * d);
};

/** a parcel: a box with a cross strap */
function parcel(x: X, cx: number, cy: number, s: number, col: string, d: number, glow: number): void {
  x.fillStyle = "rgba(0,0,0,.85)"; x.fillRect(cx - s / 2, cy - s / 2, s, s * 0.8); box(x, cx - s / 2, cy - s / 2, s, s * 0.8, col, 2 * d, glow);
  x.strokeStyle = col; x.lineWidth = 1.5 * d; x.beginPath(); x.moveTo(cx, cy - s / 2); x.lineTo(cx, cy + s * 0.3); x.moveTo(cx - s / 2, cy - s * 0.1); x.lineTo(cx + s / 2, cy - s * 0.1); x.stroke();
}
const pack: Scene = (x, W, H, t, u, d, S) => {
  rain(x, W, H, t, AT!, d); dim(x, W, H, 0.78); const p = S.pack, cy = H * 0.42;
  if (!S.liveReplay && !p?.total) {
    // the live view while the run writes its packages: lines being written, no count until the record has one
    const n = Math.min(7, Math.floor(u / 0.6) + 1); for (let i = 0; i < n; i++) T(x, `${i ? "  " : "> "}${decor(10 + ((i * 5) % 11), i + 40, i === n - 1 ? t : 0)}`, W * 0.1, H * 0.22 + i * 18 * d, 10 * d, i === n - 1 ? WHITE : MID, "left");
    const s1 = "WRITING THE REPORT"; T(x, s1, W / 2, H * 0.66, fitSize(x, s1, 14 * d, W * 0.86, 8 * d), GREEN, "center", 8 * d); return;
  }
  if (!p) { const s1 = "NOT READ"; T(x, s1, W / 2, cy, 20 * d, AMBER, "center", 8 * d); return; }
  if (p.total === 0) { const s1 = "NO PACKAGE"; T(x, s1, W / 2, cy, fitSize(x, s1, 20 * d, W * 0.8, 10 * d), AMBER, "center", 8 * d); return; }
  const shown = Math.min(p.total, 5), sz = Math.min(64 * d, (W * 0.8) / shown - 10 * d), gap = sz + 10 * d, x0 = W / 2 - ((shown - 1) * gap) / 2;
  for (let i = 0; i < shown; i++) { const a = ease((u - 0.4 - i * 0.35) / 0.5); if (a <= 0) continue; x.globalAlpha = a; parcel(x, x0 + i * gap, cy - (1 - a) * 30 * d, sz, i < p.ready ? WHITE : GREEN, d, 10 * d); x.globalAlpha = 1; }
  if (p.total > shown) T(x, `+${p.total - shown} more`, W / 2, cy + sz * 0.55, 9 * d, MID);
  if (u > 2.2) { const s1 = p.total === 1 ? "1 REPORT PACKAGED" : `${p.total} REPORTS PACKAGED`; T(x, s1, W / 2, H * 0.62, fitSize(x, s1, 16 * d, W * 0.88, 8 * d), WHITE, "center", 12 * d);
    T(x, "ready to send · for you only", W / 2, H * 0.62 + 20 * d, fitSize(x, "ready to send · for you only", 9 * d, W * 0.88, 6 * d), MID); }
};

const reply: Scene = (x, W, H, t, u, d, S) => {
  rain(x, W, H, t, AT!, d); dim(x, W, H, 0.8); const p = S.pack;
  if (!p) { T(x, "NOT READ", W / 2, H * 0.44, 20 * d, AMBER, "center", 8 * d); return; }
  if (p.total === 0) { const s1 = "NOTHING SENT"; T(x, s1, W / 2, H * 0.44, fitSize(x, s1, 20 * d, W * 0.8, 10 * d), MID, "center", 8 * d); return; }
  // the door: shut while nobody has answered; it opens on the recorded words
  const open = p.replied > 0 || p.rows.some((r) => r.status === "not_sending"), dw = W * 0.62, dh = H * 0.52, dx = (W - dw) / 2, dy = H * 0.1;
  const o = open ? ease((u - 2.4) / 1.2) : 0;
  // behind the door: one line per package (the word, and the amount when paid), at most four
  const rows = p.rows.slice(0, 4), lh = Math.min(30 * d, (dh - 20 * d) / Math.max(1, rows.length));
  if (o > 0) rows.forEach((r, i) => {
    const word = r.status === "paid" && r.paid !== null ? `PAID ${usd(r.paid)}` : OUTCOME_WORD[r.status].toUpperCase();
    const col = r.status === "paid" ? WHITE : r.status === "rejected" ? RED : (REPLIED as readonly string[]).includes(r.status) ? AMBER : MID;
    T(x, word, W / 2, dy + dh / 2 + (i - (rows.length - 1) / 2) * lh, fitSize(x, word, 18 * d, dw - 16 * d, 8 * d), col, "center", r.status === "paid" ? 16 * d : 6 * d);
  });
  const half = (dw / 2) * (1 - o);
  x.fillStyle = "rgba(0,10,4,.96)"; x.fillRect(dx, dy, half, dh); x.fillRect(dx + dw - half, dy, half, dh);
  box(x, dx, dy, dw, dh, open && o > 0.5 ? WHITE : GREEN, 2.5 * d, open && o > 0.5 ? 18 * d : 8 * d);
  if (o < 0.3) {
    x.globalAlpha = 1 - o / 0.3;
    // shut: waiting for an answer (days since sent) or not sent yet (days since it was packaged); about to open: an answer is recorded
    const waiting = p.waiting > 0 && p.replied === 0, label = open ? "AN ANSWER IS RECORDED" : waiting ? "WAITING FOR AN ANSWER" : "NOT SENT YET";
    T(x, label, W / 2, dy + dh * 0.32, fitSize(x, label, 13 * d, dw - 16 * d, 7 * d), open ? WHITE : GREEN, "center", 6 * d);
    const days = open ? null : waiting ? p.longestWait : p.rows.map((r) => r.days).filter((v): v is number => v !== null).reduce<number | null>((a, v) => (a === null ? v : Math.max(a, v)), null);
    if (days !== null) { const big = String(days); T(x, big, W / 2, dy + dh * 0.56, 44 * d, WHITE, "center", 16 * d); T(x, days === 1 ? "DAY" : "DAYS", W / 2, dy + dh * 0.56 + 32 * d, 10 * d, MID); }
    x.globalAlpha = 1;
  }
  const sent = p.waiting + p.closed - p.rows.filter((r) => r.status === "not_sending").length;
  const foot = [p.ready ? `${p.ready} ready to send` : "", sent > 0 ? `${sent} sent` : "", p.waiting ? `${p.waiting} waiting` : "", p.replied ? `${p.replied} answered` : ""].filter(Boolean).join(" · "); T(x, foot, W / 2, dy + dh + 18 * d, fitSize(x, foot, 10 * d, W * 0.9, 7 * d), MID);
};

const learnLive: Scene = (x, W, H, t, u, d, S) => {
  rain(x, W, H, t, AT!, d); dim(x, W, H, 0.8); const p = S.pack;
  if (!S.liveReplay) { T(x, "TAKING THE LESSON", W / 2, H * 0.45, fitSize(x, "TAKING THE LESSON", 14 * d, W * 0.86, 8 * d), GREEN, "center", 8 * d); return; }
  if (!p) { T(x, "NOT READ", W / 2, H * 0.44, 20 * d, AMBER, "center", 8 * d); return; }
  if (p.lessons === 0) { const s1 = p.closed > 0 ? "LESSON NEXT HUNT" : "NO ANSWER YET"; T(x, s1, W / 2, H * 0.44, fitSize(x, s1, 18 * d, W * 0.84, 9 * d), MID, "center", 8 * d); return; }
  // the report, many lines of glyphs (decoration), folds down to one line; the lesson is kept
  const k = ease((u - 1.2) / 2), rows = 12, top = H * 0.14, lh = 12 * d * (1 - k) + 0.01, pw = W * 0.8, px = (W - pw) / 2;
  for (let i = 0; i < rows; i++) { if (i > 0 && k > 0.98) break; const y = top + 20 * d + i * lh; x.globalAlpha = i === 0 ? 1 : 1 - k; T(x, decor(Math.floor(pw / (8 * d)), i + 120, 0), W / 2, y, 8 * d, i === 0 ? WHITE : DIM); }
  x.globalAlpha = 1; box(x, px, top, pw, 30 * d + (rows - 1) * lh, k > 0.98 ? WHITE : GREEN, 1.5 * d, 6 * d);
  if (u > 3.2) { const s1 = "LESSON TAKEN"; T(x, s1, W / 2, H * 0.55, fitSize(x, s1, 20 * d, W * 0.86, 9 * d), WHITE, "center", 14 * d); T(x, "report cut down to one line", W / 2, H * 0.55 + 24 * d, 9 * d, MID); }
  if (u > 5.8) T(x, "NEXT RUN ▶", W / 2, H * 0.8, 16 * d, "#ffffff", "center", 14 * d);
};

export const LIVE_SCENES: readonly Scene[] = [choose, scope, search, prove, check, pack, reply, learnLive];

/** draws one scene into the inner canvas; false when the canvas cannot draw (no size or no 2D context) */
export function drawScene(c: HTMLCanvasElement, door: number, t: number, u: number, S: SceneData): boolean {
  const d = fit(c); if (!d) return false; const x = c.getContext("2d"); if (!x || !atl(d)) return false;
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.shadowBlur = 0; x.globalCompositeOperation = "source-over";
  x.fillStyle = "#000"; x.fillRect(0, 0, c.width, c.height); // no frame of the previous scene shows through
  (S.set === "live" ? LIVE_SCENES : SCENES)[door]!(x, c.width, c.height, t, u, d, S); return true;
}
export function drawCorridor(c: HTMLCanvasElement, t: number, cam: number, states: DoorState[], failing: number, inside: boolean, still: boolean, labels?: readonly string[]): boolean {
  const d = fit(c); if (!d) return false; const x = c.getContext("2d"); if (!x || !atl(d)) return false;
  x.setTransform(1, 0, 0, 1, 0, 0); drawOuter(x, c.width, c.height, t, d, cam, states, failing, inside, still, labels); return true;
}
