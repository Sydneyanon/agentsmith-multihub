/**
 * The "no source, no number" walker (Grok b06039ef #15 section 8). It fails on any text node holding a digit that is not inside a
 * [data-src] element (num()) once the ALLOW-LIST below is taken out. The allow-list goes to Grok before merge; nothing else passes.
 *   1. times: exactTime "YYYY-MM-DD HH:MM:SS UTC", ISO 8601, and relativeTime "N min/h/d ago";
 *   2. identifiers inside an element marked data-ident: run ids, commits, repository names, worker ids, gate ids, versions;
 *      an identifier is a name, never a count, and is shown as the record gives it. Decorative ordinals (a step label "01", "3.",
 *      "3 Checks", a replay frame index, "phase 1", tiers "T1"/"T2") are marked data-ident too: they name a fixed place, not a count;
 *   3. calendar dates ("2026-12-05", "5 Oct 2026"): a time, like (1).
 * A hard-coded number shown in text carries konst(name, path): its data-src reads "constant <name> in <path>", and <name> must be in
 * CONSTANT below with the reason it is fixed in code rather than read from a record.
 * Text inside <script>, <style> and <title> is not checked.
 */
// date parts: year 2020-2099, month 01-12, day 01-31, hour 00-23, minute and second 00-59 (Grok 13 C edit 2)
const Y = "20[2-9]\\d", MO = "(?:0[1-9]|1[0-2])", D = "(?:0[1-9]|[12]\\d|3[01])", HMS = "(?:[01]\\d|2[0-3]):[0-5]\\d:[0-5]\\d";
const MON = "(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)";
/** an ISO 8601 record time as the API serves it (toISOString), whole */
export const ISO_TIME = new RegExp(`^${Y}-${MO}-${D}T${HMS}(?:\\.\\d{1,3})?Z$`);
export const ALLOW: Array<[string, RegExp]> = [
  ["exact time", new RegExp(`\\b${Y}-${MO}-${D} ${HMS} UTC\\b`, "g")],
  ["ISO time", new RegExp(`\\b${Y}-${MO}-${D}T${HMS}(?:\\.\\d{1,3})?Z\\b`, "g")],
  // relativeTime (format.ts) is the only producer, and is on the static allow-list; any N is accepted (Grok 13 C edit 2)
  ["relative time", /\b\d+ (?:min|h|d) ago\b/g],
  ["calendar date", new RegExp(`\\b${Y}-${MO}-${D}\\b`, "g")],
  ["day date", new RegExp(`\\b(?:[1-9]|0[1-9]|[12]\\d|3[01]) ${MON} ${Y}\\b`, "g")],
];

/** Hard-coded numbers that may be shown, each with its name (as konst() gives it) and why it lives in code. */
export const CONSTANT: Array<[string, string]> = [
  ["ITEMS_CAP", "view-brain.ts: the Brain stage page lists at most 40 items; a display limit chosen by the page, stated so the reader knows the list is cut"],
  ["PROGRESS_DAYS", "view-brain.ts: the progress table shows the last 30 days; a display window chosen by the page"],
  ["MIN_REASONING", "view-brain.ts: the verdict form asks for at least 10 characters of reasoning; the same minimum the API enforces"],
  ["started_last_24h", "view-brain.ts (field of view-autopilot.ts Autopilot.control): the autopilot record's started_last_24h field is defined over 24 hours; the window is the field's definition, not data"],
  ["interval95", "view-brain.ts: the engine evaluation's interval is a 95% interval by definition (types.ts EvalMeasurement.interval95)"],
  ["ENGINE_NAMES", "pipeline.ts: the pipeline has five engines, named in code (ENGINE_NAMES)"],
  ["ACTIVE_DAYS", "view-brain.ts (stage status hints, a tooltip): \"active\" means records in the last 7 days; the window is the API's status rule (apps/api/src/brain/limits.ts ACTIVE_DAYS, used by brain.ts), checked equal by test"],
  ["intervalMs", "live.ts: the panel's refresh cadence, set in code (REFRESH_MS or the page's intervalMs)"],
];
/** the constant names cited by data-src under root ("constant <name> in <path>") */
export function constantsCited(root: ParentNode): string[] {
  const out = new Set<string>();
  root.querySelectorAll("[data-src]").forEach((e) => { const m = /^constant (\S+) in /.exec(e.getAttribute("data-src") ?? ""); if (m) out.add(m[1]!); });
  return [...out].sort();
}

