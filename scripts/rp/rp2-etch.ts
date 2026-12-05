/**
 * RP-2 change 5 (eval/brief/RP-2/prereg.md, "Safety-filter stops and hard-coded addresses"; RP-1 cases 22, 27, 14). DRAFT, awaiting
 * Grok review.
 *
 * `vm.etch` is not on the RP-1 cheatcode allow-list and `.code` is banned (sentinel-rp1 BANNED, R1). Exactly ONE form is accepted:
 *
 *     vm.etch(<address literal>, address(<local stub>).code);
 *
 * Every `vm.etch` occurrence in an attempt .sol file must satisfy ALL of:
 *   E1 it is a whole statement (`vm.etch(…);`), in a test file (test/), directly in the body (not in a nested block: no if, loop or
 *      unchecked around it) of the PARAMETERLESS `setUp()` of the contract that declares the proof test (proof.json `proof_test`,
 *      declared exactly once), whose header carries no modifier (only public/external/virtual/override);
 *   E1b (review, rp2-etch.ts:57–60) when the attempt holds any `vm.etch`, no attempt file names `setUp` other than in a
 *      `function setUp(` declaration: no `setUp()`, `x.setUp()`, `new X().setUp()`, `super.setUp()`, `this.setUp`, overload call or
 *      function pointer, so the etch runs only when forge runs that setUp() before the tests;
 *   E2 it has exactly two arguments; the first is a bare 40-hex-digit address literal `0x…`;
 *   E3 that literal appears, as a literal in code (not in a comment or string), in the VULNERABLE target's source;
 *   E4 the literal is not the target: the target source never casts it to one of its own contracts (`Vault(0x…)`,
 *      `Vault(payable(0x…))`), and outside the etch the attempt uses it only as `<Stub>(0x…)` / `<Stub>(payable(0x…))`;
 *   E5 the second argument is exactly `address(new <S>()).code`, or `address(<s>).code` with <s> a variable (review, rp2-etch.ts:72)
 *      declared exactly once across the attempt's .sol files with the type <S>, and assigned exactly once there, from exactly
 *      `new <S>()` (as its initializer or as `<s> = new <S>();`), never `delete`d or assigned in a tuple; <S> is a non-abstract contract
 *      declared in an attempt file outside test/ (a stub, held to RP-1's stub rules, R5) and never a target name;
 *   E6 no address is etched twice.
 * A passing etch statement is blanked (spaces, offsets kept) before the RP-1 static checks run, so `.code`, `runtimeCode` and
 * `creationCode` stay banned everywhere else and any other `vm.etch` still fails the cheatcode allow-list. Every etch is listed for
 * review (checklist item 9: a stand-in whose return values are chosen to make the impact appear is reviewed-no).
 *
 * Residual (stated for Grok): the address is compared as a literal only; an attempt that reaches the same address by arithmetic
 * (`address(uint160(…))`) is not matched by E4, but it cannot etch there (the etch needs the literal, E2) and every etch is read.
 */
import { callArgs, codeOf, declaredNames, type SourceFile } from "./sentinel-rp1.js";
import { blank, closeParen, functionSpans, innermost, prevChar, unitSpans, type FnSpan, type UnitSpan } from "./rp2-scope.js";
import type { FormResult } from "./rp2-assembly.js";

const ADDR = /^0x[0-9a-fA-F]{40}$/;
const SRC = /^address\s*\(\s*(?:new\s+([A-Za-z_]\w*)\s*\(\s*\)|([A-Za-z_]\w*))\s*\)\s*\.\s*code$/;

/** the address literals (lower-case) a source holds in code */
export const addressLiterals = (src: string) => new Set([...codeOf(src).matchAll(/\b0x[0-9a-fA-F]{40}\b/g)].map((m) => m[0].toLowerCase()));

const MODS = new Set(["public", "external", "virtual", "override"]);
const NOT_A_TYPE = new Set(["return", "delete", "emit", "new", "else", "is", "using", "import", "pragma", "revert", "require", "assert"]);

