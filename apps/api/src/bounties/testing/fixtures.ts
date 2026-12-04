import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import type { HttpGet, HttpResponse } from "../http.js";

const DIR = new URL("./fixtures/", import.meta.url);
export const fixture = (name: string): string => {
  const buf = readFileSync(new URL(name, DIR));
  return (name.endsWith(".gz") ? gunzipSync(buf) : buf).toString("utf8");
};
export const BOARD_JSON = () => fixture("board-programs-2026-11-27.json.gz");
export const SHERLOCK_HTML = () => fixture("sherlock-bug-bounties-2026-11-27.html.gz"); // legacy audits.sherlock.xyz listing
export const SHERLOCK_APP_HTML = () => fixture("sherlock-app-bug-bounties-2026-12-04.html.gz"); // app.sherlock.xyz listing (renumbered)
export const SHERLOCK_APP_DETAIL_9 = () => fixture("sherlock-app-bug-bounty-9-2026-12-04.html.gz"); // app.sherlock.xyz programme 9 (Cap)
export const HACKENPROOF_HTML = () => fixture("hackenproof-programs-p1-2026-11-27.html.gz");
export const IMMUNEFI_JSON = () => fixture("immunefi-public-api-2026-11-27.json.gz");
// Representative (hand-written, not scraped) programme detail pages for enrichment, mirroring the real structure observed on
// 2026-11-27: a Sherlock page with two in-scope repos + an auditor/report repo, a HackenProof page with in-scope repos, and a
// web-only programme with no repository in scope.
export const SHERLOCK_DETAIL_11 = () => fixture("sherlock-bug-bounty-11-representative.html.gz");
export const SHERLOCK_DETAIL_NOREPO = () => fixture("sherlock-bug-bounty-norepo-representative.html.gz");
export const HACKENPROOF_QUANTOVA = () => fixture("hackenproof-program-quantova-representative.html.gz");

export type Route = { status?: number; body: string; contentType?: string; headers?: Record<string, string>; location?: string } | ((url: string) => { status?: number; body: string; contentType?: string; location?: string });
/** A recorded HttpGet: serves fixtures by exact URL, counts requests, and answers 404 for anything else. */
export function fakeHttp(routes: Record<string, Route>): HttpGet & { calls: string[] } {
  const calls: string[] = [];
  const fn = (async (url: string) => {
    calls.push(url);
    const r = routes[url];
    const res = typeof r === "function" ? r(url) : r ?? { status: 404, body: "not found", contentType: "text/plain" };
    const body = Buffer.from(res.body, "utf8");
    const out: HttpResponse = { status: res.status ?? 200, finalUrl: url, contentType: res.contentType ?? "text/html", body: res.body, bytes: body.byteLength,
      sha256: createHash("sha256").update(body).digest("hex"), retryAfterSeconds: null, location: res.location ?? null };
    return out;
  }) as HttpGet & { calls: string[] };
  fn.calls = calls;
  return fn;
}

/** HackenProof page 2 with no programme cards: the end of pagination. */
export const EMPTY_HP_PAGE = "<html><body><main><p>No programs</p></main></body></html>";
export const standardRoutes = (): Record<string, Route> => ({
  "https://bug-bounty-board.vercel.app/robots.txt": { status: 404, body: "not found", contentType: "text/plain" },
  "https://bug-bounty-board.vercel.app/programs.json": { body: BOARD_JSON(), contentType: "application/json" },
  "https://app.sherlock.xyz/robots.txt": { status: 404, body: "not found", contentType: "text/html" },
  "https://app.sherlock.xyz/bug-bounties": { body: SHERLOCK_APP_HTML() },
  // the legacy listing stays served so that older code under test (migration rehearsals load an earlier commit) still sees its source
  "https://audits.sherlock.xyz/robots.txt": { body: "User-Agent: *\n", contentType: "text/plain" },
  "https://audits.sherlock.xyz/bug-bounties": { body: SHERLOCK_HTML() },
  "https://hackenproof.com/robots.txt": { body: "User-agent: *\nAllow: /\n", contentType: "text/plain" },
  "https://hackenproof.com/programs": { body: HACKENPROOF_HTML() },
  "https://hackenproof.com/programs?page=2": { body: EMPTY_HP_PAGE },
  "https://immunefi.com/robots.txt": { body: "User-agent: *\nAllow: /\n", contentType: "text/plain" },
  "https://immunefi.com/public-api/bounties.json": { body: IMMUNEFI_JSON(), contentType: "application/json" },
});
