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
 * Since 0055 (X bounty feed) a programme also carries, in plain words, how far it can be trusted, who pays, whether a bond is needed,
 * when it was last seen on X, the expected profit and any boost from a recent hack, plus the owner's controls: "Hunt this"
 * (POST /v1/bounties/:id/hunt; a bond must be confirmed as the owner's decision) and "Dismiss" for an X entry. A link without an
 * official source is shown as plain text, never as a link.
 * One row, two pages (TSK, 9 Dec 2026): Mission Control and this tab draw the same row (boardRow). The row is only the name, the
 * reward, the bar and the chips; everything else (the facts above, the controls, the summary) is in the sheet that opens when the
 * row is tapped (bountySheet), with "Full details" leading to the programme's page.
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

/** What a page adds to the shared row: Mission Control marks a bounty first seen in the last day and shows the steps of a live run;
 * Today asks for the slim card (name, amount, at most two chips; no rank, bar or priority). */
export type RowMore = { fresh?: boolean; under?: Array<Node | null>; slim?: boolean };
const relDay = (iso: string) => { const d = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000); return d <= 0 ? "today" : d === 1 ? "1 day ago" : `${d} days ago`; };

export type ChipKey = "working" | "new" | "hunting" | "source" | "verification" | "eligibility" | "bond" | "repo" | "hack";
/** Where a bounty was seen, in plain words. "x-scout" is the X feed that Grok posts (suggestions.ts). Unknown keys show as they are. */
export const GROK_SOURCE = "x-scout";
const SOURCE_NAME: Record<string, string> = { [GROK_SOURCE]: "X · Grok", sherlock: "Sherlock", "sherlock-app": "Sherlock", hackenproof: "HackenProof", immunefi: "Immunefi", cantina: "Cantina",
  code4rena: "Code4rena", "web-import": "pasted link", "text-import": "pasted text", operator: "added by hand" };
export const sourceName = (key: string): string => SOURCE_NAME[key] ?? key;
export const fromGrok = (b: { sources: string[] }): boolean => b.sources.includes(GROK_SOURCE);
/** Every chip a row can carry, keyed, computed once (the full row and the slim card both read this). */
export function rowChips(b: BoardItem, more: RowMore = {}): Partial<Record<ChipKey, HTMLElement>> {
  const [vl, vt] = VERIF[b.verification] ?? [b.verification.replace(/_/g, " "), "grey"];
  const boost = b.hack_boost ? /^hack boost \+([\d.]+)/.exec(b.hack_boost)?.[1] ?? null : null;
  const out: Partial<Record<ChipKey, HTMLElement>> = {
    verification: chip(vl, vt as never),
    eligibility: b.eligibility.tier === "eligible" && b.eligibility.engineSuitable ? chip("eligible", "green") : chip(b.eligibility.tier.replace(/_/g, " "), "grey"),
    repo: b.has_repository ? chip("repo mapped", "green") : chip("no repo yet", "amber"),
  };
  if (fromGrok(b)) out.source = chip(sourceName(GROK_SOURCE), "violet");
  else if (b.sources.length) out.source = chip(sourceName(b.sources[0]!), "grey");
  if (b.working) out.working = chip(`● working · ${workingText(b.working)}`, "cyan");
  if (more.fresh) out.new = h("span", { class: "bb-newb" }, "NEW");
  if (b.hunt?.selected) out.hunting = chip("hunting", "cyan");
  if (b.bond) out.bond = chip("bond required", "red");
  if (boost) out.hack = chip(`recent hack +${boost}`, "amber");
  return out;
}
/** The full row's chip order, and the slim card's order of importance (it shows the first two present). */
export const FULL_CHIPS: ChipKey[] = ["working", "new", "hunting", "source", "verification", "eligibility", "bond", "repo", "hack"];
export const SLIM_CHIPS: ChipKey[] = ["working", "hunting", "hack", "bond", "repo"];
export const SLIM_MAX = 2;

/**
 * One bounty in the list: rank, name, reward, priority bar and chips. No facts or buttons underneath: with onPick a tap opens the
 * sheet (bountySheet); without it the row is a plain link to the programme's page. `more.slim` gives Today's card: the name, the
 * amount on the right, and at most two chips chosen by importance (the same chips, from rowChips).
 */