/** E5: why the stub variable `name` is not one declared once with a stub type and assigned once from `new <that type>()`; null if it is */
export function stubVariableProblem(sol: SourceFile[], name: string, stubs: string[]): string | null {
  const decls = sol.flatMap((f) => [...codeOf(f.text).matchAll(new RegExp(`\\b([A-Za-z_][\\w.]*)\\s+(?:(?:public|private|internal|immutable|constant|memory|storage|calldata|payable)\\s+)*${name}\\s*[;=,)]`, "g"))].map((m) => m[1]!).filter((t) => !NOT_A_TYPE.has(t)));
  if (decls.length !== 1) return `${name} is declared ${decls.length} times in the attempt (once required)`;
  const type = decls[0]!; if (!stubs.includes(type)) return `${name} is not a variable of a stub contract type`;
  const assigns = sol.flatMap((f) => { const c = codeOf(f.text); return [...c.matchAll(new RegExp(`(?<![.\\w])${name}\\s*=(?!=)`, "g"))].map((m) => { const end = c.indexOf(";", m.index!); return c.slice(m.index! + m[0].length, end < 0 ? c.length : end).trim(); }); });
  if (assigns.length !== 1) return `${name} is assigned ${assigns.length} times (once required, from new ${type}())`;
  if (!new RegExp(`^new\\s+${type}\\s*\\(\\s*\\)$`).test(assigns[0]!)) return `${name} is assigned from ${assigns[0]!.slice(0, 60)}, not from new ${type}()`;
  if (sol.some((f) => new RegExp(`\\bdelete\\s+${name}\\b`).test(codeOf(f.text)) || new RegExp(`\\([^()]*(?<![.\\w])${name}\\b[^()]*\\)\\s*=(?!=)`).test(codeOf(f.text)))) return `${name} is deleted or assigned in a tuple`;
  return null;
}

/** E1: the file and contract declaring the proof test (exactly one declaration across the attempt's test files), or null */
function proofUnit(sol: SourceFile[], proofTest: string | null): { path: string; unit: UnitSpan } | null {
  if (proofTest === null) return null;
  const hits = sol.filter((f) => f.path.startsWith("test/")).flatMap((f) => { const c = codeOf(f.text); const us = unitSpans(c); return functionSpans(c).filter((s: FnSpan) => s.name === proofTest).map((s) => ({ path: f.path, unit: innermost(us, s.start) })); });
  return hits.length === 1 && hits[0]!.unit ? { path: hits[0]!.path, unit: hits[0]!.unit } : null;
}

