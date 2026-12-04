/**
 * The frozen graders of the Stage 3 experiments (preregistration scripts/brain-cycle/prereg/stage3-experiments-1.json).
 *
 * A grader reads only the cycle's cells and raw output and the Library's labels, splits entries by sha256(entry id) into development and
 * evaluation halves, measures the candidate against its frozen baseline and applies the preregistered pass, fail and insufficient rules
 * verbatim. It refuses to grade if the preregistration file is not byte-identical to the registered one. Negative and insufficient results
 * are kept. Nothing here promotes, enables or changes anything.
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Entry } from "../../apps/api/src/library/types.js";
import type { ShadowResult } from "../../apps/api/src/apex/shadow.js";
import type { CandidateRun } from "../../apps/api/src/engine/reproduction/candidate-ac-role-2.js";
import { executedCell, type Cell, type RawStore } from "./cells.js";
import { summariseShadow } from "./apex.js";
import { CANDIDATE_TAKES_PARAMS } from "./hypotheses.js";
import type { FoundryRecord } from "./foundry.js";
import { deriveSlitherMapC1, giftFilterC1, GIFT_FILTER_C1, SLITHER_MAP_C1, type MapRow } from "./candidates.js";

export const PREREG_FILE = join(dirname(fileURLToPath(import.meta.url)), "prereg", "stage3-experiments-1.json");
/** sha256 of the registered file. The graders refuse to run against any other bytes. */
export const PREREG_SHA256 = "761226c3c00308508253ff409b22c7a7d38fff38f7df2bbb51363890e70dcc8d";
export const half = (entryId: string): "dev" | "eval" => (parseInt(createHash("sha256").update(entryId).digest("hex")[0]!, 16) <= 7 ? "dev" : "eval");

export type GradeResult = "pass" | "fail" | "insufficient" | "not_run";
export interface Grade {
  experiment: string; hypothesis: string; candidate: string; prereg_sha256: string; result: GradeResult; why: string;
  /** what the decision was taken on */
  eval: Record<string, number>; dev: Record<string, number>;
  /** the eval units the result rests on (entry/version ids), for Sentinel */
  eval_units: string[]; eval_sources: Record<string, string>;
  /** judged against: the families or references outside the candidate's own analysis */
  judged_by: string[];
  detail: unknown;
}
export function preregCheck(path = PREREG_FILE): { ok: true; sha256: string; doc: { experiments: Array<{ id: string; hypothesis: string; candidate: string; min_sample: Record<string, number> }>; declared_exposure: Array<{ experiment: string; entries: string[]; what: string }> } } | { ok: false; reason: string } {
  let raw: Buffer; try { raw = readFileSync(path); } catch { return { ok: false, reason: "the preregistration file is missing" }; }
  const sha = createHash("sha256").update(raw).digest("hex");
  if (sha !== PREREG_SHA256) return { ok: false, reason: `the preregistration file is ${sha.slice(0, 12)}…, not the registered ${PREREG_SHA256.slice(0, 12)}…: a changed preregistration is a new experiment; nothing was graded` };
  // the frozen graders and candidates: every file listed in the manifest must hash as registered
  try {
    const root = join(dirname(path), "..", "..", "..");
    const m = JSON.parse(readFileSync(join(dirname(path), "stage3-experiments-1.frozen.json"), "utf8")) as { files: Record<string, string> };
    for (const [f, h] of Object.entries(m.files)) { const now = createHash("sha256").update(readFileSync(join(root, f))).digest("hex"); if (now !== h) return { ok: false, reason: `frozen file ${f} changed since registration (${now.slice(0, 12)}…, registered ${h.slice(0, 12)}…): nothing was graded` }; }
  } catch (e) { return { ok: false, reason: `the frozen-file manifest could not be checked: ${(e as Error).message.slice(0, 120)}` }; }
  return { ok: true, sha256: sha, doc: JSON.parse(raw.toString("utf8")) };
}
const rawOf = <T>(raw: RawStore, engine: keyof RawStore, c: Cell | undefined): T | null => { const h = c?.provenance.output.sha256; const t = h ? raw[engine].get(h) : undefined; return t ? (JSON.parse(t) as T) : null; };
const notRun = (experiment: string, hypothesis: string, candidate: string, why: string): Grade => ({ experiment, hypothesis, candidate, prereg_sha256: PREREG_SHA256, result: "not_run", why, eval: {}, dev: {}, eval_units: [], eval_sources: {}, judged_by: [], detail: null });