export function boardRow(b: BoardItem, rank: number, top: number, flash: Set<string>, onPick?: (b: BoardItem) => void, more: RowMore = {}): HTMLElement {
  const pct = b.priority !== null && top > 0 ? Math.max(3, Math.round((b.priority / top) * 100)) : 0;
  const chips = rowChips(b, more);
  const pick = (order: ChipKey[], max = order.length) => order.map((k) => chips[k]).filter((c): c is HTMLElement => !!c).slice(0, max);
  const cls = `bb-row${more.slim ? " is-slim" : ""}${b.working ? " is-working" : ""}${flash.has(b.id) ? " is-new" : ""}${more.fresh ? " is-fresh" : ""}`;
  const a = { href: link("bounties", b.id), onclick: onPick ? (e: Event) => { e.preventDefault(); onPick(b); } : undefined };
  if (more.slim) return h("li", { class: cls, style: `animation-delay:${Math.min(rank, 20) * 30}ms` },
    h("a", a, h("span", { class: "bb-main" }, h("span", { class: "bb-name" }, b.project), h("span", { class: "bb-meta" }, ...pick(SLIM_CHIPS, SLIM_MAX)), ...(more.under ?? [])),
      h("span", { class: `bb-amt${b.reward === null ? " is-none" : ""}` }, money(b.reward))));
  return h("li", { class: cls, style: `animation-delay:${Math.min(rank, 20) * 30}ms` },
    h("a", a,
      h("span", { class: "bb-rank" }, String(rank)),
      h("span", { class: "bb-main" },
        h("span", { class: "bb-name" }, b.project, h("small", {}, ` ${money(b.reward)}`)),
        h("span", { class: "bb-bar" }, h("span", { class: "bb-fill", style: `width:${pct}%` })),
        h("span", { class: "bb-meta" }, ...pick(FULL_CHIPS),
          h("span", { class: "muted small" }, b.priority === null ? " unscored" : ` priority ${b.priority.toFixed(1)}`)),
        ...(more.under ?? [])),
    ));
}

/** The sheet a tapped row opens: the X facts and the owner's controls (rowExtras), a short summary, then the way to the full page. */
export function bountySheet(b: BoardItem, close: () => void, act?: BoardActions): HTMLElement {
  const [vl] = VERIF[b.verification] ?? [b.verification.replace(/_/g, " ")];
  return h("div", { class: "mc-sheet bb-sheet", role: "dialog", "aria-label": b.project },
    h("h2", {}, b.project, " ", h("small", {}, money(b.reward))),
    rowExtras(b, act),
    h("dl", {},
      h("dt", {}, "Priority"), h("dd", {}, b.priority === null ? "not scored" : b.priority.toFixed(1)),
      h("dt", {}, "Verification"), h("dd", {}, vl),
      h("dt", {}, "Eligibility"), h("dd", {}, b.eligibility.tier.replace(/_/g, " ")),
      h("dt", {}, "Repository"), h("dd", {}, b.has_repository ? "mapped" : "none known yet"),
      h("dt", {}, "Chains"), h("dd", {}, b.chains.join(", ") || "not stated"),
      h("dt", {}, "Sources"), h("dd", {}, [...new Set(b.sources.map(sourceName))].join(", ") || "none"),
      h("dt", {}, "First seen"), h("dd", {}, relDay(b.first_seen_at)),
      h("dt", {}, "Research"), h("dd", {}, b.working ? workingText(b.working) : "not being worked on")),
    h("div", { class: "mc-sheet-actions" }, h("a", { class: "btn btn-primary", href: link("bounties", b.id), onclick: close }, "Full details ▸"),
      h("button", { class: "btn", type: "button", onclick: close }, "Close")));
}

/** The overlay both pages hang the sheet in: a scrim that closes it, then the sheet. */
export function sheetOverlay(): { el: HTMLElement; open: (sheet: HTMLElement) => void; close: () => void; isOpen: () => boolean } {
  const el = h("div", { class: "mc-overlay" });
  const close = () => el.replaceChildren();
  return { el, close, isOpen: () => el.childElementCount > 0, open: (sheet) => el.replaceChildren(h("div", { class: "mc-scrim", onclick: close }), sheet) };
}

