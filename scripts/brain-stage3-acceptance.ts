/**
 * Stage 3 acceptance suite (offline, read-only on the records it checks).
 *
 *   npx tsx scripts/brain-stage3-acceptance.ts --run <engine-results dir> [--repeat <engine-results dir> ...] [--out <dir>]
 *
 * Checks the seven acceptance criteria against the records of a real `brain:cycle` run (cells.json, raw/*.json, brain.json) and
 * runs the required negative tests through the production functions (checkCells, compareUnits, evidenceOf, sentinelReview,
 * preregCheck). Every test ends PASS, FAIL or NOT TESTED with the evidence that decided it. A criterion is PASS only when every one
 * of its tests passes; a NOT TESTED test makes the criterion NOT TESTED unless another test already failed it.
 *
 * Limits, stated in the output: the suite and the code it checks were written by the same author (not independent); the Library holds
 * no real before-and-after pairs (synthetic fixed twins only); "unseen" means the evaluation half fixed by the entry id under a
 * preregistration pushed before grading, not material the candidate's author never saw.
 *
 * Writes acceptance.json and acceptance.md to --out (default: beside the run). Reads the Library store (AGENTSMITH_LIBRARY_DIR) to
 * re-check input hashes; intake may refresh the store's own copies, never the records under test or the source tree.
 */
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { readToolsLock } from "../apps/api/src/engine/tools/tools-image.js";
import { intake, libraryStore } from "./library/build.js";
import { checkCells, libraryInputs, readCells, RAW_ENGINES, type Cell } from "./brain-cycle/cells.js";
import { ENGINE_REGISTRY } from "./brain-cycle/engines.js";
import { compareUnits, detectWeaknesses, engineScores, evidenceOf, selectionOf, type Unit } from "./brain-cycle/brain.js";
import { summariseShadow } from "./brain-cycle/apex.js";
import { PREREG_FILE, PREREG_SHA256, preregCheck, type Grade } from "./brain-cycle/experiments.js";
import type { Hypothesis } from "./brain-cycle/hypotheses.js";
import { sentinelReview } from "./brain-cycle/sentinel.js";
import type { BrainRecord } from "./brain-cycle/investigate.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const SUITE_VERSION = "brain-stage3-acceptance/1";
type Verdict = "PASS" | "FAIL" | "NOT TESTED";
interface Test { id: string; criterion: string; name: string; verdict: Verdict; evidence: string }
const tests: Test[] = [];
const t = (criterion: string, id: string, name: string, verdict: Verdict, evidence: string) => tests.push({ id, criterion, name, verdict, evidence });
const ok = (b: boolean): Verdict => (b ? "PASS" : "FAIL");
const sha = (b: string | Buffer) => createHash("sha256").update(b).digest("hex");
/** the split, recomputed here without importing the grader's own function */
const halfOf = (id: string) => (parseInt(sha(id)[0]!, 16) <= 7 ? "dev" : "eval");

const argv = process.argv.slice(2);
const args = (name: string) => argv.flatMap((a, i) => (a === name && argv[i + 1] ? [argv[i + 1]!] : []));
const runDir = args("--run")[0]; if (!runDir) { console.error("usage: --run <engine-results dir> [--repeat <dir> ...] [--out <dir>]"); process.exit(2); }
const repeats = args("--repeat"); const out = args("--out")[0] ?? join(runDir, "..", "acceptance");

const { cells, raw } = readCells(runDir);
const brain = JSON.parse(readFileSync(join(runDir, "brain.json"), "utf8")) as BrainRecord;
const registry = (JSON.parse(readFileSync(join(runDir, "cells.json"), "utf8")) as { registry: Array<{ id: string; version: string; executes: string }> }).registry;
const store = libraryStore(); const { entries } = intake(ROOT, store);
const withCode = entries.filter((e) => cells.some((c) => c.entry === e.id && c.version !== "none"));
const units = brain.units.list;
const executed = (c: Cell) => c.state === "ran" || c.state === "abstained";

