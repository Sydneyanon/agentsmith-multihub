import { h, s } from "./dom.js";
import { errorState } from "./components.js";
import { exactTime, relativeTime } from "./format.js";
import { link } from "./router.js";
import { REFRESH_MS } from "./live.js";
import type { Ctx } from "./ctx.js";
import type { Mission, MissionSource } from "./types.js";
import { blurb } from "./plain.js";
import { answerBanner, rightNow } from "./headline.js";
import { buildPipeline, loadPipelineInputs, pipelineLegend, pipelineVisual, type PipelineInputs } from "./pipeline.js";
import { columnsFor } from "./view-loop.js";
import { autopilotStrip, loadAutopilot, toggleAutopilot, type Autopilot } from "./view-autopilot.js";
import { money, VERIF, workingText, type Board, type BoardItem } from "./view-bounty-board.js";

/**
 * Mission Control, the main page: the scout sweep, then every bounty in priority order. A bounty being worked on glows with its
 * current step; tapping it opens the live investigation (#/mission/run/<id>). When nothing is being investigated, the recorded
 * rehearsal is offered as a clearly labelled replay (#/mission/replay). Any other bounty opens a details sheet.
 * Motion follows recorded state: the radar sweeps fast only while a collection run is recorded as running, slowly while the hourly
 * schedule is healthy, and stops (with a warning) when the last collection is stale.
 */

export const STALE_MS = 3 * 60 * 60 * 1000;
export const NEW_MS = 24 * 60 * 60 * 1000;
const STEPS = [["acquire_repository", "SEAL"], ["analyze_structure", "ANALYSE"], ["challenge_leads", "CHALLENGE"], ["build_dossier", "DOSSIER"]] as const;

export function sourceState(s: MissionSource): "ok" | "warn" | "off" {
  if (!s.enabled || s.access_status !== "permitted") return "off";
  if (s.consecutive_failures > 0 || (s.last_check && ["failed", "empty"].includes(s.last_check.outcome))) return "warn";
  return "ok";
}
export function scoutState(m: Mission, now = Date.now()): "sweeping" | "alive" | "stale" {
  if (m.scout.sweeping) return "sweeping";
  const r = m.scout.last_run; if (!r) return "stale";
  return (r.status === "succeeded" || r.status === "partial") && now - new Date(r.finished_at ?? r.started_at).getTime() < STALE_MS ? "alive" : "stale";
}
export const isNew = (b: BoardItem, now = Date.now()) => now - new Date(b.first_seen_at).getTime() < NEW_MS;

/** The response shape this page needs; anything else is shown as an error, never half-rendered. */
export function isMission(m: unknown): m is Mission {
  const x = m as Partial<Mission> | null;
  return !!x && typeof x === "object" && !!x.scout && Array.isArray(x.scout.sources) && !!x.current && Array.isArray(x.current.active) && !!x.replay;
}

/** Sweep period by state; the angle is taken from the wall clock so a 15 s refresh never makes the beam jump. */
export const SWEEP_MS = { sweeping: 4000, alive: 9000 } as const;
const R = 165;
const hashAngle = (id: string) => { let x = 7; for (const c of id) x = (x * 31 + c.charCodeAt(0)) % 3600; return x / 10; };
/** A website the scout reads: its name carries the domain, "Sherlock (audits.sherlock.xyz)". Manual channels (pasted text, operator corrections) are not swept. */
export const siteOf = (name: string) => { const m = /^(.*?)\s*\(([a-z0-9.-]+\.[a-z]{2,})\)$/i.exec(name); return m ? { label: m[1]!, domain: m[2]! } : null; };
/** A short rim label: long names keep their last two words ("Community Bug Bounty Board" → "Bounty Board"). */
export const ringLabel = (n: string) => n.length <= 14 ? n : n.split(/\s+/).slice(-2).join(" ");
const polar = (deg: number, r: number) => [Math.sin((deg * Math.PI) / 180) * r, -Math.cos((deg * Math.PI) / 180) * r] as const;
/** Animation delay so a ping fires as the beam (leading edge, clockwise from 12 o'clock) crosses `deg`. */
export const pingDelay = (deg: number, period: number, now: number) => (((deg / 360) * period - (now % period)) % period + period) % period - period;

