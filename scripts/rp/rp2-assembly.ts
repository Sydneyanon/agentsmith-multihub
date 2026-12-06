/**
 * RP-2 change 2 (eval/brief/RP-2/prereg.md, "Storage stubs with assembly"; RP-1 cases 3, 29, 30). DRAFT, awaiting Grok review.
 *
 * `assembly` stays refused everywhere (sentinel-rp1 BANNED) except ONE shape: a diamond / LibStorage slot getter in a stub file.
 * Every `assembly` occurrence in an attempt .sol file must satisfy ALL of:
 *   A1 the file is a stub: not under test/;
 *   A2 the block is exactly `assembly { <ident>.slot := <NAME> }`: no dialect string or flags, no other statement, nothing else;
 *   A3 the enclosing function's whole body is that block, or (review recommendation (d), narrowly) exactly the LibDiamond pair
 *      `bytes32 <p> = <NAME>; assembly { <ident>.slot := <p> }` (two statements; <p> a local distinct from <ident> and <NAME>, given
 *      exactly <NAME>, no arithmetic, no reassignment, and A5 applies to <NAME>); its header is exactly
 *      `function <f>() (internal|private) pure returns (<StructType> storage <ident>)` (no parameters, the same <ident>);
 *      it is not setUp, a test*, a constructor, fallback, receive or modifier;
 *   A4 the enclosing contract or library does not inherit Test / DSTest (never the test contract);
 *   A5 <NAME> is declared exactly once across the attempt's .sol files, in this same file, as `bytes32 [internal|private|public]
 *      constant <NAME> = <rhs>;` with <rhs> one of `keccak256("<plain string>")`, `bytes32(uint256(keccak256("<plain string>")) - 1)`
 *      or a 32-byte hex literal `0x<64 hex>` that appears verbatim, as a literal in code, in the VULNERABLE target's source (review,
 *      rp2-assembly.ts:181: otherwise any slot, 0x00…00 included, could be named); <NAME> differs from <ident>.
 * A slot getter that passes is blanked (spaces, offsets kept) before the RP-1 static checks run, so the rest of the file is checked
 * exactly as in RP-1; every passing getter is listed for review with its constant. Anything else keeps RP-1's "inline assembly" refusal,
 * and this check fails first with the reason.
 *
 * The LibDiamond variant `bytes32 position = NAME; assembly { ds.slot := position }` is accepted in exactly the A3 pair form above.
 */
import { codeOf, stripComments, type SourceFile } from "./sentinel-rp1.js";
import { blank, functionSpans, innermost, unitSpans } from "./rp2-scope.js";

export type FormResult = { problems: string[]; review: string[]; files: SourceFile[] };

const CONST_DECL = (name: string) => new RegExp(`\\bbytes32\\s+(?:(?:internal|private|public)\\s+)?constant\\s+${name}\\s*=\\s*([^;]+);`, "g");
const RHS_OK = [/^keccak256\s*\(\s*"[^"\\]*"\s*\)$/, /^bytes32\s*\(\s*uint256\s*\(\s*keccak256\s*\(\s*"[^"\\]*"\s*\)\s*\)\s*-\s*1\s*\)$/, /^0x[0-9a-fA-F]{64}$/];
const HEX_SLOT = /^0x[0-9a-fA-F]{64}$/;
const HEAD = /^(?:(?:internal|private)\s+pure|pure\s+(?:internal|private))\s+returns\s*\(\s*[A-Za-z_][\w.]*\s+storage\s+([A-Za-z_]\w*)\s*\)$/;
const TEST_BASES = new Set(["Test", "DSTest"]);