// ---- the values the walker checks (Grok 13 C edit 1): a source follows the grammar, a number is one formatter shape, an identifier a named shape

/** a live query: one or more "GET /v1/..." (comma-separated when a number is computed from several records) */
const QUERY = /^GET \/[^\s,@·;]+(?:, GET \/[^\s,@·;]+)*$/;
/** a repository path: no spaces, with at least one "/" or a file extension */
const PATH = /^(?=[\w.\-/]*(?:\/|\.[A-Za-z]{1,5}$))[\w.\-/]+$/;
const COMMIT = /^(?:[0-9a-f]{7,40}|uncommitted)$/;
/**
 * The data-src grammar (num.ts srcText):
 *   constant <NAME> in <path>[ (<where in the file>)]   NAME on the CONSTANT list
 *   <query> @ <ISO time | "time unknown">               query: GET /v1/... (comma-separated when several records)
 *   <path> @ <commit | "uncommitted">                   several committed files are joined by "; "
 * each optionally followed by " · derived: <how>" with a non-empty how. Returns why a value fails, or null when it conforms.
 */
export function sourceProblem(v: string | null): string | null {
  if (v === null) return "no data-src";
  const cut = v.indexOf(" · derived:"); const base = cut < 0 ? v : v.slice(0, cut);
  if (cut >= 0 && !/^ · derived: \S/.test(v.slice(cut))) return "empty derivation";
  if (!base.trim()) return "empty source";
  const k = /^constant (\S+) in (\S+)(?: \([^()]+\))?$/.exec(base);
  if (k) return !CONSTANT.some(([n]) => n === k[1]) ? `constant ${k[1]} is not on the CONSTANT list` : PATH.test(k[2]!) ? null : `constant ${k[1]} names no path`;
  const parts = base.split("; ");
  for (const part of parts) {
    const at = part.lastIndexOf(" @ "); if (at < 0) return `not a source: ${part}`;
    const what = part.slice(0, at), when = part.slice(at + 3);
    if (QUERY.test(what)) {
      if (parts.length > 1) return "a query is not joined with \"; \"";
      if (when !== "time unknown" && !ISO_TIME.test(when)) return `query time is not an ISO time: ${when}`;
    } else if (PATH.test(what)) { if (!COMMIT.test(when)) return `not a commit: ${when}`; } else return `neither a query nor a path: ${what}`;
  }
  return null;
}

/** the text each named formatter of num.ts (fmt) produces; a .num element holds exactly one of these, or "no data" */
const INT = "-?\\d+", DEC = "-?\\d+(?:\\.\\d+)?(?:e[-+]?\\d+)?";
export const FMT_SHAPE: Record<string, RegExp> = {
  count: new RegExp(`^${INT}$`), exact: new RegExp(`^${DEC}$`), ms: new RegExp(`^${INT} ms$`), s: new RegExp(`^${DEC} s$`), pct: new RegExp(`^${INT}%$`),
  ordinal: new RegExp(`^#${INT}$`), plus: new RegExp(`^\\+${INT}$`), usd: new RegExp(`^US\\$${DEC}$`), fixed1: /^-?\d+\.\d$/, fixed2: /^-?\d+\.\d\d$/, pct1: /^-?\d+\.\d%$/, money: /^\$\d+(?:\.\d)?[kM]?$/, dur: /^\d+(?:\.\d)? (?:s|min|h)$/,
};
export const NO_DATA = "no data";

/**
 * Named identifier shapes. In a [data-ident] text node, every token (split on spaces and , ; · ( ) …) that holds a digit must be one
 * of these. An identifier is a name, never a count: a percent, a decimal or a number followed by a word fails.
 */
