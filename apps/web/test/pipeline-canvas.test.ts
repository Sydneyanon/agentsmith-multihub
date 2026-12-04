// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { guideLinks, pipelineCanvas, type Scene, type SceneLink, type SceneNode } from "../src/pipeline-canvas.js";
import { GLOW, PSTATUS, layout, pipelineScene, type PStatus, type PipelineModel, type PipelineStage } from "../src/pipeline.js";

const IDS = ["discover", "select", "plan", "engines", "evidence", "verify", "learn", "next"];
const stage = (id: string, i: number, status: PStatus, extra: Partial<PipelineStage> = {}): PipelineStage => ({ id, step: i + 1, name: id, short: id.toUpperCase(), what: "w", status, running: status === "running", now: "n", last: null, findings: null, connection: "c", audit: null, source: "s", output: status === "working", ...extra });
function model(statuses: Partial<Record<string, PStatus>> = {}, live: Record<string, boolean> = {}, flowing: Record<string, boolean> = {}): PipelineModel {
  const stages = IDS.map((id, i) => stage(id, i, statuses[id] ?? "idle"));
  const edges = IDS.map((id, i) => { const to = IDS[(i + 1) % IDS.length]!; const key = `${id}->${to}`; return { from: id, to, live: live[key] ?? false, flowing: flowing[key] ?? false, note: "note", back: i === IDS.length - 1 }; });
  return { stages, edges };
}
const read = (f: string) => readFileSync(join(__dirname, "..", "src", f), "utf8");

/** A recording 2D context, so the drawing code really runs in jsdom. */
function fakeContext() {
  const calls = { drawImage: 0, arc: 0, stroke: 0, fillText: [] as string[], lineDash: [] as number[][] };
  const grad = { addColorStop: () => undefined };
  const target: Record<string, unknown> = {};
  const ctx = new Proxy(target, { get: (t, k: string) => {
    if (k === "drawImage") return () => { calls.drawImage++; }; if (k === "arc") return () => { calls.arc++; }; if (k === "stroke") return () => { calls.stroke++; };
    if (k === "fillText") return (s: string) => { calls.fillText.push(s); }; if (k === "setLineDash") return (d: number[]) => { calls.lineDash.push(d); };
    if (k === "createRadialGradient") return () => grad; if (k in t) return t[k]; return () => undefined; }, set: (t, k: string, v) => { t[k] = v; return true; } });
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}
afterEach(() => { vi.restoreAllMocks(); });
function withCanvas(width = 1000) {
  const f = fakeContext();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(() => f.ctx as never);
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(width);
  return f;
}

describe("the pipeline picture uses the Brain's own drawing kit", () => {
  it("both pictures import the same palette, sprite, synapse, spark and ripple code", () => {
    for (const f of ["brain-hero.ts", "pipeline-canvas.ts"]) { const src = read(f); expect(src).toMatch(/from "\.\/neuron-kit\.js"/); for (const name of ["spriteCache", "sparkTrail", "synapses", "readPalette", "rng"]) expect(src).toContain(name); }
    expect(read("brain-hero.ts")).toContain("flashRipple"); expect(read("pipeline-canvas.ts")).toContain("flashRipple");
    expect(read("pipeline-canvas.ts")).not.toMatch(/createElementNS|<svg|animateMotion/);
  });
});

describe("what lights up (real status only)", () => {
  it("dormant statuses are grey, dashed and glow 0; a stage fires only when it is running", () => {
    for (const st of ["unknown", "not_wired", "not_built"] as PStatus[]) { expect(GLOW[st]).toBe(0); const n = pipelineScene(model({ plan: st }), 4).nodes[2]!; expect(n.dashed).toBe(true); expect(n.glow).toBe(0); expect(n.fire).toBe(false); }
    const scene = pipelineScene(model({ discover: "working", select: "running", plan: "idle", engines: "partial", evidence: "failed", verify: "not_wired", learn: "waiting" }), 4);
    expect(scene.nodes.filter((n) => n.fire).map((n) => n.id)).toEqual(["select"]);
    expect(scene.nodes.map((n) => n.glow)).toEqual([0.75, 1, 0.22, 0.5, 0.45, 0, 0.5, 0.22]);
    expect(scene.nodes[0]!.tone).toBe("--green"); expect(scene.nodes[1]!.tone).toBe("--cyan"); expect(scene.nodes[4]!.tone).toBe("--red"); expect(scene.nodes[5]!.tone).toBe("--grey");
    expect(Object.values(PSTATUS).length).toBe(Object.keys(GLOW).length);
  });
  it("idle (ready, nothing recorded) is much dimmer than a stage that produced output", () => { expect(GLOW.idle).toBeLessThan(GLOW.working / 2); });
  it("engine satellites follow their own status", () => {
    const m = model(); m.stages[3]!.engines = [{ id: "structural", name: "Structural", status: "working", line: "l", last: null }, { id: "weirdness", name: "Weirdness", status: "not_wired", line: "l", last: null }, { id: "slither", name: "Slither", status: "running", line: "l", last: null }];
    const [a, b, c] = pipelineScene(m, 4).nodes[3]!.engines!; expect([a!.abbr, a!.glow, a!.dashed, a!.fire]).toEqual(["STR", 0.75, false, false]); expect([b!.glow, b!.dashed]).toEqual([0, true]); expect([c!.fire, c!.glow]).toEqual([true, 1]);
  });
  it("layout leaves room on the left for the loop-back curve on the phone layout", () => { expect(layout(8, 2).pts[0]!.x).toBeGreaterThanOrEqual(150); });
});

