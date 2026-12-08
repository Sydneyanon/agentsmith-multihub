import { h } from "./dom.js";
import { ApiError } from "./api.js";
import { chip, empty, errorState } from "./components.js";
import type { Ctx } from "./ctx.js";
import { link } from "./router.js";
import { type LiveHandle, livePanel } from "./live.js";

/**
 * The Bounties page's main tab: add a bounty by URL, then every programme in priority order. Programmes with an active research run
 * are highlighted as being worked on, with the run's current step ("live" only while a worker holds the step's lease). Tapping a row
 * opens the programme's detail. Everything comes from GET /v1/bounties/board and POST /v1/bounties/imports.
 * Since 0055 (X bounty feed) each row also says, in plain words, how far it can be trusted, who pays, whether a bond is needed,
 * when it was last seen on X, the expected profit and any boost from a recent hack; and it carries the owner's controls: "Hunt this"
 * (POST /v1/bounties/:id/hunt; a bond must be confirmed as the owner's decision) and "Dismiss" for an X entry. A link without an
 * official source is shown as plain text, never as a link.
 */
export interface BoardItem {
  id: string; project: string; key: string | null; priority: number | null; reward: number | null; status: string; verification: string;
  eligibility: { tier: string; engineSuitable: boolean }; has_repository: boolean; chains: string[]; first_seen_at: string; sources: string[];
  working: { run_id: string; status: string; repository: string; step: string | null; step_status: string | null; live: boolean; started_at: string | null } | null;
  // 0055 (all optional: an older API simply leaves them out)
  official_url?: string | null; trust?: number | null; expected_profit_usd?: number | null; hack_boost?: string | null; seen_on_x?: string | null;
  bond?: { text: string | null } | null;
  x?: { suggestion_id: string | null; status: string | null; trust_level: string | null; trust_score: number | null; trust_why: string | null; payout_model: string | null;
    bond_required: boolean; bond_text: string | null; unverified_link: string | null; poster: string | null; deadline: string | null } | null;
  hunt?: { selected: boolean; decided_by: string; decided_at: string; bond_acknowledged: boolean } | null;
}
/** What the owner can do from a row (absent in tests that only render). */
export type BoardActions = { hunt: (b: BoardItem, selected: boolean, bondAcknowledged: boolean) => void; dismiss: (b: BoardItem) => void };
export interface Board { total: number; items: BoardItem[] }
type ImportReport = { importId: string; status: string; retrieval: string; discovered: number; added: number; matched: number; updated: number; needsVerification: number;
  items: Array<{ programId: string; project: string; outcome: string }>; limitations: string[] };

const STEP: Record<string, string> = { acquire_repository: "acquiring the repository", analyze_structure: "analysing", challenge_leads: "challenging leads", build_dossier: "building the dossier", slither_scan: "running Slither", apex_shadow: "APEX exploring" };
export const money = (n: number | null): string => (n === null ? "reward not stated" : n >= 1e6 ? `$${(n / 1e6).toFixed(n % 1e6 ? 1 : 0)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}k` : `$${n}`);
export const VERIF: Record<string, [string, string]> = {
  official_confirmed: ["official", "green"], official_stale: ["official (stale)", "amber"], community_reported: ["community report", "amber"],
  social_reported: ["social post", "amber"], unverified: ["unverified", "grey"], conflicting: ["conflicting", "red"],
};

export const TRUST_WORDS: Record<string, [string, string]> = {
  official_link: ["official link", "green"], project_confirmed: ["posted by the project (confirmed on its own site)", "green"],
  project_unconfirmed: ["posted by the project (not confirmed)", "amber"], unverified: ["unverified", "grey"],
};
export const PAYOUT_WORDS: Record<string, string> = { platform_managed: "Paid through a bounty platform.", self_hosted: "The project pays directly (no platform in between)." };
const ext = (href: string, text: string) => /^https?:\/\//i.test(href) ? h("a", { class: "link", href, target: "_blank", rel: "noopener noreferrer nofollow" }, text) : h("span", {}, text);
const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
const dollars = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** "Ranked higher (+5) because of a recent hack: Example was hacked on 2026-11-25 ($2M lost) in the same kind of code (rust)" */
export function hackBoostText(line: string): string {
  const m = /^hack boost \+([\d.]+) \([^)]*\): (.*)$/.exec(line);
  return m ? `Ranked higher (+${m[1]}) because of a recent hack: ${m[2]}` : line;
}