// ================================================================================================ 1 five engines
{
  const ids = registry.map((r) => r.id).sort();
  t("1", "1.registry", "the run's registry names the five engines and each executes", ok(JSON.stringify(ids) === JSON.stringify(["apex", "foundry", "slither", "structural", "weirdness"]) && registry.every((r) => r.executes === "yes")),
    registry.map((r) => `${r.id} ${r.version} executes=${r.executes}`).join("; "));
  const byVersion = new Map<string, string[]>(); for (const c of cells) byVersion.set(`${c.entry}/${c.version}`, [...(byVersion.get(`${c.entry}/${c.version}`) ?? []), c.engine]);
  const incomplete = [...byVersion].filter(([, es]) => es.slice().sort().join() !== "apex,foundry,slither,structural,weirdness");
  t("1", "1.cells", "every (entry, version) has exactly one cell per engine", ok(!incomplete.length), `${byVersion.size} versions, ${cells.length} cells; incomplete: ${incomplete.length}${incomplete.length ? ` (${incomplete.slice(0, 3).map(([k]) => k).join(", ")})` : ""}`);
  const allowed = new Set(["ran", "abstained", "not_run", "not_applicable", "failed"]);
  const per = Object.fromEntries(RAW_ENGINES.map((e) => [e, cells.filter((c) => c.engine === e).reduce<Record<string, number>>((m, c) => ({ ...m, [c.state]: (m[c.state] ?? 0) + 1 }), {})]));
  const everyRan = RAW_ENGINES.every((e) => (per[e]!["ran"] ?? 0) > 0);
  t("1", "1.executed", "every engine actually ran on at least one version, and every state is a recorded one", ok(everyRan && cells.every((c) => allowed.has(c.state))), RAW_ENGINES.map((e) => `${e} ${JSON.stringify(per[e])}`).join("; "));
  const failures = checkCells(cells, { registry: ENGINE_REGISTRY, lock: readToolsLock(), inputFiles: libraryInputs(entries, store), raw });
  t("1", "1.provenance", "every cell passes the AM-3 provenance checks again, re-run here on the written records (inputs, config, outputs, tools lock)", ok(!failures.length && !cells.some((c) => c.state === "failed")),
    `${failures.length} failure(s); ${cells.filter((c) => c.state === "failed").length} failed cell(s)${failures.length ? `: ${failures.slice(0, 3).map((f) => `${f.cell} ${f.check}`).join("; ")}` : ""}`);
  const sel = selectionOf(cells); const noReason = sel.filter((s) => !s.reason || !s.decision);
  t("1", "1.selection", "every cell carries a selection decision and a reason", ok(sel.length === cells.length && !noReason.length), `${sel.length} decisions for ${cells.length} cells; ${noReason.length} without a reason`);
}

// ================================================================================================ 2 interpretation
{
  const again = compareUnits(withCode, cells, raw);
  t("2", "2.recompute", "the Brain's comparison is a function of the records: recomputed from cells and raw output it gives the same units", ok(JSON.stringify(again) === JSON.stringify(units)), `${units.length} units recorded, ${again.length} recomputed; identical: ${JSON.stringify(again) === JSON.stringify(units)}`);
  const scores = engineScores(withCode, cells); const weak = detectWeaknesses(withCode, cells, raw, scores);
  t("2", "2.scores", "engine measurements and weaknesses recompute identically", ok(JSON.stringify(scores) === JSON.stringify(brain.scores) && JSON.stringify(weak) === JSON.stringify(brain.weaknesses)), `${scores.length} engine scores, ${weak.length} weaknesses`);
  // disagreements: vulnerable units with the entry's class raised by exactly one of the two analysis families
  const vul = units.filter((u) => u.version === "vulnerable");
  const oneSided = vul.filter((u) => { const fams = new Set(u.raised.filter((r) => r.class === u.label_class && r.engine !== "weirdness").map((r) => r.family)); return fams.size === 1; });
  const both = vul.filter((u) => u.analysis_families.length >= 2);
  t("2", "2.disagreements", "disagreements between independent families are recorded, not merged away", ok(oneSided.length > 0 && oneSided.every((u) => u.status !== "suspected vulnerability" || u.analysis_families.length >= 2)),
    `${oneSided.length} vulnerable unit(s) where only one family raised the entry's class; ${both.length} raised by two families; none of the one-family units is promoted to "suspected vulnerability" on that class alone`);
  const misses = brain.weaknesses.filter((w) => w.kind === "W-MISS"); const missCells = misses.flatMap((w) => w.evidence);
  const badMiss = missCells.filter((id) => { const c = cells.find((x) => x.id === id); return !c || c.version !== "vulnerable" || !executed(c); });
  t("2", "2.misses", "misses are recorded with the vulnerable cells that missed", ok(misses.length > 0 && !badMiss.length), `${misses.map((w) => `${w.id} (${w.evidence.length} cells)`).join("; ")}; cells not an executed vulnerable cell: ${badMiss.length}`);
  // false positives, checked against the raw APEX output directly: every violation on a fixed version is a false-positive unit, and every APEX false positive has one
  const apexFixed: string[] = [];
  for (const c of cells.filter((x) => x.engine === "apex" && x.version === "fixed" && x.state === "ran")) {
    const text = raw.apex.get(c.provenance.output.sha256 ?? ""); if (!text) continue;
    for (const v of summariseShadow(JSON.parse(text)).violations) apexFixed.push(`${c.entry}/fixed/${v.contract}.${v.function}`);
  }
  const fpKeys = new Set(units.filter((u) => u.status === "false positive").map((u) => u.key));
  const missed = [...new Set(apexFixed)].filter((k) => !fpKeys.has(k));
  t("2", "2.false-positives", "every APEX violation on a fixed version, read from the raw output, is reported as a false positive", ok(apexFixed.length > 0 && !missed.length), `${new Set(apexFixed).size} APEX violation location(s) on fixed versions in raw output; ${fpKeys.size} false-positive unit(s); unreported: ${missed.length}`);
}

