/**
 * Shared pure core of the CH-1 and HU-1 input builders and Sentinels (Grok b06 #14: C1-C5, U1-U7; revision 3: the independent review's
 * required changes). No file system, no engine, no model: every function here is a pure function of its arguments, so the builders and
 * the Sentinels compute the same things the same way.
 *
 * - removeComments: comments removed, comment-only lines dropped, with a Target-to-original line map (revision 3; blankComments kept
 *   line length, so a `// <yes> <report> CLASS` line became a long whitespace line right above the bug).
 * - leakScan / renamePlan: the committed leak-token rule (scripts/rp/leak-tokens.json) over identifiers and string literals (C4, U4);
 *   dev-pair hits count only through the token-to-class map or a twin difference (revision 3, open call 1).
 * - spans, contract spans and the line-span rule (U3), label overlap with the contract (C1), a line diff for synthetic twins.
 * - Wilson and Newcombe intervals, Youden J (C2); the within-group permutation null (U2).
 * - renderPrompt: one fixed template plus the inputs only (C5, U6).
 * - agentRaw: the Agent tool's verbatim result and the subagent's assistant transcript lines, from which the Sentinels derive the
 *   reply, the model and the tool-use count (revision 3).
 */
import { createHash } from "node:crypto";
import { functionSpans } from "../calibration/labels.js";
import { stripComments } from "./sentinel-rp1.js";

export const sha256 = (b: Buffer | string): string => createHash("sha256").update(b).digest("hex");
export const round4 = (x: number): number => Math.round(x * 10_000) / 10_000;

// ------------------------------------------------------------------------------------------------ comments
/** Comments blanked to spaces; every line break kept, so line i of the result is line i of the source. Strings are kept. */
export function blankComments(src: string): string { return stripComments(src); }
export const lineCount = (text: string): number => text.split("\n").length - (text.endsWith("\n") ? 1 : 0);

/** [start, end) offsets of every comment, with the lexing of sentinel-rp1's stripComments (strings are skipped, `//` runs to the line end) */
export function commentRanges(src: string): Array<[number, number]> {
  const out: Array<[number, number]> = []; let i = 0;
  while (i < src.length) {
    const c = src[i]!, n = src[i + 1];
    if (c === "/" && n === "/") { const s = i; while (i < src.length && src[i] !== "\n") i++; out.push([s, i]); continue; }
    if (c === "/" && n === "*") { const s = i; i += 2; while (i < src.length && !(src[i] === "*" && src[i + 1] === "/")) i++; i = Math.min(src.length, i + 2); out.push([s, i]); continue; }
    if (c === '"' || c === "'") { const q = c; i++; while (i < src.length && src[i] !== q) { if (src[i] === "\\") i++; i++; } i++; continue; }
    i++;
  }
  return out;
}
const isWs = (ch: string | undefined) => ch !== undefined && /\s/.test(ch);
/**
 * Comments removed (revision 3, required change 1). A line that held only a comment (and whitespace) is dropped; on a line that keeps
 * code, each comment piece is removed, a single space stands in where it separated two tokens, the whitespace run it left is collapsed
 * and the line's trailing whitespace is trimmed. Where a dropped run sat between two blank lines (or at the start or end of the file next
 * to a blank line), the second blank line is dropped too, so no blank residue shows where a comment was. Lines without a comment are
 * kept byte for byte. `line_map[i - 1]` is the original line of line i of the result (strictly increasing). Strings are kept.
 */
