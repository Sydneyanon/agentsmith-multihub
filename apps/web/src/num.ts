import { h } from "./dom.js";
import { exactTime } from "./format.js";

/**
 * "No source, no number" (Grok b06039ef #8 item 1, #15 section 8). Every number a hub panel shows is rendered through num(value, source):
 * the element carries data-src naming where the number came from, a committed file at a commit or a live query at its record time.
 * A missing value, a non-finite one, or one without a source renders "no data", never a digit. The DOM walker in
 * apps/web/test/no-source-walk.ts fails a view on any digit outside a [data-src] element, other than the allow-list it states.
 */
export type Source = { path: string; commit: string | null } | { query: string; generated_at: string | null };
export const srcText = (s: Source): string => ("path" in s ? `${s.path} @ ${s.commit ?? "uncommitted"}` : `${s.query} @ ${s.generated_at ?? "time unknown"}`);

/** named formatters: a number is shown only through one of these */
export const fmt = {
  count: (n: number) => String(Math.round(n)),
  ms: (n: number) => `${Math.round(n)} ms`,
  pct: (n: number) => `${Math.round(n * 100)}%`,
  ordinal: (n: number) => `#${Math.round(n)}`,
} as const;
export type Fmt = keyof typeof fmt;

export function num(value: number | null | undefined, src: Source | null, f: Fmt = "count"): HTMLSpanElement {
  if (value === null || value === undefined || !Number.isFinite(value) || !src) return h("span", { class: "num no-data", "data-src": src ? srcText(src) : "none" }, "no data");
  return h("span", { class: "num", "data-src": srcText(src) }, fmt[f](value));
}

/** a panel header's record time: "updated <time>", or "updated: unknown" when the record carries none */
export const updatedText = (generatedAt: string | null | undefined): string => (generatedAt && !Number.isNaN(Date.parse(generatedAt)) ? `updated ${exactTime(generatedAt)}` : "updated: unknown");

/** per-panel cadence: once a record is older than its cadence, "stale since <record time + cadence>"; null while fresh */
export function staleSince(generatedAt: string | null | undefined, cadenceMs: number, now: Date): string | null {
  const t = generatedAt ? Date.parse(generatedAt) : NaN;
  if (Number.isNaN(t)) return "stale: the record carries no time";
  return now.getTime() - t > cadenceMs ? `stale since ${exactTime(new Date(t + cadenceMs).toISOString())}` : null;
}
