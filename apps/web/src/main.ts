import { renderInvestigations } from "./view-investigations.js";
import { clear, h } from "./dom.js";
import { createApi, describeError, type Api } from "./api.js";
import { clearToken, getToken, setToken } from "./session.js";
import { parseHash, type Route } from "./router.js";
import { NAV } from "./vocab.js";
import { empty } from "./components.js";
import type { Ctx } from "./ctx.js";
import { renderHome } from "./view-home.js";
import { renderProjects } from "./view-projects.js";
import { renderRepository } from "./view-repository.js";
import { renderHypotheses } from "./view-hypotheses.js";
import { renderEvidence } from "./view-evidence.js";
import { renderActivity } from "./view-activity.js";
import { renderBounties } from "./view-bounties.js";
import { ENGINE_STATE, renderControl } from "./view-control.js";
import { renderOperations } from "./view-operations.js";
import { renderCouncil } from "./view-council.js";
import { renderBrain } from "./view-brain.js";
import { renderEngines } from "./view-engines.js";
import { renderLoop } from "./view-loop.js";
import { renderMission } from "./view-mission.js";
import { renderInvestigation } from "./view-investigation.js";
import { renderReview } from "./view-review.js";
import { renderToday } from "./view-today.js";
import { renderMore } from "./view-more.js";
import { renderHunts } from "./view-hunt-reports.js";
import { renderResults } from "./view-results.js";
import { renderEngine } from "./view-engine.js";
import { REFRESH_MS } from "./live.js";
import type { EngineStatus } from "./types.js";
import { word } from "./vocab.js";

const NAV_ICON: Record<string, string> = { today: "◉", hunts: "⌖", results: "▦", more: "☰", engine: "❋", brain: "❋", loop: "↻", mission: "⌖", review: "✓", control: "◉", engines: "◬", operations: "▥", home: "◈", projects: "▤", repository: "⌥", hypotheses: "✦", evidence: "▣", activity: "≋", investigations: "⚖", bounties: "◎", council: "☷", reviews: "◐", findings: "⚑", knowledge: "❖", system: "⚙" };

function brand(): HTMLElement {
  return h("div", { class: "brand" }, h("span", { class: "brand-mark", "aria-hidden": "true" }, "A"), h("span", { class: "brand-text" }, h("strong", {}, "AgentSmith"), h("span", {}, "MultiHub")));
}

export function unlockScreen(onUnlock: (token: string) => void, note?: string): HTMLElement {
  // Mobile keyboards auto-capitalize the first letter and autocorrect, which silently corrupts a pasted/typed token; turn all of that
  // off. A show/hide toggle lets the operator verify the value on a phone where a password field hides it.
  const input = h("input", { id: "token", type: "password", autocomplete: "off", autocapitalize: "none", autocorrect: "off", spellcheck: "false", inputmode: "text", required: true, "aria-describedby": "token-help" }) as HTMLInputElement;
  const toggle = h("button", { class: "btn btn-quiet reveal", type: "button", "aria-pressed": "false",
    onclick: () => { const show = input.type === "password"; input.type = show ? "text" : "password"; toggle.setAttribute("aria-pressed", show ? "true" : "false"); toggle.textContent = show ? "Hide" : "Show"; input.focus(); } }, "Show");
  return h("main", { class: "unlock" }, h("form", { class: "unlock-card", onsubmit: (e: Event) => { e.preventDefault(); if (input.value.trim()) onUnlock(input.value.trim()); } },
    brand(), h("h1", {}, "Private research hub"), note ? h("p", { class: "callout callout-warn", role: "alert" }, note) : null,
    h("label", { for: "token" }, "Access token"), h("div", { class: "token-row" }, input, toggle),
    h("p", { id: "token-help", class: "muted small" }, "The token is kept in this tab only and is sent to this server as a bearer token. It is never placed in a URL."),
    h("button", { class: "btn btn-primary", type: "submit" }, "Unlock")));
}

