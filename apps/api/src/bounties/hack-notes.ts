import type { Pool } from "pg";
import { z } from "zod";
import { normaliseUrl } from "./canonical.js";
import { amountsIn } from "./money.js";
import { matchingHacks, programmeTags, tagKey, type HackFact } from "./rank.js";
import type { Resolution } from "./resolve.js";
import { recomputeProgram, xFactsOf } from "./store.js";

/**
 * Hack notes (migration 0055): Grok posts free-text notes about hacks through the council participant route
 * POST /v1/council/participant/hack-notes (grok only, HACK_NOTES_PER_DAY). Stored as text, NEVER fetched, append-only, one per
 * normalised primary link (a duplicate returns the stored note). The owner reads them on GET /v1/bounties/hacks (date filters) and
 * GET /v1/bounties/hacks/:id, and the Hacks panel under Bounties. A hack dated in the last 60 days boosts programmes in the same kind of
 * code in bounty-rank/3 (rank.ts); after a note is stored, the programmes it matches are re-scored.
 */
export const HACK_NOTES_PER_DAY = 30;
/** programmes re-scored at most after one note (the daily collection re-scores everything anyway) */
export const RESCORE_LIMIT = 300;

const textUrl = z.string().trim().min(1).max(2048).refine((s) => {
  try { const u = new URL(s); return (u.protocol === "https:" || u.protocol === "http:") && !u.username && !u.password && !!u.hostname; } catch { return false; }
}, { message: "an http(s) URL without credentials" });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD").refine((s) => !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s), { message: "a real date" });
export const hackNoteBody = z.object({
  primary_url: textUrl,
  other_urls: z.array(textUrl).max(10).default([]),
  hack_date: day,
  protocol: z.string().trim().min(1).max(200),
  amount_lost_text: z.string().trim().max(200).default(""),
  what_went_wrong: z.string().trim().min(1).max(4000),
  bug_type: z.string().trim().min(1).max(200),
  code_kinds: z.array(z.string().trim().min(1).max(60)).max(20).default([]),
  vulnerable_code_url: textUrl.nullable().default(null),
  exploit_tx_url: textUrl.nullable().default(null),
}).strict();
export type HackNoteBody = z.infer<typeof hackNoteBody>;

export type HackNote = { id: string; primary_url: string; other_urls: string[]; hack_date: string; protocol: string; amount_lost_text: string; amount_lost_usd: number | null; what_went_wrong: string;
  bug_type: string; code_kinds: string[]; vulnerable_code_url: string | null; exploit_tx_url: string | null; created_by: string; created_at: string };
const COLS = "id, primary_url, other_urls, to_char(hack_date, 'YYYY-MM-DD') AS hack_date, protocol, amount_lost_text, amount_lost_usd, what_went_wrong, bug_type, code_kinds, vulnerable_code_url, exploit_tx_url, created_by, created_at";
const shape = (r: Record<string, unknown>): HackNote => ({ ...(r as HackNote), amount_lost_usd: r.amount_lost_usd === null ? null : Number(r.amount_lost_usd), created_at: (r.created_at as Date).toISOString() });

export class HackNoteError extends Error { constructor(public readonly code: string, public readonly status: number, message: string) { super(message); this.name = "HackNoteError"; } }

/** "MST Finance", "MSTFinance" and "mst-finance" are one protocol */
export const protocolSlug = (name: string): string => name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "") || name.toLowerCase().trim();

/** dollars only when the text says dollars (or a USD stablecoin); otherwise null, never a guess */
export function lostUsd(text: string): number | null {
  if (!/\$|\busd[ct]?\b/i.test(text)) return null;
  const a = amountsIn(text); return a.length ? Math.max(...a) : null;
}

