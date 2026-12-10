import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import { AuthFailureLimiter } from "../auth.js";
import { runCollection } from "../bounties/collect.js";
import { runImport } from "../bounties/import.js";
import { health, publicFeed, researchCandidates } from "../bounties/queries.js";
import { addCorrection, decideDuplicate, setBountySourceEnabled } from "../bounties/store.js";
import { ADAPTERS } from "../bounties/adapters.js";
import { BOARD_JSON, CANTINA_EULER_ID, CANTINA_PANOPTIC_ID, CANTINA_SITEMAP_0, fakeHttp, fixture, standardRoutes, type Route } from "../bounties/testing/fixtures.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

// Fixture transport only: these tests exercise the whole pipeline (fetch -> extract -> match -> resolve -> store -> API) on real Postgres
// without the network. The live runs against the real sources are separate (docs/bounty-intelligence.md).
const TOKEN = "Tq9xV3mZ8pL2wR7kN4bY6cH1dF5gJ0sAeU3iO8tWvXyQ";
const T0 = new Date("2026-11-27T06:00:00.000Z");
const at = (h: number) => () => new Date(T0.getTime() + h * 3600_000);

describe.skipIf(skipIntegration)("bounty intelligence collection over real Postgres", () => {
  let db: TestDatabase;
  const owner = () => db.ownerPool ?? db.pool;
  const count = async (sql: string, args: unknown[] = []) => Number((await owner().query(sql, args)).rows[0].n);
  let cantinaAsShipped: Record<string, unknown>;
  let cantinaEnableRuns: Array<Record<string, unknown>>;
  beforeAll(async () => {
    db = await migratedTestDatabase();
    cantinaAsShipped = (await owner().query("SELECT enabled, access_status, min_interval_seconds, collection_method, access_note FROM bounty_sources WHERE source_key = 'cantina'")).rows[0];
    cantinaEnableRuns = (await owner().query("SELECT trigger, started_by, status, summary FROM bounty_collection_runs WHERE summary->>'source' = 'cantina'")).rows;
    await owner().query("UPDATE bounty_sources SET enabled = true WHERE source_key IN ('sherlock', 'hackenproof')");
    // Migration 0059 ships Cantina on (asserted below). The pipeline tests that follow were written against a registry without Cantina,
    // so it is switched off here through the same function as the disable route; Cantina's own test below switches it on again.
    await setBountySourceEnabled(db.pool, "cantina", false, "test", { accessStatus: "blocked_robots" });
  });
  afterAll(async () => { await db?.drop(); });

  it("migration 0059 ships Cantina enabled, permitted, every 6 hours, with the owner's decision and one source_enabled record", () => {
    expect(cantinaAsShipped).toMatchObject({ enabled: true, access_status: "permitted", min_interval_seconds: 21600 });
    expect(cantinaAsShipped.collection_method).toMatch(/sitemap.*\/bounties\/<uuid>.*\/api\/ is never requested/);
    expect(cantinaAsShipped.access_note).toMatch(/TSK approved on 2026-12-10.*do both enable and slow down.*every 6 hours/);
    expect(cantinaEnableRuns).toEqual([{ trigger: "manual", started_by: "migration 0059", status: "succeeded", summary: { action: "source_enabled", source: "cantina", access_status: "permitted" } }]);
  });

  it("a first run collects every source independently and records each stage", async () => {
    const http = fakeHttp(standardRoutes());
    const r = await runCollection(db.pool, { trigger: "test", startedBy: "test", http, now: at(0), sleep: async () => undefined });
    expect(r.status).toBe("succeeded");
    const by = Object.fromEntries(r.checks.map((c) => [c.source, c]));
    expect(by["community-board"]).toMatchObject({ outcome: "fetched", listings: 388, added: 388 });
    // Sherlock renumbered its programmes when it moved to app.sherlock.xyz (capture of 2026-12-04); the board capture (2026-11-27) links
    // the legacy ids. No canonical key matches, so every app programme is new; same-name legacy records go to duplicate review below.
    expect(by.sherlock).toMatchObject({ outcome: "fetched", listings: 40, added: 40, matched: 0 });
    expect(by.hackenproof).toMatchObject({ outcome: "fetched", listings: 10, added: 0, matched: 10 }); // every HackenProof programme was already known from the board
    expect(by.immunefi?.outcome).toBe("skipped_blocked"); expect(by.cantina?.outcome).toBe("skipped_blocked");
    expect(http.calls.some((u) => /immunefi|cantina/.test(u))).toBe(false);
    expect(http.calls.some((u) => u.startsWith("https://audits.sherlock.xyz/"))).toBe(false);
    expect(await count("SELECT count(*) AS n FROM bounty_programs")).toBe(388 + 40);
    expect(await count("SELECT count(*) AS n FROM bounty_source_checks WHERE run_id = $1", [r.runId])).toBe(5);
  });

  it("deduplicates across sources: one programme, every source kept, official data over community data", async () => {
    const p = (await owner().query("SELECT id, verification, status, resolved FROM bounty_programs WHERE canonical_key = 'hackenproof:redstone-smart-contracts'")).rows[0];
    expect(p.verification).toBe("official_confirmed"); expect(p.status).toBe("active");
    expect(p.resolved.maxReward).toMatchObject({ value: 250000, source: "hackenproof" });
    const srcs = (await owner().query("SELECT source_key FROM bounty_observations WHERE program_id = $1 ORDER BY source_key", [p.id])).rows.map((x) => x.source_key);
    expect(srcs).toEqual(["community-board", "hackenproof"]);
    const immunefi = (await owner().query("SELECT verification, status FROM bounty_programs WHERE canonical_key = 'immunefi:hyperlane'")).rows[0];
    expect(immunefi).toEqual({ verification: "community_reported", status: "reported_active" }); // Immunefi is never fetched, so never "confirmed"
  });

  it("Sherlock's renumbering: a legacy record and its same-name app record are paired for review, never merged automatically", async () => {
    const pair = (await owner().query(`SELECT a.canonical_key AS a, b.canonical_key AS b, d.status, d.reason FROM bounty_duplicate_candidates d
      JOIN bounty_programs a ON a.id = d.program_a JOIN bounty_programs b ON b.id = d.program_b
      WHERE d.reason LIKE '%Sherlock renumbered%' AND 'sherlock:app-9' IN (a.canonical_key, b.canonical_key)`)).rows;
    expect(pair).toHaveLength(1);
    expect([pair[0].a, pair[0].b].sort()).toEqual(["sherlock:114", "sherlock:app-9"]); // Cap: legacy 114, app 9
    expect(pair[0].status).toBe("open");
    const renumbered = await count("SELECT count(*) AS n FROM bounty_duplicate_candidates WHERE reason LIKE '%Sherlock renumbered%'");
    expect(renumbered).toBeGreaterThan(0);
    expect(await count("SELECT count(*) AS n FROM bounty_programs WHERE merged_into IS NOT NULL")).toBe(0);
    const app9 = (await owner().query("SELECT verification, resolved FROM bounty_programs WHERE canonical_key = 'sherlock:app-9'")).rows[0];
    expect(app9.verification).toBe("official_confirmed");
    expect(app9.resolved.officialUrl).toMatchObject({ value: "https://app.sherlock.xyz/bug-bounties/9", source: "sherlock" });
    const legacy = (await owner().query("SELECT verification FROM bounty_programs WHERE canonical_key = 'sherlock:114'")).rows[0];
    expect(legacy.verification).toBe("community_reported"); // the legacy id is no longer confirmed by Sherlock itself
  });

  it("is idempotent: running again over the same content adds nothing", async () => {
    const r = await runCollection(db.pool, { trigger: "test", startedBy: "test", http: fakeHttp(standardRoutes()), now: at(2), force: true, sleep: async () => undefined });
    expect(r.checks.find((c) => c.source === "community-board")).toMatchObject({ added: 0, updated: 0, unchanged: 388 });
    expect(r.checks.find((c) => c.source === "sherlock")).toMatchObject({ added: 0, updated: 0, unchanged: 40 });
    expect(await count("SELECT count(*) AS n FROM bounty_programs")).toBe(388 + 40);
    expect(await count("SELECT count(*) AS n FROM bounty_observations")).toBe(388 + 40 + 10);
  });

  it("a failing source does not stop the others, backs off, and is reported as failed rather than empty", async () => {
    const routes = { ...standardRoutes(), "https://app.sherlock.xyz/bug-bounties": { status: 503, body: "down" } as Route };
    const r = await runCollection(db.pool, { trigger: "test", startedBy: "test", http: fakeHttp(routes), now: at(4), force: true, sleep: async () => undefined });
    expect(r.status).toBe("partial");
    expect(r.checks.find((c) => c.source === "sherlock")).toMatchObject({ outcome: "failed", error: "HTTP 503" });
    expect(r.checks.find((c) => c.source === "community-board")?.outcome).toBe("fetched");
    const s = (await owner().query("SELECT consecutive_failures, next_attempt_at FROM bounty_sources WHERE source_key = 'sherlock'")).rows[0];
    expect(s.consecutive_failures).toBe(1); expect(s.next_attempt_at.getTime()).toBeGreaterThan(at(4)().getTime());
    expect(await count("SELECT count(*) AS n FROM bounty_observations WHERE source_key = 'sherlock' AND listed")).toBe(40); // nothing delisted by a failure
    const next = await runCollection(db.pool, { trigger: "test", startedBy: "test", http: fakeHttp(standardRoutes()), now: at(4.5), sleep: async () => undefined });
    expect(next.checks.find((c) => c.source === "sherlock")?.outcome).toBe("skipped_not_due");
    // The later "not due" skip must not hide the failure (2026-12-04: Sherlock showed only skipped_not_due after its page moved).
    const sherlockHealth = async () => ((await health(db.pool)).sources as Array<Record<string, any>>).find((x) => x.source_key === "sherlock")!;
    const pub = async () => ((await publicFeed(db.pool)).sources as Array<Record<string, any>>).find((x) => x.key === "sherlock")!;
    let sh = await sherlockHealth();
    expect(sh.last_check.outcome).toBe("skipped_not_due");
    expect(sh.last_attempt).toMatchObject({ outcome: "failed", error: "HTTP 503" });
    expect(await pub()).toMatchObject({ last_outcome: "failed", failing: true });
    expect((await pub()).last_attempt_at).not.toBeNull();
    expect(JSON.stringify(await pub())).not.toContain("HTTP 503"); // the public feed carries no error text
    // Recovery: the next real attempt succeeds and the failure clears everywhere.
    await runCollection(db.pool, { trigger: "test", startedBy: "test", http: fakeHttp(standardRoutes()), now: at(4.6), force: true, sources: ["sherlock"], sleep: async () => undefined });
    sh = await sherlockHealth();
    expect(sh.last_attempt.outcome).toBe("fetched"); expect(sh.consecutive_failures).toBe(0);
    expect(await pub()).toMatchObject({ last_outcome: "fetched", failing: false });
  });

  it("a changed Sherlock page layout is a failure that keeps the last successful collection, never an empty listing", async () => {
    const before = (await owner().query("SELECT program_id, listed, content_sha256 FROM bounty_observations WHERE source_key = 'sherlock' ORDER BY program_id")).rows;
    const layout = { ...standardRoutes(), "https://app.sherlock.xyz/bug-bounties": { body: "<html><body><main>Bug bounties</main></body></html>" } as Route };
    const r = await runCollection(db.pool, { trigger: "test", startedBy: "test", http: fakeHttp(layout), now: at(5), force: true, sources: ["sherlock"], sleep: async () => undefined });
    expect(r.checks[0]).toMatchObject({ outcome: "failed", delisted: 0 });
    expect(r.checks[0]!.error).toMatch(/programs/i);
    const after = (await owner().query("SELECT program_id, listed, content_sha256 FROM bounty_observations WHERE source_key = 'sherlock' ORDER BY program_id")).rows;
    expect(after).toEqual(before);
    expect(await count("SELECT count(*) AS n FROM bounty_programs WHERE canonical_key LIKE 'sherlock:app-%' AND status = 'active'")).toBe(
      await count("SELECT count(*) AS n FROM bounty_programs WHERE canonical_key LIKE 'sherlock:app-%'"));
  });

  it("an empty answer delists nothing; a complete listing without a programme marks it no longer listed and records the change", async () => {
    const empty = { ...standardRoutes(), "https://bug-bounty-board.vercel.app/programs.json": { body: '{"programs":[]}', contentType: "application/json" } as Route };
    const r1 = await runCollection(db.pool, { trigger: "test", startedBy: "test", http: fakeHttp(empty), now: at(6), force: true, sources: ["community-board"], sleep: async () => undefined });
    expect(r1.checks[0]).toMatchObject({ outcome: "empty", delisted: 0 });
    const board = JSON.parse(BOARD_JSON()) as { programs: Array<{ p: string; id: string; max: number }> };
    board.programs = board.programs.filter((x) => !(x.p === "Immunefi" && x.id === "hyperlane"));
    const hyper = (await owner().query("SELECT id FROM bounty_programs WHERE canonical_key = 'immunefi:hyperlane'")).rows[0].id;
    const r2 = await runCollection(db.pool, { trigger: "test", startedBy: "test", http: fakeHttp({ ...standardRoutes(), "https://bug-bounty-board.vercel.app/programs.json": { body: JSON.stringify(board), contentType: "application/json" } }), now: at(7), force: true, sources: ["community-board"], sleep: async () => undefined });
    expect(r2.checks[0]).toMatchObject({ outcome: "fetched", delisted: 1 });
    expect((await owner().query("SELECT status FROM bounty_programs WHERE id = $1", [hyper])).rows[0].status).toBe("no_longer_listed");
    expect((await owner().query("SELECT old_value, new_value FROM bounty_program_changes WHERE program_id = $1 AND field = 'status'", [hyper])).rows).toEqual([{ old_value: "reported_active", new_value: "no_longer_listed" }]);
    // A listing that suddenly shrinks by more than half is not trusted for delisting.
    const tiny = { ...board, programs: board.programs.slice(0, 10) };
    const r3 = await runCollection(db.pool, { trigger: "test", startedBy: "test", http: fakeHttp({ ...standardRoutes(), "https://bug-bounty-board.vercel.app/programs.json": { body: JSON.stringify(tiny), contentType: "application/json" } }), now: at(8), force: true, sources: ["community-board"], sleep: async () => undefined });
    expect(r3.checks[0]!.delisted).toBe(0); expect(r3.checks[0]!.notes.join(" ")).toMatch(/treated as incomplete/);
    // restore the full list (hyperlane relisted)
    await runCollection(db.pool, { trigger: "test", startedBy: "test", http: fakeHttp(standardRoutes()), now: at(9), force: true, sources: ["community-board"], sleep: async () => undefined });
    expect((await owner().query("SELECT status FROM bounty_programs WHERE id = $1", [hyper])).rows[0].status).toBe("reported_active");
  });

  it("a changed reward is recorded in history, and a conflicting community figure is kept and flagged", async () => {
    const board = JSON.parse(BOARD_JSON()) as { programs: Array<{ p: string; id: string; max: number }> };
    board.programs.find((x) => x.p === "HackenProof" && x.id === "redstone-smart-contracts")!.max = 300000;
    await runCollection(db.pool, { trigger: "test", startedBy: "test", http: fakeHttp({ ...standardRoutes(), "https://bug-bounty-board.vercel.app/programs.json": { body: JSON.stringify(board), contentType: "application/json" } }), now: at(10), force: true, sources: ["community-board"], sleep: async () => undefined });
    const p = (await owner().query("SELECT verification, resolved FROM bounty_programs WHERE canonical_key = 'hackenproof:redstone-smart-contracts'")).rows[0];
    expect(p.verification).toBe("conflicting");
    expect(p.resolved.maxReward).toMatchObject({ value: 250000, source: "hackenproof", conflicts: [{ value: 300000, source: "community-board" }] });
  });

  describe("manual import", () => {
    const roundup = `<html><head><title>Roundup</title></head><body><ul>
      <li><a href="https://audits.sherlock.xyz/bug-bounties/56">Usual</a> up to $16M</li>
      <li><a href="https://immunefi.com/bug-bounty/hyperlane/information/">Hyperlane</a> — up to $2.5M</li>
      <li>NewChain Labs bug bounty: up to $75,000, see https://newchain.example/security</li>
      <li>Ordinary news line with no bounty in it.</li></ul></body></html>`;
    const http = () => fakeHttp({ ...standardRoutes(), "https://news.example/robots.txt": { status: 404, body: "" }, "https://news.example/roundup": { body: roundup },
      "https://gone.example/robots.txt": { status: 404, body: "" }, "https://gone.example/page": { status: 404, body: "nope" },
      "https://closed.example/robots.txt": { body: "User-agent: *\nDisallow: /\n", contentType: "text/plain" } });

    it("one page gives several opportunities, matched to existing records where they exist, and the report says so", async () => {
      const r = await runImport(db.pool, http(), { url: "https://news.example/roundup?utm_source=x", submittedBy: "operator" }, at(11));
      expect(r).toMatchObject({ status: "succeeded", urlKind: "web_page", retrieved: true, discovered: 3, added: 1, matched: 2 });
      expect(r.items.map((i) => [i.project, i.outcome, i.matchBasis])).toEqual([["Usual Labs", "matched", "canonical_key"], ["Hyperlane", "matched", "canonical_key"], ["NewChain Labs", "added", "new_record"]]);
      expect(r.needsVerification).toBe(3); // Usual (conflicting since the previous test), Hyperlane (community only), NewChain (one web page)
      const imp = (await owner().query("SELECT submitted_url, submitted_by, status, fetched_at IS NOT NULL AS fetched FROM bounty_imports WHERE id = $1", [r.importId])).rows[0];
      expect(imp).toEqual({ submitted_url: "https://news.example/roundup", submitted_by: "operator", status: "succeeded", fetched: true });
      const again = await runImport(db.pool, http(), { url: "https://news.example/roundup", submittedBy: "operator" }, at(11.1));
      expect(again).toMatchObject({ added: 0, discovered: 3 }); // re-importing does not duplicate
      expect(await count("SELECT count(*) AS n FROM bounty_programs WHERE name_key = 'newchain'")).toBe(1);
    });
    it("failures are reported as failures, never as an empty success", async () => {
      expect(await runImport(db.pool, http(), { url: "https://gone.example/page", submittedBy: "operator" }, at(12))).toMatchObject({ status: "failed", retrieved: false, retrieval: "HTTP 404", discovered: 0 });
      expect(await runImport(db.pool, http(), { url: "https://closed.example/page", submittedBy: "operator" }, at(12))).toMatchObject({ status: "blocked", retrieved: false });
      await expect(runImport(db.pool, http(), { url: "http://169.254.169.254/latest/meta-data", submittedBy: "operator" }, at(12))).rejects.toMatchObject({ code: "ip_literal" });
      await expect(runImport(db.pool, http(), { url: "file:///etc/passwd", submittedBy: "operator" }, at(12))).rejects.toMatchObject({ code: "unsupported_protocol" });
    });
    it("X: fetching is off by default and says why; pasted thread text gives several attributed opportunities through the same pipeline", async () => {
      const blocked = await runImport(db.pool, http(), { url: "https://x.com/bountyfeed/status/1866000000000000001", submittedBy: "operator" }, at(13));
      expect(blocked).toMatchObject({ status: "blocked", urlKind: "x_post", retrieved: false });
      expect(blocked.limitations.join(" ")).toMatch(/robots\.txt.*Paste the post or thread text/);
      const profile = await runImport(db.pool, http(), { url: "https://x.com/bountyfeed", submittedBy: "operator" }, at(13));
      expect(profile).toMatchObject({ status: "blocked", urlKind: "x_profile" });
      const text = "Bounties this week 🧵\n1. Hyperlane bug bounty up to $2.5M https://immunefi.com/bug-bounty/hyperlane/information/\n2. ZetaChain bounty up to $150k\n3. Happy Friday!";
      const r = await runImport(db.pool, http(), { url: "https://x.com/bountyfeed/status/1866000000000000001", text, kind: "x_thread", submittedBy: "operator" }, at(13));
      expect(r).toMatchObject({ status: "succeeded", urlKind: "x_thread", discovered: 2, added: 1, matched: 1 });
      const zeta = (await owner().query("SELECT p.verification, p.status, o.source_key, o.source_author, o.source_url FROM bounty_programs p JOIN bounty_observations o ON o.program_id = p.id WHERE p.name_key = 'zetachain'")).rows[0];
      expect(zeta).toEqual({ verification: "social_reported", status: "requires_verification", source_key: "x", source_author: "@bountyfeed", source_url: "https://x.com/bountyfeed/status/1866000000000000001" });
    });
    it("a platform programme URL for a disabled source is recorded from the URL without fetching it", async () => {
      const h = http();
      const r = await runImport(db.pool, h, { url: "https://immunefi.com/bug-bounty/brand-new-protocol/information/", submittedBy: "operator" }, at(14));
      expect(r).toMatchObject({ urlKind: "platform_programme", retrieved: false, added: 1 });
      expect(r.limitations.join(" ")).toMatch(/not an enabled collection source/);
      expect(h.calls.some((u) => u.includes("immunefi.com"))).toBe(false);
    });
  });

  describe("any pasted link: the user-initiated fetch policy (owner decision; default respect)", () => {
    // SYNTHETIC oEmbed response (written for this test, not a real post): same format as the recorded X response in fixtures.
    const postUrl = "https://x.com/bountyfeed/status/1866000000000000009";
    const oembed = JSON.stringify({ url: postUrl, author_name: "Bounty Feed", author_url: "https://x.com/bountyfeed",
      html: '<blockquote class="twitter-tweet"><p lang="en" dir="ltr">New: Hyperlane bug bounty up to $2.5M <a href="https://t.co/hyp">immunefi.com/bug-bounty/hy…</a></p>&mdash; Bounty Feed (@bountyfeed) <a href="' + postUrl + '">November 26, 2026</a></blockquote>' });
    const routes = () => fakeHttp({ ...standardRoutes(),
      "https://blocked.example/robots.txt": { body: "User-agent: *\nDisallow: /\n", contentType: "text/plain" },
      "https://blocked.example/roundup": { body: '<html><head><title>Roundup</title></head><body><a href="https://audits.sherlock.xyz/bug-bounties/56">Usual</a> up to $16M</body></html>' },
      [`https://publish.x.com/oembed?url=${encodeURIComponent(postUrl)}&omit_script=1&dnt=true`]: { body: oembed, contentType: "application/json" },
      "https://t.co/hyp": { status: 301, body: "", location: "https://immunefi.com/bug-bounty/hyperlane/information/" },
      "https://t.co/post": { status: 301, body: "", location: postUrl } });

    it("a page whose robots.txt disallows crawlers: blocked under 'respect', fetched once and labelled under 'user_initiated'", async () => {
      expect(await runImport(db.pool, routes(), { url: "https://blocked.example/roundup", submittedBy: "operator" }, at(13.5), "respect")).toMatchObject({ status: "blocked", retrieved: false });
      const r = await runImport(db.pool, routes(), { url: "https://blocked.example/roundup", submittedBy: "operator" }, at(13.5), "user_initiated");
      expect(r).toMatchObject({ status: "succeeded", retrieved: true, discovered: 1, matched: 1 });
      expect(r.limitations.join(" ")).toMatch(/robots\.txt disallows crawlers here .*user-initiated import policy/);
    });
    it("an X post: read through oEmbed, its t.co links expanded, matched by platform link and attributed to the author", async () => {
      expect(await runImport(db.pool, routes(), { url: postUrl, submittedBy: "operator" }, at(13.6), "respect")).toMatchObject({ status: "blocked" });
      const h = routes();
      const r = await runImport(db.pool, h, { url: postUrl, submittedBy: "operator" }, at(13.6), "user_initiated");
      expect(r).toMatchObject({ status: "succeeded", urlKind: "x_post", retrieved: true, retrieval: "one post through X's oEmbed endpoint", discovered: 1, matched: 1 });
      expect(r.items[0]).toMatchObject({ project: "Hyperlane", matchBasis: "canonical_key" });
      expect(h.calls).toContain("https://t.co/hyp");
      const o = (await owner().query("SELECT source_author, published_at FROM bounty_observations WHERE source_key = 'x' AND source_url = $1", [postUrl])).rows[0];
      expect(o.source_author).toBe("Bounty Feed (@bountyfeed)");
    });
    it("a pasted short link is expanded to the post it points to", async () => {
      const r = await runImport(db.pool, routes(), { url: "https://t.co/post", submittedBy: "operator" }, at(13.7), "user_initiated");
      expect(r).toMatchObject({ urlKind: "x_post", status: "succeeded", matched: 1 });
      expect(r.limitations.join(" ")).toMatch(/short link https:\/\/t\.co\/post expanded to https:\/\/x\.com\/bountyfeed\/status\/1866000000000000009/);
    });
    it("an X profile stays text-only under either policy (no API access)", async () => {
      expect(await runImport(db.pool, routes(), { url: "https://x.com/bountyfeed", submittedBy: "operator" }, at(13.8), "user_initiated")).toMatchObject({ status: "blocked", urlKind: "x_profile" });
    });
  });

  describe("X posts: first party, third party, and never a downgrade", () => {
    const oembedRoute = (url: string) => `https://publish.x.com/oembed?url=${encodeURIComponent(url)}&omit_script=1&dnt=true`;
    const yenoUrl = "https://x.com/yenomarkets/status/2126677303245918631"; // as pasted by the owner
    // SYNTHETIC third-party posts (written for these tests), in the format of the recorded X response.
    const shareUrl = "https://x.com/bountyfeed/status/1866000000000000021"; const newUrl = "https://x.com/bountyfeed/status/1866000000000000022";
    const post = (url: string, text: string) => JSON.stringify({ url, author_name: "Bounty Feed", author_url: "https://x.com/bountyfeed",
      html: `<blockquote class="twitter-tweet"><p lang="en" dir="ltr">${text}</p>&mdash; Bounty Feed (@bountyfeed) <a href="${url}">November 27, 2026</a></blockquote>` });
    const routes = () => fakeHttp({ ...standardRoutes(),
      [oembedRoute(yenoUrl)]: { body: fixture("x-oembed-yeno.json"), contentType: "application/json" },
      [oembedRoute(shareUrl)]: { body: post(shareUrl, "Reminder: @hyperlane pays up to $3M for criticals https://immunefi.com/bug-bounty/hyperlane/information/"), contentType: "application/json" },
      [oembedRoute(newUrl)]: { body: post(newUrl, "Big news from @OtherProto: a new bug bounty up to $50,000 for critical bugs. Details: otherproto.xyz/security"), contentType: "application/json" } });
    const programme = async (id: string) => (await owner().query(
      "SELECT p.project_name, p.verification, p.verification_strength, p.verification_evidence, p.status, p.status_basis, s.components->'credibility' AS credibility FROM bounty_programs p JOIN bounty_scores s ON s.program_id = p.id AND s.scoring_version = 'bounty-rank/2' WHERE p.id = $1", [id])).rows[0];

    it("the YeNo case (a NEW import): named from the author account, project_announced likely (40), the basis recorded and explained", async () => {
      const r = await runImport(db.pool, routes(), { url: "https://x.com/yenomarkets/status/2126677303245918631", submittedBy: "operator" }, at(13.9), "user_initiated");
      expect(r).toMatchObject({ status: "succeeded", urlKind: "x_post", added: 1 });
      const basis = "posted by @YeNoMarkets, the project's own account (likely): the post gives a contact address at yeno.market, which matches the account";
      expect(r.items[0]).toMatchObject({ project: "YeNo", maxReward: 10000, verification: "project_announced", basis });
      expect(r.suggestedLinks).toEqual(["https://yeno.market"]);
      const p = await programme(r.items[0]!.programId);
      expect(p).toMatchObject({ project_name: "YeNo", verification: "project_announced", verification_strength: "likely", status: "requires_verification", status_basis: `known only from a post or a manual import; ${basis}` });
      const why = `announced by @yenomarkets, likely the project's own account (${basis}); not confirmed: no official listing or operator mapping links @yenomarkets to the programme`;
      expect(p.credibility).toEqual({ score: 40, why });
      expect(p.verification_evidence).toMatchObject({ strength: "likely", reason: why, basis, handle: "yenomarkets", trigger: "observation", linked_by: null, rules: "project-announced/1" });
    });
    it("a third-party post about a known Immunefi programme attaches to it and changes neither its verification nor its credibility", async () => {
      const id = (await owner().query("SELECT id FROM bounty_programs WHERE canonical_key = 'immunefi:hyperlane'")).rows[0].id;
      const before = await programme(id);
      const programmes = await count("SELECT count(*) AS n FROM bounty_programs");
      const r = await runImport(db.pool, routes(), { url: shareUrl, submittedBy: "operator" }, at(13.95), "user_initiated");
      expect(r).toMatchObject({ status: "succeeded", discovered: 1, added: 0, matched: 1, suggestedLinks: [] });
      expect(r.items[0]).toMatchObject({ programId: id, matchBasis: "canonical_key" });
      expect(await count("SELECT count(*) AS n FROM bounty_programs")).toBe(programmes);
      const after = await programme(id);
      expect(after).toMatchObject({ project_name: before.project_name, verification: before.verification, status: before.status, status_basis: before.status_basis });
      expect(after.credibility).toEqual(before.credibility);
      expect(after.verification_strength).toBeNull();
      // the post's conflicting reward ($3M) is kept as a conflict on the field; the official figure stays the value
      const m = (await owner().query("SELECT resolved->'maxReward' AS m FROM bounty_programs WHERE id = $1", [id])).rows[0].m;
      expect(m.value).not.toBe(3000000);
      expect(m.conflicts).toEqual(expect.arrayContaining([expect.objectContaining({ value: 3000000, source: "x" })]));
    });
    it("a third-party post about a new protocol: named from the mention and its domain, social_reported, the official link suggested", async () => {
      const r = await runImport(db.pool, routes(), { url: newUrl, submittedBy: "operator" }, at(13.97), "user_initiated");
      expect(r).toMatchObject({ status: "succeeded", added: 1, suggestedLinks: ["https://otherproto.xyz/security"] });
      expect(r.items[0]).toMatchObject({ project: "OtherProto", verification: "social_reported", basis: "shared by @bountyfeed (third-party post); project named from @OtherProto mentioned in the post and its domain otherproto.xyz" });
      expect(r.limitations.join(" ")).toMatch(/not fetched; import them to verify the programme: https:\/\/otherproto\.xyz\/security/);
      const h = routes(); await runImport(db.pool, h, { url: newUrl, submittedBy: "operator" }, at(13.98), "user_initiated");
      expect(h.calls.some((u) => u.includes("otherproto.xyz"))).toBe(false);
    });
    it("pasted text without a post URL works as before: no author, no attribution", async () => {
      const r = await runImport(db.pool, routes(), { text: "Big news from @OtherProto: a new bug bounty up to $50,000 for critical bugs.", submittedBy: "operator" }, at(13.99));
      expect(r).toMatchObject({ status: "succeeded", urlKind: "text_only", discovered: 1, suggestedLinks: [] });
      expect(r.items[0]).toMatchObject({ project: "Big news from OtherProto" });
      expect(r.items[0]!.basis).toBeUndefined();
    });
  });

  it("corrections are recorded with their author and win, with history; merging duplicates keeps every source", async () => {
    const zeta = (await owner().query("SELECT id FROM bounty_programs WHERE name_key = 'zetachain'")).rows[0].id;
    await expect(addCorrection(db.pool, zeta, { field: "maxReward", value: 200000, note: "", by: "operator" })).rejects.toMatchObject({ code: "note_required" });
    const r = await addCorrection(db.pool, zeta, { field: "maxReward", value: 200000, note: "checked the project's security page", by: "operator" }, at(15)());
    expect(r.resolved.maxReward).toMatchObject({ value: 200000, source: "operator", conflicts: [{ value: 150000, source: "x" }] });
    expect(await count("SELECT count(*) AS n FROM bounty_program_changes WHERE program_id = $1 AND field = 'maxReward'", [zeta])).toBe(1);
    const cand = (await owner().query("SELECT d.id, d.program_a, d.program_b FROM bounty_duplicate_candidates d WHERE d.status = 'open' ORDER BY created_at LIMIT 1")).rows[0];
    expect(cand).toBeTruthy();
    const before = await count("SELECT count(*) AS n FROM bounty_observations WHERE program_id IN ($1, $2)", [cand.program_a, cand.program_b]);
    const m = await decideDuplicate(db.pool, cand.id, "merge", "operator", at(16)());
    expect(await count("SELECT count(*) AS n FROM bounty_observations WHERE program_id = $1", [m.survivor])).toBe(before);
    expect(await count("SELECT count(*) AS n FROM bounty_programs WHERE merged_into = $1", [m.survivor])).toBe(1);
    await expect(decideDuplicate(db.pool, cand.id, "reject", "operator")).rejects.toMatchObject({ code: "invalid_state" });
  });

  describe("resolving a source-access decision: enabling Immunefi or Cantina collects them; a blocked source cannot be enabled", () => {
    it("enabling a source whose adapter is blocked is refused (simulated on the Cantina row; Cantina's own adapter is no longer blocked)", async () => {
      await expect(setBountySourceEnabled(db.pool, "cantina", true, "operator", { adapterBlocked: true })).rejects.toMatchObject({ code: "source_blocked" });
      expect((await owner().query("SELECT enabled FROM bounty_sources WHERE source_key='cantina'")).rows[0].enabled).toBe(false);
    });
    it("once enabled, Cantina's programme pages are collected: board listings merge by programme URL, the rest are added, and a programme gone from the sitemap is no longer listed", async () => {
      const r0 = await runCollection(db.pool, { trigger: "test", startedBy: "t", http: fakeHttp(standardRoutes()), now: at(22), force: true, sources: ["cantina"], sleep: async () => undefined });
      expect(r0.checks[0]!.outcome).toBe("skipped_blocked"); // switched off in beforeAll: nothing is fetched while it is off
      const en = await setBountySourceEnabled(db.pool, "cantina", true, "owner", { adapterBlocked: !!ADAPTERS.cantina!.blocked, accessStatus: "permitted", note: "owner: pull Cantina like Immunefi (sitemap and programme pages only)" });
      expect(en).toMatchObject({ enabled: true, accessStatus: "permitted" });
      // the enable call on a row that is already on (as 0059 ships it) is harmless
      expect(await setBountySourceEnabled(db.pool, "cantina", true, "owner", { adapterBlocked: !!ADAPTERS.cantina!.blocked, accessStatus: "permitted" })).toMatchObject({ enabled: true, accessStatus: "permitted" });
      const before = await count("SELECT count(*) AS n FROM bounty_programs");
      const http = fakeHttp(standardRoutes());
      const r = await runCollection(db.pool, { trigger: "test", startedBy: "t", http, now: at(23), force: true, sources: ["cantina"], sleep: async () => undefined });
      expect(r.checks[0]).toMatchObject({ outcome: "fetched", listings: 3, added: 2, matched: 1, delisted: 0 });
      expect(http.calls.every((u) => u.startsWith("https://cantina.xyz/") && !/\/api\//.test(u))).toBe(true);
      expect(await count("SELECT count(*) AS n FROM bounty_programs")).toBe(before + 2); // Euler was already on the board: merged, not duplicated
      const euler = (await owner().query(`SELECT id, verification, status, resolved FROM bounty_programs WHERE canonical_key = 'cantina:${CANTINA_EULER_ID}'`)).rows[0];
      expect(euler.verification).toBe("official_confirmed"); expect(euler.status).toBe("active");
      expect(euler.resolved.maxReward).toMatchObject({ value: 1500000, source: "cantina" });
      expect(euler.resolved.otherUrls.value).toContain("https://github.com/euler-xyz/euler-vault-kit");
      expect((await owner().query("SELECT source_key FROM bounty_observations WHERE program_id = $1 ORDER BY source_key", [euler.id])).rows.map((x) => x.source_key)).toEqual(["cantina", "community-board"]);
      const panoptic = (await owner().query(`SELECT status, verification FROM bounty_programs WHERE canonical_key = 'cantina:${CANTINA_PANOPTIC_ID}'`)).rows[0];
      expect(panoptic).toEqual({ status: "closed", verification: "official_confirmed" }); // "Judging": takes no new reports
      // nothing of the page is stored: observation fields carry no HTML
      expect(await count("SELECT count(*) AS n FROM bounty_observations WHERE source_key = 'cantina' AND fields::text ~* '<(div|script|html)'")).toBe(0);
      // a second run where Panoptic has left the sitemap: it is marked no longer listed, the others are unchanged
      const sitemap = CANTINA_SITEMAP_0().replace(new RegExp(`<url><loc>https://cantina\\.xyz/bounties/${CANTINA_PANOPTIC_ID}</loc>.*?</url>\\n?`), "");
      const r2 = await runCollection(db.pool, { trigger: "test", startedBy: "t", http: fakeHttp({ ...standardRoutes(), "https://cantina.xyz/sitemap-0.xml": { body: sitemap } }), now: at(24), force: true, sources: ["cantina"], sleep: async () => undefined });
      expect(r2.checks[0]).toMatchObject({ outcome: "fetched", listings: 2, unchanged: 2, delisted: 1 });
      expect((await owner().query(`SELECT status FROM bounty_programs WHERE canonical_key = 'cantina:${CANTINA_PANOPTIC_ID}'`)).rows[0].status).toBe("no_longer_listed");
      // switch it off again so later tests see the registry they were written against
      await setBountySourceEnabled(db.pool, "cantina", false, "owner", { accessStatus: "blocked_robots" });
    });
    it("once enabled, Immunefi's public-api is collected, programmes are officially confirmed with in-scope repos, and they become research candidates", async () => {
      const r0 = await runCollection(db.pool, { trigger: "test", startedBy: "t", http: fakeHttp(standardRoutes()), now: at(20), force: true, sources: ["immunefi"], sleep: async () => undefined });
      expect(["skipped_blocked", "skipped_disabled"]).toContain(r0.checks[0]!.outcome); // off until the owner decides
      const en = await setBountySourceEnabled(db.pool, "immunefi", true, "owner", { accessStatus: "permitted", note: "owner approved reading the public-api endpoint" });
      expect(en).toMatchObject({ enabled: true, accessStatus: "permitted" });
      const r = await runCollection(db.pool, { trigger: "test", startedBy: "t", http: fakeHttp(standardRoutes()), now: at(21), force: true, sources: ["immunefi"], sleep: async () => undefined });
      expect(r.checks[0]).toMatchObject({ outcome: "fetched", listings: 12 });
      const comp = (await owner().query("SELECT verification, status, resolved FROM bounty_programs WHERE canonical_key='immunefi:compoundfinance'")).rows[0];
      expect(comp.verification).toBe("official_confirmed");
      expect(comp.resolved.chains.value).toContain("ETH");
      const cand = await researchCandidates(db.pool);
      const c = cand.find((x) => (x as { key: string }).key === "immunefi:compoundfinance") as { eligibility: { tier: string; engineSuitable: boolean } } | undefined;
      expect(c).toBeTruthy(); expect(c!.eligibility).toMatchObject({ tier: "eligible", engineSuitable: true });
      // restore the shipped default so later tests see the registry as deployed
      await setBountySourceEnabled(db.pool, "immunefi", false, "owner", { accessStatus: "blocked_terms" });
    });
  });

  it("the API: operator routes need the token, the public feed does not and carries no descriptions or import text", async () => {
    const app = buildApp({ pool: db.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }), engineInfo: { expectedMigrations: null }, bounties: { http: fakeHttp(standardRoutes()), publicCacheMs: 0 } });
    try {
      expect((await app.inject({ method: "GET", url: "/v1/bounties" })).statusCode).toBe(401);
      expect((await app.inject({ method: "POST", url: "/v1/bounties/imports", payload: { url: "https://news.example/x" } })).statusCode).toBe(401);
      const auth = { authorization: `Bearer ${TOKEN}` };
      const list = await app.inject({ method: "GET", url: "/v1/bounties?chain=Ethereum&sort=reward&limit=5", headers: auth });
      expect(list.statusCode).toBe(200);
      const body = list.json() as { total: number; items: Array<{ reward: string; resolved: { chains: { value: string[] } } }> };
      expect(body.items).toHaveLength(5);
      expect(body.items.every((i) => i.resolved.chains.value.includes("Ethereum"))).toBe(true);
      const rewards = body.items.map((i) => Number(i.reward)); expect([...rewards].sort((a, b) => b - a)).toEqual(rewards);
      expect((await app.inject({ method: "GET", url: "/v1/bounties?verification=official_confirmed&limit=500", headers: auth })).json().items.every((i: { verification: string }) => i.verification === "official_confirmed")).toBe(true);
      expect((await app.inject({ method: "GET", url: "/v1/bounties?sort=bogus", headers: auth })).statusCode).toBe(400);
      const id = body.items[0] as unknown as { id: string };
      const detail = (await app.inject({ method: "GET", url: `/v1/bounties/${id.id}`, headers: auth })).json();
      expect(detail.observations.length).toBeGreaterThan(0); expect(Array.isArray(detail.changes)).toBe(true);
      const h = (await app.inject({ method: "GET", url: "/v1/bounties/health", headers: auth })).json();
      expect(h.sources.find((s: { source_key: string }) => s.source_key === "immunefi")).toMatchObject({ access_status: "blocked_terms", enabled: false });
      const bad = await app.inject({ method: "POST", url: "/v1/bounties/imports", headers: auth, payload: { url: "https://localhost/admin" } });
      expect(bad.statusCode).toBe(400); expect(bad.json().error).toBe("private_host");
      const pub = await app.inject({ method: "GET", url: "/public/bounties.json" });
      expect(pub.statusCode).toBe(200);
      const feed = pub.json() as { programmes: Array<Record<string, unknown>>; overview: Record<string, number>; sources: unknown[] };
      expect(feed.programmes.length).toBe(feed.overview.total);
      expect(JSON.stringify(feed)).not.toMatch(/"description"|submitted_text|correctionNote|checked the project's security page/);
      expect(feed.programmes[0]).toHaveProperty("explanation");
      const direct = await publicFeed(db.pool) as { programmes: unknown[] };
      expect(direct.programmes.length).toBe(await count("SELECT count(*) AS n FROM bounty_programs WHERE merged_into IS NULL"));
    } finally { await app.close(); } // closes the pool: keep this the last test
  });
});
