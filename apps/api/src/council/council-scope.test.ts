import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import { AuthFailureLimiter, isPublicRequest } from "../auth.js";
import { dbRejection, isCouncilParticipantRequest, scopeAllows } from "./api.js";
import { parseParticipantToken, redactParticipantTokens } from "./tokens.js";

/**
 * Council scope, without a database: a participant token reaches ONLY the eighteen participant routes (the last two are the hunting session's claude-only reads; 0053 added the three bounty-scout routes, 0054 the claude-only hunt-report route, 0055 the grok-only hack-note route, 0056 the claude-only hunt-progress route, 0057 the claude-only hunt-results route, 0058 the four claude-only submission routes); an x_scout token reaches only two of them; every other route (approvals,
 * research, bounties, intake, operations, engine, Council owner routes...) refuses it exactly like a wrong operator token. And the
 * operator token is not accepted on the participant routes.
 */
const OWNER = randomBytes(36).toString("base64url");
const PARTICIPANT = `cpt1_${"ab".repeat(16)}_${randomBytes(32).toString("base64url")}`;
const limiter = () => new AuthFailureLimiter({ perClientMax: 1e6, globalMax: 1e6, windowMs: 60_000 });

describe("participant-route delegation is exact", () => {
  const id = "0b6c3c0e-8d7e-4c55-9d38-5f0f8f1f3a11";
  it("matches exactly the eighteen participant routes", () => {
    for (const [m, u] of [["POST", "/v1/council/participant/submissions"], ["GET", "/v1/council/participant/outcomes"], ["POST", "/v1/council/participant/outcomes/ack"], ["GET", "/v1/council/participant/lessons"]]) expect(isCouncilParticipantRequest(m!, u!), `${m} ${u}`).toBe(true);
    expect(isCouncilParticipantRequest("POST", "/v1/council/participant/hunt-progress")).toBe(true);
    expect(isCouncilParticipantRequest("POST", "/v1/council/participant/hunt-results")).toBe(true);
    expect(isCouncilParticipantRequest("GET", "/v1/council/participant/hunting")).toBe(true);
    expect(isCouncilParticipantRequest("GET", "/v1/council/participant/hack-notes?days=60")).toBe(true);
    expect(isCouncilParticipantRequest("POST", "/v1/council/participant/hunting")).toBe(false);
    expect(isCouncilParticipantRequest("POST", "/v1/council/participant/hack-notes")).toBe(true);
    expect(isCouncilParticipantRequest("POST", "/v1/council/participant/hunt-reports")).toBe(true);
    expect(isCouncilParticipantRequest("GET", "/v1/council/participant/bounty-suggestions?status=rejected")).toBe(true);
    expect(isCouncilParticipantRequest("POST", "/v1/council/participant/scout-runs")).toBe(true);
    expect(isCouncilParticipantRequest("POST", "/v1/council/participant/bounty-suggestions")).toBe(true);
    expect(isCouncilParticipantRequest("POST", "/v1/council/participant/threads")).toBe(true);
    expect(isCouncilParticipantRequest("GET", "/v1/council/participant/me")).toBe(true);
    expect(isCouncilParticipantRequest("GET", "/v1/council/participant/threads")).toBe(true);
    expect(isCouncilParticipantRequest("GET", `/v1/council/participant/threads/${id}?x=1`)).toBe(true);
    expect(isCouncilParticipantRequest("POST", `/v1/council/participant/threads/${id}/messages`)).toBe(true);
  });
  for (const [m, u] of [
    ["POST", "/v1/council/participant/me"], ["DELETE", "/v1/council/participant/threads"], ["PUT", "/v1/council/participant/threads"], ["POST", "/v1/council/participant/threads/"], ["GET", `/v1/council/participant/threads/${id}/messages`],
    ["GET", "/v1/council/participant/threads/"], ["GET", "/v1/council/participant/threads/not-a-uuid"], ["GET", "//v1/council/participant/me"],
    ["GET", "/V1/council/participant/me"], ["GET", "/v1/council/participant/me/"], ["GET", "/v1/council/participant%2Fme"], ["GET", "/v1/council/participant/../threads"],
    ["GET", "/v1/council/threads"], ["POST", `/v1/council/threads/${id}/relay`], ["POST", "/v1/council/tokens"], ["POST", "/v1/research/proposals/generate"],
    ["GET", `/v1/council/participant/threads/${id.toUpperCase()}`],
    ["GET", "/v1/council/participant/scout-runs"], ["PUT", "/v1/council/participant/bounty-suggestions"], ["GET", "/v1/bounties/scout"], ["POST", "/v1/council/participant/bounty-suggestions/"], ["POST", `/v1/council/participant/bounty-suggestions/${id}`],
    ["POST", "/v1/bounties/suggestions/x/approve"], ["POST", `/v1/bounties/suggestions/${id}/approve`], ["GET", "/v1/bounties/suggestions"],
    // 0054: only POST of the exact path; the owner's report routes are never participant routes
    ["GET", "/v1/council/participant/hunt-reports"], ["PUT", "/v1/council/participant/hunt-reports"], ["POST", "/v1/council/participant/hunt-reports/"], ["POST", "/v1/council/participant/hunt-reports/some-slug"],
    ["GET", "/v1/bounties/reports"], ["GET", "/v1/bounties/reports/some-slug"], ["POST", "/v1/bounties/reports"],
    // 0056: only POST of the exact path; the owner's live view is never a participant route
    ["GET", "/v1/council/participant/hunt-progress"], ["PUT", "/v1/council/participant/hunt-progress"], ["POST", "/v1/council/participant/hunt-progress/"], ["POST", "/v1/council/participant/hunt-progress/x"],
    ["GET", "/v1/hunts/live"], ["POST", "/v1/hunts/live"],
    // 0057: only POST of the exact path; the owner's results view is never a participant route
    ["GET", "/v1/council/participant/hunt-results"], ["PUT", "/v1/council/participant/hunt-results"], ["POST", "/v1/council/participant/hunt-results/"], ["POST", "/v1/council/participant/hunt-results/x"],
    ["GET", "/v1/hunts/results"], ["POST", "/v1/hunts/results"],
    // 0058: only the four exact method + path pairs; the owner's submission routes are never participant routes
    ["GET", "/v1/council/participant/submissions"], ["PUT", "/v1/council/participant/submissions"], ["POST", "/v1/council/participant/submissions/"], ["POST", "/v1/council/participant/submissions/x"],
    ["POST", "/v1/council/participant/outcomes"], ["GET", "/v1/council/participant/outcomes/ack"], ["POST", "/v1/council/participant/outcomes/ack/"], ["POST", "/v1/council/participant/lessons"], ["GET", "/v1/council/participant/lessons/x"],
    ["GET", "/v1/hunts/submissions"], ["GET", "/v1/hunts/submissions/k-1"], ["POST", "/v1/hunts/submissions/k-1/paid"],
    // hack-notes: only POST (grok) and GET (claude's read) of the exact path; the owner's hack, hunt and dismiss routes are never participant routes
    ["GET", "/v1/council/participant/hack-notes/"], ["GET", "/v1/council/participant/hunting/"], ["PUT", "/v1/council/participant/hunting"], ["PUT", "/v1/council/participant/hack-notes"], ["POST", "/v1/council/participant/hack-notes/"], ["POST", `/v1/council/participant/hack-notes/${id}`],
    ["GET", "/v1/bounties/hacks"], ["GET", `/v1/bounties/hacks/${id}`], ["GET", "/v1/bounties/hunting"], ["POST", `/v1/bounties/${id}/hunt`], ["POST", `/v1/bounties/suggestions/${id}/dismiss`],
  ] as const) it(`does not match ${m} ${u}`, () => { expect(isCouncilParticipantRequest(m, u)).toBe(false); });
});