export function removeComments(src: string): { text: string; line_map: number[] } {
  const ranges = commentRanges(src); const trailingNl = src.endsWith("\n");
  const lines = (trailingNl ? src.slice(0, -1) : src).split("\n");
  type L = { orig: number; text: string; blank: boolean; dropped: boolean; hadComment: boolean };
  const out: L[] = []; let off = 0;
  lines.forEach((line, idx) => {
    const ls = off, le = off + line.length; off = le + 1;
    // a comment touches this line when it starts on it or covers it (an empty line inside a block comment is comment residue too)
    const pieces = ranges.filter(([a, b]) => (a >= ls && a < le) || (a < ls && b > ls)).map(([a, b]): [number, number] => [Math.max(a, ls) - ls, Math.min(b, le) - ls]);
    if (!pieces.length) { out.push({ orig: idx + 1, text: line, blank: line.trim() === "", dropped: false, hadComment: false }); return; }
    let res = ""; let cur = 0;
    for (const [a0, b0] of pieces) {
      let b = b0; res += line.slice(cur, a0);
      const prev = res.length ? res[res.length - 1] : undefined; const next = line[b];
      if (prev !== undefined && next !== undefined && !isWs(prev) && !isWs(next)) res += " ";
      else if (isWs(next) && (prev === undefined || isWs(prev))) while (isWs(line[b])) b++;
      cur = b;
    }
    res = (res + line.slice(cur)).trimEnd();
    out.push({ orig: idx + 1, text: res, blank: res === "", dropped: res.trim() === "", hadComment: true });
  });
  // blank residue: a dropped run between two blank lines (or a file edge and a blank line) drops the following blank line
  for (let i = 0; i < out.length; i++) {
    if (!out[i]!.dropped) continue; let j = i; while (j < out.length && out[j]!.dropped) j++;
    let p = i - 1; while (p >= 0 && out[p]!.dropped) p--;
    const prevBlank = p < 0 || out[p]!.blank; const nx = out[j];
    if (nx && nx.blank && prevBlank) nx.dropped = true;
    i = j - 1;
  }
  const kept = out.filter((l) => !l.dropped);
  return { text: kept.map((l) => l.text).join("\n") + (trailingNl && kept.length ? "\n" : ""), line_map: kept.map((l) => l.orig) };
}
/** the original line of Target line t, or null */
export const toOriginal = (lineMap: readonly number[], t: number): number | null => (Number.isInteger(t) && t >= 1 && t <= lineMap.length ? lineMap[t - 1]! : null);
/** the Target line of original line o, or null when that line was dropped */
export function toTarget(lineMap: readonly number[], o: number): number | null { const i = lineMap.indexOf(o); return i < 0 ? null : i + 1; }
/** an original [a, b] range as Target lines: the first kept line >= a and the last kept line <= b; null when none is kept */
export function rangeToTarget(lineMap: readonly number[], a: number, b: number): [number, number] | null {
  const lo = lineMap.findIndex((o) => o >= a); let hi = -1; for (let i = lineMap.length - 1; i >= 0; i--) if (lineMap[i]! <= b) { hi = i; break; }
  return lo < 0 || hi < 0 || lo > hi ? null : [lo + 1, hi + 1];
}
/** a line map is valid for a Target of n lines over a source of m lines: n entries, strictly increasing, inside 1..m */
export const lineMapValid = (lineMap: unknown, n: number, m: number): boolean => Array.isArray(lineMap) && lineMap.length === n && lineMap.every((x, i) => Number.isInteger(x) && x >= 1 && x <= m && (i === 0 || x > (lineMap[i - 1] as number)));

// ------------------------------------------------------------------------------------------------ leak scan (C4, U4)
export interface LeakTokens { tokens: string[]; allow_identifiers: string[]; allow_string_prefixes: string[]; identifier_prefixes?: string[]; token_classes?: Record<string, string[]> }
/**
 * `counts`: whether the hit sets the flag. Without a dev-pair context, every non-allowed hit counts. On a dev-pair file (revision 3, open
 * call 1) a non-allowed hit counts only when its token maps to the case's label class (token_classes) or when the other twin has no hit
 * with the same kind, text and token (`why` says which).
 */
export interface LeakHit { token: string; text: string; kind: "identifier" | "string"; line: number; allowed: boolean; counts?: boolean; why?: "label_class" | "twin_differs" | "neither" }
export interface LeakScan { flagged: boolean; hits: LeakHit[]; tokens_hit: string[] }
export interface DevPairLeakContext { labelClass: string; twin: string }

const KEYWORDS = new Set(("pragma solidity import as from contract interface library abstract is function modifier event error struct enum constructor fallback receive "
  + "returns return public private internal external pure view payable nonpayable constant immutable override virtual memory storage calldata indexed anonymous "
  + "if else for while do break continue throw try catch revert require assert emit new delete using type unchecked assembly let switch case default "
  + "true false this super selfdestruct suicide now wei gwei ether finney szabo seconds minutes hours days weeks years "
  + "address bool string bytes byte uint int fixed ufixed var mapping keccak256 sha3 sha256 ripemd160 ecrecover addmod mulmod gasleft blockhash").split(" "));
const BUILTIN_MEMBER = /\b(?:block|msg|tx|abi)\s*\.\s*[A-Za-z_$][\w$]*/g;

/** lowercase words of an identifier or literal */
export function words(s: string): string[] {
  return s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/([A-Z]+)([A-Z][a-z])/g, "$1 $2").toLowerCase().split(/[^a-z]+/).filter(Boolean);
}
export function tokenHits(text: string, tokens: readonly string[]): string[] {
  const ws = words(text); const joined = ws.join("");
  return tokens.filter((t) => ws.some((w) => w.startsWith(t)) || (t.length >= 6 && joined.includes(t)));
}
const lineAt = (text: string, offset: number) => { let n = 1; for (let i = 0; i < offset; i++) if (text.charCodeAt(i) === 10) n++; return n; };
const STRING_RE = /"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'/g;
const blankStr = (t: string) => t.replace(STRING_RE, (m) => " ".repeat(m.length));

