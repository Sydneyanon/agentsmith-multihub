import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createPrivateKey, createPublicKey, generateKeyPairSync, verify, type KeyObject } from "node:crypto";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { classifyStepError } from "../step-errors.js";
import { signedApprovalPolicy } from "../worker-remote.js";
import { runSignCli } from "./sign-main.js";
import {
  APPROVAL_PURPOSE, canonicalApprovalStatement, parseApprovalPublicKey, parseCanonicalStatement, rawPublicKey, signApprovalStatement, signatureMatches,
  SignedApprovalRefused, verifySignedApproval, weakPublicKeyReason, type ApprovalStatement, type ReportedSignedApproval,
} from "./signed.js";

/** Gate 1 of 0034: the canonical approval statement, the owner's offline signing tool, and the worker's verification (signed.ts). */
const A = "a".repeat(40); const B = "b".repeat(40);
const NOW = new Date("2026-12-02T10:00:00Z");
const base: ApprovalStatement = {
  purpose: APPROVAL_PURPOSE, version: 1, decision_id: "0b8e7f52-6a51-4c0e-9d3c-2f5c1a7e9b10", repository: "acme/vault", commit: A,
  stages: { structural_analysis: true, slither_scan: false, dependencies: false, apex_shadow: false }, scope_sha256: "c".repeat(64),
  issued_at: "2026-12-01T10:00:00Z", expires_at: "2026-12-08T10:00:00Z",
};
const pair = () => { const { privateKey, publicKey } = generateKeyPairSync("ed25519"); return { privateKey, raw: rawPublicKey(publicKey) }; };
const owner = pair(); const trusted = parseApprovalPublicKey(owner.raw);
const report = (s: ApprovalStatement, key: KeyObject = owner.privateKey, raw = owner.raw): ReportedSignedApproval => ({ ...s, signature: signApprovalStatement(s, key), public_key: raw });
const refusal = (f: () => unknown): string => { try { f(); return "accepted"; } catch (e) { return e instanceof SignedApprovalRefused ? e.code : `other: ${(e as Error).message}`; } };
const target = { repository: "acme/vault", commit: A };

