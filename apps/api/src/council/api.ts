import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type { Pool } from "pg";
import { z } from "zod";
import { AuthFailureLimiter, rawPath } from "../auth.js";
import { exportThread, PARTICIPANTS, type Participant } from "./rules.js";
import { grokNotifier, shouldPushToGrok, type GrokNotifier } from "./grok-webhook.js";
import { CouncilError, DEFAULT_POST_LIMITS, type PostLimits, createThread, getThread, globalKill, listThreads, openWorkThread, postAiMessage, postOwnerMessage, setGlobalKill, threadEvent, threadEvents } from "./store.js";
import { scoutRunBody, scoutView, SuggestionError, submitScoutRun, submitSuggestion, suggestionBody } from "../bounties/suggestions.js";
import { HuntReportError, huntReportBody, submitHuntReport } from "../bounties/hunt-reports.js";
import { huntingList } from "../bounties/hunt-select.js";
import { HackNoteError, hackNoteBody, hackQuery, listHackNotes, submitHackNote } from "../bounties/hack-notes.js";
import { HuntProgressError, huntProgressBody, submitHuntProgress } from "../bounties/hunt-progress.js";
import { assertNoLiveClaims, HuntResultsError, huntResultsBody, submitHuntResults } from "../bounties/hunt-results.js";
import { acknowledgeOutcomes, ackBody, listLessons, outcomesFeed, SubmissionError, submissionBody, submitPackage } from "../bounties/submissions.js";
import { CouncilTokenError, type TokenScope, issueParticipantToken, listParticipantTokens, participantTokenFromHeader, revokeParticipantToken, verifyParticipantToken } from "./tokens.js";

/**
 * The Council API (draft 0049). Two route families:
 *
 * - OWNER routes, /v1/council/... (not /participant): behind the default-deny operator bearer like every /v1 route. The owner reads
 *   everything, writes as the owner, relays GPT's or Grok's reply (recorded author gpt|grok, relay owner_relay), switches the kill
 *   switches, closes/reopens threads and issues/revokes participant tokens.
 * - PARTICIPANT routes, exactly those in PARTICIPANT_ROUTES under /v1/council/participant/: the operator-bearer hook DELEGATES them
 *   (isCouncilParticipantRequest) to this module's own hook, which accepts ONLY a live `cpt1_` participant token and refuses the
 *   operator token. The author is taken from the token, never from the body. A participant token presented anywhere else is just a
 *   wrong operator token: 401 (see council-scope tests).
 *
 * TALK ONLY: no route here starts research, approves, changes evidence, deploys or spends; the store writes Council tables only.
 * The one exception (0053, Grok's bounty scout), grok only: POST /v1/council/participant/bounty-suggestions writes ONE row to
 * bounty_suggestions (status 'suggested'), GET on the same path reads back the owner's decisions and reasons, and POST
 * /v1/council/participant/scout-runs appends one run-log row. They fetch nothing and start nothing; only the owner's approval (an owner
 * route in bounties/api.ts) turns a suggestion into a programme.
 * And (0054, hunt reports), claude only: POST /v1/council/participant/hunt-reports stores ONE new version of a bounty's plain-English
 * hunt report in hunt_reports (append-only, 100 a day). It fetches nothing and submits nothing; the owner reads reports on owner
 * routes only (GET /v1/bounties/reports...), never on a public route.
 * And (0055, X bounty feed and hack notes), grok only: an entry posted to bounty-suggestions now goes straight into the normal bounty
 * intake (status 'listed'; the owner's only gate is the hunt tick, an owner route), and POST /v1/council/participant/hack-notes stores
 * one free-text hack note (append-only, 30 a day). Neither fetches anything.
 * And (0056, live hunt progress), claude only: POST /v1/council/participant/hunt-progress stores ONE short progress event of the nightly
 * hunt (append-only, 2000 a day). It fetches nothing and starts nothing; the owner watches it on GET /v1/hunts/live (owner route).
 * And (0057, hunt results), claude only: POST /v1/council/participant/hunt-results stores ONE row per hunt run (posted when sealed,
 * again when graded; 200 posts a day). A live run carries no claims (live claims belong only in the hunt reports). It fetches nothing
 * and starts nothing; the owner reads it on GET /v1/hunts/results (owner route).
 * And (0058, submissions), claude only: POST /v1/council/participant/submissions stores ONE live run's ready-to-send package (live mode
 * only, 50 posts a day; create-only: replaced only while ready, the reply never carries the report back, nothing the worker sends sets
 * a status or an outcome). GET /v1/council/participant/outcomes reads the CLOSED submissions not yet acknowledged (report and proof
 * included), POST /v1/council/participant/outcomes/ack acknowledges them with a lesson, which wipes the report and proof in the same
 * transaction, and GET /v1/council/participant/lessons reads every stored lesson back. Nothing here sends anything anywhere: the owner
 * sends every package himself and records the outcome on owner routes (/v1/hunts/submissions...).
 *
 * TOKEN SCOPES (0055): a council_post token reaches every participant route (each route still checks its participant). An x_scout
 * token (grok only) reaches EXACTLY the routes in SCOPE_ROUTES.x_scout and is refused (403 scope_not_allowed) everywhere else, including
 * the thread routes, /me and the read-back routes. A later route for this scope (e.g. a hunt-status push) is added to that list.
 */
