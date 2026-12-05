/**
 * RP-2 Sentinel: closing the cheatcode-reach bypass found in review (RP-1's BANNED list, sentinel-rp1.ts:36, is inherited unchanged and
 * stays in force; this file adds checks on top of it). DRAFT, awaiting Grok review.
 *
 * The bypass: RP-1 bans `vm.<name>` outside ALLOWED_CHEATCODES, the `Vm` type and the full cheatcode address literal, but an attempt
 * may declare its own interface and cast a COMPUTED cheatcode address to it, e.g.
 *     ICheat(address(uint160(0x7109709ecfa91a80626ff3989d68f67f00000000) + 0x5b1dd12d)).store(…)
 *     ICheat(address(uint160(uint256(keccak256(hex"6865766d20636865617420636f6465"))))).mockCall(…)
 * The address can be built by arithmetic in endless ways, so the barrier is on what the cast can CALL. Every attempt .sol file must
 * satisfy ALL of:
 *   C1 no interface or contract (abstract or not; libraries cannot be cast to an address) declares an external or public function
 *      whose NAME is a Vm cheatcode outside sentinel-rp1 ALLOWED_CHEATCODES (VM_NAMES, from the pinned forge-std Vm.sol, VM_SOL below);
 *   C2 no such function, and no public state variable's getter, has the SELECTOR of a Vm cheatcode, unless its name is that same
 *      allowed cheatcode (a getter is held to its selector only: `Store public store` has getter `store()`, no cheatcode; a brute-forced
 *      4-byte collision under another name is refused; this also stops a renamed `prank` from escaping RP-1's "prank as target" check).
 *      Selectors are computed with the canonical ABI types (structs, enums and user-defined value types declared in the attempt or
 *      target files resolved; other names are contract types, i.e. `address`). A parameter of a forge-std struct or enum type, or of a
 *      type that cannot be resolved (qualified `A.B` not declared here, function types, fixed-point), is refused: its selector cannot be
 *      computed, so it is not let through;
 *   C3 no `hex"…"` / `hex'…'` literal;
 *   C4 no number literal (underscores dropped) holding 8 consecutive hex digits of the cheatcode address 7109709e…5b1dd12d (any part of
 *      it, so a split such as `0x7109709ecfa91a80626ff3989d68f67f00000000 + 0x5b1dd12d` is refused), or the bytes of "hevm" (6865766d) or
 *      "cheat" (6368656174); no decimal literal holding 12 consecutive digits of the address's decimal value;
 *   C5 no string literal whose DECODED text (escapes \xNN, \uNNNN resolved) matches /hevm|cheat\s*code/i, and no file whose string
 *      literals joined (adjacent-literal concatenation, `string.concat`, `abi.encodePacked` of pieces) hold "hevm" or "cheatcode" once
 *      non-letters are dropped;
 *   C6 no `VmSafe` (forge-std's second cheatcode interface; RP-1 bans `Vm` only).
 * C1/C2 are the barrier; C3–C6 are defence in depth against building the address, which arithmetic can always do some other way.
 * Residual (stated for Grok): a function whose parameter is a struct imported from a file outside the attempt and the target cannot
 * exist (the project holds only those and forge-std), so C2's resolution is complete for compiling attempts, up to the canonicaliser.
 */
import { keccak256 } from "../../apps/api/src/engine/enforcement/abi.js";
import { ALLOWED_CHEATCODES, callArgs, codeOf, stripComments, stringLiterals, type SourceFile } from "./sentinel-rp1.js";
import { closeParen, innermost, unitSpans } from "./rp2-scope.js";
import { FORGE_STD_TYPES, VM_FUNCTIONS } from "./rp2-vm.js";

export { VM_SOL } from "./rp2-vm.js";
export const CHEATCODE_HEX = "7109709ecfa91a80626ff3989d68f67f5b1dd12d";
export const CHEATCODE_DEC = BigInt(`0x${CHEATCODE_HEX}`).toString();
/** every Vm / VmSafe function name outside the RP-1 allow-list */
export const VM_NAMES: ReadonlySet<string> = new Set(VM_FUNCTIONS.map((f) => f.name).filter((n) => !ALLOWED_CHEATCODES.has(n)));
/** selector → cheatcode name, every Vm / VmSafe function */
export const VM_SELECTORS: ReadonlyMap<string, string> = new Map(VM_FUNCTIONS.map((f) => [f.selector, f.name]));

const windows = (s: string, n: number) => new Set(Array.from({ length: s.length - n + 1 }, (_, i) => s.slice(i, i + n)));
const HEX_WINDOWS = windows(CHEATCODE_HEX, 8);
const DEC_WINDOWS = windows(CHEATCODE_DEC, 12);
const HEX_WORDS = ["6865766d", "6368656174"];

// ---- canonical ABI types ----
export type TypeEnv = { structs: Map<string, string[]>; enums: Set<string>; udvt: Map<string, string> };
const ELEMENTARY = /^(address|bool|string|bytes([1-9]|[12]\d|3[0-2])?|u?int(8|16|24|32|40|48|56|64|72|80|88|96|104|112|120|128|136|144|152|160|168|176|184|192|200|208|216|224|232|240|248|256)?|byte)$/;

