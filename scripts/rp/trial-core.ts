/**
 * Shared pure core of the CH-1 and HU-1 input builders and Sentinels (Grok b06 #14: C1-C5, U1-U7). No file system, no engine, no
 * model: every function here is a pure function of its arguments, so the builders and the Sentinels compute the same things the same way.
 *
 * - blankComments: comments to spaces, line breaks kept (line numbers hold).
 * - leakScan / renamePlan: the committed leak-token rule (scripts/rp/leak-tokens.json) over identifiers and string literals (C4, U4).
 * - spans and the line-span rule (U3), label overlap (C1), a line diff for synthetic twins.
 * - Wilson and Newcombe intervals, Youden J (C2); the within-group permutation null (U2).
 * - renderPrompt: one fixed template plus the inputs only (C5, U6).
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

// ------------------------------------------------------------------------------------------------ leak scan (C4, U4)
export interface LeakTokens { tokens: string[]; allow_identifiers: string[]; allow_string_prefixes: string[]; identifier_prefixes?: string[] }
export interface LeakHit { token: string; text: string; kind: "identifier" | "string"; line: number; allowed: boolean }
export interface LeakScan { flagged: boolean; hits: LeakHit[]; tokens_hit: string[] }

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

/** The leak scan of a comment-blanked file. Pure. */
export function leakScan(blanked: string, cfg: LeakTokens): LeakScan {
  const hits: LeakHit[] = []; const allowId = new Set(cfg.allow_identifiers);
  for (const m of blanked.matchAll(STRING_RE)) {
    const s = m[1] ?? m[2] ?? ""; const file = /(?:^|\/)([A-Za-z_$][\w$]*)\.sol$/.exec(s)?.[1];
    const allowed = cfg.allow_string_prefixes.some((p) => s.startsWith(p)) || (!!file && allowId.has(file));
    for (const token of tokenHits(s, cfg.tokens)) hits.push({ token, text: s.slice(0, 80), kind: "string", line: lineAt(blanked, m.index!), allowed });
  }
  const code = blanked.replace(STRING_RE, (m) => " ".repeat(m.length)).replace(BUILTIN_MEMBER, (m) => " ".repeat(m.length));
  for (const m of code.matchAll(/[A-Za-z_$][\w$]*/g)) {
    const id = m[0]; if (KEYWORDS.has(id) || /^u?int\d*$|^bytes\d+$|^u?fixed\d+x\d+$/.test(id)) continue;
    if (m.index! > 0 && /[\w$]/.test(code[m.index! - 1]!)) continue;
    for (const token of tokenHits(id, cfg.tokens)) hits.push({ token, text: id, kind: "identifier", line: lineAt(code, m.index!), allowed: allowId.has(id) });
    for (const pre of cfg.identifier_prefixes ?? []) if (id.startsWith(pre)) hits.push({ token: pre, text: id, kind: "identifier", line: lineAt(code, m.index!), allowed: false });
  }
  const live = hits.filter((h) => !h.allowed);
  return { flagged: live.length > 0, hits, tokens_hit: [...new Set(live.map((h) => h.token))].sort() };
}

// ------------------------------------------------------------------------------------------------ safe renaming (C4, U4)
export interface TopLevel { kind: "contract" | "interface" | "library"; name: string; line: number }
/** contracts, interfaces and libraries declared at brace depth 0 of a comment-blanked file */
export function topLevelNames(blanked: string): TopLevel[] {
  const code = blanked.replace(STRING_RE, (m) => " ".repeat(m.length)); const out: TopLevel[] = []; let depth = 0;
  const re = /\b(?:abstract\s+)?(contract|interface|library)\s+([A-Za-z_$][\w$]*)/y;
  for (let i = 0; i < code.length; i++) {
    const c = code[i]!;
    if (c === "{") depth++; else if (c === "}") depth--;
    else if (depth === 0 && /[a-z]/.test(c) && (i === 0 || !/[\w$]/.test(code[i - 1]!))) {
      re.lastIndex = i; const m = re.exec(code); if (m) { out.push({ kind: m[1] as TopLevel["kind"], name: m[2]!, line: lineAt(code, i) }); i += m[0].length - 1; }
    }
  }
  return out;
}
export type RenamePlan = { status: "renamed"; map: Record<string, string> } | { status: "none"; reason: string } | { status: "unsafe"; reason: string; wanted: string[] };
/**
 * Which names to rename: top-level names with a non-allowed leak hit, to Contract<n> / Interface<n> / Library<n> in declaration order, and
 * identifiers with a marker prefix (identifier_prefixes), to _k<n>.
 * Safe only when the file is self-contained (no import) and no such name occurs inside a string literal (a type hash or a revert
 * message built from it would change). The compile check is the caller's (it needs a compiler).
 */
