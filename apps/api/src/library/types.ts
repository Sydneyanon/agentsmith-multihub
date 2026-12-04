/**
 * Security Knowledge Library, phase 1: the record shapes (docs/architecture/brain-continuous-learning.md, intake and study).
 *
 * An entry has seven linked parts: vulnerable code; explanation; exploit or reproduction (a REFERENCE for DeFiHackLabs, never
 * executed); fixed code; why the fix works; which engines detected or missed it (the study records); what the Brain learns (a lesson
 * link). Every label carries a tier. Entries hold provenance and content hashes only: the content itself lives in the library store
 * outside the repository tree (AGENTSMITH_LIBRARY_DIR; plan §4.2 item 3), rebuilt deterministically from pinned sources.
 */
export const ENTRY_SCHEMA = "agentsmith-library-entry/1";

/** T1 reproduced by an executed test or exploit; T2 accepted by judges with a fix commit; T3 extracted, unchecked; S synthetic (authored). */
export type Tier = "T1" | "T2" | "T3" | "S";
/** plan §5.3: every case sits in exactly one partition, assigned by rule before study. */
export type Partition = "library" | "synthetic" | "withheld";
export type SourceId = "defihacklabs" | "smartbugs-curated" | "synthetic";

export interface Part {
  /** `present` (content in the store), `reference` (a pointer only, e.g. a PoC that is never executed), `absent` (none exists or was obtainable) */
  status: "present" | "reference" | "absent";
  tier: Tier | null;
  /** store path relative to AGENTSMITH_LIBRARY_DIR (present) or the source URL (reference) */
  where: string | null;
  sha256: string | null;
  /** why the part is absent or only a reference; null when present */
  note: string | null;
}

export interface ReferencedRepository {
  /** lowercase GitHub "owner/repository" */
  name: string;
  /** first hex digit of sha256(name): 0-7 development half, 8-f blind-reserved half (eval/dev-pool/POOL.md §1) */
  half: "development" | "blind-reserved";
  /** the commit the source names, when it names one */
  commit: string | null;
  /** where the source names it */
  cited_in: string;
}

export type ExposureLevel = "public" | "authored";
/** none: authored, nothing outside; dataset: only the dataset that supplied the label; report / fix-commit / poc: evidence from elsewhere */
export type ConfirmationLevel = "none" | "dataset" | "report" | "fix-commit" | "poc";
export interface Confirmation { level: ConfirmationLevel; /** URL or commit; null for none and dataset */ evidence: string | null; /** who published the evidence */ by: string | null; note: string }
/** N-10 rule: a label is confirmed only by a report, fix commit or PoC, published by a source other than the dataset that supplied the label. */
export function isConfirmed(e: Pick<Entry, "source" | "provenance" | "confirmation">): boolean {
  const c = e.confirmation; if (!c || !["report", "fix-commit", "poc"].includes(c.level) || !c.evidence || !c.by) return false;
  return c.by.toLowerCase() !== e.provenance.repository.toLowerCase() && c.by.toLowerCase() !== e.source.toLowerCase();
}

export interface Entry {
  schema: typeof ENTRY_SCHEMA;
  id: string;
  source: SourceId;
  title: string;
  /** library vulnerability class (classes.ts) and how it was assigned */
  class: string;
  class_rule: string;
  labels: Array<{ label: "vulnerable" | "fixed"; tier: Tier }>;
  provenance: { repository: string; url: string; licence: string; commit: string; path: string; retrieved: string };
  exposure: string;
  /** CLAUDE-BRIEF N-12 (a): "public" = burned for blind use (eval/README-burned.md); "authored" = written by the development side */
  exposure_level?: ExposureLevel;
  /** CLAUDE-BRIEF N-10: who, other than the labelling dataset, confirms the label (isConfirmed) */
  confirmation?: Confirmation;
  partition: Partition;
  referenced_repositories: ReferencedRepository[];
  parts: {
    vulnerable_code: Part; explanation: Part; reproduction: Part; fixed_code: Part; why_fix_works: Part;
    /** the study record ids (study.ts) */
    engines: string[];
    /** the library lesson for the entry's class (lessons are derived from the study, understanding.ts) */
    lesson: string;
  };
  /** a vulnerable/fixed pair exists in the library only when both code parts are present */
  pair: { status: "pair" | "no-pair" | "withheld"; note: string };
  /** a unique string planted in every stored file of the entry (KISO-6) */
  canary: string;
}

export type Engine = "structural" | "slither";
export type Outcome = "detected" | "missed" | "quiet" | "false-alarm";
export interface StudyRecord {
  id: string;
  entry: string;
  version: "vulnerable" | "fixed";
  engine: Engine;
  engine_version: string;
  /** `ran`, or why the engine produced no result (`NOT RUN: ...`, `abstained: ...`) */
  status: string;
  /** engine classes raised anywhere in the version (contract-level unit, as in eval/layer1) */
  raised: string[];
  outcome: Outcome | null;
}
