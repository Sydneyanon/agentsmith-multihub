import { describe, expect, it } from "vitest";
import { ADAPTERS, cantina, CANTINA_GAP_MS, CANTINA_MAX_PAGES, cantinaBountyUrl, cantinaStatus, cantinaUrlAllowed, githubRepo, parseCantinaBountyPage, parseCantinaSitemap } from "./adapters.js";
import { canonicalFromUrl } from "./canonical.js";
import { robotsAllows } from "./http.js";
import { resolveProgramme, type ObservationInput } from "./resolve.js";
import { CANTINA_EULER_ID, CANTINA_PAGE, CANTINA_PANOPTIC_ID, CANTINA_SITEMAP_0, CANTINA_SITEMAP_INDEX, CANTINA_STACKUP_ID, cantinaRoutes, fakeHttp, fixture, type Route } from "./testing/fixtures.js";

const sleeps: number[] = [];
const ctx = () => { sleeps.length = 0; return { robots: new Map<string, string | null>(), sleep: async (ms: number) => { sleeps.push(ms); } }; };
const noScripts = (html: string) => html.replace(/<script\b[\s\S]*?<\/script>/gi, "");
const page = (id: string) => `https://cantina.xyz/bounties/${id}`;
const sitemapOf = (locs: string[]) => `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${locs.map((l) => `<url><loc>${l}</loc></url>`).join("\n")}\n</urlset>\n`;
const uuid = (n: number) => `00000000-0000-4000-8000-${n.toString(16).padStart(12, "0")}`;

describe("Cantina: the adapter can only reach the sitemap and programme pages (robots.txt disallows /api/)", () => {
  it("never builds or requests a disallowed path, another host or anything but a sitemap or /bounties/<uuid>", () => {
    for (const ok of ["https://cantina.xyz/robots.txt", "https://cantina.xyz/sitemap.xml", "https://cantina.xyz/sitemap-0.xml", page(CANTINA_EULER_ID)]) expect(cantinaUrlAllowed(ok), ok).toBe(true);
    for (const bad of ["https://cantina.xyz/api/v0/bounties", "https://cantina.xyz/api", "https://cantina.xyz/API/v0", "https://cantina.xyz/%61pi/v0", "https://cantina.xyz/code/x/y", "https://cantina.xyz/login",
      "https://cantina.xyz/logout", "https://cantina.xyz/signup", "https://cantina.xyz/sow", "https://cantina.xyz/cdn-cgi/trace", "https://cantina.xyz/bounties", `https://cantina.xyz/bounties/${CANTINA_EULER_ID}/../../api/x`,
      `https://cantina.xyz/bounties/${CANTINA_EULER_ID}?tab=scope`, `https://cantina.xyz/competitions/${CANTINA_EULER_ID}`, `http://cantina.xyz/bounties/${CANTINA_EULER_ID}`, `https://api.cantina.xyz/bounties/${CANTINA_EULER_ID}`,
      `https://www.cantina.security/bounties/${CANTINA_EULER_ID}`, "https://cantina.xyz:8443/sitemap.xml", "https://cantina.xyz/bounties/not-a-uuid", "not a url"]) expect(cantinaUrlAllowed(bad), bad).toBe(false);
    expect(cantinaBountyUrl("../api/v0/bounties")).toBeNull();
    expect(cantinaBountyUrl(CANTINA_EULER_ID.toUpperCase())).toBe(page(CANTINA_EULER_ID));
    // the robots.txt fixture agrees: /api/ is disallowed, the route used is not
    const robots = fixture("cantina-robots.txt");
    expect(robotsAllows(robots, "/api/v0/bounties").allowed).toBe(false);
    for (const p of ["/sitemap.xml", "/sitemap-0.xml", `/bounties/${CANTINA_EULER_ID}`]) expect(robotsAllows(robots, p).allowed, p).toBe(true);
  });
  it("a sitemap that lists /api/, /login or other hosts gets none of them requested", async () => {
    const routes: Record<string, Route> = { ...cantinaRoutes(), "https://cantina.xyz/sitemap-0.xml": { body: sitemapOf(["https://cantina.xyz/api/v0/bounties", "https://cantina.xyz/login", `https://cantina.xyz/bounties/${CANTINA_EULER_ID}/../../api/x`,
      `https://evil.example/bounties/${CANTINA_PANOPTIC_ID}`, `https://cantina.xyz/competitions/${CANTINA_STACKUP_ID}`, page(CANTINA_EULER_ID)]) } };
    const http = fakeHttp(routes);
    const r = await cantina.retrieve(http, ctx());
    expect(r).toMatchObject({ ok: true, complete: true, items: [{ sourceRef: `cantina:${CANTINA_EULER_ID}` }] });
    expect(http.calls).toEqual(["https://cantina.xyz/robots.txt", "https://cantina.xyz/sitemap.xml", "https://cantina.xyz/sitemap-0.xml", page(CANTINA_EULER_ID)]);
    expect(http.calls.every(cantinaUrlAllowed)).toBe(true);
  });
  it("a sitemap index naming another host or a disallowed path is not followed", () => {
    const idx = `<sitemapindex><sitemap><loc>https://cantina.xyz/sitemap-0.xml</loc></sitemap><sitemap><loc>https://cantina.xyz/api/sitemap.xml</loc></sitemap><sitemap><loc>https://other.example/sitemap-1.xml</loc></sitemap></sitemapindex>`;
    expect(parseCantinaSitemap(idx)).toMatchObject({ kind: "index", sitemaps: ["https://cantina.xyz/sitemap-0.xml"] });
  });
});

