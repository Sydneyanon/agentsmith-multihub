import { h } from "./dom.js";
import { errorState } from "./components.js";
import { shortHash } from "./format.js";
import type { Ctx } from "./ctx.js";

/**
 * The repository under investigation: code scan, agents strip and live text box. One renderer for two sources:
 * - live: GET /v1/research/runs/:id/investigation, polled while visible. "Running" means a worker holds the step's lease right now.
 * - replay: the recorded rehearsal (GET /v1/mission .replay.investigation), animated on a timeline and always labelled REPLAY.
 * One investigation runs one step at a time; inside a step its specialists or validators take turns (the strip shows which).
 */

export type Tier = "reproduced" | "supported" | "inconclusive" | "hypothesis" | "weakened";
export interface InvLead { id: string; class: string | null; contract: string | null; function: string | null; tier: Tier; claim: string;
  spans: Array<{ path: string; a: number; b: number }>; evals: Array<{ who: string; out: string; independence: string }>; reproduced: boolean; engines: string[]; first_seen: string | null }
export interface InvModel {
  source: "live" | "replay"; repository: string | null; commit: string | null;
  steps: Array<{ key: string; status: string; ms: number | null; live: boolean; worker?: string | null }>;
  files: Array<{ path: string; text: string }>; functions: string[] | null; leads: InvLead[];
  events?: Array<{ at: string; kind: string; text: string; who: string }>; run?: { id: string; status: string }; bounty?: { id: string; project: string } | null; files_omitted?: number;
}

export const STEP_NAME: Record<string, string> = { acquire_repository: "ACQUIRE", analyze_structure: "STRUCTURAL", challenge_leads: "VALIDATORS", build_dossier: "DOSSIER", slither_scan: "SLITHER", apex_shadow: "APEX", foundry_validate: "FOUNDRY" };
const OFF: Array<[string, string, string]> = [["slither_scan", "SLITHER", "not in plan"], ["apex_shadow", "APEX", "not in plan"], ["weirdness_questions", "WEIRDNESS", "dev only"], ["foundry_validate", "FOUNDRY", "no tools image"], ["specialist_review", "CLAUDE", "attended only"]];
export const TIER_WORD: Record<Tier, string> = { reproduced: "✓ REPRODUCED", supported: "✓ SUPPORTED", inconclusive: "? INCONCLUSIVE", hypothesis: "· LEAD", weakened: "✕ WEAKENED" };
const evOut = (o: string) => (o === "supports" ? "✓" : o === "weakens" || o === "contradicts" ? "✕" : "?");
/** a recorded evaluator id without its version suffix ("reentrancy-execution-validator@1+r1…" -> "reentrancy-execution-validator") */
export const shortWho = (who: string) => who.split("@")[0]!;
export const fnName = (l: Pick<InvLead, "contract" | "function">) => `${l.contract ?? "?"}.${l.function ?? "?"}`;