describe("the guide trace and the sparks", () => {
  it("the guide walks the links in order and stops at the first one that is not connected", () => {
    expect(guideLinks(pipelineScene(model(), 4).links)).toEqual({ crossing: 0, stopsAt: 0 });
    const live = Object.fromEntries(IDS.slice(0, 3).map((id, i) => [`${id}->${IDS[i + 1]}`, true]));
    expect(guideLinks(pipelineScene(model({}, live), 4).links)).toEqual({ crossing: 3, stopsAt: 3 });
    const all = Object.fromEntries(IDS.map((id, i) => [`${id}->${IDS[(i + 1) % 8]}`, true])); expect(guideLinks(pipelineScene(model({}, all), 4).links)).toEqual({ crossing: 8, stopsAt: null });
  });
  it("state reports bright sparks only on flowing links, and where the guide stops", () => {
    const m = model({ plan: "running" }, { "select->plan": true, "plan->engines": true }, { "select->plan": true, "plan->engines": true });
    const st = pipelineCanvas(pipelineScene(m, 4), { reducedMotion: true }).state();
    expect(Object.keys(st.sparks).sort()).toEqual(["plan->engines", "select->plan"]); expect(st.firing).toEqual(["plan"]); expect(st.guideStopsAt).toBe("discover->select");
    expect(st.dormant).toEqual([]); expect(st.lit).toHaveLength(8);
    expect(pipelineCanvas(pipelineScene(model(), 4), { reducedMotion: true }).state().sparks).toEqual({});
  });
  it("describes every link in words for screen readers, with whether it is connected", () => {
    const el = pipelineCanvas(pipelineScene(model({}, { "discover->select": true }), 4), { reducedMotion: true }).el;
    expect(el.querySelector('[data-link="discover->select"]')!.textContent).toContain("connected"); expect(el.querySelector('[data-link="select->plan"]')!.textContent).toContain("not connected");
    expect(el.querySelector('[data-link="next->discover"]')).not.toBeNull();
  });
});

describe("drawing", () => {
  it("animated: runs a frame loop, draws on a real canvas, and a running step draws more (ripples and sparks) than an idle one", () => {
    const frames: Array<(t: number) => void> = []; const f = withCanvas();
    const idle = pipelineCanvas(pipelineScene(model(), 4), { reducedMotion: false, raf: (cb) => { frames.push(cb); return frames.length; } });
    document.body.append(idle.el); expect(idle.state().running).toBe(true); frames.shift()!(500); const idleDraws = f.calls.drawImage;
    expect(idleDraws).toBeGreaterThan(100); expect(f.calls.fillText).toContain("1"); expect(f.calls.fillText.some((t) => /DISCOVER/.test(t))).toBe(true);
    expect(frames).toHaveLength(1); // it asked for the next frame
    const g = withCanvas(); const m = model({ plan: "running" }, { "select->plan": true }, { "select->plan": true }); const fr2: Array<(t: number) => void> = [];
    const run = pipelineCanvas(pipelineScene(m, 4), { reducedMotion: false, raf: (cb) => { fr2.push(cb); return 1; } }); document.body.append(run.el); fr2.shift()!(500);
    expect(g.calls.drawImage).toBeGreaterThan(idleDraws);
    idle.el.remove(); run.el.remove();
  });
  it("dormant steps are drawn with dashed lines", () => {
    const f = withCanvas(); const frames: Array<(t: number) => void> = [];
    const c = pipelineCanvas(pipelineScene(model({ verify: "not_wired" }), 4), { reducedMotion: false, raf: (cb) => { frames.push(cb); return 1; } }); document.body.append(c.el); frames.shift()!(0);
    expect(f.calls.lineDash.some((d) => d.length > 0)).toBe(true); c.el.remove();
  });
  it("reduced motion: draws once, never asks for another frame, still shows arrows and numbers", async () => {
    const f = withCanvas(); const raf = vi.fn(() => 1);
    const c = pipelineCanvas(pipelineScene(model({ plan: "running" }, { "select->plan": true }, { "select->plan": true }), 4), { reducedMotion: true, raf }); document.body.append(c.el);
    await new Promise((r) => setTimeout(r, 5)); expect(raf).not.toHaveBeenCalled(); expect(c.state()).toMatchObject({ still: true, running: false }); expect(f.calls.drawImage).toBeGreaterThan(50); expect(f.calls.fillText).toContain("8"); c.el.remove();
  });
  it("the frame loop stops once the picture leaves the page", () => {
    withCanvas(); const frames: Array<(t: number) => void> = [];
    const c = pipelineCanvas(pipelineScene(model(), 4), { reducedMotion: false, raf: (cb) => { frames.push(cb); return 1; } }); document.body.append(c.el); frames.shift()!(0); expect(frames).toHaveLength(1);
    c.el.remove(); frames.shift()!(16); expect(frames).toHaveLength(0); expect(c.state().running).toBe(false);
  });
  it("each step has a real button (keyboard and screen reader) that reports a click", () => {
    const picked: string[] = []; const c = pipelineCanvas(pipelineScene(model({ plan: "running" }), 4), { reducedMotion: true, onSelect: (id) => picked.push(id) });
    const b = c.el.querySelector<HTMLButtonElement>('button[data-stage="plan"]')!; expect(b.tagName).toBe("BUTTON"); expect(b.getAttribute("aria-label")).toContain("Running now"); b.click(); expect(picked).toEqual(["plan"]);
  });
  it("the scene is a plain value (no DOM), so the layout it carries matches the layout helper", () => {
    const s: Scene = pipelineScene(model(), 2); const L = layout(8, 2); expect(s.w).toBe(L.w); expect(s.h).toBe(L.h); expect(s.pts).toEqual(L.pts);
    const n: SceneNode = s.nodes[0]!; const l: SceneLink = s.links[0]!; expect(n.id).toBe("discover"); expect(l.from).toBe("discover");
  });
});