describe("Cantina sitemap and programme pages (real captures, 2026-12-10)", () => {
  it("the sitemap index leads to the sitemap file; only /bounties/<uuid> pages are taken (competitions and site pages are not)", () => {
    expect(parseCantinaSitemap(CANTINA_SITEMAP_INDEX())).toEqual({ kind: "index", sitemaps: ["https://cantina.xyz/sitemap-0.xml"], bountyIds: [], otherUrls: 0 });
    expect(parseCantinaSitemap(CANTINA_SITEMAP_0())).toEqual({ kind: "urlset", sitemaps: [], bountyIds: [CANTINA_PANOPTIC_ID, CANTINA_EULER_ID, CANTINA_STACKUP_ID], otherUrls: 4 });
    expect(parseCantinaSitemap("not xml")).toMatchObject({ kind: "unknown", bountyIds: [] });
  });
  it("reads each programme from the page data: name, reward, status, KYC, deposit, findings, start date, in-scope repositories", () => {
    const pan = parseCantinaBountyPage(CANTINA_PAGE("panoptic"), CANTINA_PANOPTIC_ID);
    expect(pan.via).toBe("page-data"); expect(pan.problems).toEqual([]);
    expect(pan.item).toMatchObject({ sourceRef: `cantina:${CANTINA_PANOPTIC_ID}`, projectName: "Panoptic", programmeName: "panoptic-core", platform: "Cantina", officialUrl: page(CANTINA_PANOPTIC_ID),
      maxReward: 250000, rewardCurrency: "USD", rewardText: null, rewardType: "up_to", statusClaim: "closed", kycRequired: false, submissionFee: null, findingsCount: 24, launchedAt: "2024-12-14",
      otherUrls: ["https://github.com/panoptic-labs/panoptic-v1-core"], assetTypes: ["Smart contract"], unresolved: [] });
    expect(pan.item!.description).toMatch(/^Panoptic is a decentralized and permissionless options trading protocol/);
    expect(pan.item!.otherUrls.some((u) => /weird-erc20/.test(u))).toBe(false); // a reference link outside the project's own GitHub org is not scope
    expect(canonicalFromUrl(pan.item!.officialUrl)?.key).toBe(`cantina:${CANTINA_PANOPTIC_ID}`);

    const eul = parseCantinaBountyPage(CANTINA_PAGE("euler"), CANTINA_EULER_ID).item!;
    expect(eul).toMatchObject({ projectName: "Euler", programmeName: "Euler-Bounty", maxReward: 1500000, rewardCurrency: "USDC + rEUL", rewardText: "1,500,000 USDC + rEUL", statusClaim: "active",
      kycRequired: true, submissionFee: { amount: 20, note: "deposit per submission" }, findingsCount: 647, launchedAt: "2024-08-21" });
    expect(eul.otherUrls).toEqual(expect.arrayContaining(["https://github.com/euler-xyz/euler-vault-kit", "https://github.com/euler-xyz/ethereum-vault-connector"]));

    const stk = parseCantinaBountyPage(CANTINA_PAGE("stackup"), CANTINA_STACKUP_ID).item!;
    expect(stk).toMatchObject({ projectName: "Stackup", maxReward: 100000, rewardCurrency: "USD", statusClaim: "closed", findingsCount: 453, launchedAt: "2025-10-16",
      otherUrls: ["https://github.com/stackup-wallet/keystore", "https://github.com/stackup-wallet/forwarding-address"] });
    expect(stk.assetTypes).toEqual(["Smart contract", "Websites & apps"]);
    expect(stk.tiers.find((t) => t.severity === "critical" && t.asset === "In-Scope Targets")).toMatchObject({ max: 100000 });
    expect(stk.tiers.every((t) => t.asset !== "Default Out of Scope:")).toBe(true); // the out-of-scope group gives no reward row
  });
  it("falls back to the visible text when the page data is missing, with the same core fields", () => {
    for (const [name, id] of [["panoptic", CANTINA_PANOPTIC_ID], ["euler", CANTINA_EULER_ID], ["stackup", CANTINA_STACKUP_ID]] as const) {
      const full = parseCantinaBountyPage(CANTINA_PAGE(name), id).item!;
      const text = parseCantinaBountyPage(noScripts(CANTINA_PAGE(name)), id);
      expect(text.via, name).toBe("visible-text");
      expect(text.problems[0], name).toMatch(/page data not found/);
      for (const k of ["projectName", "programmeName", "officialUrl", "maxReward", "rewardCurrency", "statusClaim", "findingsCount", "launchedAt"] as const) expect(text.item![k], `${name} ${k}`).toEqual(full[k]);
    }
    const eul = parseCantinaBountyPage(noScripts(CANTINA_PAGE("euler")), CANTINA_EULER_ID).item!;
    expect(eul).toMatchObject({ kycRequired: true, submissionFee: { amount: 20 } });
    expect(eul.otherUrls).toContain("https://github.com/euler-xyz/euler-vault-kit");
  });
  it("never throws and never invents: garbage, a broken data chunk or missing fields give nulls and a problem", () => {
    for (const html of ["", "<html></html>", "<title>Not a programme | Cantina</title>", 'self.__next_f.push([1,"{\\"bounty\\":{\\"id\\":\\"' + CANTINA_EULER_ID + '\\",\\"name\\":"])']) {
      const r = parseCantinaBountyPage(html, CANTINA_EULER_ID);
      expect(r.item, html.slice(0, 30)).toBeNull(); expect(r.problems.length).toBe(1);
    }
    const bare = `<script>self.__next_f.push([1,${JSON.stringify(JSON.stringify({ bounty: { id: CANTINA_EULER_ID, status: "something-new" } }))}])</script>`;
    const r = parseCantinaBountyPage(bare, CANTINA_EULER_ID);
    expect(r.via).toBe("page-data");
    expect(r.item).toMatchObject({ projectName: CANTINA_EULER_ID, maxReward: null, rewardCurrency: null, statusClaim: null, kycRequired: null, findingsCount: null, launchedAt: null, otherUrls: [], description: null });
    expect(r.item!.unresolved).toEqual(["maxReward", "status"]);
    expect(r.problems[0]).toMatch(/status "something-new" not recognised/);
  });
  it("status words: only 'live' is active; every later phase takes no new reports; an unknown word is not guessed", () => {
    expect(cantinaStatus("live")).toBe("active"); expect(cantinaStatus("Live")).toBe("active");
    expect(cantinaStatus("paused")).toBe("paused");
    for (const s of ["judging", "Judging", "escalations", "escalations_ended", "Reviewing Escalations", "complete", "Completed", "migrated"]) expect(cantinaStatus(s), s).toBe("closed");
    expect(cantinaStatus("something-new")).toBeUndefined(); expect(cantinaStatus("")).toBeUndefined(); expect(cantinaStatus(null)).toBeUndefined();
  });
  it("repository links are reduced to the repository; non-repository GitHub links are not repositories", () => {
    expect(githubRepo("https://github.com/euler-xyz/euler-lite/blob/development/docs/public-api.md")).toBe("https://github.com/euler-xyz/euler-lite");
    expect(githubRepo(" https://github.com/Stackup-Wallet/Keystore.git")).toBe("https://github.com/stackup-wallet/keystore");
    expect(githubRepo("https://github.com/euler-xyz")).toBeNull();
    expect(githubRepo("https://github.com/orgs/euler-xyz")).toBeNull();
  });
  it("a token-denominated pot keeps Cantina's own wording, which is what the community board stores, so the two agree", () => {
    const eul = parseCantinaBountyPage(CANTINA_PAGE("euler"), CANTINA_EULER_ID).item!;
    const obs = (id: string, sourceKey: string, sourceKind: ObservationInput["sourceKind"], authority: number, fields: Record<string, unknown>): ObservationInput =>
      ({ id, sourceKey, sourceKind, authority, listed: true, firstObservedAt: "2026-12-10T00:00:00.000Z", lastObservedAt: "2026-12-10T00:00:00.000Z", sourceUrl: null, fields });
    const { sourceRef: _ref, ...fields } = eul; void _ref;
    const r = resolveProgramme([
      obs("c", "cantina", "official_platform", 3, fields),
      obs("b", "community-board", "community_index", 4, { projectName: "Euler", platform: "Cantina", officialUrl: page(CANTINA_EULER_ID), maxReward: 1500000, rewardCurrency: "USDC + rEUL" }),
    ], new Date("2026-12-10T01:00:00.000Z"));
    expect(r.verification).toBe("official_confirmed"); expect(r.status).toBe("active");
    expect(r.resolved.otherUrls!.value).toEqual(expect.arrayContaining(["https://github.com/euler-xyz/euler-vault-kit"]));
  });
});