// ---------------- replay timeline (pure functions of t) ----------------
export const PHASES = [["SEAL", 0, 3], ["ANALYSE", 3, 16], ["CHALLENGE", 16, 28], ["DOSSIER", 28, 31]] as const;
export const T_END = 31;
const clamp = (x: number, a = 0, b = 1) => Math.max(a, Math.min(b, x));
export interface Frame { phase: string; analysed: number; cur: string | null; found: boolean[]; done: number; curEval: { li: number; who: string; out: string } | null; verdict: Array<Tier | "pending" | null> }
export function replayFrame(m: InvModel, t: number): Frame {
  const fns = m.functions ?? [];
  const fnT = (i: number) => PHASES[1][1] + (i + .5) * (PHASES[1][2] - PHASES[1][1]) / Math.max(1, fns.length);
  const evals = m.leads.flatMap((l, li) => l.evals.map((e) => ({ li, who: e.who, out: e.out })));
  const evT = (j: number) => PHASES[2][1] + (j + .5) * (PHASES[2][2] - PHASES[2][1]) / Math.max(1, evals.length);
  const analysed = fns.filter((_, i) => t >= fnT(i)).length;
  const done = evals.filter((_, j) => t >= evT(j)).length;
  const phase = (PHASES.find(([, a, b]) => t >= a && t < b) ?? PHASES[3])[0];
  return {
    phase, analysed, done,
    cur: phase === "ANALYSE" ? fns[Math.min(fns.length - 1, analysed)] ?? null : null,
    found: m.leads.map((l) => { const i = fns.indexOf(fnName(l)); return i >= 0 ? t >= fnT(i) : t >= PHASES[1][2]; }),
    curEval: phase === "CHALLENGE" ? evals[Math.min(evals.length - 1, done)] ?? null : null,
    verdict: m.leads.map((l, li) => { const mine = evals.map((e, j) => ({ e, j })).filter((x) => x.e.li === li); if (!mine.length) return t >= PHASES[2][2] ? l.tier : null;
      const seen = mine.filter((x) => t >= evT(x.j)).length; return seen === 0 ? null : seen < mine.length ? "pending" : l.tier; }),
  };
}
export function replayEvents(m: InvModel, t: number): Array<[string, string]> {
  const f = replayFrame(m, t); const out: Array<[string, string]> = [];
  out.push(["k-n", `[ACQUIRE] ${m.repository ?? "repository"} @ ${shortHash(m.commit, 12)} · ${m.files.length} files sealed`]);
  (m.functions ?? []).slice(0, f.analysed).forEach((fn) => { const li = m.leads.findIndex((l) => fnName(l) === fn);
    out.push(li >= 0 ? ["k-l", `[STRUCTURAL·${m.leads[li]!.class}] ! ${fn} lead`] : ["k-m", `[STRUCTURAL] ${fn} · no lead`]); });
  if (t >= PHASES[2][1]) out.push(["k-n", `[STRUCTURAL] done · ${m.leads.length} leads`]);
  const evals = m.leads.flatMap((l) => l.evals.map((e) => ({ l, e })));
  evals.slice(0, f.done).forEach(({ l, e }) => out.push([e.out === "supports" ? "k-s" : e.out === "weakens" ? "k-w" : "k-i", `[${shortWho(e.who)}] ${evOut(e.out)} ${fnName(l)} → ${e.out}${e.independence === "same-family" ? " (same family)" : ""}`]));
  if (t >= PHASES[3][1]) out.push(["k-n", `[DOSSIER] ${m.leads.length} entries · ${tierCounts(m.leads).weakened} weakened · handed to you`]);
  return out;
}
export const tierCounts = (leads: InvLead[]) => leads.reduce((a, l) => ({ ...a, [l.tier]: (a[l.tier] ?? 0) + 1 }), { reproduced: 0, supported: 0, inconclusive: 0, hypothesis: 0, weakened: 0 } as Record<Tier, number>);

// ---------------- live: current state from the records ----------------
export function liveFrame(m: InvModel): Frame {
  const running = m.steps.find((s) => s.live);
  // only a step whose lease a worker holds is running; otherwise the next unfinished step is waiting (queued, or its lease expired)
  const next = m.steps.find((s) => s.status !== "succeeded");
  const phase = running ? (STEP_NAME[running.key] ?? running.key) : !next ? "DONE" : next.status === "failed" ? `FAILED · ${STEP_NAME[next.key] ?? next.key}` : `WAITING · ${STEP_NAME[next.key] ?? next.key}`;
  return { phase, analysed: 0, cur: null, found: m.leads.map(() => true), done: m.leads.reduce((n, l) => n + l.evals.length, 0), curEval: null,
    verdict: m.leads.map((l) => (l.evals.length ? l.tier : null)) };
}
export function liveEvents(m: InvModel): Array<[string, string]> {
  return (m.events ?? []).map((e) => [e.kind === "lead" ? "k-l" : e.kind === "supports" ? "k-s" : e.kind === "weakens" || e.kind === "contradicts" ? "k-w" : e.kind === "step" ? "k-n" : "k-i", `[${shortWho(e.who)}] ${e.text}`] as [string, string]);
}