/**
 * The scout radar: every bounty website the collector reads sits on the rim (green on schedule, amber on a failed or empty check,
 * grey when disabled or not permitted) and pings as the beam passes; bounties first seen in the last 24 hours are amber blips, nearer
 * the centre the newer they are. Beside it, each website's recorded last scan. The beam is a visualisation of the schedule: fast
 * while a collection run is recorded as running, slow while healthy, stopped when the last collection is stale.
 */
export function nextSweep(iso: string, now: number): string {
  const min = Math.round((new Date(iso).getTime() - now) / 60_000);
  return min <= 0 ? "next sweep due now" : min < 90 ? `next sweep in ${min} min` : `next sweep in ${Math.round(min / 60)} h`;
}

export function scoutStrip(m: Mission, board: Board, now = Date.now()): HTMLElement {
  const st = scoutState(m, now); const r = m.scout.last_run;
  const fresh = board.items.filter((b) => isNew(b, now));
  const sources = m.scout.sources.filter((x) => siteOf(x.name));
  const on = sources.filter((x) => sourceState(x) !== "off").length;
  const label = (x: MissionSource) => ringLabel(siteOf(x.name)?.label ?? x.name);
  const period = st === "stale" ? 0 : SWEEP_MS[st];
  const anim = (deg: number) => (period ? `animation-duration:${period}ms;animation-delay:${pingDelay(deg, period, now)}ms` : "");
  const angle = (i: number) => (360 * i) / Math.max(1, sources.length);

  const blipR = (b: BoardItem) => R * (0.2 + 0.75 * Math.min(1, Math.max(0, (now - new Date(b.first_seen_at).getTime()) / NEW_MS)));
  const target = board.items.find((b) => b.working);
  // blips are spread by the golden angle in list order (from a per-page offset), so labels never pile up at one bearing
  const shown = [...(target ? [target] : []), ...fresh.filter((b) => b !== target).slice(0, 8)];
  const base = shown.length ? hashAngle(shown[0]!.id) : 0;
  const bearing = (b: BoardItem) => (base + 137.5 * shown.indexOf(b) + 25) % 360;
  const glow = (id: string, sd: number) => s("filter", { id, x: "-60%", y: "-60%", width: "220%", height: "220%" },
    s("feGaussianBlur", { stdDeviation: sd, result: "b" }), s("feMerge", {}, s("feMergeNode", { in: "b" }), s("feMergeNode", { in: "SourceGraphic" })));
  const tag = (x: number, y: number, name: string, sub: string, cls: string) => { const right = x >= 0;
    return [s("text", { x: x + (right ? 10 : -10), y: y - 5, "text-anchor": right ? "start" : "end", class: `bl-n ${cls}` }, name),
      s("text", { x: x + (right ? 10 : -10), y: y + 7, "text-anchor": right ? "start" : "end", class: `bl-s ${cls}` }, sub)]; };
  // the beam: a leading line and a fading trail of 28 slices, drawn pointing up and rotated by CSS
  const slice = (i: number) => { const [x0, y0] = polar(-i * 2.2, R); const [x1, y1] = polar(-(i + 1) * 2.2, R);
    return s("path", { d: `M0,0 L${x0},${y0} A${R},${R} 0 0,0 ${x1},${y1} Z`, class: "trail", "fill-opacity": (0.32 * (1 - i / 28) ** 2).toFixed(3) }); };

  const svg = s("svg", { class: "mc-scope-svg", viewBox: "-250 -232 500 476", "aria-hidden": "true" },
    s("defs", {}, glow("mcGlow", 2.2), s("radialGradient", { id: "mcCore" }, s("stop", { offset: 0, "stop-color": "#3ad6f0", "stop-opacity": 0.35 }), s("stop", { offset: 1, "stop-color": "#3ad6f0", "stop-opacity": 0 }))),
    s("circle", { cx: 0, cy: 0, r: R + 30, fill: "url(#mcCore)" }),
    ...[1, 0.75, 0.5, 0.25].map((k, i) => s("circle", { cx: 0, cy: 0, r: R * k, class: i ? "ring dash" : "ring" })),
    ...Array.from({ length: 120 }, (_, i) => { const [x1, y1] = polar(i * 3, R + 2); const [x2, y2] = polar(i * 3, R + 2 + (i % 10 ? 4 : 10)); return s("line", { x1, y1, x2, y2, class: i % 10 ? "tick" : "tick major" }); }),
    s("line", { x1: -R, y1: 0, x2: R, y2: 0, class: "axis" }), s("line", { x1: 0, y1: -R, x2: 0, y2: R, class: "axis" }),
    ...["24H", "12H", "6H"].map((t, i) => s("text", { x: 4, y: -R * [1, 0.75, 0.5][i]! + 11, class: "age" }, t)),
    s("g", { class: "beam-g", style: period ? `animation-duration:${period}ms;animation-delay:${-(now % period)}ms` : "" },
      ...Array.from({ length: 28 }, (_, i) => slice(i)), s("line", { x1: 0, y1: 0, x2: 0, y2: -R, class: "lead", filter: "url(#mcGlow)" })),
    ...shown.filter((b) => b !== target).map((b, i) => { const a = bearing(b); const [x, y] = polar(a, blipR(b));
      return s("g", { class: "blip" }, s("title", {}, `${b.project} · ${money(b.reward)} · first seen ${relativeTime(b.first_seen_at)}`),
        s("circle", { cx: x, cy: y, r: 6, class: "halo", style: anim(a) }), s("circle", { cx: x, cy: y, r: 4, class: "dot", filter: "url(#mcGlow)" }),
        ...(i < 5 ? tag(x, y, b.project, `NEW · ${money(b.reward).toUpperCase()}`, "new") : [])); }),
    ...(target ? (() => { const a = bearing(target); const [x, y] = polar(a, R * 0.42);
      return [s("g", { class: "lock" }, s("title", {}, `${target.project}: being investigated`),
        s("circle", { cx: x, cy: y, r: 5.5, class: "dot", filter: "url(#mcGlow)" }),
        s("g", { class: "reticle", transform: `translate(${x} ${y})` }, ...[0, 90, 180, 270].map((r) => s("path", { d: "M-16,-8 L-16,-16 L-8,-16", transform: `rotate(${r})` }))),
        ...tag(x + 8, y, target.project, `INVESTIGATING · ${money(target.reward).toUpperCase()}`, "lock"))]; })() : []),
    ...sources.map((src, i) => { const a = angle(i); const [x, y] = polar(a, R); const state = sourceState(src); const sn = Math.sin((a * Math.PI) / 180); const cs = Math.cos((a * Math.PI) / 180);
      const ly = y + (cs < -0.3 ? 24 : -16), lx = x + (Math.abs(sn) > 0.9 ? -Math.sign(sn) * 4 : 0);
      return s("g", { class: `node ${state}` }, s("title", {}, `${src.name}: ${src.last_check ? `${src.last_check.outcome}, ${relativeTime(src.last_check.started_at)}` : "never checked"}`),
        s("circle", { cx: x, cy: y, r: 13, class: "ping", style: state === "off" ? "" : anim(a) }),
        s("circle", { cx: x, cy: y, r: 9, class: "ring-n" }), s("circle", { cx: x, cy: y, r: 3.5, class: "core" }),
        s("text", { x: lx, y: ly, "text-anchor": sn > 0.9 ? "end" : sn < -0.9 ? "start" : "middle" }, label(src).toUpperCase())); }),
    s("polygon", { points: Array.from({ length: 6 }, (_, i) => `${12 * Math.cos(i * Math.PI / 3 + Math.PI / 6)},${12 * Math.sin(i * Math.PI / 3 + Math.PI / 6)}`).join(" "), class: "hub", filter: "url(#mcGlow)" }),
    s("circle", { cx: 0, cy: 0, r: 3, class: "hub-dot" }),
    s("text", { x: 0, y: R + 52, "text-anchor": "middle", class: "caption" }, `SCOUT · HOURLY SWEEP · ${m.scout.totals.programmes} PROGRAMMES`));

  const feed = h("ul", { class: "mc-feed" }, ...sources.map((src, i) => { const c = src.last_check; const state = sourceState(src);
    return h("li", { class: `fd ${state}`, style: state === "off" ? "" : anim(angle(i)) },
      h("span", { class: "fd-n" }, label(src), h("small", {}, ` ${siteOf(src.name)?.domain ?? ""}`)),
      h("span", { class: "fd-s" }, state === "off" ? (src.enabled ? src.access_status.replace(/_/g, " ") : "disabled")
        : c ? `${c.outcome} ${relativeTime(c.started_at)}${c.listings_extracted !== null ? ` · ${c.listings_extracted} listings` : ""}${c.programs_added ? ` · +${c.programs_added} new` : ""}` : "not scanned yet")); }));

  return h("div", { class: `mc-scout is-${st}` },
    h("div", { class: "mc-scope", role: "img", "aria-label": st === "sweeping" ? "Scout collecting now" : st === "alive" ? "Scout on schedule" : "Scout stale" },
      svg),
    h("div", { class: "mc-scout-txt" },
      h("div", { class: "st1" }, st === "sweeping" ? `SCOUT · SWEEPING ${on} SOURCES` : st === "alive" ? `SCOUT · ${on} SOURCES · ON SCHEDULE` : "SCOUT · STALE"),
      h("div", { class: `st2${fresh.length ? " found" : ""}` }, fresh.length ? `+ new: ${fresh.slice(0, 2).map((b) => `${b.project} · ${money(b.reward)}`).join(" · ")}${fresh.length > 2 ? ` +${fresh.length - 2}` : ""}`
        : r ? `last scan ${relativeTime(r.started_at)} · ${r.status}${r.started_by === "api-watchdog" ? " (watchdog)" : ""} · ${m.scout.totals.new_7d} new this week` : "no scan recorded yet"),
      feed,
      m.scout.next_due_at ? h("div", { class: "small muted" }, nextSweep(m.scout.next_due_at, now)) : null));
}

