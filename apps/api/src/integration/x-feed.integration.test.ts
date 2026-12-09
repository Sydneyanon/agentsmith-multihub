import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { buildApp } from "../app.js";
import { AuthFailureLimiter } from "../auth.js";
import { HACK_NOTES_PER_DAY } from "../bounties/hack-notes.js";
import type { HttpGet } from "../bounties/http.js";
import { autoSelectForHunting } from "../bounties/hunt-select.js";
import { X_FEED_SEED } from "../bounties/testing/x-feed-seed.js";
import { migratedTestDatabase, REPO_ROOT, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * The X bounty feed and the hack-notes inbox (migration 0055) over real Postgres. Covers: the owner's five test entries through the
 * real participant route with a grok x_scout token (one post split into three entries sharing a source post), trust levels, dedupe
 * by official link onto a programme the collectors already hold (no new programme, a "seen on X" note, fresher), the auto-hunt guard
 * (trust 40 or below, or a bond, is never selected automatically; the database refuses it too), the bond flag, the owner-only hunt
 * tick with history, dismiss, hack notes (grok only, append-only, deduplicated, date filters, daily limit, the rank boost), token
 * scopes, the owner's Import still landing in the same ranked list, the rollback, and that nothing is ever fetched.
 */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const TOKEN = randomBytes(36).toString("base64url");
const ROUTE = "/v1/council/participant/bounty-suggestions";
const HACKS = "/v1/council/participant/hack-notes";
type Tok = { token: string; token_id: string };
type Item = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

describe.skipIf(skipIntegration)("X bounty feed and hack notes (0055)", () => {
  let db: TestDatabase; let app: FastifyInstance;
  const fetched: string[] = [];
  const http: HttpGet = (async (url: string) => { fetched.push(String(url)); throw new Error("no fetch is allowed in this test"); }) as unknown as HttpGet;
  const req = (token: string | null, method: "GET" | "POST", url: string, body?: unknown) => app.inject({ method, url, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body !== undefined ? { "content-type": "application/json" } : {}) }, ...(body !== undefined ? { payload: JSON.stringify(body) } : {}) });
  const issue = async (participant: string, scope?: string) => { const r = await req(TOKEN, "POST", "/v1/council/tokens", { participant, label: `SYNTHETIC ${participant}`, ...(scope ? { scope } : {}) }); return r; };
  const board = async (): Promise<Item[]> => { const r = await req(TOKEN, "GET", "/v1/bounties/board"); expect(r.statusCode, r.body).toBe(200); return r.json().items; };
  const byName = async (name: string) => (await board()).find((i) => i.project === name);
  const entry = (i: string, over: Record<string, unknown> = {}) => ({ title: `SYNTHETIC ${i}`, url: null, source_url: `https://x.com/someone/status/9${i.length}${i.charCodeAt(0)}`, platform: "Example", max_reward_text: "up to $20,000",
    scope_summary: "SYNTHETIC", code_url: null, deadline: null, kind: "contract", needed_capability: "rust-anchor", ...over });
  const hack = (i: string, over: Record<string, unknown> = {}) => ({ primary_url: `https://rekt.example/${i}`, hack_date: "2026-11-25", protocol: `SYNTHETIC ${i}`, amount_lost_text: "$2M", what_went_wrong: "SYNTHETIC: a missing signer check",
    bug_type: "access control", code_kinds: ["rust", "lending"], ...over });
  let scout: Tok; let grok: Tok; let claude: Tok; let gpt: Tok;
  const posted: Item[] = [];

  beforeAll(async () => {
    db = await migratedTestDatabase();
    app = buildApp({ pool: db.pool, apiBearerToken: TOKEN, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1000, globalMax: 1000, windowMs: 60_000 }),
      engineInfo: { expectedMigrations: null }, bounties: { http, publicCacheMs: 0 }, council: { notifyGrok: () => undefined } });
    await app.ready();
    const s = await issue("grok", "x_scout"); expect(s.statusCode, s.body).toBe(201); scout = s.json();
    grok = (await issue("grok")).json(); claude = (await issue("claude")).json(); gpt = (await issue("gpt")).json();
  });
  afterAll(async () => { await app?.close(); await db?.drop(); });

  it("0055 is applied; every new table and column carries a comment", async () => {
    expect((await db.ownerPool.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((r) => r.name)).toContain("0055_x_bounty_feed.sql");
    const tables = ["bounty_x_sightings", "bounty_hunt_selections", "hack_notes"];
    for (const t of tables) expect((await db.ownerPool.query("SELECT obj_description($1::regclass, 'pg_class') AS c", [t])).rows[0].c, t).toBeTruthy();
    const uncommented = await db.ownerPool.query(`SELECT a.attrelid::regclass::text AS t, a.attname FROM pg_attribute a WHERE a.attrelid IN ('bounty_x_sightings'::regclass, 'bounty_hunt_selections'::regclass, 'hack_notes'::regclass, 'bounty_suggestions'::regclass, 'bounty_programs'::regclass)
      AND a.attnum > 0 AND NOT a.attisdropped AND col_description(a.attrelid, a.attnum) IS NULL AND (a.attrelid IN ('bounty_x_sightings'::regclass, 'bounty_hunt_selections'::regclass, 'hack_notes'::regclass, 'bounty_suggestions'::regclass)
      OR a.attname LIKE 'dismissed%')`);
    expect(uncommented.rows).toEqual([]);
  });

  it("token scope: x_scout is for grok only; it reaches only the two adding routes", async () => {
    for (const p of ["claude", "gpt"]) { const r = await issue(p, "x_scout"); expect(r.statusCode, p).toBe(400); }
    expect((await issue("grok", "everything")).statusCode).toBe(400);
    for (const [m, u] of [["GET", "/v1/council/participant/me"], ["GET", "/v1/council/participant/threads"], ["GET", ROUTE], ["POST", "/v1/council/participant/scout-runs"], ["POST", "/v1/council/participant/hunt-reports"]] as const) {
      const r = await req(scout.token, m, u, m === "POST" ? {} : undefined);
      expect([r.statusCode, r.json().error], `${m} ${u}`).toEqual([403, "scope_not_allowed"]);
    }
    expect((await req(scout.token, "GET", "/v1/bounties/board")).statusCode).toBe(401); // owner routes refuse it like any participant token
    expect((await req(grok.token, "GET", "/v1/council/participant/me")).json()).toMatchObject({ participant: "grok", scope: "council_post" });
  });

  it("the five test entries go straight in: one post split into three, each with its own official link, sharing the source post", async () => {
    for (const b of X_FEED_SEED) {
      const r = await req(scout.token, "POST", ROUTE, b);
      expect(r.statusCode, r.body).toBe(201);
      expect(r.json()).toMatchObject({ duplicate: false, suggestion: { status: "listed", trust_level: "official_link", trust_score: 65, url: b.url, source_url: b.source_url }, programme: { matched_existing: false } });
      posted.push(r.json());
    }
    const shared = posted.filter((p) => p.suggestion.source_url === "https://x.com/AZ1Z1M/status/2130343672357257498");
    expect(shared).toHaveLength(3);
    expect(new Set(shared.map((p) => p.suggestion.url)).size).toBe(3);
    expect(new Set(shared.map((p) => p.programme.id)).size).toBe(3);
    const items = await board();
    for (const name of ["Safe", "SendAI Fraction", "Across", "Marginfi", "Squads"]) {
      const it = items.find((i) => String(i.project).startsWith(name));
      expect(it, name).toBeTruthy();
      expect(it!.scoring_version).toBe("bounty-rank/3");
      expect(it!.x).toMatchObject({ trust_level: "official_link", trust_score: 65, status: "listed" });
      expect(it!.trust).toBe(65);
      expect(it!.expected_profit_usd).toBeGreaterThan(0);
      expect(it!.official_url).toMatch(/^https:\/\/placeholder\.invalid\//);
      expect(it!.seen_on_x).toBeTruthy();
    }
    const safe = items.find((i) => String(i.project).startsWith("Safe"))!;
    expect(safe.bond).toEqual({ text: "1337 SAFE" }); expect(safe.x.bond_required).toBe(true);
    const send = items.find((i) => String(i.project).startsWith("SendAI"))!;
    expect(send.x.payout_model).toBe("self_hosted"); expect(send.bond).toBeNull();
    expect(send.profit_line).toMatch(/the project pays itself|platform rules/);
  });

  it("trust levels: project's own confirmed account 60, unconfirmed 40, no official link 20 and the link is not clickable", async () => {
    const conf = await req(scout.token, "POST", ROUTE, entry("conf", { poster_handle: "proj", poster_is_project: true, project_account_evidence_url: "https://proj.example/about" }));
    expect(conf.json().suggestion).toMatchObject({ trust_level: "project_confirmed", trust_score: 60 });
    const unconf = await req(scout.token, "POST", ROUTE, entry("unconf", { poster_handle: "proj2", poster_is_project: true }));
    expect(unconf.json().suggestion).toMatchObject({ trust_level: "project_unconfirmed", trust_score: 40 });
    const badge = await req(scout.token, "POST", ROUTE, entry("badge", { poster_is_project: true, project_account_evidence_url: "https://x.com/proj3" }));
    expect(badge.statusCode).toBe(400); // a page on X is never evidence
    const unv = await req(scout.token, "POST", ROUTE, entry("unv", { unverified_link: "https://maybe.example/bounty" }));
    expect(unv.json().suggestion).toMatchObject({ trust_level: "unverified", trust_score: 20, url: null });
    const it = (await board()).find((i) => i.x?.suggestion_id === unv.json().suggestion.id)!;
    expect(it.official_url).toBeNull(); expect(it.x.unverified_link).toBe("https://maybe.example/bounty"); expect(it.trust).toBe(20);
    expect((await req(scout.token, "POST", ROUTE, entry("x-as-official", { url: "https://x.com/proj/status/1" }))).statusCode).toBe(400);
    expect((await req(scout.token, "POST", ROUTE, entry("bond-no-text", { bond_required: true }))).statusCode).toBe(400);
  });

  it("dedupe by official link: an entry for a programme the collectors hold matches it; no new programme; 'seen on X' is recorded and it is fresher", async () => {
    // a collector-held programme (inserted like a platform collector would: official platform listing, old)
    const imp = await req(TOKEN, "POST", "/v1/bounties/imports", { text: "Usual bug bounty up to $16M on Sherlock: https://audits.sherlock.xyz/bug-bounties/56" });
    expect([201, 422]).toContain(imp.statusCode);
    const held = (await db.pool.query("SELECT id FROM bounty_programs WHERE canonical_key = 'sherlock:56'")).rows[0]?.id as string | undefined;
    expect(held, imp.body).toBeTruthy();
    const before = (await db.pool.query("SELECT count(*)::int AS n FROM bounty_programs")).rows[0].n;
    const r = await req(scout.token, "POST", ROUTE, entry("usual", { title: "Usual on X", url: "https://audits.sherlock.xyz/bug-bounties/56?utm_source=x", official_link_kind: "platform_listing", source_url: "https://x.com/usual/status/77" }));
    expect(r.statusCode, r.body).toBe(201);
    expect(r.json().programme).toMatchObject({ id: held, matched_existing: true });
    expect((await db.pool.query("SELECT count(*)::int AS n FROM bounty_programs")).rows[0].n).toBe(before);
    const s = await db.pool.query("SELECT program_id, matched_existing, source_url FROM bounty_x_sightings WHERE program_id = $1", [held]);
    expect(s.rows).toEqual([{ program_id: held, matched_existing: true, source_url: "https://x.com/usual/status/77" }]);
    const detail = (await req(TOKEN, "GET", `/v1/bounties/${held}`)).json();
    expect(detail.sightings.length).toBe(1);
    const it = (await board()).find((i) => i.id === held)!;
    expect(it.seen_on_x).toBeTruthy();
    const sc = (await db.pool.query("SELECT components->'freshness'->>'why' AS why FROM bounty_scores WHERE program_id = $1 AND scoring_version = 'bounty-rank/3'", [held])).rows[0].why;
    expect(sc).toMatch(/^seen on X 0 days ago/);
    // the same entry again (another post) is a duplicate answer plus one more sighting, never a second row or programme
    const again = await req(scout.token, "POST", ROUTE, entry("usual2", { title: "Usual again", url: "https://AUDITS.sherlock.xyz/bug-bounties/56/", source_url: "https://x.com/other/status/78" }));
    expect([again.statusCode, again.json().duplicate]).toEqual([200, true]);
    expect((await db.pool.query("SELECT count(*)::int AS n FROM bounty_x_sightings WHERE program_id = $1", [held])).rows[0].n).toBe(2);
    expect((await db.pool.query("SELECT count(*)::int AS n FROM bounty_programs")).rows[0].n).toBe(before);
  });

  it("the auto-hunt guard: trust 40 or below, or a bond, is never selected automatically; the database refuses it too", async () => {
    const id40 = (await db.pool.query("SELECT program_id FROM bounty_suggestions WHERE trust_level = 'project_unconfirmed'")).rows[0].program_id;
    await expect(autoSelectForHunting(db.pool, id40, "future-rule")).rejects.toMatchObject({ code: "auto_select_refused" });
    const safe = posted[0]!.programme.id;
    await expect(autoSelectForHunting(db.pool, safe, "future-rule")).rejects.toThrow(/bond/);
    await expect(db.pool.query("INSERT INTO bounty_hunt_selections (program_id, selected, decided_by, trust_score, bond_required, bond_acknowledged) VALUES ($1, true, 'auto:x', 40, false, false)", [id40])).rejects.toThrow();
    const send = posted[1]!.programme.id;
    const ok = await autoSelectForHunting(db.pool, send, "future-rule");
    expect(ok).toMatchObject({ selected: true, decided_by: "auto:future-rule", trust_score: 65 });
    await db.pool.query("INSERT INTO bounty_hunt_selections (program_id, selected, decided_by, trust_score, bond_required, bond_acknowledged) VALUES ($1, false, 'operator', 65, false, false)", [send]); // undo for the next test
  });

  it("the hunt tick is owner only; a bond needs the owner's explicit decision; history is kept", async () => {
    const safe = posted[0]!.programme.id;
    for (const t of [scout.token, grok.token, claude.token, null]) expect((await req(t, "POST", `/v1/bounties/${safe}/hunt`, { selected: true, bond_acknowledged: true })).statusCode).toBe(401);
    for (const t of [scout.token, grok.token]) expect((await req(t, "GET", "/v1/bounties/hunting")).statusCode).toBe(401);
    const noAck = await req(TOKEN, "POST", `/v1/bounties/${safe}/hunt`, { selected: true });
    expect([noAck.statusCode, noAck.json().error]).toEqual([409, "bond_decision_required"]);
    expect(noAck.json().message).toMatch(/1337 SAFE/);
    const yes = await req(TOKEN, "POST", `/v1/bounties/${safe}/hunt`, { selected: true, bond_acknowledged: true, note: "worth it" });
    expect(yes.statusCode, yes.body).toBe(200);
    expect(yes.json()).toMatchObject({ selected: true, decided_by: "operator", bond_required: true, bond_acknowledged: true });
    const across = posted[2]!.programme.id;
    expect((await req(TOKEN, "POST", `/v1/bounties/${across}/hunt`, { selected: true })).statusCode).toBe(200);
    expect((await req(TOKEN, "POST", `/v1/bounties/${across}/hunt`, { selected: false })).statusCode).toBe(200);
    const h = (await req(TOKEN, "GET", "/v1/bounties/hunting")).json();
    expect(h.items.map((i: Item) => i.program_id)).toEqual([safe]);
    expect(h.history.filter((x: Item) => x.program_id === across).map((x: Item) => x.selected)).toEqual([false, true]);
    expect((await byName("Safe bug bounty") ?? (await board()).find((i) => i.id === safe))!.hunt).toMatchObject({ selected: true });
    await expect(db.pool.query("UPDATE bounty_hunt_selections SET selected = false")).rejects.toThrow();
    await expect(db.pool.query("DELETE FROM bounty_hunt_selections")).rejects.toThrow();
    expect((await req(TOKEN, "POST", "/v1/bounties/00000000-0000-4000-8000-000000000000/hunt", { selected: true })).statusCode).toBe(404);
  });

  it("dismiss replaces reject for a listed entry: owner only, once; the programme leaves the list", async () => {
    const unv = (await db.pool.query("SELECT id, program_id FROM bounty_suggestions WHERE trust_level = 'unverified' AND title = 'SYNTHETIC unv'")).rows[0];
    expect((await req(scout.token, "POST", `/v1/bounties/suggestions/${unv.id}/dismiss`, {})).statusCode).toBe(401);
    const d = await req(TOKEN, "POST", `/v1/bounties/suggestions/${unv.id}/dismiss`, { note: "not real" });
    expect(d.statusCode, d.body).toBe(200);
    expect(d.json()).toMatchObject({ status: "dismissed", decided_by: "operator", decision_note: "not real" });
    expect((await board()).some((i) => i.id === unv.program_id)).toBe(false);
    expect((await req(TOKEN, "POST", `/v1/bounties/suggestions/${unv.id}/dismiss`, {})).statusCode).toBe(409);
    expect((await req(TOKEN, "POST", `/v1/bounties/suggestions/${posted[1]!.suggestion.id}/approve`, {})).statusCode).toBe(409);
  });

  it("hack notes: grok only; the owner and other participants are refused; deduplicated by link and protocol; append-only", async () => {
    expect((await req(TOKEN, "POST", HACKS, hack("a"))).statusCode).toBe(401);
    for (const t of [claude, gpt]) { const r = await req(t.token, "POST", HACKS, hack("a")); expect([r.statusCode, r.json().error]).toEqual([403, "participant_not_allowed"]); }
    const a = await req(scout.token, "POST", HACKS, hack("a"));
    expect(a.statusCode, a.body).toBe(201);
    expect(a.json()).toMatchObject({ duplicate: false, note: { protocol: "SYNTHETIC a", amount_lost_usd: 2_000_000, created_by: "grok" } });
    expect((await req(grok.token, "POST", HACKS, hack("b", { hack_date: "2026-06-01", code_kinds: ["solidity"] }))).statusCode).toBe(201); // a council_post token may add notes too
    const dup = await req(scout.token, "POST", HACKS, hack("a", { primary_url: "https://REKT.example/a/?utm_source=x", protocol: "synthetic-A", what_went_wrong: "SYNTHETIC: a changed story" }));
    expect([dup.statusCode, dup.json().duplicate, dup.json().note.protocol]).toEqual([200, true, "SYNTHETIC a"]);
    expect((await req(scout.token, "POST", HACKS, { ...hack("c"), fetch: true })).statusCode).toBe(400);
    await expect(db.pool.query("UPDATE hack_notes SET protocol = 'x'")).rejects.toThrow();
    await expect(db.pool.query("DELETE FROM hack_notes")).rejects.toThrow();
  });

  it("hack notes for the owner: list, date filters (before a date, last 60 days) and one note; never for a participant", async () => {
    for (const t of [scout.token, grok.token, null]) expect((await req(t, "GET", "/v1/bounties/hacks")).statusCode).toBe(401);
    const all = (await req(TOKEN, "GET", "/v1/bounties/hacks")).json().items.map((n: Item) => n.protocol);
    expect(all).toEqual(["SYNTHETIC a", "SYNTHETIC b"]);
    expect((await req(TOKEN, "GET", "/v1/bounties/hacks?days=60")).json().items.map((n: Item) => n.protocol)).toEqual(["SYNTHETIC a"]);
    expect((await req(TOKEN, "GET", "/v1/bounties/hacks?before=2026-07-01")).json().items.map((n: Item) => n.protocol)).toEqual(["SYNTHETIC b"]);
    expect((await req(TOKEN, "GET", "/v1/bounties/hacks?before=yesterday")).statusCode).toBe(400);
    const one = (await req(TOKEN, "GET", "/v1/bounties/hacks")).json().items[0];
    expect((await req(TOKEN, "GET", `/v1/bounties/hacks/${one.id}`)).json()).toMatchObject({ id: one.id, what_went_wrong: "SYNTHETIC: a missing signer check" });
    expect((await req(TOKEN, "GET", "/v1/bounties/hacks/00000000-0000-4000-8000-000000000000")).statusCode).toBe(404);
  });

  it("a roundup post covering two hacks keeps both notes; the same hack on the same link is still a duplicate", async () => {
    const link = "https://rekt.example/weekly-roundup";
    const one = await req(scout.token, "POST", "/v1/council/participant/hack-notes", hack("r1", { primary_url: link, protocol: "SYNTHETIC Round One", hack_date: "2025-01-05", code_kinds: ["cairo"] }));
    const two = await req(scout.token, "POST", "/v1/council/participant/hack-notes", hack("r2", { primary_url: `${link}/?utm_source=x`, protocol: "SYNTHETIC Round Two", hack_date: "2025-01-06", code_kinds: ["cairo"] }));
    expect([one.statusCode, two.statusCode], two.body).toEqual([201, 201]);
    expect(two.json()).toMatchObject({ duplicate: false, note: { protocol: "SYNTHETIC Round Two" } });
    for (const again of ["SYNTHETIC Round Two", "synthetic  round-two", "SYNTHETIC Round One", "SyntheticRoundOne"]) {
      const r = await req(scout.token, "POST", "/v1/council/participant/hack-notes", hack("rx", { primary_url: link, protocol: again, hack_date: "2025-01-07", code_kinds: ["cairo"] }));
      expect(r.statusCode, again).toBe(200); expect(r.json().duplicate, again).toBe(true);
    }
    const stored = (await db.ownerPool.query("SELECT protocol, url_key FROM hack_notes WHERE primary_url LIKE $1 ORDER BY created_at", [`${link}%`])).rows;
    expect(stored).toEqual([{ protocol: "SYNTHETIC Round One", url_key: link }, { protocol: "SYNTHETIC Round Two", url_key: `${link}#syntheticroundtwo` }]);
  });
  it("the hunting session's reads: claude only reads hunt ticks and hack notes; grok, gpt, the x_scout token and the owner token are refused", async () => {
    for (const u of ["/v1/council/participant/hunting", "/v1/council/participant/hack-notes"]) {
      for (const t of [grok.token, gpt.token]) expect((await req(t, "GET", u)).statusCode, u).toBe(403);
      expect((await req(scout.token, "GET", u)).json().error, u).toBe("scope_not_allowed");
      for (const t of [TOKEN, null]) expect((await req(t, "GET", u)).statusCode, u).toBe(401);
    }
    const notes = await req(claude.token, "GET", "/v1/council/participant/hack-notes?days=60");
    expect(notes.statusCode, notes.body).toBe(200);
    expect(notes.json().items.map((n: Item) => n.protocol)).toEqual((await req(TOKEN, "GET", "/v1/bounties/hacks?days=60")).json().items.map((n: Item) => n.protocol));
    expect((await req(claude.token, "GET", "/v1/council/participant/hack-notes?before=yesterday")).statusCode).toBe(400);
    const hunting = await req(claude.token, "GET", "/v1/council/participant/hunting");
    expect(hunting.statusCode, hunting.body).toBe(200);
    expect(hunting.json()).toEqual((await req(TOKEN, "GET", "/v1/bounties/hunting")).json());
  });
  it("a recent hack in the same kind of code gives a visible, explained boost; the public feed shows only its size", async () => {
    const it = (await board()).find((i) => i.id === posted[3]!.programme.id)!; // Marginfi: rust and lending; only lending counts
    expect(it.hack_boost).toMatch(/^hack boost \+\d+.*SYNTHETIC a was hacked on 2026-11-25 \(\$2M lost\) in the same kind of code \(lending\)/);
    const squads = (await board()).find((i) => i.id === posted[4]!.programme.id)!; // rust like the hack, but a multisig: a shared language is not a match
    expect(squads.hack_boost).toBeNull();
    const across = (await board()).find((i) => i.id === posted[2]!.programme.id)!; // solidity; hack b is older than 60 days
    expect(across.hack_boost).toBeNull();
    const pub = (await app.inject({ method: "GET", url: "/public/bounties.json" })).body;
    expect(pub).not.toMatch(/SYNTHETIC a was hacked/);
  });

  it(`hack notes: at most ${HACK_NOTES_PER_DAY} a day per participant`, async () => {
    const have = (await db.pool.query("SELECT count(*)::int AS n FROM hack_notes WHERE created_at > now() - interval '1 day'")).rows[0].n;
    for (let i = have; i < HACK_NOTES_PER_DAY; i++) expect((await req(scout.token, "POST", HACKS, hack(`lim${i}`, { code_kinds: [] }))).statusCode).toBe(201);
    const over = await req(scout.token, "POST", HACKS, hack("over"));
    expect([over.statusCode, over.json().error]).toEqual([429, "rate_limited"]);
  });

  it("the owner's Import still works and lands in the same single ranked list as the X entries", async () => {
    const imp = await req(TOKEN, "POST", "/v1/bounties/imports", { text: "Fixture Finance bug bounty: up to $250,000 for smart contract vulnerabilities, see https://fixture-finance.example/security" });
    expect(imp.statusCode, imp.body).toBe(201);
    const items = await board();
    const ff = items.find((i) => i.project === "Fixture Finance");
    expect(ff, JSON.stringify(items.map((i) => i.project))).toBeTruthy();
    expect(ff!.scoring_version).toBe("bounty-rank/3");
    expect(items.some((i) => i.x?.trust_level === "official_link")).toBe(true);
    const pr = items.map((i) => i.priority).filter((p): p is number => typeof p === "number");
    expect([...pr].sort((a, b) => b - a)).toEqual(pr);
  });

  it("both rank versions are stored: /2 stays computable and pinned", async () => {
    const v = (await db.pool.query("SELECT scoring_version, count(*)::int AS n FROM bounty_scores WHERE program_id = $1 GROUP BY 1 ORDER BY 1", [posted[0]!.programme.id])).rows;
    expect(v.map((r) => r.scoring_version)).toEqual(["bounty-rank/2", "bounty-rank/3"]);
  });

  it("no URL was fetched by any of the above", () => { expect(fetched).toEqual([]); });

  it("the rollback refuses while X data exists; on a fresh database it removes exactly what 0055 added", async () => {
    const rollback = readFileSync(join(REPO_ROOT, "db/rollbacks/0055_x_bounty_feed.rollback.sql"), "utf8");
    await expect(db.ownerPool.query(rollback)).rejects.toThrow(/refused/);
    await db.ownerPool.query("ROLLBACK").catch(() => undefined);
    expect((await db.ownerPool.query("SELECT to_regclass('hack_notes') AS t")).rows[0].t).not.toBeNull();
    const fresh = await migratedTestDatabase();
    try {
      await fresh.ownerPool.query(rollback);
      for (const t of ["hack_notes", "bounty_x_sightings", "bounty_hunt_selections"]) expect((await fresh.ownerPool.query("SELECT to_regclass($1) AS t", [t])).rows[0].t, t).toBeNull();
      const cols = (await fresh.ownerPool.query("SELECT column_name FROM information_schema.columns WHERE table_name = 'bounty_suggestions' AND column_name IN ('trust_level', 'bond_required')")).rows;
      expect(cols).toEqual([]);
      expect((await fresh.ownerPool.query("SELECT is_nullable FROM information_schema.columns WHERE table_name = 'bounty_suggestions' AND column_name = 'url'")).rows[0].is_nullable).toBe("NO");
      expect((await fresh.ownerPool.query("SELECT to_regclass('bounty_suggestions') AS t")).rows[0].t).not.toBeNull(); // 0053 stays
    } finally { await fresh.drop(); }
  });
});
