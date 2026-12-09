import { h, type Child } from "./dom.js";

/**
 * Plain-English helpers shared by every page.
 *
 *  - `explain(text)` returns the same words with jargon terms wrapped in a tap/hover/focus explanation, and record codes
 *    (LX-0004, EXP-0002, R-0001 ...) shrunk to small grey text and marked as identifiers (data-ident: a record code is a name, not a
 *    count). It never changes the words or invents a number.
 *  - `PAGE_BLURB` is the one-line "what is this page" shown at the top of each page.
 *  - `SENTINEL_VERDICT` turns the reviewer's fixed verdict words into plain sentences (unknown values are shown as they are).
 *
 * Explanations work without a mouse: the term is focusable, and the explanation shows on hover and on focus/tap (see .gl in styles.css).
 */
export const GLOSSARY: Array<[RegExp, string]> = [
  [/\bStructural(?: engine| analyzer)?\b/g, "Structural: reads the contract's code for known bad patterns. The only engine that runs on its own in production."],
  [/\bSlither\b/g, "Slither: an open-source scanner for Solidity contracts. Needs the right compiler version installed to run."],
  [/\bWeirdness\b/g, "Weirdness: an experimental engine that raises questions about odd code. Development only."],
  [/\bAPEX\b/g, "APEX: an engine that works on deployed contracts. Today it runs for one approved target only."],
  [/\bFoundry\b/g, "Foundry: a tool that turns a suspected bug into a real exploit test, to prove it."],
  [/\bSentinel\b/g, "Sentinel: the independent checker. A change only counts as an improvement once Sentinel has re-checked the numbers itself."],
  [/\bsolc(?: \d[\w.]*)?/g, "solc: the Solidity compiler. Older contracts need older compiler versions."],
  [/\bpragma\b/gi, "pragma: the line in a contract that says which compiler version it needs."],
  [/\bcompiler pins?\b/gi, "compiler pin: installing one exact compiler version so a tool can build older contracts."],
  [/\bconstructor(?:-argument)?\b/gi, "constructor: the setup function a contract runs once when it is deployed."],
  [/\bopt-in\b/gi, "opt-in: a switch that stays off until you turn it on."],
  [/\bfalse alarms?\b/gi, "false alarm: the engine flagged a bug that is not there."],
  [/\bfalse positives?\b/gi, "false positive: the engine flagged a bug that is not there."],
  [/\brecall\b/gi, "recall: of the real bugs that exist, the share the engine found."],
  [/\bpreregist(?:ered|ration)\b/gi, "preregistered: the test and pass mark were written down and saved before anyone looked at the results."],
  [/\bunseen (?:data|half|material|examples?)\b/gi, "unseen: examples the engine change was never built or tuned on, so passing them is fair evidence."],
  [/\bdevelopment (?:half|data|set)\b/gi, "development data: the examples used while building the change. Passing these proves little by itself."],
  [/\bbaseline\b/gi, "baseline: the engine's results before the change, saved so the change can be compared fairly."],
  [/\bcandidate\b/gi, "candidate: a proposed engine change that has not been approved."],
  [/\bshadow leads?\b/gi, "shadow lead: a suspected bug the candidate reported on the side. It is not counted as a finding."],
  [/\bSWC-\d+\b/g, "SWC: the public list of known smart-contract weakness types."],
  [/\bunchecked[- ]call\b/gi, "unchecked call: the contract ignores whether a call to another contract failed."],
  [/\bERC-20\b/g, "ERC-20: the standard interface for tokens."],
  [/\bhold-?out\b|\bheld-?out\b/gi, "held out: examples kept secret from the engines so the score can't be gamed."],
];
export const CODE_RE = /\b(?:LX|EXP|D|R)-\d{4}(?:-[a-z]+)?\b/g;

interface Hit { at: number; end: number; kind: "gl" | "code"; text: string; note?: string }
/** Find non-overlapping glossary and code matches, earliest and then longest first. Pure, so it can be tested. */
export function findTerms(text: string, limitPerTerm = 1): Hit[] {
  const hits: Hit[] = []; const seen = new Map<string, number>();
  for (const m of text.matchAll(CODE_RE)) hits.push({ at: m.index!, end: m.index! + m[0].length, kind: "code", text: m[0] });
  for (const [re, note] of GLOSSARY) {
    re.lastIndex = 0;
    for (const m of text.matchAll(new RegExp(re.source, re.flags))) {
      const key = note; const n = seen.get(key) ?? 0; if (n >= limitPerTerm) break; seen.set(key, n + 1);
      hits.push({ at: m.index!, end: m.index! + m[0].length, kind: "gl", text: m[0], note });
    }
  }
  hits.sort((a, b) => a.at - b.at || b.end - a.end);
  const out: Hit[] = []; let edge = 0;
  for (const x of hits) if (x.at >= edge) { out.push(x); edge = x.end; }
  return out;
}

/** The text with jargon explained and codes shrunk. Safe: built from text nodes only. */
export function explain(text: string | null | undefined): Child[] {
  if (!text) return [];
  const out: Child[] = []; let at = 0;
  for (const x of findTerms(text)) {
    if (x.at > at) out.push(text.slice(at, x.at));
    out.push(x.kind === "code" ? h("small", { class: "code-tag", "data-ident": "" }, x.text) : h("span", { class: "gl", tabindex: 0, role: "note", title: x.note ?? null, "data-note": x.note ?? null }, x.text));
    at = x.end;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}
export const p = (text: string, cls = ""): HTMLElement => h("p", cls ? { class: cls } : {}, ...explain(text));

export const SENTINEL_VERDICT: Record<string, string> = {
  confirmed: "The independent reviewer confirms the result.",
  "confirmed-with-limits": "The independent reviewer confirms the result, but only within stated limits.",
  rejected: "The independent reviewer rejects the claim.",
  insufficient: "Not enough data to judge.",
};
export const verdictText = (v: string): string => SENTINEL_VERDICT[v] ?? v;

/** What each page is, in one plain line. The first words say what you can do with the page. */
export const PAGE_BLURB: Record<string, string> = {
  mission: "Where new bounty programmes come from, which one is being worked on, and the whole pipeline from finding a programme to learning from the result.",
  bounties: "Every bounty programme found, ranked. Collecting a programme never starts research on its own: that needs your approval.",
  review: "What is waiting for you: investigations to approve, and suspected bugs that need your verdict. Nothing is submitted for you.",
  engines: "The engine scoreboard: what each of the five engines has been measured to catch, from saved evidence. It shows measurements only; it does not judge or approve changes.",
  // the spark window is the record's window_hours, stated on the page from the record; the blurb does not repeat it as a typed-in number
  brain: "The Brain's records: suspected bugs it raised, how they were checked, what was proved, and what it learned. Each bright spark is a record written in the time window the page states.",
  loop: "The whole system step by step, the improvement loop and its full record: experiments, weaknesses, lessons and priorities. Read-only.",
  engine: "The whole engine on one page: the loop as a living picture, where suspected bugs drop out, whether it is getting better, and which engines have measured results. Read-only.",
  council: "A private chat room with Claude, Grok and GPT. It is a side channel for ideas and is not part of the bug-finding pipeline.",
};
export const blurb = (id: string): HTMLElement => h("p", { class: "muted page-blurb" }, ...explain(PAGE_BLURB[id] ?? ""));