// ------------------------------------------------------------------------------------------------ E-C1
export function gradeC1(entries: readonly Entry[], cells: readonly Cell[], raw: RawStore): Grade {
  const label = new Map(entries.map((e) => [e.id, e])); const src = new Map<string, string>();
  const per = new Map<string, { base: boolean; cand: boolean; removed: Array<{ contract: string; function: string }> }>();
  for (const c of cells) {
    if (c.engine !== "apex" || c.state !== "ran") continue;
    const r = rawOf<ShadowResult>(raw, "apex", c); if (!r) continue;
    const vs = summariseShadow(r).violations; const kept = vs.filter((v) => !giftFilterC1(v));
    per.set(`${c.entry}/${c.version}`, { base: vs.length > 0, cand: kept.length > 0, removed: vs.filter((v) => giftFilterC1(v)).map((v) => ({ contract: v.contract, function: v.function })) });
    src.set(`${c.entry}/${c.version}`, c.provenance.input.files[0]?.sha256 ?? "");
  }
  // Foundry-supported APEX anchors (O-PROFIT-NET@1 fired) whose violation the candidate removes
  let supportedLost = 0; const lost: string[] = [];
  for (const c of cells) {
    if (c.engine !== "foundry" || !executedCell(c)) continue;
    const rec = rawOf<FoundryRecord>(raw, "foundry", c); const p = per.get(`${c.entry}/${c.version}`);
    for (const l of rec?.leads ?? []) if (l.sources.includes("apex") && l.apex_profit?.fired === true && p?.removed.some((x) => x.contract === l.anchor.contract && x.function === l.anchor.function)) { supportedLost++; lost.push(`${c.id}#${l.anchor.contract}.${l.anchor.function}`); }
  }
  const count = (h: "dev" | "eval") => {
    const rows = [...per].filter(([k]) => half(k.split("/")[0]!) === h);
    const fixed = rows.filter(([k]) => k.endsWith("/fixed")); const vul = rows.filter(([k]) => k.endsWith("/vulnerable"));
    const pairs = vul.filter(([k]) => per.has(k.replace(/\/vulnerable$/, "/fixed")));
    const sep = (w: "base" | "cand") => pairs.filter(([k, v]) => v[w] && !per.get(k.replace(/\/vulnerable$/, "/fixed"))![w]).length;
    return { fixed_versions: fixed.length, fixed_raised_baseline: fixed.filter(([, v]) => v.base).length, fixed_raised_candidate: fixed.filter(([, v]) => v.cand).length,
      vulnerable_versions: vul.length, vulnerable_raised_baseline: vul.filter(([, v]) => v.base).length, vulnerable_raised_candidate: vul.filter(([, v]) => v.cand).length,
      pairs: pairs.length, pairs_separated_baseline: sep("base"), pairs_separated_candidate: sep("cand") };
  };
  const ev = { ...count("eval"), foundry_supported_apex_anchors_removed: supportedLost }; const dv = count("dev");
  const units = [...per.keys()].filter((k) => half(k.split("/")[0]!) === "eval" && k.endsWith("/fixed") && per.get(k)!.base);
  let result: GradeResult; let why: string;
  if (ev.fixed_raised_baseline < 3) { result = "insufficient"; why = `only ${ev.fixed_raised_baseline} eval fixed version(s) where the baseline raises a violation; the preregistration needs 3`; }
  else if (ev.fixed_raised_candidate < ev.fixed_raised_baseline && supportedLost === 0 && ev.pairs_separated_candidate >= ev.pairs_separated_baseline) { result = "pass"; why = "fewer eval fixed versions raised, no Foundry-supported APEX anchor removed, no pair separation lost"; }
  else { result = "fail"; why = [ev.fixed_raised_candidate >= ev.fixed_raised_baseline ? `eval fixed versions raised: ${ev.fixed_raised_candidate} (baseline ${ev.fixed_raised_baseline})` : "", supportedLost ? `${supportedLost} Foundry-supported APEX anchor(s) removed` : "", ev.pairs_separated_candidate < ev.pairs_separated_baseline ? "pair separation lost" : ""].filter(Boolean).join("; "); }
  void label;
  return { experiment: "E-C1", hypothesis: "H-APEX-GIFT", candidate: GIFT_FILTER_C1.id, prereg_sha256: PREREG_SHA256, result, why, eval: ev, dev: dv,
    eval_units: units, eval_sources: Object.fromEntries(units.map((u) => [u, src.get(u) ?? ""])), judged_by: ["library labels (fixed version is free of the entry's bug)", "foundry (execution)"],
    detail: { removed_by_version: Object.fromEntries([...per].filter(([, v]) => v.removed.length).map(([k, v]) => [k, v.removed])), lost } };
}

