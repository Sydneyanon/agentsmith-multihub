/**
 * The "no source, no number" walker (Grok b06039ef #15 section 8). It fails on any text node holding a digit that is not inside a
 * [data-src] element (num()) once the ALLOW-LIST below is taken out. The allow-list goes to Grok before merge; nothing else passes.
 *   1. times: exactTime "YYYY-MM-DD HH:MM:SS UTC", ISO 8601, and relativeTime "N min/h/d ago";
 *   2. identifiers inside an element marked data-ident: run ids, commits, repository names, worker ids, gate ids, versions;
 *      an identifier is a name, never a count, and is shown as the record gives it.
 * Text inside <script>, <style> and <title> is not checked.
 */
export const ALLOW: Array<[string, RegExp]> = [
  ["exact time", /\b\d{4}-\d\d-\d\d \d\d:\d\d:\d\d UTC\b/g],
  ["ISO time", /\b\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?Z\b/g],
  ["relative time", /\b\d+ (?:min|h|d) ago\b/g],
];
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
