/**
 * Forge link: understanding map -> weaknesses -> ranked proposals (each citing entries and lessons) -> candidates qualified on the
 * library's vulnerable/fixed pairs with the Forge's rejection-on-regression rule (qualify.ts recordOf). Pure and deterministic.
 *
 * Ranking (fixed): classes with enough evidence first, weakest first (needs research, then weak), more pairs first; then intake
 * proposals for classes with insufficient evidence, the class with the most vulnerable versions the engines missed first.
 * `ready` means enough evidence to BUILD a candidate and qualify it: a build proposal for a class with at least READY_MIN_PAIRS studied
 * T1/T2 pairs. An intake proposal is never ready to build; its next step is to find material.
 */
import { recordOf, type QualificationRecord } from "../brain/forge/qualify.js";
import { MIN_REAL_PAIRS, type MapRow } from "./understanding.js";

export const PROPOSAL_RULES_VERSION = "library-proposals/2026-12-03";
export const READY_MIN_PAIRS = MIN_REAL_PAIRS;
const MAX_CITED_ENTRIES = 12;

export interface LibraryWeakness { id: string; class: string; level: MapRow["level"]; statement: string; entries: string[]; lessons: string[] }
export function libraryWeaknesses(map: readonly MapRow[]): LibraryWeakness[] {
  return map.filter((r) => r.level === "insufficient evidence" || r.level === "needs research" || r.level === "weak").map((r) => ({
    id: `W-LIB-${r.class}`, class: r.class, level: r.level, statement: `${r.class}: ${r.level}. ${r.why}`, entries: r.entries.slice(0, MAX_CITED_ENTRIES), lessons: [r.lesson] }));
}

export type ProposalKind = "specialist" | "rule-change" | "intake";
export interface LibraryProposal {
  id: string; rank: number; kind: ProposalKind; class: string; addresses: string[]; entries: string[]; lessons: string[];
  idea: string; ready: boolean; ready_rule: string; next_step: string;
}
const missedVulnerable = (r: MapRow) => r.engines.structural.missed + r.engines.slither.missed;
const pairs = (r: MapRow) => r.evidence.real_pairs;
const weight = (r: MapRow) => (r.level === "needs research" ? 0 : r.level === "weak" ? 1 : 2);

export function readyToBuild(kind: ProposalKind, r: MapRow): boolean {
  return kind !== "intake" && r.evidence.real_pairs >= READY_MIN_PAIRS && (r.level === "needs research" || r.level === "weak");
}

export function libraryProposals(map: readonly MapRow[]): LibraryProposal[] {
  const ws = libraryWeaknesses(map); const byClass = new Map(map.map((r) => [r.class, r]));
  const rows = ws.map((w) => byClass.get(w.class)!).sort((a, b) => weight(a) - weight(b) || pairs(b) - pairs(a) || missedVulnerable(b) - missedVulnerable(a) || b.entries.length - a.entries.length || a.class.localeCompare(b.class));
  return rows.map((r, i) => {
    const kind: ProposalKind = r.level === "insufficient evidence" ? "intake" : r.engines_claiming.length ? "rule-change" : "specialist";
    const idea = kind === "intake" ? `Find vulnerable/fixed pairs for ${r.class} with a T1 or T2 label (${r.evidence.real_pairs} of ${MIN_REAL_PAIRS}); until then nothing for this class can be built or judged.`
      : kind === "specialist" ? `A specialist for ${r.class}: no engine claims the class, and the library pairs show what it must catch and where it must stay quiet.`
        : `Change ${r.engines_claiming.join(" and ")} for ${r.class}: ${r.why}`;
    const ready = readyToBuild(kind, r);
    return { id: `P-LIB-${String(i + 1).padStart(2, "0")}-${r.class}`, rank: i + 1, kind, class: r.class, addresses: [`W-LIB-${r.class}`], entries: r.entries.slice(0, MAX_CITED_ENTRIES), lessons: [r.lesson], idea, ready,
      ready_rule: `build proposal and at least ${READY_MIN_PAIRS} studied T1/T2 pairs (${PROPOSAL_RULES_VERSION})`,
      next_step: kind === "intake" ? `intake: seek ${r.class} pairs (fix commit or reproduced test) from an approved source` : ready ? "build a candidate on a branch (a builder session), then qualify it on the library pairs" : "more pairs before building" };
  });
}

/** One library pair as two labelled cases: the vulnerable version must be flagged with the class, the fixed one must not be. */
export interface LibraryPairCase { entry: string; class: string; vulnerable: Array<{ path: string; text: string }>; fixed: Array<{ path: string; text: string }> }
/** An answerer returns the library classes it raises on a version. */
export type ClassAnswerer = (sources: Array<{ path: string; text: string }>) => string[];

export const LIBRARY_LABEL = "LIBRARY PAIRS: can reject a candidate or let it proceed to the development pool; never shows it is better on unseen code";
/** Qualification on library pairs with the Forge's verdict rule: any case the incumbent answers as labelled and the candidate does not rejects it. */
export function qualifyOnLibrary(suite: string, meta: { candidate: string; incumbent: string }, cases: readonly LibraryPairCase[], incumbent: ClassAnswerer, candidate: ClassAnswerer): QualificationRecord {
  const ans = (f: ClassAnswerer, s: LibraryPairCase["vulnerable"], c: string) => (f(s).includes(c) ? [c] : []);
  const none = { structural: [] as string[], slither: "NOT RUN: library qualification compares the candidate with its incumbent only", candidate_functions: [] as string[], structural_vs_candidate: "neither" as const, slither_vs_candidate: "NOT RUN" };
  const rows = cases.flatMap((c) => [
    { fixture: `${c.entry}#vulnerable`, label: "vulnerable" as const, expect: [c.class], incumbent: ans(incumbent, c.vulnerable, c.class), candidate: ans(candidate, c.vulnerable, c.class), engines: none },
    { fixture: `${c.entry}#fixed`, label: "safe-twin" as const, expect: [], incumbent: ans(incumbent, c.fixed, c.class), candidate: ans(candidate, c.fixed, c.class), engines: none },
  ]);
  return { ...recordOf({ suite, ...meta }, rows), label: LIBRARY_LABEL };
}