/** the structs (member types), enums and user-defined value types declared in some sources */
export function typeEnv(sources: string[]): TypeEnv {
  const env: TypeEnv = { structs: new Map(), enums: new Set(), udvt: new Map() };
  for (const src of sources) {
    const code = codeOf(src);
    for (const m of code.matchAll(/\bstruct\s+([A-Za-z_]\w*)\s*\{([^}]*)\}/g)) env.structs.set(m[1]!, m[2]!.split(";").map((x) => x.trim()).filter(Boolean));
    for (const m of code.matchAll(/\benum\s+([A-Za-z_]\w*)\s*\{/g)) env.enums.add(m[1]!);
    for (const m of code.matchAll(/\btype\s+([A-Za-z_]\w*)\s+is\s+([A-Za-z_]\w*)\s*;/g)) env.udvt.set(m[1]!, m[2]!);
  }
  return env;
}
/** the type part of a parameter or member declaration (`uint[] calldata xs` → `uint[]`), or null */
export function typeOf(decl: string): string | null {
  const p = decl.replace(/\b(memory|calldata|storage|indexed)\b/g, " ").replace(/\baddress\s+payable\b/g, "address").replace(/\s*\[\s*/g, "[").replace(/\s*\]/g, "]").trim();
  if (p === "" || /\bfunction\b|\bmapping\b|[(),]/.test(p)) return null;
  const tokens = p.split(/\s+/);
  return tokens.length <= 2 ? tokens[0]! : null;
}
/** canonical ABI type, or null when it cannot be resolved (C2 then refuses) */
export function canonical(type: string, env: TypeEnv, seen: Set<string> = new Set()): string | null {
  const m = /^([A-Za-z_][\w.]*)((?:\[\d*\])*)$/.exec(type); if (!m) return null;
  const full = m[1]!; const dims = m[2]!; const base = full.split(".").pop()!;
  let c: string | null;
  if (full === base && ELEMENTARY.test(base)) c = base === "uint" ? "uint256" : base === "int" ? "int256" : base === "byte" ? "bytes1" : base;
  else if (env.structs.has(base)) {
    if (seen.has(base)) return null;
    const parts = env.structs.get(base)!.map((d) => { const t = typeOf(d); return t === null ? null : canonical(t, env, new Set([...seen, base])); });
    c = parts.some((x) => x === null) ? null : `(${parts.join(",")})`;
  } else if (env.enums.has(base)) c = "uint8";
  else if (env.udvt.has(base)) c = canonical(env.udvt.get(base)!, env, seen);
  else if (FORGE_STD_TYPES.has(base) || full !== base || /^u?fixed/.test(base)) c = null; // a forge-std struct/enum, an unresolved qualified name, fixed-point
  else c = "address"; // a contract or interface type
  return c === null ? null : c + dims;
}
/** `name(canonical types)` for a declared parameter list, or null */
export function canonicalSignature(name: string, params: string[], env: TypeEnv): string | null {
  const types = params.filter((p) => p.trim() !== "").map((p) => { const t = typeOf(p); return t === null ? null : canonical(t, env); });
  return types.some((t) => t === null) ? null : `${name}(${types.join(",")})`;
}
export const selector = (sig: string) => keccak256(sig).slice(0, 8);

