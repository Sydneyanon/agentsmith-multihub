/**
 * RP-2 change 3b (eval/brief/RP-2/prereg.md, "Old pragmas", optional arm; RP-1 case 6). DRAFT SPEC + STATIC CHECKER, awaiting Grok
 * review. THE 3b RUNNER IS NOT BUILT: no code here executes an old solc. Per the prereg, 3b runs only if its runner is fully specified,
 * reviewed and Sentinel-checked before launch; until a runner exists and passes review, the 3b arm DOES NOT RUN.
 *
 * SPEC (the runner this checker belongs to; not implemented)
 *   R1 Inputs: the case's vulnerable and fixed files (the fixed one read from outside the attempt folder, as in the main arm) and the
 *      attempt's .sol files. No forge, no forge-std, no ds-test. One pinned solc: the highest pinned version the target's pragma allows
 *      (no forge-std bound in this arm); none → the case is set aside under 3a, never attempted.
 *   R2 The runner compiles target + attempt files with that solc (optimizer off, no via_ir), deploys the harness contract (the one
 *      contract declaring `check()`, constructor without arguments, no value) in a fresh in-process EVM, sends ONE call to `check()`
 *      from a fixed EOA with fixed block context, and records (built, reverted, returned bool). Twice per twin from scratch.
 *   R3 Outcome: PROVEN (machine) iff both twins build, check() returns true on the vulnerable twin and false on the fixed twin with no
 *      revert, identically in both runs; a revert or a build failure on the fixed twin is not PROVEN (no differential class in 3b).
 *      Grok's impact review follows as in the main arm. Reported on its own line, never merged into the headline.
 *   R4 The runner's own sha256, its EVM and solc pins are added to pins.md before launch.
 *
 * STATIC RULES (implemented below, pure)
 *   H1 exactly one function named `check` across the attempt, declared exactly `function check() public returns (bool)`; it sits in a
 *      contract (not an interface or library); no constructor takes arguments.
 *   H2 every attempt .sol file's `pragma solidity` equals the target's (whitespace-normalised).
 *   H3 imports are only the target file and the attempt's own .sol files (resolved relative to the importing file); no forge-std,
 *      ds-test or other path.
 *   H4 no cheatcodes or test framework: no `vm`, `hevm`, `Vm`, `DSTest`, `Test` base, cheatcode address literal; no `assembly`.
 *   H5 no `.delegatecall` or `.callcode` at all (review recommendation (g)); no low-level call with data: `.call` and `.staticcall`
 *      (incl. old `.value(…)`/`.gas(…)` chains) take no argument or only `""` (`.call("")`, `.call.value(x)("")` stay allowed);
 *   H5b no `selfdestruct` or `suicide` in the harness contract (the one declaring check(): check() and every function it can reach
 *      internally), so check() cannot halt with no return value.
 *   H6 bytecode/gas-dependent forms (as RP-1 R1): no `gasleft`, `msg.gas`, `.codehash`, `.code`, `extcodesize`, `extcodehash`.
 *   H7 every `return` in check() returns an expression that is not a literal, holds no `true`/`false` token, and reads target
 *      state: it names a target-declared contract or a variable of a target-declared type.
 *   H8 no attempt file is the target or redeclares a target name (RP-1 S1/S2).
 */
import { posix } from "node:path";
import { codeOf, declaredNames, functionBody, stripComments, typedVars, type Check, type SourceFile } from "./sentinel-rp1.js";
import { functionSpans, innermost, unitSpans } from "./rp2-scope.js";

const norm = (p: string) => p.replace(/\s+/g, " ").trim();
const pragmasOf = (src: string) => [...stripComments(src).matchAll(/\bpragma\s+solidity\s+([^;]+);/g)].map((m) => norm(m[1]!));
const LITERAL = /^(true|false|-?\d[\d_]*(e\d+)?|0x[0-9a-fA-F]+|""|''|address\(0\))$/;

export type Harness3bResult = { checks: Check[]; failure: string | null; harness: string | null };