function rawHits(blanked: string, cfg: LeakTokens): LeakHit[] {
  const hits: LeakHit[] = []; const allowId = new Set(cfg.allow_identifiers);
  for (const m of blanked.matchAll(STRING_RE)) {
    const s = m[1] ?? m[2] ?? ""; const file = /(?:^|\/)([A-Za-z_$][\w$]*)\.sol$/.exec(s)?.[1];
    const allowed = cfg.allow_string_prefixes.some((p) => s.startsWith(p)) || (!!file && allowId.has(file));
    for (const token of tokenHits(s, cfg.tokens)) hits.push({ token, text: s.slice(0, 80), kind: "string", line: lineAt(blanked, m.index!), allowed });
  }
  const code = blankStr(blanked).replace(BUILTIN_MEMBER, (m) => " ".repeat(m.length));
  for (const m of code.matchAll(/[A-Za-z_$][\w$]*/g)) {
    const id = m[0]; if (KEYWORDS.has(id) || /^u?int\d*$|^bytes\d+$|^u?fixed\d+x\d+$/.test(id)) continue;
    if (m.index! > 0 && /[\w$]/.test(code[m.index! - 1]!)) continue;
    for (const token of tokenHits(id, cfg.tokens)) hits.push({ token, text: id, kind: "identifier", line: lineAt(code, m.index!), allowed: allowId.has(id) });
    for (const pre of cfg.identifier_prefixes ?? []) if (id.startsWith(pre)) hits.push({ token: pre, text: id, kind: "identifier", line: lineAt(code, m.index!), allowed: false });
  }
  return hits;
}
/** The leak scan of a comment-free file; with a dev-pair context, the revision 3 counting rule. Pure. */
export function leakScan(blanked: string, cfg: LeakTokens, dev?: DevPairLeakContext): LeakScan {
  const hits = rawHits(blanked, cfg);
  const twin = dev ? new Set(rawHits(dev.twin, cfg).map((h) => `${h.kind}|${h.text}|${h.token}`)) : null;
  for (const h of hits) {
    if (h.allowed) { h.counts = false; continue; }
    if (!dev) { h.counts = true; continue; }
    if ((cfg.token_classes?.[h.token] ?? []).includes(dev.labelClass)) { h.counts = true; h.why = "label_class"; }
    else if (!twin!.has(`${h.kind}|${h.text}|${h.token}`)) { h.counts = true; h.why = "twin_differs"; }
    else { h.counts = false; h.why = "neither"; }
  }
  const live = hits.filter((h) => h.counts);
  return { flagged: live.length > 0, hits, tokens_hit: [...new Set(live.map((h) => h.token))].sort() };
}

// ------------------------------------------------------------------------------------------------ safe renaming (C4, U4; revision 3 scope)
export interface TopLevel { kind: "contract" | "interface" | "library"; name: string; line: number }
/** contracts, interfaces and libraries declared at brace depth 0 of a comment-free file */
export function topLevelNames(blanked: string): TopLevel[] { return contractSpans(blanked).map(({ kind, name, start }) => ({ kind, name, line: start })); }
export interface ContractSpan { kind: "contract" | "interface" | "library"; name: string; start: number; end: number }
/** top-level contracts, interfaces and libraries with the lines of their declaration and closing brace (comments and strings ignored) */
export function contractSpans(text: string): ContractSpan[] {
  const code = blankStr(stripComments(text)); const out: ContractSpan[] = []; let depth = 0; let open: ContractSpan | null = null;
  const re = /\b(?:abstract\s+)?(contract|interface|library)\s+([A-Za-z_$][\w$]*)/y;
  for (let i = 0; i < code.length; i++) {
    const c = code[i]!;
    if (c === "{") depth++;
    else if (c === "}") { depth--; if (depth === 0 && open) { open.end = lineAt(code, i); out.push(open); open = null; } }
    else if (depth === 0 && /[a-z]/.test(c) && (i === 0 || !/[\w$]/.test(code[i - 1]!))) {
      re.lastIndex = i; const m = re.exec(code); if (m) { open = { kind: m[1] as ContractSpan["kind"], name: m[2]!, start: lineAt(code, i), end: 0 }; i += m[0].length - 1; }
    }
  }
  if (open) { open.end = lineCount(text); out.push(open); }
  return out;
}
/** the top-level contract enclosing `line`, or null */
export const contractAt = (cs: readonly ContractSpan[], line: number): string | null => cs.find((c) => c.start <= line && line <= c.end)?.name ?? null;

