/**
 * SK-signature-1 candidate (eval/brief/SK-signature-1, frozen prereg): a new engine for class signature-replay. NOT in the production
 * pipeline. Five rules, one per mechanism, each over a state-changing entry point that verifies a signature (ecrecover, ECDSA.recover,
 * tryRecover or isValidSignatureNow, in the function or an internal helper it calls):
 *
 *   M-SIG-REPLAY     no use-once marker: no nonce written, and no check-and-set of a "used" record in the function
 *   M-SIG-MALLEABLE  the use-once record is keyed by the signature bytes, and recovery is raw ecrecover with no s-range check
 *   M-SIG-DEADLINE   the signature grants a standing permission (an allowance, approval, operator or delegation write) with no expiry
 *                    check (no deadline/expiry parameter compared and no block.timestamp comparison)
 *   M-SIG-ZERO       the recovered address is compared for equality with a mutable state variable, and never checked against address(0)
 *   M-SIG-DOMAIN     the digest uses an immutable domain separator computed at deployment, and no code compares block.chainid with a
 *                    cached chain id to rebuild it
 *
 * Text and trace heuristics over the structural index. Every finding is a lead, never a verified vulnerability.
 */
import { ProgramIndex } from "../index.js";
import { Analyzer } from "../specialists.js";
import type { FunctionDef } from "../parser.js";

export const CANDIDATE_ID = "signature/1 (SK-signature-1)";
export type Mechanism = "M-SIG-REPLAY" | "M-SIG-MALLEABLE" | "M-SIG-DEADLINE" | "M-SIG-ZERO" | "M-SIG-DOMAIN";
export interface SignatureFinding { class: "signature-replay"; mechanism: Mechanism; contract: string; function: string; file: string; line: number; claim: string; detail: Record<string, string | number | boolean | null> }

