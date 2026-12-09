import type { FastifyInstance, FastifyReply } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { runCollection } from "./collect.js";
import { createHttpGet, type HttpGet } from "./http.js";
import { fetchPolicy, runImport } from "./import.js";
import { coverageMetrics, enrichmentMetrics, health, lifecycleOverview, listDuplicates, listImports, listPrograms, overview, priorityBoard, programDetail, publicFeed, researchCandidates } from "./queries.js";
import { addCorrection, CORRECTABLE, decideDuplicate, setBountySourceEnabled } from "./store.js";
import { ADAPTERS } from "./adapters.js";
import { decideSuggestion, listSuggestions, scoutRuns } from "./suggestions.js";
import { huntReport, latestHuntReports, SLUG_RE } from "./hunt-reports.js";
import { huntLive } from "./hunt-progress.js";
import { huntResults } from "./hunt-results.js";
import { ACTIONS, changeStatus, listSubmissions, PACKAGE_KEY_RE, SubmissionError, submissionDetail } from "./submissions.js";
import { hackNote, hackQuery, listHackNotes } from "./hack-notes.js";
import { HuntSelectError, huntingList, setHuntSelection } from "./hunt-select.js";
import { BountyError } from "./types.js";
import { renderTvPage } from "./tv-page.js";
import { HUB_CSP, HUB_HSTS } from "../hub-static.js";

/**
 * Bounty intelligence routes.
 * - /v1/bounties/* are operator routes and, like every /v1 route, bearer-protected by the default-deny auth hook. Imports, manual
 *   collection, corrections and duplicate decisions are explicit human actions.
 * - GET /public/bounties.json is the read-only public feed for the dashboard. It is cached in memory (60 s) so public traffic cannot
 *   hammer or keep awake the database, and it carries programme facts and provenance links only.
 */
const OPERATOR = "operator"; // single-operator alpha: every authenticated call is the operator
const id = z.string().uuid();
const listQuery = z.object({
  q: z.string().max(200).optional(), chain: z.string().max(60).optional(), tech: z.string().max(60).optional(), category: z.string().max(60).optional(), source: z.string().max(60).optional(),
  status: z.enum(["active", "reported_active", "paused", "closed", "no_longer_listed", "unknown", "requires_verification"]).optional(),
  verification: z.enum(["official_confirmed", "official_stale", "community_reported", "project_announced", "social_reported", "unverified", "conflicting"]).optional(),
  verification_strength: z.enum(["likely", "confirmed"]).optional(),
  min_reward: z.coerce.number().min(0).optional(), needs_verification: z.enum(["true", "false"]).optional(),
  sort: z.enum(["priority", "reward", "discovered", "updated", "completeness"]).optional(), limit: z.coerce.number().int().min(1).max(500).optional(), offset: z.coerce.number().int().min(0).optional(),
}).strict();
const importBody = z.object({ url: z.string().max(2048).optional().nullable(), text: z.string().max(50_000).optional().nullable(), kind: z.enum(["x_thread", "x_post"]).optional().nullable() }).strict()
  .refine((b) => !!(b.url?.trim() || b.text?.trim()), { message: "give a URL, pasted text, or both" });
const correctionBody = z.object({ field: z.enum(CORRECTABLE), value: z.unknown(), note: z.string().min(3).max(1000) }).strict();

function fail(reply: FastifyReply, error: unknown) {
  if (error instanceof BountyError) {
    const status = error.code === "not_found" ? 404 : error.code === "invalid_state" || error.code === "source_blocked" ? 409 : 400;
    return reply.code(status).send({ error: error.code, message: error.message });
  }
  if (error instanceof z.ZodError) return reply.code(400).send({ error: "invalid_request", details: error.flatten() });
  if ((error as { code?: unknown } | null)?.code === "42P01") return reply.code(503).send({ error: "bounties_not_installed", message: "migration 0011_bounty_intelligence is not applied in this database" });
  throw error;
}

