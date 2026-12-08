import { h, type Child } from "./dom.js";
import { exactTime } from "./format.js";

/**
 * "No source, no number" (Grok b06039ef #8 item 1, #15 section 8). Every number a hub panel shows is rendered through num(value, source):
 * the element carries data-src naming where the number came from, a committed file at a commit or a live query at its record time.
 * A missing value, a non-finite one, or one without a source renders "no data", never a digit. The DOM walker in
 * apps/web/test/no-source-walk.ts fails a view on any digit outside a [data-src] element, other than the allow-list it states.
 *
 * A number the page computes (a sum, a difference, a filter count, a maximum, a share) names its derivation: derived(src, "approved + refused")
 * reads "GET /v1/brain @ <t> · derived: approved + refused". A number written in the code itself (a cadence, a cap) is a constant:
 * konst("POLL_MS", "apps/web/src/live.ts"); every such name is on the CONSTANT list in no-source-walk.ts, which the tests enforce.
 */
type SourceBase = { path: string; commit: string | null } | { query: string; generated_at: string | null } | { constant: string; path: string };
export type Source = SourceBase & { derived?: string };
const baseText = (s: Source): string => ("constant" in s ? `constant ${s.constant} in ${s.path}` : "query" in s ? `${s.query} @ ${s.generated_at ?? "time unknown"}` : `${s.path} @ ${s.commit ?? "uncommitted"}`);
export const srcText = (s: Source): string => `${baseText(s)}${s.derived ? ` · derived: ${s.derived}` : ""}`;

/** a live API record as a source: the query and the record's own generated_at (null when the record carries none) */
export function live(query: string, record: unknown): Source {
  const t = record && typeof record === "object" ? (record as { generated_at?: unknown }).generated_at : undefined;
  return { query, generated_at: typeof t === "string" ? t : null };
}
/** a number computed from a source's values: the source, with the derivation named. No source, no number: null stays null. */
export const derived = (src: Source | null, how: string): Source | null => (src ? { ...src, derived: src.derived ? `${src.derived}; ${how}` : how } : null);
/** a number written in the code: its constant's name and file (listed on the CONSTANT list of no-source-walk.ts) */
export const konst = (name: string, path: string): Source => ({ constant: name, path });

/** named formatters: a number is shown only through one of these */
export const fmt = {
  count: (n: number) => String(Math.round(n)),
  /** the value exactly as the record holds it (a probability, a cost, a score) */
  exact: (n: number) => String(n),
  ms: (n: number) => `${Math.round(n)} ms`,
  s: (n: number) => `${n} s`,
  pct: (n: number) => `${Math.round(n * 100)}%`,
  ordinal: (n: number) => `#${Math.round(n)}`,
  plus: (n: number) => `+${Math.round(n)}`,
  usd: (n: number) => `US$${n}`,
  fixed1: (n: number) => n.toFixed(1),
  fixed2: (n: number) => n.toFixed(2),
  /** a share with one decimal: "31.6%" (the Sentinel registry's form) */
  pct1: (n: number) => `${(n * 100).toFixed(1)}%`,
  /** a reward in US dollars, short: "$900", "$50k", "$1.5M" (the Live page's bounty stars) */
  money: (n: number) => (n >= 1e6 ? `$${(n / 1e6).toFixed(1).replace(/\.0$/, "")}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}k` : `$${Math.round(n)}`),
  /** a duration in seconds, short: "45 s", "16 min", "1.2 h" (the Live page's tool timers) */
  dur: (n: number) => (n < 90 ? `${Math.round(n)} s` : n < 5400 ? `${Math.round(n / 60)} min` : `${(n / 3600).toFixed(1)} h`),
} as const;
export type Fmt = keyof typeof fmt;
const ok = (v: number | null | undefined, src: Source | null): v is number => v !== null && v !== undefined && Number.isFinite(v) && !!src;