/** The owner's controls, shared by both pages: each closes the sheet, says what happened and refreshes the list. */
export function boardActions(ctx: Ctx, say: (node: Node | string) => void, refresh: () => void, close: () => void): BoardActions {
  return {
    hunt: (b, selected, bondAcknowledged) => {
      ctx.api.post(`/v1/bounties/${b.id}/hunt`, { selected, ...(bondAcknowledged ? { bond_acknowledged: true } : {}) })
        .then(() => { close(); say(selected ? `${b.project} is selected for hunting.` : `${b.project} is no longer selected for hunting.`); refresh(); }, (e: unknown) => { close(); say(errorState(e)); });
    },
    dismiss: (b) => {
      if (!b.x?.suggestion_id) return;
      ctx.api.post(`/v1/bounties/suggestions/${b.x.suggestion_id}/dismiss`, {})
        .then(() => { close(); say(`Dismissed ${b.project}. It is off the list.`); refresh(); }, (e: unknown) => { close(); say(errorState(e)); });
    },
  };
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

/** "Grok's picks" filter: kept for the tab's lifetime, off on load */
export type BoardFilter = { grokOnly: boolean; toggle?: () => void };
export function boardBody(d0: Board, flash: Set<string>, onPick?: (b: BoardItem) => void, filter?: BoardFilter): HTMLElement {
  const grok = d0.items.filter(fromGrok).length;
  const d = filter?.grokOnly ? { ...d0, items: d0.items.filter(fromGrok) } : d0;
  const top = d.items.find((i) => i.priority !== null)?.priority ?? 0;
  const working = d.items.filter((i) => i.working);
  return h("div", { class: "bb" },
    working.length ? h("p", { class: "bb-now" }, h("span", { class: "live-dot" }), ` Working on ${working.map((w) => w.project).join(", ")}`) : h("p", { class: "muted small" }, "Nothing is being worked on right now. Research starts only after the owner approves a pinned commit."),
    filter?.toggle ? h("p", { class: "bb-filter" }, h("button", { class: `btn${filter.grokOnly ? " btn-primary" : ""}`, type: "button", "aria-pressed": String(filter.grokOnly), onclick: filter.toggle },
      filter.grokOnly ? `Grok's picks from X (${grok}) · show all` : `Only Grok's picks from X (${grok})`)) : null,
    d.items.length === 0 ? (filter?.grokOnly ? empty("None of the listed bounties came from Grok's X feed", "Tap the button above to show all.") : empty("No bounties yet", "Paste a URL above, or wait for the hourly scout.")) :
      h("ol", { class: "bb-list" }, ...d.items.map((b, i) => boardRow(b, i + 1, top, flash, onPick))),
    d0.total > d0.items.length ? h("p", { class: "muted small" }, `${filter?.grokOnly ? "Filtered from" : "Showing"} the top ${d0.items.length} of ${d0.total}.`) : null);
}

export function boardTab(ctx: Ctx): HTMLElement {
  let flash = new Set<string>();
  const live: LiveHandle = { refresh: () => {} };
  const msg = h("div", { class: "bb-msg", role: "status" });
  const say = (node: Node | string) => msg.replaceChildren(typeof node === "string" ? h("p", { class: "small" }, node) : node);
  const overlay = sheetOverlay();
  const act = boardActions(ctx, say, () => live.refresh(), overlay.close);
  const pick = (b: BoardItem) => overlay.open(bountySheet(b, overlay.close, act));
  const filter: BoardFilter = { grokOnly: false, toggle: () => { filter.grokOnly = !filter.grokOnly; live.refresh(); } };
  // live (15 s) with the shared Live/Stale line: a failed refresh keeps the last board and says it is stale
  const list = livePanel(() => ctx.api.get<Board>("/v1/bounties/board"), (d) => boardBody(d, flash, pick, filter), { handle: live, generatedAt: (d) => (d as { generated_at?: string }).generated_at ?? null });
  return h("div", { class: "bb-wrap" }, addBox(ctx, (ids) => { flash = new Set(ids); live.refresh(); }), msg, list, overlay.el);
}