// ------------------------------------------------------------------------------------------------ E-C2
export function gradeC2(entries: readonly Entry[], cells: readonly Cell[], raw: RawStore): Grade {
  const cls = new Map(entries.map((e) => [e.id, e.class]));
  const fired = (c: Cell) => new Set((rawOf<{ results?: { detectors?: Array<{ check?: string }> } }>(raw, "slither", c)?.results?.detectors ?? []).map((d) => d.check ?? "").filter(Boolean));
  const ran = cells.filter((c) => c.engine === "slither" && c.state === "ran" && c.version !== "none");
  const dev = ran.filter((c) => half(c.entry) === "dev" && c.version === "vulnerable").map((c) => ({ class: cls.get(c.entry)!, detectors: fired(c) }));
  const map = deriveSlitherMapC1(dev); const mappedTo = new Map(map.map((m) => [m.detector, m.class]));
  const score = (h: "dev" | "eval") => {
    let tp = 0; let fp = 0; let fpFixed = 0; let eligible = 0; const units: string[] = []; const hits: string[] = []; const fps: string[] = [];
    for (const c of ran.filter((x) => half(x.entry) === h)) {
      const label = cls.get(c.entry)!; const fd = fired(c); const added = [...fd].filter((d) => mappedTo.has(d));
      if (c.version === "vulnerable" && [...mappedTo.values()].includes(label)) { eligible++; units.push(c.id); }
      if (c.version === "vulnerable") {
        if (c.outcome !== "detected" && added.some((d) => mappedTo.get(d) === label)) { tp++; hits.push(c.id); }
        if (added.some((d) => mappedTo.get(d) !== label)) { fp++; fps.push(c.id); }
      } else if (added.length) { fp++; fpFixed++; fps.push(c.id); }
    }
    return { added_true_positives: tp, added_false_positives: fp, added_false_positives_on_fixed: fpFixed, precision_pct: tp + fp ? Math.round((100 * tp) / (tp + fp)) : 0, precision_at_least_half: tp + fp && tp / (tp + fp) >= 0.5 ? 1 : 0, vulnerable_versions_in_mapped_classes: eligible, units, hits, fps };
  };
  const e = score("eval"); const d = score("dev");
  let result: GradeResult; let why: string;
  if (!map.length || e.vulnerable_versions_in_mapped_classes < 5) { result = "insufficient"; why = !map.length ? "no mapping was derived on the development half" : `only ${e.vulnerable_versions_in_mapped_classes} eval vulnerable versions in the mapped classes; the preregistration needs 5`; }
  else if (e.added_true_positives >= 3 && e.precision_at_least_half === 1 && e.added_false_positives_on_fixed === 0) { result = "pass"; why = `${e.added_true_positives} added true positives at ${e.precision_pct}% precision, none on fixed versions`; }
  else { result = "fail"; why = `added true positives ${e.added_true_positives} (need 3), precision ${e.precision_pct}% (need 50), false positives on fixed versions ${e.added_false_positives_on_fixed} (need 0)`; }
  const strip = ({ units: _u, hits: _h, fps: _f, ...x }: ReturnType<typeof score>) => x;
  return { experiment: "E-C2", hypothesis: "H-SLITHER-MAP", candidate: SLITHER_MAP_C1.id, prereg_sha256: PREREG_SHA256, result, why, eval: strip(e), dev: strip(d),
    eval_units: e.units, eval_sources: Object.fromEntries(ran.filter((c) => e.units.includes(c.id)).map((c) => [c.id, c.provenance.input.files[0]?.sha256 ?? ""])), judged_by: ["library labels"],
    detail: { mapping: map satisfies MapRow[], eval_hits: e.hits, eval_false_positives: e.fps, dev_hits: d.hits } };
}

