import { h } from "./dom.js";
import { errorState } from "./components.js";
import { exactTime, relativeTime } from "./format.js";
import { link } from "./router.js";
import { REFRESH_MS } from "./live.js";
import type { Ctx } from "./ctx.js";
import type { Mission, MissionSource } from "./types.js";
import { autopilotStrip, loadAutopilot, toggleAutopilot, type Autopilot } from "./view-autopilot.js";
import { addBox, money, VERIF, workingText, type Board, type BoardItem } from "./view-bounty-board.js";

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

export function scoutStrip(m: Mission, board: Board, now = Date.now()): HTMLElement {
  const st = scoutState(m, now); const r = m.scout.last_run;
  const fresh = board.items.filter((b) => isNew(b, now));
  const on = m.scout.sources.filter((s) => sourceState(s) !== "off").length;
  return h("div", { class: `mc-scout is-${st}` },
    h("div", { class: "mc-radar", role: "img", "aria-label": st === "sweeping" ? "Scout collecting now" : st === "alive" ? "Scout on schedule" : "Scout stale" }, h("i", { class: "sw" }), fresh.length ? h("b") : null),
    h("div", { class: "mc-scout-txt" },
      h("div", { class: "st1" }, st === "sweeping" ? `SCOUT · SWEEPING ${on} SOURCES` : st === "alive" ? `SCOUT · ${on} SOURCES · ON SCHEDULE` : "SCOUT · STALE"),
      h("div", { class: `st2${fresh.length ? " found" : ""}` }, fresh.length ? `+ new: ${fresh.slice(0, 2).map((b) => `${b.project} · ${money(b.reward)}`).join(" · ")}${fresh.length > 2 ? ` +${fresh.length - 2}` : ""}`
        : r ? `last scan ${relativeTime(r.started_at)} · ${r.status}${r.started_by === "api-watchdog" ? " (watchdog)" : ""} · ${m.scout.totals.new_7d} new this week` : "no scan recorded yet")));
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

export function missionBody(m: Mission, board: Board, onPick: (b: BoardItem) => void, now = Date.now(), ap: Autopilot | null = null, onToggle: (on: boolean) => void = () => undefined): HTMLElement {
  const top = board.items.find((i) => i.priority !== null)?.priority ?? 0;
  const working = board.items.filter((i) => i.working);
  return h("div", { class: "mc" },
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
  const root = h("div", { class: "view" }, h("div", { class: "view-head mc-head" }, h("h1", {}, "Mission Control"), h("span", { class: "live-dot", title: "Refreshes every 15 s" }), stamp),
    addBox(ctx, () => { void load(); }), body, overlay);
  const closeSheet = () => overlay.replaceChildren();
  const pick = (b: BoardItem) => { if (b.working) { location.hash = `#/mission/run/${b.working.run_id}`; return; } overlay.replaceChildren(h("div", { class: "mc-scrim", onclick: closeSheet }), sheet(b, closeSheet)); };
  let started = false;
  const toggle = (on: boolean) => { toggleAutopilot(ctx, on).then(() => load(), (e: unknown) => body.replaceChildren(errorState(e, () => void load()))); };
  const load = (): Promise<void> => Promise.all([ctx.api.get<Mission>("/v1/mission"), ctx.api.get<Board>("/v1/bounties/board"), loadAutopilot(ctx)]).then(([m, board, ap]) => {
    if (!isMission(m) || !board || !Array.isArray(board.items)) { body.replaceChildren(errorState(new Error("The server answered with an unrecognised Mission Control response."), () => void load())); return; }
    stamp.textContent = `updated ${exactTime(m.generated_at)}`; body.replaceChildren(missionBody(m, board, pick, Date.now(), ap, toggle));
  }, (e: unknown) => body.replaceChildren(errorState(e, () => void load())));
  const tick = () => { if (started && !root.isConnected) return; if (root.isConnected) started = true; if (document.visibilityState !== "hidden" && !overlay.childElementCount) void load(); setTimeout(tick, REFRESH_MS); };
  tick();
  return root;
}
