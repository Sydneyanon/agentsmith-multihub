import { createPrivateKey, createPublicKey, sign, verify, type KeyObject } from "node:crypto";
import { z } from "zod";
import { StepError } from "../step-errors.js";
import type { ApprovedStages } from "./gate.js";

/**
 * OWNER-SIGNED research approvals (activation gate 1 of migration 0034, docs/approvals-0034-activation-gates.md).
 *
 * In production the API connects as the owner of the approval tables, so the database guards of 0034 cannot stop a compromised API from
 * writing a forged "approved" decision. The claim made here rests on a key the API never holds: the owner signs a canonical APPROVAL
 * STATEMENT with an Ed25519 private key (offline, apps/api/src/approvals/sign-main.ts), the signature is stored with the decision
 * (migration 0035), and the credential-less remote worker verifies it against the public key in ITS OWN configuration before it performs
 * any step (worker-remote.ts). The worker rebuilds the statement from the run it actually claimed (repository and commit from the claimed
 * step or the run's sealed snapshot), never from the statement the API echoes, so a signature for one repository and commit cannot be
 * replayed onto another.
 *
 * The statement (version 1) is a FIXED-ORDER JSON object, written by `canonicalApprovalStatement` field by field (never from the key order
 * of any input). Every value is first checked against a strict grammar (lower-case uuid, lower-case owner/name, 40-hex commit, booleans,
 * 64-hex scope digest, second-precision UTC times, a purpose of [a-z0-9./-]), so no value can contain a quote, a backslash or a
 * non-ASCII character and the serialisation is unambiguous:
 *   {"purpose":"agentsmith-research-approval/v1","version":1,"decision_id":"<uuid>","repository":"<owner/name>","commit":"<40 hex>",
 *    "stages":{"structural_analysis":<b>,"slither_scan":<b>,"dependencies":<b>,"apex_shadow":<b>},"scope_sha256":"<64 hex>",
 *    "issued_at":"YYYY-MM-DDTHH:MM:SSZ","expires_at":"YYYY-MM-DDTHH:MM:SSZ"}
 * The bytes signed are exactly that string in UTF-8. `purpose` separates these signatures from anything else the key might ever sign.
 */
export const APPROVAL_PURPOSE = "agentsmith-research-approval/v1";
export const APPROVAL_VERSION = 1;
/** The longest validity a worker accepts (issued_at to expires_at), whatever the signed statement says. */
export const MAX_APPROVAL_VALIDITY_MS = 31 * 86_400_000;
/** Clock skew a worker tolerates for an issued_at in its future. */
export const ISSUED_AT_SKEW_MS = 5 * 60_000;
/** R1/R2: a signature cannot be revoked before it expires and is not bound to one run, so the default validity is short (24 hours). */
export const DEFAULT_STATEMENT_TTL_MS = 86_400_000;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const REPOSITORY = /^[a-z0-9_.-]{1,100}\/[a-z0-9_.-]{1,100}$/;
const COMMIT = /^[0-9a-f]{40}$/;
const HEX64 = /^[0-9a-f]{64}$/;
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const validTime = (t: string) => TIME.test(t) && new Date(Date.parse(t)).toISOString().replace(/\.000Z$/, "Z") === t;
const SIGNATURE = /^[A-Za-z0-9+/]{86}==$/; // 64 bytes, standard base64
const RAW_KEY = /^[A-Za-z0-9+/]{43}=$/;    // 32 bytes, standard base64

