/**
 * The understanding map: one row per vulnerability class, with a level DERIVED from study records, never asserted
 * (docs/architecture/brain-continuous-learning.md §3). The thresholds below were fixed and tested (understanding.test.ts) in the commit
 * before the first map was generated; they change only by a new dated rules version, never by editing these numbers in place.
 *
 *   insufficient evidence             fewer than MIN_REAL_PAIRS studied T1/T2 vulnerable/fixed pairs (the default for every class)
 *   needs research                    enough pairs, and the engines catch fewer than NEEDS_RESEARCH_BELOW of the vulnerable versions
 *   weak                              enough pairs; the engines catch some, or raise a false alarm on a fixed version
 *   understood (synthetic and library) the engines catch at least UNDERSTOOD_AT_LEAST of the vulnerable versions and stay quiet on every fixed one
 *   understood on real code           in addition, a development-pool loop with an all-pass selection record supports the class
 *
 * Nothing higher exists without a blind result. Synthetic pairs (tier S) count in the catch rates but never toward MIN_REAL_PAIRS.
 * Every other entry with code (vulnerable-only entries, T3 pairs) is reported beside the level as a supplementary record; it never moves the level.
 */
import { enginesClaiming, LIBRARY_CLASSES } from "./classes.js";
import type { Engine, Entry, StudyRecord } from "./types.js";

export const UNDERSTANDING_RULES_VERSION = "understanding-rules/2026-12-03";
export const MIN_REAL_PAIRS = 3;
export const NEEDS_RESEARCH_BELOW = 0.5;
export const UNDERSTOOD_AT_LEAST = 0.8;

export const LEVELS = ["insufficient evidence", "needs research", "weak", "understood (synthetic and library)", "understood on real code"] as const;
export type Level = (typeof LEVELS)[number];

/** What a class's level is derived from. Counts only. */
export interface ClassEvidence {
  real_pairs: number;        // studied pairs whose vulnerable and fixed labels are T1 or T2
  synthetic_pairs: number;   // studied pairs of tier S
  caught: number;            // studied pairs (real + synthetic) whose vulnerable version some engine detected
  false_alarms: number;      // studied pairs (real + synthetic) whose fixed version some engine flagged
  dev_pool_support: string[]; // development-pool loops (all-pass selection) that support the class
}

export function levelOf(e: ClassEvidence): Level {
  if (e.real_pairs < MIN_REAL_PAIRS) return "insufficient evidence";
  const studied = e.real_pairs + e.synthetic_pairs; const rate = e.caught / studied;
  if (rate < NEEDS_RESEARCH_BELOW) return "needs research";
  if (rate >= UNDERSTOOD_AT_LEAST && e.false_alarms === 0) return e.dev_pool_support.length ? "understood on real code" : "understood (synthetic and library)";
  return "weak";
}

export interface EngineTally { detected: number; missed: number; quiet: number; false_alarm: number; not_run: number }
export interface MapRow {
  class: string;
  level: Level;
  why: string;
  engines_claiming: Engine[];
  evidence: ClassEvidence;
  /** per engine, over every studied version of the class (pairs and vulnerable-only entries) */
  engines: Record<Engine, EngineTally>;
  /** entries with code that are not counted pairs (vulnerable-only, T3 pairs): supplementary, never move the level */
  supplementary: { entries: number; studied: number; by_tier: Record<string, number> };
  /** entries without code to study (references only) */
  not_studied: number;
  entries: string[];
  lesson: string;
}

/** A development-pool loop that supports a class; only loops with an all-pass selection record count (forge.ts selectionValid). */
export interface DevPoolSupport { class: string; loop: string; selection_valid: boolean }

const realTier = (t: string) => t === "T1" || t === "T2";
const isRealPair = (x: Entry) => x.pair.status === "pair" && x.partition === "library" && x.labels.length === 2 && x.labels.every((l) => realTier(l.tier));
const isSyntheticPair = (x: Entry) => x.pair.status === "pair" && x.partition === "synthetic" && x.labels.every((l) => l.tier === "S");