export function num(value: number | null | undefined, src: Source | null, f: Fmt = "count"): HTMLSpanElement {
  if (!ok(value, src)) return h("span", { class: "num no-data", ...(src ? { "data-src": srcText(src) } : {}) }, "no data");
  return h("span", { class: "num", "data-src": srcText(src!) }, fmt[f](value));
}
/** an identifier (run id, commit, version, gate id, repository, a fixed step label): a name, never a count */
export const ident = (t: string): HTMLSpanElement => h("span", { "data-ident": "" }, t);
/** a fixed step label ("01", "3."): its place in a fixed list, a name and not a count (listed in the report as a decorative ordinal) */
export const stepNo = (n: number, pad = 0, suffix = ""): HTMLSpanElement => ident(`${String(n).padStart(pad, "0")}${suffix}`);
/** text a record carries verbatim (a rule, a reading, a note): shown as the record states it, with that record as its source */
export const recText = (t: Child | Child[], src: Source | null): HTMLSpanElement => h("span", { class: "rec", ...(src ? { "data-src": srcText(src) } : {}) }, ...(Array.isArray(t) ? t : [t]));

// ---- rich text: a sentence whose numbers keep their sources. Pure data (no DOM), so models stay testable; nodes() renders it.
export type NumSeg = { num: number | null | undefined; src: Source | null; f?: Fmt };
export type IdentSeg = { ident: string };
export type RecSeg = { rec: string; src: Source | null };
export type Seg = string | NumSeg | IdentSeg | RecSeg;
export type Rich = Seg[];
export const N = (value: number | null | undefined, src: Source | null, f?: Fmt): NumSeg => (f ? { num: value, src, f } : { num: value, src });
export const I = (t: string): IdentSeg => ({ ident: t });
export const T = (t: string, src: Source | null): RecSeg => ({ rec: t, src });
type Part = Seg | Rich | null | undefined | false;
/** R`${N(3, src)} leads`: a template whose interpolations are segments (never a bare number); plain strings pass through */
export function R(strings: TemplateStringsArray, ...vals: Part[]): Rich {
  const out: Rich = [];
  strings.forEach((s, i) => { if (s) out.push(s); const v = vals[i]; if (v === null || v === undefined || v === false) return; if (Array.isArray(v)) out.push(...v); else out.push(v); });
  return out;
}
const segText = (s: Seg): string => (typeof s === "string" ? s : "num" in s ? (ok(s.num, s.src) ? fmt[s.f ?? "count"](s.num) : "no data") : "ident" in s ? s.ident : s.rec);
/** the same words as plain text (for tests, aria-labels and the string-returning model fields) */
export const plainOf = (r: Rich): string => r.map(segText).join("");
/** "3 leads" / "1 lead": the count keeps its source */
export const pl = (n: NumSeg, word: string): Rich => [n, ` ${word}${n.num === 1 ? "" : "s"}`];
/** join the parts that exist (a falsy part is left out, like [a, b].filter(Boolean).join(sep)) */
export const joinR = (parts: Array<Rich | null | undefined | false>, sep: string): Rich => parts.filter((p): p is Rich => !!p).flatMap((p, i) => (i ? [sep, ...p] : p));
/** render rich text: numbers through num(), identifiers marked, record text with its source; `text` may wrap plain words (explain) */
export function nodes(r: Rich, text: (t: string) => Child[] = (t) => [t]): Array<Node | string> {
  return r.flatMap((s): Child[] => (typeof s === "string" ? text(s) : "num" in s ? [num(s.num, s.src, s.f)] : "ident" in s ? [ident(s.ident)] : [recText(s.rec, s.src)]))
    .filter((c): c is Node | string => typeof c === "string" || (typeof c === "object" && !!c));
}

/** a panel header's record time: "updated <time>", or "updated: unknown" when the record carries none */
export const updatedText = (generatedAt: string | null | undefined): string => (generatedAt && !Number.isNaN(Date.parse(generatedAt)) ? `updated ${exactTime(generatedAt)}` : "updated: unknown");

/** per-panel cadence: once a record is older than its cadence, "stale since <record time + cadence>"; null while fresh */
export function staleSince(generatedAt: string | null | undefined, cadenceMs: number, now: Date): string | null {
  const t = generatedAt ? Date.parse(generatedAt) : NaN;
  if (Number.isNaN(t)) return "stale: the record carries no time";
  return now.getTime() - t > cadenceMs ? `stale since ${exactTime(new Date(t + cadenceMs).toISOString())}` : null;
}