describe("a participant token can call no route but the participant routes", () => {
  const routes: Array<{ method: string; url: string }> = [];
  const app = buildApp({ pool: undefined, apiBearerToken: OWNER, hubAllowedHosts: [], limiter: limiter(), onRouteRegistered: (r) => routes.push(r) });
  const concrete = (url: string) => url.replace(/:[A-Za-z_]+/g, "0b6c3c0e-8d7e-4c55-9d38-5f0f8f1f3a11").replace(/\*/g, "x");

  it("registers the Council owner and participant routes", () => {
    const council = routes.filter((r) => r.url.startsWith("/v1/council/")).map((r) => `${r.method} ${r.url}`);
    expect(council.filter((r) => r.includes("/participant/")).filter((r) => !r.startsWith("HEAD")).sort()).toEqual([
      "GET /v1/council/participant/bounty-suggestions", "GET /v1/council/participant/hack-notes", "GET /v1/council/participant/hunting", "GET /v1/council/participant/lessons", "GET /v1/council/participant/me", "GET /v1/council/participant/outcomes", "GET /v1/council/participant/threads", "GET /v1/council/participant/threads/:id", "POST /v1/council/participant/bounty-suggestions", "POST /v1/council/participant/hack-notes", "POST /v1/council/participant/hunt-progress", "POST /v1/council/participant/hunt-reports", "POST /v1/council/participant/hunt-results", "POST /v1/council/participant/outcomes/ack", "POST /v1/council/participant/scout-runs", "POST /v1/council/participant/submissions", "POST /v1/council/participant/threads", "POST /v1/council/participant/threads/:id/messages"]);
    expect(council.length).toBeGreaterThan(14);
  });

  it("every other route answers 401 to a participant token (approvals, research, bounties, council owner routes, all)", async () => {
    let checked = 0;
    for (const r of routes) {
      if (r.method === "HEAD" || r.method === "OPTIONS") continue;
      const url = concrete(r.url);
      if (isPublicRequest(r.method, url) || isCouncilParticipantRequest(r.method, url)) continue;
      const res = await app.inject({ method: r.method as "GET", url, headers: { authorization: `Bearer ${PARTICIPANT}`, "content-type": "application/json" }, ...(r.method === "GET" ? {} : { payload: "{}" }) });
      expect(res.statusCode, `${r.method} ${url} must refuse a participant token`).toBe(401);
      checked += 1;
    }
    expect(checked).toBeGreaterThan(60);
    for (const must of ["POST /v1/research/proposals/:id/decision", "POST /v1/research/approvals/:id/start", "POST /v1/research/proposals/generate", "POST /v1/intake", "POST /v1/council/tokens", "POST /v1/council/kill", "POST /v1/council/threads/:id/relay", "POST /v1/bounties/suggestions/:id/:decision", "GET /v1/bounties/suggestions", "GET /v1/bounties/scout", "GET /v1/bounties/reports", "GET /v1/bounties/reports/:slug", "GET /v1/bounties/hacks", "GET /v1/bounties/hacks/:id", "GET /v1/bounties/hunting", "POST /v1/bounties/:id/hunt", "GET /v1/hunts/live", "GET /v1/hunts/results", "GET /v1/hunts/submissions", "GET /v1/hunts/submissions/:key", "POST /v1/hunts/submissions/:key/:action"]) {
      expect(routes.some((r) => `${r.method} ${r.url}` === must), must).toBe(true);
    }
  });

  it("the participant routes refuse no token, the operator token and malformed tokens (401)", async () => {
    for (const auth of [undefined, `Bearer ${OWNER}`, "Bearer cpt1_short", `Basic ${PARTICIPANT}`, `Bearer ${PARTICIPANT} extra`, `bearer ${PARTICIPANT}`]) {
      const res = await app.inject({ method: "GET", url: "/v1/council/participant/threads", headers: auth ? { authorization: auth } : {} });
      expect(res.statusCode, String(auth)).toBe(401);
    }
  });

  it("the operator token reaches the owner routes (no database here: 503, not 401)", async () => {
    const res = await app.inject({ method: "GET", url: "/v1/council/threads", headers: { authorization: `Bearer ${OWNER}` } });
    expect(res.statusCode).toBe(503);
  });
});

