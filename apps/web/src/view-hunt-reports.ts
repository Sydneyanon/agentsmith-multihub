import { clear, h } from "./dom.js";
import { badge, empty, errorState, panel } from "./components.js";
import { liveLoader } from "./live.js";
import type { Ctx } from "./ctx.js";
import { exactTime, relativeTime } from "./format.js";
import { link } from "./router.js";
import { HUNT_PROOF, HUNT_SEVERITY, HUNT_STATUS, word } from "./vocab.js";

/**
 * The Report tab (migration 0054): one plain-English report per bounty from the scheduled Claude hunting session, for the owner to
 * read before deciding whether to submit anything himself. Read only: nothing here submits, hunts or fetches.
 * Reports hold UNSUBMITTED vulnerability details: they come only from the owner routes (GET /v1/bounties/reports...), behind the hub
 * login, and never from the public bounty page or feed. Every text in a report is the session's, untrusted: rendered as text through
 * h() (no HTML), and the contest link opens only in the owner's own browser, without referrer or opener.
 */
export type HuntClaim = { title: string; severity: string; plain: string; proof: string; proof_command?: string; est_payout_usd?: number; crowding?: string };
export type HuntReport = { id: string; slug: string; version: number; title: string; platform: string; contest_url: string; status: string; pool_usd: number | null;
  est_payout_usd: number | null; summary: string; claims: HuntClaim[]; tokens_used: number | null; created_at: string; proven_claims: number; total_claims: number };
export type HuntReportVersion = { version: number; status: string; est_payout_usd: number | null; proven_claims: number; total_claims: number; created_at: string };

const usd = (n: number | null | undefined) => (n === null || n === undefined ? null : `$${Math.round(n).toLocaleString("en-US")}`);
const ext = (href: string, text: string) => /^https?:\/\//i.test(href) ? h("a", { class: "link", href, target: "_blank", rel: "noopener noreferrer nofollow" }, text) : h("span", {}, text);
const cardId = (slug: string) => `hunt-report-${slug}`;

/** "2 of 3", or "None" when the report has no claims */
export function provenText(r: Pick<HuntReport, "proven_claims" | "total_claims">): string {
  return r.total_claims === 0 ? "None" : `${r.proven_claims} of ${r.total_claims}`;
}

export function reportsTable(items: HuntReport[]): HTMLElement {
  const jump = (slug: string) => (e: Event) => { e.preventDefault(); document.getElementById(cardId(slug))?.scrollIntoView({ behavior: "smooth", block: "start" }); };
  return h("table", { class: "table hr-table" },
    h("thead", {}, h("tr", {}, ...["Bounty", "Platform", "Status", "Proven claims", "Estimated payout", "Updated"].map((t) => h("th", { scope: "col" }, t)))),
    h("tbody", {}, ...items.map((r) => h("tr", { "data-slug": r.slug },
      h("td", {}, h("a", { class: "link", href: link("bounties", "reports"), onclick: jump(r.slug) }, r.title)),
      h("td", {}, r.platform),
      h("td", {}, badge(word(HUNT_STATUS, r.status))),
      h("td", {}, provenText(r)),
      h("td", {}, usd(r.est_payout_usd) ?? "Not estimated"),
      h("td", { title: exactTime(r.created_at) }, relativeTime(r.created_at))))));
}

export function claimCard(c: HuntClaim): HTMLElement {
  return h("article", { class: "panel hr-claim", "data-proof": c.proof },
    h("h4", {}, c.title),
    h("p", { class: "hr-claim-tags" }, badge(word(HUNT_SEVERITY, c.severity), "risk"), " ", badge(word(HUNT_PROOF, c.proof))),
    h("p", { class: "hr-plain" }, c.plain),
    h("p", { class: "small" }, `Estimated payout: ${usd(c.est_payout_usd) ?? "not estimated"}`),
    c.crowding ? h("p", { class: "small" }, `How many others may report it: ${c.crowding}`) : null,
    c.proof_command ? h("details", { class: "small muted" }, h("summary", {}, "How the proof is run (technical)"), h("code", { class: "mono hr-cmd" }, c.proof_command)) : null);
}

