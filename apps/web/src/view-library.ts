import { h } from "./dom.js";
import { plural } from "./format.js";
import { describeError } from "./api.js";

/**
 * "What it doesn't understand yet": the understanding map of the Security Knowledge Library (GET /v1/brain/library), in plain English,
 * with the records behind "Show the records". Same rules as the rest of the Brain tab: every number is a count of stored records; a
 * level is derived from study records by fixed thresholds and is never a score; synthetic practice pairs never count as real; nothing
 * is called understood on real code without a development-pool loop, and nothing higher exists without a blind test.
 */
export interface LibraryRow {
  class: string; level: string; why: string; engines_claiming: string[];
  evidence: { real_pairs: number; synthetic_pairs: number; caught: number; false_alarms: number; dev_pool_support: string[] };
  engines: Record<"structural" | "slither", { detected: number; missed: number; quiet: number; false_alarm: number; not_run: number }>;
  supplementary: { entries: number; studied: number; by_tier: Record<string, number> }; not_studied: number; entries: string[]; entries_total: number; lesson: string;
}
export interface Library {
  version: string; rule: string;
  summary: { entries: number; by_source_and_tier: Record<string, number>; real_pairs: number; synthetic_pairs: number; withheld_pairs: Array<{ entry: string; note: string }>;
    study: { structural: string; slither: string; versions_studied: number; slither_ran: number; slither_abstained: number };
    sources: Array<{ id: string; repository: string; commit: string; licence: string }>; verified_source_fetch: string;
    rules: { understanding: string; thresholds: { min_real_pairs: number; needs_research_below: number; understood_at_least: number } } };
  map: LibraryRow[];
  lessons: Array<{ id: string; class: string; observed: string; action: string; check: string }>;
  proposals: Array<{ id: string; rank: number; kind: string; class: string; idea: string; ready: boolean; ready_rule: string; next_step: string; entries: string[]; lessons: string[] }>;
}
export function isLibrary(x: unknown): x is Library { return !!x && typeof x === "object" && Array.isArray((x as Library).map) && Array.isArray((x as Library).proposals) && !!(x as Library).summary; }

/**
 * How the Library's record arrived: loaded, or failed with a reason. A failure is shown on the page as an error, never as an empty or
 * missing library (owner, 2026-12-03: "show a clear error when Library data fails to load").
 */
export type LibraryLoad = { ok: true; library: Library } | { ok: false; title: string; detail: string };
export async function loadLibrary(get: () => Promise<unknown>): Promise<LibraryLoad> {
  try {
    const v = await get();
    return isLibrary(v) ? { ok: true, library: v } : { ok: false, title: "Unreadable reply", detail: "The server answered, but not with a library record." };
  } catch (e) { const d = describeError(e); return { ok: false, title: d.title, detail: d.detail }; }
}
/** The error shown in place of the Library when its record could not be loaded. */
export function libraryLoadError(load: Extract<LibraryLoad, { ok: false }>): HTMLElement {
  return h("div", { class: "state state-error bn-library-error", role: "alert" },
    h("strong", {}, `The Security Knowledge Library could not be loaded: ${load.title}.`),
    h("p", {}, `${load.detail} This is a loading failure, not an empty library. The page tries again at its next refresh.`));
}

export const CLASS_PLAIN: Record<string, string> = {
  reentrancy: "being called back before it updates its books (reentrancy)", "access-control": "anyone being able to use a function meant for the owner (access control)",
  initializer: "a set-up function that can be run again (initialisation)", "unchecked-call": "ignoring whether a payment or call failed (unchecked calls)",
  arithmetic: "numbers that wrap around or lose precision (arithmetic)", "price-manipulation": "prices that can be pushed around within one transaction (price manipulation)",
  "token-accounting": "token balances that drift from the real ones (token accounting)", "business-logic": "rules of the protocol that can be gamed (business logic)",
  "arbitrary-call": "letting a caller make the contract call anything (arbitrary calls)", "input-validation": "trusting inputs it should check (input validation)",
  "signature-replay": "signatures that can be reused (signature replay)", "bad-randomness": "randomness that can be predicted (bad randomness)",
  "denial-of-service": "being blocked from working (denial of service)", "front-running": "being raced by someone who saw the transaction first (front-running)",
  "time-manipulation": "relying on block time (time manipulation)", "short-addresses": "malformed short addresses", other: "other kinds", unclassified: "incidents not yet sorted by kind",
};
export const LEVEL_PLAIN: Record<string, string> = {
  "insufficient evidence": "not enough real examples to judge", "needs research": "mostly misses it", weak: "catches some, or raises false alarms",
  "understood (synthetic and library)": "catches it on library examples (not yet shown on real code)", "understood on real code": "catches it on real development code (no blind test yet)",
};
const plainClass = (c: string) => CLASS_PLAIN[c] ?? c;