function phases(step: string | null, live: boolean): HTMLElement {
  const k = STEPS.findIndex(([key]) => key === step);
  return h("div", { class: "mc-ph" }, ...STEPS.map(([, label], i) => h("span", { class: i < k ? "done" : i === k ? (live ? "run" : "wait") : "" }, label)));
}

export function bountyRow(b: BoardItem, rank: number, top: number, now: number, onPick: (b: BoardItem) => void): HTMLElement {
  const pct = b.priority !== null && top > 0 ? Math.max(3, Math.round((b.priority / top) * 100)) : 0;
  const [vl, vt] = VERIF[b.verification] ?? [b.verification.replace(/_/g, " "), "grey"];
  const fresh = isNew(b, now);
  const li = h("li", { class: `mc-row${b.working ? " is-active" : ""}${fresh ? " is-new" : ""}`, style: `animation-delay:${Math.min(rank, 15) * 45}ms` },
    h("span", { class: "rk" }, String(rank)),
    h("span", { class: "nm" }, b.project, h("small", {}, money(b.reward))),
    h("span", { class: "bar" }, h("i", { style: `width:${pct}%` })),
    h("span", { class: "chips" }, b.working ? h("span", { class: "act" }, "● WORKING") : null, fresh ? h("span", { class: "newb" }, "NEW") : null,
      h("span", { class: `tone-${vt}` }, vl), b.eligibility.tier === "eligible" && b.eligibility.engineSuitable ? h("span", { class: "tone-green" }, "eligible") : h("span", {}, b.eligibility.tier.replace(/_/g, " ")),
      b.has_repository ? h("span", { class: "tone-green" }, "repo mapped") : h("span", { class: "tone-amber" }, "no repo yet"), h("span", {}, b.priority === null ? "unscored" : `priority ${b.priority.toFixed(1)}`)),
    b.working ? phases(b.working.step, b.working.live) : null,
    b.working ? h("span", { class: "ltxt" }, workingText(b.working)) : null,
    b.working ? h("span", { class: "open" }, "TAP TO WATCH THE INVESTIGATION ▸") : null);
  li.addEventListener("click", () => onPick(b));
  li.setAttribute("role", "button"); li.setAttribute("tabindex", "0");
  li.addEventListener("keydown", (e) => { if ((e as KeyboardEvent).key === "Enter") onPick(b); });
  return li;
}