describe("token scopes (0055)", () => {
  const id = "0b6c3c0e-8d7e-4c55-9d38-5f0f8f1f3a11";
  it("an x_scout token reaches only adding a bounty entry and adding a hack note", () => {
    expect(scopeAllows("x_scout", "POST", "/v1/council/participant/bounty-suggestions")).toBe(true);
    expect(scopeAllows("x_scout", "POST", "/v1/council/participant/hack-notes")).toBe(true);
    for (const [m, u] of [["GET", "/v1/council/participant/me"], ["GET", "/v1/council/participant/threads"], ["POST", "/v1/council/participant/threads"], ["GET", `/v1/council/participant/threads/${id}`],
      ["POST", `/v1/council/participant/threads/${id}/messages`], ["GET", "/v1/council/participant/bounty-suggestions"], ["POST", "/v1/council/participant/scout-runs"], ["POST", "/v1/council/participant/hunt-reports"], ["POST", "/v1/council/participant/hunt-progress"], ["POST", "/v1/council/participant/hunt-results"],
      ["POST", "/v1/council/participant/submissions"], ["GET", "/v1/council/participant/outcomes"], ["POST", "/v1/council/participant/outcomes/ack"], ["GET", "/v1/council/participant/lessons"],
      ["GET", "/v1/council/participant/hack-notes"], ["POST", "/v1/council/participant/hack-notes/"], ["GET", "/v1/bounties/hacks"], ["POST", `/v1/bounties/${id}/hunt`]] as const) expect(scopeAllows("x_scout", m, u), `${m} ${u}`).toBe(false);
  });
  it("a council_post token keeps every participant route (and only those)", () => {
    for (const u of ["/v1/council/participant/me", "/v1/council/participant/threads", "/v1/council/participant/hack-notes"]) expect(scopeAllows("council_post", u === "/v1/council/participant/hack-notes" ? "POST" : "GET", u)).toBe(true);
    expect(scopeAllows("council_post", "GET", "/v1/bounties/hacks")).toBe(false);
    expect(scopeAllows("nonsense" as never, "POST", "/v1/council/participant/hack-notes")).toBe(false);
  });
});