export type StatementStages = Pick<ApprovedStages, "structural_analysis" | "slither_scan" | "dependencies" | "apex_shadow">;
export type ApprovalStatement = {
  purpose: string; version: number; decision_id: string; repository: string; commit: string;
  stages: StatementStages; scope_sha256: string; issued_at: string; expires_at: string;
};
export const statementSchema = z.object({
  purpose: z.string().regex(/^[a-z0-9][a-z0-9./-]{0,99}$/), version: z.number().int().min(1).max(1000),
  decision_id: z.string().regex(UUID), repository: z.string().regex(REPOSITORY), commit: z.string().regex(COMMIT),
  stages: z.object({ structural_analysis: z.boolean(), slither_scan: z.boolean(), dependencies: z.boolean(), apex_shadow: z.boolean() }).strict(),
  scope_sha256: z.string().regex(HEX64),
  issued_at: z.string().refine(validTime, "a UTC time to the second, YYYY-MM-DDTHH:MM:SSZ"), expires_at: z.string().refine(validTime, "a UTC time to the second, YYYY-MM-DDTHH:MM:SSZ"),
}).strict();

export class ApprovalStatementError extends Error {
  constructor(message: string) { super(message); this.name = "ApprovalStatementError"; }
}

/** The canonical bytes (as a string) of a statement. Throws ApprovalStatementError when any field is outside the grammar. */
export function canonicalApprovalStatement(input: ApprovalStatement): string {
  const r = statementSchema.safeParse(input);
  if (!r.success) throw new ApprovalStatementError(`not a valid approval statement (${r.error.issues[0]?.path.join(".") || "statement"}: ${r.error.issues[0]?.message ?? "invalid"})`);
  const s = r.data; const q = (v: string) => JSON.stringify(v);
  return `{"purpose":${q(s.purpose)},"version":${s.version},"decision_id":${q(s.decision_id)},"repository":${q(s.repository)},"commit":${q(s.commit)},`
    + `"stages":{"structural_analysis":${s.stages.structural_analysis},"slither_scan":${s.stages.slither_scan},"dependencies":${s.stages.dependencies},"apex_shadow":${s.stages.apex_shadow}},`
    + `"scope_sha256":${q(s.scope_sha256)},"issued_at":${q(s.issued_at)},"expires_at":${q(s.expires_at)}}`;
}

/** Parses a statement text that must ALREADY be canonical (byte for byte), of this purpose and version. */
export function parseCanonicalStatement(text: string): ApprovalStatement {
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new ApprovalStatementError("the statement is not JSON"); }
  const canonical = canonicalApprovalStatement(value as ApprovalStatement);
  if (canonical !== text) throw new ApprovalStatementError("the statement is not in canonical form (field order, spacing or encoding differs)");
  const s = value as ApprovalStatement;
  if (s.purpose !== APPROVAL_PURPOSE || s.version !== APPROVAL_VERSION) throw new ApprovalStatementError(`the statement's purpose/version is ${s.purpose}/${s.version}, not ${APPROVAL_PURPOSE}/${APPROVAL_VERSION}`);
  return s;
}

/** A UTC time to the second, as the statement writes it. */
export const statementTime = (d: Date) => d.toISOString().replace(/\.\d{3}Z$/, "Z");

// ---------------------------------------------------------------------------------------------------------------- keys
export type ApprovalPublicKey = { key: KeyObject; raw: string };
const SPKI_ED25519_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
/**
 * Weak keys. A small-order point A (order 1, 2, 4 or 8) makes [k]A vanish for many or all messages, so the signature (R = identity, s = 0)
 * verifies for them: the identity key AQAA...A= accepts it for EVERY message. These are the y-coordinates of the eight small-order points
 * (libsodium's blocklist, ge25519_has_small_order): compared with the sign bit cleared, so both x-signs are refused.
 */
const SMALL_ORDER_Y = [
  "0000000000000000000000000000000000000000000000000000000000000000", // y = 0 (order 4)
  "0100000000000000000000000000000000000000000000000000000000000000", // y = 1, the identity (order 1)
  "26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05", // order 8
  "c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a", // order 8
  "ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f", // y = p - 1 (order 2)
];
const P_MINUS_ONE_LE = Buffer.from("ecffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff7f", "hex");
/** Refuses a non-canonical encoding (y >= p = 2^255 - 19, sign bit cleared) and every small-order point (either sign). */
export function weakPublicKeyReason(raw: Buffer): string | null {
  if (raw.length !== 32) return "not 32 bytes";
  const y = Buffer.from(raw); y[31] = y[31]! & 0x7f;
  if (SMALL_ORDER_Y.includes(y.toString("hex"))) return "a small-order point (it would accept forged signatures)";
  // little-endian compare of y with p - 1: y > p - 1 means y >= p, a non-canonical encoding
  for (let i = 31; i >= 0; i--) { if (y[i]! !== P_MINUS_ONE_LE[i]!) { if (y[i]! > P_MINUS_ONE_LE[i]!) return "a non-canonical encoding (y >= p)"; break; } }
  return null;
}

