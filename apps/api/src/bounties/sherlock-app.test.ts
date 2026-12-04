import { describe, expect, it } from "vitest";
import { parseSherlockApp, sherlock, SHERLOCK_URL } from "./adapters.js";
import { canonicalFromUrl } from "./canonical.js";
import { extractRepositoryReferences } from "./enrich-extract.js";
import { extractOpportunities, htmlToDocument } from "./extract.js";
import { fakeHttp, SHERLOCK_APP_DETAIL_9, SHERLOCK_APP_HTML, standardRoutes } from "./testing/fixtures.js";

const ctx = () => ({ robots: new Map<string, string | null>(), sleep: async () => undefined });

/** Sherlock's new public listing (app.sherlock.xyz, captured 2026-12-04, unmodified): the collector reads only this page, once per run. */
describe("Sherlock app.sherlock.xyz listing (real capture, 2026-12-04)", () => {
  it("every programme is read with the stated maximum (cents to units), currency, stake and categories; nothing is invented", () => {
    const { items, problems } = parseSherlockApp(SHERLOCK_APP_HTML());
    expect(items).toHaveLength(40);
    expect(problems).toEqual([]);
    expect(new Set(items.map((i) => i.sourceRef)).size).toBe(40);
    expect(items.find((i) => i.sourceRef === "sherlock:app-9")).toMatchObject({ projectName: "Cap", programmeName: "Cap", platform: "Sherlock",
      officialUrl: "https://app.sherlock.xyz/bug-bounties/9", maxReward: 1_000_000, rewardCurrency: "USDC", rewardType: "up_to",
      submissionFee: { amount: 250, note: "refundable stake per report" }, tiers: [], chains: [], description: null });
    expect(items.find((i) => i.sourceRef === "sherlock:app-45")).toMatchObject({ projectName: "Usual Labs", maxReward: 16_000_000, categories: ["Stablecoins", "Tokenization"], sourceUpdatedAt: "2025-04-08" });
    for (const i of items) { expect(i.officialUrl).toMatch(/^https:\/\/app\.sherlock\.xyz\/bug-bounties\/\d+$/); expect(canonicalFromUrl(i.officialUrl)?.key).toBe(i.sourceRef); }
  });

  it("a changed layout is refused loudly, never read as an empty or partial listing", () => {
    expect(() => parseSherlockApp("<html>changed layout</html>")).toThrow(/does not contain the programs listing data/);
    const twice = `<script>self.__next_f.push([1,${JSON.stringify('{"programs":[],"x":{"programs":[]}}')}])</script>`;
    expect(() => parseSherlockApp(twice)).toThrow(/more than one programs array/);
    const bad = `<script>self.__next_f.push([1,${JSON.stringify('{"programs":[{"title":"no number"},{"number":3,"title":"Ok","max_payout_cents":500000,"ready":false}]}')}])</script>`;
    const r = parseSherlockApp(bad);
    expect(r.items.map((i) => [i.sourceRef, i.maxReward])).toEqual([["sherlock:app-3", 5000]]);
    expect(r.problems).toEqual(["skipped an item without number or title", "programme 3 (Ok) is listed but not marked ready"]);
  });

  it("renumbered ids never collide with legacy ids: app 9 and legacy 9 are different keys; legacy 114 keeps its key", () => {
    expect(canonicalFromUrl("https://app.sherlock.xyz/bug-bounties/9")).toEqual({ platform: "sherlock", programmeId: "app-9", key: "sherlock:app-9" });
    expect(canonicalFromUrl("https://audits.sherlock.xyz/bug-bounties/9")?.key).toBe("sherlock:9");
    expect(canonicalFromUrl("https://audits.sherlock.xyz/bug-bounties/114")?.key).toBe("sherlock:114");
    expect(canonicalFromUrl("https://app.sherlock.xyz/legacy/bug-bounty/114")).toBeNull();
    // a pasted new-style link is recognised as the same programme the collector stores
    const doc = htmlToDocument('<html><body><p>Cap pays up to $1,000,000: <a href="https://app.sherlock.xyz/bug-bounties/9?tab=scope">Cap</a></p></body></html>', "https://example.org/roundup");
    const ex = extractOpportunities({ ...doc, baseUrl: "https://example.org/roundup", author: null, publishedAt: null }, "p", { page: "https://example.org/roundup" });
    expect(ex.items.map((o) => [o.officialUrl, canonicalFromUrl(o.officialUrl)?.key])).toEqual([["https://app.sherlock.xyz/bug-bounties/9", "sherlock:app-9"]]);
  });

  it("the programme's own page (captured) names its repository for the enricher", () => {
    const refs = extractRepositoryReferences(SHERLOCK_APP_DETAIL_9());
    expect(refs.filter((r) => !r.auditor).map((r) => r.repository)).toContain("cap-labs-dev/cap-contracts");
  });

  it("fetch: robots first (a 404 robots.txt allows), then the one listing page; failures say whether to retry", async () => {
    const http = fakeHttp(standardRoutes());
    const ok = await sherlock.retrieve(http, ctx());
    expect(ok).toMatchObject({ ok: true, complete: true, pages: 1 });
    expect(http.calls).toEqual(["https://app.sherlock.xyz/robots.txt", SHERLOCK_URL]);
    expect(sherlock.hosts).toEqual(["app.sherlock.xyz"]);
    const moved = await sherlock.retrieve(fakeHttp({ ...standardRoutes(), [SHERLOCK_URL]: { status: 307, body: "", location: "https://app.sherlock.xyz/elsewhere" } }), ctx());
    expect(moved).toMatchObject({ ok: false, httpStatus: 307, retryable: false });
    const gone = await sherlock.retrieve(fakeHttp({ ...standardRoutes(), [SHERLOCK_URL]: { status: 404, body: "" } }), ctx());
    expect(gone).toMatchObject({ ok: false, httpStatus: 404, retryable: false });
    const busy = await sherlock.retrieve(fakeHttp({ ...standardRoutes(), [SHERLOCK_URL]: { status: 429, body: "" } }), ctx());
    expect(busy).toMatchObject({ ok: false, httpStatus: 429, retryable: true });
  });
});