export const IDENT_SHAPE: Array<[string, RegExp]> = [
  ["hex run id or commit", /^[0-9a-f]{7,64}$/],
  ["uuid", /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/],
  ["repository slug or path", /^[\w.\-]*\/[\w.\-/]*(?::\d+(?:-\d+)?)?$/],
  ["file and line", /^[\w.\-]+\.[A-Za-z]{1,5}(?::\d+(?:-\d+)?)?$/],
  ["gate id", /^G\d+$/],
  ["version", /^v\d+(?:\.\d+)*$/],
  ["release number", /^\d+\.\d+\.\d+$/],
  ["tier", /^T\d$/],
  ["record name (LX-0001, worker-7, structural-2.3.1, X-STATE-SEQUENCE@2-experiment)", /^[A-Za-z][\w.\-@]*$/],
  ["step label (01, 3.) or phase number (phase 1)", /^\d{1,2}\.?$/],
  ["contest name (2025-11-brix-money): a past contest's dated name, as the hunt engine's target folder gives it", /^20\d\d-(?:0[1-9]|1[0-2])-[a-z][\w.\-]*$/],
];
const COUNT_WITH_NOUN = /(?:^|[^\w.\-/:])\d+(?:\.\d+)? [A-Za-z]{2,}/;
export function identProblem(t: string): string | null {
  if (/\d\s*%/.test(t)) return "a percent";
  if (COUNT_WITH_NOUN.test(t)) return "a count with a noun";
  for (const tok of t.split(/[\s,;·()…]+/)) {
    const x = tok.replace(/:$/, ""); if (!/\d/.test(x)) continue;
    if (/^-?\d+\.\d+$/.test(x)) return `a decimal: ${x}`;
    if (!IDENT_SHAPE.some(([, re]) => re.test(x))) return `not an identifier shape: ${x}`;
  }
  return null;
}

const where = (el: Element) => `${el.tagName.toLowerCase()}${typeof el.className === "string" && el.className ? `.${el.className.split(" ")[0]}` : ""}`;
const residue = (t: string) => { for (const [, re] of ALLOW) t = t.replace(re, ""); return t; };
/** an API route named in a tooltip ("GET /v1/brain/library", the scoreboard cards' source line): a name, not a number */
const API_ROUTE = /\/v\d+(?:\/[\w\-{}:]+)+/g;
const cut = (t: string) => t.trim().slice(0, 60);

/**
 * Every problem under root, one "<element>: <text>" line each; an empty list means the view is clean:
 *   - a text node holding a digit outside [data-src] and [data-ident], once the ALLOW-list shapes are taken out;
 *   - a [data-src] value outside the grammar (sourceProblem): "none", empty, "x" and the like fail;
 *   - a .num element whose text is not one formatter shape; a .no-data element that does not hold exactly "no data";
 *   - a [data-ident] text node that is not a named identifier shape (identProblem);
 *   - a title attribute (a hover tooltip) holding a digit outside the ALLOW-list shapes, unless its own element carries a source
 *     that follows the grammar (the source covers the tooltip as it covers the text); an API route ("/v1/brain") in a tooltip is a
 *     name (Grok 13 C edit 3).
 * Residual for batch 2: aria-label is not checked yet (the canvas label is the one allow-listed case of the static check).
 */
export function strayDigits(root: ParentNode): string[] {
  const out: string[] = []; const doc = (root as Node).ownerDocument ?? (root as Document);
  const walker = doc.createTreeWalker(root as Node, 4 /* NodeFilter.SHOW_TEXT */);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement; if (!el || el.closest("script,style,title,[data-src]")) continue;
    const text = n.textContent ?? "";
    if (el.closest("[data-ident]")) { const p = identProblem(text); if (p) out.push(`${where(el)} [data-ident: ${p}]: ${cut(text)}`); }
    else if (/\d/.test(residue(text))) out.push(`${where(el)}: ${cut(text)}`);
  }
  const els = [...((root as Element).getAttribute ? [root as Element] : []), ...root.querySelectorAll("*")];
  for (const el of els) {
    if (el.closest("script,style,title")) continue;
    const t = el.textContent ?? "";
    if (el.hasAttribute("data-src")) { const p = sourceProblem(el.getAttribute("data-src")); if (p) out.push(`${where(el)} [data-src: ${p}]: ${cut(t)}`); }
    if (el.classList.contains("no-data")) { if (t !== NO_DATA) out.push(`${where(el)} [.no-data must hold exactly "no data"]: ${cut(t)}`); }
    else if (el.classList.contains("num") && !Object.values(FMT_SHAPE).some((re) => re.test(t))) out.push(`${where(el)} [.num is not a formatter shape]: ${cut(t)}`);
    const title = el.getAttribute("title"); if (title && /\d/.test(residue(title).replace(API_ROUTE, "")) && !(el.hasAttribute("data-src") && !sourceProblem(el.getAttribute("data-src")))) out.push(`${where(el)} [title]: ${cut(title)}`);
  }
  return out;
}
