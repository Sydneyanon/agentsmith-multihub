// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import type { Api } from "../src/api.js";
import type { Ctx } from "../src/ctx.js";
import { renderBounties } from "../src/view-bounties.js";
import { provenText, reportsTab, type HuntReport } from "../src/view-hunt-reports.js";

// Bounties → Report (0054): the table, one plain-English report per bounty with its claim cards, the empty state, version history
// on demand, and untrusted text rendered as text. Reports come only from the owner routes; the public page never asks for them.
function fakeCtx(handler: (path: string) => unknown): Ctx & { calls: string[] } {
  const calls: string[] = [];
  const api: Api = {
    get: (async (path: string) => { calls.push(path); const r = handler(path); if (r instanceof Error) throw r; return r; }) as Api["get"],
    post: (async (path: string) => { calls.push(`POST ${path}`); return {}; }) as Api["post"],
  };
  return { api, go: vi.fn(), calls } as never;
}
const report = (slug: string, over: Partial<HuntReport> = {}): HuntReport => ({ id: `id-${slug}`, slug, version: 1, title: `SYNTHETIC ${slug} contest`, platform: "Code4rena", contest_url: `https://contests.example/${slug}`,
  status: "ready_for_owner", pool_usd: 100000, est_payout_usd: 4250, summary: "SYNTHETIC: one problem is proven.\n\nThe other is only an idea.", tokens_used: 1000, created_at: "2026-12-08T07:00:00Z",
  claims: [{ title: "SYNTHETIC money can be taken twice", severity: "high", plain: "Someone can take the same money out twice.", proof: "replayed", est_payout_usd: 4000, crowding: "few others will see it" },
    { title: "SYNTHETIC rounding", severity: "low", plain: "Small amounts round down.", proof: "not_replayed", proof_command: "forge test --mt testRound" }],
  proven_claims: 1, total_claims: 2, ...over });
const settle = (el: HTMLElement, sel: string) => vi.waitFor(() => expect(el.querySelector(sel)).not.toBeNull());