export const COUNCIL_PARTICIPANT_PREFIX = "/v1/council/participant/";
const UUID_RE = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PARTICIPANT_ROUTES: Array<[string, RegExp]> = [
  ["GET", /^\/v1\/council\/participant\/me$/],
  ["GET", /^\/v1\/council\/participant\/threads$/],
  // 0052: claude or grok opens a WORK thread (kind fixed to work; the opener comes from the token)
  ["POST", /^\/v1\/council\/participant\/threads$/],
  ["GET", new RegExp(`^/v1/council/participant/threads/${UUID_RE}$`)],
  ["POST", new RegExp(`^/v1/council/participant/threads/${UUID_RE}/messages$`)],
  // 0053: grok's X scout suggests a bounty (grok only; stored as a suggestion, never fetched)
  ["POST", /^\/v1\/council\/participant\/bounty-suggestions$/],
  ["GET", /^\/v1\/council\/participant\/bounty-suggestions$/],
  ["POST", /^\/v1\/council\/participant\/scout-runs$/],
  // 0054: the scheduled Claude hunting session stores a bounty's hunt report (claude only; append-only versions, never fetched)
  ["POST", /^\/v1\/council\/participant\/hunt-reports$/],
  // 0056: the nightly hunt worker posts a live progress event (claude only; append-only, never fetched)
  ["POST", /^\/v1\/council\/participant\/hunt-progress$/],
  // 0057: the nightly hunt worker posts a run's result when sealed and when graded (claude only; one row per run, never fetched)
  ["POST", /^\/v1\/council\/participant\/hunt-results$/],
  // 0058: the nightly hunt worker posts a live package, reads closed outcomes, acknowledges them with a lesson and reads its lessons back
  // (claude only; create-only; the owner's submission routes are never participant routes)
  ["POST", /^\/v1\/council\/participant\/submissions$/],
  ["GET", /^\/v1\/council\/participant\/outcomes$/],
  ["POST", /^\/v1\/council\/participant\/outcomes\/ack$/],
  ["GET", /^\/v1\/council\/participant\/lessons$/],
  // 0055: grok posts a free-text hack note (grok only; append-only, never fetched)
  ["POST", /^\/v1\/council\/participant\/hack-notes$/],
  // the scheduled Claude hunting session reads what the owner ticked and Grok's hack notes (claude only; read-only)
  ["GET", /^\/v1\/council\/participant\/hunting$/],
  ["GET", /^\/v1\/council\/participant\/hack-notes$/],
];
/**
 * What each token scope may call (exact method + raw path; nothing else). council_post: every participant route. x_scout (grok only):
 * post bounty entries and hack notes, nothing more. To give the x_scout token a later route (e.g. a hunt-status push), add it to
 * PARTICIPANT_ROUTES and to this list, and extend the council-scope tests.
 */