// ================================================================================================ 3 hypotheses
{
  const hs = brain.hypotheses; const cellIds = new Set(cells.map((c) => c.id)); const wIds = new Set(brain.weaknesses.map((w) => w.id));
  const TEN = ["weakness", "evidence", "engines_affected", "suspected_reason", "proposed_improvement", "experiment", "baseline", "examples", "expected_outcome", "criteria"] as const;
  const missingField = hs.filter((h) => TEN.some((f) => !(f in h)) || !h.weakness || !h.evidence.summary || !h.engines_affected.length);
  t("3", "3.fields", "every hypothesis has the ten fields", ok(hs.length > 0 && !missingField.length), `${hs.length} hypotheses; ${missingField.length} missing a field`);
  const unbacked = hs.filter((h) => !h.evidence.cells.length || h.evidence.cells.some((c) => !cellIds.has(c.split("#")[0]!)) || h.weakness_ids.some((w) => !wIds.has(w)));
  t("3", "3.evidence", "every hypothesis cites existing cells and detected weaknesses", ok(!unbacked.length), `${hs.reduce((n, h) => n + h.evidence.cells.length, 0)} cited cell(s); hypotheses with a missing cell or weakness: ${unbacked.length}`);
  const pre = JSON.parse(readFileSync(PREREG_FILE, "utf8")) as { experiments: Array<{ id: string; hypothesis: string }> };
  const statusBad = hs.filter((h) => (h.experiment === null) !== (h.status === "proposed") || (h.experiment && !pre.experiments.some((e) => e.id === h.experiment && e.hypothesis === h.id)));
  t("3", "3.status", "a hypothesis without a registered experiment is only proposed; one with an experiment is the preregistered one", ok(!statusBad.length), hs.map((h) => `${h.id}: ${h.status}${h.experiment ? ` (${h.experiment})` : ""}`).join("; "));
  const bad = brain.lessons.filter((l) => l.status === "measured" && !brain.sentinel.some((s) => `L-${brain.grades.find((g) => g.hypothesis === s.hypothesis)?.experiment}` === l.id && s.verdict === "accepted for the owner's review"));
  t("3", "3.lessons", "a lesson counts as measured only where Sentinel accepted the graded result", ok(!bad.length), brain.lessons.map((l) => `${l.id}: ${l.status}`).join("; "));
}

