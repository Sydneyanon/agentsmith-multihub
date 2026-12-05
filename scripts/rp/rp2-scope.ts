/**
 * RP-2 Sentinel helpers shared by the change-2 (storage-slot assembly) and change-5 (vm.etch) forms: where a code offset sits (the
 * innermost function and the innermost contract, interface or library around it) and blanking a span so the RP-1 checks see the rest.
 * Pure, on comment-free code with string contents blanked (sentinel-rp1 `codeOf`), whose offsets equal the source's.
 */
import { closeOf } from "./sentinel-rp1.js";

export type FnSpan = { name: string; params: string; head: string; open: number; close: number; start: number };
export type UnitSpan = { kind: string; name: string; bases: string[]; open: number; close: number; start: number };

/** every function (named, plus constructor/fallback/receive/modifier) with its parameter text, header text after `)` and body braces */
export function functionSpans(code: string): FnSpan[] {
  const out: FnSpan[] = [];
  for (const m of code.matchAll(/\b(?:function\s+([A-Za-z_]\w*)|(constructor|fallback|receive)|modifier\s+([A-Za-z_]\w*))\s*\(/g)) {
    const pOpen = m.index! + m[0].length - 1; let d = 0; let pClose = -1;
    for (let i = pOpen; i < code.length; i++) { if (code[i] === "(") d++; else if (code[i] === ")" && --d === 0) { pClose = i; break; } }
    if (pClose < 0) continue;
    let j = pClose + 1; while (j < code.length && code[j] !== "{" && code[j] !== ";") j++;
    if (code[j] !== "{") continue; // declaration only (interface / abstract)
    out.push({ name: m[1] ?? m[2] ?? `modifier ${m[3]}`, params: code.slice(pOpen + 1, pClose), head: code.slice(pClose + 1, j).replace(/\s+/g, " ").trim(), open: j, close: closeOf(code, j), start: m.index! });
  }
  return out;
}
/** every contract, abstract contract, interface or library with its bases */
export function unitSpans(code: string): UnitSpan[] {
  return [...code.matchAll(/\b(abstract\s+contract|contract|interface|library)\s+([A-Za-z_]\w*)([^{;]*)\{/g)].map((m) => {
    const open = m.index! + m[0].length - 1; const isPart = /^\s*is\s+/.exec(m[3]!);
    const bases = isPart ? m[3]!.replace(/^\s*is\s+/, "").split(",").map((b) => b.trim().split(/[\s(]/)[0]!).filter(Boolean) : [];
    return { kind: m[1]!.replace(/\s+/, " "), name: m[2]!, bases, open, close: closeOf(code, open), start: m.index! };
  });
}
/** the innermost span holding offset `at` */
export function innermost<T extends { open: number; close: number }>(spans: T[], at: number): T | null {
  return spans.filter((s) => s.open < at && at < s.close).sort((a, b) => b.open - a.open)[0] ?? null;
}
/** source with [from, to) replaced by spaces, newlines kept, so offsets and line numbers hold */
export function blank(src: string, from: number, to: number): string {
  return src.slice(0, from) + src.slice(from, to).replace(/[^\n]/g, " ") + src.slice(to);
}
/** index of the `)` closing the `(` at `open`; -1 if unbalanced */
export function closeParen(code: string, open: number): number {
  let d = 0; for (let i = open; i < code.length; i++) { if (code[i] === "(") d++; else if (code[i] === ")" && --d === 0) return i; } return -1;
}
/** the previous non-space character before `at` ("" at the start) */
export function prevChar(code: string, at: number): string { let i = at - 1; while (i >= 0 && /\s/.test(code[i]!)) i--; return i >= 0 ? code[i]! : ""; }
