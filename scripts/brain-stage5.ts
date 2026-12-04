/**
 * `npx tsx scripts/brain-stage5.ts --swc <SWC-registry clone> --nssc <not-so-smart-contracts clone> --stage3 <stage 3 engine-results dir>
 *    --stage4 <stage 4 evidence dir> --out <dir> [--inventory-only]`
 *
 * Stage 5 (offline, local, measurement only):
 *   inventory   the Library audit (five questions per entry) and the evaluation inventory of the two pinned datasets (datasets.ts).
 *   runs        on every inventory version: the frozen pipeline (Structural, Slither, APEX leads -> frozen Foundry templates) and the four
 *               Stage 5 candidates; on the Library's evaluation half (validation): the candidates. Forge runs in the pinned tools' sandbox.
 *   grading     E-F5-*, E-D5, E-M2 under the registered preregistration (evaluate5.ts); graded twice; Sentinel reviews every result.
 *   learning    every miss and false positive on the independent set: history retrieved, gap, explanation, proposal, candidate test.
 *   apex        exploration categories on the Library (Stage 3 records) and on the independent set.
 *   demo        the full investigation workflow on one preregistered real-world example.
 * Without a registered preregistration nothing touches the independent set (only the inventory is written). No network, no AI call,
 * no chain, no live target. Never merges, pushes, deploys, promotes or enables anything.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readToolsLock, verifyToolsImage } from "../apps/api/src/engine/tools/tools-image.js";
import { intake, libraryStore } from "./library/build.js";
import { half } from "./brain-cycle/experiments.js";
import { structuralRaw, slitherRawRunner } from "./brain-cycle/cells.js";
import { apexRaw, type ApexSummary } from "./brain-cycle/apex.js";
import { anchorsOf, apexLeads, foundryRunner, readFoundryCache, reproduceVersion, slitherLeads, structuralLeads, writeFoundryCache, type Anchor } from "./brain-cycle/foundry.js";
import { behaviourOf, latestOf, parseLedger, retrieve, wordsOf, type Case } from "./brain-cycle/stage4/memory.js";
import { buildInventory, inventorySummary, libraryAudit, STAGE5_DATASETS, type EvalVersion } from "./brain-cycle/stage5/datasets.js";
import { apexCategories, APEX_CATEGORIES, baselineOutcome, CANDIDATES, count, gradeD5, gradeF5, gradeM2, gradeV5, isPositive, prereg5Check, PRIOR_DEVELOPMENT, review5, setOf, TARGET, VALIDATED_CANDIDATES, type BaselineRun, type Grade5, type ValidationRow, type VersionRuns } from "./brain-cycle/stage5/evaluate5.js";
import type { CandidateId } from "../apps/api/src/engine/reproduction/candidates-stage5.js";
import type { FileRun } from "../apps/api/src/engine/reproduction/candidates-stage5-run.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (n: string): string | null => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] ?? null : null; };
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
export const STAGE5_SCHEMA = "agentsmith-brain-stage5/1";
/** the preregistered demonstration target: a real-world incident contract in the independent set, chosen before any run */
export const DEMO_TARGET = "nssc-reentrancy-dao-source-code-dao";
export const DEMO_FALLBACK = "swc-simple-dao";
const CANDIDATE_FILES = ["apps/api/src/engine/reproduction/candidates-stage5.ts", "apps/api/src/engine/reproduction/candidates-stage5-run.ts"];

