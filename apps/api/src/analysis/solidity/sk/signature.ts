/**
 * SK-signature-1 candidate (eval/brief/SK-signature-1, frozen prereg): a new engine for class signature-replay. NOT in the production
 * pipeline. Five rules, one per mechanism, each over a state-changing entry point that verifies a signature (a CALL to ecrecover,
 * ECDSA.recover / .tryRecover or isValidSignatureNow, in the function or an internal helper it calls). Comments and string literals
 * are blanked before any text is matched (Grok 0bd36050 #34 a).
 *
 *   M-SIG-REPLAY     no use-once marker: no nonce written or consumed (any call whose name contains "nonce", nonces.increment),
 *                    and no check-and-set of a "used" record in the function
 *   M-SIG-MALLEABLE  the use-once record is keyed by the signature bytes, and recovery is raw ecrecover with no s-range check
 *   M-SIG-DEADLINE   the signature grants a standing permission: a write to an account-keyed allowance / approval / operator /
 *                    delegate mapping, with no time bound (deadline-like name or block.timestamp comparison)
 *   M-SIG-ZERO       the value recovered by raw ecrecover (or tryRecover with its error unchecked) is compared for equality with a
 *                    mutable address state variable and never checked against address(0). OZ ECDSA.recover reverts on 0: excluded.
 *   M-SIG-DOMAIN     the digest uses an immutable that was built at deployment over block.chainid (a cached domain separator), and no
 *                    code compares block.chainid with a cached chain id to rebuild it (OZ 4.x EIP712's compare counts as the fix)
 *
 * Text and trace heuristics over the structural index. Every finding is a lead, never a verified vulnerability.
 */
import { ProgramIndex } from "../index.js";
import { Analyzer } from "../specialists.js";
import type { FunctionDef } from "../parser.js";

export const CANDIDATE_ID = "signature/1 (SK-signature-1)";
export type Mechanism = "M-SIG-REPLAY" | "M-SIG-MALLEABLE" | "M-SIG-DEADLINE" | "M-SIG-ZERO" | "M-SIG-DOMAIN";
export interface SignatureFinding { class: "signature-replay"; mechanism: Mechanism; contract: string; function: string; file: string; line: number; claim: string; detail: Record<string, string | number | boolean | null> }

/** a recovery CALL: never a declaration (`function recover(`), never the bare word. A one-argument member `.recover(x)` /
 * `.tryRecover(x)` counts only where the contract has `using ECDSA for` (the OZ `digest.recover(sig)` form); with two or more
 * arguments, or on an ECDSA / SignatureChecker receiver, it always counts (Grok 0bd36050 #38 r1). */