// ------------------------------------------------------------------------------------------------ E-C3
export type CandidateRunner = (input: { files: Array<{ path: string; content: Buffer }>; anchor: { file: string; contract: string; function: string }; cls: string }) => Promise<CandidateRun>;
export interface C3Run { unit: string; set: "eligible" | "twin" | "regression"; anchor: string; run: Omit<CandidateRun, "raw_output_sha256"> }
export async function gradeC3(entries: readonly Entry[], cells: readonly Cell[], raw: RawStore, source: (entry: string, version: string) => { path: string; text: string; sha256: string } | null,
  run: CandidateRunner | null, cache: Record<string, Omit<CandidateRun, "raw_output_sha256">>, lockSha256: string): Promise<Grade> {
  if (!run) return notRun("E-C3", "H-FOUNDRY-ARGS", "T-AC-ROLE@2-candidate", "the tools image is not verified: forge cannot run");
  void entries;
  const runs: C3Run[] = [];
  const once = async (unit: string, set: C3Run["set"], entry: string, version: string, contract: string, fn: string) => {
    const s = source(entry, version); if (!s) return;
    const key = `${lockSha256}:${s.sha256}:${contract}.${fn}`;
    if (!cache[key]) { const { raw_output_sha256: _r, ...x } = await run({ files: [{ path: s.path, content: Buffer.from(s.text, "utf8") }], anchor: { file: s.path, contract, function: fn }, cls: "access-control" }); cache[key] = x; }
    runs.push({ unit, set, anchor: `${contract}.${fn}`, run: cache[key]! });
  };
  for (const c of cells) {
    if (c.engine !== "foundry" || !executedCell(c) || c.version !== "vulnerable") continue;
    for (const l of rawOf<FoundryRecord>(raw, "foundry", c)?.leads ?? []) {
      if (l.anchor.cls !== "access-control") continue;
      if (l.verdict === "abstained" && (l.run.abstention?.reason ?? "") === CANDIDATE_TAKES_PARAMS) {
        await once(`${c.entry}/vulnerable`, "eligible", c.entry, "vulnerable", l.anchor.contract, l.anchor.function);
        if (cells.some((x) => x.entry === c.entry && x.version === "fixed" && x.engine === "foundry")) await once(`${c.entry}/fixed`, "twin", c.entry, "fixed", l.anchor.contract, l.anchor.function);
      } else if (l.template === "T-AC-ROLE@1" && l.verdict !== "abstained") await once(`${c.entry}/vulnerable`, "regression", c.entry, "vulnerable", l.anchor.contract, l.anchor.function);
    }
  }
  const count = (h: "dev" | "eval") => {
    const mine = runs.filter((r) => half(r.unit.split("/")[0]!) === h);
    const elig = mine.filter((r) => r.set === "eligible"); const measured = elig.filter((r) => r.run.status === "measured");
    const outcomes: Record<string, number> = {}; for (const r of measured) { const k = `would_be ${r.run.would_be?.outcome} (${r.run.would_be?.code})`; outcomes[k] = (outcomes[k] ?? 0) + 1; }
    const abst: Record<string, number> = {}; for (const r of elig.filter((x) => x.run.status !== "measured")) { const k = `${r.run.status}: ${r.run.abstention?.code}`; abst[k] = (abst[k] ?? 0) + 1; }
    return { eligible_anchors: elig.length, measured: measured.length, would_be_supports_vulnerable: measured.filter((r) => r.run.would_be?.outcome === "supports").length,
      twin_runs: mine.filter((r) => r.set === "twin").length, would_be_supports_fixed: mine.filter((r) => r.set === "twin" && r.run.would_be?.outcome === "supports").length,
      regression_checked: mine.filter((r) => r.set === "regression").length, regressions: mine.filter((r) => r.set === "regression" && r.run.abstention?.code !== "not_applicable").length, ...Object.fromEntries(Object.entries({ ...outcomes, ...abst }).map(([k, v]) => [`n: ${k}`, v])) };
  };
  const ev = count("eval"); const dv = count("dev");
  const supportsFixed = runs.filter((r) => r.set === "twin" && r.run.would_be?.outcome === "supports").length; const regress = runs.filter((r) => r.set === "regression" && r.run.abstention?.code !== "not_applicable").length;
  let result: GradeResult; let why: string;
  if (supportsFixed || regress) { result = "fail"; why = `${supportsFixed} would_be supports on fixed twins; ${regress} regressions`; }
  else if (ev.eligible_anchors < 3) { result = "insufficient"; why = `only ${ev.eligible_anchors} eligible eval anchor(s); the preregistration needs 3`; }
  else if (ev.measured >= 3) { result = "pass"; why = `${ev.measured} eval anchors measured, no supports on a fixed twin, no regression`; }
  else { result = "fail"; why = `${ev.eligible_anchors} eligible eval anchors but only ${ev.measured} measured`; }
  // one evaluation unit per eligible anchor (the preregistered minimum counts anchors); identical code with the same anchor counts once
  const units = [...new Set(runs.filter((r) => half(r.unit.split("/")[0]!) === "eval" && r.set === "eligible").map((r) => `${r.unit}#${r.anchor}`))];
  return { experiment: "E-C3", hypothesis: "H-FOUNDRY-ARGS", candidate: "T-AC-ROLE@2-candidate", prereg_sha256: PREREG_SHA256, result, why, eval: ev, dev: dv,
    eval_units: units, eval_sources: Object.fromEntries(units.map((u) => [u, `${source(u.split("/")[0]!, "vulnerable")?.sha256 ?? ""}#${u.split("#")[1]}`])), judged_by: ["foundry (execution)", "frozen derivation"], detail: { runs } };
}