export type RenameScope = "full" | "none";
export type RenamePlan = { status: "renamed"; map: Record<string, string> } | { status: "none"; reason: string } | { status: "unsafe"; reason: string; wanted: string[] };
const DECL_RE = /\b(contract|interface|library|function|modifier|event|struct|enum|error)\s+([A-Za-z_$][\w$]*)/g;
const BASE: Record<string, string> = { contract: "Contract", interface: "Interface", library: "Library", function: "fn", modifier: "mod", event: "Event", struct: "Struct", enum: "Enum", error: "Error" };
/**
 * Which names to rename (revision 3, open call 2): with scope "full" (self-contained SmartBugs, synthetic and mutation files; never a dev
 * pair) every identifier with a non-allowed leak-token hit: top-level names to Contract<n> / Interface<n> / Library<n> in declaration
 * order, then functions fn<n>, modifiers mod<n>, events Event<n>, structs Struct<n>, enums Enum<n>, errors Error<n> and every other
 * identifier (state and local variables, parameters, struct members) v<n>, in order of first occurrence; identifiers with a marker prefix
 * (identifier_prefixes) to _k<n>. Builtin members (block.timestamp and the like) are never renamed.
 * Safe only when the file is self-contained (no import) and no such name occurs inside a string literal (a type hash or a revert
 * message built from it would change). The compile check is the caller's (it needs a compiler). Scope "none" renames nothing.
 */
export function renamePlan(blanked: string, cfg: LeakTokens, scope: RenameScope = "full"): RenamePlan {
  if (scope === "none") return { status: "none", reason: "rename scope none (a dev-pair file is never renamed)" };
  const tops = topLevelNames(blanked); const allowId = new Set(cfg.allow_identifiers); const prefixes = cfg.identifier_prefixes ?? [];
  const isMarked = (id: string) => prefixes.some((p) => id.startsWith(p));
  const leakyIds = [...new Set(rawHits(blanked, cfg).filter((h) => h.kind === "identifier" && !h.allowed && !isMarked(h.text)).map((h) => h.text))];
  const code0 = blankStr(blanked);
  const marked = [...new Set((code0.match(/(?<![\w$])[A-Za-z_$][\w$]*/g) ?? []).filter(isMarked))].sort();
  if (!leakyIds.length && !marked.length) return { status: "none", reason: "no identifier carries a leak token and no identifier has a marker prefix" };
  const firstAt = (n: string) => code0.search(new RegExp(`(?<![\\w$])${n.replace(/\$/g, "\\$")}(?![\\w$])`));
  const leakyTops = tops.filter((t) => leakyIds.includes(t.name));
  const others = leakyIds.filter((n) => !leakyTops.some((t) => t.name === n)).sort((x, y) => firstAt(x) - firstAt(y) || (x < y ? -1 : 1));
  const wanted = [...leakyTops.map((t) => t.name), ...others, ...marked];
  if (/(^|[;\s])import\s/.test(code0)) return { status: "unsafe", reason: "the file imports other files (not self-contained)", wanted };
  const strings = [...blanked.matchAll(STRING_RE)].map((m) => m[1] ?? m[2] ?? "");
  const inString = wanted.filter((n) => strings.some((s) => new RegExp(`(^|[^\\w$])${n.replace(/\$/g, "\\$")}([^\\w$]|$)`).test(s)));
  if (inString.length) return { status: "unsafe", reason: `a name to rename occurs inside a string literal: ${inString.join(", ")}`, wanted };
  const kindOf = new Map<string, string>(); for (const m of code0.matchAll(DECL_RE)) if (!kindOf.has(m[2]!)) kindOf.set(m[2]!, m[1]!);
  const used = new Set(blanked.match(/[A-Za-z_$][\w$]*/g) ?? []); const map: Record<string, string> = {}; const next: Record<string, number> = {};
  const fresh = (base: string) => { let n = next[base] ?? 1; while (used.has(`${base}${n}`)) n++; next[base] = n + 1; used.add(`${base}${n}`); return `${base}${n}`; };
  for (const t of leakyTops) if (!map[t.name] && !allowId.has(t.name)) map[t.name] = fresh(BASE[t.kind]!);
  for (const id of others) if (!map[id]) map[id] = fresh(BASE[kindOf.get(id) ?? ""] ?? "v");
  for (const id of marked) if (!map[id]) map[id] = fresh("_k");
  return { status: "renamed", map };
}
/** whole-identifier replacement outside string literals and builtin members (strings were checked not to hold the names); lines unchanged */
export function applyRename(text: string, map: Readonly<Record<string, string>>): string {
  const names = Object.keys(map); if (!names.length) return text;
  const re = new RegExp(`(?<![\\w$])(?<!\\b(?:block|msg|tx|abi)\\s*\\.\\s*)(${names.map((n) => n.replace(/\$/g, "\\$")).join("|")})(?![\\w$])`, "g");
  let out = ""; let last = 0;
  for (const m of text.matchAll(STRING_RE)) { out += text.slice(last, m.index!).replace(re, (x) => map[x] ?? x) + m[0]; last = m.index! + m[0].length; }
  return out + text.slice(last).replace(re, (x) => map[x] ?? x);
}
/** the inverse of a rename map (renamed name to original) */
export const inverseMap = (map: Readonly<Record<string, string>>): Record<string, string> => Object.fromEntries(Object.entries(map).map(([a, b]) => [b, a]));
/** a name through a rename map */
export const renamed = (map: Readonly<Record<string, string>>, n: string): string => (Object.hasOwn(map, n) ? map[n]! : n);

