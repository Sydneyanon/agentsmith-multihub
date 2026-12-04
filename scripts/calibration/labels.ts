/**
 * Labelled locations for line- and function-level scoring (CLAUDE-BRIEF N-11).
 *
 * SmartBugs-curated: the dataset's own label (vulnerabilities.json, as the Library's explanation.md quotes it: "at line(s) 31, 38"); the
 * labelled functions are the functions enclosing those lines in the stored source. Real pairs (Q-017) bring their own location in the
 * pair manifest. Synthetic entries have no line label: they are scored at file level only.
 *
 *   npx tsx scripts/calibration/labels.ts <entries.json> <library store> <out.json>
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const LABELS_SCHEMA = "agentsmith-calibration-labels/1";
export interface Label { lines: number[]; functions: string[]; source: string }

/** Blanks comments and string literals (keeping line breaks and length), so braces inside them are not counted. */
export function stripNonCode(text: string): string {
  let out = ""; let i = 0;
  while (i < text.length) {
    const c = text[i]!, n = text[i + 1];
    if (c === "/" && n === "/") { while (i < text.length && text[i] !== "\n") { out += " "; i++; } continue; }
    if (c === "/" && n === "*") { out += "  "; i += 2; while (i < text.length && !(text[i] === "*" && text[i + 1] === "/")) { out += text[i] === "\n" ? "\n" : " "; i++; } out += "  "; i += 2; continue; }
    if (c === '"' || c === "'") { const q = c; out += " "; i++; while (i < text.length && text[i] !== q && text[i] !== "\n") { if (text[i] === "\\") { out += " "; i++; } out += " "; i++; } out += " "; i++; continue; }
    out += c; i++;
  }
  return out;
}

/** Each function, modifier, constructor, fallback or receive with a body: from its header line to its closing brace. */
export function functionSpans(text: string): Array<{ name: string; start: number; end: number }> {
  const code = stripNonCode(text); const spans: Array<{ name: string; start: number; end: number }> = [];
  const stack: Array<{ name: string | null; start: number }> = []; let pending: string | null = null; let pendingLine = 0; let line = 1;
  const head = /\b(function\s+([A-Za-z_$][\w$]*)|function\s*\(|constructor\s*\(|fallback\s*\(|receive\s*\(|modifier\s+([A-Za-z_$][\w$]*))/y;
  for (let i = 0; i < code.length; i++) {
    const ch = code[i]!;
    if (ch === "\n") { line++; continue; }
    if (/[a-z]/.test(ch) && (i === 0 || !/[\w$]/.test(code[i - 1]!))) {
      head.lastIndex = i; const m = head.exec(code);
      if (m) { pendingLine = line; pending = m[2] ?? m[3] ?? (m[1]!.startsWith("constructor") ? "constructor" : m[1]!.startsWith("receive") ? "receive" : "fallback"); i += m[0].length - 1; continue; }
    }
    if (ch === ";" && pending && !stack.some((s) => s.name)) pending = null; // a declaration without a body (interface, abstract)
    if (ch === "{") { stack.push({ name: pending, start: pending ? pendingLine : line }); pending = null; }
    if (ch === "}") { const s = stack.pop(); if (s?.name) spans.push({ name: s.name, start: s.start, end: line }); }
  }
  return spans.sort((a, b) => a.start - b.start);
}
/** The innermost named function enclosing `line`, or null (a state variable, a contract-level line). */
export function functionAt(text: string, line: number): string | null {
  const inside = functionSpans(text).filter((s) => s.start <= line && line <= s.end);
  return inside.length ? inside.reduce((a, b) => (b.start >= a.start ? b : a)).name : null;
}

export function smartbugsLines(explanation: string): number[] | null {
  const m = /at line\(s\) ([0-9][0-9,\s]*)/.exec(explanation);
  return m ? [...new Set(m[1]!.split(",").map((x) => Number(x.trim())).filter((x) => Number.isInteger(x) && x > 0))].sort((a, b) => a - b) : null;
}

type E = { id: string; source: string; parts: { vulnerable_code: { status: string; where: string | null }; explanation: { status: string; where: string | null } } };
export function buildLabels(entries: readonly E[], store: string): Record<string, Label> {
  const out: Record<string, Label> = {};
  for (const e of entries) {
    if (!e.source.startsWith("smartbugs") || e.parts.vulnerable_code.status !== "present" || !e.parts.explanation.where) continue;
    const ex = join(store, e.parts.explanation.where); if (!existsSync(ex)) continue;
    const lines = smartbugsLines(readFileSync(ex, "utf8")); if (!lines) continue;
    const text = readFileSync(join(store, e.parts.vulnerable_code.where!), "utf8");
    const functions = [...new Set(lines.map((l) => functionAt(text, l)).filter((f): f is string => !!f))].sort();
    out[e.id] = { lines, functions, source: "smartbugs-curated vulnerabilities.json (explanation.md); functions enclose the labelled lines" };
  }
  return out;
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const [entriesPath, store, out] = process.argv.slice(2);
  if (!entriesPath || !store || !out) { console.error("usage: labels.ts <entries.json> <library store> <out.json>"); process.exit(2); }
  const j = JSON.parse(readFileSync(entriesPath, "utf8")) as { entries: E[] };
  const labels = buildLabels(j.entries, store);
  writeFileSync(out, `${JSON.stringify({ schema: LABELS_SCHEMA, labels }, null, 1)}\n`);
  const vals = Object.values(labels);
  console.log(`[labels] ${vals.length} entries with labelled lines; ${vals.filter((l) => l.functions.length === 0).length} whose labelled lines are outside any function`);
}