/** Which of the five places a route belongs to: Bounties → Report is the Hunts tab's list; every other page is reached from More. */
export function navSection(route: Route): "today" | "bounties" | "hunts" | "results" | "more" {
  if (route.name === "today" || route.name === "hunts" || route.name === "results") return route.name;
  if (route.name === "bounties") return route.id === "reports" ? "hunts" : "bounties";
  return "more";
}

function shell(route: Route, content: HTMLElement, lock: () => void, healthChip: HTMLElement): HTMLElement {
  const activeId = navSection(route);
  const item = (n: (typeof NAV)[number], compact: boolean) => n.later
    ? h("span", { class: "nav-item nav-later", title: `Built in ${n.later}` }, h("span", { class: "nav-icon", "aria-hidden": "true" }, NAV_ICON[n.id]), h("span", {}, n.label), compact ? null : h("small", {}, n.later))
    : h("a", { class: `nav-item${activeId === n.id ? " is-active" : ""}`, href: n.hash, "aria-current": activeId === n.id ? "page" : null }, h("span", { class: "nav-icon", "aria-hidden": "true" }, NAV_ICON[n.id]), h("span", {}, compact ? (n.short ?? n.label) : n.label));
  return h("div", { class: "app" },
    h("nav", { class: "sidebar", "aria-label": "Primary" }, brand(), h("ul", {}, ...NAV.filter((n) => !n.hidden).map((n) => h("li", {}, item(n, false))))),
    h("div", { class: "main" },
      h("header", { class: "topbar" }, h("span", { class: "workspace" }, h("span", { class: "ws-long" }, "Private research workspace"), h("span", { class: "ws-short" }, "MultiHub")), healthChip, h("button", { class: "btn btn-quiet", type: "button", onclick: lock, "aria-label": "Lock the hub" }, "Lock")),
      h("main", { id: "content", class: "content" }, content)),
    h("nav", { class: "tabbar", "aria-label": "Primary (mobile)" }, ...NAV.filter((n) => !n.later && !n.desktopOnly && !n.hidden).map((n) => item(n, true))));
}

function laterView(sub: string | undefined): HTMLElement {
  const n = NAV.find((x) => x.id === sub);
  return h("div", { class: "view" }, h("div", { class: "view-head" }, h("h1", {}, n?.label ?? "Not available")),
    empty(`${n?.label ?? "This section"} is not built`, `It depends on ${n?.later ?? "later work"} and has no backend yet. Nothing is shown rather than placeholder content.`, n?.later));
}

export function renderRoute(ctx: Ctx, route: Route): HTMLElement {
  switch (route.name) {
    case "today": return renderToday(ctx);
    case "hunts": return renderHunts(ctx, route.id);
    case "results": return renderResults(ctx);
    case "more": return renderMore();
    case "mission": return route.id === "run" && route.sub ? renderInvestigation(ctx, { run: route.sub }) : route.id === "replay" ? renderInvestigation(ctx, { replay: true }) : renderMission(ctx);
    case "review": return renderReview(ctx);
    case "control": return renderControl(ctx);
    case "operations": return renderOperations(ctx, route.query);
    case "engines": return renderEngines(ctx, route.id);
    case "home": return renderHome(ctx);
    case "projects": return renderProjects(ctx, route.id, route.query);
    case "repository": return renderRepository(ctx, route.id, route.query);
    case "hypotheses": return renderHypotheses(ctx, route.id, route.query);
    case "evidence": return renderEvidence(ctx, route.id, route.query);
    case "activity": return renderActivity(ctx, route.query);
    case "bounties": return renderBounties(ctx, route.id, route.sub, route.query);
    case "investigations": return renderInvestigations(ctx, route.query);
    case "council": return renderCouncil(ctx, route.id);
    case "brain": return renderBrain(ctx, route.id, route.sub);
    case "loop": return renderLoop(ctx);
    case "engine": return renderEngine(ctx);
    default: return laterView(route.sub);
  }
}

