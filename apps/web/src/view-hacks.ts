import { h } from "./dom.js";
import { chip, empty, panel } from "./components.js";
import { liveLoader } from "./live.js";
import type { Ctx } from "./ctx.js";
import { link } from "./router.js";

/**
 * The Hacks panel (migration 0055): recent exploits Grok noted from X, for the owner to read. A hack in the same kind of code as a
 * bounty raises that bounty on the list for 60 days (the list says why). Owner only (GET /v1/bounties/hacks, behind the hub login,
 * never public). Every text and link is Grok's, untrusted: rendered as text through h(), links open only in the owner's own browser,
 * without referrer or opener. Nothing here fetches anything.
 */
export type HackNote = { id: string; primary_url: string; other_urls: string[]; hack_date: string; protocol: string; amount_lost_text: string; amount_lost_usd: number | null;
  what_went_wrong: string; bug_type: string; code_kinds: string[]; vulnerable_code_url: string | null; exploit_tx_url: string | null; created_at: string };
export type HackList = { items: HackNote[]; filter: Record<string, unknown> };

const ext = (href: string, text: string) => /^https?:\/\//i.test(href) ? h("a", { class: "link", href, target: "_blank", rel: "noopener noreferrer nofollow" }, text) : h("span", {}, text);
const day = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export function hackCard(n: HackNote): HTMLElement {
  return h("article", { class: "panel hk-card", "data-id": n.id },
    h("h3", {}, n.protocol, h("small", { class: "muted" }, ` · hacked ${day(n.hack_date)}`)),
    h("p", { class: "hk-facts" }, h("strong", {}, n.amount_lost_text ? `${n.amount_lost_text} lost` : "Amount lost not stated"), ` · ${n.bug_type}`),
    h("p", { class: "small" }, n.what_went_wrong),
    n.code_kinds.length ? h("p", { class: "small" }, "Kind of code: ", ...n.code_kinds.map((k) => chip(k, "violet"))) : null,
    h("p", { class: "small" }, ext(n.primary_url, "Write-up"),
      ...(n.vulnerable_code_url ? [" · ", ext(n.vulnerable_code_url, "Vulnerable code")] : []),
      ...(n.exploit_tx_url ? [" · ", ext(n.exploit_tx_url, "Attack transaction")] : []),
      ...n.other_urls.flatMap((u, i) => [" · ", ext(u, `Link ${i + 2}`)])));
}

export function hacksBody(d: HackList, compact = false): HTMLElement {
  if (!d.items.length) return empty("No hacks noted", compact ? "Nothing in the last 60 days." : "Grok adds exploits it sees on X here.");
  const items = compact ? d.items.slice(0, 3) : d.items;
  return h("div", { class: "hk-list" }, ...items.map(hackCard),
    compact && d.items.length > 3 ? h("p", {}, h("a", { class: "link", href: link("bounties", "hacks") }, `All ${d.items.length} from the last 60 days`)) : null);
}

/** Bounties → Hacks: last 60 days by default; "All" and "Before a date" filters. `compact`: the strip under the list. */
export function hacksTab(ctx: Ctx, compact = false): HTMLElement {
  const box = h("div", {});
  let query = "?days=60";
  const intro = "Exploits Grok noted from X. A hack in the same kind of code as a bounty moves that bounty up the list for 60 days; the list says which hack and by how much.";
  const load = liveLoader(box, () => ctx.api.get<HackList>(`/v1/bounties/hacks${query}`), (d) => hacksBody(d, compact));
  load();
  if (compact) return panel("Recent hacks (last 60 days)", [h("p", { class: "small muted" }, intro), box], { class: "hk-compact" });
  const before = h("input", { type: "date", "aria-label": "Hacked before this date" }) as HTMLInputElement;
  const pick = (q: string) => () => { query = q; load(); };
  const filters = h("div", { class: "toolbar hk-filters", role: "group", "aria-label": "Which hacks" },
    h("button", { class: "btn", type: "button", onclick: pick("?days=60") }, "Last 60 days"),
    h("button", { class: "btn", type: "button", onclick: pick("") }, "All"),
    h("label", { class: "small" }, "Hacked before ", before),
    h("button", { class: "btn", type: "button", onclick: () => { if (before.value) pick(`?before=${before.value}`)(); } }, "Show"));
  return panel("Hacks", [h("p", { class: "small muted" }, intro), filters, box]);
}