export const SCOPE_ROUTES: Record<TokenScope, "all" | Array<[string, RegExp]>> = {
  council_post: "all",
  x_scout: [
    ["POST", /^\/v1\/council\/participant\/bounty-suggestions$/],
    ["POST", /^\/v1\/council\/participant\/hack-notes$/],
  ],
};
export function scopeAllows(scope: TokenScope, method: string, rawUrl: string): boolean {
  const allowed = SCOPE_ROUTES[scope];
  if (!allowed) return false;
  if (allowed === "all") return isCouncilParticipantRequest(method, rawUrl);
  const path = rawPath(rawUrl); const m = method === "HEAD" ? "GET" : method;
  return allowed.some(([pm, re]) => pm === m && re.test(path));
}
/** Exact method + raw path of the participant routes, and nothing else (no prefix match, no normalisation, no other method). */
export function isCouncilParticipantRequest(method: string, rawUrl: string): boolean {
  const path = rawPath(rawUrl);
  const m = method === "HEAD" ? "GET" : method;
  return PARTICIPANT_ROUTES.some(([pm, re]) => pm === m && re.test(path));
}

/** Requests per participant token per minute (all participant routes); posts are also limited per hour by the store. */
export const PARTICIPANT_REQUESTS_PER_MINUTE = 60;
declare module "fastify" { interface FastifyRequest { councilParticipant?: { participant: Participant; tokenId: string; expiresAt: string; scope: TokenScope } } }

const uuid = z.string().uuid();
const NOT_FOUND = new Set(["thread_not_found"]);

/**
 * A value the database refused (check constraint, not-null, too long, bad date): the caller sent something invalid, so 400, not 500.
 * Only the constraint name is returned, never the row.
 */
const DB_REJECTED = new Set(["23514", "23502", "22001", "22007", "22008", "22P02"]);
export function dbRejection(reply: FastifyReply, error: unknown): FastifyReply | null {
  const e = error as { code?: string; constraint?: string; column?: string };
  if (!e || typeof e.code !== "string" || !DB_REJECTED.has(e.code)) return null;
  return reply.code(400).send({ error: "invalid_request", message: "the database refused a value in this entry", constraint: e.constraint ?? null, column: e.column ?? null });
}

export function councilFailure(reply: FastifyReply, error: unknown) {
  if (error instanceof CouncilError) return reply.code(NOT_FOUND.has(error.code) ? 404 : error.status).send({ error: error.code, message: error.message });
  if (error instanceof SuggestionError) return reply.code(error.status).send({ error: error.code, message: error.message });
  if (error instanceof HuntReportError) return reply.code(error.status).send({ error: error.code, message: error.message });
  if (error instanceof HackNoteError) return reply.code(error.status).send({ error: error.code, message: error.message });
  if (error instanceof HuntProgressError) return reply.code(error.status).send({ error: error.code, message: error.message });
  if (error instanceof HuntResultsError) return reply.code(error.status).send({ error: error.code, message: error.message });
  if (error instanceof SubmissionError) return reply.code(error.status).send({ error: error.code, message: error.message });
  if (error instanceof CouncilTokenError) return reply.code(400).send({ error: error.code, message: error.message });
  if (error instanceof z.ZodError) return reply.code(400).send({ error: "invalid_request", details: error.flatten() });
  throw error;
}