describe("gate 1: the canonical approval statement", () => {
  it("is one fixed-order serialisation whatever the key order of the input", () => {
    const expected = `{"purpose":"agentsmith-research-approval/v1","version":1,"decision_id":"0b8e7f52-6a51-4c0e-9d3c-2f5c1a7e9b10","repository":"acme/vault","commit":"${A}",`
      + `"stages":{"structural_analysis":true,"slither_scan":false,"dependencies":false,"apex_shadow":false},"scope_sha256":"${"c".repeat(64)}","issued_at":"2026-12-01T10:00:00Z","expires_at":"2026-12-08T10:00:00Z"}`;
    expect(canonicalApprovalStatement(base)).toBe(expected);
    const shuffled = Object.fromEntries(Object.entries(base).reverse()) as ApprovalStatement;
    shuffled.stages = Object.fromEntries(Object.entries(base.stages).reverse()) as ApprovalStatement["stages"];
    expect(canonicalApprovalStatement(shuffled)).toBe(expected);
    expect(parseCanonicalStatement(expected)).toEqual(base);
  });
  it("is unambiguous: every value outside the strict grammar, any extra field and any non-canonical text is refused", () => {
    const bad: Array<Partial<Record<keyof ApprovalStatement, unknown>>> = [
      { repository: "Acme/Vault" }, { repository: "acme/vault\"," }, { repository: "acme" }, { commit: A.toUpperCase() }, { commit: "main" }, { commit: A.slice(1) },
      { decision_id: base.decision_id.toUpperCase() }, { purpose: 'x","version":2' }, { purpose: "Agentsmith" }, { version: 1.5 }, { version: "1" },
      { issued_at: "2026-12-01T10:00:00.000Z" }, { issued_at: "2026-12-01 10:00:00Z" }, { expires_at: "2026-02-30T10:00:00Z" }, { scope_sha256: "C".repeat(64) },
      { stages: { ...base.stages, slither_scan: "false" } }, { stages: { structural_analysis: true } }, { stages: { ...base.stages, extra: true } },
    ];
    for (const b of bad) expect(() => canonicalApprovalStatement({ ...base, ...b } as ApprovalStatement), JSON.stringify(b)).toThrow(/not a valid approval statement/);
    expect(() => canonicalApprovalStatement({ ...base, note: "x" } as ApprovalStatement)).toThrow();
    const text = canonicalApprovalStatement(base);
    expect(() => parseCanonicalStatement(JSON.stringify(JSON.parse(text), null, 1))).toThrow(/canonical form/);
    expect(() => parseCanonicalStatement(JSON.stringify(Object.fromEntries(Object.entries(base).reverse())))).toThrow(/canonical form/);
    expect(() => parseCanonicalStatement(canonicalApprovalStatement({ ...base, purpose: "something-else/v1" }))).toThrow(/purpose/);
    expect(() => parseCanonicalStatement(canonicalApprovalStatement({ ...base, version: 2 }))).toThrow(/purpose\/version/);
  });
  it("sign/verify round trip; a change of ANY field (or the key, or one signature bit) breaks the signature", () => {
    const sig = signApprovalStatement(base, owner.privateKey);
    expect(signatureMatches(base, sig, trusted)).toBe(true);
    const changes: Array<Partial<ApprovalStatement>> = [
      { purpose: "agentsmith-research-approval/v2" }, { version: 2 }, { decision_id: "0b8e7f52-6a51-4c0e-9d3c-2f5c1a7e9b11" }, { repository: "acme/vaults" }, { repository: "evil/vault" },
      { commit: B }, { scope_sha256: "d".repeat(64) }, { issued_at: "2026-12-01T10:00:01Z" }, { expires_at: "2026-12-09T10:00:00Z" },
      ...(Object.keys(base.stages) as Array<keyof ApprovalStatement["stages"]>).map((k) => ({ stages: { ...base.stages, [k]: !base.stages[k] } })),
    ];
    for (const c of changes) expect(signatureMatches({ ...base, ...c }, sig, trusted), JSON.stringify(c)).toBe(false);
    expect(signatureMatches(base, sig, parseApprovalPublicKey(pair().raw))).toBe(false);
    const flipped = Buffer.from(sig, "base64"); flipped[10] = flipped[10]! ^ 1;
    expect(signatureMatches(base, flipped.toString("base64"), trusted)).toBe(false);
  });
  it("keys: raw base64 and PEM SPKI are the same key; anything else is refused", () => {
    const pem = trusted.key.export({ format: "pem", type: "spki" }) as string;
    expect(parseApprovalPublicKey(pem).raw).toBe(owner.raw);
    expect(parseApprovalPublicKey(pem.replace(/\n/g, "\\n")).raw).toBe(owner.raw); // one-line env form
    const rsa = generateKeyPairSync("rsa", { modulusLength: 2048 }).publicKey.export({ format: "pem", type: "spki" }) as string;
    for (const bad of ["", "abc", owner.raw.slice(1), `${owner.raw}A`, rsa]) expect(() => parseApprovalPublicKey(bad), bad.slice(0, 20)).toThrow(/not an Ed25519 public key/);
  });
});

