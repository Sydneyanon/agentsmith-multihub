import { h } from "./dom.js";
import { ApiError } from "./api.js";
import { chip, empty, errorState } from "./components.js";
import type { Ctx } from "./ctx.js";
import { link } from "./router.js";
import { REFRESH_MS } from "./live.js";

/**
 * The Bounties page's main tab: add a bounty by URL, then every programme in priority order. Programmes with an active research run
 * are highlighted as being worked on, with the run's current step ("live" only while a worker holds the step's lease). Tapping a row
 * opens the programme's detail. Everything comes from GET /v1/bounties/board and POST /v1/bounties/imports.
 */
export interface BoardItem {
  id: string; project: string; key: string | null; priority: number | null; reward: number | null; status: string; verification: string;
  eligibility: { tier: string; engineSuitable: boolean }; has_repository: boolean; chains: string[]; first_seen_at: string; sources: string[];
  working: { run_id: string; status: string; repository: string; step: string | null; step_status: string | null; live: boolean; started_at: string | null } | null;
}
export interface Board { total: number; items: BoardItem[] }
type ImportReport = { importId: string; status: string; retrieval: string; discovered: number; added: number; matched: number; updated: number; needsVerification: number;
  items: Array<{ programId: string; project: string; outcome: string }>; limitations: string[] };

const STEP: Record<string, string> = { acquire_repository: "acquiring the repository", analyze_structure: "analysing", challenge_leads: "challenging leads", build_dossier: "building the dossier", slither_scan: "running Slither", apex_shadow: "APEX exploring" };
export const money = (n: number | null): string => (n === null ? "reward not stated" : n >= 1e6 ? `$${(n / 1e6).toFixed(n % 1e6 ? 1 : 0)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}k` : `$${n}`);
export const VERIF: Record<string, [string, string]> = {
  official_confirmed: ["official", "green"], official_stale: ["official (stale)", "amber"], community_reported: ["community report", "amber"],
  social_reported: ["social post", "amber"], unverified: ["unverified", "grey"], conflicting: ["conflicting", "red"],
};

export function workingText(w: NonNullable<BoardItem["working"]>): string {
  if (w.status === "awaiting_approval") return "awaiting approval";
  if (!w.step) return w.status;
  return `${STEP[w.step] ?? w.step.replace(/_/g, " ")}${w.live ? "" : w.step_status === "running" ? " (lease expired)" : " (queued)"}`;
}

export function boardRow(b: BoardItem, rank: number, top: number, flash: Set<string>): HTMLElement {
  const pct = b.priority !== null && top > 0 ? Math.max(3, Math.round((b.priority / top) * 100)) : 0;
  const [vl, vt] = VERIF[b.verification] ?? [b.verification.replace(/_/g, " "), "grey"];
  return h("li", { class: `bb-row${b.working ? " is-working" : ""}${flash.has(b.id) ? " is-new" : ""}`, style: `animation-delay:${Math.min(rank, 20) * 30}ms` },
    h("a", { href: link("bounties", b.id) },
      h("span", { class: "bb-rank" }, String(rank)),
      h("span", { class: "bb-main" },
        h("span", { class: "bb-name" }, b.project, h("small", {}, ` ${money(b.reward)}`)),
        h("span", { class: "bb-bar" }, h("span", { class: "bb-fill", style: `width:${pct}%` })),
        h("span", { class: "bb-meta" },
          b.working ? chip(`● working · ${workingText(b.working)}`, "cyan") : null,
          chip(vl, vt as never),
          b.eligibility.tier === "eligible" && b.eligibility.engineSuitable ? chip("eligible", "green") : chip(b.eligibility.tier.replace(/_/g, " "), "grey"),
          b.has_repository ? chip("repo mapped", "green") : chip("no repo yet", "amber"),
          h("span", { class: "muted small" }, b.priority === null ? " unscored" : ` priority ${b.priority.toFixed(1)}`))),
    ));
}