/** The investigation panel. `clock` drives a replay; without it, the model is shown as recorded now. Returns the element and an updater. */
export function investigationPanel(m: InvModel): { el: HTMLElement; update: (t: number | null) => void; setModel: (n: InvModel) => void } {
  let model = m;
  const lane = h("div", { class: "iv-lane" }); const subs = h("div", { class: "iv-subs" }); const who = h("div", { class: "iv-who" });
  const mini = h("div", { class: "iv-mini" }); const scroll = h("div", { class: "iv-scroll" }); const code = h("div", { class: "iv-code" }, scroll);
  const counters = h("div", { class: "iv-counters" }); const log = h("div", { class: "iv-log", "aria-live": "polite" });
  const el = h("div", { class: "iv" }, h("div", { class: "iv-agents" }, lane, subs, who), h("div", { class: "iv-codewrap" }, mini, code), counters, log);
  let rows: Record<string, HTMLElement> = {}; let bars: Record<string, HTMLElement[]> = {}; let labels: Record<string, HTMLElement> = {};
  const build = () => {
    scroll.replaceChildren(); mini.replaceChildren(); rows = {}; bars = {}; labels = {};
    for (const f of model.files) {
      scroll.append(h("div", { class: "iv-fh" }, f.path));
      const lines = f.text.replace(/\n$/, "").split("\n");
      lines.forEach((ln, i) => { const r = h("div", { class: "iv-l" }, h("span", { class: "n" }, String(i + 1)), h("span", { class: "t" }, ln), h("span", { class: "tg" })); scroll.append(r); rows[`${f.path}:${i + 1}`] = r; });
      const bw = h("div", { class: "bars" }); bars[f.path] = lines.map(() => { const b = h("i"); bw.append(b); return b; });
      labels[f.path] = h("div", { class: "f" }, f.path.split("/").pop()!.replace(/\.sol$/, "")); mini.append(h("div", {}, labels[f.path], bw));
    }
    if (model.files.length === 0) scroll.append(h("p", { class: "muted small iv-empty" }, model.steps.length && model.steps[0]!.status !== "succeeded" ? "The repository is not sealed yet. Code appears here once the snapshot is sealed." : "No sources to show."));
  };
  build();
  const fnLines = (fn: string) => { // locate a function's first line by its declaration in the sources
    const name = fn.split(".")[1]; if (!name) return null;
    for (const f of model.files) { const lines = f.text.split("\n"); const i = lines.findIndex((l) => new RegExp(`\\b(function\\s+${name}\\s*\\(|${name === "constructor" ? "constructor\\s*\\(" : "$^"})`).test(l)); if (i >= 0) return `${f.path}:${i + 1}`; }
    return null;
  };
  let lastKey = "";
  const update = (t: number | null) => {
    const fr = t === null ? liveFrame(model) : replayFrame(model, t);
    // agents strip
    const steps = model.steps;
    lane.replaceChildren(...steps.map((s, i) => {
      const k = STEP_NAME[s.key] ?? s.key.toUpperCase();
      const phaseIdx = t === null ? -1 : PHASES.findIndex(([p]) => p === fr.phase);
      const st = t === null ? (s.live ? "run" : s.status === "succeeded" ? "done" : s.status === "failed" ? "fail" : "") : i < phaseIdx || t >= T_END - .02 ? "done" : i === phaseIdx ? "run" : "";
      const small = st === "done" ? `✓ ${s.ms !== null ? `${s.ms} ms` : "done"}` : st === "run" ? (t === null ? `running · ${s.worker ?? "worker"}` : `running · ${(t - PHASES[phaseIdx]![1]).toFixed(1)}s`) : st === "fail" ? "failed" : "queued";
      return h("div", { class: `ag ${st}`, "data-step": s.key, role: "button", tabindex: "0", "aria-label": `${k}: ${small}` }, h("b", {}, k), h("small", {}, small));
    }), ...OFF.filter(([key]) => !steps.some((s) => s.key === key)).map(([, k, why]) => h("div", { class: "ag off" }, h("b", {}, k), h("small", {}, why))));
    const runEl = lane.querySelector(".ag.run") as HTMLElement | null; if (runEl) lane.scrollLeft = Math.max(0, runEl.offsetLeft - 8);
    const classes = [...new Set(model.leads.map((l) => l.class ?? "other"))]; const validators = [...new Set(model.leads.flatMap((l) => l.evals.map((e) => shortWho(e.who))))];
    const curLead = fr.cur ? model.leads.find((l) => fnName(l) === fr.cur) : null;
    subs.replaceChildren(...(fr.phase === "CHALLENGE" || fr.phase === "VALIDATORS" || fr.phase === "DOSSIER" || fr.phase === "DONE"
      ? validators.map((v) => h("span", { class: `sub${fr.curEval && shortWho(fr.curEval.who) === v ? " on" : ""}` }, v.replace("execution-challenge-", "exec·").replace("condition-validator-", "cond·")))
      : classes.map((c) => h("span", { class: `sub${curLead?.class === c ? " on" : model.leads.some((l, i) => l.class === c && fr.found[i]) ? " hit" : ""}` }, c))));
    const running = steps.find((s) => s.live);
    who.textContent = t === null ? (running ? `one step at a time · ${STEP_NAME[running.key] ?? running.key} · worker ${running.worker ?? "?"} · lease live` : model.run ? `run ${model.run.status.replace(/_/g, " ")} · no step running now` : "")
      : `REPLAY · one step at a time · ${fr.phase.toLowerCase()} · worker remote-local (recorded)`;
    // code: spans by verdict, the current function, scroll to focus
    const key = `${fr.analysed}|${fr.done}|${fr.phase}|${model.leads.length}|${model.files.length}`;
    if (key !== lastKey) {
      lastKey = key;
      for (const r of Object.values(rows)) { r.className = "iv-l"; r.querySelector(".tg")!.replaceChildren(); }
      for (const b of Object.values(bars)) for (const x of b) x.className = "";
      let focus: string | null = null;
      const curAt = fr.cur ? fnLines(fr.cur) : null;
      if (curAt) { rows[curAt]?.classList.add("cur"); const [p, n] = [curAt.slice(0, curAt.lastIndexOf(":")), Number(curAt.slice(curAt.lastIndexOf(":") + 1))]; const b = bars[p]?.[n - 1]; if (b) b.className = "cur"; focus = curAt; }
      model.leads.forEach((l, li) => {
        if (!fr.found[li]) return; const v = fr.verdict[li];
        const cls = v === "weakened" ? "vw" : v === "reproduced" || v === "supported" ? "vs" : v === "inconclusive" || v === "hypothesis" ? "vi" : "ld";
        l.spans.forEach((sp, k) => { for (let n = sp.a; n <= sp.b; n++) { const r = rows[`${sp.path}:${n}`]; if (!r) continue; r.classList.add(cls); const b = bars[sp.path]?.[n - 1]; if (b) b.className = "ld";
          if (k === 0 && n === sp.a) r.querySelector(".tg")!.replaceChildren(h("span", { class: `tag ${cls}` }, v && v !== "pending" ? TIER_WORD[v] : (l.class ?? "lead").toUpperCase())); } });
      });
      if (fr.curEval) { const sp = model.leads[fr.curEval.li]?.spans[0]; if (sp) focus = `${sp.path}:${sp.a}`; }
      if (t === null && !focus) { const last = [...model.leads].filter((l) => l.spans.length).sort((a, b) => (b.first_seen ?? "").localeCompare(a.first_seen ?? ""))[0]; if (last) focus = `${last.spans[0]!.path}:${last.spans[0]!.a}`; }
      for (const [p, lab] of Object.entries(labels)) lab.classList.toggle("on", !!focus && focus.startsWith(`${p}:`));
      const target = focus ? rows[focus] : null;
      if (target) scroll.style.transform = `translateY(${-Math.max(0, target.offsetTop - code.clientHeight * .4)}px)`;
    }
    // counters
    const found = fr.found.filter(Boolean).length; const w = fr.verdict.filter((v) => v === "weakened").length; const ev = fr.verdict.filter((v) => v === "supported" || v === "reproduced").length;
    counters.replaceChildren(
      h("div", { class: "c-f" }, h("b", {}, model.functions ? `${fr.analysed}/${model.functions.length}` : String(model.files.length)), h("span", {}, model.functions ? "FUNCTIONS" : "FILES")),
      h("div", { class: "c-l" }, h("b", {}, String(found)), h("span", {}, "LEADS")),
      h("div", { class: "c-w" }, h("b", {}, String(w)), h("span", {}, "WEAKENED")),
      h("div", { class: "c-s" }, h("b", {}, String(ev)), h("span", {}, "EVIDENCE")));
    // live text box
    const evs = (t === null ? liveEvents(model) : replayEvents(model, t)).slice(-6).reverse();
    log.replaceChildren(h("div", { class: "iv-log-h" }, t === null ? "LIVE · WHAT IS BEING INVESTIGATED" : "REPLAY · WHAT WAS INVESTIGATED"),
      ...(evs.length ? evs.map(([c, s]) => h("div", { class: `ln ${c}` }, s)) : [h("div", { class: "ln k-m" }, "waiting for the first record…")]));
  };
  return { el, update, setModel: (n: InvModel) => { const rebuild = n.files.length !== model.files.length; model = n; if (rebuild) build(); lastKey = ""; } };
}

