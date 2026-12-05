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
export const ALLOW: Array<[string, RegExp]> = [
  ["exact time", /\b\d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC\b/g],
  ["ISO time", /\b\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z\b/g],
  ["relative time", /\b\d+ (?:min|h|d) ago\b/g],
  ["calendar date", /\b\d{4}-\d\d-\d\d\b/g],
  ["day date", /\b\d{1,2} (?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec) \d{4}\b/g],
];

/** Hard-coded numbers that may be shown, each with its name (as konst() gives it) and why it lives in code. */
export const CONSTANT: Array<[string, string]> = [
  ["ITEMS_CAP", "view-brain.ts: the Brain stage page lists at most 40 items; a display limit chosen by the page, stated so the reader knows the list is cut"],
  ["PROGRESS_DAYS", "view-brain.ts: the progress table shows the last 30 days; a display window chosen by the page"],
  ["MIN_REASONING", "view-brain.ts: the verdict form asks for at least 10 characters of reasoning; the same minimum the API enforces"],
  ["started_last_24h", "view-brain.ts (field of view-autopilot.ts Autopilot.control): the autopilot record's started_last_24h field is defined over 24 hours; the window is the field's definition, not data"],
  ["interval95", "view-brain.ts: the engine evaluation's interval is a 95% interval by definition (types.ts EvalMeasurement.interval95)"],
  ["ENGINE_NAMES", "pipeline.ts: the pipeline has five engines, named in code (ENGINE_NAMES)"],
  ["intervalMs", "live.ts: the panel's refresh cadence, set in code (REFRESH_MS or the page's intervalMs)"],
];
/** the constant names cited by data-src under root ("constant <name> in <path>") */
export function constantsCited(root: ParentNode): string[] {
  const out = new Set<string>();
  root.querySelectorAll("[data-src]").forEach((e) => { const m = /^constant (\S+) in /.exec(e.getAttribute("data-src") ?? ""); if (m) out.add(m[1]!); });
  return [...out].sort();
}
export function strayDigits(root: ParentNode): string[] {
  const out: string[] = []; const doc = (root as Node).ownerDocument ?? (root as Document);
  const walker = doc.createTreeWalker(root as Node, 4 /* NodeFilter.SHOW_TEXT */);
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const el = n.parentElement; if (!el || el.closest("script,style,title,[data-src],[data-ident]")) continue;
    let t = n.textContent ?? ""; for (const [, re] of ALLOW) t = t.replace(re, "");
    if (/\d/.test(t)) out.push(`${el.tagName.toLowerCase()}${el.className ? `.${String(el.className).split(" ")[0]}` : ""}: ${(n.textContent ?? "").trim().slice(0, 60)}`);
  }
  return out;
}