/** the 3b static rules H1–H8 on an attempt's files; pure */
export function harness3bChecks(input: { files: SourceFile[]; target: { path: string; vulnerable: string; fixed: string } }): Harness3bResult {
  const checks: Check[] = []; const add = (check: string, ok: boolean, detail: string) => { checks.push({ check, result: ok ? "pass" : "fail", detail }); return ok; };
  const done = (failure: string | null, harness: string | null = null): Harness3bResult => ({ checks, failure, harness });
  const t = input.target; const sol = input.files.filter((f) => f.path.endsWith(".sol"));
  const targetNames = [...new Set([...declaredNames(t.vulnerable), ...declaredNames(t.fixed)])];

  // H8
  const clash = sol.filter((f) => f.path === t.path || posix.basename(f.path) === posix.basename(t.path)).map((f) => f.path);
  const collide = sol.flatMap((f) => declaredNames(f.text).filter((n) => targetNames.includes(n)).map((n) => `${n} in ${f.path}`));
  if (!add("3b no target copy", !clash.length && !collide.length, [...clash.map((p) => `target copy ${p}`), ...collide.map((x) => `redeclares ${x}`)].join("; ") || "none")) return done("attempt carries or redeclares the target");

  // H1
  const decls = sol.flatMap((f) => [...codeOf(f.text).matchAll(/\bfunction\s+check\s*\(/g)].map((m) => ({ f, at: m.index! })));
  const exact = decls.filter(({ f, at }) => /^function\s+check\s*\(\s*\)\s*public\s+returns\s*\(\s*bool\s*\)\s*\{/.test(codeOf(f.text).slice(at)));
  const unit = decls.length === 1 ? innermost(unitSpans(codeOf(decls[0]!.f.text)), decls[0]!.at) : null;
  const ctorArgs = sol.flatMap((f) => [...codeOf(f.text).matchAll(/\bconstructor\s*\(([^)]*)\)/g)].filter((m) => m[1]!.trim() !== "").map(() => f.path));
  if (!add("3b check()", decls.length === 1 && exact.length === 1 && unit?.kind === "contract" && !ctorArgs.length, `${decls.length} check() declaration(s), ${exact.length} exactly \`function check() public returns (bool)\`${unit ? ` in ${unit.kind} ${unit.name}` : ""}${ctorArgs.length ? `; constructor with arguments in ${ctorArgs.join(", ")}` : ""}`)) return done("no single check() harness");
  const harness = decls[0]!.f;

  // H2
  const tp = pragmasOf(t.vulnerable).join(" && ");
  const badPragma = sol.filter((f) => pragmasOf(f.text).join(" && ") !== tp).map((f) => `${f.path} "${pragmasOf(f.text).join(" && ")}"`);
  if (!add("3b pragma", tp !== "" && !badPragma.length, badPragma.length ? `not the target's pragma "${tp}": ${badPragma.join("; ")}` : `every file at "${tp}"`)) return done("an attempt file is not at the target's pragma");

  // H3
  const own = new Set(sol.map((f) => f.path));
  const badImport = sol.flatMap((f) => [...stripComments(f.text).matchAll(/\bimport\s+(?:[^;"']*?\bfrom\s+)?["']([^"']+)["'][^;]*;/g)].map((m) => {
    const raw = m[1]!; const p = raw.startsWith(".") ? posix.normalize(posix.join(posix.dirname(f.path), raw)) : raw;
    return p === t.path || (own.has(p) && p !== f.path) ? null : `${raw} in ${f.path}`;
  }).filter((x): x is string => x !== null));
  if (!add("3b imports", !badImport.length, badImport.length ? `imports other than the target and the attempt's files: ${badImport.join("; ")}` : "only the target and the attempt's own files")) return done("forbidden import");

  // H4, H5, H6
  const problems: string[] = [];
  for (const f of sol) {
    const code = codeOf(f.text);
    for (const [re, what] of [[/\bvm\b/, "vm"], [/\bhevm\b/i, "hevm"], [/\bVm\b/, "the Vm type"], [/\bDSTest\b/, "DSTest"], [/\bis\s+(?:[^{]*,\s*)?Test\b/, "a Test base"], [/7109709ecfa91a80626ff3989d68f67f5b1dd12d/i, "the cheatcode address"], [/\bassembly\b/, "assembly"],
      [/\bgasleft\s*\(/, "gasleft()"], [/\bmsg\s*\.\s*gas\b/, "msg.gas"], [/\.\s*codehash\b/, ".codehash"], [/\.\s*code\b/, ".code"], [/\bextcode(size|hash)\b/, "extcodesize/extcodehash"]] as Array<[RegExp, string]>)
      if (re.test(code)) problems.push(`${what} in ${f.path}`);
    for (const m of code.matchAll(/\.\s*(delegatecall|callcode)\b/g)) problems.push(`.${m[1]} in ${f.path}`);
    for (const m of code.matchAll(/\.\s*(call|delegatecall|staticcall|callcode)\s*((?:\.\s*(?:value|gas)\s*\([^()]*\)\s*)*)(\{[^}]*\})?\s*\(/g)) {
      const open = m.index! + m[0].length - 1; let d = 0; let close = open; for (let i = open; i < code.length; i++) { if (code[i] === "(") d++; else if (code[i] === ")" && --d === 0) { close = i; break; } }
      const args = code.slice(open + 1, close).trim(); if (args !== "" && !/^(""|'')$/.test(args)) problems.push(`low-level .${m[1]} with data in ${f.path}`);
    }
  }
  // H5b
  const hc = codeOf(harness.text); const hu = innermost(unitSpans(hc), decls[0]!.at);
  if (hu && /\b(selfdestruct|suicide)\s*\(/.test(hc.slice(hu.open, hu.close + 1))) problems.push(`selfdestruct/suicide in the harness contract ${hu.name} (${harness.path})`);
  if (!add("3b forbidden forms", !problems.length, problems.length ? problems.slice(0, 10).join("; ") : "no cheatcode, framework, assembly, delegatecall/callcode, call with data, bytecode/gas form or harness selfdestruct")) return done("forbidden form in the 3b harness");

  // H7
  const hcode = codeOf(harness.text); const fn = functionSpans(hcode).find((s) => s.name === "check");
  const body = fn ? hcode.slice(fn.open, fn.close + 1) : functionBody(hcode, "check");
  const vars = typedVars(hcode, targetNames); const ref = new RegExp(`\\b(?:${[...vars, ...targetNames].join("|") || "$^"})\\b`);
  const rets = [...body.matchAll(/\breturn\b([^;]*);/g)].map((m) => m[1]!.trim());
  const badRet = rets.filter((e) => e === "" || LITERAL.test(e) || /\b(true|false)\b/.test(e) || !ref.test(e));
  if (!add("3b return reads target", rets.length > 0 && !badRet.length, rets.length ? (badRet.length ? `return not a non-literal read of target state: ${badRet.map((e) => e || "(empty)").join("; ")}` : `${rets.length} return(s), each reads target state`) : "check() has no return")) return done("check() does not return a read of target state");
  return done(null, harness.path);
}
