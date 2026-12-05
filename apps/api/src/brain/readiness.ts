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

export type GateStatus = "pass" | "fail" | "in progress" | "threshold not set";
export interface GateDef { id: string; label: string; version: number; source: string | null; thresholds: Array<{ rule: string; set_by: string | null }>; non_blocking_listed?: Array<{ reason: string; files: string[]; ids?: Array<{ id: string; reason: string }> }> }
export interface GateDefs { schema: string; gates: GateDef[] }
export interface SourceRef { path: string; commit: string | null; sha256: string }
export interface ThresholdReading { rule: string; set_by: string | null; holds: boolean | null; reading: string }
export interface GateReading { id: string; label: string; version: number; status: GateStatus; live: string; source: SourceRef[]; thresholds: ThresholdReading[]; note?: string }
export interface Readiness { schema: "agentsmith-readiness/1"; defs: SourceRef; passed: number; total: number; gates: GateReading[]; rule: string }

/** A committed file as the generator found it: parsed JSON or text, with its path, commit and hash. */
export interface Src<T> { ref: SourceRef; value: T }
type J = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface ReadinessInputs {
  defs: Src<GateDefs>;
  scoreboard?: Src<J> | undefined;
  devPairs?: Src<J> | undefined;
  heldoutManifest?: Src<J> | undefined;
  /** sha256 of every file tracked in the repository tree (G2: no sealed pair file is in the repository). */
  trackedSha256?: ReadonlySet<string>;
  /** sha256 of deploy/tools/tools.lock.json, and the Q-018 coverage files newest first. */
  toolsLock?: SourceRef;
  coverage?: Array<Src<J>>;
  rates?: Src<J> | undefined;
  workflows?: Array<Src<string>>;
  forgeView?: Src<string> | undefined;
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

function g2(d: GateDef, i: ReadinessInputs): GateReading {
  const m = i.heldoutManifest;
  if (!m) return gate(d, [], [], "no manifest");
  const { manifest_sha256: claimed, ...body } = m.value;
  const n = Number(m.value.counts?.pairs ?? 0);
  // Hash comparison only: the sealed pair files are never opened; the manifest's own hash fields are compared to the tree's hashes.
  const sealed: string[] = (m.value.pairs as J[] ?? []).flatMap((p) => Object.entries(p).filter(([k, v]) => k.endsWith("sha256") && typeof v === "string").map(([, v]) => String(v)));
  const distinct = [...new Set(sealed)];
  const inTree = i.trackedSha256 ? distinct.filter((h) => i.trackedSha256!.has(h)).length : null;
  return gate(d, [m.ref], [
    { holds: n >= 15, reading: `${n} verified held-out pairs from ${m.value.counts?.projects ?? "?"} projects` },
    { holds: sha(JSON.stringify(body)) === claimed, reading: sha(JSON.stringify(body)) === claimed ? "the manifest's own sha256 matches" : "the manifest's own sha256 does not match" },
    { holds: inTree === null ? null : inTree === 0, reading: inTree === null ? "the repository tree was not hashed" : `${inTree} of ${distinct.length} distinct sealed file hashes (${sealed.length} hash fields) found in the repository tree` },
  ], `${n} sealed pairs`, `Grok holds the set (custody). Only hashes and counts are read here.${distinct.length < sealed.length ? ` ${sealed.length - distinct.length} file is used in more than one role, so there are ${distinct.length} distinct files behind ${sealed.length} hash fields.` : ""}`);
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
  ], `false alarms over 5%: ${over.map(([k]) => k).join(", ") || "none"}`, over.length ? "Reads fail once precision is measured: the false-alarm cap already fails." : undefined);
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

const pending = (d: GateDef, why: string): GateReading => gate(d, [], [], why);

export function computeReadiness(i: ReadinessInputs): Readiness {
  const by: Record<string, (d: GateDef) => GateReading> = {
    G1: (d) => g1(d, i), G2: (d) => g2(d, i), G3: (d) => g3(d, i), G5: (d) => g5(d, i), G7: (d) => g7(d, i),
    G4: (d) => pending(d, "no held-out grading yet"), G6: (d) => pending(d, "no finding reported yet"), G8: (d) => pending(d, "no dry run approved yet"),
  };
  const gates = i.defs.value.gates.map((d) => (by[d.id] ?? ((x: GateDef) => pending(x, "no reader for this gate")))(d));
  return { schema: "agentsmith-readiness/1", defs: i.defs.ref, passed: gates.filter((g) => g.status === "pass").length, total: gates.length, gates,
    rule: "Gates passed out of all gates. Each gate is read from a committed file at the named commit; threshold not set never counts as pass." };
}

import { READINESS_RECORD } from "./readiness.generated.js";
/** GET /v1/brain/readiness: the committed reading. */
export function readinessView(): Readiness { return READINESS_RECORD; }
