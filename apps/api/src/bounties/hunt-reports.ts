import type { Pool } from "pg";
import { z } from "zod";

/**
 * Hunt reports (migration 0054): the scheduled Claude hunting session leaves one plain-English report per bounty, which the owner
 * reads on the hub (Bounties -> Report) before deciding whether to submit anything himself.
 *
 * - submitHuntReport: called only by the council participant route POST /v1/council/participant/hunt-reports, for claude only. It
 *   stores ONE new row with the next version number for its slug (append-only; the newest version supersedes), at most
 *   HUNT_REPORTS_PER_DAY in any 24 hours. contest_url is parsed as text and NEVER fetched.
 * - latestHuntReports / huntReport: owner routes only (GET /v1/bounties/reports, GET /v1/bounties/reports/:slug), behind the hub
 *   login. Reports hold UNSUBMITTED vulnerability details: they never appear on the public bounty page or in /public/bounties.json.
 * Nothing here submits, hunts, fetches or starts research.
 */
export const HUNT_REPORTS_PER_DAY = 100;
export const HUNT_REPORT_STATUSES = ["hunting", "ready_for_owner", "nothing_found"] as const;
export const SLUG_RE = /^[a-z0-9][a-z0-9-]{0,99}$/;

/** a URL as text only: http(s), no credentials, at most 2048 characters. Parsed, never requested. */
const textUrl = z.string().trim().min(1).max(2048).refine((s) => {
  try { const u = new URL(s); return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password && !!u.hostname; } catch { return false; }
}, { message: "an http(s) URL without credentials" });
const usd = z.number().finite().min(0).max(1_000_000_000);
export const huntClaim = z.object({
  title: z.string().trim().min(1).max(300),
  severity: z.enum(["high", "medium", "low"]),
  plain: z.string().trim().min(1).max(4000),
  proof: z.enum(["replayed", "not_replayed"]),
  proof_command: z.string().trim().min(1).max(2000).optional(),
  est_payout_usd: usd.optional(),
  crowding: z.string().trim().min(1).max(300).optional(),
}).strict();
export const huntReportBody = z.object({
  slug: z.string().regex(SLUG_RE, "lower-case letters, digits and dashes, at most 100 characters"),
  title: z.string().trim().min(1).max(300),
  platform: z.string().trim().min(1).max(120),
  contest_url: textUrl,
  status: z.enum(HUNT_REPORT_STATUSES),
  pool_usd: usd.nullable().default(null),
  est_payout_usd: usd.nullable().default(null),
  summary: z.string().trim().min(1).max(6000),
  claims: z.array(huntClaim).max(50),
  tokens_used: z.number().int().min(0).max(2_147_483_647).nullable().default(null),
}).strict();
export type HuntReportBody = z.infer<typeof huntReportBody>;
export type HuntClaim = z.infer<typeof huntClaim>;

export type HuntReport = { id: string; slug: string; version: number; title: string; platform: string; contest_url: string; status: (typeof HUNT_REPORT_STATUSES)[number];
  pool_usd: number | null; est_payout_usd: number | null; summary: string; claims: HuntClaim[]; tokens_used: number | null; created_by: string; created_at: string;
  /** claims whose proof was replayed, and all claims (derived, not stored) */
  proven_claims: number; total_claims: number };
export type HuntReportVersion = Pick<HuntReport, "version" | "status" | "est_payout_usd" | "proven_claims" | "total_claims" | "created_at">;

const COLS = `id, slug, version, title, platform, contest_url, status, pool_usd::float8 AS pool_usd, est_payout_usd::float8 AS est_payout_usd, summary, claims, tokens_used, created_by, created_at`;
export function shapeHuntReport(r: Record<string, unknown>): HuntReport {
  const claims = (r.claims ?? []) as HuntClaim[];
  return { ...(r as Omit<HuntReport, "created_at" | "proven_claims" | "total_claims">), claims, created_at: (r.created_at as Date).toISOString(),
    proven_claims: claims.filter((c) => c.proof === "replayed").length, total_claims: claims.length };
}

export class HuntReportError extends Error { constructor(public readonly code: string, public readonly status: number, message: string) { super(message); this.name = "HuntReportError"; } }

/** claude's submission (the route checks the participant too): stores the next version for the slug. */
export async function submitHuntReport(pool: Pool, who: { participant: string; tokenId: string }, body: HuntReportBody, now = new Date()): Promise<HuntReport> {
  if (who.participant !== "claude") throw new HuntReportError("participant_not_allowed", 403, "only claude stores hunt reports");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('hunt_reports'))"); // the count, the version and the insert are one step
    const n = (await client.query<{ n: number }>("SELECT count(*)::int AS n FROM hunt_reports WHERE created_by = $1 AND created_at > $2::timestamptz - interval '24 hours'", [who.participant, now])).rows[0]!.n;
    if (n >= HUNT_REPORTS_PER_DAY) throw new HuntReportError("rate_limited", 429, `at most ${HUNT_REPORTS_PER_DAY} hunt reports in any 24 hours`);
    const version = (await client.query<{ v: number }>("SELECT coalesce(max(version), 0)::int + 1 AS v FROM hunt_reports WHERE slug = $1", [body.slug])).rows[0]!.v;
    const r = await client.query(`INSERT INTO hunt_reports (slug, version, title, platform, contest_url, status, pool_usd, est_payout_usd, summary, claims, tokens_used, created_by, created_token, created_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14) RETURNING ${COLS}`,
      [body.slug, version, body.title, body.platform, body.contest_url, body.status, body.pool_usd, body.est_payout_usd, body.summary, JSON.stringify(body.claims), body.tokens_used, who.participant, who.tokenId, now]);
    await client.query("COMMIT");
    return shapeHuntReport(r.rows[0]);
  } catch (e) { await client.query("ROLLBACK").catch(() => undefined); throw e; } finally { client.release(); }
}

/** the newest version of every report, most recently updated first */
export async function latestHuntReports(pool: Pool): Promise<{ items: HuntReport[] }> {
  const r = await pool.query(`SELECT * FROM (SELECT DISTINCT ON (slug) ${COLS} FROM hunt_reports ORDER BY slug, version DESC) latest ORDER BY created_at DESC, slug`);
  return { items: r.rows.map(shapeHuntReport) };
}

/** one bounty's newest report and the list of all its versions (newest first), or null when the slug has none */
export async function huntReport(pool: Pool, slug: string): Promise<{ report: HuntReport; versions: HuntReportVersion[] } | null> {
  const r = await pool.query(`SELECT ${COLS} FROM hunt_reports WHERE slug = $1 ORDER BY version DESC`, [slug]);
  if (!r.rows.length) return null;
  const all = r.rows.map(shapeHuntReport);
  return { report: all[0]!, versions: all.map((x) => ({ version: x.version, status: x.status, est_payout_usd: x.est_payout_usd, proven_claims: x.proven_claims, total_claims: x.total_claims, created_at: x.created_at })) };
}