/** An Ed25519 public key: the raw 32 bytes in standard base64 (what keygen prints), or a PEM SPKI block. Not a secret. */
export function parseApprovalPublicKey(text: string): ApprovalPublicKey {
  const t = text.trim();
  let key: KeyObject;
  try {
    if (t.startsWith("-----BEGIN PUBLIC KEY-----")) key = createPublicKey(t.replace(/\\n/g, "\n"));
    else {
      if (!RAW_KEY.test(t)) throw new Error("not 32 bytes of base64");
      key = createPublicKey({ key: Buffer.concat([SPKI_ED25519_PREFIX, Buffer.from(t, "base64")]), format: "der", type: "spki" });
    }
  } catch (error) { throw new ApprovalStatementError(`not an Ed25519 public key (${error instanceof Error ? error.message.slice(0, 120) : "invalid"})`); }
  if (key.asymmetricKeyType !== "ed25519") throw new ApprovalStatementError(`not an Ed25519 public key (${key.asymmetricKeyType ?? "unknown"})`);
  const raw = rawPublicKey(key);
  const weak = weakPublicKeyReason(Buffer.from(raw, "base64"));
  if (weak) throw new ApprovalStatementError(`not an acceptable Ed25519 public key: ${weak}`);
  return { key, raw };
}
export const rawPublicKey = (key: KeyObject): string => (key.export({ format: "der", type: "spki" }) as Buffer).subarray(SPKI_ED25519_PREFIX.length).toString("base64");

/** Signs the canonical statement (the operator CLI and tests; the API never holds the private key). Returns standard base64. */
export function signApprovalStatement(statement: ApprovalStatement, privateKey: KeyObject | string): string {
  const key = typeof privateKey === "string" ? createPrivateKey(privateKey) : privateKey;
  if (key.asymmetricKeyType !== "ed25519") throw new ApprovalStatementError("the private key is not an Ed25519 key");
  return sign(null, Buffer.from(canonicalApprovalStatement(statement), "utf8"), key).toString("base64");
}

/** A plain check of one signature over one statement (no policy: the API's defence-in-depth check at submission uses it). */
export function signatureMatches(statement: ApprovalStatement, signature: string, key: ApprovalPublicKey): boolean {
  if (!SIGNATURE.test(signature)) return false;
  let bytes: string;
  try { bytes = canonicalApprovalStatement(statement); } catch { return false; }
  return verify(null, Buffer.from(bytes, "utf8"), key.key, Buffer.from(signature, "base64"));
}

// ---------------------------------------------------------------------------------------------------------------- worker verification
export type SignedApprovalCode =
  | "approval_unsigned" | "approval_not_exact_commit" | "approval_statement_invalid" | "approval_signature_invalid" | "approval_unknown_key"
  | "approval_wrong_purpose" | "approval_repository_mismatch" | "approval_commit_mismatch" | "approval_expired" | "approval_not_yet_valid"
  | "approval_validity_too_long" | "approval_stage_not_approved"
  /** what the API serves for the verified target (snapshot, sources, .gitmodules, a submodule URL) does not match GitHub at the signed commit */
  | "approval_target_mismatch";
/** A refusal of the worker's signature check: permanent (StepError, not retryable); the remote runtime stops on it (exit 79). */
export class SignedApprovalRefused extends StepError {
  constructor(readonly code: SignedApprovalCode, message: string) { super(`signed approval refused (${code}): ${message}`, false); this.name = "SignedApprovalRefused"; }
}

