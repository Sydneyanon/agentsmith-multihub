import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import type { Pool } from "pg";
import { isParticipant, type Participant } from "./rules.js";

/**
 * Council participant tokens (draft 0049). The MECHANISM only: issuing one is the owner's act (POST /v1/council/tokens with the operator
 * bearer); nothing in the code base issues one by itself.
 *
 * Shape: `cpt1_<token id, 32 hex>_<secret, 43 base64url chars = 256 random bits>`. Only SHA-256(secret) is stored. A token names ONE
 * participant (claude, grok or gpt), has a scope (`council_post`: read the threads it may see, post as that participant; or, grok only, the
 * narrow `x_scout` (0055): exactly the routes in api.ts SCOPE_ROUTES.x_scout, nothing else), expires (at most
 * 366 days), and is revoked by an append-only revocation row. It is accepted ONLY on the /v1/council/participant/* routes: every other
 * route compares the Authorization header with the operator token and refuses it (401). The token is never written to a log, an error,
 * an audit record or any response other than the single issue response.
 */
export const PARTICIPANT_TOKEN_PATTERN = /^cpt1_([0-9a-f]{32})_([A-Za-z0-9_-]{43})$/;
const TOKEN_ANYWHERE = /cpt1_[0-9a-f]{32}_[A-Za-z0-9_-]{20,}/g;
export const DEFAULT_TTL_DAYS = 30;
export const MAX_TTL_DAYS = 366;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
const toUuid = (hex: string) => `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;

export class CouncilTokenError extends Error { constructor(readonly code: string, message: string) { super(message); this.name = "CouncilTokenError"; } }

export function parseParticipantToken(raw: string | undefined): { tokenId: string; secret: string } | null {
  const m = raw ? PARTICIPANT_TOKEN_PATTERN.exec(raw) : null;
  return m ? { tokenId: toUuid(m[1]!), secret: m[2]! } : null;
}
/** The token from an `Authorization: Bearer cpt1_…` header, or null. */
export function participantTokenFromHeader(header: string | undefined): { tokenId: string; secret: string } | null {
  const m = header ? /^Bearer (\S+)$/.exec(header) : null;
  return parseParticipantToken(m?.[1]);
}
export const redactParticipantTokens = (text: string): string => text.replace(TOKEN_ANYWHERE, "cpt1_[redacted]");

function secretMatches(secret: string, storedSha256: string): boolean {
  const a = Buffer.from(sha(secret), "hex"); const b = Buffer.from(storedSha256, "hex");
  return a.length === b.length && timingSafeEqual(a, b);
}

export const TOKEN_SCOPES = ["council_post", "x_scout"] as const;
export type TokenScope = (typeof TOKEN_SCOPES)[number];
const isScope = (v: unknown): v is TokenScope => typeof v === "string" && (TOKEN_SCOPES as readonly string[]).includes(v);
export type IssuedToken = { token: string; token_id: string; participant: Participant; label: string; expires_at: string; scope: TokenScope };

/** Owner act: issue a token for one participant. The token is returned once and never stored or logged. */
export async function issueParticipantToken(pool: Pick<Pool, "query">, input: { participant: unknown; label: unknown; ttlDays?: unknown; scope?: unknown }): Promise<IssuedToken> {
  if (!isParticipant(input.participant)) throw new CouncilTokenError("invalid_participant", "the participant must be claude, grok or gpt");
  const scope = input.scope === undefined ? "council_post" : input.scope;
  if (!isScope(scope)) throw new CouncilTokenError("invalid_scope", "the scope must be council_post or x_scout");
  if (scope === "x_scout" && input.participant !== "grok") throw new CouncilTokenError("invalid_scope", "the x_scout scope is for grok only");
  const label = typeof input.label === "string" ? input.label.trim() : "";
  if (!label || label.length > 100) throw new CouncilTokenError("invalid_label", "name the token (1-100 characters), e.g. 'claude responder'");
  const ttl = input.ttlDays === undefined ? DEFAULT_TTL_DAYS : Number(input.ttlDays);
  if (!Number.isInteger(ttl) || ttl < 1 || ttl > MAX_TTL_DAYS) throw new CouncilTokenError("invalid_ttl", `the lifetime must be 1-${MAX_TTL_DAYS} days`);
  const secret = randomBytes(32).toString("base64url");
  const row = (await pool.query<{ id: string; expires_at: Date }>(
    `INSERT INTO council_participant_tokens (participant, label, secret_sha256, created_by, expires_at, scope)
     VALUES ($1, $2, $3, 'owner', now() + ($4::int * interval '1 day'), $5) RETURNING id, expires_at`,
    [input.participant, label, sha(secret), ttl, scope])).rows[0]!;
  return { token: `cpt1_${row.id.replace(/-/g, "")}_${secret}`, token_id: row.id, participant: input.participant, label, expires_at: row.expires_at.toISOString(), scope };
}

export async function revokeParticipantToken(pool: Pick<Pool, "query">, tokenId: string, reason?: string): Promise<{ revoked: boolean }> {
  if (!UUID.test(tokenId)) throw new CouncilTokenError("invalid_token_id", "the token id must be a UUID");
  const r = await pool.query(
    `INSERT INTO council_token_revocations (token_id, revoked_by, reason) SELECT id, 'owner', $2 FROM council_participant_tokens WHERE id = $1
     ON CONFLICT (token_id) DO NOTHING`, [tokenId, reason?.slice(0, 500) ?? null]);
  return { revoked: (r.rowCount ?? 0) > 0 };
}

export async function listParticipantTokens(pool: Pick<Pool, "query">): Promise<Array<Record<string, unknown>>> {
  return (await pool.query(
    `SELECT p.id AS token_id, p.participant, p.label, p.scope, p.created_at, p.expires_at, r.revoked_at, r.reason AS revoke_reason,
            CASE WHEN r.token_id IS NOT NULL THEN 'revoked' WHEN p.expires_at <= now() THEN 'expired' ELSE 'active' END AS state
       FROM council_participant_tokens p LEFT JOIN council_token_revocations r ON r.token_id = p.id ORDER BY p.created_at DESC`)).rows;
}

/** The participant a presented token stands for, or null (unknown, wrong secret, revoked or expired). */
export async function verifyParticipantToken(pool: Pick<Pool, "query">, presented: { tokenId: string; secret: string }): Promise<{ participant: Participant; tokenId: string; expiresAt: string; scope: TokenScope } | null> {
  const row = (await pool.query<{ participant: string; secret_sha256: string; expires_at: Date; live: boolean; scope: string }>(
    `SELECT p.participant, p.secret_sha256, p.expires_at, p.scope, (p.expires_at > now() AND r.token_id IS NULL) AS live
       FROM council_participant_tokens p LEFT JOIN council_token_revocations r ON r.token_id = p.id WHERE p.id = $1`, [presented.tokenId])).rows[0];
  // an unknown scope is refused, never widened to council_post
  if (!row || !secretMatches(presented.secret, row.secret_sha256) || !row.live || !isParticipant(row.participant) || !isScope(row.scope)) return null;
  return { participant: row.participant, tokenId: presented.tokenId, expiresAt: row.expires_at.toISOString(), scope: row.scope };
}