/** change 2: check every `assembly` in the attempt; return the problems, the review lines and the files with passing getters blanked */
export function slotGetterForms(files: SourceFile[], target: { vulnerable: string }): FormResult {
  const targetCode = codeOf(target.vulnerable);
  const problems: string[] = []; const review: string[] = []; const out: SourceFile[] = [];
  const sol = files.filter((f) => f.path.endsWith(".sol"));
  // A5: how many declarations of each identifier as a typed name (state, constant, local or parameter) the attempt holds
  const declCount = (name: string) => sol.reduce((n, f) => n + [...codeOf(f.text).matchAll(new RegExp(`\\b(?:bytes\\d*|uint\\d*|int\\d*|address|bool|string)\\s+(?:(?:internal|private|public|constant|immutable|memory|storage|calldata|payable)\\s+)*${name}\\b`, "g"))].length, 0);
  for (const f of files) {
    if (!f.path.endsWith(".sol")) { out.push(f); continue; }
    const code = codeOf(f.text); const noComments = stripComments(f.text); let text = f.text;
    const fns = functionSpans(code); const units = unitSpans(code);
    for (const m of code.matchAll(/\bassembly\b/g)) {
      const at = m.index!; const where = `assembly at ${f.path}:${code.slice(0, at).split("\n").length}`;
      if (f.path.startsWith("test/")) { problems.push(`${where}: assembly in a test file (only a stub's slot getter may hold assembly)`); continue; }
      const after = /^\s*\{/.exec(code.slice(at + m[0].length));
      if (!after) { problems.push(`${where}: not \`assembly { … }\` (a dialect string or flags)`); continue; }
      const open = at + m[0].length + after[0].length - 1; const fnAt = innermost(fns, at);
      let d = 0; let close = -1; for (let i = open; i < code.length; i++) { if (code[i] === "{") d++; else if (code[i] === "}" && --d === 0) { close = i; break; } }
      if (close < 0) { problems.push(`${where}: unbalanced block`); continue; }
      const inner = /^\s*([A-Za-z_]\w*)\s*\.\s*slot\s*:=\s*([A-Za-z_]\w*)\s*$/.exec(code.slice(open + 1, close));
      if (!inner) { problems.push(`${where}: the block is not exactly \`<ident>.slot := <CONSTANT>\``); continue; }
      const [, ident, ref] = inner as unknown as [string, string, string];
      if (!fnAt) { problems.push(`${where}: assembly outside a function`); continue; }
      if (fnAt.name === "setUp" || /^test/.test(fnAt.name) || ["constructor", "fallback", "receive"].includes(fnAt.name) || fnAt.name.startsWith("modifier ")) { problems.push(`${where}: assembly in ${fnAt.name}`); continue; }
      const pre = code.slice(fnAt.open + 1, at).trim(); const pair = /^bytes32\s+([A-Za-z_]\w*)\s*=\s*([A-Za-z_]\w*)\s*;$/.exec(pre);
      if ((pre !== "" && !pair) || code.slice(close + 1, fnAt.close).trim() !== "") { problems.push(`${where}: function ${fnAt.name} holds more than the assembly block (or \`bytes32 <p> = <CONSTANT>;\` and the block)`); continue; }
      if (pair && pair[1] !== ref) { problems.push(`${where}: the block reads ${ref}, not the local ${pair[1]}`); continue; }
      if (pair && (pair[1] === ident || pair[1] === pair[2])) { problems.push(`${where}: the local ${pair[1]} shares a name with the return variable or the constant`); continue; }
      const name = pair ? pair[2]! : ref;
      const head = HEAD.exec(fnAt.head);
      if (fnAt.params.trim() !== "" || !head) { problems.push(`${where}: function ${fnAt.name} is not \`function ${fnAt.name}() internal|private pure returns (<Struct> storage <ident>)\``); continue; }
      if (head[1] !== ident) { problems.push(`${where}: the slot is assigned to ${ident}, not to the return variable ${head[1]}`); continue; }
      const unit = innermost(units, at);
      if (!unit || unit.kind === "interface" || unit.bases.some((b) => TEST_BASES.has(b))) { problems.push(`${where}: assembly in ${unit ? `${unit.kind} ${unit.name} (${unit.bases.join(", ") || "no bases"})` : "no contract or library"}`); continue; }
      if (name === ident) { problems.push(`${where}: the constant and the return variable share the name ${name}`); continue; }
      const decls = [...code.matchAll(CONST_DECL(name))];
      if (decls.length !== 1 || declCount(name) !== 1) { problems.push(`${where}: ${name} is not one \`bytes32 constant\` declared once, in this file (${decls.length} in file, ${declCount(name)} typed declaration(s) in the attempt)`); continue; }
      const rhs = noComments.slice(decls[0]!.index!, decls[0]!.index! + decls[0]![0].length).replace(/^[^=]*=\s*/, "").replace(/;\s*$/, "").trim();
      if (!RHS_OK.some((re) => re.test(rhs))) { problems.push(`${where}: ${name} = ${rhs.slice(0, 80)} is not keccak256("…"), bytes32(uint256(keccak256("…")) - 1) or a 32-byte hex literal`); continue; }
      if (HEX_SLOT.test(rhs) && !new RegExp(`(?<![\\w])${rhs}(?![\\w])`).test(targetCode)) { problems.push(`${where}: ${name} = ${rhs} is a hex slot that does not appear verbatim as a literal in the vulnerable target`); continue; }
      review.push(`${f.path}: ${unit.kind} ${unit.name}.${fnAt.name}() slot getter, ${ident}.slot := ${pair ? `${pair[1]} = ` : ""}${name} = ${rhs}`);
      text = blank(text, at, close + 1);
    }
    out.push(text === f.text ? f : { path: f.path, text });
  }
  return { problems, review, files: out };
}