// ------------------------------------------------------------------------------------------------ spans, overlap and the span rule
export type Span = { name: string; start: number; end: number };
export const spansOf = (text: string): Span[] => functionSpans(text);
/** the spans of `fn` (optionally in `contract`); a function name may be overloaded or declared in several contracts */
export function spansNamed(spans: readonly Span[], fn: string): Span[] { return spans.filter((s) => s.name === fn); }
/** labelled function names: a comma-separated pair label ("withdraw, deposit") or a list */
export const splitNames = (s: string | readonly string[] | null | undefined): string[] => (Array.isArray(s) ? [...s] : String(s ?? "").split(",")).map((x) => x.trim()).filter(Boolean);

export type SpanVerdict = { ok: true } | { ok: false; reason: "function_not_found" | "lines_outside_file" | "lines_outside_function" | "bad_lines" };
/**
 * U3: a finding's [start, end] must lie inside one span of its named function, parsed from the file; a whole-file or cross-function
 * span is out. Line numbers are 1-based and must exist in the file.
 */
export function spanRule(spans: readonly Span[], nLines: number, fn: string, lines: readonly number[]): SpanVerdict {
  if (lines.length !== 2 || !lines.every((x) => Number.isInteger(x)) || lines[0]! > lines[1]!) return { ok: false, reason: "bad_lines" };
  if (lines[0]! < 1 || lines[1]! > nLines) return { ok: false, reason: "lines_outside_file" };
  const own = spansNamed(spans, fn); if (!own.length) return { ok: false, reason: "function_not_found" };
  return own.some((s) => s.start <= lines[0]! && lines[1]! <= s.end) ? { ok: true } : { ok: false, reason: "lines_outside_function" };
}
/** "function contains a marked line", with the same parse */
export const functionContains = (spans: readonly Span[], fn: string, line: number): boolean => spansNamed(spans, fn).some((s) => s.start <= line && line <= s.end);

/** a label location: functions, lines and (revision 3) the qualified "Contract.function" names the functions are declared in */
export interface LabelLoc { functions: string[]; lines: number[]; qualified?: string[] }
/**
 * C1: a finding's location overlaps the label when one of its lines is a labelled line, or its function is a labelled function in the
 * labelled contract (revision 3, nit: the contract must match too; a label without qualified names falls back to the function name).
 */
export function overlapsLabel(f: { contract?: string | null; function: string | null; lines: readonly number[] }, label: LabelLoc | null): boolean {
  if (!label) return false;
  const fn = !!f.function && (label.qualified?.length ? !!f.contract && label.qualified.includes(`${f.contract}.${f.function}`) : label.functions.includes(f.function));
  return fn || f.lines.some((l) => label.lines.includes(l));
}
/** "Contract.function" for each labelled function, the contract being the top-level one enclosing the function's span in `text` */
export function qualify(text: string, functions: readonly string[]): string[] {
  const cs = contractSpans(text); const sp = spansOf(text); const out = new Set<string>();
  for (const f of functions) for (const s of sp) if (s.name === f) { const c = contractAt(cs, s.start); if (c) out.add(`${c}.${f}`); }
  return [...out].sort();
}
/** the qualified names of the functions enclosing `lines` (innermost), as functionsAt */
export function qualifiedAt(text: string, lines: readonly number[]): string[] {
  const cs = contractSpans(text); const sp = spansOf(text); const out = new Set<string>();
  for (const l of lines) { const inside = sp.filter((s) => s.start <= l && l <= s.end); if (!inside.length) continue; const s = inside.reduce((p, q) => (q.start >= p.start ? q : p)); const c = contractAt(cs, s.start); if (c) out.add(`${c}.${s.name}`); }
  return [...out].sort();
}