export async function main(): Promise<number> {
  const out = arg("--out"); const swc = arg("--swc"); const nssc = arg("--nssc");
  if (!out || !swc || !nssc) { console.error("usage: --swc <dir> --nssc <dir> --stage3 <dir> --stage4 <dir> --out <dir> [--inventory-only]"); return 2; }
  const log = (s: string) => console.log(`[brain:stage5] ${s}`);
  mkdirSync(out, { recursive: true });
  const store = libraryStore(); const { entries } = intake(ROOT, store);

  // ---- inventory: the Library audit and the new datasets
  const audit = libraryAudit(entries as never);
  const library = entries.flatMap((e) => (["vulnerable_code", "fixed_code"] as const).filter((k) => e.parts[k].status === "present" && e.parts[k].where?.endsWith(".sol")).map((k) => ({ id: `${e.id}/${k === "vulnerable_code" ? "vulnerable" : "fixed"}`, text: readFileSync(join(store, e.parts[k].where!), "utf8") })));
  const inv = buildInventory({ clones: { "swc-registry": swc, "not-so-smart-contracts": nssc }, store, library });
  const versions = inv.versions.filter((v) => v.pair !== "swc-base"); // the registry's base.sol carries no YAML label: refused
  const withSet = versions.map((v) => ({ v, set: setOf(v, versions) }));
  const inventory = { schema: STAGE5_SCHEMA, datasets: STAGE5_DATASETS, refused: inv.refused, excluded: ["swc-base (no YAML label)"], summary: inventorySummary(versions),
    sets: count(withSet.map((x) => `${x.set}/${x.v.version}`)), versions: withSet.map(({ v, set }) => ({ ...v, set })),
    library_audit: { summary: { entries: audit.length, by_confidence: count(audit.map((a) => a.confidence)), by_label: count(audit.map((a) => a.label)), real_pairs: audit.filter((a) => a.real_vulnerable_code && a.real_fixed_code).length, synthetic_twins: audit.filter((a) => a.synthetic_twin).length, real_vulnerable_code: audit.filter((a) => a.real_vulnerable_code).length, reproducible_outcome: audit.filter((a) => a.reproducible_outcome).length, by_class: count(audit.map((a) => `${a.class}/${a.confidence}`)) }, rows: audit },
    missing_classes: missingClasses(audit, withSet) };
  writeFileSync(join(out, "inventory.json"), `${JSON.stringify(inventory, null, 1)}\n`);
  log(`inventory: ${versions.length} versions (${JSON.stringify(inventory.sets)}); Library ${audit.length} entries audited`);
  if (process.argv.includes("--inventory-only")) return 0;

  const pre = prereg5Check();
  if (!pre.ok) { log(`refused: ${pre.reason}. The independent set is not touched without a registered preregistration.`); return 1; }

  // ---- tools
  const image = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image"));
  if (!image.ok) { log(`refused: tools image not verified (${image.reason})`); return 1; }
  await import("../apps/api/src/engine/tools/tool-host/register.js");
  const { runStage5 } = await import("../apps/api/src/engine/reproduction/candidates-stage5-run.js");
  const lockSha = readToolsLock().sha256; const candSha = sha(CANDIDATE_FILES.map((f) => readFileSync(join(ROOT, f))).join("\u0000"));
  const cacheFile = join(store, "raw-cache-s5.json"); const cache: Record<string, unknown> = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, "utf8")) : {};
  const fcache = readFoundryCache(store); const slither = slitherRawRunner(image); const frun = foundryRunner(image);
  let fresh = 0; const save = () => { writeFileSync(cacheFile, JSON.stringify(cache)); writeFoundryCache(store, fcache); };
  const cand = async (id: CandidateId, path: string, text: string): Promise<FileRun> => {
    const k = `${lockSha}:${candSha}:${id}:${sha(text)}`;
    if (!cache[k]) { cache[k] = await runStage5(id, { path, source: text, image, timeoutMs: 600_000 }); if (++fresh % 20 === 0) { save(); log(`${fresh} new runs`); } }
    return cache[k] as FileRun;
  };
  const baseline = async (path: string, text: string, twin: Anchor[]): Promise<{ run: BaselineRun; anchors: Anchor[] }> => {
    const st = structuralRaw(path, text);
    const sk = `${lockSha}:slither:${sha(text)}`; if (!cache[sk]) { cache[sk] = await slither([{ path, content: Buffer.from(text, "utf8") }]); fresh++; }
    const sl = cache[sk] as Awaited<ReturnType<typeof slither>>;
    const slOk = sl.ok && sl.compilations.every((c) => c.outcome === "compiled");
    const ap = apexRaw(path, text); const apSummary: ApexSummary | null = ap.state === "failed" ? null : ap.summary;
    const own = [...structuralLeads(st.ok ? st.raw : null), ...slitherLeads(slOk && sl.ok ? sl.rawOutput : null), ...apexLeads(apSummary?.violations ?? [])];
    const rec = await reproduceVersion({ path, text, inputManifest: sha(`${path}\u0000${sha(text)}`), own, twin, run: frun, lockSha256: lockSha, cache: fcache, onFresh: () => { if (++fresh % 20 === 0) save(); } });
    return { run: { structural: { ok: st.ok, classes: st.ok ? st.classes : [] }, slither: { ok: slOk, code: sl.ok ? (slOk ? null : sl.compilations.map((c) => c.outcome).join(",")) : sl.code, classes: slOk && sl.ok ? [...new Set(sl.detections.map((d) => d.bugClass).filter((c): c is string => !!c))].sort() : [] },
      apex: { state: ap.state, code: ap.code, summary: apSummary }, foundry: rec }, anchors: anchorsOf(own).anchors };
  };

  // ---- runs on the inventory (independent, exposed, honeypot)
  const runs: VersionRuns[] = []; const full: Record<string, { baseline: BaselineRun; candidates: Partial<Record<CandidateId, FileRun>> }> = {};
  const ordered = [...withSet].sort((a, b) => `${a.v.pair ?? a.v.id}${a.v.version === "fixed" ? 1 : 0}`.localeCompare(`${b.v.pair ?? b.v.id}${b.v.version === "fixed" ? 1 : 0}`));
  const twinOf = new Map<string, Anchor[]>();
  for (const { v, set } of ordered) {
    const text = readFileSync(join(store, v.store), "utf8"); const path = `contracts/${v.id}.sol`;
    const b = await baseline(path, text, v.version === "fixed" ? twinOf.get(v.pair!) ?? [] : []);
    if (v.version === "vulnerable" && v.pair) twinOf.set(v.pair, b.anchors);
    const c: Partial<Record<CandidateId, FileRun>> = {}; for (const id of CANDIDATES) c[id] = await cand(id, path, text);
    full[v.id] = { baseline: b.run, candidates: c };
    runs.push({ v, set, baseline: b.run, candidates: Object.fromEntries(Object.entries(c).map(([k, r]) => [k, { outcome: r!.outcome, code: r!.code }])) });
    log(`${set} ${v.id}: ${CANDIDATES.map((id) => `${id.slice(2, id.indexOf("@"))} ${c[id]!.outcome}`).join(", ")}; baseline foundry supports ${baselineOutcome(b.run).foundry_supports.length}`);
  }
  // ---- validation: the Library evaluation half (vulnerable and fixed), candidates only
  const validation: ValidationRow[] = [];
  for (const e of entries.filter((x) => half(x.id) === "eval")) {
    for (const [ver, p] of [["vulnerable", e.parts.vulnerable_code], ["fixed", e.parts.fixed_code]] as const) {
      if (p.status !== "present" || !p.where?.endsWith(".sol")) continue;
      const text = readFileSync(join(store, p.where), "utf8"); const c: ValidationRow["candidates"] = {};
      for (const id of CANDIDATES) { const r = await cand(id, `contracts/${e.id}.sol`, text); c[id] = { outcome: r.outcome, code: r.code }; }
      validation.push({ entry: e.id, class: e.class, source: e.source, version: ver, candidates: c });
    }
  }
  save();
  log(`runs done (${fresh} fresh)`);

  // ---- grading (twice), Sentinel
  const pool: Case[] = entries.filter((e) => e.parts.vulnerable_code.status === "present" && e.parts.vulnerable_code.where?.endsWith(".sol")).map((e) => { const t = readFileSync(join(store, e.parts.vulnerable_code.where!), "utf8"); return { id: e.id, entry: e.id, class: e.class, code_sha256: sha(t), behaviour: behaviourOf(`contracts/${e.id}.sol`, t).features, words: wordsOf(t) }; });
  const caseOf = (r: VersionRuns): Case => { const t = readFileSync(join(store, r.v.store), "utf8"); return { id: r.v.id, entry: r.v.id, class: r.v.class!, code_sha256: r.v.sha256, behaviour: behaviourOf(`contracts/${r.v.id}.sol`, t).features, words: wordsOf(t) }; };
  const exposedNssc: Case[] = runs.filter((r) => r.set === "exposed" && PRIOR_DEVELOPMENT[r.v.dataset] && !r.v.dup_of && r.v.class).map(caseOf);
  const queries: Case[] = runs.filter((r) => r.set === "independent" && r.v.version === "vulnerable" && r.v.class).map((r) => { const t = readFileSync(join(store, r.v.store), "utf8"); return { id: r.v.id, entry: r.v.id, class: r.v.class!, code_sha256: r.v.sha256, behaviour: behaviourOf(`contracts/${r.v.id}.sol`, t).features, words: wordsOf(t) }; });
  const gradeAll = (): Grade5[] => [...CANDIDATES.map((id) => gradeF5(id, runs, pre.sha256)), ...VALIDATED_CANDIDATES.map((id) => gradeV5(id, validation, pre.sha256)), gradeD5(runs, pre.sha256), gradeM2(queries, pool, pre.sha256)];
  const grades = gradeAll(); const regrades = gradeAll();
  const sentinel = grades.map((g, i) => review5(g, regrades[i] ?? null, true));
  for (const g of grades) log(`${g.experiment} ${g.result}: ${g.why}`);

  // ---- reported (never graded): exposed set, honeypots, validation
  const reported = {
    exposed: runs.filter((r) => r.set === "exposed").map((r) => ({ id: r.v.id, version: r.v.version, dup_of: r.v.dup_of, classes: r.v.classes, candidates: r.candidates, baseline_supports: baselineOutcome(r.baseline).foundry_supports.length })),
    honeypots: runs.filter((r) => r.set === "honeypot").map((r) => ({ id: r.v.id, candidates: r.candidates })),
    validation: { units: validation.length, by_candidate: Object.fromEntries(CANDIDATES.map((id) => [id, { supports_by_class_version: count(validation.filter((x) => x.candidates[id]?.outcome === "supports").map((x) => `${x.class}/${x.version}/${x.source}`)), outcomes: count(validation.map((x) => `${x.version}:${x.candidates[id]?.outcome}`)) }])), rows: validation },
    per_engine_baseline_independent: perEngine(runs.filter((r) => r.set === "independent")),
    per_engine_baseline_exposed: perEngine(runs.filter((r) => r.set === "exposed")),
    m2_pooled_with_exposed_nssc: { note: "NOT graded: not-so-smart-contracts was a development input of earlier stages; reported for scale only", ...gradeM2([...queries, ...exposedNssc], pool, pre.sha256).figures },
    candidates_on_exposed_nssc: Object.fromEntries(CANDIDATES.map((id) => [id, gradeF5(id, runs.map((r) => (PRIOR_DEVELOPMENT[r.v.dataset] && r.set === "exposed" && !r.v.dup_of ? { ...r, set: "independent" as const } : r.set === "independent" ? { ...r, set: "exposed" as const } : r)), pre.sha256).figures])),
  };

  // ---- learning on misses and false positives (independent set)
  const ledger = arg("--stage4") ? join(arg("--stage4")!, "memory.jsonl") : null;
  const memory = ledger && existsSync(ledger) ? latestOf(parseLedger(readFileSync(ledger, "utf8")).records) : new Map();
  const learning = learningRecords(runs, pool, queries, memory as never, full);

  // ---- APEX coverage
  const apex = apexCoverage(runs, arg("--stage3"), (id) => readFileSync(join(store, runs.find((r) => r.v.id === id)!.v.store), "utf8"));

  // ---- demonstration
  const demo = demonstration(DEMO_TARGET in full ? DEMO_TARGET : DEMO_FALLBACK, runs, full, pool, queries, memory as never, grades, sentinel);

  const doc = { schema: STAGE5_SCHEMA, preregistration: { sha256: pre.sha256 }, inputs: { tools_lock_sha256: lockSha, candidates_sha256: candSha, datasets: STAGE5_DATASETS, inventory_sha256: sha(readFileSync(join(out, "inventory.json"))) },
    grades, sentinel, reported, learning, apex, demo };
  writeFileSync(join(out, "stage5.json"), `${JSON.stringify(doc, null, 1)}\n`);
  writeFileSync(join(out, "runs.json"), `${JSON.stringify(Object.fromEntries(Object.entries(full).sort(([a], [b]) => a.localeCompare(b))), null, 1)}\n`);
  log(`wrote stage5.json; Sentinel: ${sentinel.map((s) => `${s.experiment} ${s.verdict}`).join(", ")}`);
  return 0;
}