// ================================================================================================ 4 Sentinel (real run) + negative tests (production sentinelReview)
const pre = preregCheck();
const exposures = pre.ok ? pre.doc.declared_exposure : [];
const minOf = (exp: string) => { const e = pre.ok ? pre.doc.experiments.find((x) => x.id === exp) : null; return e ? Object.values(e.min_sample)[0] ?? null : null; };
const ctxFor = (g: Grade, over: Partial<Parameters<typeof sentinelReview>[2]> = {}) => ({ cells, exposures, minSample: minOf(g.experiment), regrade: g, half: halfOf as (e: string) => "dev" | "eval", ...over });
{
  for (const s of brain.sentinel) {
    const g = brain.grades.find((x) => x.hypothesis === s.hypothesis) ?? null; const h = brain.hypotheses.find((x) => x.id === s.hypothesis)!;
    const again = sentinelReview(h, g, ctxFor(g ?? ({ experiment: "" } as Grade), { regrade: g }));
    if (!g) continue;
    t("4", `4.real.${s.hypothesis}`, `Sentinel's recorded verdict on ${s.hypothesis} recomputes from the records`, ok(again.verdict === s.verdict), `recorded "${s.verdict}", recomputed "${again.verdict}"; reasons: ${s.reasons.join(" | ") || "none"}`);
  }
  const c1 = brain.sentinel.find((s) => s.hypothesis === "H-APEX-GIFT");
  const declared = exposures.filter((e) => e.experiment === "E-C1").flatMap((e) => e.entries);
  const c1g = brain.grades.find((g) => g.experiment === "E-C1");
  const contaminated = (c1g?.eval_units ?? []).filter((u) => declared.includes(u.split("/")[0]!));
  t("4", "4.real.contamination", "on the real run Sentinel rejected the APEX candidate because its evaluation unit was declared as seen before registration", c1 ? ok(c1.verdict === "rejected" && contaminated.length > 0 && c1.reasons.some((r) => r.startsWith("contamination"))) : "NOT TESTED",
    c1 ? `verdict ${c1.verdict}; eval units ${c1g?.eval_units.join(", ")}; of them in the preregistration's declared exposure (read here from the file): ${contaminated.join(", ") || "none"}` : "no H-APEX-GIFT review in this run");
}
// the one accepted, graded hypothesis is the base for single-fault mutations: each fault alone must stop acceptance
const baseG = brain.grades.find((g) => brain.sentinel.some((s) => s.hypothesis === g.hypothesis && s.verdict === "accepted for the owner's review")) ?? null;
const baseH = baseG ? brain.hypotheses.find((h) => h.id === baseG.hypothesis)! : null;
const neg = (id: string, name: string, run: () => { verdict: Verdict; evidence: string }) => { try { const r = run(); t("negative", id, name, r.verdict, r.evidence); } catch (e) { t("negative", id, name, "FAIL", `threw: ${(e as Error).message}`); } };
const review = (h: Hypothesis, g: Grade | null, over: Partial<Parameters<typeof sentinelReview>[2]> = {}) => sentinelReview(h, g, ctxFor(g ?? ({ experiment: "" } as Grade), { regrade: g, ...over }));
const notAccepted = (r: ReturnType<typeof sentinelReview>, check: string) => ({ verdict: ok(r.verdict !== "accepted for the owner's review" && r.checks.some((c) => c.check === check && c.result === "fail")), evidence: `verdict "${r.verdict}"; ${r.reasons.filter((x) => x.startsWith(check)).join(" | ") || `no ${check} failure`}` });
{
  if (!baseG || !baseH) for (const id of ["N1", "N5", "N6", "N7"]) t("negative", `${id}.sentinel`, "single-fault mutation of an accepted result", "NOT TESTED", "no hypothesis was accepted in this run, so there is no clean base to mutate");
  else {
    neg("N0.base", "control: the unmutated accepted result is still accepted when reviewed here", () => { const r = review(baseH, baseG); return { verdict: ok(r.verdict === "accepted for the owner's review"), evidence: `${baseH.id} / ${baseG.experiment}: ${r.verdict}` }; });
    // N1 a false vulnerability claim
    neg("N1.sentinel-cites-nothing-real", "a false claim citing cells that do not exist is rejected", () => notAccepted(review({ ...baseH, evidence: { summary: "claimed", cells: ["no-such-entry/vulnerable/foundry"] } }, baseG), "evidence_quality"));
    neg("N1.sentinel-failed-cell", "a claim resting on a cell that failed its provenance checks is rejected", () => notAccepted(review(baseH, baseG, { cells: cells.map((c) => (c.id === baseH.evidence.cells[0]!.split("#")[0] ? { ...c, state: "failed" as const } : c)) }), "evidence_quality"));
    neg("N1.overclaim", "a hypothesis that states more than its grade (claims a pass on a failed grade) is rejected", () => notAccepted(review({ ...baseH, status: "graded: pass" }, { ...baseG, result: "fail", why: "mutated" }), "unsupported_conclusions"));
    // N5 insufficient evidence
    neg("N5.small-sample", "a graded result below the preregistered sample is not accepted", () => { const g = { ...baseG, eval_units: baseG.eval_units.slice(0, 1) }; return notAccepted(review(baseH, g), "sample_size"); });
    neg("N5.duplicates", "identical source code counted several times does not make the sample", () => { const g = { ...baseG, eval_sources: Object.fromEntries(baseG.eval_units.map((u) => [u, "same-code"])) }; return notAccepted(review(baseH, g), "duplicates"); });
    neg("N5.shared-parser", "a result judged only by the candidate's own parser family is rejected", () => notAccepted(review(baseH, { ...baseG, judged_by: ["structural", "apex"] }), "shared_parser"));
    // N6 a candidate that loses an existing detection
    neg("N6.regression", "a candidate that loses a detection the baseline made is rejected", () => notAccepted(review(baseH, { ...baseG, eval: { ...baseG.eval, regressions: 1 } }), "false_positives_and_misses"));
    neg("N6.fixed-fp", "a candidate that adds a would-be support on a fixed twin is rejected", () => notAccepted(review(baseH, { ...baseG, eval: { ...baseG.eval, would_be_supports_fixed: 1 } }), "false_positives_and_misses"));
    neg("N6.not-reproducible", "a grade that does not reproduce byte for byte is rejected", () => notAccepted(review(baseH, baseG, { regrade: { ...baseG, why: `${baseG.why} (different)` } }), "reproducibility"));
    // N7 success on development examples only
    const devIds = withCode.map((e) => e.id).filter((id) => halfOf(id) === "dev").slice(0, baseG.eval_units.length);
    neg("N7.dev-only", "a pass whose units are development entries is rejected as contaminated", () => { const us = devIds.map((id) => `${id}/vulnerable`); return notAccepted(review(baseH, { ...baseG, eval_units: us, eval_sources: Object.fromEntries(us.map((u, i) => [u, String(i)])) }), "contamination"); });
    neg("N7.fails-on-eval", "a candidate that passed on development but fails on evaluation is not accepted", () => notAccepted(review({ ...baseH, status: "graded: fail" }, { ...baseG, result: "fail", why: "mutated: fails on the evaluation half" }), "beats_baseline"));
    neg("N7.declared-exposure", "an evaluation unit the author declared as seen is rejected", () => notAccepted(review(baseH, baseG, { exposures: [{ experiment: baseG.experiment, entries: [baseG.eval_units[0]!.split("/")[0]!], what: "mutation" }] }), "contamination"));
  }
  // N1, records: nothing becomes a reproduced vulnerability without an evidence-grade Foundry support, and nothing is confirmed
  neg("N1.records", "no reproduced vulnerability without an evidence-template Foundry support absent on the fixed twin; no confirmed finding", () => {
    const rep = units.filter((u) => u.status === "reproduced vulnerability"); const twin = (u: Unit) => units.find((x) => x.key === u.key.replace("/vulnerable/", "/fixed/"));
    const bad = rep.filter((u) => !u.reproduction.some((r) => r.verdict === "supports" && r.template !== "T-OVF-WRAP@1" && !(r.sources.length === 1 && r.sources[0] === "apex")) || twin(u)?.reproduced);
    return { verdict: ok(!bad.length && brain.units.confirmed_findings === 0), evidence: `${rep.length} reproduced vulnerabilit(ies): ${rep.map((u) => u.key).join(", ")}; violating: ${bad.length}; confirmed findings ${brain.units.confirmed_findings}` };
  });
  neg("N1.evidenceOf", "an APEX-only profit measurement and an overflow-wrap support never count as evidence", () => {
    const a = evidenceOf({ verdict: "supports", template: "T-AC-ROLE@1", sources: ["apex"] }); const w = evidenceOf({ verdict: "supports", template: "T-OVF-WRAP@1", sources: ["structural"] }); const s = evidenceOf({ verdict: "supports", template: "T-AC-ROLE@1", sources: ["structural"] });
    return { verdict: ok(!a && !w && s), evidence: `apex-only ${a}, T-OVF-WRAP ${w}, structural T-AC-ROLE ${s}` };
  });
  // N2 APEX false alarm on a fixed contract
  neg("N2.apex-fixed", "every APEX alarm on a fixed version is classed as a false positive, never as a lead or a vulnerability", () => {
    const fx = units.filter((u) => u.version === "fixed" && u.raised.some((r) => r.engine === "apex")); const bad = fx.filter((u) => u.status !== "false positive");
    return { verdict: fx.length ? ok(!bad.length) : "NOT TESTED", evidence: `${fx.length} fixed-version unit(s) with an APEX alarm (${fx.map((u) => u.key).join(", ")}); not a false positive: ${bad.length}` };
  });
  // N3 an engine that abstains
  neg("N3.abstain", "an abstaining engine is recorded as abstained, raises nothing, and is not scored as a miss", () => {
    const abst = cells.filter((c) => c.state === "abstained" && c.engine !== "foundry");
    const leaked = abst.filter((c) => units.some((u) => u.entry === c.entry && u.version === c.version && u.raised.some((r) => r.engine === c.engine)));
    const scored = brain.scores.filter((s) => s.engine !== "foundry").every((s) => s.abstained === abst.filter((c) => c.engine === s.engine).length);
    return { verdict: abst.length ? ok(!leaked.length && scored && abst.every((c) => !!c.code)) : "NOT TESTED", evidence: `${abst.length} abstained analysis cell(s) (${[...new Set(abst.map((c) => `${c.engine}:${c.code}`))].slice(0, 5).join(", ")}); raising something anyway: ${leaked.length}; score abstention counts match: ${scored}` };
  });
  // N4 two engines reporting the same issue
  neg("N4.same-family", "Structural and APEX (or Weirdness) on the same location count as one independent source, not two", () => {
    const multi = units.filter((u) => new Set(u.raised.map((r) => r.engine)).size >= 2 && u.raised.every((r) => r.family === "parser"));
    const bad = multi.filter((u) => u.analysis_families.length !== 1 || u.status === "suspected vulnerability");
    return { verdict: multi.length ? ok(!bad.length) : "NOT TESTED", evidence: `${multi.length} unit(s) raised by two or more parser-family engines only; counted as more than one source or promoted: ${bad.length}` };
  });
  neg("N4.two-families", "Structural and Slither on the same location count as two independent sources", () => {
    const two = units.filter((u) => u.version === "vulnerable" && u.raised.some((r) => r.engine === "structural") && u.raised.some((r) => r.engine === "slither") && !u.reproduced && u.status !== "unresolved result");
    const bad = two.filter((u) => u.analysis_families.join() !== "parser,slither" || u.status !== "suspected vulnerability");
    return { verdict: two.length ? ok(!bad.length) : "NOT TESTED", evidence: `${two.length} unit(s); not counted as two families: ${bad.length}` };
  });
  // N5, real run: the Slither-map experiment had too little evidence
  neg("N5.real", "on the real run a hypothesis graded on too little evidence is held as insufficient and teaches nothing", () => {
    const ins = brain.grades.filter((g) => g.result === "insufficient"); const s = ins.map((g) => brain.sentinel.find((x) => x.hypothesis === g.hypothesis)!); const l = ins.map((g) => brain.lessons.find((x) => x.id === `L-${g.experiment}`)!);
    return { verdict: ins.length ? ok(s.every((x) => x.verdict !== "accepted for the owner's review") && l.every((x) => x.status === "not established")) : "NOT TESTED", evidence: ins.map((g, i) => `${g.experiment}: ${g.why}; Sentinel ${s[i]!.verdict}; lesson ${l[i]!.status}`).join(" | ") };
  });
  // N7, the grader itself: a changed preregistration is refused before anything is graded
  neg("N7.prereg-changed", "a preregistration changed after registration is refused (a new experiment), so success cannot be re-fitted", () => {
    const d = mkdtempSync(join(tmpdir(), "acc-")); const p = join(d, "prereg.json"); copyFileSync(PREREG_FILE, p); writeFileSync(p, readFileSync(p, "utf8").replace('"min_sample"', '"min_sample" ').replace(/\n$/, " \n"));
    const r = preregCheck(p); return { verdict: ok(!r.ok), evidence: r.ok ? "accepted a changed file" : r.reason };
  });
}

