/**
 * Mutation fixed controls (CLAUDE-BRIEF N-13 b): mechanical fixes applied to SmartBugs-curated vulnerable files, each labelled
 * `synthetic-mutation`. A mutant is a FIXED version of its source file for the one labelled bug; the pair (original, mutant) goes through
 * the calibration runner like any pair, and any finding of the claimed class on the mutant is a false alarm.
 *
 * Kinds (one mutant per kind per file, only where the mutation applies; a file the mutation cannot fix is listed, never forced):
 *   UC-REQUIRE   unchecked-call: every statement-level low-level call or send is wrapped in require (0.4: require(x.call(..));
 *                0.5+: (bool ok,) = x.call(..); require(ok);), and a result stored in a named variable gets require(<name>) after it
 *   RE-GUARD     reentrancy: a lock modifier, FIRST in the modifier list (so it also covers the other modifiers), on every
 *                state-changing public or external function of the contract holding the label
 *   RE-TRANSFER  reentrancy: `a.call.value(v)()` (and its require/if forms) becomes `a.transfer(v)` (2300 gas: no re-entry)
 *   AC-GUARD     access-control: `require(msg.sender == <deployer>)` as the first statement of every state-changing public or external
 *                function of each contract that holds a labelled line (owner-only contracts); the deployer is a private variable of
 *                that contract, so a guard never names a variable its contract does not declare
 *   AR-CHECK     arithmetic (pre-0.8): an overflow or underflow require before each +=, -=, *= or a = b + c / b - c / b * c on a labelled line
 * fixVerified (Grok, Phase 1 verification): an engine-independent check of each mutant's postcondition.
 * compileCheck (Grok, Phase 1 round 2): the mutant must compile with the pinned solc that compiles its original (per-file pragma
 * selection over the tools image's solc set, as the Slither runner does). fixVerified is static and shares helpers with the generator,
 * so it cannot catch a mutant that does not compile; this check can.
 * A control that fails either check is listed in controls.json with its reason and is NOT written to entries.json, so it is never run
 * and never enters a rate. A no-op `x.call.value(v);` (never invoked) is not a call: it is never wrapped, and when it is the labelled
 * line the control has no mechanical fix and fails fixVerified.
 *
 *   npx tsx scripts/calibration/mutate.ts <entries.json> <library store> <labels.json> <out dir> [--solc-dir <dir>]
 *   (default solc dir: ~/.cache/agentsmith-tools/image/solc; one sub-directory per version holding a `solc` binary)
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { selectSolc } from "../../apps/api/src/engine/tools/solc-select.js";
import { functionSpans, stripNonCode, type Label } from "./labels.js";
type Loc = Pick<Label, "lines" | "functions">;

export const MUTATION_SCHEMA = "agentsmith-mutation-controls/3";
export type Kind = "UC-REQUIRE" | "RE-GUARD" | "RE-TRANSFER" | "AC-GUARD" | "AR-CHECK";
export const KINDS_BY_CLASS: Readonly<Record<string, readonly Kind[]>> = {
  "unchecked-call": ["UC-REQUIRE"], reentrancy: ["RE-GUARD", "RE-TRANSFER"], "access-control": ["AC-GUARD"], arithmetic: ["AR-CHECK"],
};
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

/** major.minor of the lowest version the pragma allows (0.4 for ^0.4.24, >=0.4.22 <0.6.0, ...); null when there is no pragma */
export function pragmaMinor(text: string): number | null {
  const m = /pragma\s+solidity\s+([^;]+);/.exec(text); if (!m) return null;
  const v = /0\.(\d+)/.exec(m[1]!); return v ? Number(v[1]) : null;
}
const LOW = /\.(call|send|delegatecall|callcode)\b/;
/** `a.call.value(v);`, `a.call;`, `a.call.gas(g).value(v);`: a low-level call member that is never invoked (a no-op, not a call) */
const NOOP_CALL = /\.(?:call|delegatecall|callcode)(?:\s*\.\s*(?:value|gas)\s*\((?:[^()]|\([^()]*\))*\))*\s*;$/;
export const isNoopCall = (stmt: string) => NOOP_CALL.test(stmt.trim());
/** the ORIGINAL text of a line, over the span its comment-stripped form occupies (strings kept, comments dropped) */
export function origTrimmed(orig: string, stripped: string): string {
  const start = stripped.search(/\S/); if (start < 0) return "";
  const end = stripped.replace(/\s+$/, "").length; return orig.slice(start, end);
}