export async function submitHackNote(pool: Pool, who: { participant: string; tokenId: string }, b: HackNoteBody, now = new Date()): Promise<{ created: boolean; note: HackNote; rescored: number }> {
  if (who.participant !== "grok") throw new HackNoteError("participant_not_allowed", 403, "only grok posts hack notes");
  const key = normaliseUrl(b.primary_url); if (!key) throw new HackNoteError("invalid_url", 400, "primary_url is not an http(s) URL");
  const client = await pool.connect();
  let note: HackNote;
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('hack_notes'))");
    // One note per hack, not per link: a roundup post can cover several hacks. The first note on a link keeps the plain link as its
    // key; a note about a DIFFERENT protocol on the same link is stored under "<link>#<protocol>" (a normalised link never holds "#").
    // The same protocol on the same link is a duplicate, however its name is spaced or capitalised.
    const slug = protocolSlug(b.protocol);
    const sameLink = await client.query(`SELECT ${COLS} FROM hack_notes WHERE url_key = $1 OR url_key = $2 ORDER BY created_at`, [key, `${key}#${slug}`]);
    const dup = sameLink.rows.find((r) => protocolSlug(String(r.protocol)) === slug);
    if (dup) { await client.query("COMMIT"); return { created: false, note: shape(dup), rescored: 0 }; }
    const storeKey = sameLink.rows.length ? `${key}#${slug}` : key;
    const n = (await client.query<{ n: number }>("SELECT count(*)::int AS n FROM hack_notes WHERE created_by = $1 AND created_at > $2::timestamptz - interval '24 hours'", [who.participant, now])).rows[0]!.n;
    if (n >= HACK_NOTES_PER_DAY) throw new HackNoteError("rate_limited", 429, `at most ${HACK_NOTES_PER_DAY} hack notes in any 24 hours`);
    const r = await client.query(`INSERT INTO hack_notes (primary_url, url_key, other_urls, hack_date, protocol, amount_lost_text, amount_lost_usd, what_went_wrong, bug_type, code_kinds, vulnerable_code_url, exploit_tx_url, created_by, created_token, created_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) RETURNING ${COLS}`,
      [b.primary_url, storeKey, b.other_urls, b.hack_date, b.protocol, b.amount_lost_text, lostUsd(b.amount_lost_text), b.what_went_wrong, b.bug_type, b.code_kinds, b.vulnerable_code_url, b.exploit_tx_url, who.participant, who.tokenId, now]);
    await client.query("COMMIT");
    note = shape(r.rows[0]);
  } catch (e) { await client.query("ROLLBACK").catch(() => undefined); throw e; } finally { client.release(); }
  return { created: true, note, rescored: await rescoreMatching(pool, note, now) };
}

/** Re-scores the programmes whose kind of code matches a fresh note (so the hack boost shows without waiting for the next collection). */
async function rescoreMatching(pool: Pool, note: HackNote, now: Date): Promise<number> {
  const fact: HackFact = { id: note.id, hackDate: note.hack_date, protocol: note.protocol, amountLostText: note.amount_lost_text, codeKinds: note.code_kinds };
  // nothing to match, or the hack is outside the 60-day window (matched against its own tags)
  if (!matchingHacks(fact.codeKinds.map(tagKey), [fact], now).length) return 0;
  const rows = (await pool.query<{ id: string; resolved: Resolution["resolved"]; x: Record<string, unknown> | null }>(
    `SELECT p.id, p.resolved, (SELECT o.fields FROM bounty_observations o WHERE o.program_id = p.id AND o.source_key = 'x-scout' ORDER BY o.last_observed_at DESC LIMIT 1) AS x
       FROM bounty_programs p WHERE p.merged_into IS NULL AND p.dismissed_at IS NULL`)).rows;
  const hits = rows.filter((p) => matchingHacks(programmeTags({ resolved: p.resolved } as Resolution, p.x ? xFactsOf(p.x) : null), [fact], now).length > 0).slice(0, RESCORE_LIMIT);
  for (const p of hits) {
    const client = await pool.connect();
    try { await client.query("BEGIN"); await recomputeProgram(client, p.id, now, { sourceKey: "x-scout" }); await client.query("COMMIT"); }
    catch (e) { await client.query("ROLLBACK").catch(() => undefined); throw e; } finally { client.release(); }
  }
  return hits.length;
}

export const hackQuery = z.object({
  /** hacks dated strictly before this date */
  before: day.optional(),
  /** hacks dated on or after this date */
  since: day.optional(),
  /** hacks dated in the last N days (today included) */
  days: z.coerce.number().int().min(1).max(3650).optional(),
  limit: z.coerce.number().int().min(1).max(500).optional(),
}).strict();
export async function listHackNotes(pool: Pool, q: z.infer<typeof hackQuery>, now = new Date()): Promise<{ items: HackNote[]; filter: Record<string, unknown> }> {
  const r = await pool.query(`SELECT ${COLS} FROM hack_notes WHERE ($1::date IS NULL OR hack_date < $1::date) AND ($2::date IS NULL OR hack_date >= $2::date)
      AND ($3::int IS NULL OR hack_date >= ($4::timestamptz AT TIME ZONE 'UTC')::date - ($3::int - 1)) ORDER BY hack_date DESC, created_at DESC LIMIT $5`,
    [q.before ?? null, q.since ?? null, q.days ?? null, now, q.limit ?? 200]);
  return { items: r.rows.map(shape), filter: { before: q.before ?? null, since: q.since ?? null, days: q.days ?? null } };
}
export async function hackNote(pool: Pool, id: string): Promise<HackNote | null> {
  const r = await pool.query(`SELECT ${COLS} FROM hack_notes WHERE id = $1`, [id]);
  return r.rows[0] ? shape(r.rows[0]) : null;
}