export function understandingMap(entries: readonly Entry[], study: readonly StudyRecord[], support: readonly DevPoolSupport[] = []): MapRow[] {
  const byEntry = new Map<string, StudyRecord[]>();
  for (const s of study) byEntry.set(s.entry, [...(byEntry.get(s.entry) ?? []), s]);
  const rows: MapRow[] = [];
  for (const c of LIBRARY_CLASSES) {
    const mine = entries.filter((x) => x.class === c && x.partition !== "withheld");
    if (!mine.length) continue;
    const engines: Record<Engine, EngineTally> = { structural: zero(), slither: zero() };
    const ev: ClassEvidence = { real_pairs: 0, synthetic_pairs: 0, caught: 0, false_alarms: 0, dev_pool_support: support.filter((s) => s.class === c && s.selection_valid).map((s) => s.loop).sort() };
    const vo = { entries: 0, studied: 0, by_tier: {} as Record<string, number> }; let notStudied = 0;
    for (const x of mine) {
      const recs = byEntry.get(x.id) ?? [];
      for (const r of recs) { if (r.outcome === null) engines[r.engine].not_run++; else engines[r.engine][r.outcome === "false-alarm" ? "false_alarm" : r.outcome]++; }
      const ran = (v: "vulnerable" | "fixed") => recs.filter((r) => r.version === v && r.outcome !== null);
      if (x.pair.status === "pair" && (isRealPair(x) || isSyntheticPair(x))) {
        const vul = ran("vulnerable"); const fix = ran("fixed");
        if (!vul.length || !fix.length) { notStudied++; continue; }
        if (isRealPair(x)) ev.real_pairs++; else ev.synthetic_pairs++;
        if (vul.some((r) => r.outcome === "detected")) ev.caught++;
        if (fix.some((r) => r.outcome === "false-alarm")) ev.false_alarms++;
      } else if (x.parts.vulnerable_code.status === "present") {
        vo.entries++; const t = x.labels.find((l) => l.label === "vulnerable")?.tier ?? "none"; vo.by_tier[t] = (vo.by_tier[t] ?? 0) + 1;
        if (ran("vulnerable").length) vo.studied++; else notStudied++;
      } else notStudied++;
    }
    const level = levelOf(ev);
    rows.push({ class: c, level, why: whyOf(level, ev), engines_claiming: enginesClaiming(c), evidence: ev, engines, supplementary: vo, not_studied: notStudied,
      entries: mine.map((x) => x.id).sort(), lesson: lessonId(c) });
  }
  return rows;
}
const zero = (): EngineTally => ({ detected: 0, missed: 0, quiet: 0, false_alarm: 0, not_run: 0 });
export const lessonId = (c: string) => `LL-${c}`;

function whyOf(level: Level, e: ClassEvidence): string {
  const studied = e.real_pairs + e.synthetic_pairs;
  switch (level) {
    case "insufficient evidence": return `${e.real_pairs} of the ${MIN_REAL_PAIRS} T1/T2 vulnerable/fixed pairs needed (${e.synthetic_pairs} synthetic pairs do not count toward it).`;
    case "needs research": return `${e.caught} of ${studied} vulnerable versions caught (below ${NEEDS_RESEARCH_BELOW * 100}%).`;
    case "weak": return `${e.caught} of ${studied} vulnerable versions caught; ${e.false_alarms} false alarms on fixed versions.`;
    case "understood (synthetic and library)": return `${e.caught} of ${studied} vulnerable versions caught; no false alarm on a fixed version; no development-pool loop yet.`;
    case "understood on real code": return `${e.caught} of ${studied} caught, no false alarm, supported by ${e.dev_pool_support.join(", ")}. Not a blind result.`;
  }
}

/** What the Brain learns from a class's records: a lesson with a check, derived (never edited to say it worked). */
export interface LibraryLesson { id: string; class: string; observed: string; action: string; check: string }
export function libraryLessons(rows: readonly MapRow[]): LibraryLesson[] {
  return rows.map((r) => {
    const eng = (["structural", "slither"] as const).map((e) => { const t = r.engines[e]; const v = t.detected + t.missed;
      return `${e}: ${r.engines_claiming.includes(e) ? `detected ${t.detected} of ${v} vulnerable versions studied${t.quiet + t.false_alarm ? `, ${t.false_alarm} false alarms on ${t.quiet + t.false_alarm} fixed versions` : ""}` : "claims no engine class for it"}${t.not_run ? ` (${t.not_run} not run)` : ""}`; });
    const action = r.level === "insufficient evidence" ? `Seek T1/T2 vulnerable/fixed pairs for ${r.class} (intake priority).`
      : r.level === "needs research" ? (r.engines_claiming.length ? `Change the rules of ${r.engines_claiming.join(" and ")} for ${r.class}; qualify on the library pairs.` : `Propose a specialist for ${r.class}; qualify on the library pairs.`)
        : r.level === "weak" ? `Reduce misses and false alarms for ${r.class}; qualify on the library pairs.` : `Keep ${r.class} as a regression check; measure on the development pool.`;
    return { id: r.lesson, class: r.class, observed: `${r.why} ${eng.join("; ")}.`, action, check: `The level of ${r.class} on the next understanding map, and its pair counts.` };
  });
}