/** What the API reports for the run (UNTRUSTED: everything here except what the signature covers is only used to explain a refusal). */
export type ReportedSignedApproval = Partial<ApprovalStatement> & { signature?: string | null; public_key?: string | null };
export type ApprovalTarget = { repository: string; commit: string };

/**
 * The worker's check. `target` is what THIS worker is about to work on (from the claimed step, or the run's sealed snapshot); the API's
 * report supplies only the decision id, stages, scope digest and validity times, all of which the signature covers. Returns the verified
 * statement, or throws SignedApprovalRefused.
 */
export function verifySignedApproval(target: ApprovalTarget, reported: ReportedSignedApproval | null | undefined, trusted: ApprovalPublicKey,
  opts: { now?: Date; stage?: keyof StatementStages | null } = {}): ApprovalStatement {
  const refuse = (code: SignedApprovalCode, message: string) => new SignedApprovalRefused(code, message);
  const r = reported ?? {};
  if (typeof r.signature !== "string" || !r.signature) throw refuse("approval_unsigned", "the run's approval carries no owner signature");
  const repository = target.repository.toLowerCase();
  if (!COMMIT.test(target.commit)) throw refuse("approval_not_exact_commit", `the run is not pinned to an exact 40-hex commit (${String(target.commit).slice(0, 60)})`);
  const statement: ApprovalStatement = {
    purpose: APPROVAL_PURPOSE, version: APPROVAL_VERSION, decision_id: String(r.decision_id ?? ""), repository, commit: target.commit,
    stages: r.stages as StatementStages, scope_sha256: String(r.scope_sha256 ?? ""), issued_at: String(r.issued_at ?? ""), expires_at: String(r.expires_at ?? ""),
  };
  let bytes: string;
  try { bytes = canonicalApprovalStatement(statement); } catch (error) { throw refuse("approval_statement_invalid", error instanceof Error ? error.message : "invalid statement"); }
  const signature = SIGNATURE.test(r.signature) ? Buffer.from(r.signature, "base64") : Buffer.alloc(0);
  const genuine = signature.length === 64 && verify(null, Buffer.from(bytes, "utf8"), trusted.key, signature);
  if (!genuine) {
    // the explanation only: whatever the API reports, the decision above was made on the worker's own target and key
    if (r.public_key && r.public_key !== trusted.raw) throw refuse("approval_unknown_key", "the signature was made with a key this worker does not trust");
    if (r.purpose !== undefined && (r.purpose !== APPROVAL_PURPOSE || r.version !== APPROVAL_VERSION)) throw refuse("approval_wrong_purpose", `the signed statement is for ${String(r.purpose)}/${String(r.version)}`);
    if (typeof r.repository === "string" && r.repository !== repository) throw refuse("approval_repository_mismatch", `the signature approves ${r.repository}, this run is for ${repository}`);
    if (typeof r.commit === "string" && r.commit !== target.commit) throw refuse("approval_commit_mismatch", `the signature approves commit ${r.commit}, this run is for ${target.commit}`);
    throw refuse("approval_signature_invalid", `the owner's signature does not verify for ${repository}@${target.commit}`);
  }
  const now = (opts.now ?? new Date()).getTime();
  const issued = Date.parse(statement.issued_at); const expires = Date.parse(statement.expires_at);
  if (expires <= now) throw refuse("approval_expired", `the signed approval expired at ${statement.expires_at}`);
  if (issued > now + ISSUED_AT_SKEW_MS) throw refuse("approval_not_yet_valid", `the signed approval is issued in the future (${statement.issued_at})`);
  if (expires - issued > MAX_APPROVAL_VALIDITY_MS || expires <= issued) throw refuse("approval_validity_too_long", `the signed approval is valid from ${statement.issued_at} to ${statement.expires_at} (at most 31 days)`);
  if (opts.stage && !statement.stages[opts.stage]) throw refuse("approval_stage_not_approved", `the signed approval does not cover the ${opts.stage} stage`);
  return statement;
}
