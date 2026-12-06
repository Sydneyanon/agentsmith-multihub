/**
 * Readiness to go live (eval/loop/READINESS-GATES.md): eight named gates, each read from a committed file at a named commit.
 * The bar is gates passed / gates. Nothing is set by hand, nothing reads a production database or a sealed path.
 *
 * Status rule (readiness-gates.json, status_rule):
 *   threshold not set  some threshold has no set_by
 *   fail               some measured threshold does not hold (a gate is conjunctive: one failing threshold fails it, whatever
 *                      else is unmeasured; Grok 0bd36050 #27)
 *   in progress        otherwise, if the source is missing or some threshold cannot be measured from it
 *   pass               every threshold holds
 *
 * computeReadiness is pure: scripts/readiness.ts reads the files and git, and writes readiness.generated.ts.
 */
import { createHash } from "node:crypto";
import { canonicalClass } from "../library/classes.js";

export type GateStatus = "pass" | "fail" | "in progress" | "threshold not set";
export interface GateDef { id: string; label: string; version: number; source: string | null; thresholds: Array<{ rule: string; set_by: string | null }>; non_blocking_listed?: Array<{ reason: string; files: string[]; ids?: Array<{ id: string; reason: string }> }> }
export interface GateDefs { schema: string; gates: GateDef[] }
export interface SourceRef { path: string; commit: string | null; sha256: string }
export interface ThresholdReading { rule: string; set_by: string | null; holds: boolean | null; reading: string }
export interface GateReading { id: string; label: string; version: number; status: GateStatus; live: string; source: SourceRef[]; thresholds: ThresholdReading[]; note?: string }
export interface Readiness { schema: "agentsmith-readiness/1"; defs: SourceRef; passed: number; total: number; gates: GateReading[]; rule: string; library_detection?: LibraryDetection }

/**
 * Library detection (master plan B5, eval/brief/B5/honest-matrix.json), published with the labels of Grok 15 D: seen data, the
 * development set, not a sealed result. Every number is the file's own; nothing is computed here but the order of the rows.
 */
export interface LibraryDetection {
  source: SourceRef;
  /** union, line within line_window of a labelled line, strict class; file level; of the labelled entries */
  hit: number; file: number; of: number; line_window: number;
  labelled_by_source: Record<string, number>;
  library: { entries: number; without_code: Record<string, number> } | null;
  /** per class, union, line strict and strict class; most entries first */
  by_class: Array<{ class: string; hit: number; of: number }>;
  engines: Array<{ engine: "structural" | "slither" | "union"; scored: number; file: number; line_strict: number; line_strict_strict_class: number }>;
  missed: { total: number; by_reason: Array<{ reason: string; n: number }>; solc_version: number; solc_version_only: number; class_related: number; class_related_detectors: string[] };
}

