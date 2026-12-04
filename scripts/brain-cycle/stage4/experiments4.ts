/**
 * The frozen graders of the Stage 4 experiments (preregistration scripts/brain-cycle/prereg/stage4-experiments-1.json).
 *
 * E-M1 (connected memory): does retrieval by code BEHAVIOUR find past investigations of the same kind of bug? Measured leave-one-out on
 *   the Library's vulnerable versions against two nulls: a random draw from the same pool, and retrieval by the code's WORDS.
 * E-F1 (Foundry reach): does T-UC-SEND@2-candidate measure unchecked-call anchors that the frozen T-UC-SEND@1 abstains on, without
 *   supporting a fixed version and without changing an anchor the frozen template runs?
 *
 * The split is the Stage 3 split, reused (scripts/brain-cycle/experiments.ts `half`, not re-implemented): development (dev) for design,
 * evaluation (eval) for the decision. The graders refuse to run unless the preregistration and every frozen file hash as registered.
 * Negative and insufficient results are kept. Nothing here promotes, enables or changes anything.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Entry } from "../../../apps/api/src/library/types.js";
import type { UcCandidateRun } from "../../../apps/api/src/engine/reproduction/candidate-uc-send-2.js";
import { executedCell, type Cell, type RawStore } from "../cells.js";
import { half, type GradeResult } from "../experiments.js";
import type { FoundryRecord } from "../foundry.js";
import { scoreRetrieval, type Case, type RetrievalScore } from "./memory.js";

export const PREREG4_FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "prereg", "stage4-experiments-1.json");
export const PREREG4_FROZEN = join(dirname(fileURLToPath(import.meta.url)), "..", "prereg", "stage4-experiments-1.frozen.json");
/** sha256 of the registered preregistration; the graders refuse any other bytes */
export const PREREG4_SHA256 = "01c9bcb63a34eceb16692a7a7c368e4379a800ef52f5ed2629181f4d847c52a2";
export const RETRIEVAL_K = 3;

export interface Grade4 {
  experiment: string; hypothesis: string; candidate: string; prereg_sha256: string; result: GradeResult; why: string;
  eval: Record<string, unknown>; dev: Record<string, unknown>; eval_units: string[]; excluded_as_exposed?: string[]; eval_sources: Record<string, string>; judged_by: string[]; detail: unknown;
}
export function prereg4Check(path = PREREG4_FILE, frozen = PREREG4_FROZEN, expected = PREREG4_SHA256): { ok: true; sha256: string; doc: { experiments: Array<{ id: string; min_sample: Record<string, number> }>; declared_exposure: Array<{ experiment: string; entries: string[]; what: string; aggregate_over_eval: boolean }> } } | { ok: false; reason: string } {
  let raw: Buffer; try { raw = readFileSync(path); } catch { return { ok: false, reason: "the Stage 4 preregistration file is missing" }; }
  const sha = createHash("sha256").update(raw).digest("hex");
  if (sha !== expected) return { ok: false, reason: `the Stage 4 preregistration is ${sha.slice(0, 12)}…, not the registered ${expected.slice(0, 12)}…: a changed preregistration is a new experiment; nothing was graded` };
  try {
    const root = join(dirname(path), "..", "..", "..");
    const m = JSON.parse(readFileSync(frozen, "utf8")) as { files: Record<string, string> };
    for (const [f, h] of Object.entries(m.files)) { const now = createHash("sha256").update(readFileSync(join(root, f))).digest("hex"); if (now !== h) return { ok: false, reason: `frozen file ${f} changed since registration (${now.slice(0, 12)}…, registered ${h.slice(0, 12)}…): nothing was graded` }; }
  } catch (e) { return { ok: false, reason: `the frozen-file manifest could not be checked: ${(e as Error).message.slice(0, 120)}` }; }
  return { ok: true, sha256: sha, doc: JSON.parse(raw.toString("utf8")) };
}
const notRun = (experiment: string, hypothesis: string, candidate: string, why: string, sha = PREREG4_SHA256): Grade4 => ({ experiment, hypothesis, candidate, prereg_sha256: sha, result: "not_run", why, eval: {}, dev: {}, eval_units: [], eval_sources: {}, judged_by: [], detail: null });