describe("gate 1: the worker's verification of the run's signed approval", () => {
  it("accepts the owner's signature for exactly the claimed repository and commit (repository case-insensitive)", () => {
    expect(verifySignedApproval(target, report(base), trusted, { now: NOW }).decision_id).toBe(base.decision_id);
    expect(refusal(() => verifySignedApproval({ repository: "Acme/Vault", commit: A }, report(base), trusted, { now: NOW, stage: "structural_analysis" }))).toBe("accepted");
  });
  it("refuses: no signature, another repository, another commit, a non-exact ref, an unknown key, a wrong purpose or version", () => {
    expect(refusal(() => verifySignedApproval(target, null, trusted, { now: NOW }))).toBe("approval_unsigned");
    expect(refusal(() => verifySignedApproval(target, { ...base, signature: null }, trusted, { now: NOW }))).toBe("approval_unsigned");
    // the API echoes the statement it has; the worker uses ITS target, so a signature for acme/vault@A never covers another target
    expect(refusal(() => verifySignedApproval({ repository: "evil/vault", commit: A }, report(base), trusted, { now: NOW }))).toBe("approval_repository_mismatch");
    expect(refusal(() => verifySignedApproval({ repository: "acme/vault", commit: B }, report(base), trusted, { now: NOW }))).toBe("approval_commit_mismatch");
    // ... even when the API lies about what was signed, in either direction
    expect(refusal(() => verifySignedApproval({ repository: "evil/vault", commit: B }, { ...report(base), repository: "evil/vault", commit: B }, trusted, { now: NOW }))).toBe("approval_signature_invalid");
    expect(refusal(() => verifySignedApproval({ repository: "acme/vault", commit: "main" }, report(base), trusted, { now: NOW }))).toBe("approval_not_exact_commit");
    const attacker = pair();
    expect(refusal(() => verifySignedApproval(target, report(base, attacker.privateKey, attacker.raw), trusted, { now: NOW }))).toBe("approval_unknown_key");
    expect(refusal(() => verifySignedApproval(target, { ...report(base, attacker.privateKey, attacker.raw), public_key: owner.raw }, trusted, { now: NOW }))).toBe("approval_signature_invalid");
    const otherPurpose = { ...base, purpose: "agentsmith-something-else/v1" };
    expect(refusal(() => verifySignedApproval(target, report(otherPurpose), trusted, { now: NOW }))).toBe("approval_wrong_purpose");
    expect(refusal(() => verifySignedApproval(target, report({ ...base, version: 2 }), trusted, { now: NOW }))).toBe("approval_wrong_purpose");
    // a tampered decision id, stage set or scope digest is not what the owner signed
    for (const t of [{ decision_id: "0b8e7f52-6a51-4c0e-9d3c-2f5c1a7e9b11" }, { stages: { ...base.stages, slither_scan: true } }, { scope_sha256: "d".repeat(64) }, { expires_at: "2026-12-20T10:00:00Z" }])
      expect(refusal(() => verifySignedApproval(target, { ...report(base), ...t }, trusted, { now: NOW })), JSON.stringify(t)).toBe("approval_signature_invalid");
    expect(refusal(() => verifySignedApproval(target, { ...report(base), stages: undefined } as unknown as ReportedSignedApproval, trusted, { now: NOW }))).toBe("approval_statement_invalid");
  });
  it("refuses an expired, not-yet-valid or over-long approval, and a step whose stage was not approved", () => {
    expect(refusal(() => verifySignedApproval(target, report(base), trusted, { now: new Date("2026-12-08T10:00:00Z") }))).toBe("approval_expired");
    expect(refusal(() => verifySignedApproval(target, report(base), trusted, { now: new Date("2026-12-08T09:59:59Z") }))).toBe("accepted");
    expect(refusal(() => verifySignedApproval(target, report(base), trusted, { now: new Date("2026-12-01T09:50:00Z") }))).toBe("approval_not_yet_valid");
    expect(refusal(() => verifySignedApproval(target, report({ ...base, expires_at: "2027-01-02T10:00:01Z" }), trusted, { now: NOW }))).toBe("approval_validity_too_long");
    expect(refusal(() => verifySignedApproval(target, report(base), trusted, { now: NOW, stage: "slither_scan" }))).toBe("approval_stage_not_approved");
    expect(refusal(() => verifySignedApproval(target, report({ ...base, stages: { ...base.stages, slither_scan: true } }), trusted, { now: NOW, stage: "slither_scan" }))).toBe("accepted");
  });
  it("a refusal is a permanent step failure (never retried)", () => {
    let error: unknown; try { verifySignedApproval(target, null, trusted); } catch (e) { error = e; }
    expect(classifyStepError(error)).toMatchObject({ kind: "permanent" });
  });
  it("the remote worker's policy: a configured key verifies; without one it refuses to start, and production can never opt out", () => {
    expect(signedApprovalPolicy({ WORKER_APPROVAL_PUBLIC_KEY: owner.raw, NODE_ENV: "production" })).toMatchObject({ mode: "verify", key: { raw: owner.raw } });
    expect(() => signedApprovalPolicy({ NODE_ENV: "production" })).toThrow(/WORKER_APPROVAL_PUBLIC_KEY .* is not configured/);
    expect(() => signedApprovalPolicy({ NODE_ENV: "production", WORKER_ALLOW_UNSIGNED_APPROVALS: "true" })).toThrow(/not configured/);
    expect(() => signedApprovalPolicy({})).toThrow(/not configured/);
    expect(() => signedApprovalPolicy({ NODE_ENV: "test", WORKER_ALLOW_UNSIGNED_APPROVALS: "1" })).toThrow(/not configured/);
    expect(signedApprovalPolicy({ NODE_ENV: "test", WORKER_ALLOW_UNSIGNED_APPROVALS: "true" })).toEqual({ mode: "unsigned_allowed" });
    expect(signedApprovalPolicy({ NODE_ENV: "test", WORKER_ALLOW_UNSIGNED_APPROVALS: "true", WORKER_APPROVAL_PUBLIC_KEY: owner.raw }).mode).toBe("verify"); // a key always wins
    expect(() => signedApprovalPolicy({ WORKER_APPROVAL_PUBLIC_KEY: "not-a-key" })).toThrow(/WORKER_APPROVAL_PUBLIC_KEY is not an Ed25519 public key/);
  });
});