/** A committed file as the generator found it: parsed JSON or text, with its path, commit and hash. */
export interface Src<T> { ref: SourceRef; value: T }
type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface ReadinessInputs {
  defs: Src<GateDefs>;
  scoreboard?: Src<J> | undefined;
  devPairs?: Src<J> | undefined;
  heldoutManifest?: Src<J> | undefined;
  /** rule /2's sealed slice (eval/brief/N-12/heldout-2-manifest.json), once it exists */
  heldoutManifest2?: Src<J> | undefined;
  /** sha256 of every file tracked in the repository tree (G2: no sealed pair file is in the repository). */
  trackedSha256?: ReadonlySet<string>;
  /** sha256 of deploy/tools/tools.lock.json, and the coverage files (Q-018, FUZZ-TOOLS active-image-run-*) newest first. */
  toolsLock?: SourceRef;
  coverage?: Array<Src<J>>;
  rates?: Src<J> | undefined;
  workflows?: Array<Src<string>>;
  forgeView?: Src<string> | undefined;
  /** eval/brief/B5/honest-matrix.json (scripts/calibration/honest-matrix.ts) */
  honestMatrix?: Src<J> | undefined;
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const pct = (x: number) => `${(x * 100).toFixed(1)}%`;

export function statusOf(t: ThresholdReading[], hasSource: boolean): GateStatus {
  if (t.some((x) => x.set_by === null)) return "threshold not set";
  if (t.some((x) => x.holds === false)) return "fail";
  if (!hasSource || t.some((x) => x.holds === null)) return "in progress";
  return "pass";
}

function gate(d: GateDef, source: SourceRef[], readings: Array<{ holds: boolean | null; reading: string }>, live: string, note?: string): GateReading {
  const thresholds = d.thresholds.map((t, i) => ({ rule: t.rule, set_by: t.set_by, ...(readings[i] ?? { holds: null, reading: "not measured" }) }));
  return { id: d.id, label: d.label, version: d.version, status: statusOf(thresholds, source.length > 0), live, source, thresholds, ...(note ? { note } : {}) };
}

function g1(d: GateDef, i: ReadinessInputs): GateReading {
  const sb = i.scoreboard, dp = i.devPairs;
  if (!sb || !dp) return gate(d, [], [], "no scoreboard");
  const c = dp.value.counts as { pairs: number; projects: number; by_class: Record<string, number> };
  const scored = Number(sb.value.metrics?.["1_confirmed_historical_vulns_detected"]?.n ?? NaN);
  const classes = Object.entries(c.by_class).filter(([, n]) => n >= 3).map(([k]) => k);
  const controls = Number(sb.value.metrics?.["3_false_positives_on_fixed"]?.mutation?.structural?.analysed ?? NaN);
  const loc = String(sb.value.metrics?.["1_confirmed_historical_vulns_detected"]?.location_note ?? "");
  const agree = scored === c.pairs;
  return gate(d, [sb.ref, dp.ref], [
    { holds: agree ? c.pairs >= 30 && c.projects >= 10 : null, reading: `${c.pairs} real pairs from ${c.projects} projects${agree ? "" : ` (the scoreboard scored ${scored}: the two files disagree)`}` },
    { holds: classes.length >= 6, reading: `${classes.length} classes with at least 3 pairs (${classes.join(", ")})` },
    { holds: Number.isFinite(controls) ? controls >= 100 : null, reading: Number.isFinite(controls) ? `${controls} fixed mutation controls scored` : "no mutation controls in the scoreboard" },
    { holds: /function-level/.test(loc), reading: loc || "no location scoring" },
  ], `${c.pairs} pairs · ${c.projects} projects · ${classes.length} classes ≥3 · ${Number.isFinite(controls) ? controls : 0} controls`);
}

/** a slice's own checks: self-hash, and its sealed hashes (distinct) against the repository tree. Hash comparison only. */
function slice(m: Src<J>, tree: ReadonlySet<string> | undefined) {
  const { manifest_sha256: claimed, ...body } = m.value;
  const sealed: string[] = (m.value.pairs as J[] ?? []).flatMap((p) => Object.entries(p).filter(([k, v]) => k.endsWith("sha256") && typeof v === "string").map(([, v]) => String(v)));
  const distinct = [...new Set(sealed)];
  const inTree = tree ? distinct.filter((h) => tree.has(h)).length : null;
  const selfOk = sha(JSON.stringify(body)) === claimed;
  return { sealed, distinct, inTree, selfOk, n: Number(m.value.counts?.pairs ?? 0), projects: m.value.counts?.projects as number | undefined };
}

function g2(d: GateDef, i: ReadinessInputs): GateReading {
  const m1 = i.heldoutManifest, m2 = i.heldoutManifest2;
  const s1 = m1 ? slice(m1, i.trackedSha256) : null, s2 = m2 ? slice(m2, i.trackedSha256) : null;
  const tree = (s: ReturnType<typeof slice>) => ({ holds: s.inTree === null ? null : s.inTree === 0, reading: s.inTree === null ? "the repository tree was not hashed" : `${s.inTree} of ${s.distinct.length} distinct sealed file hashes (${s.sealed.length} hash fields) found in the repository tree` });
  const none = { holds: null, reading: "slice /2 does not exist yet" };
  const CLASSES = ["reentrancy", "signature-replay"];
  // class keys read through PAIR_CLASS_ALIASES, so a `signature` key counts as signature-replay (Grok #32). When a manifest carries
  // both an alias and its canonical key, the larger count is taken, never the sum: a project counted under both keys counts once (Grok #34)
  const canon = (o: Record<string, number>) => Object.entries(o).reduce<Record<string, number>>((r, [k, v]) => { const c = canonicalClass(k); r[c] = Math.max(r[c] ?? 0, v); return r; }, {});
  const byClass = canon((m2?.value.counts?.by_class ?? {}) as Record<string, number>);
  const projByClass = canon((m2?.value.counts?.projects_by_class ?? {}) as Record<string, number>);
  const perClass = CLASSES.map((c) => ({ c, n: byClass[c] ?? 0, p: projByClass[c] ?? 0 }));
  const shared = s1 && s2 ? s1.distinct.filter((h) => s2.distinct.includes(h)).length : null;
  const readings = [
    s1 ? { holds: s1.n >= 15, reading: `${s1.n} verified held-out pairs from ${s1.projects ?? "?"} projects` } : { holds: null, reading: "slice /1 manifest missing" },
    s1 ? { holds: s1.selfOk, reading: s1.selfOk ? "the manifest's own sha256 matches" : "the manifest's own sha256 does not match" } : { holds: null, reading: "slice /1 manifest missing" },
    s1 ? tree(s1) : { holds: null, reading: "slice /1 manifest missing" },
    s2 ? { holds: s2.selfOk, reading: s2.selfOk ? "the manifest's own sha256 matches" : "the manifest's own sha256 does not match" } : none,
    s2 ? tree(s2) : none,
    s2 ? { holds: perClass.every((x) => x.n >= 5 && x.p >= 3), reading: perClass.map((x) => `${x.c} ${x.n} pairs from ${x.p} projects${x.n < 3 ? " (insufficient)" : ""}`).join("; ") } : none,
    shared === null ? { holds: null, reading: "needs both slices" } : { holds: shared === 0, reading: `${shared} pair file hashes appear in both slices` },
  ];
  const v1 = s1 ? (s1.n >= 15 && s1.selfOk && s1.inTree === 0 ? "pass" : "fail") : "in progress";
  return gate(d, [m1?.ref, m2?.ref].filter((x): x is SourceRef => !!x), readings,
    `/1: ${s1?.n ?? 0} sealed pairs · /2: ${s2 ? `${s2.n} sealed pairs` : "not yet"}`,
    `Reported per slice; Grok holds both sets (custody). Only hashes and counts are read here. Reading under v1 (/1 only): ${v1}.${s1 && s1.distinct.length < s1.sealed.length ? ` In /1, ${s1.sealed.length - s1.distinct.length} file is used in more than one role (${s1.distinct.length} distinct files behind ${s1.sealed.length} hash fields).` : ""}`);
}

function g3(d: GateDef, i: ReadinessInputs): GateReading {
  const lock = i.toolsLock;
  // Only a run on the verified active image counts: its record carries image_id and the active lock's sha256 (Grok #27).
  const run = lock ? (i.coverage ?? []).find((c) => c.value.tools_lock_sha256 === lock.sha256 && typeof c.value.image_id === "string") : undefined;
  if (!lock || !run) return gate(d, lock ? [lock] : [], [], "no coverage run on the verified active image yet", "G3 reads in progress until a coverage run on the rebuilt, verified active image lands (its record carries image_id and the lock sha256).");
  type Row = { set: string; id: string; analysed: boolean; reason: string | null };
  const rows = (run.value.rows ?? []) as Row[];
  const listed = (d.non_blocking_listed ?? []).flatMap((x) => x.ids ?? []);
  const sbNot = rows.filter((r) => r.set === "smartbugs" && !r.analysed);
  // matched by file id, never by reason count: a different crash is never silently accepted
  const same = listed.filter((l) => sbNot.some((r) => r.id === l.id && r.reason === l.reason));
  const other = sbNot.filter((r) => !listed.some((l) => l.id === r.id));
  const rec = run.value.summary.recovered as { files: number; not_analysed: number; failure_rate: number };
  const sbFiles = rows.filter((r) => r.set === "smartbugs").length;
  return gate(d, [lock, run.ref], [
    { holds: rows.length ? other.length === 0 : null, reading: rows.length ? `SmartBugs: ${sbNot.length} of ${sbFiles} not analysed; ${same.length} of ${listed.length} listed non-blocking files with the same reason, ${other.length} other${other.length ? ` (${other.map((r) => `${r.id}: ${r.reason}`).join("; ")})` : ""}` : "the run record has no per-file rows" },
    { holds: rec.failure_rate <= 0.25, reading: `recovered: ${rec.not_analysed} of ${rec.files} not analysed (${pct(rec.failure_rate)})` },
  ], `SmartBugs ${sbNot.length}/${sbFiles} (${same.length} listed) · recovered ${pct(rec.failure_rate)}`,
  `Image ${String(run.value.image_id).slice(0, 12)}…. Non-blocking, always listed: ${(d.non_blocking_listed ?? []).flatMap((x) => x.files).join("; ")}. Matched by file id.`);
}

function g5(d: GateDef, i: ReadinessInputs): GateReading {
  const r = i.rates;
  if (!r) return gate(d, [], [], "no rates");
  const engines = Object.entries(r.value.rates?.mutation ?? {}) as Array<[string, { analysed: number; flagged: number; rate: number; kind: string }]>;
  const over = engines.filter(([, e]) => e.rate > 0.05);
  return gate(d, [r.ref], [
    { holds: null, reading: "precision not measured yet for any producing engine" },
    { holds: over.length === 0, reading: engines.map(([k, e]) => `${k} ${e.flagged}/${e.analysed} = ${pct(e.rate)} (${e.kind})`).join("; ") },
    { holds: engines.some(([k]) => k === "slither"), reading: engines.some(([k]) => k === "slither") ? "Slither is read as a producing engine" : "Slither has no rate" },
  ], `false alarms over 5%: ${over.map(([k]) => k).join(", ") || "none"}`, over.length ? `Fails now: the 5% false-alarm cap does not hold for ${over.map(([k]) => k).join(", ")}. Precision is not measured yet.` : undefined);
}

function g7(d: GateDef, i: ReadinessInputs): GateReading {
  const wf = i.workflows ?? [];
  const onMerge = wf.filter((w) => /\bpush\b|pull_request/.test(w.value) && /scoreboard|rescore/.test(w.value));
  const nightly = wf.filter((w) => /schedule:/.test(w.value) && /scoreboard|rescore/.test(w.value));
  const forge = i.forgeView ? (i.forgeView.value.match(/\bP-CAP-[\w-]+/g) ?? []) : [];
  return gate(d, [...wf.map((w) => w.ref), ...(i.forgeView ? [i.forgeView.ref] : [])], [
    { holds: null, reading: onMerge.length ? "a workflow re-scores on merge; no run record is committed" : "no workflow re-scores on merge yet (the source does not exist)" },
    { holds: null, reading: nightly.length ? "a nightly re-score exists; no run record is committed" : "no nightly re-score workflow yet (the source does not exist)" },
    { holds: i.forgeView ? forge.length > 0 : null, reading: i.forgeView ? `${new Set(forge).size} engine proposals from misses in the Forge view` : "no Forge view" },
  ], `${new Set(forge).size} Forge proposals · ${onMerge.length ? "" : "no "}re-score on merge · ${nightly.length ? "" : "no "}nightly`);
}

export function libraryDetection(m: Src<J>): LibraryDetection {
  const v = m.value, nc = v.still_missed.no_class_detector;
  return { source: m.ref, hit: v.headline.detected_line_strict_class_strict, file: v.headline.file, of: v.headline.of, line_window: v.line_window,
    labelled_by_source: v.labelled_by_source, library: v.library ? { entries: v.library.entries, without_code: v.library.without_code } : null,
    by_class: Object.entries(v.by_class as Record<string, J>).map(([k, c]) => ({ class: k, hit: c.union_line_strict_strict_class, of: c.entries })).sort((a, b) => b.of - a.of || a.class.localeCompare(b.class)),
    engines: (["structural", "slither", "union"] as const).map((e) => { const c = v.per_engine[e]; return { engine: e, scored: c.scored, file: c.file, line_strict: c.line_strict, line_strict_strict_class: c.line_strict_strict_class }; }),
    missed: { total: v.still_missed.total, by_reason: Object.entries(v.still_missed.by_reason as Record<string, number>).map(([reason, n]) => ({ reason, n })),
      solc_version: nc.solc_version, solc_version_only: nc.solc_version_only, class_related: nc.class_related, class_related_detectors: nc.class_related_detectors } };
}

const pending = (d: GateDef, why: string): GateReading => gate(d, [], [], why);

export function computeReadiness(i: ReadinessInputs): Readiness {
  const by: Record<string, (d: GateDef) => GateReading> = {
    G1: (d) => g1(d, i), G2: (d) => g2(d, i), G3: (d) => g3(d, i), G5: (d) => g5(d, i), G7: (d) => g7(d, i),
    G4: (d) => pending(d, "no held-out grading yet"), G6: (d) => pending(d, "no finding reported yet"), G8: (d) => pending(d, "no dry run approved yet"),
  };
  const gates = i.defs.value.gates.map((d) => (by[d.id] ?? ((x: GateDef) => pending(x, "no reader for this gate")))(d));
  return { schema: "agentsmith-readiness/1", defs: i.defs.ref, passed: gates.filter((g) => g.status === "pass").length, total: gates.length, gates,
    rule: "Gates passed out of all gates. Each gate is read from a committed file at the named commit; threshold not set never counts as pass.",
    ...(i.honestMatrix ? { library_detection: libraryDetection(i.honestMatrix) } : {}) };
}

import { READINESS_RECORD } from "./readiness.generated.js";
/** GET /v1/brain/readiness: the committed reading. */
export function readinessView(): Readiness { return READINESS_RECORD; }