describe("Cantina adapter fetch behaviour (fixture transport)", () => {
  it("robots.txt -> sitemap index -> sitemap file -> each programme page, one at a time, 2 s apart; a complete listing", async () => {
    const http = fakeHttp(cantinaRoutes()); const c = ctx();
    const r = await cantina.retrieve(http, c);
    expect(r).toMatchObject({ ok: true, complete: true, pages: 5 });
    if (!r.ok) throw new Error("unreachable");
    expect(r.items.map((i) => i.sourceRef)).toEqual([`cantina:${CANTINA_PANOPTIC_ID}`, `cantina:${CANTINA_EULER_ID}`, `cantina:${CANTINA_STACKUP_ID}`]);
    expect(http.calls).toEqual(["https://cantina.xyz/robots.txt", "https://cantina.xyz/sitemap.xml", "https://cantina.xyz/sitemap-0.xml", page(CANTINA_PANOPTIC_ID), page(CANTINA_EULER_ID), page(CANTINA_STACKUP_ID)]);
    expect(sleeps).toHaveLength(http.calls.length - 1);
    expect(sleeps.every((ms) => ms >= 1500 && ms === CANTINA_GAP_MS)).toBe(true);
    expect(r.notes[0]).toBe("6 requests: robots.txt, 2 sitemap file(s), 3 programme page(s)");
    // no page HTML is kept: only extracted fields
    expect(JSON.stringify(r.items)).not.toMatch(/<(div|script|html|span)\b/i);
    expect(ADAPTERS.cantina).toBe(cantina);
  });
  it("robots.txt is read at the start of each run; disallowing /bounties/ or the sitemap stops the run before anything else is requested", async () => {
    for (const rule of ["Disallow: /bounties/", "Disallow: /sitemap", "Disallow: /"]) {
      const http = fakeHttp({ ...cantinaRoutes(), "https://cantina.xyz/robots.txt": { body: `User-agent: *\n${rule}\n`, contentType: "text/plain" } });
      const r = await cantina.retrieve(http, ctx());
      expect(r, rule).toMatchObject({ ok: false, retryable: false });
      if (r.ok) throw new Error("unreachable");
      expect(r.error).toMatch(/blocked by robots\.txt .*Cantina run stopped/);
      expect(http.calls, rule).toEqual(["https://cantina.xyz/robots.txt"]);
    }
    const unreadable = fakeHttp({ ...cantinaRoutes(), "https://cantina.xyz/robots.txt": { status: 503, body: "" } });
    expect(await cantina.retrieve(unreadable, ctx())).toMatchObject({ ok: false });
    expect(unreadable.calls).toEqual(["https://cantina.xyz/robots.txt"]);
  });
  it("one bad page never fails the run: it is noted, the rest are read, and nothing is marked delisted that run", async () => {
    const http = fakeHttp({ ...cantinaRoutes(), [page(CANTINA_EULER_ID)]: { body: "<html><body>changed layout</body></html>" }, [page(CANTINA_STACKUP_ID)]: { status: 502, body: "" } });
    const r = await cantina.retrieve(http, ctx());
    expect(r).toMatchObject({ ok: true, complete: false });
    if (!r.ok) throw new Error("unreachable");
    expect(r.items.map((i) => i.sourceRef)).toEqual([`cantina:${CANTINA_PANOPTIC_ID}`]);
    expect(r.notes.join("\n")).toMatch(/2 programme page\(s\) could not be read; the listing is treated as incomplete/);
  });
  it("a page the sitemap still lists but that answers 404 is simply not listed; the run stays complete", async () => {
    const http = fakeHttp({ ...cantinaRoutes(), [page(CANTINA_STACKUP_ID)]: { status: 404, body: "not found" } });
    const r = await cantina.retrieve(http, ctx());
    expect(r).toMatchObject({ ok: true, complete: true });
    if (r.ok) expect(r.items).toHaveLength(2);
  });
  it("rate limits stop the run (retryable, so the source backs off); a bot check, a refusal or a sign-in redirect stops it and is never worked around", async () => {
    const limited = fakeHttp({ ...cantinaRoutes(), [page(CANTINA_PANOPTIC_ID)]: { status: 429, body: "" } });
    expect(await cantina.retrieve(limited, ctx())).toMatchObject({ ok: false, retryable: true, httpStatus: 429 });
    expect(limited.calls.at(-1)).toBe(page(CANTINA_PANOPTIC_ID));
    const walls: Route[] = [
      { status: 403, body: "forbidden" },
      { status: 200, body: "<html><head><title>Just a moment...</title></head><body><script src=\"https://challenges.cloudflare.com/x.js\"></script></body></html>" },
      { status: 307, body: "", location: "https://cantina.xyz/login?next=/bounties" },
    ];
    for (const wall of walls) {
      const http = fakeHttp({ ...cantinaRoutes(), [page(CANTINA_PANOPTIC_ID)]: wall });
      const r = await cantina.retrieve(http, ctx());
      expect(r).toMatchObject({ ok: false, retryable: false });
      if (r.ok) throw new Error("unreachable");
      expect(r.error).toMatch(/Cantina run stopped, nothing worked around/);
      expect(http.calls.at(-1)).toBe(page(CANTINA_PANOPTIC_ID)); // nothing after it, and the redirect is not followed
      expect(http.calls.some((u) => /login/.test(u))).toBe(false);
    }
  });
  it("too many failing pages stop the run instead of continuing to request", async () => {
    const ids = Array.from({ length: 10 }, (_, i) => uuid(i + 1));
    const routes: Record<string, Route> = { ...cantinaRoutes(), "https://cantina.xyz/sitemap-0.xml": { body: sitemapOf(ids.map(page)) } };
    for (const id of ids) routes[page(id)] = { status: 500, body: "" };
    const http = fakeHttp(routes);
    expect(await cantina.retrieve(http, ctx())).toMatchObject({ ok: false, retryable: true });
    expect(http.calls.filter((u) => u.includes("/bounties/"))).toHaveLength(6);
  });
  it("at most CANTINA_MAX_PAGES programme pages a run; a longer sitemap makes the run incomplete", async () => {
    const ids = Array.from({ length: CANTINA_MAX_PAGES + 20 }, (_, i) => uuid(i + 1));
    const body = noScripts(CANTINA_PAGE("panoptic"));
    const routes: Record<string, Route> = { ...cantinaRoutes(), "https://cantina.xyz/sitemap-0.xml": { body: sitemapOf(ids.map(page)) } };
    for (const id of ids) routes[page(id)] = { body };
    const http = fakeHttp(routes);
    const r = await cantina.retrieve(http, ctx());
    expect(r).toMatchObject({ ok: true, complete: false });
    expect(http.calls.filter((u) => u.includes("/bounties/"))).toHaveLength(CANTINA_MAX_PAGES);
    if (r.ok) expect(r.notes.join("\n")).toMatch(new RegExp(`lists ${CANTINA_MAX_PAGES + 20} programmes; only the first ${CANTINA_MAX_PAGES}`));
  });
  it("a sitemap with no programme pages is an empty answer, never 'everything closed'", async () => {
    const http = fakeHttp({ ...cantinaRoutes(), "https://cantina.xyz/sitemap-0.xml": { body: sitemapOf(["https://cantina.xyz/about"]) } });
    expect(await cantina.retrieve(http, ctx())).toMatchObject({ ok: true, complete: false, items: [] });
  });
});