describe("the Report tab", () => {
  it("is a Bounties tab at #/bounties/reports, listed under More on By priority", async () => {
    const c = fakeCtx((p) => (p === "/v1/bounties/reports" ? { items: [] } : p === "/v1/bounties/scout" ? { runs: [], items: [], gaps: [], rules: { per_day: 50, gap_count: 3, gap_reward_usd: 50000 } } : { total: 0, items: [] }));
    const el = renderBounties(c, "reports", undefined, {}); document.body.replaceChildren(el);
    expect(el.querySelector('[aria-current="page"]')!.textContent).toBe("Report");
    await settle(el, ".state-empty");
    expect(c.calls).toContain("/v1/bounties/reports");
    const home = renderBounties(c, undefined, undefined, {});
    expect([...home.querySelectorAll<HTMLAnchorElement>(".bb-more a")].find((a) => a.textContent === "Report")!.getAttribute("href")).toBe("#/bounties/reports");
  });

  it("with no reports, says so in plain English", async () => {
    const el = reportsTab(fakeCtx(() => ({ items: [] }))); document.body.replaceChildren(el); await settle(el, ".state-empty");
    expect(el.querySelector(".state-empty")!.textContent).toMatch(/No reports yet.*When the hunting session finishes looking at a contest, its report appears here\./);
    expect(el.querySelector("table")).toBeNull();
  });

  it("the table: Bounty, Platform, Status, Proven claims, Estimated payout, Updated, one row per bounty", async () => {
    const el = reportsTab(fakeCtx(() => ({ items: [report("alpha"), report("beta", { status: "nothing_found", claims: [], proven_claims: 0, total_claims: 0, est_payout_usd: null })] })));
    document.body.replaceChildren(el); await settle(el, ".hr-table");
    expect([...el.querySelectorAll(".hr-table th")].map((t) => t.textContent)).toEqual(["Bounty", "Platform", "Status", "Proven claims", "Estimated payout", "Updated"]);
    const rows = [...el.querySelectorAll(".hr-table tbody tr")].map((r) => [...r.querySelectorAll("td")].slice(0, 5).map((d) => d.textContent));
    expect(rows).toEqual([["SYNTHETIC alpha contest", "Code4rena", "Ready for you", "1 of 2", "$4,250"], ["SYNTHETIC beta contest", "Code4rena", "Nothing worth sending", "None", "Not estimated"]]);
    expect(provenText({ proven_claims: 0, total_claims: 3 })).toBe("0 of 3");
  });

  it("each report: the summary, then one card per claim with severity, the plain explanation, proof replayed or NOT, payout and crowding", async () => {
    const el = reportsTab(fakeCtx(() => ({ items: [report("alpha")] }))); document.body.replaceChildren(el); await settle(el, ".hr-report");
    const card = el.querySelector('.hr-report[data-slug="alpha"]')!;
    expect(card.querySelector(".hr-summary")!.textContent).toBe("SYNTHETIC: one problem is proven.\n\nThe other is only an idea.");
    const claims = [...card.querySelectorAll(".hr-claim")];
    expect(claims.map((c) => c.querySelector("h4")!.textContent)).toEqual(["SYNTHETIC money can be taken twice", "SYNTHETIC rounding"]);
    expect(claims[0]!.textContent).toContain("High risk"); expect(claims[0]!.textContent).toContain("Proof replayed");
    expect(claims[0]!.textContent).toContain("Someone can take the same money out twice."); expect(claims[0]!.textContent).toContain("Estimated payout: $4,000");
    expect(claims[0]!.textContent).toContain("few others will see it");
    expect(claims[1]!.textContent).toContain("Proof NOT replayed"); expect(claims[1]!.textContent).toContain("Estimated payout: not estimated");
    expect(claims[1]!.querySelector("details code")!.textContent).toBe("forge test --mt testRound");
    const a = card.querySelector<HTMLAnchorElement>('a[target="_blank"]')!;
    expect([a.textContent, a.href, a.rel]).toEqual(["Contest page", "https://contests.example/alpha", "noopener noreferrer nofollow"]);
    expect(card.querySelector(".hr-versions")).toBeNull(); // version 1 has no history
  });

  it("report text is untrusted: markup is shown as text and a non-http link is not a link", async () => {
    const evil = report("evil", { title: "<img src=x onerror=alert(1)>", summary: "<script>alert(1)</script>", contest_url: "javascript:alert(1)",
      claims: [{ title: "<b>bold</b>", severity: "high", plain: "<a href='https://evil.example'>click</a>", proof: "replayed" }] });
    const el = reportsTab(fakeCtx(() => ({ items: [evil] }))); document.body.replaceChildren(el); await settle(el, ".hr-report");
    expect(el.querySelector("img, script, b, a[href^='javascript']")).toBeNull();
    expect(el.querySelector(".hr-summary")!.textContent).toBe("<script>alert(1)</script>");
    expect(el.querySelector(".hr-plain")!.textContent).toBe("<a href='https://evil.example'>click</a>");
    expect([...el.querySelectorAll("a")].some((x) => x.getAttribute("href")?.includes("evil.example"))).toBe(false);
  });

  it("earlier versions load from the owner route only when opened", async () => {
    const c = fakeCtx((p) => p === "/v1/bounties/reports" ? { items: [report("alpha", { version: 2 })] }
      : { report: report("alpha", { version: 2 }), versions: [{ version: 2, status: "ready_for_owner", est_payout_usd: 4250, proven_claims: 1, total_claims: 2, created_at: "2026-12-08T07:00:00Z" },
        { version: 1, status: "hunting", est_payout_usd: null, proven_claims: 0, total_claims: 1, created_at: "2026-12-07T07:00:00Z" }] });
    const el = reportsTab(c); document.body.replaceChildren(el); await settle(el, ".hr-versions");
    expect(c.calls).toEqual(["/v1/bounties/reports"]);
    const d = el.querySelector<HTMLDetailsElement>(".hr-versions")!; d.open = true; d.dispatchEvent(new Event("toggle"));
    await vi.waitFor(() => expect(d.querySelectorAll("li")).toHaveLength(2));
    expect(c.calls).toEqual(["/v1/bounties/reports", "/v1/bounties/reports/alpha"]);
    expect(d.querySelectorAll("li")[0]!.textContent).toMatch(/^Version 2: Ready for you, 1 of 2 proven, \$4,250, .+ \(shown above\)$/);
    expect(d.querySelectorAll("li")[1]!.textContent).toMatch(/^Version 1: Still looking, 0 of 1 proven, payout not estimated, /);
  });

  it("the public bounty page never asks for reports", () => {
    const src = readFileSync(join(__dirname, "..", "src", "public-bounties.ts"), "utf8");
    expect(src).not.toMatch(/\/v1\/|hunt[-_ ]?report|view-hunt-reports/i); // it reads /public/bounties.json only
  });
});