const VERIFY = /\becrecover\s*\(|\.\s*(?:recover|tryRecover)\s*\(|\b(?:recover|tryRecover|isValidSignatureNow)\s*\(/;
const S_RANGE = /0x7[fF]{7}[0-9a-fA-F]*|secp256k1|\bECDSA\s*\.\s*(?:recover|tryRecover)\b|SignatureChecker/;
const PERMISSION = /allow(?:ance|ed)|approv|operator|delegat|authori[sz]ed|permitted/i;
const EXPIRY = /\b(deadline|expiry|expiration|expires\w*|validUntil|validBefore|validTo)\b|block\s*\.\s*timestamp\s*[<>]=?|[<>]=?\s*block\s*\.\s*timestamp/;

/** Function text with the bodies of the internal helpers it calls (same contract chain), to depth 3. */
function textWithHelpers(ix: ProgramIndex, lines: Map<string, string[]>, fn: FunctionDef, depth = 0, seen = new Set<string>()): string {
  const src = lines.get(fn.file); if (!src) return "";
  let t = src.slice(fn.startLine - 1, fn.endLine).join("\n");
  if (depth >= 3) return t;
  for (const m of t.matchAll(/\b([_a-zA-Z]\w*)\s*\(/g)) {
    const name = m[1]!; if (seen.has(name)) continue; seen.add(name);
    for (const h of ix.findFunctions(fn.contract, name)) if (h !== fn && h.body && /internal|private/.test(h.visibility)) t += `\n${textWithHelpers(ix, lines, h, depth + 1, seen)}`;
  }
  return t;
}

export function signatureFindings(sources: ReadonlyArray<{ path: string; text: string }>): { findings: SignatureFinding[]; problems: string[] } {
  const ix = new ProgramIndex(sources); const a = new Analyzer(ix);
  const lines = new Map(sources.map((s) => [s.path, s.text.split("\n")] as const));
  const out: SignatureFinding[] = [];
  for (const c of [...ix.contracts.values()].sort((x, y) => x.file.localeCompare(y.file) || x.name.localeCompare(y.name))) {
    if (c.kind !== "contract") continue;
    const chain = ix.linearize(c.name);
    const stateVars = chain.flatMap((k) => k.stateVars);
    const contractText = chain.map((k) => (lines.get(k.file) ?? []).slice(k.startLine - 1, k.endLine).join("\n")).join("\n");
    for (const fn of ix.deployedEntryPoints(c.name)) {
      if (/\b(view|pure)\b/.test(fn.mutability) || fn.kind === "constructor") continue;
      const text = textWithHelpers(ix, lines, fn);
      const at = text.search(VERIFY); if (at < 0) continue;
      const line = fn.startLine + text.slice(0, at).split("\n").length - 1;
      const tr = a.trace(fn).events;
      const writes = tr.filter((e) => e.k === "write") as Array<Extract<(typeof tr)[number], { k: "write" }>>;
      const guardReads = new Set(tr.flatMap((e) => (e.k === "guard" ? e.reads : [])));
      const nonce = writes.some((w) => /nonce/i.test(w.variable)) || /\bnonces?\s*\[[^\]]*\]\s*\+\+|\+\+\s*nonces?\b|_useNonce\s*\(|useNonce\s*\(/i.test(text);
      const marker = writes.filter((w) => guardReads.has(w.variable));
      const push = (mechanism: Mechanism, claim: string, detail: SignatureFinding["detail"] = {}) =>
        out.push({ class: "signature-replay", mechanism, contract: c.name, function: fn.name, file: fn.file, line, claim, detail: { candidate: CANDIDATE_ID, ...detail } });

      if (!nonce && marker.length === 0)
        push("M-SIG-REPLAY", `${c.name}.${fn.name} acts on a verified signature but consumes no nonce and records no use, so the same signature can be submitted again.`);

      const keyedBySig = /keccak256\s*\(\s*(?:abi\s*\.\s*encode(?:Packed)?\s*\(\s*)?(sig|signature|_sig|_signature)\b/.test(text)
        || marker.some((w) => !!w.key && /^(sig|signature|_sig|_signature)$/.test(w.key));
      if (marker.length && keyedBySig && /\becrecover\s*\(/.test(text) && !S_RANGE.test(text))
        push("M-SIG-MALLEABLE", `${c.name}.${fn.name} records used signatures by their bytes and recovers with raw ecrecover without an s-range check: the malleated signature (s' = n - s) recovers the same signer and is not recorded as used.`);

      const grants = writes.find((w) => PERMISSION.test(w.variable));
      if (grants && !EXPIRY.test(text))
        push("M-SIG-DEADLINE", `${c.name}.${fn.name} grants ${grants.variable} on a signature that carries no deadline: an unused signature stays valid indefinitely.`, { grants: grants.variable });

      const zeroChecked = /!=\s*address\s*\(\s*0\s*\)|address\s*\(\s*0\s*\)\s*!=|!=\s*address\s*\(\s*0x0+\s*\)/.test(text);
      if (!zeroChecked) {
        const compared = stateVars.find((v) => /address/.test(v.type) && !v.immutable && !v.constant && new RegExp(`==\\s*${v.name}\\b|\\b${v.name}\\s*==`).test(text));
        if (compared) push("M-SIG-ZERO", `${c.name}.${fn.name} accepts a signature when the recovered address equals ${compared.name}, which can be address(0), and never rejects address(0): an invalid signature recovers to address(0) and passes.`, { signer: compared.name });
      }

      const domain = stateVars.find((v) => v.immutable && /domain|separator/i.test(v.name) && new RegExp(`\\b${v.name}\\b`).test(text));
      if (domain && !/block\s*\.\s*chainid\s*==|==\s*block\s*\.\s*chainid|block\s*\.\s*chainid\s*!=|!=\s*block\s*\.\s*chainid/.test(contractText))
        push("M-SIG-DOMAIN", `${c.name}.${fn.name} uses the domain separator ${domain.name}, fixed at deployment and never rebuilt when block.chainid changes: after a chain split the same signatures are valid on both chains.`, { domain: domain.name });
    }
  }
  return { findings: out, problems: ix.problems };
}
