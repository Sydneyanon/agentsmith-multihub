import { clear, h } from "./dom.js";
import { errorState } from "./components.js";
import { exactTime, relativeTime, shortHash } from "./format.js";
import { link } from "./router.js";
import { REFRESH_MS } from "./live.js";
import type { Ctx } from "./ctx.js";
import type { Mission, MissionBounty, MissionRun, MissionSource, ReplayStage } from "./types.js";

/**
 * Mission Control, the main page: Scout -> bounties in priority order -> what is being worked on. Every animation is tied to a
 * recorded state: the radar sweeps only while a collection run is recorded as running; the feed line flows only when the last
 * collection succeeded recently; the work line flows only while a run is active or the replay is playing. The replay is a recorded
 * rehearsal and is always labelled REPLAY. Read-only: nothing here starts, approves or changes work.
 */

const FRESH_MS = 3 * 60 * 60 * 1000; // a collection younger than this keeps the scout -> bounties line flowing
export const REPLAY_STAGE_MS = 1800; // display pacing of the replay; the recorded duration is printed beside each stage

export const STEP_LABEL: Record<string, string> = {
  acquire_repository: "Acquire & seal", analyze_structure: "Analyse", challenge_leads: "Challenge", build_dossier: "Dossier",
  slither_scan: "Slither", apex_shadow: "APEX", dependencies: "Dependencies",
};

export function sourceState(s: MissionSource): "ok" | "warn" | "off" {
  if (!s.enabled || s.access_status !== "permitted") return "off";
  if (s.consecutive_failures > 0 || (s.last_check && ["failed", "empty"].includes(s.last_check.outcome))) return "warn";
  return "ok";
}

export function feedAlive(m: Mission, now = Date.now()): boolean {
  const r = m.scout.last_run;
  return !!r && (r.status === "succeeded" || r.status === "partial") && now - new Date(r.finished_at ?? r.started_at).getTime() < FRESH_MS;
}