function replayRow(m: Mission): HTMLElement {
  const leads = m.replay.investigation?.leads.length ?? 0;
  const a = h("a", { class: "mc-row is-active is-replay", href: "#/mission/replay" },
    h("span", { class: "rk" }, "▶"),
    h("span", { class: "nm" }, m.replay.target.programme, h("small", {}, "recorded")),
    h("span", { class: "chips" }, h("span", { class: "rp" }, "REPLAY · NOT LIVE"), h("span", {}, "synthetic fixture"), h("span", {}, `${leads} leads`)),
    h("span", { class: "open" }, "TAP TO WATCH THE RECORDED INVESTIGATION ▸"));
  return a;
}

function sheet(b: BoardItem, close: () => void): HTMLElement {
  const [vl] = VERIF[b.verification] ?? [b.verification];
  return h("div", { class: "mc-sheet", role: "dialog", "aria-label": b.project },
    h("h2", {}, b.project, " ", h("small", {}, money(b.reward))),
    h("dl", {},
      h("dt", {}, "Priority"), h("dd", {}, b.priority === null ? "not scored" : b.priority.toFixed(1)),
      h("dt", {}, "Verification"), h("dd", {}, vl),
      h("dt", {}, "Eligibility"), h("dd", {}, b.eligibility.tier.replace(/_/g, " ")),
      h("dt", {}, "Repository"), h("dd", {}, b.has_repository ? "mapped" : "none known yet"),
      h("dt", {}, "Sources"), h("dd", {}, b.sources.join(", ") || "—"),
      h("dt", {}, "First seen"), h("dd", {}, `${relativeTime(b.first_seen_at)}`),
      h("dt", {}, "Research"), h("dd", {}, b.working ? workingText(b.working) : "not being worked on")),
    h("div", { class: "mc-sheet-actions" }, h("a", { class: "btn btn-primary", href: link("bounties", b.id) }, "Full details ▸"),
      h("button", { class: "btn", type: "button", onclick: close }, "Close")));
}

