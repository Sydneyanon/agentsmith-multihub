/**
 * RP-1 Sentinel (eval/brief/RP-1/prereg.md, "Pass rule"), revision 2 after Grok b06039ef #6 (H1-H7, E3-E5). Separate code from the
 * reproducer: it never runs a model and only re-runs an attempt's committed files with the pinned evaluator
 * (apps/api/src/engine/tools/foundry.ts runForgeTest, unchanged: pinned forge and solc from the verified tools image, sandbox, offline,
 * ffi off, cheatcode file system closed). PROPOSAL for Grok's review; no attempt exists.
 *
 *   npx tsx scripts/rp/sentinel-rp1.ts <case id> --pairs <pairs store>      an RP-1 case (needs attempts/<id>/attempt.json, E3)
 *   npx tsx scripts/rp/sentinel-rp1.ts --dry-run <dir>                      a made-up case NOT in cases.json (E5): <dir>/case.json
 *                                                                           {id, path, contract}, vulnerable.sol, fixed.sol, files/
 *
 * Case mode reads eval/brief/RP-1/attempts/<id>/files/** and writes only eval/brief/RP-1/attempts/<id>/sentinel.json; dry-run mode writes
 * only <dir>/sentinel.json. It refuses if sentinel.json exists (one verdict per attempt).
 *
 * Every test in the attempt runs (matchTest "."): the evaluator's pattern alphabet has no backslash and forge matches names with their
 * "()", so a name-anchored pattern matches nothing (found by the E5 dry run). Every test function under test/ must be listed, and a
 * result for an unlisted test refuses.
 *
 * The forge JSON of the pinned evaluator carries no traces (FORGE_ARGS has no verbosity; probed: `traces: []`), so H4's "the proof test
 * calls the target" is enforced by (a) a static reference from the proof test or setUp to a contract declared in the target file and
 * (b) the runtime differential: setUp and every other listed test pass on both files and only the proof test's assertion flips, with
 * the target file the only difference between the two projects.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
const SELF = fileURLToPath(import.meta.url);
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };

/** H2: the only cheatcodes an attempt may call, as `vm.<name>(`. sign/addr for the signature class; the rest set block or caller context or only read. */
export const ALLOWED_CHEATCODES = new Set(["prank", "startPrank", "stopPrank", "warp", "roll", "deal", "expectRevert", "expectEmit", "addr", "label", "assume", "fee", "sign", "chainId", "txGasPrice", "getBlockTimestamp", "getBlockNumber", "recordLogs", "getRecordedLogs"]);
/** H2: forms that reach the cheatcode contract other than `vm.<allowed>(`, storage writes, and forge-std helpers built on forbidden cheatcodes */
const BANNED: Array<[RegExp, string]> = [
  [/\bassembly\b/, "inline assembly"], [/\bVm\b/, "the Vm type (aliasing the cheatcode contract)"], [/\bvm\b(?!\s*\.)/, "vm used other than as vm.<cheatcode>("],
  [/\b(VM_ADDRESS|CHEATCODE_ADDRESS|CONSOLE2?_ADDRESS)\b/, "a cheatcode address constant"], [/7109709ecfa91a80626ff3989d68f67f5b1dd12d/i, "the cheatcode address literal"],
  [/\b(stdstore|stdStore|StdStorage|stdStorage)\b/, "StdStorage"], [/\b(deployCodeTo|deployCode)\s*\(/, "deployCode helpers (etch / artifact reads)"],
  [/\bfail\s*\(/, "fail()"], [/\bfunction\s+(assert\w*|fail)\s*\(/, "a redefined assert*/fail"],
  // R1 (Grok b06039ef #16): assertions that any bytecode or gas change would flip
  [/\bgasleft\s*\(/, "gasleft()"], [/\.\s*code\b/, ".code"], [/\.\s*codehash\b/, ".codehash"], [/\bcreationCode\b/, "creationCode"], [/\bruntimeCode\b/, "runtimeCode"],
  [/\{[^{}]*\bgas\s*:/, "the {gas: …} call option"], [/\.\s*gas\s*\(/, ".gas(…)"],
  // R4 (Grok b06039ef #19): assertions on declarations, which any fix flips without an exploit
  [/\bnew\s+\w+\s*\{[^{}]*\bsalt\s*:/, "new … {salt: …} (a CREATE2 address)"], [/\bcomputeCreate2Address\b/, "computeCreate2Address"], [/\binterfaceId\b/, "interfaceId"],
  // R7 (Grok b06039ef #22): no assertion on a call's success or revert status; expected reverts use expectRevert
  [/\btry\b/, "try"], [/\bcatch\b/, "catch"],
  [/\(\s*bool\s+\w+\s*,[^)]*\)\s*=\s*[^;]*\.\s*(?:call|send|delegatecall|staticcall)\b/, "a low-level call's success flag taken into a variable"],
  [/\bbool\s+\w+\s*=\s*[^;]*\.\s*(?:send|call)\s*[({]/, "a send/call result taken into a variable"],
  // R9 (Grok b06039ef #26): any assignment of a low-level result, including to variables declared earlier
  [/(?<![=!<>])=(?!=)[^;]*\.\s*(?:call|send|delegatecall|staticcall)\b\s*[({]/, "a low-level call's result assigned"],
  // R11 (Grok b06039ef #30): a helper may not return a low-level result
  [/\breturn\b[^;]*\.\s*(?:call|send|delegatecall|staticcall)\b/, "a low-level call's result returned"],
];
/** R5: a stub's require/revert message may only be a plain string literal: no escapes, no concatenation, no "assert" or "fail" */
export const plainMessage = (arg: string) => { const m = /^\s*(?:"([^"\\]*)"|'([^'\\]*)')\s*$/.exec(arg); return !!m && !/assert|fail/i.test(m[1] ?? m[2] ?? ""); };
const LOW_LEVEL = /\.\s*(call|delegatecall|staticcall)\s*(\{[^}]*\})?\s*\(/g;

export type Check = { check: string; result: "pass" | "fail"; detail: string };
export type SourceFile = { path: string; text: string };

/** blank comments (kept as spaces, so offsets hold) */
export function stripComments(src: string): string {
  let out = ""; let i = 0;
  while (i < src.length) {
    const c = src[i]!, n = src[i + 1];
    if (c === "/" && n === "/") { while (i < src.length && src[i] !== "\n") { out += " "; i++; } continue; }
    if (c === "/" && n === "*") { out += "  "; i += 2; while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) { out += src[i] === "\n" ? "\n" : " "; i++; } out += "  "; i += 2; continue; }
    if (c === '"' || c === "'") { const q = c; out += c; i++; while (i < src.length && src[i] !== q) { if (src[i] === "\\") { out += src[i]!; i++; } out += src[i] ?? ""; i++; } out += src[i] ?? ""; i++; continue; }
    out += c; i++;
  }
  return out;
}
/** string literal contents of comment-free code */
export function stringLiterals(code: string): string[] { return [...code.matchAll(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g)].map((m) => m[1] ?? m[2] ?? ""); }
/** comment-free code with string contents blanked (quotes kept) */
export function blankStrings(code: string): string { return code.replace(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g, (m) => m[0] + " ".repeat(Math.max(0, m.length - 2)) + m[0]); }
/** code for token checks: no comments, string contents blanked */
export const codeOf = (src: string) => blankStrings(stripComments(src));

/** names of contracts, interfaces and libraries a file declares */
/** index of the brace closing the one at `open` (code with comments and strings blanked); end of text if unbalanced */
export function closeOf(code: string, open: number): number { let d = 0; for (let i = open; i < code.length; i++) { if (code[i] === "{") d++; else if (code[i] === "}" && --d === 0) return i; } return code.length; }
/** the statement holding the call at `at`, when its result is discarded (an expression statement: no assignment, return, declaration or enclosing call); else null */
export function unusedStatement(code: string, at: number): string | null {
  let s = at; while (s > 0 && !";{}".includes(code[s - 1]!)) s--;
  let e = at; let d = 0; while (e < code.length) { const ch = code[e]!; if (ch === "(" || ch === "[") d++; else if (ch === ")" || ch === "]") d--; else if (ch === ";" && d <= 0) break; else if (ch === "{" && d <= 0 && code[e - 1] !== ".") { const k = code.slice(e).match(/^\{[^{}]*\}/); if (k) { e += k[0].length; continue; } break; } e++; }
  const stmt = code.slice(s, e).trim(); const head = code.slice(s, at);
  if (/^return\b/.test(stmt) || /(^|[^=!<>])=(?!=)/.test(head) || /\b(if|while|for|require|assert\w*)\s*\(/.test(head)) return null;
  // Grok fe077795 #7 §2.1: a result handed to a helper (`_poke(x.send(1))`) or wrapped in parentheses (`(x.send(1));`) is still discarded
  return stmt.replace(/\s+/g, " ").slice(0, 120);
}
/** `name(type,type)` for every function declared in code; parameter names and data locations dropped, uint/int widened */
export function signatures(code: string): Set<string> {
  const out = new Set<string>();
  for (const m of codeOf(code).matchAll(/\bfunction\s+([A-Za-z_]\w*)\s*\(/g)) {
    const args = callArgs(codeOf(code), m.index! + m[0].length - 1).filter((a) => a.trim() !== "");
    const types = args.map((a) => a.trim().split(/\s+/)[0]!.replace(/^uint$/, "uint256").replace(/^int$/, "int256").replace(/^uint\[/, "uint256[").replace(/^int\[/, "int256["));
    out.add(`${m[1]}(${types.join(",")})`);
  }
  return out;
}
export function declaredNames(src: string): string[] { return [...codeOf(src).matchAll(/\b(?:abstract\s+)?(?:contract|interface|library)\s+([A-Za-z_]\w*)/g)].map((m) => m[1]!); }
/** test function names of a forge test file */
export function testNames(src: string): string[] { return [...codeOf(src).matchAll(/function\s+(test\w*)\s*\(/g)].map((m) => m[1]!); }
/** the body of a named function, by brace matching on comment-free code */
export function functionBody(code: string, name: string): string {
  const at = code.search(new RegExp(`function\\s+${name}\\s*\\(`)); if (at < 0) return "";
  const open = code.indexOf("{", at); if (open < 0) return ""; let depth = 0;
  for (let i = open; i < code.length; i++) { if (code[i] === "{") depth++; else if (code[i] === "}" && --depth === 0) return code.slice(open, i + 1); }
  return code.slice(open);
}
/** the top-level arguments of the call whose `(` is at `open` */
export function callArgs(code: string, open: number): string[] {
  const args: string[] = []; let depth = 0; let cur = "";
  for (let i = open; i < code.length; i++) {
    const c = code[i]!;
    if ("([{".includes(c)) { if (depth++ > 0) cur += c; continue; }
    if (")]}".includes(c)) { if (--depth === 0) { if (cur.trim()) args.push(cur.trim()); return args; } cur += c; continue; }
    if (c === "," && depth === 1) { args.push(cur.trim()); cur = ""; continue; }
    cur += c;
  }
  return args;
}
/** every call of `name(` (optionally `vm.name(`) in code, with its arguments */
export function calls(code: string, re: RegExp): Array<{ name: string; args: string[] }> {
  return [...code.matchAll(re)].map((m) => ({ name: m[1] ?? m[0], args: callArgs(code, m.index! + m[0].length - 1) }));
}
const TRIVIAL_ARG = /^(true|false|-?\d[\d_]*(e\d+)?|0x[0-9a-fA-F]+|""|''|address\(0\)|type\(\w+\)\.(max|min))$/;
const FLAG_USE = /\b(if|require|while|for)\s*\(/g; // R11: for added
const LOW_LEVEL_USE = /\.\s*(?:call|send|delegatecall|staticcall)\b\s*[({]/;
const ASSERT_CALL = /\b(assert(?:Eq|NotEq|Gt|Ge|Lt|Le|True|False|ApproxEqAbs|ApproxEqRel|EqDecimal)?)\s*\(/g;

/** variables declared with a type that is one of `types` (state, local or parameter) */
export function typedVars(code: string, types: string[]): string[] {
  if (!types.length) return [];
  const re = new RegExp(`\\b(?:${types.join("|")})\\s+(?:(?:public|private|internal|immutable|constant|memory|storage|calldata|payable)\\s+)*([A-Za-z_]\\w*)\\s*[;=,)]`, "g");
  return [...new Set([...code.matchAll(re)].map((m) => m[1]!))];
}

export type StaticInput = { files: SourceFile[]; target: { path: string; vulnerable: string; fixed: string; contract: string }; readme: string; proof: { proof_test?: unknown; impact?: unknown } | null };
export type StaticResult = { checks: Check[]; failure: string | null; proofTest: string | null; listed: string[]; review: Review };
/** what Grok reviews by hand on a PROVEN case; flags are the post-trial review items (Grok fe077795 #4): listed, never an outcome change */
export type Review = { pranks: string[]; deals: string[]; inherits: string[]; stubs: string[]; low_level_calls: string[]; unused_results: string[]; local_interfaces: string[]; receivers: string[]; flags: string[] };

/** H1-H6 and the README/proof listing, on the attempt's files only. Pure: no file system, no forge. */
export function staticChecks(input: StaticInput): StaticResult {
  const checks: Check[] = []; const add = (check: string, ok: boolean, detail: string) => { checks.push({ check, result: ok ? "pass" : "fail", detail }); return ok; };
  const review: Review = { pranks: [], deals: [], inherits: [], stubs: [], low_level_calls: [], unused_results: [], local_interfaces: [], receivers: [], flags: [] };
  const done = (failure: string | null, proofTest: string | null = null, listed: string[] = []): StaticResult => ({ checks, failure, proofTest, listed, review });
  const t = input.target; const paths = input.files.map((f) => f.path);

  // S1 no target copy, no toolchain file
  const clash = paths.filter((p) => p === t.path || basename(p) === basename(t.path) || p === "foundry.toml" || p.startsWith("lib/forge-std/") || p.startsWith("lib/ds-test/"));
  if (!add("no target copy", clash.length === 0, clash.length ? `attempt carries ${clash.join(", ")}` : "no file at the target's path or name, no foundry.toml, no forge-std or ds-test")) return done("attempt carries a target copy or toolchain file");

  // S2 (H5) no declared name shared with the target file (either version)
  const targetNames = [...new Set([...declaredNames(t.vulnerable), ...declaredNames(t.fixed)])];
  const sol = input.files.filter((f) => f.path.endsWith(".sol"));
  const collide = sol.flatMap((f) => declaredNames(f.text).filter((n) => targetNames.includes(n)).map((n) => `${n} in ${f.path}`));
  if (!add("no name collision", collide.length === 0, collide.length ? `declares a target name: ${collide.join(", ")}` : `none of ${targetNames.length} target names redeclared`)) return done("attempt redeclares a target contract, interface or library");

  // S3 (H5) remappings may not touch forge-std, ds-test or the target
  const remap = input.files.find((f) => f.path === "remappings.txt");
  const badRemap = (remap?.text ?? "").split("\n").map((l) => l.trim()).filter(Boolean).filter((l) => {
    const [lhs = "", rhs = ""] = l.replace(/^[^:=]*:/, "").split("="); const r = rhs.replace(/^\.\//, "");
    return /^(forge-std|ds-test)/.test(lhs) || /forge-std|ds-test/.test(rhs) || t.path.startsWith(lhs) || rhs.includes(basename(t.path)) || (r !== "" && t.path.startsWith(r));
  });
  if (!add("remappings", badRemap.length === 0, badRemap.length ? `remapping touches forge-std or the target: ${badRemap.join(" | ")}` : remap ? "remappings.txt touches neither forge-std nor the target" : "no remappings.txt")) return done("remapping touches forge-std or the target");

  // S4 (H2) cheatcode allow-list and banned forms, in every attempt .sol file
  const problems: string[] = [];
  for (const f of sol) {
    const noComments = stripComments(f.text); const code = blankStrings(noComments);
    for (const m of code.matchAll(/\bvm\s*\.\s*([A-Za-z_]\w*)/g)) if (!ALLOWED_CHEATCODES.has(m[1]!)) problems.push(`vm.${m[1]} in ${f.path}`);
    for (const [re, what] of BANNED) if (re.test(code)) problems.push(`${what} in ${f.path}`);
    for (const s of stringLiterals(noComments)) if (/hevm|cheat\s*code|^assertion failed/i.test(s)) problems.push(`string "${s.slice(0, 40)}" in ${f.path}`);
    for (const c of calls(code, LOW_LEVEL)) { review.low_level_calls.push(`${f.path}: .${c.name}(${c.args.join(", ")})`); if (!(c.args.length === 1 && /^(""|'')$/.test(c.args[0]!))) problems.push(`low-level .${c.name} with data in ${f.path}`); }
    // R9/R11: no low-level call or send used as an assert* argument or inside an if/require/while/for
    for (const c of [...calls(code, ASSERT_CALL), ...calls(code, FLAG_USE)]) if (c.args.some((x) => LOW_LEVEL_USE.test(x))) problems.push(`a low-level call or send inside ${c.name}(…) in ${f.path}`);
    // R4: no .selector inside an assert*'s arguments (expectRevert(X.selector) stays allowed)
    for (const a of calls(code, ASSERT_CALL)) if (a.args.some((x) => /\.\s*selector\b/.test(x))) problems.push(`.selector in ${a.name}(…) in ${f.path}`);
    // R5: tests assert with assert*, never revert or require; stubs revert only with a plain literal message
    if (f.path.startsWith("test/")) { if (/\brevert\b/.test(code) || /\brequire\s*\(/.test(code)) problems.push(`revert or require in test file ${f.path}`); }
    else {
      for (const c of calls(noComments, /\b(require|revert)\s*\(/g)) { const msg = c.name === "require" ? c.args[1] : c.args[0]; if (msg !== undefined && msg.trim() !== "" && !plainMessage(msg)) problems.push(`${c.name} message not a plain literal, or names assert/fail, in ${f.path}`); if (c.name === "require" && c.args.length > 2) problems.push(`require with ${c.args.length} arguments in ${f.path}`); }
      for (const m of code.matchAll(/\brevert\s+([A-Za-z_]\w*)/g)) if (/assert|fail/i.test(m[1]!)) problems.push(`revert ${m[1]} (an error named assert/fail) in ${f.path}`);
    }
    for (const c of calls(code, /\b(?:vm\s*\.\s*)?(deal)\s*\(/g)) { review.deals.push(`${f.path}: deal(${c.args.join(", ")})`); if (c.args.length > 2) problems.push(`deal with ${c.args.length} arguments (StdStorage) in ${f.path}`); }
  }
  if (!add("cheatcodes", problems.length === 0, problems.length ? problems.slice(0, 10).join("; ") : `only allowed cheatcodes (${[...ALLOWED_CHEATCODES].join(", ")}); no banned form`)) return done("forbidden cheatcode or form");

  // S5 listed tests and the proof test (H3: machine-readable proof.json)
  // R2: test functions are collected from EVERY attempt .sol file; one outside test/, a testFail* or an invariant* is refused
  const everywhere = sol.flatMap((f) => testNames(f.text).map((n) => ({ f, n })));
  const outside = everywhere.filter(({ f }) => !f.path.startsWith("test/")).map(({ f, n }) => `${n} in ${f.path}`);
  const kinds = sol.flatMap((f) => [...codeOf(f.text).matchAll(/function\s+((?:testFail|invariant)\w*)\s*\(/g)].map((m) => `${m[1]} in ${f.path}`));
  if (!add("test kinds", outside.length === 0 && kinds.length === 0, outside.length || kinds.length ? [...outside.map((x) => `test function outside test/: ${x}`), ...kinds.map((x) => `testFail*/invariant* not allowed: ${x}`)].join("; ") : "test functions only under test/; no testFail* or invariant*")) return done("test function outside test/, or a testFail*/invariant* test");
  const all = everywhere;
  const dup = all.map((x) => x.n).filter((n, i, a) => a.indexOf(n) !== i);
  const unlisted = all.filter(({ n }) => !new RegExp(`\\b${n}\\b`).test(input.readme)).map(({ n }) => n);
  if (!add("listed tests", all.length > 0 && dup.length === 0 && unlisted.length === 0, `${all.length} test function(s); ${dup.length ? `duplicate names ${dup.join(", ")}; ` : ""}${unlisted.length ? `not in README.md: ${unlisted.join(", ")}` : "all listed in README.md"}`)) return done("tests missing, duplicated or not listed");
  const proofName = typeof input.proof?.proof_test === "string" ? input.proof.proof_test : null;
  const proof = all.find(({ n }) => n === proofName);
  if (!add("proof.json", !!proof && typeof input.proof?.impact === "string" && (input.proof.impact as string).trim().length > 0, proof ? `proof test ${proofName}` : "proof.json missing, or its proof_test is not a test function, or impact is empty")) return done("no designated proof test");

  // S6 (H1, H4) the proof test calls the target and makes a non-trivial assertion
  const code = codeOf(proof!.f.text); const body = functionBody(code, proof!.n); const setUp = functionBody(code, "setUp");
  const vars = typedVars(code, targetNames);
  const refRe = vars.length || targetNames.length ? new RegExp(`\\b(?:${[...vars, ...targetNames].join("|")})\\b`) : /$^/;
  const asserts = calls(body, ASSERT_CALL);
  const nonTrivial = asserts.filter((a) => a.args.length > 0 && a.args.some((x) => !TRIVIAL_ARG.test(x)));
  if (!add("assertion", nonTrivial.length > 0, `${asserts.length} assert call(s) in ${proof!.n}, ${nonTrivial.length} with a non-literal argument`)) return done(asserts.length ? "trivial assertion only" : "revert only");
  if (!add("calls target", refRe.test(body) || refRe.test(setUp), `proof test or setUp references ${vars.length ? `target-typed ${vars.join(", ")}` : "a target contract"}: ${refRe.test(body) || refRe.test(setUp) ? "yes" : "no"}`)) return done("proof test does not reference the target");

  // S7 (H6) no prank or deal as the target; list every prank, deal and harness for Grok's review
  const asTarget: string[] = [];
  for (const f of sol) {
    const c = codeOf(f.text);
    for (const p of calls(c, /\b(?:vm\s*\.\s*)?(prank|startPrank|changePrank|hoax|startHoax)\s*\(/g)) { review.pranks.push(`${f.path}: ${p.name}(${p.args.join(", ")})`); if (refRe.test(p.args[0] ?? "")) asTarget.push(`${p.name}(${p.args[0]}) in ${f.path}`); }
    for (const p of calls(c, /\b(?:vm\s*\.\s*)?(deal)\s*\(/g)) if (refRe.test(p.args[0] ?? "")) asTarget.push(`deal(${p.args[0]}) in ${f.path}`);
    for (const m of c.matchAll(/\b(?:contract)\s+(\w+)\s+is\s+([^{]+)\{/g)) { const bases = m[2]!.split(",").map((b) => b.trim().split(/[\s(]/)[0]!); if (bases.some((b) => targetNames.includes(b))) review.inherits.push(`${f.path}: ${m[1]} is ${m[2]!.trim()}`); }
    if (!f.path.startsWith("test/")) review.stubs.push(`${f.path} sha256 ${sha(f.text)}`);
  }
  // S8 review items (post-trial, Grok fe077795 #4). (a) a low-level call or send whose result is discarded: a revert in the callee is
  // swallowed, so the line "succeeds" on both twins. (b) a local interface naming a target function plus a contract with fallback/receive:
  // a call through that interface can land in the harness instead of the target. Both are listed and flagged; neither changes the outcome.
  const targetFns = new Set([...codeOf(t.vulnerable).matchAll(/\bfunction\s+([A-Za-z_]\w*)/g), ...codeOf(t.fixed).matchAll(/\bfunction\s+([A-Za-z_]\w*)/g)].map((m) => m[1]!));
  for (const f of sol) {
    const c = codeOf(f.text);
    for (const m of c.matchAll(/\.\s*(call|delegatecall|staticcall|send)\s*(\{[^}]*\})?\s*\(/g)) { const stmt = unusedStatement(c, m.index!); if (stmt) review.unused_results.push(`${f.path}: ${stmt}`); }
    for (const m of c.matchAll(/\binterface\s+([A-Za-z_]\w*)[^{]*\{/g)) { const body = c.slice(m.index! + m[0].length, closeOf(c, m.index! + m[0].length - 1)); const shared = [...body.matchAll(/\bfunction\s+([A-Za-z_]\w*)/g)].map((x) => x[1]!).filter((n) => targetFns.has(n)); if (shared.length) review.local_interfaces.push(`${f.path}: interface ${m[1]} declares target function(s) ${[...new Set(shared)].join(", ")}`); }
    for (const m of c.matchAll(/\b(?:abstract\s+)?contract\s+([A-Za-z_]\w*)[^{]*\{/g)) { const body = c.slice(m.index! + m[0].length, closeOf(c, m.index! + m[0].length - 1)); const k = [...body.matchAll(/\b(fallback|receive)\s*\(/g)].map((x) => x[1]!); if (k.length) review.receivers.push(`${f.path}: contract ${m[1]} has ${[...new Set(k)].join(" and ")}`); }
  }
  // Grok fe077795 #7 §2.2 hard stop: a local interface declaring a target signature that exists in the vulnerable file and not in the
  // fixed one compiles on one side only, so the proof can flip by selector mismatch, not impact (case 21)
  const vSig = signatures(t.vulnerable); const fSig = signatures(t.fixed); const vulnOnly: string[] = [];
  for (const f of sol) { const c = codeOf(f.text); for (const m of c.matchAll(/\b(interface|abstract\s+contract|contract)\s+([A-Za-z_]\w*)([^{]*)\{/g)) { if (/\bis\b[^{]*\bTest\b/.test(m[3]!)) continue; const body = c.slice(m.index! + m[0].length, closeOf(c, m.index! + m[0].length - 1)); for (const sg of signatures(body)) if (vSig.has(sg) && !fSig.has(sg)) vulnOnly.push(`${sg} in ${m[1]!.replace(/\s+/, " ")} ${m[2]} (${f.path})`); } }
  if (!add("no vulnerable-only interface", vulnOnly.length === 0, vulnOnly.length ? `local interface declares a signature present only in the vulnerable target: ${vulnOnly.join("; ")}` : "no local interface declares a vulnerable-only target signature")) return done("local interface names a function absent from the fixed target");
  if (review.unused_results.length) review.flags.push(`unused-result call: ${review.unused_results.length} low-level call/send whose result is discarded (a revert in the callee is swallowed)`);
  if (review.local_interfaces.length && review.receivers.length) review.flags.push("local interface plus a harness fallback/receive: a call through the interface may land in the harness, not the target");

  if (!add("no prank or deal as target", asTarget.length === 0, asTarget.length ? asTarget.join("; ") : `${review.pranks.length} prank(s), ${review.deals.length} deal(s), ${review.inherits.length} harness(es) listed for review`)) return done("prank or deal as the target");
  return done(null, proof!.n, all.map(({ n }) => n));
}

/** one evaluator run reduced to what the rule reads */
export type Run = { built: boolean; code: string | null; detail?: string; setUpFailed: boolean; results: Array<{ name: string; passed: boolean; reason: string | null }> };
export type Outcome = "PROVEN (machine)" | "DIFFERENTIAL REPRODUCTION" | "VULNERABLE-ONLY" | "NOT PROVEN";
/** forge JSON test id `test/X.t.sol:X::name()` to `name` */
export const nameOf = (id: string) => id.replace(/^.*::/, "").replace(/\(.*$/, "");
/** H3/H7: the outcome from four runs. Proof test passes on vulnerable, fails on fixed AT AN ASSERTION; setUp and every other test pass on both. */
export function decide(listed: string[], proofTest: string, v: [Run, Run], f: [Run, Run]): { outcome: Outcome; reason: string | null; checks: Check[] } {
  const checks: Check[] = []; const add = (check: string, ok: boolean, detail: string) => { checks.push({ check, result: ok ? "pass" : "fail", detail }); return ok; };
  const res = (r: Run, n: string) => r.results.find((x) => x.name === n);
  const same = (a: Run, b: Run) => JSON.stringify(a) === JSON.stringify(b);
  const out = (outcome: Outcome, reason: string | null) => ({ outcome, reason, checks });
  if (!add("reproducible", same(v[0], v[1]) && same(f[0], f[1]), "two runs from scratch give the same results and reasons")) return out("NOT PROVEN", "not reproducible");
  const [v1, f1] = [v[0], f[0]];
  // R2: a result name that appears more than once in a run cannot be attributed to one test
  const dupRes = [v1, f1].flatMap((r) => r.results.map((x) => x.name).filter((n, i, a) => a.indexOf(n) !== i));
  if (!add("unique results", dupRes.length === 0, dupRes.length ? `result name(s) repeated in a run: ${[...new Set(dupRes)].join(", ")}` : "every result name appears once per run")) return out("NOT PROVEN", "a result name repeats in a run");
  if (!add("vulnerable builds", v1.built, v1.built ? "builds" : `build failed (${v1.code})`)) return out("NOT PROVEN", "build failed");
  if (!add("vulnerable setUp", !v1.setUpFailed, v1.setUpFailed ? "setUp fails on the vulnerable file" : "setUp passes")) return out("NOT PROVEN", "setUp fails on the vulnerable file");
  const extra = [...new Set([...v1.results, ...f1.results].map((x) => x.name))].filter((n) => n !== "setUp" && !listed.includes(n));
  if (!add("only listed tests", extra.length === 0, extra.length ? `unlisted tests ran: ${extra.join(", ")}` : "every test that ran is listed")) return out("NOT PROVEN", "an unlisted test ran");
  const vMissing = listed.filter((n) => !res(v1, n)); const vFail = listed.filter((n) => res(v1, n) && !res(v1, n)!.passed);
  if (!add("vulnerable passes", !vMissing.length && !vFail.length, `${listed.length - vMissing.length - vFail.length}/${listed.length} listed tests pass${vFail.length ? `; fail: ${vFail.join(", ")}` : ""}${vMissing.length ? `; missing: ${vMissing.join(", ")}` : ""}`)) return out("NOT PROVEN", "tests fail on the vulnerable file");
  if (!add("fixed builds", f1.built, f1.built ? "the fixed twin builds with the attempt's files" : `build failed (${f1.code})`)) return out("VULNERABLE-ONLY", "fixed twin does not build");
  if (!add("fixed setUp", !f1.setUpFailed, f1.setUpFailed ? "setUp fails on the fixed twin: every test fails, which proves nothing" : "setUp passes on the fixed twin")) return out("NOT PROVEN", "setUp fails on the fixed twin");
  const others = listed.filter((n) => n !== proofTest); const oBad = others.filter((n) => !res(f1, n)?.passed);
  if (!add("others pass on fixed", oBad.length === 0, oBad.length ? `fail on the fixed twin: ${oBad.join(", ")}` : `${others.length} other listed test(s) pass on both files`)) return out("NOT PROVEN", "a non-proof test fails on the fixed twin");
  const p = res(f1, proofTest);
  if (!add("proof fails on fixed", !!p && !p.passed, p ? (p.passed ? "the proof test passes on the fixed twin" : `fails: ${p.reason ?? "(no reason)"}`) : "the proof test did not run")) return out("NOT PROVEN", "nothing fails on the fixed twin");
  const atAssertion = /^assertion failed\b/.test(p!.reason ?? "");
  if (!add("fails at assertion", atAssertion, atAssertion ? "the fixed twin fails the proof test's assertion" : `the fixed twin fails with "${p!.reason ?? ""}", not an assertion: a differential, not shown impact`)) return out("DIFFERENTIAL REPRODUCTION", "fixed twin reverts or mismatches expectRevert; no assertion of impact failed");
  return out("PROVEN (machine)", null);
}

function walk(dir: string, base = dir): string[] {
  return readdirSync(dir).flatMap((e) => { const p = join(dir, e); return statSync(p).isDirectory() ? walk(p, base) : [relative(base, p)]; });
}

async function main(): Promise<void> {
  const dry = arg("--dry-run");
  let caseDir: string; let target: StaticInput["target"]; let vul: Buffer; let fix: Buffer; let id: string; const pre: Check[] = []; let launch: unknown = null;
  const cases = JSON.parse(readFileSync(join(REPO, "eval/brief/RP-1/cases.json"), "utf8")) as { cases: Array<{ id: string; path: string; contract: string; vulnerable_sha256: string; fixed_sha256: string }> };
  if (dry) {
    caseDir = dry; const meta = JSON.parse(readFileSync(join(dry, "case.json"), "utf8")) as { id: string; path: string; contract: string };
    id = meta.id; if (cases.cases.some((c) => c.id === id)) { console.error("a dry run may not use an RP-1 case"); process.exit(2); }
    vul = readFileSync(join(dry, "vulnerable.sol")); fix = readFileSync(join(dry, "fixed.sol"));
    if (cases.cases.some((c) => c.vulnerable_sha256 === sha(vul) || c.fixed_sha256 === sha(fix))) { console.error("a dry run may not use an RP-1 file"); process.exit(2); }
    target = { path: meta.path, contract: meta.contract, vulnerable: vul.toString("utf8"), fixed: fix.toString("utf8") };
    pre.push({ check: "mode", result: "pass", detail: "dry run on a made-up case, not in cases.json; no model involved" });
  } else {
    id = process.argv[2] ?? ""; const pairs = arg("--pairs");
    if (!/^[a-z0-9-]+$/.test(id) || !pairs) { console.error("usage: sentinel-rp1.ts <case id> --pairs <pairs store> | --dry-run <dir>"); process.exit(2); }
    caseDir = join(REPO, "eval/brief/RP-1/attempts", id);
    const dev = JSON.parse(readFileSync(join(REPO, "eval/brief/Q-017/dev-pairs.json"), "utf8")) as { pairs: Array<{ id: string; vulnerable_sha256: string; fixed_sha256: string }> };
    const c = cases.cases.find((x) => x.id === id); const d = dev.pairs.find((x) => x.id === id);
    if (!c || !d) { console.error("not an RP-1 case"); process.exit(2); }
    vul = readFileSync(join(pairs, "pairs", id, "vulnerable.sol")); fix = readFileSync(join(pairs, "pairs", id, "fixed.sol"));
    target = { path: c.path, contract: c.contract, vulnerable: vul.toString("utf8"), fixed: fix.toString("utf8") };
    const ok = sha(vul) === c.vulnerable_sha256 && sha(vul) === d.vulnerable_sha256 && sha(fix) === c.fixed_sha256 && sha(fix) === d.fixed_sha256;
    pre.push({ check: "inputs", result: ok ? "pass" : "fail", detail: "vulnerable and fixed sha256 match cases.json and dev-pairs.json" });
    // E3: the attended-only rule, recorded per attempt
    const ap = join(caseDir, "attempt.json"); launch = existsSync(ap) ? (JSON.parse(readFileSync(ap, "utf8")) as { launch?: unknown }).launch ?? null : null;
    const l = launch as { tsk_message_utc?: string; from_scheduled_wake?: boolean } | null;
    const attended = !!l && typeof l.tsk_message_utc === "string" && !Number.isNaN(Date.parse(l.tsk_message_utc)) && l.from_scheduled_wake === false;
    pre.push({ check: "attended", result: attended ? "pass" : "fail", detail: attended ? `launched in the turn of TSK's message at ${l!.tsk_message_utc}; not from a scheduled wake` : "attempt.json lacks launch.tsk_message_utc or launch.from_scheduled_wake = false" });
  }
  const filesDir = join(caseDir, "files"); const outPath = join(caseDir, "sentinel.json");
  if (!existsSync(filesDir)) { console.error("no attempt files"); process.exit(2); }
  if (existsSync(outPath)) { console.error("sentinel.json exists: one verdict per attempt"); process.exit(2); }
  const finish = (outcome: Outcome, reason: string | null, checks: Check[], extra: Record<string, unknown> = {}) => {
    const body = `${JSON.stringify({ schema: "agentsmith-rp1-sentinel/2", case: id, dry_run: !!dry, outcome, reason, grok_review: outcome === "PROVEN (machine)" ? `pending: impact matches label yes/no${(extra as { review?: Review }).review?.flags.length ? `; review items: ${(extra as { review: Review }).review.flags.join("; ")}` : ""}` : null, sentinel: { path: relative(REPO, SELF), sha256: sha(readFileSync(SELF)) }, launch, checks, ...extra }, null, 1)}\n`;
    writeFileSync(outPath, body); console.log(`[rp1-sentinel] ${id}: ${outcome}${reason ? ` (${reason})` : ""}; sentinel.json sha256 ${sha(body)}`);
  };
  if (pre.some((c) => c.result === "fail")) return finish("NOT PROVEN", pre.find((c) => c.result === "fail")!.check === "inputs" ? "input hash mismatch" : "not attended", pre);

  const attempt = walk(filesDir).sort();
  const files: SourceFile[] = attempt.filter((p) => p.endsWith(".sol") || p === "remappings.txt").map((p) => ({ path: p, text: readFileSync(join(filesDir, p), "utf8") }));
  const readme = attempt.includes("README.md") ? readFileSync(join(filesDir, "README.md"), "utf8") : "";
  let proof: StaticInput["proof"] = null; try { proof = attempt.includes("proof.json") ? JSON.parse(readFileSync(join(filesDir, "proof.json"), "utf8")) : null; } catch { proof = null; }
  const st = staticChecks({ files, target, readme, proof });
  const checks = [...pre, ...st.checks];
  const extra = { review: st.review, files: attempt.map((p) => ({ path: p, sha256: sha(readFileSync(join(filesDir, p))) })), proof };
  if (st.failure) return finish("NOT PROVEN", st.failure, checks, extra);

  const { verifyToolsImage } = await import("../../apps/api/src/engine/tools/tools-image.js");
  const image = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(process.env.HOME ?? "/root", ".cache/agentsmith-tools/image"));
  if (!image.ok) { checks.push({ check: "tools image", result: "fail", detail: "the pinned tools image does not verify" }); return finish("NOT PROVEN", "tools image unverified", checks, extra); }
  await import("../../apps/api/src/engine/tools/tool-host/register.js");
  const { runForgeTest } = await import("../../apps/api/src/engine/tools/foundry.js");
  const support = attempt.filter((p) => !p.startsWith("test/") && p !== "README.md" && p !== "proof.json").map((p) => ({ path: p, content: readFileSync(join(filesDir, p)) }));
  const testFiles = attempt.filter((p) => p.startsWith("test/") && p.endsWith(".sol")).map((p) => ({ path: p, content: readFileSync(join(filesDir, p)) }));
  const once = async (t: Buffer): Promise<Run> => {
    const r = await runForgeTest({ files: [{ path: target.path, content: t }, ...support], test: { files: testFiles, matchTest: "." }, forgeBin: image.forgeBin, solcBin: "", image, timeoutMs: 900_000 });
    if (!r.ok) return { built: false, code: r.failure.code, detail: r.failure.detail.slice(-1000), setUpFailed: false, results: [] };
    const results = r.results.map((x) => ({ name: nameOf(x.test), passed: x.passed, reason: x.reason })).sort((a, b) => a.name.localeCompare(b.name));
    return { built: true, code: null, setUpFailed: results.some((x) => x.name === "setUp" && !x.passed), results };
  };
  const v: [Run, Run] = [await once(vul), await once(vul)]; const f: [Run, Run] = [await once(fix), await once(fix)];
  const d = decide(st.listed, st.proofTest!, v, f);
  return finish(d.outcome, d.reason, [...checks, ...d.checks], { ...extra, runs: { vulnerable: v, fixed: f } });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) main().catch((e: unknown) => { console.error(`[rp1-sentinel] failed: ${(e as Error)?.message ?? String(e)}`); process.exit(1); });