/** change 5: check every vm.etch in the attempt; return the problems, the review lines and the files with passing etches blanked */
export function etchForms(files: SourceFile[], target: { vulnerable: string; fixed: string }, proofTest: string | null = null): FormResult {
  const problems: string[] = []; const review: string[] = []; const out: SourceFile[] = [];
  const sol = files.filter((f) => f.path.endsWith(".sol"));
  const targetNames = new Set([...declaredNames(target.vulnerable), ...declaredNames(target.fixed)]);
  const targetContracts = [...new Set([...unitSpans(codeOf(target.vulnerable)), ...unitSpans(codeOf(target.fixed))].filter((u) => u.kind !== "interface").map((u) => u.name))];
  const inTarget = addressLiterals(target.vulnerable);
  const stubs = [...new Set(sol.filter((f) => !f.path.startsWith("test/")).flatMap((f) => unitSpans(codeOf(f.text)).filter((u) => u.kind === "contract").map((u) => u.name)))].filter((n) => !targetNames.has(n));
  const tcode = codeOf(target.vulnerable) + "\n" + codeOf(target.fixed);
  const etched = new Map<string, string>();
  const allowedSpans = new Map<string, Array<[number, number]>>();
  const pu = proofUnit(sol, proofTest);
  // E1b: with any vm.etch in the attempt, `setUp` may appear only as `function setUp(`
  if (sol.some((f) => /\bvm\s*\.\s*etch\b/.test(codeOf(f.text)))) for (const f of sol) {
    const code = codeOf(f.text);
    for (const m of code.matchAll(/\bsetUp\b/g)) if (!/\bfunction\s+$/.test(code.slice(Math.max(0, m.index! - 40), m.index!))) problems.push(`setUp named other than in its declaration (an explicit call or reference) at ${f.path}:${code.slice(0, m.index!).split("\n").length}`);
  }
  for (const f of sol) {
    const code = codeOf(f.text); const fns = functionSpans(code); let text = f.text; const spans: Array<[number, number]> = [];
    for (const m of code.matchAll(/\bvm\s*\.\s*etch\b/g)) {
      const at = m.index!; const where = `vm.etch at ${f.path}:${code.slice(0, at).split("\n").length}`;
      const open = code.indexOf("(", at + m[0].length);
      if (open < 0 || code.slice(at + m[0].length, open).trim() !== "") { problems.push(`${where}: not a call`); continue; }
      const close = closeParen(code, open); const semi = close < 0 ? null : /^\s*;/.exec(code.slice(close + 1));
      const pc = prevChar(code, at);
      if (!semi || pc === "" || !";{}".includes(pc)) { problems.push(`${where}: not a whole statement \`vm.etch(…);\``); continue; }
      const fn = innermost(fns, at);
      if (!f.path.startsWith("test/") || !fn || fn.name !== "setUp") { problems.push(`${where}: vm.etch outside setUp() of a test file (in ${fn ? fn.name : "no function"})`); continue; }
      if (fn.params.trim() !== "") { problems.push(`${where}: vm.etch in setUp(${fn.params.trim().slice(0, 40)}), not the parameterless setUp()`); continue; }
      if (!fn.head.split(" ").filter(Boolean).every((t) => MODS.has(t))) { problems.push(`${where}: setUp() header \`${fn.head}\` carries more than public/external/virtual/override`); continue; }
      const u = innermost(unitSpans(code), at);
      if (!pu || pu.path !== f.path || !u || u.start !== pu.unit.start) { problems.push(`${where}: vm.etch in the setUp() of ${u ? `${u.kind} ${u.name}` : "no contract"}, not of the contract declaring the proof test${pu ? ` (${pu.unit.name} in ${pu.path})` : " (none found once)"}`); continue; }
      const depth = [...code.slice(fn.open, at)].reduce((n, ch) => n + (ch === "{" ? 1 : ch === "}" ? -1 : 0), 0);
      if (depth !== 1) { problems.push(`${where}: vm.etch inside a nested block of setUp(), not directly in its body`); continue; }
      const args = callArgs(code, open);
      if (args.length !== 2) { problems.push(`${where}: ${args.length} argument(s), not 2`); continue; }
      const addr = args[0]!.trim();
      if (!ADDR.test(addr)) { problems.push(`${where}: the address is not a literal (${addr.slice(0, 60)})`); continue; }
      const lit = addr.toLowerCase();
      if (!inTarget.has(lit)) { problems.push(`${where}: ${addr} does not appear as a literal in the vulnerable target`); continue; }
      const castInTarget = targetContracts.some((n) => new RegExp(`\\b${n}\\s*\\(\\s*(?:payable\\s*\\(\\s*)?${addr}\\b`, "i").test(tcode));
      if (castInTarget) { problems.push(`${where}: ${addr} is the target itself (the target casts it to one of its own contracts)`); continue; }
      const src = SRC.exec(args[1]!.trim());
      if (!src) { problems.push(`${where}: the code is not \`address(new <Stub>()).code\` or \`address(<stub variable>).code\``); continue; }
      if (src[1] !== undefined && (targetNames.has(src[1]) || !stubs.includes(src[1]))) { problems.push(`${where}: ${src[1]} is ${targetNames.has(src[1]) ? "a target contract (an etch of the target itself)" : "not a contract declared in a stub file outside test/"}`); continue; }
      if (src[2] !== undefined) { const why = stubVariableProblem(sol, src[2], stubs); if (why) { problems.push(`${where}: ${why}`); continue; } }
      if (etched.has(lit)) { problems.push(`${where}: ${addr} is etched twice`); continue; }
      etched.set(lit, `${f.path}: setUp() vm.etch(${addr}, ${args[1]!.trim()})`);
      spans.push([at, close + 1 + semi[0].length]);
    }
    allowedSpans.set(f.path, spans);
    for (const [a, b] of spans) text = blank(text, a, b);
    out.push(text === f.text ? f : { path: f.path, text });
  }
  // E4 (attempt side): outside the etch statements an etched literal may appear only cast to a stub contract
  for (const f of sol) {
    const code = codeOf(f.text); const spans = allowedSpans.get(f.path) ?? [];
    for (const m of code.matchAll(/\b0x[0-9a-fA-F]{40}\b/g)) {
      const lit = m[0].toLowerCase(); if (!etched.has(lit) || spans.some(([a, b]) => a <= m.index! && m.index! < b)) continue;
      const before = code.slice(0, m.index!);
      const cast = /\b([A-Za-z_]\w*)\s*\(\s*(?:payable\s*\(\s*)?$/.exec(before);
      if (!cast || !stubs.includes(cast[1]!)) problems.push(`etched address ${m[0]} used other than as <Stub>(${m[0]}) in ${f.path}:${before.split("\n").length}${cast && targetNames.has(cast[1]!) ? " (cast to a target contract: an etch of the target itself)" : ""}`);
    }
  }
  review.push(...etched.values());
  return { problems, review, files: out };
}