function versionsList(ctx: Ctx, slug: string): HTMLElement {
  const box = h("div", {});
  let loaded = false;
  const d = h("details", { class: "small hr-versions" }, h("summary", {}, "Earlier versions of this report"), box);
  d.addEventListener("toggle", () => {
    if (!d.open || loaded) return;
    loaded = true; box.append(h("p", { class: "muted" }, "Loading…"));
    ctx.api.get<{ report: HuntReport; versions: HuntReportVersion[] }>(`/v1/bounties/reports/${encodeURIComponent(slug)}`).then((r) => {
      clear(box);
      box.append(h("ul", {}, ...r.versions.map((v) => h("li", {}, `Version ${v.version}: ${word(HUNT_STATUS, v.status).label}, ${provenText(v)} proven, `,
        `${usd(v.est_payout_usd) ?? "payout not estimated"}, ${relativeTime(v.created_at)}`, v.version === r.report.version ? " (shown above)" : ""))));
    }, (e: unknown) => { loaded = false; clear(box); box.append(errorState(e)); });
  });
  return d;
}

export function reportCard(ctx: Ctx, r: HuntReport): HTMLElement {
  const facts = [r.platform, r.pool_usd !== null ? `prize pool ${usd(r.pool_usd)}` : null, `estimated payout ${usd(r.est_payout_usd) ?? "not estimated"}`,
    `version ${r.version}, updated ${relativeTime(r.created_at)}`].filter(Boolean).join(" · ");
  return h("section", { class: "panel hr-report", id: cardId(r.slug), "data-slug": r.slug },
    h("h3", {}, r.title, " ", badge(word(HUNT_STATUS, r.status))),
    h("p", { class: "small muted" }, facts, " · ", ext(r.contest_url, "Contest page")),
    h("p", { class: "hr-summary" }, r.summary),
    r.claims.length ? h("div", { class: "hr-claims" }, ...r.claims.map(claimCard)) : h("p", { class: "small muted" }, "No possible problems listed in this report."),
    r.version > 1 ? versionsList(ctx, r.slug) : null);
}

/** Bounties → Report, and the Hunts tab. `focus`: a report's slug to scroll to once the list has loaded (a tap on Today). */
export function reportsTab(ctx: Ctx, focus?: string): HTMLElement {
  const box = h("div", {});
  const wrap = panel("Hunt reports", [
    h("p", { class: "small muted" }, "A Claude session hunts for bugs in the contests you picked and writes one report per contest here, in plain English. Nothing is sent anywhere: you read it and decide whether to submit anything yourself."),
    h("p", { class: "small muted" }, "\"Proof replayed\" means the session ran its proof again and saw the problem happen. \"Proof NOT replayed\" means it is an idea that has not been shown to work yet. Payouts are the session's own guesses, not promises."),
    box]);
  let jumped = !focus;
  const load = liveLoader(box, () => ctx.api.get<{ items: HuntReport[] }>("/v1/bounties/reports"), (d) => {
    if (!jumped && d.items.some((r) => r.slug === focus)) { jumped = true; setTimeout(() => document.getElementById(cardId(focus!))?.scrollIntoView({ block: "start" }), 0); }
    return d.items.length
      ? h("div", { class: "hr" }, reportsTable(d.items), h("div", { class: "hr-list" }, ...d.items.map((r) => reportCard(ctx, r))))
      : empty("No reports yet", "When the hunting session finishes looking at a contest, its report appears here.");
  }, { intervalMs: 60_000 });
  load();
  return wrap;
}

/** The Hunts tab (#/hunts, #/hunts/<slug>): the hunting session's reports, the same panel as Bounties → Report. */
export function renderHunts(ctx: Ctx, focus?: string): HTMLElement {
  return h("div", { class: "view" }, h("div", { class: "view-head" }, h("h1", {}, "Hunts"),
    h("p", { class: "muted" }, "What the hunting session found in the contests you picked. Read a report, then decide yourself whether to submit anything.")), reportsTab(ctx, focus));
}