/** `bool ok = x.send(v);`, `var ok = x.call(..);`, `ok = x.call(..);`: the low-level call's result stored in a named variable */
const NAMED_RESULT = /^(?:(?:bool|var)\s+)?([A-Za-z_$][\w$]*)\s*=\s*[A-Za-z_$][\w$.[\]()]*\.(?:call|send|delegatecall|callcode)\b[^&|?]*;$/;
/** a later line of the same function that requires, asserts or tests `name` */
function checkedLater(code: string[], i: number, name: string): boolean {
  const re = new RegExp(`\\b(require|assert|if)\\s*\\([^;]*\\b${name}\\b`); let depth = 0;
  for (let j = i; j < code.length; j++) { const l = code[j]!; if (j > i && re.test(l)) return true; for (const ch of l) { if (ch === "{") depth++; else if (ch === "}") depth--; } if (depth < 0) return false; }
  return false;
}

/** UC-REQUIRE */
export function ucRequire(text: string): { text: string; changed: number[] } | null {
  const minor = pragmaMinor(text) ?? 4; const code = stripNonCode(text).split("\n"); const lines = text.split("\n"); const changed: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const c = code[i]!.trim();
    if (!LOW.test(c) || !c.endsWith(";") || isNoopCall(c)) continue;
    const named = NAMED_RESULT.exec(c);
    if (named) { if (!checkedLater(code, i, named[1]!)) { lines[i] = `${lines[i]!.replace(/\s+$/, "")} require(${named[1]});`; changed.push(i + 1); } continue; }
    if (/^(require|assert|if|return|while|for|bool|var|\(|emit)\b/.test(c) || /^[\w.[\]]+\s*=[^=]/.test(c) || /\b(require|assert)\s*\(/.test(c)) continue;
    const indent = lines[i]!.match(/^\s*/)![0]; const expr = origTrimmed(lines[i]!, code[i]!).slice(0, -1);
    const isSend = /\.send\b/.test(expr);
    if (minor >= 5 && !isSend) lines[i] = `${indent}(bool __mutOk${i},) = ${expr}; require(__mutOk${i});`;
    else lines[i] = `${indent}require(${expr});`;
    changed.push(i + 1);
  }
  return changed.length ? { text: lines.join("\n"), changed } : null;
}

/** the contract whose body holds `line`: its name and the index of its opening brace */
function contractAt(text: string, line: number): { name: string; open: number; close: number } | null {
  const code = stripNonCode(text); const re = /\b(contract|library)\s+([A-Za-z_$][\w$]*)[^{]*\{/g; let best: { name: string; open: number; close: number } | null = null;
  for (const m of code.matchAll(re)) {
    const open = m.index! + m[0].length - 1; let depth = 0, close = -1;
    for (let i = open; i < code.length; i++) { if (code[i] === "{") depth++; else if (code[i] === "}") { depth--; if (!depth) { close = i; break; } } }
    const lo = code.slice(0, m.index!).split("\n").length, hi = code.slice(0, close).split("\n").length;
    if (lo <= line && line <= hi) best = { name: m[2]!, open, close };
  }
  return best;
}

/** position right after the parameter list of the function starting at `start` (1-based), in comment-stripped lines; null if none */
function afterParams(codeLines: string[], start: number, end: number): { line: number; col: number } | null {
  let seen = false, depth = 0;
  for (let l = start - 1; l < end; l++) {
    const t = codeLines[l]!; let k = 0;
    if (!seen) { const m = /\b(function|constructor|fallback|receive)\b[^(]*\(/.exec(t); if (!m) continue; seen = true; depth = 1; k = m.index + m[0].length; }
    for (; k < t.length; k++) { if (t[k] === "(") depth++; else if (t[k] === ")" && --depth === 0) return { line: l, col: k + 1 }; }
  }
  return null;
}
/** state-changing public or external functions (not constructors) of the contract spanning code offsets [open, close] */
function guardable(text: string, c: { name: string; open: number; close: number }): Array<{ name: string; start: number; end: number; braceLine: number; braceCol: number }> {
  const code = stripNonCode(text); const codeLines = code.split("\n");
  const startLine = code.slice(0, c.open).split("\n").length, endLine = code.slice(0, c.close).split("\n").length;
  const out: Array<{ name: string; start: number; end: number; braceLine: number; braceCol: number }> = [];
  for (const f of functionSpans(text).filter((s) => s.start >= startLine && s.end <= endLine && s.name !== "constructor" && s.name !== c.name)) {
    let head = ""; let braceLine = -1, braceCol = -1;
    for (let l = f.start - 1; l < f.end && braceLine < 0; l++) { const k = codeLines[l]!.indexOf("{"); head += ` ${k >= 0 ? codeLines[l]!.slice(0, k) : codeLines[l]!}`; if (k >= 0) { braceLine = l; braceCol = k; } }
    if (braceLine < 0 || !/\b(function|fallback|receive)\b/.test(head) || /\b(view|pure|constant|private|internal)\b/.test(head) || /^\s*modifier\b/.test(head)) continue;
    out.push({ ...f, braceLine, braceCol });
  }
  return out;
}

/** RE-GUARD: the lock is the FIRST modifier (right after the parameter list), so it also covers the other modifiers' code */
export function reGuard(text: string, label: Loc): { text: string; changed: number[] } | null {
  const c = contractAt(text, label.lines[0]!); if (!c) return null;
  const code = stripNonCode(text); const name = /\bnonReentrant\b/.test(code) ? "__mutNonReentrant" : "nonReentrant";
  const lines = text.split("\n"); const codeLines = code.split("\n"); const changed: number[] = [];
  const edits = guardable(text, c).map((f) => afterParams(codeLines, f.start, f.end)).filter((x): x is { line: number; col: number } => !!x);
  if (!edits.length) return null;
  for (const e of edits.sort((a, b) => b.line - a.line || b.col - a.col)) { const s = lines[e.line]!; lines[e.line] = `${s.slice(0, e.col)} ${name} ${s.slice(e.col)}`; changed.push(e.line + 1); }
  // state and modifier right after the contract's opening brace
  const openLine = code.slice(0, c.open).split("\n").length - 1; const s = lines[openLine]!; const at = codeLines[openLine]!.indexOf("{");
  lines[openLine] = `${s.slice(0, at + 1)} bool private __mutLocked; modifier ${name}() { require(!__mutLocked); __mutLocked = true; _; __mutLocked = false; }${s.slice(at + 1)}`;
  changed.push(openLine + 1);
  return { text: lines.join("\n"), changed: [...new Set(changed)].sort((a, b) => a - b) };
}

/** RE-TRANSFER: only the forms whose meaning is unambiguous (a statement, require(..), if (..), if (!..), if (!(..))) */
export function reTransfer(text: string): { text: string; changed: number[] } | null {
  const code = stripNonCode(text).split("\n"); const lines = text.split("\n"); const changed: number[] = [];
  const call = /(?<![\w.$])([A-Za-z_$][\w.$]*(?:\[[^\]]*\])*)\.call\.value\(([^()]*(?:\([^()]*\)[^()]*)*)\)\(\s*\)/;
  for (let i = 0; i < lines.length; i++) {
    const rest = origTrimmed(lines[i]!, code[i]!); const m = call.exec(code[i]!.trim()); if (!m) continue;
    const mo = call.exec(rest); if (!mo) continue; // the same call in the original text (strings intact)
    const indent = lines[i]!.match(/^\s*/)![0]; const t = `${mo[1]}.transfer(${mo[2]});`; const C = escape(mo[0]);
    const forms: Array<[RegExp, string]> = [
      [new RegExp(`^${C}\\s*;$`), ""], [new RegExp(`^require\\(\\s*${C}\\s*\\)\\s*;$`), ""],
      [new RegExp(`^if\\s*\\(\\s*${C}\\s*\\)`), "if (true)"], [new RegExp(`^if\\s*\\(\\s*!\\s*\\(?\\s*${C}\\s*\\)?\\s*\\)`), "if (false)"],
    ];
    const hit = forms.find(([re]) => re.test(rest)); if (!hit) continue;
    lines[i] = hit[1] ? `${indent}${t} ${rest.replace(hit[0], hit[1])}` : `${indent}${t}`;
    changed.push(i + 1);
  }
  return changed.length ? { text: lines.join("\n"), changed } : null;
}
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** every contract (or library) whose body holds one of the labelled lines */
function contractsAt(text: string, lines: readonly number[]): Array<{ name: string; open: number; close: number }> {
  const out = new Map<string, { name: string; open: number; close: number }>();
  for (const l of lines) { const c = contractAt(text, l); if (c) out.set(`${c.open}`, c); }
  return [...out.values()].sort((a, b) => b.open - a.open);
}
export const deployerVar = (contract: string) => `__mutDeployer_${contract}`;

/** AC-GUARD: deployer-only on every state-changing public or external function of each contract holding a labelled line */
export function acGuard(text: string, label: Loc): { text: string; changed: number[] } | null {
  const contracts = contractsAt(text, label.lines); if (!contracts.length) return null;
  const lines = text.split("\n"); const codeLines = stripNonCode(text).split("\n"); const changed: number[] = [];
  const edits: Array<{ line: number; col: number; insert: string }> = [];
  for (const c of contracts) {
    const v = deployerVar(c.name); const fns = guardable(text, c); if (!fns.length) continue;
    for (const f of fns) edits.push({ line: f.braceLine, col: f.braceCol + 1, insert: ` require(msg.sender == ${v});` });
    const openLine = stripNonCode(text).slice(0, c.open).split("\n").length - 1;
    edits.push({ line: openLine, col: codeLines[openLine]!.indexOf("{") + 1, insert: ` address private ${v} = msg.sender;` });
  }
  if (edits.length < 2) return null;
  for (const e of edits.sort((a, b) => b.line - a.line || b.col - a.col)) { const s = lines[e.line]!; lines[e.line] = `${s.slice(0, e.col)}${e.insert}${s.slice(e.col)}`; changed.push(e.line + 1); }
  return { text: lines.join("\n"), changed: [...new Set(changed)].sort((a, b) => a - b) };
}

/** Engine-independent check that a mutant carries its fix (the postcondition of its kind). */
export function fixVerified(kind: Kind, fixed: string, label: Loc): { verified: boolean; problems: string[] } {
  const problems: string[] = []; const code = stripNonCode(fixed); const codeLines = code.split("\n");
  if (kind === "UC-REQUIRE") {
    codeLines.forEach((raw, i) => {
      const c = raw.trim(); if (!LOW.test(c)) return;
      if (isNoopCall(c)) { if (label.lines.includes(i + 1)) problems.push(`line ${i + 1}: the labelled statement is a low-level call that is never invoked (a no-op): no mechanical fix exists`); return; }
      if (/\b(require|assert)\s*\(/.test(c) || /^(if|while)\b/.test(c) || /^\(bool __mutOk\d+,\)/.test(c)) return;
      const n = NAMED_RESULT.exec(c); if (n && checkedLater(codeLines, i, n[1]!)) return;
      if (/^return\b/.test(c)) { problems.push(`line ${i + 1}: low-level call result returned to the caller (not checked here)`); return; }
      if (/^function\b|\bfunction\s*\(/.test(c)) return; // a declaration that names call/send
      problems.push(`line ${i + 1}: low-level call or send whose result is not checked`);
    });
  } else if (kind === "RE-GUARD" || kind === "AC-GUARD") {
    const cs = kind === "RE-GUARD" ? [contractAt(fixed, label.lines[0]!)].filter((x): x is NonNullable<typeof x> => !!x) : contractsAt(fixed, label.lines);
    if (!cs.length) problems.push("no contract holds the labelled lines");
    for (const c of cs) for (const f of guardable(fixed, c)) {
      if (kind === "RE-GUARD") { const p = afterParams(codeLines, f.start, f.end); const rest = p ? codeLines[p.line]!.slice(p.col) : "";
        if (!/^\s*(nonReentrant|__mutNonReentrant)\b/.test(rest)) problems.push(`${c.name}.${f.name}: the lock is not the first modifier`); }
      else if (!codeLines[f.braceLine]!.slice(f.braceCol + 1).trimStart().startsWith(`require(msg.sender == ${deployerVar(c.name)})`)) problems.push(`${c.name}.${f.name}: not deployer-only`);
    }
  } else if (kind === "RE-TRANSFER") {
    const c = contractAt(fixed, label.lines[0]!);
    if (c && /\.call\.value\s*\(/.test(code.slice(c.open, c.close))) problems.push(`${c.name}: a call.value(..)() remains`);
  } else {
    const arith = /(\+=|-=|\*=|=[^=;]*[A-Za-z_\])]\s*[+\-*]\s*[A-Za-z_\d(])/;
    for (const l of label.lines) { const c = codeLines[l - 1]?.trim() ?? ""; if (arith.test(c) && !/^require\(/.test(c)) problems.push(`line ${l}: labelled arithmetic without a check`); }
  }
  return { verified: problems.length === 0, problems };
}

/** AR-CHECK (pre-0.8 only) */
export function arCheck(text: string, label: Loc): { text: string; changed: number[] } | null {
  const minor = pragmaMinor(text); if (minor !== null && minor >= 8) return null;
  const code = stripNonCode(text).split("\n"); const lines = text.split("\n"); const changed: number[] = []; const X = "[A-Za-z_][\\w.]*(?:\\[[^\\]]+\\])*";
  for (const ln of label.lines) {
    const i = ln - 1; if (code[i] === undefined) continue; const c = origTrimmed(lines[i]!, code[i]!); if (!c) continue; const indent = lines[i]!.match(/^\s*/)![0]; let req: string | null = null; let m: RegExpExecArray | null;
    if ((m = new RegExp(`^(${X})\\s*\\+=\\s*(.+);$`).exec(c))) req = `require(${m[1]} + (${m[2]}) >= ${m[1]});`;
    else if ((m = new RegExp(`^(${X})\\s*-=\\s*(.+);$`).exec(c))) req = `require(${m[1]} >= (${m[2]}));`;
    else if ((m = new RegExp(`^(${X})\\s*\\*=\\s*(.+);$`).exec(c))) req = `require((${m[2]}) == 0 || (${m[1]} * (${m[2]})) / (${m[2]}) == ${m[1]});`;
    else if ((m = new RegExp(`^(?:[\\w\\s]+\\s)?(${X})\\s*=\\s*(${X})\\s*([+\\-*])\\s*(${X})\\s*;$`).exec(c))) {
      const [a, op, b] = [m[2]!, m[3]!, m[4]!];
      req = op === "+" ? `require(${a} + ${b} >= ${a});` : op === "-" ? `require(${a} >= ${b});` : `require(${b} == 0 || (${a} * ${b}) / ${b} == ${a});`;
    }
    if (req) { lines[i] = `${indent}${req} ${lines[i]!.trimStart()}`; changed.push(ln); }
  }
  return changed.length ? { text: lines.join("\n"), changed } : null;
}

type E = { id: string; source: string; class: string; parts: { vulnerable_code: { status: string; where: string | null } } };
export type Compile = { status: "ok"; solc: string } | { status: "fixed-fails"; solc: string; error: string } | { status: "original-fails"; tried: string[] } | { status: "no-pinned-solc"; detail: string };
type Compiler = (version: string, source: string) => { ok: boolean; error: string };

/** a pinned solc set (one sub-directory per version, each holding `solc`) as a compiler; errors only, warnings ignored */
export function solcDirCompiler(dir: string): { versions: string[]; compile: Compiler } {
  const versions = existsSync(dir) ? readdirSync(dir).filter((v) => existsSync(join(dir, v, "solc"))) : [];
  return { versions, compile: (version, source) => {
    const tmp = mkdtempSync(join(tmpdir(), "mutc-")); const f = join(tmp, "c.sol"); writeFileSync(f, source);
    try { const r = spawnSync(join(dir, version, "solc"), ["--bin", f], { encoding: "utf8", timeout: 120_000 });
      return { ok: r.status === 0, error: (r.stderr ?? "").split("\n").filter((l) => /Error/.test(l)).slice(0, 3).join(" | ").replaceAll(tmp, "") };
    } finally { rmSync(tmp, { recursive: true, force: true }); }
  } };
}

/** the mutant must compile with the highest pinned solc (allowed by the pragma) that compiles the original */
export function compileCheck(original: string, fixed: string, versions: readonly string[], compile: Compiler): Compile {
  const choice = selectSolc(original, versions); if (!choice.ok) return { status: "no-pinned-solc", detail: choice.detail };
  for (const v of choice.candidates) {
    if (!compile(v, original).ok) continue;
    const r = compile(v, fixed); return r.ok ? { status: "ok", solc: v } : { status: "fixed-fails", solc: v, error: r.error };
  }
  return { status: "original-fails", tried: choice.candidates };
}

export interface Control { id: string; source: "synthetic-mutation"; class: string; kind: Kind; from_entry: string; changed_lines: number[]; vulnerable_sha256: string; fixed_sha256: string; fix_verified: boolean; fix_problems: string[]; compile: Compile | null; included: boolean }

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const args = process.argv.slice(2); const si = args.indexOf("--solc-dir"); const solcDir = si >= 0 ? args.splice(si, 2)[1]! : join(homedir(), ".cache/agentsmith-tools/image/solc");
  const [entriesPath, store, labelsPath, out] = args; const solc = solcDirCompiler(solcDir);
  if (!solc.versions.length) { console.error(`mutate.ts: no pinned solc under ${solcDir}: the compile check cannot run`); process.exit(2); }
  if (!entriesPath || !store || !labelsPath || !out) { console.error("usage: mutate.ts <entries.json> <library store> <labels.json> <out dir>"); process.exit(2); }
  const entries = (JSON.parse(readFileSync(entriesPath, "utf8")) as { entries: E[] }).entries.filter((e) => e.source === "smartbugs-curated" && e.parts.vulnerable_code.status === "present");
  const labels = (JSON.parse(readFileSync(labelsPath, "utf8")) as { labels: Record<string, Label> }).labels;
  const controls: Control[] = []; const skipped: Array<{ entry: string; kind: Kind; reason: string }> = []; const libEntries: unknown[] = [];
  for (const e of entries) {
    const kinds = KINDS_BY_CLASS[e.class] ?? []; const label = labels[e.id]; if (!kinds.length) continue;
    if (!label) { for (const k of kinds) skipped.push({ entry: e.id, kind: k, reason: "no line label" }); continue; }
    const text = readFileSync(join(store, e.parts.vulnerable_code.where!), "utf8");
    for (const kind of kinds) {
      const r = kind === "UC-REQUIRE" ? ucRequire(text) : kind === "RE-GUARD" ? reGuard(text, label) : kind === "RE-TRANSFER" ? reTransfer(text) : kind === "AC-GUARD" ? acGuard(text, label) : arCheck(text, label);
      if (!r) { skipped.push({ entry: e.id, kind, reason: "the mutation does not apply to this file (no matching statement)" }); continue; }
      const id = `mut-${kind.toLowerCase()}-${e.id.replace(/^sb-/, "")}`; const dir = join(out, "entries", id); mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, "vulnerable.sol"), text); writeFileSync(join(dir, "fixed.sol"), r.text);
      const fv = fixVerified(kind, r.text, label);
      const compiled = fv.verified ? compileCheck(text, r.text, solc.versions, solc.compile) : null;
      const c: Control = { id, source: "synthetic-mutation", class: e.class, kind, from_entry: e.id, changed_lines: r.changed, vulnerable_sha256: sha(text), fixed_sha256: sha(r.text), fix_verified: fv.verified, fix_problems: fv.problems, compile: compiled, included: fv.verified && compiled?.status === "ok" };
      controls.push(c); if (!c.included) continue;
      libEntries.push({ id, source: "synthetic-mutation", class: e.class, partition: "synthetic", parts: { vulnerable_code: { status: "present", where: `entries/${id}/vulnerable.sol` }, fixed_code: { status: "present", where: `entries/${id}/fixed.sol` } }, mutation: { kind, from_entry: e.id, changed_lines: r.changed, fix_verified: fv.verified, fix_problems: fv.problems, compile: compiled } });
    }
  }
  writeFileSync(join(out, "controls.json"), `${JSON.stringify({ schema: MUTATION_SCHEMA, label: "synthetic-mutation", solc_pinned: solc.versions, controls, skipped }, null, 1)}\n`);
  writeFileSync(join(out, "entries.json"), `${JSON.stringify({ entries: libEntries }, null, 1)}\n`);
  const by = (f: (c: Control) => string) => controls.reduce<Record<string, number>>((a, c) => ((a[f(c)] = (a[f(c)] ?? 0) + 1), a), {});
  console.log(`[mutate] ${controls.length} mutation controls ${JSON.stringify(by((c) => c.kind))}; fix verified ${controls.filter((c) => c.fix_verified).length}, not verified ${JSON.stringify(by((c) => (c.fix_verified ? "ok" : c.kind)))}; compile ${JSON.stringify(by((c) => c.compile?.status ?? "not checked"))}; included ${controls.filter((c) => c.included).length}; ${skipped.length} not applicable`);
}