export function renamePlan(blanked: string, cfg: LeakTokens): RenamePlan {
  const tops = topLevelNames(blanked); const allowId = new Set(cfg.allow_identifiers);
  const leaky = tops.filter((t) => !allowId.has(t.name) && tokenHits(t.name, cfg.tokens).length > 0);
  const code0 = blanked.replace(STRING_RE, (m) => " ".repeat(m.length));
  const marked = [...new Set((code0.match(/(?<![\w$])[A-Za-z_$][\w$]*/g) ?? []).filter((id) => (cfg.identifier_prefixes ?? []).some((p) => id.startsWith(p))))].sort();
  if (!leaky.length && !marked.length) return { status: "none", reason: "no top-level name carries a leak token and no identifier has a marker prefix" };
  const wanted = [...leaky.map((t) => t.name), ...marked];
  if (/(^|[;\s])import\s/.test(blanked.replace(STRING_RE, (m) => " ".repeat(m.length)))) return { status: "unsafe", reason: "the file imports other files (not self-contained)", wanted };
  const strings = [...blanked.matchAll(STRING_RE)].map((m) => m[1] ?? m[2] ?? "");
  const inString = wanted.filter((n) => strings.some((s) => new RegExp(`(^|[^\\w$])${n}([^\\w$]|$)`).test(s)));
  if (inString.length) return { status: "unsafe", reason: `a name to rename occurs inside a string literal: ${inString.join(", ")}`, wanted };
  const used = new Set(blanked.match(/[A-Za-z_$][\w$]*/g) ?? []); const map: Record<string, string> = {}; const next: Record<string, number> = {};
  for (const t of leaky) {
    if (map[t.name]) continue;
    const base = t.kind === "contract" ? "Contract" : t.kind === "interface" ? "Interface" : "Library";
    let n = next[base] ?? 1; while (used.has(`${base}${n}`)) n++; next[base] = n + 1; map[t.name] = `${base}${n}`; used.add(`${base}${n}`);
  }
  for (const id of marked) { if (map[id]) continue; let n = next._k ?? 1; while (used.has(`_k${n}`)) n++; next._k = n + 1; map[id] = `_k${n}`; used.add(`_k${n}`); }
  return { status: "renamed", map };
}
/** whole-identifier replacement outside string literals (strings were checked not to hold the names); line structure unchanged */
export function applyRename(text: string, map: Readonly<Record<string, string>>): string {
  const names = Object.keys(map); if (!names.length) return text;
  const re = new RegExp(`(?<![\\w$])(${names.map((n) => n.replace(/\$/g, "\\$")).join("|")})(?![\\w$])`, "g");
  let out = ""; let last = 0;
  for (const m of text.matchAll(STRING_RE)) { out += text.slice(last, m.index!).replace(re, (x) => map[x] ?? x) + m[0]; last = m.index! + m[0].length; }
  return out + text.slice(last).replace(re, (x) => map[x] ?? x);
}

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

export interface LabelLoc { functions: string[]; lines: number[] }
/** C1: a finding's location overlaps the label when its function is a labelled function or one of its lines is a labelled line */
export function overlapsLabel(f: { function: string | null; lines: readonly number[] }, label: LabelLoc | null): boolean {
  if (!label) return false;
  return (!!f.function && label.functions.includes(f.function)) || f.lines.some((l) => label.lines.includes(l));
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
/** the trial models, as the Agent tool reports them (an optional date suffix allowed) */
export const HAIKU_5_5 = /^claude-haiku-5-5(?:-\d{8})?$/;
export const OPUS_5_5 = /^claude-opus-5-5(?:-\d{8})?$/;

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