// ------------------------------------------------------------------------------------------------ E-M1
export function gradeM1(cases: readonly Case[], sha = PREREG4_SHA256, exclude: readonly string[] = []): Grade4 {
  // queries: the evaluation half's vulnerable versions, less any entry declared as seen before registration (they stay in the pool)
  const ev = cases.filter((c) => half(c.entry) === "eval" && !exclude.includes(c.entry)); const dv = cases.filter((c) => half(c.entry) === "dev");
  const e: RetrievalScore = scoreRetrieval(ev, cases, RETRIEVAL_K, true); const d = scoreRetrieval(dv, cases, RETRIEVAL_K, true);
  const raw = scoreRetrieval(ev, cases, RETRIEVAL_K, false);
  let result: GradeResult; let why: string;
  if (e.queries < 30) { result = "insufficient"; why = `only ${e.queries} eval queries; the preregistration needs 30`; }
  else if (e.behaviour_precision >= e.random_precision + 0.15 && e.behaviour_precision >= e.words_precision - 0.05) { result = "pass"; why = `behaviour precision@${RETRIEVAL_K} ${e.behaviour_precision} vs random ${e.random_precision} (need +0.15) and words ${e.words_precision} (need no worse than -0.05)`; }
  else { result = "fail"; why = `behaviour precision@${RETRIEVAL_K} ${e.behaviour_precision}; random ${e.random_precision} (need +0.15); words ${e.words_precision} (need no worse than -0.05)`; }
  return { experiment: "E-M1", hypothesis: "H-MEMORY-BEHAVIOUR", candidate: "behaviour-features/1 retrieval", prereg_sha256: sha, result, why,
    eval: { ...e, by_class: undefined, without_dedup: { behaviour_precision: raw.behaviour_precision, words_precision: raw.words_precision, random_precision: raw.random_precision } }, dev: { ...d, by_class: undefined },
    eval_units: ev.map((c) => c.entry).sort(), excluded_as_exposed: [...exclude].sort(), eval_sources: Object.fromEntries(ev.map((c) => [c.entry, c.code_sha256])), judged_by: ["library labels", "random null", "words null"], detail: { eval_by_class: e.by_class, dev_by_class: d.by_class } };
}