export function registerCouncilRoutes(app: FastifyInstance, pool: Pool | undefined, options: { limiter?: AuthFailureLimiter; now?: () => number; postLimits?: PostLimits; notifyGrok?: GrokNotifier } = {}) {
  const postLimits = options.postLimits ?? DEFAULT_POST_LIMITS;
  // hub push to Grok (grok-webhook.ts): runs only after a post was stored; never awaited, never changes the reply
  const notifyGrok = options.notifyGrok ?? grokNotifier({ secret: process.env.GROK_WEBHOOK_SECRET, log: app.log });
  const need = (reply: FastifyReply) => (pool ? null : reply.code(503).send({ error: "database_not_configured" }));
  const id = (request: FastifyRequest) => uuid.parse((request.params as { id: string }).id);
  const limiter = options.limiter ?? new AuthFailureLimiter({ perClientMax: 10, globalMax: 100, windowMs: 5 * 60_000 });
  const now = options.now ?? Date.now;
  const rate = new Map<string, number[]>();

  // ----- owner routes (operator bearer) -----
  app.get("/v1/council/status", async (_request, reply) => {
    if (need(reply)) return reply;
    try {
      const list = await listThreads(pool!, { limit: 1 });
      if (!list.installed) return { installed: false, global_kill: false, participants: PARTICIPANTS };
      return { installed: true, global_kill: (await globalKill(pool!)), participants: PARTICIPANTS, talk_only: true };
    } catch (error) { return councilFailure(reply, error); }
  });
  app.get("/v1/council/threads", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const q = z.object({ status: z.enum(["open", "closed", "stopped"]).optional() }).strict().parse(request.query);
      return await listThreads(pool!, q.status ? { status: q.status } : {});
    } catch (error) { return councilFailure(reply, error); }
  });
  app.post("/v1/council/threads", { bodyLimit: 128 * 1024 }, async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const b = z.object({ kind: z.enum(["chat", "refine", "work"]).optional(), title: z.string().max(400).optional(), content: z.string(), addressed_to: z.array(z.string()).max(3).optional(),
        private: z.boolean().optional(), max_refine_exchanges: z.number().int().optional() }).strict().parse(request.body ?? {});
      return reply.code(201).send(await createThread(pool!, b));
    } catch (error) { return councilFailure(reply, error); }
  });
  app.get("/v1/council/threads/:id", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const t = await getThread(pool!, id(request));
      return t ? { ...t, events: await threadEvents(pool!, t.thread.id) } : reply.code(404).send({ error: "thread_not_found" });
    } catch (error) { return councilFailure(reply, error); }
  });
  app.post("/v1/council/threads/:id/messages", { bodyLimit: 128 * 1024 }, async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const b = z.object({ content: z.string(), addressed_to: z.array(z.string()).max(3).optional() }).strict().parse(request.body ?? {});
      return reply.code(201).send(await postOwnerMessage(pool!, id(request), b));
    } catch (error) { return councilFailure(reply, error); }
  });
  /** The owner pastes GPT's (or Grok's, until it has its own token) reply: recorded as that author, relay owner_relay. */
  app.post("/v1/council/threads/:id/relay", { bodyLimit: 128 * 1024 }, async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const b = z.object({ author: z.enum(["gpt", "grok"]), content: z.string(), message_type: z.enum(["message", "summary"]).optional(), addressed_to: z.array(z.string()).max(3).optional(), adds: z.string().max(500).optional() }).strict().parse(request.body ?? {});
      return reply.code(201).send(await postAiMessage(pool!, id(request), { author: b.author, channel: { kind: "owner_relay" }, content: b.content, message_type: b.message_type, addressed_to: b.addressed_to, adds: b.adds }, postLimits));
    } catch (error) { return councilFailure(reply, error); }
  });
  for (const [path, kind] of [["close", "closed"], ["reopen", "reopened"]] as const) {
    app.post(`/v1/council/threads/:id/${path}`, async (request, reply) => {
      if (need(reply)) return reply;
      try { const b = z.object({ reason: z.string().max(500).optional() }).strict().parse(request.body ?? {}); return await threadEvent(pool!, id(request), kind, b.reason); }
      catch (error) { return councilFailure(reply, error); }
    });
  }
  app.post("/v1/council/threads/:id/kill", async (request, reply) => {
    if (need(reply)) return reply;
    try { const b = z.object({ on: z.boolean(), reason: z.string().max(500).optional() }).strict().parse(request.body ?? {}); return await threadEvent(pool!, id(request), b.on ? "kill_on" : "kill_off", b.reason); }
    catch (error) { return councilFailure(reply, error); }
  });
  app.post("/v1/council/kill", async (request, reply) => {
    if (need(reply)) return reply;
    try { const b = z.object({ on: z.boolean(), reason: z.string().max(500).optional() }).strict().parse(request.body ?? {}); return await setGlobalKill(pool!, b.on, b.reason); }
    catch (error) { return councilFailure(reply, error); }
  });
  /** Plain-text export for a manual relay; refused for a private thread (it must not leave for another provider). */
  app.get("/v1/council/threads/:id/export", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const q = z.object({ for: z.enum(["gpt", "grok"]) }).strict().parse(request.query);
      const t = await getThread(pool!, id(request));
      if (!t) return reply.code(404).send({ error: "thread_not_found" });
      if (t.thread.private) return reply.code(409).send({ error: "thread_private", message: "a private thread is never exported for another provider" });
      return { for: q.for, text: exportThread(t.thread, t.messages, q.for) };
    } catch (error) { return councilFailure(reply, error); }
  });
  app.get("/v1/council/tokens", async (_request, reply) => {
    if (need(reply)) return reply;
    try { return { items: await listParticipantTokens(pool!) }; } catch (error) { return councilFailure(reply, (error as { code?: string }).code === "42P01" ? new CouncilError("council_not_installed", "draft 0049 is not applied", 503) : error); }
  });
  /** OWNER ACT: issues a participant token. The token is in this response only (never logged, never stored). */
  app.post("/v1/council/tokens", async (request, reply) => {
    if (need(reply)) return reply;
    try {
      const b = z.object({ participant: z.enum(["claude", "grok", "gpt"]), label: z.string(), ttl_days: z.number().int().optional(), scope: z.enum(["council_post", "x_scout"]).optional() }).strict().parse(request.body ?? {});
      const issued = await issueParticipantToken(pool!, { participant: b.participant, label: b.label, ttlDays: b.ttl_days, scope: b.scope });
      return reply.code(201).header("cache-control", "no-store").send({ ...issued, note: issued.scope === "x_scout"
        ? "Shown once. Store it in Grok's secret store. It can only post bounty entries and hack notes (POST /v1/council/participant/bounty-suggestions and /hack-notes), nothing else."
        : "Shown once. Store it in the participant's secret store; it is accepted only on /v1/council/participant/* routes." });
    } catch (error) { return councilFailure(reply, (error as { code?: string }).code === "42P01" ? new CouncilError("council_not_installed", "draft 0049 is not applied", 503) : error); }
  });
  app.post("/v1/council/tokens/:id/revoke", async (request, reply) => {
    if (need(reply)) return reply;
    try { const b = z.object({ reason: z.string().max(500).optional() }).strict().parse(request.body ?? {}); return await revokeParticipantToken(pool!, id(request), b.reason); }
    catch (error) { return councilFailure(reply, error); }
  });

  // ----- participant routes (participant token only) -----
  const participantAuth = async (request: FastifyRequest, reply: FastifyReply) => {
    const client = `council:${request.socket.remoteAddress ?? "unknown"}`;
    // only a cpt1_ token is considered: the operator token, a worker token or anything else is refused here before any lookup
    const presented = participantTokenFromHeader(request.headers.authorization);
    const wait = limiter.retryAfterSeconds(client);
    let who: Awaited<ReturnType<typeof verifyParticipantToken>> = null;
    if (presented && !pool) return reply.code(503).send({ error: "database_not_configured" });
    if (presented && pool) {
      try { who = await verifyParticipantToken(pool, presented); }
      catch (error) { if ((error as { code?: string }).code === "42P01") return reply.code(503).send({ error: "council_not_installed" }); throw error; }
    }
    if (!who) {
      if (wait > 0) return reply.code(429).header("retry-after", String(wait)).send({ error: "too_many_attempts", retry_after_seconds: wait });
      limiter.recordFailure(client);
      return reply.code(401).send({ error: "unauthorized" });
    }
    // a narrow-scope token is refused on every participant route outside its scope, before anything else runs
    if (!scopeAllows(who.scope, request.method, request.url)) return reply.code(403).send({ error: "scope_not_allowed", message: `a ${who.scope} token cannot use this route` });
    const t = now(); const recent = (rate.get(who.tokenId) ?? []).filter((x) => x > t - 60_000);
    if (recent.length >= PARTICIPANT_REQUESTS_PER_MINUTE) return reply.code(429).header("retry-after", "60").send({ error: "rate_limited", message: `at most ${PARTICIPANT_REQUESTS_PER_MINUTE} requests per minute per token` });
    recent.push(t); rate.set(who.tokenId, recent);
    request.councilParticipant = who;
    return undefined;
  };
  const me = (request: FastifyRequest) => request.councilParticipant!;
  app.get("/v1/council/participant/me", { onRequest: participantAuth }, async (request) => ({ participant: me(request).participant, token_id: me(request).tokenId, expires_at: me(request).expiresAt, scope: me(request).scope }));
  app.get("/v1/council/participant/threads", { onRequest: participantAuth }, async (request, reply) => {
    try {
      const l = await listThreads(pool!, { viewer: me(request).participant });
      return { ...l, participant: me(request).participant, items: l.items.map((t) => ({ ...t, may_post: t.waiting_for.includes(me(request).participant) })) };
    } catch (error) { return councilFailure(reply, error); }
  });
  app.post("/v1/council/participant/threads", { onRequest: participantAuth, bodyLimit: 128 * 1024 }, async (request, reply) => {
    try {
      const b = z.object({ title: z.string().max(400).optional(), content: z.string(), addressed_to: z.array(z.string()).max(3).optional() }).strict().parse(request.body ?? {});
      const p = me(request);
      const d = await openWorkThread(pool!, { participant: p.participant, tokenId: p.tokenId }, b);
      const first = d.messages[d.messages.length - 1];
      if (first && shouldPushToGrok(p.participant, d.thread.kind, first.addressed_to)) notifyGrok({ thread_id: d.thread.id, seq: first.seq });
      return reply.code(201).send(d);
    } catch (error) { return councilFailure(reply, error); }
  });
  app.get("/v1/council/participant/threads/:id", { onRequest: participantAuth }, async (request, reply) => {
    try {
      const t = await getThread(pool!, id(request), me(request).participant);
      return t ? { ...t, participant: me(request).participant, may_post: t.waiting_for.includes(me(request).participant) } : reply.code(404).send({ error: "thread_not_found" });
    } catch (error) { return councilFailure(reply, error); }
  });
  app.post("/v1/council/participant/threads/:id/messages", { onRequest: participantAuth, bodyLimit: 128 * 1024 }, async (request, reply) => {
    try {
      const b = z.object({ content: z.string().optional(), message_type: z.enum(["message", "summary"]).optional(), summary: z.unknown().optional(), addressed_to: z.array(z.string()).max(3).optional(), adds: z.string().max(500).optional() }).strict().parse(request.body ?? {});
      const p = me(request);
      const t = await getThread(pool!, id(request), p.participant);
      if (!t) return reply.code(404).send({ error: "thread_not_found" });
      const m = await postAiMessage(pool!, t.thread.id, { author: p.participant, channel: { kind: "token", tokenId: p.tokenId }, content: b.content, message_type: b.message_type, summary: b.summary, addressed_to: b.addressed_to, adds: b.adds }, postLimits);
      if (shouldPushToGrok(p.participant, t.thread.kind, m.addressed_to)) notifyGrok({ thread_id: t.thread.id, seq: m.seq });
      return reply.code(201).send(m);
    } catch (error) { return councilFailure(reply, error); }
  });
  // 0053: the bounty scout routes are grok's alone
  const onlyGrok = (participant: string, reply: FastifyReply) => (participant === "grok" ? null : reply.code(403).send({ error: "participant_not_allowed", message: "only grok uses the bounty scout routes" }));
  const scoutFailure = (reply: FastifyReply, error: unknown) => {
    if ((error as { code?: string }).code === "42P01") return reply.code(503).send({ error: "suggestions_not_installed", message: "migration 0053_bounty_suggestions is not applied in this database" });
    if ((error as { code?: string }).code === "42703") return reply.code(503).send({ error: "x_feed_not_installed", message: "migration 0055_x_bounty_feed is not applied in this database" });
    const rejected = dbRejection(reply, error); if (rejected) return rejected;
    return councilFailure(reply, error);
  };
  app.post("/v1/council/participant/bounty-suggestions", { onRequest: participantAuth, bodyLimit: 16 * 1024 }, async (request, reply) => {
    try {
      const p = me(request);
      if (onlyGrok(p.participant, reply)) return reply; // claude (and gpt) are refused before the body is read
      const b = suggestionBody.parse(request.body ?? {});
      const r = await submitSuggestion(pool!, { participant: p.participant, tokenId: p.tokenId }, b);
      return reply.code(r.created ? 201 : 200).send({ duplicate: !r.created, suggestion: r.suggestion, programme: r.programme });
    } catch (error) {
      return scoutFailure(reply, error);
    }
  });
  app.get("/v1/council/participant/bounty-suggestions", { onRequest: participantAuth }, async (request, reply) => {
    try {
      if (onlyGrok(me(request).participant, reply)) return reply;
      const q = z.object({ status: z.enum(["suggested", "approved", "rejected"]).optional() }).strict().parse(request.query ?? {});
      return await scoutView(pool!, q.status);
    } catch (error) { return scoutFailure(reply, error); }
  });
  app.post("/v1/council/participant/scout-runs", { onRequest: participantAuth, bodyLimit: 256 * 1024 }, async (request, reply) => {
    try {
      const p = me(request);
      if (onlyGrok(p.participant, reply)) return reply;
      return reply.code(201).send(await submitScoutRun(pool!, { participant: p.participant, tokenId: p.tokenId }, scoutRunBody.parse(request.body ?? {})));
    } catch (error) { return scoutFailure(reply, error); }
  });
  // 0054: hunt reports are claude's alone (the scheduled hunting session); grok and gpt are refused before the body is read
  app.post("/v1/council/participant/hunt-reports", { onRequest: participantAuth, bodyLimit: 512 * 1024 }, async (request, reply) => {
    try {
      const p = me(request);
      if (p.participant !== "claude") return reply.code(403).send({ error: "participant_not_allowed", message: "only claude stores hunt reports" });
      const b = huntReportBody.parse(request.body ?? {});
      return reply.code(201).send({ report: await submitHuntReport(pool!, { participant: p.participant, tokenId: p.tokenId }, b) });
    } catch (error) {
      if ((error as { code?: string }).code === "42P01") return reply.code(503).send({ error: "hunt_reports_not_installed", message: "migration 0054_hunt_reports is not applied in this database" });
      return councilFailure(reply, error);
    }
  });
  // 0056: live hunt progress is claude's alone (the nightly hunt worker); grok and gpt are refused before the body is read
  app.post("/v1/council/participant/hunt-progress", { onRequest: participantAuth, bodyLimit: 8 * 1024 }, async (request, reply) => {
    try {
      const p = me(request);
      if (p.participant !== "claude") return reply.code(403).send({ error: "participant_not_allowed", message: "only claude posts hunt progress" });
      const b = huntProgressBody.parse(request.body ?? {});
      return reply.code(201).send(await submitHuntProgress(pool!, { participant: p.participant, tokenId: p.tokenId }, b));
    } catch (error) {
      if ((error as { code?: string }).code === "42P01") return reply.code(503).send({ error: "hunt_progress_not_installed", message: "migration 0056_hunt_progress is not applied in this database" });
      const rejected = dbRejection(reply, error); if (rejected) return rejected;
      return councilFailure(reply, error);
    }
  });
  // 0057: hunt results are claude's alone (the nightly hunt worker); grok and gpt are refused before the body is read. SAFETY: a live
  // run's claims are refused (400 live_claims_not_allowed): they are unsubmitted bugs and belong only in the hunt reports.
  app.post("/v1/council/participant/hunt-results", { onRequest: participantAuth, bodyLimit: 256 * 1024 }, async (request, reply) => {
    try {
      const p = me(request);
      if (p.participant !== "claude") return reply.code(403).send({ error: "participant_not_allowed", message: "only claude posts hunt results" });
      const b = huntResultsBody.parse(request.body ?? {});
      assertNoLiveClaims(b);
      return reply.code(201).send(await submitHuntResults(pool!, { participant: p.participant, tokenId: p.tokenId }, b));
    } catch (error) {
      if ((error as { code?: string }).code === "42P01") return reply.code(503).send({ error: "hunt_results_not_installed", message: "migration 0057_hunt_results is not applied in this database" });
      const rejected = dbRejection(reply, error); if (rejected) return rejected;
      return councilFailure(reply, error);
    }
  });
  // 0058: submissions, outcomes and lessons are claude's alone (the nightly hunt worker); grok and gpt are refused before the body is
  // read. SAFETY: a package describes an unfixed bug; no reply here echoes report, proof or lesson text except the outcomes feed of
  // CLOSED submissions and the lessons route, and a database error is scrubbed before it can reach a log (scrubDbError).
  const submissionsNotInstalled = (reply: FastifyReply, error: unknown) => (error as { code?: string }).code === "42P01"
    ? reply.code(503).send({ error: "submissions_not_installed", message: "migration 0058_hunt_submissions is not applied in this database" }) : null;
  app.post("/v1/council/participant/submissions", { onRequest: participantAuth, bodyLimit: 1024 * 1024 }, async (request, reply) => {
    try {
      const p = me(request);
      if (p.participant !== "claude") return reply.code(403).send({ error: "participant_not_allowed", message: "only claude posts submissions" });
      const b = submissionBody.parse(request.body ?? {});
      return reply.code(201).send(await submitPackage(pool!, { participant: p.participant, tokenId: p.tokenId }, b));
    } catch (error) {
      const missing = submissionsNotInstalled(reply, error); if (missing) return missing;
      const rejected = dbRejection(reply, error); if (rejected) return rejected;
      return councilFailure(reply, error);
    }
  });
  app.get("/v1/council/participant/outcomes", { onRequest: participantAuth }, async (request, reply) => {
    try {
      if (me(request).participant !== "claude") return reply.code(403).send({ error: "participant_not_allowed", message: "only claude reads outcomes" });
      reply.header("cache-control", "no-store");
      return await outcomesFeed(pool!);
    } catch (error) { const missing = submissionsNotInstalled(reply, error); if (missing) return missing; return councilFailure(reply, error); }
  });
  app.post("/v1/council/participant/outcomes/ack", { onRequest: participantAuth, bodyLimit: 512 * 1024 }, async (request, reply) => {
    try {
      const p = me(request);
      if (p.participant !== "claude") return reply.code(403).send({ error: "participant_not_allowed", message: "only claude acknowledges outcomes" });
      const b = ackBody.parse(request.body ?? {});
      return reply.code(200).send(await acknowledgeOutcomes(pool!, { participant: p.participant, tokenId: p.tokenId }, b));
    } catch (error) {
      const missing = submissionsNotInstalled(reply, error); if (missing) return missing;
      const rejected = dbRejection(reply, error); if (rejected) return rejected;
      return councilFailure(reply, error);
    }
  });
  app.get("/v1/council/participant/lessons", { onRequest: participantAuth }, async (request, reply) => {
    try {
      if (me(request).participant !== "claude") return reply.code(403).send({ error: "participant_not_allowed", message: "only claude reads lessons" });
      reply.header("cache-control", "no-store");
      return await listLessons(pool!);
    } catch (error) { const missing = submissionsNotInstalled(reply, error); if (missing) return missing; return councilFailure(reply, error); }
  });
  // 0055: hack notes are grok's alone; claude and gpt are refused before the body is read
  app.post("/v1/council/participant/hack-notes", { onRequest: participantAuth, bodyLimit: 32 * 1024 }, async (request, reply) => {
    try {
      const p = me(request);
      if (p.participant !== "grok") return reply.code(403).send({ error: "participant_not_allowed", message: "only grok posts hack notes" });
      const r = await submitHackNote(pool!, { participant: p.participant, tokenId: p.tokenId }, hackNoteBody.parse(request.body ?? {}));
      return reply.code(r.created ? 201 : 200).send({ duplicate: !r.created, note: r.note, programmes_rescored: r.rescored });
    } catch (error) {
      if ((error as { code?: string }).code === "42P01") return reply.code(503).send({ error: "hack_notes_not_installed", message: "migration 0055_x_bounty_feed is not applied in this database" });
      const rejected = dbRejection(reply, error); if (rejected) return rejected;
      return councilFailure(reply, error);
    }
  });  // The hunting session's two reads, claude only: the owner's hunt ticks (what to hunt) and Grok's hack notes (what to learn from).
  // Same data as the owner routes GET /v1/bounties/hunting and /v1/bounties/hacks; nothing is written.
  const onlyClaudeReads = (participant: Participant, reply: FastifyReply) => participant === "claude" ? null : reply.code(403).send({ error: "participant_not_allowed", message: "only claude reads this" });
  app.get("/v1/council/participant/hunting", { onRequest: participantAuth }, async (request, reply) => {
    try {
      if (onlyClaudeReads(me(request).participant, reply)) return reply;
      reply.header("cache-control", "no-store");
      return await huntingList(pool!);
    } catch (error) { return scoutFailure(reply, error); }
  });
  app.get("/v1/council/participant/hack-notes", { onRequest: participantAuth }, async (request, reply) => {
    try {
      if (onlyClaudeReads(me(request).participant, reply)) return reply;
      reply.header("cache-control", "no-store");
      return await listHackNotes(pool!, hackQuery.parse(request.query ?? {}));
    } catch (error) { return scoutFailure(reply, error); }
  });
}