const VERIFY_CORE = /(?<!function\s+)\becrecover\s*\(|\b(?:ECDSA|SignatureChecker)\s*\.\s*(?:recover|tryRecover|isValidSignatureNow)\s*\(|\.\s*(?:recover|tryRecover)\s*\([^(),;]*(?:\([^()]*\)[^(),;]*)*,|\.\s*isValidSignatureNow\s*\(|(?<!function\s+)\bisValidSignatureNow\s*\(/;
const VERIFY_USING = /\.\s*(?:recover|tryRecover)\s*\(/;
const USING_ECDSA = /\busing\s+(?:ECDSA|SignatureChecker)\s+for\b/;
const S_RANGE = /0x7[fF]{7}[0-9a-fA-F]*|secp256k1|\bECDSA\s*\.\s*(?:recover|tryRecover)\b|SignatureChecker/;
const NONCE_USE = /\bnonces?\s*\[[^\]]*\]\s*\+\+|\+\+\s*nonces?\b|\b\w*[nN]once\w*\s*\(|\b_?nonces?\s*(?:\[[^\]]*\]\s*)?\.\s*increment\s*\(/;
/** account-keyed permission mappings (allowance-style) and delegate/operator assignments */
const PERMISSION = /^_?(allowances?|allowed|approvals?|approved|operators?|operatorApprovals|delegates?|delegations?|authori[sz]ed|permissions?)$/i;
const EXPIRY = /\b(deadline|expiry|expiration|expires\w*|valid(?:Until|Before|To|ity)|ttl|lifetime|timeout|endTime|notAfter)\b|block\s*\.\s*timestamp\s*[<>]=?|[<>]=?\s*block\s*\.\s*timestamp/i;
const CHAINID_COMPARE = /block\s*\.\s*chainid\s*[!=]=|[!=]=\s*block\s*\.\s*chainid/;

/** blank comments and string literals, keeping every newline so line numbers hold */
export function blankCommentsAndStrings(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'/g, (m) => m.replace(/[^\n]/g, " "));
}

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

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** ZERO: names that hold a raw-ecrecover (or unchecked tryRecover) result, and whether each is zero-checked; plus inline compares */
function zeroRisk(text: string, mutableAddr: string[]): string | null {
  const zeroCheck = (x: string) => new RegExp(`\\b${esc(x)}\\s*!=\\s*address\\s*\\(\\s*0(?:x0+)?\\s*\\)|address\\s*\\(\\s*0(?:x0+)?\\s*\\)\\s*!=\\s*${esc(x)}\\b|\\b${esc(x)}\\s*==\\s*address\\s*\\(\\s*0(?:x0+)?\\s*\\)`).test(text);
  const held = new Set<string>();
  for (const m of text.matchAll(/\b(\w+)\s*=\s*ecrecover\s*\(/g)) held.add(m[1]!);
  if (!/RecoverError\s*\.\s*NoError|\berr(?:or)?\s*[!=]=/.test(text)) for (const m of text.matchAll(/\(\s*(?:address\s+)?(\w+)\s*,[^)]*\)\s*=\s*[\w.]*tryRecover\s*\(/g)) held.add(m[1]!);
  for (const x of held) {
    if (zeroCheck(x)) continue;
    const v = mutableAddr.find((s) => new RegExp(`\\b${esc(x)}\\s*==\\s*${esc(s)}\\b|\\b${esc(s)}\\s*==\\s*${esc(x)}\\b`).test(text));
    if (v) return v;
  }
  // inline: ecrecover(...) == signer, with no address(0) check anywhere in the function
  if (!/!=\s*address\s*\(\s*0/.test(text)) for (const s of mutableAddr) if (new RegExp(`ecrecover\\s*\\([^;]*\\)\\s*==\\s*${esc(s)}\\b|\\b${esc(s)}\\s*==\\s*ecrecover\\s*\\(`).test(text)) return s;
  return null;
}

export function signatureFindings(sources: ReadonlyArray<{ path: string; text: string }>): { findings: SignatureFinding[]; problems: string[] } {
  const ix = new ProgramIndex(sources); const a = new Analyzer(ix);
  const lines = new Map(sources.map((s) => [s.path, blankCommentsAndStrings(s.text).split("\n")] as const));
  const out: SignatureFinding[] = [];
  for (const c of [...ix.contracts.values()].sort((x, y) => x.file.localeCompare(y.file) || x.name.localeCompare(y.name))) {
    if (c.kind !== "contract") continue;
    const chain = ix.linearize(c.name);
    const stateVars = chain.flatMap((k) => k.stateVars);
    const contractText = chain.map((k) => (lines.get(k.file) ?? []).slice(k.startLine - 1, k.endLine).join("\n")).join("\n");
    const usingEcdsa = USING_ECDSA.test(contractText);
    const mutableAddr = stateVars.filter((v) => /^address\b/.test(v.type) && !v.immutable && !v.constant).map((v) => v.name);
    // DOMAIN: immutables assigned at deployment from an expression (with the helpers it calls) over block.chainid
    const cachedSeparators = stateVars.filter((v) => v.immutable && /bytes32/.test(v.type)).map((v) => v.name).filter((n) => {
      const m = contractText.match(new RegExp(`\\b${esc(n)}\\s*=\\s*([^;]+);`)); if (!m) return false;
      let expr = m[1]!;
      for (const h of expr.matchAll(/\b([_a-zA-Z]\w*)\s*\(/g)) for (const f of ix.findFunctions(c.name, h[1]!)) expr += (lines.get(f.file) ?? []).slice(f.startLine - 1, f.endLine).join("\n");
      return /block\s*\.\s*chainid|\bchainid\s*\(\s*\)/.test(expr);
    });
    for (const fn of ix.deployedEntryPoints(c.name)) {
      if (/\b(view|pure)\b/.test(fn.mutability) || fn.kind === "constructor") continue;
      const text = textWithHelpers(ix, lines, fn);
      const core = text.search(VERIFY_CORE); const viaUsing = usingEcdsa ? text.search(VERIFY_USING) : -1;
      const at = core < 0 ? viaUsing : viaUsing < 0 ? core : Math.min(core, viaUsing); if (at < 0) continue;
      const line = fn.startLine + text.slice(0, at).split("\n").length - 1;
      const tr = a.trace(fn).events;
      const writes = tr.filter((e) => e.k === "write") as Array<Extract<(typeof tr)[number], { k: "write" }>>;
      const guardReads = new Set(tr.flatMap((e) => (e.k === "guard" ? e.reads : [])));
      const nonce = writes.some((w) => /nonce/i.test(w.variable)) || NONCE_USE.test(text);
      const marker = writes.filter((w) => guardReads.has(w.variable));
      const push = (mechanism: Mechanism, claim: string, detail: SignatureFinding["detail"] = {}) =>
        out.push({ class: "signature-replay", mechanism, contract: c.name, function: fn.name, file: fn.file, line, claim, detail: { candidate: CANDIDATE_ID, ...detail } });

      if (!nonce && marker.length === 0)
        push("M-SIG-REPLAY", `${c.name}.${fn.name} acts on a verified signature but consumes no nonce and records no use, so the same signature can be submitted again.`);

      const keyedBySig = /keccak256\s*\(\s*(?:abi\s*\.\s*encode(?:Packed)?\s*\(\s*)?(sig|signature|_sig|_signature)\b/.test(text)
        || marker.some((w) => !!w.key && /^(sig|signature|_sig|_signature)$/.test(w.key));
      if (marker.length && keyedBySig && /\becrecover\s*\(/.test(text) && !S_RANGE.test(text))
        push("M-SIG-MALLEABLE", `${c.name}.${fn.name} records used signatures by their bytes and recovers with raw ecrecover without an s-range check: the malleated signature (s' = n - s) recovers the same signer and is not recorded as used.`);

      const grants = writes.find((w) => w.key !== null && PERMISSION.test(w.variable));
      if (grants && !EXPIRY.test(text))
        push("M-SIG-DEADLINE", `${c.name}.${fn.name} grants ${grants.variable} on a signature that carries no deadline: an unused signature stays valid indefinitely.`, { grants: grants.variable });

      const zero = zeroRisk(text, mutableAddr);
      if (zero) push("M-SIG-ZERO", `${c.name}.${fn.name} accepts a signature when the value recovered by ecrecover equals ${zero}, which can be address(0), and never rejects address(0): an invalid signature recovers to address(0) and passes.`, { signer: zero });

      const domain = cachedSeparators.find((n) => new RegExp(`\\b${esc(n)}\\b`).test(text));
      if (domain && !CHAINID_COMPARE.test(contractText))
        push("M-SIG-DOMAIN", `${c.name}.${fn.name} uses ${domain}, built over block.chainid at deployment and never rebuilt when block.chainid changes: after a chain split the same signatures are valid on both chains.`, { domain });
    }
  }
  return { findings: out, problems: ix.problems };
}