/** #/mission/run/<id> (live) and #/mission/replay. */
export function renderInvestigation(ctx: Ctx, which: { run?: string; replay?: boolean }): HTMLElement {
  const body = h("div", {}, h("p", { class: "muted" }, "Loading…"));
  const title = h("span", { class: "iv-title" }, which.replay ? "Recorded rehearsal" : "Investigation");
  const badge = h("span", { class: `iv-src ${which.replay ? "replay" : "live"}` }, which.replay ? "REPLAY · NOT LIVE" : "LIVE");
  const root = h("div", { class: "view" }, h("div", { class: "iv-head" }, h("a", { class: "btn", href: "#/mission" }, "← Bounties"), title, badge), body);
  let panel: ReturnType<typeof investigationPanel> | null = null; let started = false;
  if (which.replay) {
    void ctx.api.get<{ replay: { investigation: InvModel; label: string; source: { path: string; recorded_at: string } } }>("/v1/mission").then((m) => {
      const inv = m.replay.investigation; panel = investigationPanel(inv);
      title.textContent = `${inv.repository} @ ${shortHash(inv.commit, 10)}`;
      const tl = h("div", { class: "iv-tl" }); const fill = h("div", { class: "iv-fill" }); tl.append(h("div", { class: "iv-base" }), fill, ...PHASES.map(([k, a, b]) => h("span", { class: "iv-pl", style: `left:${(a + b) / 2 / T_END * 100}%` }, k)));
      const pb = h("button", { class: "btn", type: "button", "aria-label": "Pause" }, "❚❚");
      let t = 0, playing = !matchMedia("(prefers-reduced-motion: reduce)").matches, last: number | null = null;
      if (!playing) t = T_END - .01;
      pb.addEventListener("click", () => { if (t >= T_END - .02) t = 0; playing = !playing; pb.textContent = playing ? "❚❚" : "▶"; });
      const seek = (ev: PointerEvent) => { const r = tl.getBoundingClientRect(); t = clamp((ev.clientX - r.left) / r.width) * (T_END - .01); };
      tl.addEventListener("pointerdown", (ev) => { seek(ev); tl.setPointerCapture(ev.pointerId); }); tl.addEventListener("pointermove", (ev) => { if (ev.buttons) seek(ev); });
      body.replaceChildren(h("p", { class: "replay-banner" }, h("strong", {}, "REPLAY"), ` ${m.replay.label.replace(/^REPLAY\s*/, "")}`), panel.el, h("div", { class: "iv-dock" }, pb, tl),
        h("p", { class: "muted small" }, `Source: ${m.replay.source.path} · ${inv.leads.length} leads from the run's dossier records · tiers as recorded (same-family support stays inconclusive).`));
      const frame = (ts: number) => { if (started && !root.isConnected) return; if (root.isConnected) started = true;
        const dt = last === null ? 0 : Math.min(.1, (ts - last) / 1000); last = ts; if (playing) { t += dt; if (t >= T_END + 3) t = 0; }
        const tc = Math.min(t, T_END - .01); panel!.update(tc); fill.style.width = `${tc / T_END * 100}%`; requestAnimationFrame(frame); };
      requestAnimationFrame(frame);
    }, (e: unknown) => body.replaceChildren(errorState(e)));
    return root;
  }
  const load = () => {
    if (started && !root.isConnected) return; if (root.isConnected) started = true;
    if (document.visibilityState !== "hidden") void ctx.api.get<InvModel>(`/v1/research/runs/${encodeURIComponent(which.run!)}/investigation`).then((m) => {
      title.textContent = `${m.bounty?.project ?? m.repository ?? "Run"}${m.repository ? ` · ${m.repository}` : ""}`;
      if (!panel) { panel = investigationPanel(m); body.replaceChildren(panel.el); } else panel.setModel(m);
      panel.update(null);
    }, (e: unknown) => { if (!panel) body.replaceChildren(errorState(e, load)); });
    setTimeout(load, 5000);
  };
  load();
  return root;
}