export function addBox(ctx: Ctx, onAdded: (ids: string[]) => void): HTMLElement {
  const url = h("input", { type: "url", placeholder: "Paste a bounty URL (programme page, post, roundup…)", autocomplete: "off", "aria-label": "Bounty URL", required: true });
  const btn = h("button", { class: "btn btn-primary", type: "submit" }, "Add");
  const out = h("div", { class: "bb-result", role: "status" });
  const form = h("form", { class: "bb-add", onsubmit: (e: Event) => {
    e.preventDefault();
    const v = url.value.trim(); if (!v) return;
    btn.setAttribute("disabled", ""); out.replaceChildren(h("span", { class: "muted small" }, "Reading the page and organising what it finds…"));
    ctx.api.post<ImportReport>("/v1/bounties/imports", { url: v }).then((r) => { out.replaceChildren(resultLine(r)); url.value = ""; onAdded(r.items.map((i) => i.programId)); },
      (err: unknown) => { const b = err instanceof ApiError ? (err.body as ImportReport | { error: string; message?: string } | undefined) : undefined;
        out.replaceChildren(b && "importId" in b ? resultLine(b) : b && "message" in b && b.message ? h("span", { class: "bb-err" }, `${b.error}: ${b.message}`) : errorState(err)); })
      .finally(() => btn.removeAttribute("disabled"));
  } }, h("div", { class: "bb-add-row" }, url, btn), out,
    h("a", { class: "muted small", href: link("bounties", "import") }, "Paste text instead, or see past imports ▸"));
  return form;
}

export function resultLine(r: ImportReport): HTMLElement {
  if (r.status === "failed" || r.status === "blocked") return h("span", { class: "bb-err" }, `Not added: ${r.retrieval || r.status}${r.limitations[0] ? ` · ${r.limitations[0]}` : ""}`);
  return h("span", {}, chip(r.status, r.status === "succeeded" ? "green" : "amber"),
    ` Found ${r.discovered} · ${r.added} new · ${r.matched} already known${r.needsVerification ? ` · ${r.needsVerification} need verification` : ""}`,
    ...r.items.slice(0, 5).map((i) => h("a", { class: "bb-found", href: link("bounties", i.programId) }, `${i.project} (${i.outcome})`)));
}

export function boardBody(d: Board, flash: Set<string>): HTMLElement {
  const top = d.items.find((i) => i.priority !== null)?.priority ?? 0;
  const working = d.items.filter((i) => i.working);
  return h("div", { class: "bb" },
    working.length ? h("p", { class: "bb-now" }, h("span", { class: "live-dot" }), ` Working on ${working.map((w) => w.project).join(", ")}`) : h("p", { class: "muted small" }, "Nothing is being worked on right now. Research starts only after the owner approves a pinned commit."),
    d.items.length === 0 ? empty("No bounties yet", "Paste a URL above, or wait for the hourly scout.") :
      h("ol", { class: "bb-list" }, ...d.items.map((b, i) => boardRow(b, i + 1, top, flash))),
    d.total > d.items.length ? h("p", { class: "muted small" }, `Showing the top ${d.items.length} of ${d.total}.`) : null);
}

export function boardTab(ctx: Ctx): HTMLElement {
  const list = h("div", {}, h("p", { class: "muted" }, "Loading…"));
  let flash = new Set<string>();
  const root = h("div", { class: "bb-wrap" });
  let started = false;
  const load = () => ctx.api.get<Board>("/v1/bounties/board").then((d) => list.replaceChildren(boardBody(d, flash)), (e: unknown) => list.replaceChildren(errorState(e, load)));
  const tick = () => { if (started && !root.isConnected) return; if (root.isConnected) started = true; if (document.visibilityState !== "hidden") void load(); setTimeout(tick, REFRESH_MS); };
  root.append(addBox(ctx, (ids) => { flash = new Set(ids); void load(); }), list);
  tick();
  return root;
}