const money = (v: number | string | null | undefined): string => {
  const n = typeof v === "string" ? Number(v) : v;
  return n === null || n === undefined || !Number.isFinite(n) ? "reward not stated" : `$${n >= 1e6 ? `${(n / 1e6).toFixed(n % 1e6 ? 1 : 0)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : n}`;
};

function radar(m: Mission): HTMLElement {
  const srcs = m.scout.sources;
  return h("div", { class: `radar${m.scout.sweeping ? " is-sweeping" : ""}`, role: "img", "aria-label": m.scout.sweeping ? "Scout is collecting now" : "Scout idle between scheduled collections" },
    h("div", { class: "radar-ring r1" }), h("div", { class: "radar-ring r2" }), h("div", { class: "radar-sweep" }), h("div", { class: "radar-core" }),
    ...srcs.map((s, i) => {
      const a = (i / Math.max(srcs.length, 1)) * Math.PI * 2 - Math.PI / 2;
      return h("span", { class: `blip blip-${sourceState(s)}`, title: `${s.name}: ${s.programmes} programmes`, style: `left:${50 + 38 * Math.cos(a)}%;top:${50 + 38 * Math.sin(a)}%;animation-delay:${i * 0.35}s` });
    }));
}

function scoutPanel(m: Mission): HTMLElement {
  const r = m.scout.last_run;
  return h("section", { class: "mc-panel mc-scout" },
    h("h2", {}, h("span", { class: "mc-step" }, "1"), "Scout"),
    radar(m),
    h("p", { class: "mc-big" }, m.scout.sweeping ? "Collecting now…" : `${m.scout.totals.programmes} programmes tracked`),
    h("p", { class: "small muted" }, r ? `Last scan ${relativeTime(r.started_at)} · ${r.status}${r.started_by === "api-watchdog" ? " (watchdog)" : ""}` : "No scan recorded yet",
      m.scout.next_due_at ? ` · next source due ${relativeTime(m.scout.next_due_at)}` : ""),
    h("p", { class: "small muted" }, `${m.scout.totals.new_7d} new this week · ${m.scout.totals.active_or_reported} active`),
    h("ul", { class: "mc-sources" }, ...m.scout.sources.map((s) => h("li", { class: `src src-${sourceState(s)}` }, h("i", {}), s.name, h("small", {}, ` ${s.programmes}`)))));
}

function bountyRow(b: MissionBounty, i: number, top: number): HTMLElement {
  const pct = b.priority !== null && top > 0 ? Math.max(4, Math.round((b.priority / top) * 100)) : 0;
  return h("li", { class: "mc-bounty", style: `animation-delay:${i * 70}ms` },
    h("a", { href: link("bounties", b.id) },
      h("span", { class: "mc-rank" }, String(i + 1)),
      h("span", { class: "mc-bname" }, b.project, h("small", {}, ` ${money(b.reward)}`)),
      h("span", { class: "mc-bar" }, h("span", { class: "mc-bar-fill", style: `width:${pct}%;animation-delay:${200 + i * 70}ms` })),
      h("span", { class: "mc-bmeta" }, b.priority === null ? "unscored" : `priority ${b.priority.toFixed(1)}`, " · ",
        b.has_repository ? h("span", { class: "ok" }, "repo mapped") : h("span", { class: "warn" }, "no repo yet"), " · ", b.verification.replace(/_/g, " "))));
}

function bountiesPanel(m: Mission): HTMLElement {
  const top = m.bounties.top[0]?.priority ?? 0;
  return h("section", { class: "mc-panel mc-bounties" },
    h("h2", {}, h("span", { class: "mc-step" }, "2"), "Bounties ", h("small", { class: "muted" }, "by priority")),
    m.bounties.top.length === 0 ? h("p", { class: "muted" }, "No eligible, engine-suitable programme yet.")
      : h("ol", { class: "mc-list" }, ...m.bounties.top.map((b, i) => bountyRow(b, i, top))),
    h("p", { class: "small muted" }, `${m.bounties.suitable} eligible and engine-suitable · `, h("a", { href: "#/bounties" }, "all bounties ▸")));
}

export function track(stages: Array<{ key: string; label: string; state: "done" | "live" | "next" | "failed" }>): HTMLElement {
  return h("ol", { class: "mc-track" }, ...stages.map((s) => h("li", { class: `t-${s.state}` }, h("span", { class: "t-dot" }), h("span", { class: "t-label" }, s.label))));
}

export function runStages(r: MissionRun): Array<{ key: string; label: string; state: "done" | "live" | "next" | "failed" }> {
  return r.steps.map((s) => ({ key: s.key, label: STEP_LABEL[s.key] ?? s.key.replace(/_/g, " "),
    state: s.status === "succeeded" ? "done" : s.status === "failed" ? "failed" : s.status === "running" && s.live ? "live" : "next" }));
}

function activeRun(r: MissionRun): HTMLElement {
  return h("div", { class: "mc-run" },
    h("p", { class: "mc-big" }, r.project_name ?? "Unlinked run", h("small", { class: "muted" }, r.repository ? ` · ${r.repository}` : "")),
    h("p", { class: "small muted" }, `Run ${shortHash(r.id, 8)} · ${r.status.replace(/_/g, " ")} · started ${relativeTime(r.started_at ?? r.created_at)}`),
    track(runStages(r)));
}

/** The labelled replay: stages light up one after another; numeric facts count up. Returns a stop function. */
export function playReplay(box: HTMLElement, m: Mission, onDone: () => void, stageMs = REPLAY_STAGE_MS): () => void {
  const rp = m.replay;
  const timers: number[] = [];
  const stagesEl = h("ol", { class: "mc-track mc-track-replay" }, ...rp.stages.map((s) => h("li", { class: "t-next", "data-key": s.key }, h("span", { class: "t-dot" }), h("span", { class: "t-label" }, s.title))));
  const detail = h("div", { class: "mc-replay-detail", "aria-live": "polite" });
  clear(box);
  box.append(
    h("div", { class: "replay-banner", role: "note" }, h("strong", {}, "REPLAY"), " ", rp.label.replace(/^REPLAY\s*/, "")),
    h("p", { class: "small muted" }, `${rp.target.programme} · ${rp.target.repository} @ ${shortHash(rp.target.commit, 10)}`),
    stagesEl, detail,
    h("p", { class: "small muted" }, "Source: ", h("code", {}, rp.source.path), ` · recorded ${exactTime(rp.source.recorded_at)} · sha256 ${shortHash(rp.source.sha256, 12)} · paced for viewing; recorded durations shown`));
  const show = (i: number) => {
    const items = [...stagesEl.children] as HTMLElement[];
    items.forEach((li, j) => { li.className = j < i ? "t-done" : j === i ? "t-live" : "t-next"; });
    const s: ReplayStage | undefined = rp.stages[i];
    if (!s) { detail.replaceChildren(h("p", { class: "mc-big" }, `Replay complete · recorded result ${rp.source.result}`)); onDone(); return; }
    detail.replaceChildren(h("p", { class: "mc-big" }, s.title, h("small", { class: "muted" }, ` · recorded ${s.recorded_ms} ms`)),
      h("dl", { class: "mc-facts" }, ...s.facts.flatMap(([k, v]) => [h("dt", {}, k), countUp(h("dd", {}), v, stageMs * 0.6)])));
    timers.push(window.setTimeout(() => show(i + 1), stageMs));
  };
  show(0);
  return () => timers.forEach((t) => clearTimeout(t));
}

/** Counts an integer value up from 0; any other text is shown as is. */
export function countUp(el: HTMLElement, value: string, ms: number): HTMLElement {
  const n = /^\d+$/.test(value) ? Number(value) : null;
  if (n === null || n === 0 || ms <= 0 || typeof requestAnimationFrame !== "function" || matchMedia?.("(prefers-reduced-motion: reduce)").matches) { el.textContent = value; return el; }
  const t0 = performance.now();
  const tick = (t: number) => { const k = Math.min(1, (t - t0) / ms); el.textContent = String(Math.round(n * k)); if (k < 1 && el.isConnected) requestAnimationFrame(tick); else el.textContent = value; };
  el.textContent = "0"; requestAnimationFrame(tick);
  return el;
}

function nowPanel(m: Mission, state: { replaying: boolean; stop?: (() => void) | undefined }, rerender: () => void): HTMLElement {
  const box = h("div", { class: "mc-now-body" });
  const panel = h("section", { class: "mc-panel mc-now" }, h("h2", {}, h("span", { class: "mc-step" }, "3"), "Working on"), box);
  if (m.current.active.length > 0) {
    box.append(...m.current.active.map(activeRun));
    return panel;
  }
  const start = () => { state.replaying = true; rerender(); };
  box.append(
    h("div", { class: "mc-idle" }, h("span", { class: "idle-dot" }), h("p", { class: "mc-big" }, "Nothing is being investigated")),
    h("p", { class: "small muted" }, "An investigation starts only after the owner approves and signs a pinned commit."),
    m.current.last_finished ? h("p", { class: "small muted" }, `Last run: ${m.current.last_finished.project_name ?? m.current.last_finished.repository ?? shortHash(m.current.last_finished.id, 8)} · ${m.current.last_finished.status} · ${relativeTime(m.current.last_finished.ended_at)}`)
      : h("p", { class: "small muted" }, "No investigation has run in this database yet."),
    h("button", { class: "btn btn-primary mc-replay-btn", type: "button", onclick: start }, "▶ Replay a recorded run"));
  if (state.replaying) {
    state.stop = playReplay(box, m, () => {
      box.append(h("div", { class: "mc-replay-actions" }, h("button", { class: "btn", type: "button", onclick: start }, "↻ Replay again"),
        h("button", { class: "btn btn-quiet", type: "button", onclick: () => { state.replaying = false; rerender(); } }, "Close replay")));
    });
  }
  return panel;
}

export function missionBody(m: Mission, state: { replaying: boolean; stop?: (() => void) | undefined }, rerender: () => void, now = Date.now()): HTMLElement {
  const working = m.current.active.length > 0 || state.replaying;
  return h("div", { class: "mc" },
    h("div", { class: "mc-flow" },
      scoutPanel(m),
      h("div", { class: `mc-link${feedAlive(m, now) ? " is-flowing" : ""}`, "aria-hidden": "true" }, h("span"), h("span"), h("span")),
      bountiesPanel(m),
      h("div", { class: `mc-link${working ? " is-flowing" : ""}`, "aria-hidden": "true" }, h("span"), h("span"), h("span")),
      nowPanel(m, state, rerender)),
    h("nav", { class: "mc-more" }, h("a", { href: "#/engines" }, "Sentinel ▸"), h("a", { href: "#/council" }, "Council ▸"), h("a", { href: "#/bounties" }, "Bounties ▸"), h("a", { href: "#/control" }, "Engine room ▸")));
}

/** The response shape this page needs; anything else is shown as an error, never half-rendered. */
export function isMission(m: unknown): m is Mission {
  const x = m as Partial<Mission> | null;
  return !!x && typeof x === "object" && !!x.scout && Array.isArray(x.scout.sources) && !!x.bounties && Array.isArray(x.bounties.top)
    && !!x.current && Array.isArray(x.current.active) && !!x.replay && Array.isArray(x.replay.stages);
}

export function renderMission(ctx: Ctx): HTMLElement {
  const body = h("div", {}, h("p", { class: "muted" }, "Loading…"));
  const stamp = h("span", { class: "small muted" });
  const root = h("div", { class: "view" }, h("div", { class: "view-head mc-head" }, h("h1", {}, "Mission Control"), h("span", { class: "live-dot", title: "Refreshes every 15 s while visible" }), stamp), body);
  const state: { replaying: boolean; stop?: (() => void) | undefined } = { replaying: false };
  let data: Mission | null = null;
  const draw = () => { state.stop?.(); state.stop = undefined; if (data) body.replaceChildren(missionBody(data, state, draw)); };
  let started = false;
  const load = () => {
    if (started && !root.isConnected) { state.stop?.(); return; }
    if (root.isConnected) started = true;
    if (document.visibilityState !== "hidden" && !state.replaying) {
      ctx.api.get<Mission>("/v1/mission").then((m) => {
        if (!isMission(m)) { if (!data) body.replaceChildren(errorState(new Error("The server answered with an unrecognised Mission Control response."), load)); return; }
        data = m; stamp.textContent = `updated ${exactTime(m.generated_at)}`; draw();
      },
        (e: unknown) => { if (!data) body.replaceChildren(errorState(e, load)); });
    }
    setTimeout(load, REFRESH_MS);
  };
  load();
  return root;
}