/** lines that differ between two versions (LCS line diff): 1-based line numbers on each side */
export function changedLines(a: string, b: string): { a: number[]; b: number[] } {
  const x = a.split("\n"), y = b.split("\n"); const n = x.length, m = y.length;
  const L: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i]![j] = x[i] === y[j] ? L[i + 1]![j + 1]! + 1 : Math.max(L[i + 1]![j]!, L[i]![j + 1]!);
  const ca: number[] = [], cb: number[] = []; let i = 0, j = 0;
  while (i < n && j < m) { if (x[i] === y[j]) { i++; j++; } else if (L[i + 1]![j]! >= L[i]![j + 1]!) ca.push(++i); else cb.push(++j); }
  while (i < n) ca.push(++i); while (j < m) cb.push(++j);
  return { a: ca, b: cb };
}
/** functions enclosing any of `lines` (innermost) */
export function functionsAt(spans: readonly Span[], lines: readonly number[]): string[] {
  const out = new Set<string>();
  for (const l of lines) { const inside = spans.filter((s) => s.start <= l && l <= s.end); if (inside.length) out.add(inside.reduce((p, q) => (q.start >= p.start ? q : p)).name); }
  return [...out].sort();
}

/** SmartBugs `<yes> <report> CLASS` annotations: the marked line is the annotation's own line when code precedes the comment, else the next non-blank line */
export function markedLines(original: string): number[] {
  const ls = original.split("\n"); const out = new Set<number>();
  ls.forEach((l, i) => {
    const at = l.indexOf("<yes> <report>"); if (at < 0) return;
    const before = l.slice(0, at).replace(/\/\/\s*$|\/\*\s*$/, "").trim();
    if (before) { out.add(i + 1); return; }
    for (let k = i + 1; k < ls.length; k++) { const t = ls[k]!.trim(); if (t && !t.startsWith("//") && !t.includes("<yes> <report>")) { out.add(k + 1); return; } }
  });
  return [...out].sort((a, b) => a - b);
}

// ------------------------------------------------------------------------------------------------ statistics
/** 95% Wilson score interval; null when n = 0 */
export function wilson(k: number, n: number, z = 1.959964): [number, number] | null {
  if (n <= 0) return null; const p = k / n; const d = 1 + (z * z) / n;
  const c = (p + (z * z) / (2 * n)) / d; const h = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / d;
  return [round4(Math.max(0, c - h)), round4(Math.min(1, c + h))];
}
/** Newcombe's hybrid score interval (method 10) for p1 - p2 of independent samples; null when either n is 0 */
export function newcombe(k1: number, n1: number, k2: number, n2: number): [number, number] | null {
  const a = wilson(k1, n1), b = wilson(k2, n2); if (!a || !b) return null; const p1 = k1 / n1, p2 = k2 / n2; const d = p1 - p2;
  return [round4(d - Math.sqrt((p1 - a[0]) ** 2 + (b[1] - p2) ** 2)), round4(d + Math.sqrt((a[1] - p1) ** 2 + (p2 - b[0]) ** 2))];
}
export interface Rate { k: number; n: number; rate: number | null; wilson95: [number, number] | null }
export const rate = (k: number, n: number): Rate => ({ k, n, rate: n ? round4(k / n) : null, wilson95: wilson(k, n) });
export function dist(xs: readonly number[]): { n: number; total: number; min: number | null; median: number | null; max: number | null } {
  const s = [...xs].sort((a, b) => a - b); const n = s.length;
  return { n, total: s.reduce((a, b) => a + b, 0), min: n ? s[0]! : null, median: n ? (n % 2 ? s[(n - 1) / 2]! : (s[n / 2 - 1]! + s[n / 2]!) / 2) : null, max: n ? s[n - 1]! : null };
}
/**
 * U2: the exhaustive within-group permutation null. Each run's findings are scored against the label of every OTHER case in its group;
 * the null rate is the mean over those off-diagonal pairs. `hit(i, j)` scores run i against case j's label. Deterministic (no sampling).
 */
export function permutationNull(groups: ReadonlyArray<readonly number[]>, hit: (run: number, label: number) => boolean): { pairs: number; hits: number; rate: number | null } {
  let pairs = 0, hits = 0;
  for (const g of groups) for (const i of g) for (const j of g) { if (i === j) continue; pairs++; if (hit(i, j)) hits++; }
  return { pairs, hits, rate: pairs ? round4(hits / pairs) : null };
}

