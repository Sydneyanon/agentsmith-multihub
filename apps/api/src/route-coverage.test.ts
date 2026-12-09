import { randomBytes } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildApp } from "./app.js";
import { AuthFailureLimiter, PUBLIC_ROUTE_DESCRIPTIONS, isPublicRequest } from "./auth.js";

const token = randomBytes(36).toString("base64url");

describe("every registered route is either explicitly public or requires the token", () => {
  const routes: Array<{ method: string; url: string }> = [];
  // the council's participant hook has its own failure limiter (10 per client by default); this walk sends one unauthenticated request
  // to every participant route, more than ten of them since 0056, so it gets a limiter as generous as the operator one
  const app = buildApp({ pool: undefined, apiBearerToken: token, hubAllowedHosts: [], limiter: new AuthFailureLimiter({ perClientMax: 1e6, globalMax: 1e6, windowMs: 60_000 }),
    council: { limiter: new AuthFailureLimiter({ perClientMax: 1e6, globalMax: 1e6, windowMs: 60_000 }) }, onRouteRegistered: (r) => routes.push(r) });

  it("registers a non-trivial route set", () => { expect(routes.length).toBeGreaterThan(15); });

  it("unauthenticated requests to each route are 401 unless the route is on the public allow-list", async () => {
    const concrete = (url: string) => url.replace(/:[A-Za-z_]+/g, "x1").replace(/\*/g, "x");
    const publicSeen: string[] = [];
    for (const r of routes) {
      if (r.method === "HEAD" || r.method === "OPTIONS") continue;
      const url = concrete(r.url);
      const res = await app.inject({ method: r.method as "GET", url });
      if (isPublicRequest(r.method, url)) { publicSeen.push(`${r.method} ${r.url}`); expect(res.statusCode, `${r.method} ${url}`).not.toBe(401); }
      else expect(res.statusCode, `${r.method} ${url} must require authentication`).toBe(401);
    }
    // The set of public routes is exactly the documented allow-list — adding one is a deliberate, reviewed change.
    // The bounty dashboard page and its read-only feed are public by design (programme facts and provenance links only; no write path).
    expect(publicSeen.sort()).toEqual(["GET /", "GET /health/live", "GET /health/ready", "GET /hub", "GET /hub/", "GET /hub/assets/:name", "GET /bounties", "GET /bounties/", "GET /bounties/tv", "GET /public/bounties.json"].sort());
    expect(PUBLIC_ROUTE_DESCRIPTIONS.length).toBe(10);
  });

  it("hunt reports (0054) hold unsubmitted findings: their routes are registered and never public", () => {
    for (const r of ["GET /v1/bounties/reports", "GET /v1/bounties/reports/:slug", "POST /v1/council/participant/hunt-reports"]) expect(routes.some((x) => `${x.method} ${x.url}` === r), r).toBe(true);
    for (const [m, u] of [["GET", "/v1/bounties/reports"], ["GET", "/v1/bounties/reports/some-slug"], ["POST", "/v1/council/participant/hunt-reports"], ["GET", "/public/reports.json"], ["GET", "/bounties/reports"]]) expect(isPublicRequest(m!, u!), `${m} ${u}`).toBe(false);
  });

  it("live hunt progress (0056) adds no public route: the worker's post and the owner's live view need a token", () => {
    for (const r of ["GET /v1/hunts/live", "POST /v1/council/participant/hunt-progress"]) expect(routes.some((x) => `${x.method} ${x.url}` === r), r).toBe(true);
    for (const [m, u] of [["GET", "/v1/hunts/live"], ["POST", "/v1/council/participant/hunt-progress"], ["GET", "/public/hunts.json"], ["GET", "/hunts/live"]]) expect(isPublicRequest(m!, u!), `${m} ${u}`).toBe(false);
  });

  it("hunt results (0057) add no public route: the worker's post and the owner's results view need a token", () => {
    for (const r of ["GET /v1/hunts/results", "POST /v1/council/participant/hunt-results"]) expect(routes.some((x) => `${x.method} ${x.url}` === r), r).toBe(true);
    for (const [m, u] of [["GET", "/v1/hunts/results"], ["POST", "/v1/council/participant/hunt-results"], ["GET", "/public/results.json"], ["GET", "/hunts/results"]]) expect(isPublicRequest(m!, u!), `${m} ${u}`).toBe(false);
  });

  it("submissions (0058) hold unfixed bugs: no public route; the worker's four routes and the owner's three need a token", () => {
    const all = ["GET /v1/hunts/submissions", "GET /v1/hunts/submissions/:key", "POST /v1/hunts/submissions/:key/:action", "POST /v1/council/participant/submissions",
      "GET /v1/council/participant/outcomes", "POST /v1/council/participant/outcomes/ack", "GET /v1/council/participant/lessons"];
    for (const r of all) expect(routes.some((x) => `${x.method} ${x.url}` === r), r).toBe(true);
    for (const [m, u] of [["GET", "/v1/hunts/submissions"], ["GET", "/v1/hunts/submissions/k-1"], ["POST", "/v1/hunts/submissions/k-1/sent"], ["POST", "/v1/council/participant/submissions"],
      ["GET", "/v1/council/participant/outcomes"], ["POST", "/v1/council/participant/outcomes/ack"], ["GET", "/v1/council/participant/lessons"], ["GET", "/public/submissions.json"], ["GET", "/bounties/submissions"]]) expect(isPublicRequest(m!, u!), `${m} ${u}`).toBe(false);
  });

  it("the X bounty feed (0055) adds no public route: hunt ticks, hack notes and the hunting list need a token", () => {
    for (const r of ["GET /v1/bounties/hunting", "POST /v1/bounties/:id/hunt", "GET /v1/bounties/hacks", "GET /v1/bounties/hacks/:id", "POST /v1/council/participant/hack-notes"]) expect(routes.some((x) => `${x.method} ${x.url}` === r), r).toBe(true);
    for (const [m, u] of [["GET", "/v1/bounties/hunting"], ["POST", "/v1/bounties/x1/hunt"], ["GET", "/v1/bounties/hacks"], ["GET", "/v1/bounties/hacks/x1"], ["POST", "/v1/council/participant/hack-notes"], ["GET", "/public/hacks.json"]]) expect(isPublicRequest(m!, u!), `${m} ${u}`).toBe(false);
  });

  it("an unauthenticated client cannot reach any /v1 route by mangling the path", async () => {
    for (const url of ["/v1/research/overview", "//v1/research/overview", "/V1/research/overview", "/v1/research/overview/", "/v1%2Fresearch/overview"]) {
      expect((await app.inject({ method: "GET", url })).statusCode, url).toBe(401);
    }
  });
});