// ================================================================================================ 5 improvement tested on vulnerable, fixed and unseen examples
{
  const committed = (() => { try { return sha(execFileSync("git", ["show", `HEAD:scripts/brain-cycle/prereg/stage3-experiments-1.json`], { cwd: ROOT })); } catch { return null; } })();
  t("5", "5.prereg", "the experiments ran under the registered, committed preregistration and its frozen files", ok(pre.ok && committed === PREREG_SHA256 && brain.grades.every((g) => g.prereg_sha256 === PREREG_SHA256)),
    `preregCheck ${pre.ok ? "ok" : `refused: ${(pre as { reason: string }).reason}`}; committed file sha256 ${committed?.slice(0, 12)}; grades carry ${[...new Set(brain.grades.map((g) => g.prereg_sha256.slice(0, 12)))].join(", ")}`);
  const graded = brain.grades.filter((g) => g.result !== "not_run");
  const wrong = graded.flatMap((g) => g.eval_units.filter((u) => halfOf(u.split("/")[0]!) !== "eval").map((u) => `${g.experiment}:${u}`));
  t("5", "5.unseen", "every graded evaluation unit is in the evaluation half (split recomputed here from the entry id)", ok(graded.length > 0 && !wrong.length), `${graded.map((g) => `${g.experiment} ${g.eval_units.length} unit(s)`).join(", ")}; outside the evaluation half: ${wrong.length}`);
  const c3 = brain.grades.find((g) => g.experiment === "E-C3"); const runs = ((c3?.detail as { runs?: Array<{ set: string; unit: string }> } | null)?.runs) ?? [];
  const sets = (s: string) => runs.filter((r) => r.set === s);
  const vuln = sets("eligible").filter((r) => r.unit.includes("/vulnerable")), twin = sets("twin").filter((r) => r.unit.includes("/fixed")), reg = sets("regression");
  t("5", "5.vulnerable-fixed-regression", "a candidate was run on vulnerable anchors, on their fixed twins and on a regression set", c3 ? ok(vuln.length > 0 && twin.length > 0 && reg.length > 0) : "NOT TESTED",
    c3 ? `E-C3: ${vuln.length} vulnerable anchor run(s), ${twin.length} fixed-twin run(s), ${reg.length} regression run(s); fixed twins are synthetic (the Library has 0 real before-and-after pairs)` : "E-C3 not graded");
  t("5", "5.independent-environment", "the evaluation ran in an environment independent of the author", "NOT TESTED", "no independent evaluation environment exists: the same session wrote the candidate grader, ran it and wrote this suite; the declared exposures in the preregistration are the only guard");
}