// ------------------------------------------------------------------------------------------------ prompts (C5, U6)
/** Target.sol as the model sees it: every line prefixed with its number, so cited lines are the file's lines */
export function numbered(text: string): string {
  const ls = text.replace(/\n$/, "").split("\n"); const w = String(ls.length).length;
  return ls.map((l, i) => `${String(i + 1).padStart(w, " ")}| ${l}`).join("\n");
}
/**
 * The per-case prompt: the fixed template with each {{NAME}} replaced by an input value. Refuses an unresolved placeholder or a value
 * the template does not use, so no per-case text can be added. Returns the template's sha256 (recorded in run.json).
 */
export function renderPrompt(template: string, vars: Readonly<Record<string, string>>): { prompt: string; template_sha256: string; prompt_sha256: string } {
  const names = [...new Set([...template.matchAll(/\{\{([A-Z_]+)\}\}/g)].map((m) => m[1]!))];
  const missing = names.filter((n) => !(n in vars)); const extra = Object.keys(vars).filter((k) => !names.includes(k));
  if (missing.length || extra.length) throw new Error(`template and inputs disagree: missing ${missing.join(",") || "none"}; unused ${extra.join(",") || "none"}`);
  const prompt = template.replace(/\{\{([A-Z_]+)\}\}/g, (_, n: string) => vars[n]!);
  return { prompt, template_sha256: sha256(template), prompt_sha256: sha256(prompt) };
}

// ------------------------------------------------------------------------------------------------ attended launch and model (TSK #17, #18; U5)
export type Launch = { tsk_message_utc?: unknown; from_scheduled_wake?: unknown } | null | undefined;
export const attended = (l: Launch): boolean => !!l && typeof l.tsk_message_utc === "string" && !Number.isNaN(Date.parse(l.tsk_message_utc)) && l.from_scheduled_wake === false;
/** the committed trial agent definition (revision 3, required change 2a): no tools; both Sentinels pin its sha256 */
export const TRIAL_AGENT_PATH = ".claude/agents/rp-trial-blind.md";
/** the trial models, as the Agent tool reports them (an optional date suffix allowed) */
export const HAIKU_5_5 = /^claude-haiku-5-5(?:-\d{8})?$/;
export const OPUS_5_5 = /^claude-opus-5-5(?:-\d{8})?$/;

// ------------------------------------------------------------------------------------------------ the raw reply (revision 3, required change 6)
/**
 * What a run keeps verbatim, in runs/.../raw.json (schema agentsmith-trial-raw/1):
 * - `agent_tool_result`: the Agent tool's result exactly as the orchestrator received it (Claude Code 2.1: an array of text blocks, the
 *   subagent's final text blocks followed by one block "agentId: … <usage>total_tokens: N tool_uses: N duration_ms: N</usage>");
 * - `transcript_assistant_lines`: every line of the subagent's transcript (JSONL) whose `type` is "assistant", each kept as the exact
 *   string. The Agent tool's result names no model; the assistant lines carry `message.model` and every `tool_use` block. The user lines
 *   (which hold the prompt and so the file) are not kept.
 * The Sentinels derive the reply, the model, the tool-use count, the tokens and the wall time from these, never from orchestrator fields.
 */