/** A few plain lines for "How it's getting better". */
export function understandingLines(l: Library): HTMLElement {
  const s = l.summary; const min = s.rules.thresholds.min_real_pairs;
  const judged = l.map.filter((r) => r.level !== "insufficient evidence" && r.class !== "unclassified");
  const out: HTMLElement[] = [];
  out.push(h("p", { class: "bn-text" }, h("b", {}, "What it doesn't understand yet. "),
    judged.length ? `${plural(judged.length, "kind")} of bug can be judged; the rest need more real examples.`
      : `It cannot yet judge any kind of bug in its library: for every kind it has fewer than ${min} real before-and-after examples (a vulnerable version and its fix) to learn from.`,
    ` Real before-and-after examples: ${s.real_pairs}. Practice pairs we wrote ourselves: ${s.synthetic_pairs} (they never count as real).`));
  const bits = Object.entries(s.by_source_and_tier).map(([k, n]) => `${n} ${k.startsWith("smartbugs") ? "SmartBugs contracts (vulnerable version only)" : k.startsWith("defihacklabs") ? "DeFiHackLabs incidents (explanations; the exploit code is a reference and is never run)" : k.startsWith("synthetic") ? "practice pairs" : k}`);
  out.push(h("p", { class: "bn-text" }, `Its library: ${plural(s.entries, "entry")}: ${bits.join(", ")}.`));
  const seen = l.map.filter((r) => r.supplementary.studied > 0 && r.engines_claiming.length).sort((a, b) => b.supplementary.studied - a.supplementary.studied).slice(0, 4);
  const items = l.map.filter((r) => r.level !== "insufficient evidence").map((r) => `${upper(plainClass(r.class))}: ${LEVEL_PLAIN[r.level] ?? r.level}.`);
  for (const r of seen) { const st = r.engines.structural; const sl = r.engines.slither; const sv = st.detected + st.missed; const lv = sl.detected + sl.missed;
    items.push(`${upper(plainClass(r.class))}: on ${plural(r.supplementary.studied, "vulnerable library contract")} the structural analyzer flagged ${st.detected} of ${sv}${lv ? ` and Slither ${sl.detected} of ${lv}` : ", Slither not run"}. Without fixed versions this cannot show understanding.`); }
  const none = l.map.filter((r) => !r.engines_claiming.length && r.class !== "unclassified" && r.entries_total > 0).map((r) => plainClass(r.class));
  if (none.length) items.push(`No engine even looks for: ${none.slice(0, 5).join("; ")}${none.length > 5 ? `; and ${none.length - 5} more` : ""}.`);
  if (items.length) out.push(h("ul", { class: "bn-lines" }, ...items.map((t) => h("li", {}, t))));
  const top = l.proposals.slice(0, 3);
  if (top.length) out.push(h("p", { class: "bn-text" }, h("b", {}, "What it needs most: "), top.map((p) => `${p.kind === "intake" ? "real before-and-after examples of" : p.kind === "specialist" ? "a new specialist for" : "better rules for"} ${plainClass(p.class)}${p.ready ? " (enough evidence to build)" : ""}`).join("; "), "."));
  return h("div", { class: "bn-understanding" }, ...out);
}
const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** The records behind the lines: the map, the proposals, and where the material came from. */
export function libraryPanel(l: Library | null | undefined): HTMLElement {
  if (!l) return h("p", { class: "bn-none" }, "The library's understanding map is not available from this release.");
  const t = l.summary.rules.thresholds; const s = l.summary;
  return h("div", { class: "bn-library" },
    h("p", { class: "bn-text" }, h("b", {}, l.rule)),
    h("p", { class: "small muted" }, `Rules ${s.rules.understanding}: a kind of bug needs at least ${t.min_real_pairs} studied real pairs (tier T1 reproduced or T2 accepted with a fix) before it is judged; "needs research" below ${t.needs_research_below * 100}% caught; "understood" at ${t.understood_at_least * 100}% caught with no false alarm on a fixed version.`),
    h("h4", {}, "Understanding map · one row per kind of bug"),
    h("div", { class: "table-wrap" }, h("table", { class: "bn-table" },
      h("thead", {}, h("tr", {}, ...["kind", "level", "real pairs", "practice pairs", "structural on vulnerable", "Slither on vulnerable", "entries"].map((x) => h("th", {}, x)))),
      h("tbody", {}, ...l.map.map((r) => h("tr", { "data-class": r.class },
        h("td", {}, r.class), h("td", {}, h("span", { class: "badge" }, r.level)), h("td", {}, String(r.evidence.real_pairs)), h("td", {}, String(r.evidence.synthetic_pairs)),
        h("td", {}, r.engines_claiming.includes("structural") ? `${r.engines.structural.detected}/${r.engines.structural.detected + r.engines.structural.missed}` : "does not look"),
        h("td", {}, r.engines_claiming.includes("slither") ? (r.engines.slither.detected + r.engines.slither.missed ? `${r.engines.slither.detected}/${r.engines.slither.detected + r.engines.slither.missed}` : "NOT RUN") : "does not look"),
        h("td", {}, String(r.entries_total))))))),
    h("h4", {}, "Proposals · ranked by fixed rules, each citing entries and a lesson"),
    ...l.proposals.map((p) => h("p", { class: "small" }, h("b", {}, `${p.rank}. ${p.id} `), h("span", { class: "badge" }, p.ready ? "READY TO BUILD" : "NOT READY"), ` ${p.idea}`,
      h("span", { class: "muted" }, ` · next: ${p.next_step} · cites ${p.entries.slice(0, 4).join(", ")}${p.entries.length > 4 ? ", ..." : ""} · lesson ${p.lessons.join(", ")}`))),
    h("h4", {}, "Lessons · what the records say, with how a later map will show progress"),
    ...l.lessons.map((x) => h("p", { class: "small" }, h("b", {}, `${x.id} `), x.observed, h("span", { class: "muted" }, ` · next: ${x.action} · check: ${x.check}`))),
    h("h4", {}, "Where the material came from"),
    ...s.sources.map((x) => h("p", { class: "small" }, `${x.repository} @ ${x.commit.slice(0, 7)} (${x.licence})`)),
    h("p", { class: "small muted" }, `Verified contract source: ${s.verified_source_fetch}`),
    ...s.withheld_pairs.map((w) => h("p", { class: "small muted" }, `Withheld pair ${w.entry}: ${w.note}`)),
    h("p", { class: "small muted" }, `Studied ${plural(s.study.versions_studied, "contract version")} with ${s.study.structural}; ${s.study.slither}: ${s.study.slither_ran} ran, ${s.study.slither_abstained} could not compile.`));
}