/** The pipeline summary at the top of Mission Control: the honest answer, the whole system in one picture and one "right now" line. */
export function pipelineSummary(inp: PipelineInputs): HTMLElement {
  const model = buildPipeline(inp);
  return h("section", { class: "mc-pipeline", "aria-label": "The whole system, start to finish" }, answerBanner(inp.loop, inp.now),
    h("div", { class: "pl-wrap" }, pipelineVisual(model, { cols: columnsFor(), compact: true, onSelect: () => { location.hash = "#/loop"; } })), pipelineLegend(),
    h("p", { class: "now-line" }, h("strong", {}, "Right now: "), rightNow(model, inp.loop), " ", h("a", { href: "#/loop" }, "Open the full pipeline, scoreboard and decisions ▸")));
}
export function missionBody(m: Mission, board: Board, onPick: (b: BoardItem) => void, now = Date.now(), ap: Autopilot | null = null, onToggle: (on: boolean) => void = () => undefined, pipe: PipelineInputs | null = null): HTMLElement {
  const top = board.items.find((i) => i.priority !== null)?.priority ?? 0;
  const working = board.items.filter((i) => i.working);
  return h("div", { class: "mc" },
    pipe ? pipelineSummary(pipe) : null,
    h("h2", { class: "sec-h" }, "Step 1: finding bounties (the scout)"),
    scoutStrip(m, board, now),
    ap ? autopilotStrip(ap, onToggle, now) : null,
    h("p", { class: "mc-now" }, h("span", { class: "live-dot" }), working.length ? ` WORKING ON ${working.length} · ${working.map((w) => w.project).join(", ")}`
      : ap?.control?.enabled ? " NOTHING BEING INVESTIGATED · the autopilot checks the queue every hour" : " NOTHING BEING INVESTIGATED · turn the autopilot on, or approve a pinned commit in Review"),
    h("ol", { class: "mc-list" }, ...(working.length ? [] : [h("li", {}, replayRow(m))]), ...board.items.map((b, i) => bountyRow(b, i + 1, top, now, onPick))),
    board.items.length === 0 ? h("p", { class: "muted" }, "No bounties yet. Paste a URL above, or wait for the scout.") : null,
    board.total > board.items.length ? h("p", { class: "muted small" }, `Showing the top ${board.items.length} of ${board.total}. `, h("a", { href: "#/bounties" }, "All bounties ▸")) : null);
}