/** The top-bar engine chip: engine state from GET /v1/engine/status, refreshed while visible; stops when the chip leaves the page. */
async function healthChip(api: Api): Promise<HTMLElement> {
  const el = h("a", { class: "health-chip tone-grey", href: "#/control" }, "Engine: checking…");
  let seen = false;
  const refresh = () => {
    if (seen && !el.isConnected) return;
    if (el.isConnected) seen = true;
    if (document.visibilityState !== "hidden") api.get<EngineStatus>("/v1/engine/status").then((s) => {
      if (!s?.engine) { el.className = "health-chip tone-grey"; el.textContent = "Engine: no status"; return; }
      // a state this client does not know reads as plain "busy", never as an error (Grok: "running (unrecognised)" read as a fault)
      const w = Object.prototype.hasOwnProperty.call(ENGINE_STATE, s.engine.state) ? word(ENGINE_STATE, s.engine.state) : { label: "Busy", tone: "cyan" as const, hint: `state "${s.engine.state}"` };
      el.className = `health-chip tone-${w.tone}`;
      el.textContent = `Engine: ${w.label.toLowerCase()}${s.data_kind === "synthetic" ? " · SYNTHETIC" : ""}`;
      el.title = `Server time ${s.generated_at}`;
    }, (e: unknown) => { el.className = "health-chip tone-amber"; el.textContent = `Engine: ${describeError(e).title}`; });
    setTimeout(refresh, REFRESH_MS);
  };
  refresh();
  return el;
}

export function boot(root: HTMLElement): void {
  let unlockNote: string | undefined;
  const api = createApi({ getToken, onUnauthorized: () => { clearToken(); unlockNote = "The access token was rejected. Enter it again."; draw(); }, onRetry: wakingNotice });
  const ctx: Ctx = { api, go: (hash) => { if (location.hash === hash) draw(); else location.hash = hash; } };
  function draw(): void {
    clear(root);
    if (!getToken()) { root.append(unlockScreen((t) => { setToken(t); unlockNote = undefined; draw(); }, unlockNote)); return; }
    const route = parseHash(location.hash);
    void healthChip(api).then((chipEl) => {
      clear(root);
      root.append(shell(route, renderRoute(ctx, route), () => { clearToken(); unlockNote = undefined; draw(); }, chipEl));
      // Today's header carries the engine chip itself (the mock: "Today" and the chip on one line); the top bar keeps it everywhere else
      root.querySelector(".td-chip-slot")?.append(chipEl);
      document.title = `${route.name === "operations" ? "Operations" : NAV.find((n) => n.id === (route.name === "later" ? route.sub : route.name))?.label ?? "Hub"} · AgentSmith MultiHub`;
      window.scrollTo(0, 0);
    });
  }
  window.addEventListener("hashchange", draw);
  draw();
}

const mountPoint = typeof document !== "undefined" ? document.getElementById("app") : null;
if (mountPoint) boot(mountPoint);

/** A small fixed notice while reads are being retried (the database wakes from a pause in up to ~25 s). */
let wakingRetries = 0;
function wakingNotice(attempt: number): void {
  wakingRetries = Math.max(0, wakingRetries + (attempt === 0 ? -1 : attempt === 1 ? 1 : 0));
  let el = document.getElementById("waking-notice");
  if (wakingRetries === 0) { el?.remove(); return; }
  if (!el) {
    el = document.createElement("div");
    el.id = "waking-notice";
    el.setAttribute("role", "status");
    el.style.cssText = "position:fixed;left:50%;bottom:16px;transform:translateX(-50%);padding:8px 14px;border-radius:8px;background:#3a2f0b;color:#ffe9a8;font-size:14px;z-index:1000;max-width:calc(100vw - 32px)";
    document.body.append(el);
  }
  el.textContent = "The backend is waking up. Retrying for up to 30 seconds…";
}