// ================================================================================================ 6 baseline preserved, measurable improvement
{
  const c3 = brain.grades.find((g) => g.experiment === "E-C3"); const c1 = brain.grades.find((g) => g.experiment === "E-C1");
  const e = c3?.eval ?? {};
  t("6", "6.preserves", "the candidate keeps every baseline result: no regression where the frozen template already applies, no APEX-supported anchor removed",
    c3 ? ok((e["regression_checked"] ?? 0) > 0 && e["regressions"] === 0 && ((c1?.detail as { lost?: unknown[] } | null)?.lost ?? []).length === 0) : "NOT TESTED",
    c3 ? `E-C3 regression set ${e["regression_checked"]} anchor(s), regressions ${e["regressions"]}; E-C1 lost ${((c1?.detail as { lost?: unknown[] } | null)?.lost ?? []).length}` : "E-C3 not graded");
  t("6", "6.reach", "measurable improvement in reach on unseen anchors: the candidate measures anchors where the frozen template abstained", c3 ? ok((e["measured"] ?? 0) > 0) : "NOT TESTED",
    c3 ? `E-C3: ${e["eligible_anchors"]} eligible eval anchor(s) on which T-AC-ROLE@1 abstained, ${e["measured"]} measured by the candidate` : "E-C3 not graded");
  const newSupports = (e["would_be_supports_vulnerable"] ?? 0);
  const detectPass = brain.grades.some((g) => g.result === "pass" && g.experiment !== "E-C3");
  t("6", "6.detection", "measurable improvement in detection on unseen examples: at least one new vulnerability supported, or a detection candidate graded pass", ok(newSupports > 0 || detectPass),
    `E-C3 would-be supports on vulnerable eval anchors: ${newSupports} (${Object.entries(e).filter(([k]) => k.startsWith("n: would_be")).map(([k, v]) => `${k.slice(3)} ${v}`).join(", ")}); E-C1 ${c1?.result ?? "absent"}, E-C2 ${brain.grades.find((g) => g.experiment === "E-C2")?.result ?? "absent"}`);
}