/** The facts and owner controls under a row (0055). Nothing when the API sent none of them and there are no controls. */
export function rowExtras(b: BoardItem, act?: BoardActions): HTMLElement | null {
  const x = b.x ?? null;
  const bondText = b.bond ? (b.bond.text ?? "amount not stated") : null;
  if (!(x || b.bond || b.seen_on_x || b.expected_profit_usd != null || b.hack_boost || b.hunt || act)) return null;
  const [tl, tt] = x?.trust_level ? TRUST_WORDS[x.trust_level] ?? [x.trust_level.replace(/_/g, " "), "grey"] : [null, "grey"];
  const confirm = h("div", { class: "bb-confirm", hidden: true, role: "group", "aria-label": `Bond decision for ${b.project}` },
    h("p", {}, h("strong", {}, `This bounty requires a bond (${bondText ?? ""}).`), " Putting it up is your decision."),
    h("button", { class: "btn btn-primary", type: "button", onclick: () => act?.hunt(b, true, true) }, "Yes, hunt it: my decision"), " ",
    h("button", { class: "btn btn-quiet", type: "button", onclick: () => { confirm.hidden = true; } }, "Cancel"));
  const selected = b.hunt?.selected === true;
  const huntBtn = act ? (selected
    ? h("button", { class: "btn", type: "button", onclick: () => act.hunt(b, false, false) }, "Stop hunting")
    : h("button", { class: "btn btn-primary", type: "button", onclick: () => { if (bondText !== null) confirm.hidden = false; else act.hunt(b, true, false); } },
      bondText !== null ? "Hunt this (requires a bond: your decision)" : "Hunt this")) : null;
  const canDismiss = !!act && !!x?.suggestion_id && x.status === "listed";
  return h("div", { class: "bb-x" },
    bondText !== null ? h("p", { class: "bb-bond" }, h("strong", {}, `Requires a bond: ${bondText}`), " (money you put up to submit a finding; your decision)") : null,
    h("p", { class: "bb-facts small" },
      tl ? chip(`${tl}${x?.trust_score != null ? ` · trust ${x.trust_score}` : ""}`, tt as never) : b.trust != null ? chip(`trust ${b.trust}`, "grey") : null,
      x ? h("span", { class: x.payout_model ? "" : "muted" }, ` ${x.payout_model ? PAYOUT_WORDS[x.payout_model] ?? x.payout_model : "Who pays: not stated."}`) : null,
      b.expected_profit_usd != null ? h("span", { class: "bb-profit" }, ` Expected profit about ${dollars(b.expected_profit_usd)}.`) : null,
      b.seen_on_x ? h("span", { class: "muted" }, ` Seen on X, ${day(b.seen_on_x)}.`) : null),
    x ? h("p", { class: "small" },
      b.official_url ? ext(b.official_url, "Official page") : x.unverified_link
        ? h("span", { class: "bb-unverified" }, "Unverified link (not checked, so not clickable): ", h("span", { class: "mono" }, x.unverified_link))
        : h("span", { class: "muted" }, "No official page given: unverified."),
      x.poster ? h("span", { class: "muted" }, ` · posted on X by @${x.poster}`) : null,
      x.trust_why ? h("span", { class: "muted" }, ` · ${x.trust_why}`) : null) : null,
    b.hack_boost ? h("p", { class: "bb-hack small" }, hackBoostText(b.hack_boost)) : null,
    act ? h("div", { class: "toolbar bb-actions" },
      selected ? chip(`Selected for hunting${b.hunt?.bond_acknowledged ? " (bond accepted by you)" : ""}`, "cyan") : null,
      huntBtn,
      canDismiss ? h("button", { class: "btn btn-quiet", type: "button", onclick: () => act.dismiss(b) }, "Dismiss") : null) : null,
    act ? confirm : null);
}

export function workingText(w: NonNullable<BoardItem["working"]>): string {
  if (w.status === "awaiting_approval") return "awaiting approval";
  if (!w.step) return w.status;
  return `${STEP[w.step] ?? w.step.replace(/_/g, " ")}${w.live ? "" : w.step_status === "running" ? " (lease expired)" : " (queued)"}`;
}

export function boardRow(b: BoardItem, rank: number, top: number, flash: Set<string>, act?: BoardActions): HTMLElement {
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
          b.bond ? chip("bond required", "red") : null,
          b.has_repository ? chip("repo mapped", "green") : chip("no repo yet", "amber"),
          h("span", { class: "muted small" }, b.priority === null ? " unscored" : ` priority ${b.priority.toFixed(1)}`))),
    ),
    rowExtras(b, act));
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

export function boardBody(d: Board, flash: Set<string>, act?: BoardActions): HTMLElement {
  const top = d.items.find((i) => i.priority !== null)?.priority ?? 0;
  const working = d.items.filter((i) => i.working);
  return h("div", { class: "bb" },
    working.length ? h("p", { class: "bb-now" }, h("span", { class: "live-dot" }), ` Working on ${working.map((w) => w.project).join(", ")}`) : h("p", { class: "muted small" }, "Nothing is being worked on right now. Research starts only after the owner approves a pinned commit."),
    d.items.length === 0 ? empty("No bounties yet", "Paste a URL above, or wait for the hourly scout.") :
      h("ol", { class: "bb-list" }, ...d.items.map((b, i) => boardRow(b, i + 1, top, flash, act))),
    d.total > d.items.length ? h("p", { class: "muted small" }, `Showing the top ${d.items.length} of ${d.total}.`) : null);
}

export function boardTab(ctx: Ctx): HTMLElement {
  let flash = new Set<string>();
  const live: LiveHandle = { refresh: () => {} };
  const msg = h("div", { class: "bb-msg", role: "status" });
  const say = (node: Node | string) => msg.replaceChildren(typeof node === "string" ? h("p", { class: "small" }, node) : node);
  const act: BoardActions = {
    hunt: (b, selected, bondAcknowledged) => {
      ctx.api.post(`/v1/bounties/${b.id}/hunt`, { selected, ...(bondAcknowledged ? { bond_acknowledged: true } : {}) })
        .then(() => { say(selected ? `${b.project} is selected for hunting.` : `${b.project} is no longer selected for hunting.`); live.refresh(); }, (e: unknown) => say(errorState(e)));
    },
    dismiss: (b) => {
      if (!b.x?.suggestion_id) return;
      ctx.api.post(`/v1/bounties/suggestions/${b.x.suggestion_id}/dismiss`, {})
        .then(() => { say(`Dismissed ${b.project}. It is off the list.`); live.refresh(); }, (e: unknown) => say(errorState(e)));
    },
  };
  // live (15 s) with the shared Live/Stale line: a failed refresh keeps the last board and says it is stale
  const list = livePanel(() => ctx.api.get<Board>("/v1/bounties/board"), (d) => boardBody(d, flash, act), { handle: live, generatedAt: (d) => (d as { generated_at?: string }).generated_at ?? null });
  return h("div", { class: "bb-wrap" }, addBox(ctx, (ids) => { flash = new Set(ids); live.refresh(); }), msg, list);
}