function suggestionsFail(reply: FastifyReply, error: unknown) {
  if ((error as { code?: unknown } | null)?.code === "42P01") return reply.code(503).send({ error: "suggestions_not_installed", message: "migration 0053_bounty_suggestions is not applied in this database" });
  return xFeedFail(reply, error);
}

/** 0055 (X feed, hunt tick, hack notes): a missing table or column means the migration is not applied */
function xFeedFail(reply: FastifyReply, error: unknown) {
  const code = (error as { code?: unknown } | null)?.code;
  if (code === "42P01" || code === "42703") return reply.code(503).send({ error: "x_feed_not_installed", message: "migration 0055_x_bounty_feed is not applied in this database" });
  if (error instanceof HuntSelectError) return reply.code(error.status).send({ error: error.code, message: error.message });
  return fail(reply, error);
}

/** 0058 submissions: a missing table means the migration is not applied; a value the database refused is 400 (only its constraint name) */
function submissionsFail(reply: FastifyReply, error: unknown) {
  const e = error as { code?: unknown; constraint?: unknown } | null;
  if (e?.code === "42P01") return reply.code(503).send({ error: "submissions_not_installed", message: "migration 0058_hunt_submissions is not applied in this database" });
  if (error instanceof SubmissionError) return reply.code(error.status).send({ error: error.code, message: error.message });
  if (typeof e?.code === "string" && ["23514", "23502", "22001", "22007", "22008", "22P02"].includes(e.code))
    return reply.code(400).send({ error: "invalid_request", message: "the database refused a value in this entry", constraint: typeof e.constraint === "string" ? e.constraint : null });
  return fail(reply, error);
}

function reportsFail(reply: FastifyReply, error: unknown) {
  if ((error as { code?: unknown } | null)?.code === "42P01") return reply.code(503).send({ error: "hunt_reports_not_installed", message: "migration 0054_hunt_reports is not applied in this database" });
  return fail(reply, error);
}