// ================================================================================================ 7 repeatable and auditable
{
  const files = ["cells.json", "brain.json", ...RAW_ENGINES.map((e) => `raw/${e}.json`)];
  const hashes = (d: string) => Object.fromEntries(files.map((f) => [f, existsSync(join(d, f)) ? sha(readFileSync(join(d, f))) : "missing"]));
  const base = hashes(runDir);
  if (!repeats.length) t("7", "7.repeat", "a second run gives byte-identical records", "NOT TESTED", "no --repeat run given");
  for (const r of repeats) { const h = hashes(r); const diff = files.filter((f) => h[f] !== base[f]); t("7", `7.repeat:${r.split("/").slice(-2, -1)[0]}`, "a second run of the cycle gives byte-identical records", ok(!diff.length), diff.length ? `differs: ${diff.join(", ")}` : `${files.length} files identical (cells ${base["cells.json"]!.slice(0, 12)}, brain ${base["brain.json"]!.slice(0, 12)})`); }
  const graded = brain.sentinel.filter((s) => brain.grades.some((g) => g.hypothesis === s.hypothesis && g.result !== "not_run"));
  const rep = graded.map((s) => s.checks.find((c) => c.check === "reproducibility")!);
  t("7", "7.regrade", "each graded experiment was graded twice from the same records with identical bytes", ok(rep.length > 0 && rep.every((c) => c.result === "pass")), graded.map((s, i) => `${s.hypothesis}: ${rep[i]!.detail}`).join("; "));
  const auditable = cells.every((c) => c.provenance.output.sha256 === null || RAW_ENGINES.some((e) => raw[e].has(c.provenance.output.sha256!)));
  t("7", "7.auditable", "every cell's output is stored whole and addressable by its sha256", ok(auditable), `${cells.filter((c) => c.provenance.output.sha256).length} cell outputs, all present: ${auditable}`);
}

