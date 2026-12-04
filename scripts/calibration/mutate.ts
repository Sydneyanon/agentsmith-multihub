/**
 * Mutation fixed controls (CLAUDE-BRIEF N-13 b): mechanical fixes applied to SmartBugs-curated vulnerable files, each labelled
 * `synthetic-mutation`. A mutant is a FIXED version of its source file for the one labelled bug; the pair (original, mutant) goes through
 * the calibration runner like any pair, and any finding of the claimed class on the mutant is a false alarm.
 *
 * Kinds (one mutant per kind per file, only where the mutation applies; a file the mutation cannot fix is listed, never forced):
 *   UC-REQUIRE   unchecked-call: every statement-level low-level call or send is wrapped in require (0.4: require(x.call(..));
 *                0.5+: (bool ok,) = x.call(..); require(ok);)
 *   RE-GUARD     reentrancy: a lock modifier on every state-changing public or external function of the contract holding the label
 *   RE-TRANSFER  reentrancy: `a.call.value(v)()` (and its require/if forms) becomes `a.transfer(v)` (2300 gas: no re-entry)
 *   AC-GUARD     access-control: `require(msg.sender == <deployer>)` as the first statement of each labelled function
 *   AR-CHECK     arithmetic (pre-0.8): an overflow or underflow require before each +=, -=, *= or a = b + c / b - c / b * c on a labelled line
 * Whether a mutant compiles is decided by the runner (Slither's compile): a mutant that does not compile is reported, not counted.
 *
 *   npx tsx scripts/calibration/mutate.ts <entries.json> <library store> <labels.json> <out dir>
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { functionSpans, stripNonCode, type Label } from "./labels.js";
type Loc = Pick<Label, "lines" | "functions">;

export const MUTATION_SCHEMA = "agentsmith-mutation-controls/1";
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
/** the ORIGINAL text of a line, over the span its comment-stripped form occupies (strings kept, comments dropped) */
export function origTrimmed(orig: string, stripped: string): string {
  const start = stripped.search(/\S/); if (start < 0) return "";
  const end = stripped.replace(/\s+$/, "").length; return orig.slice(start, end);
}

/** UC-REQUIRE */
export function ucRequire(text: string): { text: string; changed: number[] } | null {
  const minor = pragmaMinor(text) ?? 4; const code = stripNonCode(text).split("\n"); const lines = text.split("\n"); const changed: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    const c = code[i]!.trim();
    if (!LOW.test(c) || !c.endsWith(";")) continue;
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

/** RE-GUARD */
export function reGuard(text: string, label: Loc): { text: string; changed: number[] } | null {
  const c = contractAt(text, label.lines[0]!); if (!c) return null;
  const code = stripNonCode(text); const name = /\bnonReentrant\b/.test(code) ? "__mutNonReentrant" : "nonReentrant";
  const startLine = code.slice(0, c.open).split("\n").length, endLine = code.slice(0, c.close).split("\n").length;
  const fns = functionSpans(text).filter((s) => s.start >= startLine && s.end <= endLine && s.name !== "constructor" && s.name !== c.name);
  // insert the modifier before the body's opening brace of each state-changing public/external function
  const lines = text.split("\n"); const codeLines = code.split("\n"); const changed: number[] = [];
  const edits: Array<{ line: number; col: number }> = [];
  for (const f of fns) {
    let head = ""; let braceLine = -1, braceCol = -1;
    for (let l = f.start - 1; l < f.end && braceLine < 0; l++) { const k = codeLines[l]!.indexOf("{"); head += ` ${k >= 0 ? codeLines[l]!.slice(0, k) : codeLines[l]!}`; if (k >= 0) { braceLine = l; braceCol = k; } }
    if (braceLine < 0 || !/\bfunction\b/.test(head) || /\b(view|pure|constant|private|internal)\b/.test(head) || /^\s*modifier\b/.test(head)) continue;
    edits.push({ line: braceLine, col: braceCol });
  }
  if (!edits.length) return null;
  for (const e of edits.sort((a, b) => b.line - a.line || b.col - a.col)) { const s = lines[e.line]!; lines[e.line] = `${s.slice(0, e.col)}${name} ${s.slice(e.col)}`; changed.push(e.line + 1); }
  // state and modifier right after the contract's opening brace
  const openLine = code.slice(0, c.open).split("\n").length - 1; const col = codeLines[openLine]!.indexOf("{", openLine === 0 ? 0 : 0);
  const s = lines[openLine]!; const at = s.indexOf("{", col);
  lines[openLine] = `${s.slice(0, at + 1)} bool private __mutLocked; modifier ${name}() { require(!__mutLocked); __mutLocked = true; _; __mutLocked = false; }${s.slice(at + 1)}`;
  changed.push(openLine + 1);
  return { text: lines.join("\n"), changed: changed.sort((a, b) => a - b) };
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

/** AC-GUARD */
export function acGuard(text: string, label: Loc): { text: string; changed: number[] } | null {
  const spans = functionSpans(text).filter((s) => label.functions.includes(s.name)); if (!spans.length) return null;
  const c = contractAt(text, label.lines[0]!); if (!c) return null;
  const code = stripNonCode(text).split("\n"); const lines = text.split("\n"); const changed: number[] = [];
  for (const f of spans.sort((a, b) => b.start - a.start)) {
    for (let l = f.start - 1; l < f.end; l++) { const k = code[l]!.indexOf("{"); if (k >= 0) { lines[l] = `${lines[l]!.slice(0, k + 1)} require(msg.sender == __mutDeployer);${lines[l]!.slice(k + 1)}`; changed.push(l + 1); break; } }
  }
  const joined = stripNonCode(lines.join("\n")); const openLine = joined.slice(0, c.open).split("\n").length - 1;
  const s = lines[openLine]!; const at = stripNonCode(s).indexOf("{");
  lines[openLine] = `${s.slice(0, at + 1)} address private __mutDeployer = msg.sender;${s.slice(at + 1)}`; changed.push(openLine + 1);
  return changed.length > 1 ? { text: lines.join("\n"), changed: [...new Set(changed)].sort((a, b) => a - b) } : null;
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
export interface Control { id: string; source: "synthetic-mutation"; class: string; kind: Kind; from_entry: string; changed_lines: number[]; vulnerable_sha256: string; fixed_sha256: string }

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const [entriesPath, store, labelsPath, out] = process.argv.slice(2);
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
      const c: Control = { id, source: "synthetic-mutation", class: e.class, kind, from_entry: e.id, changed_lines: r.changed, vulnerable_sha256: sha(text), fixed_sha256: sha(r.text) };
      controls.push(c);
      libEntries.push({ id, source: "synthetic-mutation", class: e.class, partition: "synthetic", parts: { vulnerable_code: { status: "present", where: `entries/${id}/vulnerable.sol` }, fixed_code: { status: "present", where: `entries/${id}/fixed.sol` } }, mutation: { kind, from_entry: e.id, changed_lines: r.changed } });
    }
  }
  writeFileSync(join(out, "controls.json"), `${JSON.stringify({ schema: MUTATION_SCHEMA, label: "synthetic-mutation", controls, skipped }, null, 1)}\n`);
  writeFileSync(join(out, "entries.json"), `${JSON.stringify({ entries: libEntries }, null, 1)}\n`);
  const by = (f: (c: Control) => string) => controls.reduce<Record<string, number>>((a, c) => ((a[f(c)] = (a[f(c)] ?? 0) + 1), a), {});
  console.log(`[mutate] ${controls.length} mutation controls ${JSON.stringify(by((c) => c.kind))}; ${skipped.length} not applicable`);
}