describe("gate 1: the owner's offline signing tool (sign-main.ts)", () => {
  const dir = mkdtempSync(join(tmpdir(), "approval-keys-"));
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  const cli = (argv: string[], stdin = "") => { let out = ""; let err = ""; const code = runSignCli(argv, { stdout: (s) => { out += s; }, stderr: (s) => { err += s; }, readStdin: () => stdin }); return { code, out, err }; };

  it("keygen writes the private key to a NEW 0600 file and prints only the public key", () => {
    const file = join(dir, "owner.key");
    const r = cli(["keygen", "--private-key-out", file]);
    expect(r.code, r.err).toBe(0);
    expect(statSync(file).mode & 0o777).toBe(0o600);
    const pem = readFileSync(file, "utf8"); const priv = createPrivateKey(pem);
    const rawPriv = (priv.export({ format: "der", type: "pkcs8" }) as Buffer).subarray(-32);
    const { public_key } = JSON.parse(r.out) as { public_key: string };
    expect(Object.keys(JSON.parse(r.out))).toEqual(["public_key"]);
    expect(parseApprovalPublicKey(public_key).raw).toBe(public_key);
    for (const leak of [pem, pem.split("\n")[1]!, rawPriv.toString("base64"), rawPriv.toString("hex"), rawPriv.toString("base64url")]) { expect(r.out).not.toContain(leak); expect(r.err).not.toContain(leak); }
    // never overwrites an existing key
    const again = cli(["keygen", "--private-key-out", file]);
    expect(again.code).toBe(1); expect(again.err).toMatch(/EEXIST/); expect(readFileSync(file, "utf8")).toBe(pem);
    expect(JSON.parse(cli(["public-key", "--private-key", file]).out).public_key).toBe(public_key);
  });
  it("sign: verifies against keygen's public key, prints the approval summary, never the private key; refuses bad input", () => {
    const file = join(dir, "signer.key");
    const pub = JSON.parse(cli(["keygen", "--private-key-out", file]).out).public_key as string;
    const statement = { ...base, issued_at: "2026-12-01T10:00:00Z", expires_at: "2099-01-01T10:00:00Z" };
    const text = canonicalApprovalStatement(statement);
    writeFileSync(join(dir, "statement.json"), `${text}\n`);
    for (const r of [cli(["sign", "--private-key", file, "--statement", join(dir, "statement.json")]), cli(["sign", "--private-key", file, "--statement", "-"], text)]) {
      expect(r.code, r.err).toBe(0);
      const o = JSON.parse(r.out) as { statement: string; signature: string; public_key: string };
      const signed = parseCanonicalStatement(o.statement); // re-timed by the signer (R1/R2): everything else is the template's
      expect({ ...signed, issued_at: statement.issued_at, expires_at: statement.expires_at }).toEqual(statement); expect(o.public_key).toBe(pub);
      expect(signatureMatches(signed, o.signature, parseApprovalPublicKey(pub))).toBe(true);
      expect(r.err).toContain(`APPROVING passive research of acme/vault at commit ${A}`);
      expect(r.out + r.err).not.toContain(readFileSync(file, "utf8").split("\n")[1]!);
    }
    expect(cli(["sign", "--private-key", file, "--statement", "-"], JSON.stringify(JSON.parse(text), null, 2)).err).toMatch(/canonical form/);
    chmodSync(file, 0o644);
    const loose = cli(["sign", "--private-key", file, "--statement", "-"], text);
    expect(loose.code).toBe(1); expect(loose.err).toMatch(/readable by others/); expect(loose.out).toBe("");
    expect(cli(["frobnicate"]).code).toBe(2);
  });
  it("R1/R2/R3: signs for 24 hours by default (31 days only when asked), and says a signature is irrevocable, not run-bound, and covers all pinned submodules", () => {
    const file = join(dir, "short.key"); cli(["keygen", "--private-key-out", file]);
    const template = canonicalApprovalStatement({ ...base, issued_at: "2026-01-01T10:00:00Z", expires_at: "2026-01-31T10:00:00Z" }); // even a stale, long template
    const validity = (r: { out: string }) => { const s = parseCanonicalStatement((JSON.parse(r.out) as { statement: string }).statement); return { hours: (Date.parse(s.expires_at) - Date.parse(s.issued_at)) / 3_600_000, issuedAgoMs: Date.now() - Date.parse(s.issued_at) }; };
    const def = cli(["sign", "--private-key", file, "--statement", "-"], template);
    expect(def.code, def.err).toBe(0);
    expect(validity(def).hours).toBe(24); expect(validity(def).issuedAgoMs).toBeLessThan(5_000); expect(validity(def).issuedAgoMs).toBeGreaterThanOrEqual(0);
    expect(def.err).toMatch(/cannot be revoked before it expires/); expect(def.err).toMatch(/not bound to one run/);
    expect(def.err).not.toMatch(/dependencies stage is approved/);
    expect(validity(cli(["sign", "--private-key", file, "--statement", "-", "--valid-hours", "744"], template)).hours).toBe(744);
    for (const bad of ["745", "0", "1.5", "x"]) expect(cli(["sign", "--private-key", file, "--statement", "-", "--valid-hours", bad], template).code, bad).toBe(2);
    const deps = cli(["sign", "--private-key", file, "--statement", "-"], canonicalApprovalStatement({ ...base, stages: { ...base.stages, dependencies: true } }));
    expect(deps.err).toMatch(/dependencies stage is approved: every git submodule this commit's tree pins, and the submodules they pin in turn/);
  });
});

describe("review F4: weak Ed25519 public keys are refused", () => {
  // the identity key is the dangerous one: R = identity, s = 0 is a valid signature for every message under it (on a platform that
  // does not refuse it itself). These checks never depend on the platform: they run on every Node version (TSK, 2026-12-05).
  const identity = "01" + "00".repeat(31);
  const spki = (hex: string) => createPublicKey({ key: Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(hex, "hex")]), format: "der", type: "spki" });
  const forged = Buffer.concat([Buffer.from(identity, "hex"), Buffer.alloc(32)]);

  it("refuses every small-order point (either sign) and every non-canonical encoding, on every platform", () => {
    const small = [identity, "00".repeat(32), "26e8958fc2b227b045c3f489f2ef98f0d5dfac05d3c63339b13802886d53fc05", "c7176a703d4dd84fba3c0b760d10670f2a2053fa2c39ccc64ec7fd7792ac037a", "ec" + "ff".repeat(30) + "7f"];
    const withSign = (hex: string) => { const b = Buffer.from(hex, "hex"); b[31] = b[31]! | 0x80; return b.toString("hex"); };
    const nonCanonical = ["ed" + "ff".repeat(30) + "7f", "ee" + "ff".repeat(30) + "7f", "ff".repeat(32), "f0" + "ff".repeat(30) + "7f"];
    const weak = [...small, ...small.map(withSign), ...nonCanonical];
    expect(weak).toHaveLength(14);
    for (const hex of weak) {
      const b64 = Buffer.from(hex, "hex").toString("base64");
      expect(() => parseApprovalPublicKey(b64), hex).toThrow(/not an (acceptable )?Ed25519 public key/);
      expect(weakPublicKeyReason(Buffer.from(hex, "hex")), hex).not.toBeNull();
    }
    expect(() => parseApprovalPublicKey("AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=")).toThrow(/small-order/);
    expect(() => signedApprovalPolicy({ WORKER_APPROVAL_PUBLIC_KEY: "AQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=" })).toThrow(/WORKER_APPROVAL_PUBLIC_KEY is not an acceptable Ed25519 public key/);
    // ordinary keys are untouched
    for (let i = 0; i < 20; i++) { const k = pair(); expect(parseApprovalPublicKey(k.raw).raw).toBe(k.raw); expect(weakPublicKeyReason(Buffer.from(k.raw, "base64"))).toBeNull(); }
  });

  it("platform premise (recorded, never skipped): whether this Node's Ed25519 accepts the identity-key forgery", () => {
    // Node 22 accepts it (so the refusals above are the only defence); Node 24 refuses it itself. A major version whose behaviour is not
    // recorded here fails, so a change in the platform is seen, not assumed (CLAUDE-BRIEF N-03, eval/brief/N-03/tests.md).
    const KNOWN: Record<string, boolean> = { "22": true, "24": false };
    const major = process.versions.node.split(".")[0]!;
    const accepts = verify(null, Buffer.from("any message"), spki(identity), forged);
    console.info(`[F4 premise] node ${process.versions.node} (OpenSSL ${process.versions.openssl}): platform accepts the identity-key forgery = ${accepts}`);
    expect(major in KNOWN, `node ${major}: record whether this platform accepts the identity-key forgery (${accepts})`).toBe(true);
    expect(accepts).toBe(KNOWN[major]);
  });

  it("end to end: a forged approval under the identity key is refused by the worker, whatever the platform does", () => {
    // the attacker's key never becomes trusted: the policy refuses it at configuration time...
    expect(() => signedApprovalPolicy({ WORKER_APPROVAL_PUBLIC_KEY: Buffer.from(identity, "hex").toString("base64") })).toThrow(/not an acceptable Ed25519 public key/);
    // ...and a run that reports the forged signature with the identity key is refused against the owner's real key
    const forgedReport: ReportedSignedApproval = { ...base, signature: forged.toString("base64"), public_key: Buffer.from(identity, "hex").toString("base64") };
    expect(refusal(() => verifySignedApproval(target, forgedReport, trusted, { now: NOW }))).toBe("approval_unknown_key");
    expect(refusal(() => verifySignedApproval(target, { ...forgedReport, public_key: trusted.raw }, trusted, { now: NOW }))).toBe("approval_signature_invalid");
    expect(signatureMatches(base, forged.toString("base64"), trusted)).toBe(false);
  });
});