describe("token handling", () => {
  it("parses only the exact cpt1 shape and redacts tokens in text", () => {
    expect(parseParticipantToken(PARTICIPANT)?.tokenId).toBe("abababab-abab-abab-abab-abababababab");
    expect(parseParticipantToken(`${PARTICIPANT}x`)).toBeNull();
    expect(parseParticipantToken(OWNER)).toBeNull();
    expect(redactParticipantTokens(`token=${PARTICIPANT} end`)).toBe("token=cpt1_[redacted] end");
  });
});

describe("TALK ONLY: nothing outside the Council module reads Council records", () => {
  it("no source file outside apps/api/src/council (and the draft tests/demo) names a council_ table", () => {
    const root = join(__dirname, "..", "..", "..", "..");
    const offenders: string[] = [];
    const walk = (dir: string) => {
      for (const name of readdirSync(dir)) {
        if (["node_modules", "dist", ".git", ".claude", "docs", "db"].includes(name)) continue;
        const p = join(dir, name);
        if (statSync(p).isDirectory()) { walk(p); continue; }
        if (!/\.(ts|mjs|js)$/.test(name)) continue;
        const rel = relative(root, p);
        if (rel.startsWith("apps/api/src/council/") || rel === "apps/api/src/integration/drafts.ts" || rel === "apps/api/src/integration/council.integration.test.ts" || rel === "scripts/hub-demo.ts"
          // the runtime-grants pin lists the Council tables (privileges only; it reads no record)
          || rel === "apps/api/src/db-roles.test.ts") continue;
        if (/\bcouncil_(messages|threads|thread_events|thread_state|settings|participant_tokens|token_revocations)\b/.test(readFileSync(p, "utf8"))) offenders.push(rel);
      }
    };
    walk(join(root, "apps")); walk(join(root, "scripts"));
    expect(offenders).toEqual([]);
  });
});

describe("the hunting session's reads stay out of the x_scout scope", () => {
  it("an x_scout token cannot read hunt ticks or hack notes; a council_post token reaches the routes", () => {
    for (const u of ["/v1/council/participant/hunting", "/v1/council/participant/hack-notes", "/v1/council/participant/hack-notes?days=60"]) {
      expect(scopeAllows("x_scout", "GET", u), u).toBe(false);
      expect(scopeAllows("council_post", "GET", u), u).toBe(true);
    }
  });
});

describe("a value the database refuses is the caller's error", () => {
  const fake = () => { const r = { status: 0, body: undefined as unknown, code(c: number) { r.status = c; return r; }, send(b: unknown) { r.body = b; return r; } }; return r; };
  it("answers 400 with the constraint name for a check, not-null, length or date failure", () => {
    for (const code of ["23514", "23502", "22001", "22007", "22008", "22P02"]) {
      const r = fake();
      expect(dbRejection(r as never, { code, constraint: "hack_notes_bug_type_check" })).toBe(r);
      expect(r.status).toBe(400);
      expect(r.body).toEqual({ error: "invalid_request", message: "the database refused a value in this entry", constraint: "hack_notes_bug_type_check", column: null });
    }
  });
  it("leaves every other failure alone (missing table, connection loss, plain errors)", () => {
    for (const e of [{ code: "42P01" }, { code: "08006" }, new Error("boom"), null, "x"]) { const r = fake(); expect(dbRejection(r as never, e)).toBeNull(); expect(r.status).toBe(0); }
  });
});
