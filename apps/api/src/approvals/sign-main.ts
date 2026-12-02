import { closeSync, fchmodSync, fstatSync, openSync, readFileSync, writeSync } from "node:fs";
import { createPrivateKey, createPublicKey, generateKeyPairSync } from "node:crypto";
import { pathToFileURL } from "node:url";
import { ApprovalStatementError, parseCanonicalStatement, rawPublicKey, signApprovalStatement } from "./signed.js";

/**
 * The OWNER's offline approval-signing tool (gate 1 of 0034). It needs no network, no database and no API credential, and it is the only
 * place the private key is ever used. Commands:
 *
 *   keygen --private-key-out <file>   new Ed25519 key pair. The private key (PKCS#8 PEM) is written to a NEW file (never overwritten)
 *                                     with mode 0600 and is never printed; stdout prints {"public_key": "<base64>"}: that value goes
 *                                     into the worker's WORKER_APPROVAL_PUBLIC_KEY (and optionally the API's APPROVAL_PUBLIC_KEY).
 *   public-key --private-key <file>   prints the public key of an existing private key.
 *   sign --private-key <file> --statement <file|->
 *                                     reads ONE canonical statement (GET /v1/research/approvals/:id/statement, field `statement`),
 *                                     prints what it approves to stderr, and prints {"statement", "signature", "public_key"} to stdout:
 *                                     the body of POST /v1/research/approvals/:id/signature (plus `submitted_by`). Read the summary:
 *                                     signing approves research of exactly that repository at exactly that commit until the expiry.
 * A private key file readable by group or others is refused. Exit codes: 0 done, 2 usage, 1 refused (with a message on stderr).
 */
export type CliIo = { stdout: (s: string) => void; stderr: (s: string) => void; readStdin: () => string };

function arg(argv: string[], name: string): string | undefined {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
}
function readPrivateKey(path: string) {
  const fd = openSync(path, "r");
  try {
    const mode = fstatSync(fd).mode & 0o777;
    if (mode & 0o077) throw new ApprovalStatementError(`the private key file ${path} is readable by others (mode ${mode.toString(8)}); chmod 600 it`);
    const key = createPrivateKey(readFileSync(fd, "utf8"));
    if (key.asymmetricKeyType !== "ed25519") throw new ApprovalStatementError("the private key is not an Ed25519 key");
    return key;
  } finally { closeSync(fd); }
}

export function runSignCli(argv: string[], io: CliIo): number {
  const [command] = argv;
  try {
    if (command === "keygen") {
      const out = arg(argv, "--private-key-out");
      if (!out) { io.stderr("usage: keygen --private-key-out <file>\n"); return 2; }
      const { privateKey, publicKey } = generateKeyPairSync("ed25519");
      const fd = openSync(out, "wx", 0o600); // a new file only: an existing key is never overwritten
      try { fchmodSync(fd, 0o600); writeSync(fd, privateKey.export({ format: "pem", type: "pkcs8" }) as string); } finally { closeSync(fd); }
      io.stdout(`${JSON.stringify({ public_key: rawPublicKey(publicKey) })}\n`);
      io.stderr(`private key written to ${out} (mode 0600); keep it offline, never share it, never put it on a server\n`);
      return 0;
    }
    if (command === "public-key") {
      const path = arg(argv, "--private-key");
      if (!path) { io.stderr("usage: public-key --private-key <file>\n"); return 2; }
      io.stdout(`${JSON.stringify({ public_key: rawPublicKey(createPublicKey(readPrivateKey(path))) })}\n`);
      return 0;
    }
    if (command === "sign") {
      const path = arg(argv, "--private-key"); const from = arg(argv, "--statement");
      if (!path || !from) { io.stderr("usage: sign --private-key <file> --statement <file|->\n"); return 2; }
      const text = (from === "-" ? io.readStdin() : readFileSync(from, "utf8")).replace(/\r?\n$/, "");
      const s = parseCanonicalStatement(text);
      const key = readPrivateKey(path);
      const stages = Object.entries(s.stages).filter(([, v]) => v).map(([k]) => k).join(", ") || "none";
      io.stderr(`APPROVING passive research of ${s.repository} at commit ${s.commit}\n  decision ${s.decision_id}; stages: ${stages}; scope digest ${s.scope_sha256}\n  valid ${s.issued_at} to ${s.expires_at}\n`);
      if (Date.parse(s.expires_at) <= Date.now()) throw new ApprovalStatementError(`the statement already expired (${s.expires_at})`);
      io.stdout(`${JSON.stringify({ statement: text, signature: signApprovalStatement(s, key), public_key: rawPublicKey(createPublicKey(key)) })}\n`);
      return 0;
    }
    io.stderr("usage: keygen --private-key-out <file> | public-key --private-key <file> | sign --private-key <file> --statement <file|->\n");
    return 2;
  } catch (error) {
    const e = error as NodeJS.ErrnoException;
    io.stderr(`refused: ${error instanceof ApprovalStatementError ? error.message : e.code ? `${e.code} ${e.path ?? ""}`.trim() : "the key or statement could not be used"}\n`);
    return 1;
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  process.exitCode = runSignCli(process.argv.slice(2), { stdout: (s) => process.stdout.write(s), stderr: (s) => process.stderr.write(s), readStdin: () => readFileSync(0, "utf8") });
}