export function registerBountyRoutes(app: FastifyInstance, pool: Pool | undefined, options: { http?: HttpGet; publicCacheMs?: number; fetchPolicy?: "respect" | "user_initiated" } = {}) {
  const need = (reply: FastifyReply) => (pool ? null : reply.code(503).send({ error: "database_not_configured" }));
  let http: HttpGet | null = options.http ?? null;
  const getHttp = () => (http ??= createHttpGet());
  const cacheMs = options.publicCacheMs ?? 60_000;
  let cached: { at: number; body: string } | null = null;
  let tvCached: { at: number; html: string } | null = null;

  // A plain, no-JavaScript HTML board for a TV / old smart-TV browser. Public (same feed as bounties.json), server-rendered,
  // self-refreshing via <meta refresh>. Strict hub CSP; HSTS in production like the rest of the hub.
  app.get("/bounties/tv", async (_request, reply) => {
    reply.header("content-security-policy", HUB_CSP).header("x-content-type-options", "nosniff")
      .header("referrer-policy", "no-referrer").header("cache-control", "no-cache");
    if (process.env.NODE_ENV === "production") reply.header("strict-transport-security", HUB_HSTS);
    if (!pool) return reply.code(503).type("text/html; charset=utf-8").send("<!doctype html><title>AgentSmith</title><p>Database not configured.");
    if (tvCached && Date.now() - tvCached.at < cacheMs) return reply.type("text/html; charset=utf-8").send(tvCached.html);
    try {
      const html = renderTvPage(await publicFeed(pool));
      tvCached = { at: Date.now(), html };
      return reply.type("text/html; charset=utf-8").send(html);
    } catch (error) { return fail(reply, error); }
  });

  app.get("/public/bounties.json", async (_request, reply) => {
    reply.header("cache-control", "public, max-age=60").header("x-content-type-options", "nosniff").header("access-control-allow-origin", "*");
    if (!pool) return reply.code(503).send({ error: "database_not_configured" });
    if (cached && Date.now() - cached.at < cacheMs) return reply.type("application/json; charset=utf-8").send(cached.body);
    try {
      const body = JSON.stringify(await publicFeed(pool));
      cached = { at: Date.now(), body };
      return reply.type("application/json; charset=utf-8").send(body);
    } catch (error) { return fail(reply, error); }
  });

  app.get("/v1/bounties", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const q = listQuery.parse(request.query);
      return await listPrograms(pool!, { ...(q.q ? { q: q.q } : {}), ...(q.chain ? { chain: q.chain } : {}), ...(q.tech ? { tech: q.tech } : {}), ...(q.category ? { category: q.category } : {}),
        ...(q.source ? { source: q.source } : {}), ...(q.status ? { status: q.status } : {}), ...(q.verification ? { verification: q.verification } : {}),
        ...(q.verification_strength ? { verificationStrength: q.verification_strength } : {}), ...(q.min_reward !== undefined ? { minReward: q.min_reward } : {}), ...(q.needs_verification === "true" ? { needsVerification: true } : {}), ...(q.sort ? { sort: q.sort } : {}),
        ...(q.limit ? { limit: q.limit } : {}), ...(q.offset ? { offset: q.offset } : {}) });
    } catch (error) { return fail(reply, error); }
  });
  app.get("/v1/bounties/board", async (_request, reply) => { if (need(reply)) return reply; try { return await priorityBoard(pool!); } catch (error) { return fail(reply, error); } });
  app.get("/v1/bounties/overview", async (_request, reply) => { if (need(reply)) return reply; try { return await overview(pool!); } catch (error) { return fail(reply, error); } });
  app.get("/v1/bounties/health", async (_request, reply) => { if (need(reply)) return reply; try { return await health(pool!); } catch (error) { return fail(reply, error); } });
  app.get("/v1/bounties/imports", async (_request, reply) => { if (need(reply)) return reply; try { return { imports: await listImports(pool!) }; } catch (error) { return fail(reply, error); } });
  app.get("/v1/bounties/duplicates", async (request, reply) => {
    if (need(reply)) return reply;
    try { const s = z.object({ status: z.enum(["open", "merged", "rejected"]).optional() }).strict().parse(request.query); return { candidates: await listDuplicates(pool!, s.status ?? "open") }; } catch (error) { return fail(reply, error); }
  });
  // 0053 suggested bounties (Grok's X scout): the owner lists, approves (normal intake, nothing fetched) or rejects (optional reason)
  // The Scout panel: the last 30 runs of the scout's log, plus the suggestions and capability gaps
  app.get("/v1/bounties/scout", async (_request, reply) => {
    if (need(reply)) return reply;
    try { return { runs: await scoutRuns(pool!, 30), ...(await listSuggestions(pool!)) }; } catch (error) { return suggestionsFail(reply, error); }
  });
  app.get("/v1/bounties/suggestions", async (request, reply) => {
    if (need(reply)) return reply;
    try { const q = z.object({ status: z.enum(["suggested", "approved", "rejected"]).optional() }).strict().parse(request.query ?? {}); return await listSuggestions(pool!, q.status); }
    catch (error) { return suggestionsFail(reply, error); }
  });
  app.post("/v1/bounties/suggestions/:id/:decision", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      // approve / reject: a 0053 suggestion still waiting; dismiss: an entry already on the list (0055)
      const p = z.object({ id, decision: z.enum(["approve", "reject", "dismiss"]) }).parse(request.params);
      const b = z.object({ note: z.string().trim().max(300).regex(/^[^\r\n]*$/, "one line").optional() }).strict().parse(request.body ?? {});
      const r = await decideSuggestion(pool!, p.id, p.decision, OPERATOR, b.note || null);
      cached = null;
      return r;
    } catch (error) { return suggestionsFail(reply, error); }
  });
  // 0054 hunt reports (the scheduled Claude hunting session): owner only, behind the hub login like every /v1 route. They hold
  // UNSUBMITTED vulnerability details, so they are never part of the public feed or page. Latest version per bounty, newest first.
  app.get("/v1/bounties/reports", async (_request, reply) => {
    if (need(reply)) return reply;
    try { reply.header("cache-control", "no-store"); return await latestHuntReports(pool!); } catch (error) { return reportsFail(reply, error); }
  });
  app.get("/v1/bounties/reports/:slug", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const p = z.object({ slug: z.string().regex(SLUG_RE) }).strict().parse(request.params);
      const r = await huntReport(pool!, p.slug);
      reply.header("cache-control", "no-store");
      return r ?? reply.code(404).send({ error: "not_found", message: "no report for this bounty" });
    } catch (error) { return reportsFail(reply, error); }
  });
  // 0056 live hunt progress (the nightly hunt worker, outside the hub): owner only, behind the hub login like every /v1 route; never
  // public. Deploy-safe: without the table it answers installed: false and no run.
  app.get("/v1/hunts/live", async (_request, reply) => {
    if (need(reply)) return reply;
    try { reply.header("cache-control", "no-store"); return await huntLive(pool!); } catch (error) { return fail(reply, error); }
  });
  // 0057 hunt results (the nightly hunt worker posts each run when sealed and when graded): owner only, behind the hub login like every
  // /v1 route; never public. Deploy-safe: without the table it answers installed: false and no run.
  app.get("/v1/hunts/results", async (_request, reply) => {
    if (need(reply)) return reply;
    try { reply.header("cache-control", "no-store"); return await huntResults(pool!); } catch (error) { return fail(reply, error); }
  });
  // 0058 submissions (a live hunt's ready-to-send packages): owner only, behind the hub login like every /v1 route; never public. The
  // list carries no report, proof or lesson text; the detail does (it is the owner's to copy and send). Status changes follow the flow
  // in submissions.ts (ready -> sent | not_sending; sent -> more_info | paid | duplicate | rejected; closed is final). The hub sends nothing.
  app.get("/v1/hunts/submissions", async (_request, reply) => {
    if (need(reply)) return reply;
    try { reply.header("cache-control", "no-store"); return await listSubmissions(pool!); } catch (error) { return submissionsFail(reply, error); }
  });
  const keyParam = z.object({ key: z.string().regex(PACKAGE_KEY_RE) }).strict();
  app.get("/v1/hunts/submissions/:key", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const p = keyParam.parse(request.params);
      const d = await submissionDetail(pool!, p.key);
      reply.header("cache-control", "no-store");
      return d ?? reply.code(404).send({ error: "not_found", message: "no submission with this key" });
    } catch (error) { return submissionsFail(reply, error); }
  });
  app.post("/v1/hunts/submissions/:key/:action", { bodyLimit: 16 * 1024 }, async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const p = z.object({ key: z.string().regex(PACKAGE_KEY_RE), action: z.enum(ACTIONS) }).strict().parse(request.params);
      reply.header("cache-control", "no-store");
      return await changeStatus(pool!, p.key, p.action, request.body ?? {});
    } catch (error) { return submissionsFail(reply, error); }
  });
  // 0055: the owner's hunt tick. GET lists what is selected now (the hunting loop reads it) and the last 100 changes; owner only.
  app.get("/v1/bounties/hunting", async (_request, reply) => {
    if (need(reply)) return reply;
    try { reply.header("cache-control", "no-store"); return await huntingList(pool!); } catch (error) { return xFeedFail(reply, error); }
  });
  app.post("/v1/bounties/:id/hunt", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const programId = id.parse((request.params as { id: string }).id);
      const b = z.object({ selected: z.boolean(), note: z.string().trim().max(300).regex(/^[^\r\n]*$/, "one line").optional(), bond_acknowledged: z.boolean().optional() }).strict().parse(request.body ?? {});
      const r = await setHuntSelection(pool!, programId, { selected: b.selected, note: b.note || null, bondAcknowledged: b.bond_acknowledged === true });
      return r;
    } catch (error) { return xFeedFail(reply, error); }
  });
  // 0055: Grok's hack notes, owner only (never public). ?before=YYYY-MM-DD (dated before), ?since=YYYY-MM-DD, ?days=60 (last 60 days).
  app.get("/v1/bounties/hacks", async (request, reply) => {
    if (need(reply)) return reply;
    try { reply.header("cache-control", "no-store"); return await listHackNotes(pool!, hackQuery.parse(request.query ?? {})); } catch (error) { return xFeedFail(reply, error); }
  });
  app.get("/v1/bounties/hacks/:id", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const n = await hackNote(pool!, id.parse((request.params as { id: string }).id));
      reply.header("cache-control", "no-store");
      return n ?? reply.code(404).send({ error: "not_found", message: "no such hack note" });
    } catch (error) { return xFeedFail(reply, error); }
  });
  app.get("/v1/bounties/:id", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const d = await programDetail(pool!, id.parse((request.params as { id: string }).id));
      return d ?? reply.code(404).send({ error: "not_found" });
    } catch (error) { return fail(reply, error); }
  });

  app.post("/v1/bounties/imports", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const b = importBody.parse(request.body ?? {});
      const report = await runImport(pool!, getHttp(), { url: b.url ?? null, text: b.text ?? null, kind: b.kind ?? null, submittedBy: OPERATOR }, () => new Date(), options.fetchPolicy ?? fetchPolicy());
      cached = null;
      return reply.code(report.status === "failed" ? 422 : 201).send(report);
    } catch (error) { return fail(reply, error); }
  });
  app.post("/v1/bounties/collect", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const b = z.object({ sources: z.array(z.string().max(40)).max(20).optional(), force: z.boolean().optional() }).strict().parse(request.body ?? {});
      const r = await runCollection(pool!, { trigger: "manual", startedBy: OPERATOR, http: getHttp(), ...(b.sources ? { sources: b.sources } : {}), force: b.force ?? true });
      cached = null;
      return reply.code(r.status === "already_running" ? 409 : 200).send(r);
    } catch (error) { return fail(reply, error); }
  });
  app.post("/v1/bounties/:id/corrections", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const b = correctionBody.parse(request.body ?? {});
      const r = await addCorrection(pool!, id.parse((request.params as { id: string }).id), { field: b.field, value: b.value, note: b.note, by: OPERATOR });
      cached = null;
      return { status: r.status, verification: r.verification, resolved: r.resolved };
    } catch (error) { return fail(reply, error); }
  });
  app.post("/v1/bounties/duplicates/:id/:decision", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const p = z.object({ id, decision: z.enum(["merge", "reject"]) }).parse(request.params);
      const r = await decideDuplicate(pool!, p.id, p.decision, OPERATOR);
      cached = null;
      return r;
    } catch (error) { return fail(reply, error); }
  });

  app.get("/v1/bounties/candidates", async (_request, reply) => {
    if (need(reply)) return reply;
    try { return { candidates: await researchCandidates(pool!) }; } catch (error) { return fail(reply, error); }
  });
  app.get("/v1/bounties/lifecycle", async (_request, reply) => {
    if (need(reply)) return reply;
    try { return await lifecycleOverview(pool!); } catch (error) { return fail(reply, error); }
  });
  app.get("/v1/bounties/coverage", async (_request, reply) => {
    if (need(reply)) return reply;
    try { return await coverageMetrics(pool!); } catch (error) { return fail(reply, error); }
  });
  app.get("/v1/bounties/enrichment", async (_request, reply) => {
    if (need(reply)) return reply;
    try { return await enrichmentMetrics(pool!); } catch (error) { return fail(reply, error); }
  });
  // Act on an owner's source-access decision: one authenticated call, not a manual database edit. Enabling a blocked source is refused.
  app.post("/v1/bounties/sources/:key/:action", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const p = z.object({ key: z.string().regex(/^[a-z0-9][a-z0-9_-]{0,40}$/), action: z.enum(["enable", "disable"]) }).parse(request.params);
      const b = z.object({ access_status: z.string().max(40).optional(), note: z.string().max(1000).optional() }).strict().parse(request.body ?? {});
      const r = await setBountySourceEnabled(pool!, p.key, p.action === "enable", OPERATOR, { adapterBlocked: !!ADAPTERS[p.key]?.blocked, ...(b.access_status ? { accessStatus: b.access_status } : {}), ...(b.note ? { note: b.note } : {}) });
      cached = null;
      return r;
    } catch (error) { return fail(reply, error); }
  });
}