export function renderMission(ctx: Ctx): HTMLElement {
  const body = h("div", {}, h("p", { class: "muted" }, "Loading…"));
  const stamp = h("span", { class: "small muted" });
  const overlay = h("div", { class: "mc-overlay" });
  const root = h("div", { class: "view" }, h("div", { class: "view-head mc-head" }, h("h1", {}, "Mission Control"), h("span", { class: "live-dot", title: "Refreshes every 15 s" }), stamp, blurb("mission")),
    body, overlay);
  const closeSheet = () => overlay.replaceChildren();
  const pick = (b: BoardItem) => { if (b.working) { location.hash = `#/mission/run/${b.working.run_id}`; return; } overlay.replaceChildren(h("div", { class: "mc-scrim", onclick: closeSheet }), sheet(b, closeSheet)); };
  let started = false;
  const toggle = (on: boolean) => { toggleAutopilot(ctx, on).then(() => load(), (e: unknown) => body.replaceChildren(errorState(e, () => void load()))); };
  const load = (): Promise<void> => Promise.all([ctx.api.get<Mission>("/v1/mission"), ctx.api.get<Board>("/v1/bounties/board"), loadAutopilot(ctx)]).then(async ([m, board, ap]) => {
    if (!isMission(m) || !board || !Array.isArray(board.items)) { body.replaceChildren(errorState(new Error("The server answered with an unrecognised Mission Control response."), () => void load())); return; }
    // the pipeline summary also reads the Brain, engine and loop records; a record that cannot be read only makes its own step say "Can't tell"
    const inp = await loadPipelineInputs(ctx, { mission: m, board, autopilot: ap });
    stamp.textContent = `updated ${exactTime(m.generated_at)}`; body.replaceChildren(missionBody(m, board, pick, Date.now(), ap, toggle, inp));
  }, (e: unknown) => body.replaceChildren(errorState(e, () => void load())));
  const tick = () => { if (started && !root.isConnected) return; if (root.isConnected) started = true; if (document.visibilityState !== "hidden" && !overlay.childElementCount) void load(); setTimeout(tick, REFRESH_MS); };
  tick();
  return root;
}