// ------------------------------------------------------------------------------------------------ helpers
function missingClasses(audit: ReturnType<typeof libraryAudit>, inv: ReadonlyArray<{ v: EvalVersion; set: string }>) {
  const classes = [...new Set([...audit.map((a) => a.class), ...inv.map((x) => x.v.class).filter((c): c is string => !!c)])].sort();
  return classes.map((c) => {
    const lib = audit.filter((a) => a.class === c); const ind = inv.filter((x) => x.set === "independent" && x.v.class === c);
    const row = { class: c, library_real_vulnerable: lib.filter((a) => a.real_vulnerable_code).length, library_real_pairs: lib.filter((a) => a.real_vulnerable_code && a.real_fixed_code).length, library_synthetic_twins: lib.filter((a) => a.synthetic_twin).length, library_high_confidence: lib.filter((a) => a.confidence === "high").length,
      independent_vulnerable: ind.filter((x) => x.v.version === "vulnerable").length, independent_pairs: inv.filter((x) => x.set === "independent" && x.v.version === "fixed" && inv.some((y) => y.v.pair === x.v.pair && y.v.version === "vulnerable" && y.v.class === c)).length };
    const gaps = [row.library_real_pairs === 0 ? "no real vulnerable/fixed pair" : null, row.library_high_confidence === 0 ? "no executed (T1) label" : null, row.independent_pairs === 0 ? "no independent pair" : null, row.independent_vulnerable < 3 ? "under 3 independent vulnerable examples" : null].filter(Boolean);
    return { ...row, gaps };
  });
}
function perEngine(runs: readonly VersionRuns[]) {
  const vul = runs.filter((r) => r.v.version === "vulnerable" && r.v.class && r.v.class !== "other"); const fix = runs.filter((r) => r.v.version === "fixed");
  const raisedBy = (r: VersionRuns, e: "structural" | "slither") => (e === "structural" ? r.baseline?.structural.classes : r.baseline?.slither.classes) ?? [];
  const row = (e: "structural" | "slither") => ({ detected: vul.filter((r) => r.v.classes.some((c) => raisedBy(r, e).includes(c))).length, labelled_vulnerable: vul.length, raised_on_fixed: fix.filter((r) => raisedBy(r, e).length > 0).length, fixed: fix.length, ran: runs.filter((r) => (e === "structural" ? r.baseline?.structural.ok : r.baseline?.slither.ok)).length });
  return { structural: row("structural"), slither: row("slither"),
    apex: { ran: runs.filter((r) => r.baseline?.apex.state === "ran").length, violations_on_vulnerable: vul.filter((r) => (r.baseline?.apex.summary?.violations.length ?? 0) > 0).length, violations_on_fixed: fix.filter((r) => (r.baseline?.apex.summary?.violations.length ?? 0) > 0).length, note: "APEX violations are unvalidated measurements" },
    foundry_frozen: { supports_on_vulnerable: vul.filter((r) => baselineOutcome(r.baseline).foundry_supports.length).length, supports_on_fixed: fix.filter((r) => baselineOutcome(r.baseline).foundry_supports.length).length, anchors: runs.reduce((s, r) => s + baselineOutcome(r.baseline).foundry_anchors, 0) } };
}
/** the capability gap a candidate's outcome code reveals (fixed table, written with the candidates) */
export const GAP: Readonly<Record<string, string>> = {
  preconditions_not_met: "the candidate's preconditions exclude this contract (constructor inputs, anchor signature or no deployable contract)",
  compile_failed: "the pinned compiler set cannot build this file (pragma outside the pinned versions, or old syntax)",
  attack_not_executed: "the harness could not perform the honest setup or the attack call (wrong arguments, missing state, a guard the policy cannot pass)",
  mechanism_rejected_by_contract: "the contract refused the attack's mechanism (re-entry reverted, or the call path is not reachable as modelled)",
  consequence_not_demonstrated: "the mechanism ran but no consequence beyond the control appeared under the fixed policy",
  not_privileged: "the anchor is not restricted at all, so there is no privilege to steal",
  oracle_fires_in_control: "the oracle fired in the honest control: the behaviour is the contract's design, not an attack",
  tool_failed: "the tools failed (time limit or sandbox)",
  not_run: "not run",
};
function learningRecords(runs: readonly VersionRuns[], pool: readonly Case[], queries: readonly Case[], memory: Map<string, { entry: string; status: string; engines?: unknown }>, full: Record<string, { candidates: Partial<Record<CandidateId, FileRun>> }>) {
  const out: Array<Record<string, unknown>> = [];
  for (const r of runs.filter((x) => x.set === "independent")) {
    for (const id of CANDIDATES) {
      const o = r.candidates[id]; const pos = isPositive(id, r.v);
      const kind = pos && o?.outcome !== "supports" ? "miss" : !pos && o?.outcome === "supports" ? (r.v.version === "fixed" ? "false_positive_fixed" : "support_off_label") : null;
      if (!kind) continue;
      const q = queries.find((c) => c.id === r.v.id) ?? null;
      const near = q ? retrieve(q, pool, 5, "behaviour", true) : [];
      const hist = near.map((n) => ({ entry: n.entry, class: n.class, similarity: n.similarity, memory_statuses: count([...memory.values()].filter((m) => m.entry === n.entry).map((m) => m.status)) }));
      const code = o?.code ?? "not_run"; const fr = full[r.v.id]?.candidates[id];
      const reasons = (fr?.contracts ?? []).map((c) => `${c.contract}: ${c.status}${c.reason ? ` (${c.reason.slice(0, 140)})` : ""}${c.anchors ? ` [${c.anchors.map((a) => `${a.anchor} ${a.outcome}/${a.code}`).slice(0, 4).join("; ")}]` : ""}`);
      out.push({ unit: r.v.id, sha256: r.v.sha256, candidate: id, kind, label: r.v.version === "vulnerable" ? r.v.labels.filter((l) => l.count > 0).map((l) => l.swc).join(",") || r.v.label_source : "fixed (count 0)",
        outcome: `${o?.outcome ?? "not_run"} ${code}`, history: hist, gap: GAP[code] ?? code, explanation: reasons,
        proposal: proposalFor(id, code, kind), candidate_test: `a regression unit test for ${id} on a development contract reproducing "${code}" (new development data, not this unit)`,
        evaluated: false, improved: "not tested: an improvement needs a new preregistration and units not seen here (this unit is now exposed)" });
    }
  }
  return { version: "learning-loop/2", records: out, by_kind: count(out.map((x) => `${x.candidate} ${x.kind}`)), by_gap: count(out.map((x) => String(x.gap))) };
}
function proposalFor(id: CandidateId, code: string, kind: string): string {
  if (kind !== "miss") return `review the support by hand against the dataset's label; if the behaviour is real but unlabelled, record it as a label question for the owner, never as a detection; if not, narrow ${id}'s oracle`;
  switch (code) {
    case "preconditions_not_met": return `${id}: supply constructor arguments by a fixed policy (addresses = DEPLOYER, integers = 1 ether) and measure reach on development data`;
    case "compile_failed": return "add the missing solc versions to the pinned tools lock (owner decision: changes the tools image)";
    case "attack_not_executed": return `${id}: widen the argument policy for the setup call (e.g. pass the attacker's own address, larger values) and measure on development data`;
    case "mechanism_rejected_by_contract": return `${id}: check whether the guard is a real defence (then the label is wrong for this function) or a modelling gap (e.g. a call through an intermediate function)`;
    case "consequence_not_demonstrated": return `${id}: inspect whether the consequence needs several transactions or more state than the fixed policy builds`;
    default: return `${id}: investigate "${code}" on development data before any change`;
  }
}
function apexCoverage(runs: readonly VersionRuns[], stage3: string | null, sourceOf: (id: string) => string) {
  const ind = runs.filter((r) => r.set === "independent");
  const rows = ind.flatMap((r) => apexCategories(r.baseline?.apex.summary ?? null, r.baseline?.foundry ?? null).map((c) => ({ unit: r.v.id, version: r.v.version, ...c })));
  const inherits = (unit: string, contract: string) => new RegExp(`contract\\s+${contract}\\s+is\\s`).test(sourceOf(unit));
  const diamond = (unit: string) => /facet|diamondCut|IDiamond/i.test(sourceOf(unit));
  let library: unknown = "stage 3 records not given";
  if (stage3 && existsSync(join(stage3, "raw", "apex.json"))) {
    const raw = JSON.parse(readFileSync(join(stage3, "raw", "apex.json"), "utf8")) as { outputs: Array<{ sha256: string; output: string }> };
    const fraw = existsSync(join(stage3, "raw", "foundry.json")) ? (JSON.parse(readFileSync(join(stage3, "raw", "foundry.json"), "utf8")) as { outputs: Array<{ output: string }> }).outputs : [];
    const reproducedFns = new Set(fraw.flatMap((o) => { try { return (JSON.parse(o.output) as { leads?: Array<{ verdict: string; template: string | null; sources: string[]; anchor: { contract: string; function: string } }> }).leads ?? []; } catch { return []; } }).filter((l) => l.verdict === "supports" && l.template !== "T-OVF-WRAP@1" && !(l.sources.length === 1 && l.sources[0] === "apex")).map((l) => `${l.anchor.contract}.${l.anchor.function}`));
    const cats: string[] = []; const reasons: string[] = []; let withViolation = 0;
    for (const o of raw.outputs) {
      const s = JSON.parse(o.output) as { contracts: Array<{ contract: string; status: string; reason: string | null; statements: { total: number; reached: number } | null }>; would_be_hypotheses: Array<{ contract: string; breaking_function: string }>; abstentions: Array<{ contract: string }> };
      for (const c of s.contracts) {
        const vs = s.would_be_hypotheses.filter((w) => w.contract === c.contract); if (vs.length) withViolation++;
        const ab = s.abstentions.filter((a) => a.contract === c.contract).length;
        const cat = c.status === "abstained_at_deployment" ? "could_not_deploy" : c.status === "no_entry_points" ? "no_entry_point" : c.status !== "explored" ? "insufficient_evidence"
          : vs.some((v) => reproducedFns.has(`${v.contract}.${v.breaking_function}`)) ? "independently_reproduced" : vs.length ? "potential_invariant_violation"
          : (c.statements && c.statements.total && c.statements.reached / c.statements.total < 0.5) || ab ? "insufficient_evidence" : "explored";
        cats.push(cat); if (cat === "could_not_deploy" && c.reason) reasons.push(c.reason.replace(/0x[0-9a-f]+|\d+/gi, "#").slice(0, 90));
      }
    }
    library = { outputs: raw.outputs.length, contracts: cats.length, by_category: count(cats), deployment_failure_reasons: Object.entries(count(reasons)).sort((a, b) => b[1] - a[1]).slice(0, 12), contracts_with_violation: withViolation };
  }
  return { categories: APEX_CATEGORIES, rule: "apexCategories (evaluate5.ts): a violation is never a vulnerability without an independent reproduction", independent: { contracts: rows.length, by_category: count(rows.map((r) => r.category)), by_version: count(rows.map((r) => `${r.version}/${r.category}`)), rows }, library,
    inherited_contracts: { contracts: rows.filter((r) => inherits(r.unit, r.contract)).length, by_category: count(rows.filter((r) => inherits(r.unit, r.contract)).map((r) => r.category)), not_inherited_by_category: count(rows.filter((r) => !inherits(r.unit, r.contract)).map((r) => r.category)) },
    diamond_facets: { units_mentioning_facets: ind.filter((r) => diamond(r.v.id)).map((r) => r.v.id), note: "no diamond (EIP-2535) contract in the independent set or the Library code: facet handling cannot be measured offline on this data" },
    multi_transaction: { note: "APEX searches sequences up to depth 5 (APEX_CONFIG); the SWC multi-transaction overflow pairs are duplicates of the Library (exposed), so multi-transaction reach is reported on the exposed set only", exposed: runs.filter((r) => r.set === "exposed" && /multitx/.test(r.v.id)).map((r) => ({ id: r.v.id, categories: apexCategories(r.baseline?.apex.summary ?? null, r.baseline?.foundry ?? null).map((c) => c.category), violations: r.baseline?.apex.summary?.violations.length ?? 0 })) } };
}
function demonstration(target: string, runs: readonly VersionRuns[], full: Record<string, { baseline: BaselineRun; candidates: Partial<Record<CandidateId, FileRun>> }>, pool: readonly Case[], queries: readonly Case[], memory: Map<string, { entry: string; status: string }>, grades: readonly Grade5[], sentinel: ReturnType<typeof review5>[]) {
  const r = runs.find((x) => x.v.id === target); if (!r) return { target, status: "not available" };
  const q = queries.find((c) => c.id === target) ?? null; const f = full[target]!;
  const near = q ? retrieve(q, pool, 5, "behaviour", true) : [];
  const hyp = Object.entries(count(near.map((n) => n.class))).sort((a, b) => b[1] - a[1]).map(([cls, n]) => ({ class: cls, support: `${n} of ${near.length} nearest past cases`, engines: Object.entries(TARGET).filter(([, t]) => t.library === cls).map(([id]) => id) }));
  const fix = runs.find((x) => x.v.pair && x.v.pair === r.v.pair && x.v.version === "fixed");
  const rep = f.candidates["T-REENT@1c"];
  return {
    target, preregistered_as: DEMO_TARGET, real_world: r.v.real_world, provenance: r.v.provenance, label: r.v.label_source, sha256: r.v.sha256,
    steps: {
      "1 understand target": { behaviour: q?.behaviour ?? [], contracts: (f.candidates["T-REENT@1c"]?.contracts ?? []).map((c) => c.contract) },
      "2 retrieve memory": near.map((n) => ({ ...n, recorded_outcomes: count([...memory.values()].filter((m) => m.entry === n.entry).map((m) => m.status)) })),
      "3 hypotheses": hyp,
      "4 select engines": { frozen_pipeline: ["structural", "slither", "apex", "foundry (frozen templates)"], candidates: hyp.flatMap((h) => h.engines), why: "candidates whose target class is among the hypotheses; the frozen pipeline always runs" },
      "5 investigate": { structural: f.baseline.structural, slither: f.baseline.slither, apex: f.baseline.apex.summary ? { state: f.baseline.apex.state, violations: f.baseline.apex.summary.violations.length, contracts: f.baseline.apex.summary.contracts } : f.baseline.apex, frozen_foundry: baselineOutcome(f.baseline) },
      "6 reproduce": rep ? { candidate: "T-REENT@1c", outcome: rep.outcome, code: rep.code, contracts: rep.contracts.map((c) => ({ contract: c.contract, status: c.status, reason: c.reason, anchors: c.anchors, test_sha256: c.test_sha256, raw_output_sha256: c.raw_output_sha256 })) } : null,
      "6b fixed version": fix ? { id: fix.v.id, candidates: fix.candidates } : "the dataset has no fixed version of this contract: discrimination cannot be shown on it",
      "7 Sentinel challenge": { experiment: sentinel.find((s) => s.experiment === "E-F5-REENT"), challenges: ["is the example unseen? (independent set: no Library duplicate)", "is the label independent? (dataset folder, written by its authors)", "does the fixed version reject?", "is a support a confirmed vulnerability? never: a measurement on a public teaching copy of a historical contract"] },
      "8 outcome recorded": { status: rep?.outcome === "supports" ? "reproduced (measurement; not confirmed)" : rep?.outcome === "weakens" ? "refuted by execution under this candidate" : rep?.outcome ?? "not run", grade: grades.find((g) => g.experiment === "E-F5-REENT")?.result },
      "9 learning opportunity": rep?.outcome === "supports" ? "none from a support; its value depends on E-F5-REENT's independent grade" : `gap: ${GAP[rep?.code ?? "not_run"]}; proposal: ${proposalFor("T-REENT@1c", rep?.code ?? "not_run", "miss")}`,
    },
  };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().then((c) => process.exit(c), (e) => { console.error(e); process.exit(1); });