// ------------------------------------------------------------------------------------------------ E-F1
export type UcRunner = (input: { files: Array<{ path: string; content: Buffer }>; anchor: { file: string; contract: string; function: string }; cls: string }) => Promise<UcCandidateRun>;
export interface F1Run { unit: string; set: "eligible" | "twin" | "regression"; anchor: string; frozen: { verdict: string; code: string; reason: string }; run: Omit<UcCandidateRun, "raw_output_sha256"> }
const rawOf = <T>(raw: RawStore, c: Cell | undefined): T | null => { const h = c?.provenance.output.sha256; const t = h ? raw.foundry.get(h) : undefined; return t ? (JSON.parse(t) as T) : null; };
/** the anchors E-F1 measures, from the frozen Stage 3 Foundry records (no candidate is run here) */
export function f1Universe(cells: readonly Cell[], raw: RawStore): Array<{ unit: string; set: F1Run["set"]; entry: string; version: string; contract: string; function: string; frozen: F1Run["frozen"] }> {
  const out: ReturnType<typeof f1Universe> = []; const seen = new Set<string>();
  const add = (x: ReturnType<typeof f1Universe>[number]) => { const k = `${x.set}:${x.entry}/${x.version}#${x.contract}.${x.function}`; if (!seen.has(k)) { seen.add(k); out.push(x); } };
  for (const c of cells) {
    if (c.engine !== "foundry" || !executedCell(c) || c.version !== "vulnerable") continue;
    for (const l of rawOf<FoundryRecord>(raw, c)?.leads ?? []) {
      if (l.anchor.cls !== "unchecked-call") continue;
      const frozen = { verdict: l.verdict, code: l.code, reason: l.run.abstention?.reason ?? "" };
      if (l.verdict === "abstained" && l.code === "unsupported_by_model") {
        add({ unit: `${c.entry}/vulnerable`, set: "eligible", entry: c.entry, version: "vulnerable", contract: l.anchor.contract, function: l.anchor.function, frozen });
        if (cells.some((x) => x.entry === c.entry && x.version === "fixed" && x.engine === "foundry")) add({ unit: `${c.entry}/fixed`, set: "twin", entry: c.entry, version: "fixed", contract: l.anchor.contract, function: l.anchor.function, frozen });
      } else if (l.verdict !== "abstained" && l.verdict !== "tool_failed") add({ unit: `${c.entry}/vulnerable`, set: "regression", entry: c.entry, version: "vulnerable", contract: l.anchor.contract, function: l.anchor.function, frozen });
    }
  }
  return out.sort((a, b) => `${a.set}${a.unit}${a.contract}${a.function}`.localeCompare(`${b.set}${b.unit}${b.contract}${b.function}`));
}
export async function gradeF1(cells: readonly Cell[], raw: RawStore, source: (entry: string, version: string) => { path: string; text: string; sha256: string } | null,
  run: UcRunner | null, cache: Record<string, Omit<UcCandidateRun, "raw_output_sha256">>, lockSha256: string, halves: ReadonlyArray<"dev" | "eval"> = ["dev", "eval"], sha = PREREG4_SHA256): Promise<Grade4> {
  if (!run) return notRun("E-F1", "H-FOUNDRY-UC-ARGS", "T-UC-SEND@2-candidate", "the tools image is not verified: forge cannot run", sha);
  const runs: F1Run[] = [];
  for (const u of f1Universe(cells, raw)) {
    if (!halves.includes(half(u.entry))) continue;
    const s = source(u.entry, u.version); if (!s) continue;
    const key = `${lockSha256}:${s.sha256}:${u.contract}.${u.function}`;
    if (!cache[key]) { const { raw_output_sha256: _r, ...x } = await run({ files: [{ path: s.path, content: Buffer.from(s.text, "utf8") }], anchor: { file: s.path, contract: u.contract, function: u.function }, cls: "unchecked-call" }); cache[key] = x; }
    runs.push({ unit: u.unit, set: u.set, anchor: `${u.contract}.${u.function}`, frozen: u.frozen, run: cache[key]! });
  }
  const count = (h: "dev" | "eval") => {
    const mine = runs.filter((r) => half(r.unit.split("/")[0]!) === h);
    const elig = mine.filter((r) => r.set === "eligible"); const measured = elig.filter((r) => r.run.status === "measured");
    const twins = mine.filter((r) => r.set === "twin");
    const n: Record<string, number> = {};
    for (const r of elig) { const k = r.run.status === "measured" ? `would_be ${r.run.would_be?.outcome} (${r.run.would_be?.code})` : `${r.run.status}: ${r.run.abstention?.code}`; n[k] = (n[k] ?? 0) + 1; }
    const pairs = twins.map((t) => ({ twin: t, vuln: elig.find((v) => v.unit === t.unit.replace("/fixed", "/vulnerable") && v.anchor === t.anchor) }));
    return { eligible_anchors: elig.length, measured: measured.length, would_be_supports_vulnerable: measured.filter((r) => r.run.would_be?.outcome === "supports").length,
      twin_runs: twins.length, twin_measured: twins.filter((r) => r.run.status === "measured").length, would_be_supports_fixed: twins.filter((r) => r.run.would_be?.outcome === "supports").length,
      pairs_discriminated: pairs.filter((p) => p.vuln?.run.would_be?.outcome === "supports" && p.twin.run.status === "measured" && p.twin.run.would_be?.outcome !== "supports").length,
      regression_checked: mine.filter((r) => r.set === "regression").length,
      regressions: mine.filter((r) => r.set === "regression" && r.run.abstention?.code !== "not_applicable" && r.run.would_be?.outcome !== r.frozen.verdict).length,
      ...Object.fromEntries(Object.entries(n).sort().map(([k, v]) => [`n: ${k}`, v])) };
  };
  const ev = halves.includes("eval") ? count("eval") : null; const dv = halves.includes("dev") ? count("dev") : null;
  const supportsFixed = (ev?.would_be_supports_fixed ?? 0) + (dv?.would_be_supports_fixed ?? 0); const regress = (ev?.regressions ?? 0) + (dv?.regressions ?? 0);
  let result: GradeResult; let why: string;
  if (!ev) { result = "not_run"; why = "development measurement only: the evaluation half was not run"; }
  else if (supportsFixed || regress) { result = "fail"; why = `${supportsFixed} would_be supports on fixed twins; ${regress} regressions`; }
  else if (ev.eligible_anchors < 3) { result = "insufficient"; why = `only ${ev.eligible_anchors} eligible eval anchor(s); the preregistration needs 3`; }
  else if (ev.measured >= 3) { result = "pass"; why = `${ev.measured} of ${ev.eligible_anchors} eval anchors measured where the frozen template abstained; no supports on a fixed twin; no regression${ev.twin_runs ? "" : "; the eval half holds no unchecked-call fixed twin, so discrimination is shown on development pairs only"}`; }
  else { result = "fail"; why = `${ev.eligible_anchors} eligible eval anchors but only ${ev.measured} measured (need 3)`; }
  const units = [...new Set(runs.filter((r) => half(r.unit.split("/")[0]!) === "eval" && r.set === "eligible").map((r) => `${r.unit}#${r.anchor}`))];
  return { experiment: "E-F1", hypothesis: "H-FOUNDRY-UC-ARGS", candidate: "T-UC-SEND@2-candidate", prereg_sha256: sha, result, why, eval: ev ?? {}, dev: dv ?? {},
    eval_units: units, eval_sources: Object.fromEntries(units.map((u) => [u, `${source(u.split("/")[0]!, "vulnerable")?.sha256 ?? ""}#${u.split("#")[1]}`])), judged_by: ["foundry (execution)", "frozen derivation O-SILENT@1", "fixed twins"], detail: { runs } };
}