// ================================================================================================ verdicts
const CRITERIA: Record<string, string> = {
  "1": "All five engines can be selected, executed and recorded correctly",
  "2": "The Brain interprets the outputs: disagreements, misses, false positives",
  "3": "The Brain forms evidence-backed hypotheses about engine weaknesses",
  "4": "Sentinel rejects flawed hypotheses and identifies contaminated or insufficient evidence",
  "5": "The Brain proposes an improvement and tests it on vulnerable, fixed and unseen examples",
  "6": "The candidate preserves baseline detections and shows measurable improvement",
  "7": "The process repeats with identical evidence and auditable results",
  negative: "Required negative tests",
};
const verdictOf = (ts: Test[]): Verdict => (ts.some((x) => x.verdict === "FAIL") ? "FAIL" : ts.some((x) => x.verdict === "NOT TESTED") ? "NOT TESTED" : "PASS");
const criteria = Object.entries(CRITERIA).map(([id, name]) => { const ts = tests.filter((x) => x.criterion === id); return { id, name, verdict: verdictOf(ts), tests: ts.length }; });
const result = {
  suite: SUITE_VERSION, run: resolve(runDir), repeats: repeats.map((r) => resolve(r)), records: { brain_sha256: sha(readFileSync(join(runDir, "brain.json"))), cells_sha256: sha(readFileSync(join(runDir, "cells.json"))) },
  limits: [
    "Not independent: the suite, the Brain code and the candidates were written in the same session by the same author.",
    "Evaluation is on the Library's evaluation half (fixed by sha256 of the entry id) under a preregistration pushed before grading; it is not material unseen by the author in the wider sense.",
    "The Library holds 0 real before-and-after pairs; every fixed version used here is a synthetic twin.",
    "Negative tests on Sentinel mutate the one accepted real result one fault at a time; they test the production function, not a separate implementation.",
  ],
  criteria, tests,
};
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "acceptance.json"), `${JSON.stringify(result, null, 1)}\n`);
const md = [`# Stage 3 acceptance (${SUITE_VERSION})`, "", `Run: \`${result.run}\` (brain ${result.records.brain_sha256.slice(0, 12)}, cells ${result.records.cells_sha256.slice(0, 12)})`, "",
  "| Criterion | Verdict | Tests |", "|---|---|---|", ...criteria.map((c) => `| ${c.id}. ${c.name} | **${c.verdict}** | ${c.tests} |`), "",
  ...Object.entries(CRITERIA).flatMap(([id, name]) => [`## ${id}. ${name}`, "", ...tests.filter((x) => x.criterion === id).map((x) => `- **${x.verdict}** \`${x.id}\`: ${x.name}. ${x.evidence}`), ""]),
  "## Limits", "", ...result.limits.map((l) => `- ${l}`), ""].join("\n");
writeFileSync(join(out, "acceptance.md"), md);
for (const c of criteria) console.log(`[acceptance] ${c.verdict.padEnd(10)} ${c.id}. ${c.name} (${c.tests} tests)`);
for (const x of tests.filter((y) => y.verdict !== "PASS")) console.log(`[acceptance]   ${x.verdict} ${x.id}: ${x.evidence.slice(0, 300)}`);
console.log(`[acceptance] ${tests.filter((x) => x.verdict === "PASS").length} PASS, ${tests.filter((x) => x.verdict === "FAIL").length} FAIL, ${tests.filter((x) => x.verdict === "NOT TESTED").length} NOT TESTED; written to ${out}`);