export interface AgentRun { reply: string | null; tokens: number | null; tool_calls: number | null; wall_ms: number | null; model: string | null; transcript_tool_uses: number | null; problems: string[] }
const USAGE_RE = /<usage>\s*total_tokens:\s*(\d+)\s+tool_uses:\s*(\d+)\s+duration_ms:\s*(\d+)\s*<\/usage>/;
export function agentRaw(text: string | null): AgentRun {
  const none: AgentRun = { reply: null, tokens: null, tool_calls: null, wall_ms: null, model: null, transcript_tool_uses: null, problems: [] };
  if (text === null) return { ...none, problems: ["raw.json missing"] };
  let doc: { schema?: unknown; agent_tool_result?: unknown; transcript_assistant_lines?: unknown };
  try { doc = JSON.parse(text) as typeof doc; } catch { return { ...none, problems: ["raw.json does not parse"] }; }
  if (!doc || typeof doc !== "object" || doc.schema !== "agentsmith-trial-raw/1") return { ...none, problems: ["raw.json is not schema agentsmith-trial-raw/1"] };
  const problems: string[] = [];
  const res = doc.agent_tool_result;
  const blocks = typeof res === "string" ? [res] : Array.isArray(res) ? res.flatMap((b) => (b && typeof b === "object" && (b as { type?: unknown }).type === "text" && typeof (b as { text?: unknown }).text === "string" ? [(b as { text: string }).text] : [])) : [];
  if (!blocks.length) problems.push("agent_tool_result holds no text");
  let ui = -1; for (let i = blocks.length - 1; i >= 0; i--) if (USAGE_RE.test(blocks[i]!)) { ui = i; break; }
  const u = ui >= 0 ? USAGE_RE.exec(blocks[ui]!)! : null; if (!u) problems.push("agent_tool_result has no usage block");
  const replyBlocks = blocks.filter((_, i) => i !== ui); const reply = replyBlocks.length ? replyBlocks.join("\n") : null;
  const lines = Array.isArray(doc.transcript_assistant_lines) ? doc.transcript_assistant_lines : null;
  if (!lines) problems.push("transcript_assistant_lines missing");
  const models = new Set<string>(); let toolUses = lines ? 0 : null; const textById = new Map<string, string[]>(); let lastId: string | null = null;
  for (const l of lines ?? []) {
    let e: { type?: unknown; message?: { id?: unknown; model?: unknown; content?: unknown } };
    try { e = JSON.parse(String(l)) as typeof e; } catch { problems.push("a transcript line does not parse"); continue; }
    if (e?.type !== "assistant" || !e.message) { problems.push("a transcript line is not an assistant message"); continue; }
    const m = e.message; if (m.model === "<synthetic>") problems.push("a synthetic assistant message (an error in the subagent)"); else if (typeof m.model === "string") models.add(m.model);
    const content = Array.isArray(m.content) ? (m.content as Array<{ type?: unknown; text?: unknown }>) : [];
    toolUses = (toolUses ?? 0) + content.filter((c) => c?.type === "tool_use" || c?.type === "server_tool_use").length;
    const id = typeof m.id === "string" ? m.id : `#${textById.size}`; lastId = id;
    textById.set(id, [...(textById.get(id) ?? []), ...content.flatMap((c) => (c?.type === "text" && typeof c.text === "string" ? [c.text] : []))]);
  }
  if (lines && !models.size) problems.push("no model in the transcript");
  if (models.size > 1) problems.push(`several models in the transcript: ${[...models].sort().join(", ")}`);
  if (lines && lastId !== null && reply !== null && (textById.get(lastId) ?? []).join("\n") !== reply) problems.push("the reply differs from the transcript's last assistant message");
  return { reply, tokens: u ? Number(u[1]) : null, tool_calls: u ? Number(u[2]) : null, wall_ms: u ? Number(u[3]) : null, model: models.size === 1 ? [...models][0]! : null, transcript_tool_uses: toolUses, problems };
}
/** the JSON object of a reply: the whole reply, or the content of one fenced block that is the whole reply; else null */
export function replyJson(reply: string | null): unknown {
  if (reply === null) return null; const t = reply.trim();
  const tryParse = (x: string) => { try { return JSON.parse(x) as unknown; } catch { return undefined; } };
  const a = tryParse(t); if (a !== undefined) return a;
  const f = /^```(?:json)?[ \t]*\n([\s\S]*?)\n?```$/.exec(t); const b = f ? tryParse(f[1]!) : undefined; return b === undefined ? null : b;
}

/** deep equality of JSON values (key order ignored) */
export function sameJson(a: unknown, b: unknown): boolean { return JSON.stringify(canon(a)) === JSON.stringify(canon(b)); }
function canon(x: unknown): unknown {
  if (Array.isArray(x)) return x.map(canon);
  if (x && typeof x === "object") return Object.fromEntries(Object.keys(x as object).sort().map((k) => [k, canon((x as Record<string, unknown>)[k])]));
  return x;
}
/** the first differing paths between two JSON values (for a FAIL message) */
export function jsonDiff(a: unknown, b: unknown, path = "", out: string[] = [], cap = 12): string[] {
  if (out.length >= cap) return out;
  if (a && b && typeof a === "object" && typeof b === "object" && Array.isArray(a) === Array.isArray(b)) {
    const keys = [...new Set([...Object.keys(a as object), ...Object.keys(b as object)])].sort();
    for (const k of keys) jsonDiff((a as Record<string, unknown>)[k], (b as Record<string, unknown>)[k], `${path}/${k}`, out, cap);
    return out;
  }
  if (JSON.stringify(a) !== JSON.stringify(b)) out.push(`${path || "/"}: results ${JSON.stringify(a)?.slice(0, 60)} vs recomputed ${JSON.stringify(b)?.slice(0, 60)}`);
  return out;
}