/** the getter's parameter types of a public state variable's type text (`mapping(address => mapping(bytes32 => uint))` → 2 keys) */
function getterParams(type: string): string[] | null {
  const out: string[] = []; let t = type.trim();
  for (;;) {
    const arr = /^(.*)\[\s*\d*\s*\]$/.exec(t);
    if (arr) { out.push("uint256"); t = arr[1]!.trim(); continue; }
    const mp = /^mapping\s*\(/.exec(t);
    if (mp) {
      const open = t.indexOf("("); const close = closeParen(t, open); if (close !== t.length - 1) return null;
      const inner = t.slice(open + 1, close); const arrow = inner.indexOf("=>"); if (arrow < 0) return null;
      out.push(inner.slice(0, arrow).trim()); t = inner.slice(arrow + 2).trim(); continue;
    }
    return out;
  }
}
/** a unit body's top-level statements (outside any `{…}` block), each with its offset */
function topStatements(code: string, from: number, to: number): Array<{ text: string; at: number }> {
  const out: Array<{ text: string; at: number }> = []; let start = from; let d = 0;
  for (let i = from; i < to; i++) {
    const ch = code[i]!;
    if (ch === "{") { if (d === 0) { let k = i; let e = 0; for (; k < to; k++) { if (code[k] === "{") e++; else if (code[k] === "}" && --e === 0) break; } i = k; start = i + 1; continue; } }
    if (ch === "(") d++; else if (ch === ")") d--;
    else if (ch === ";" && d === 0) { out.push({ text: code.slice(start, i).trim(), at: start }); start = i + 1; }
  }
  return out;
}

/** C2: a declared `name` with canonical signature `sig` whose selector is a cheatcode's, other than that same allowed cheatcode */
export function selectorProblem(name: string, sig: string, selectors: ReadonlyMap<string, string> = VM_SELECTORS): string | null {
  const hit = selectors.get(selector(sig));
  return hit !== undefined && !(hit === name && ALLOWED_CHEATCODES.has(name)) ? `${sig} has the selector of the cheatcode ${hit}` : null;
}

export type CheatReach = { problems: string[] };

/** C1–C6 on the attempt's .sol files (the target's declarations resolve parameter types) */
export function cheatcodeReach(files: SourceFile[], target: { vulnerable: string; fixed: string }): CheatReach {
  const problems: string[] = [];
  const sol = files.filter((f) => f.path.endsWith(".sol"));
  const env = typeEnv([...sol.map((f) => f.text), target.vulnerable, target.fixed]);
  const line = (code: string, at: number) => code.slice(0, at).split("\n").length;
  const external = (path: string, code: string, at: number, what: string, name: string, params: string[], byName = true) => {
    const where = `${what} ${name} at ${path}:${line(code, at)}`;
    if (byName && VM_NAMES.has(name)) { problems.push(`${where}: ${name} is a Vm cheatcode name (not on the allow-list)`); return; }
    const sig = canonicalSignature(name, params, env);
    if (sig === null) { problems.push(`${where}: its selector cannot be computed (a forge-std or unresolved parameter type)`); return; }
    const why = selectorProblem(name, sig); if (why) problems.push(`${where}: ${why}`);
  };
  for (const f of sol) {
    const noComments = stripComments(f.text); const code = codeOf(f.text);
    const units = unitSpans(code).filter((u) => u.kind !== "library");
    // C1/C2 functions
    for (const m of code.matchAll(/\bfunction\s+([A-Za-z_]\w*)\s*\(/g)) {
      const u = innermost(units, m.index!); if (!u) continue;
      const open = m.index! + m[0].length - 1; const close = closeParen(code, open); if (close < 0) continue;
      let j = close + 1; while (j < code.length && code[j] !== "{" && code[j] !== ";") j++;
      if (/\b(internal|private)\b/.test(code.slice(close + 1, j))) continue;
      external(f.path, code, m.index!, `${u.kind} ${u.name} declares function`, m[1]!, callArgs(code, open));
    }
    // C1/C2 public state variables (their getters)
    for (const u of units) for (const s of topStatements(code, u.open + 1, u.close)) {
      if (/^(function|event|error|modifier|using|constructor|fallback|receive|struct|enum|type)\b/.test(s.text) || !/\bpublic\b/.test(s.text)) continue;
      const d = /^([\s\S]*?)\bpublic\b[\s\S]*?([A-Za-z_]\w*)\s*(?:=[\s\S]*)?$/.exec(s.text); if (!d) continue;
      const params = getterParams(d[1]!.trim());
      if (params === null) { problems.push(`public variable ${d[2]} in ${u.kind} ${u.name} at ${f.path}:${line(code, s.at)}: its getter's selector cannot be computed`); continue; }
      external(f.path, code, s.at, `${u.kind} ${u.name} declares public variable`, d[2]!, params, false);
    }
    // C3
    if (/\bhex\s*["']/.test(code)) problems.push(`hex"…" literal in ${f.path}`);
    // C4
    for (const m of code.matchAll(/\b0[xX]([0-9a-fA-F_]+)\b/g)) {
      const h = m[1]!.replace(/_/g, "").toLowerCase();
      if (h.length >= 8 && [...windows(h, 8)].some((w) => HEX_WINDOWS.has(w))) problems.push(`number literal holding part of the cheatcode address in ${f.path}:${line(code, m.index!)}`);
      else if (HEX_WORDS.some((w) => h.includes(w))) problems.push(`number literal holding the bytes of "hevm"/"cheat" in ${f.path}:${line(code, m.index!)}`);
    }
    for (const m of code.matchAll(/(?<![\w.])(\d[\d_]{11,})\b/g)) {
      const dgt = m[1]!.replace(/_/g, "");
      if (dgt.length >= 12 && [...windows(dgt, 12)].some((w) => DEC_WINDOWS.has(w))) problems.push(`decimal literal holding part of the cheatcode address in ${f.path}:${line(code, m.index!)}`);
    }
    // C5
    const decoded = stringLiterals(noComments).map((s) => s.replace(/\\x([0-9a-fA-F]{2})/g, (_, h: string) => String.fromCharCode(Number.parseInt(h, 16))).replace(/\\u([0-9a-fA-F]{4})/g, (_, h: string) => String.fromCharCode(Number.parseInt(h, 16))).replace(/\\(.)/g, "$1"));
    if (decoded.some((s) => /hevm|cheat\s*code/i.test(s))) problems.push(`a string literal that decodes to "hevm"/"cheat code" in ${f.path}`);
    else { const joined = decoded.join("").toLowerCase().replace(/[^a-z]/g, ""); if (joined.includes("hevm") || joined.includes("cheatcode")) problems.push(`string literals that join to "hevm"/"cheatcode" in ${f.path}`); }
    // C6
    if (/\bVmSafe\b/.test(code)) problems.push(`VmSafe (a cheatcode interface) in ${f.path}`);
  }
  return { problems };
}
