/**
 * `npm run brain:cycle [-- --state <file>] [--offline] [--main-sha <sha>]`: the Brain's deterministic learning cycle
 * (docs/architecture/brain-continuous-learning.md): intake -> study -> understanding map -> weaknesses and ranked proposals -> candidate
 * states. Deterministic and idempotent; no AI call, no chain, no exploit execution; never merges, pushes, deploys or promotes.
 *
 * Exits at once with "nothing new" when the checkout's commit, the library manifest hash and every candidate's stage equal the state
 * file's. Otherwise it rebuilds the store, studies every version, writes the generated records, prints a change summary and updates
 * the state file. The scheduled session keeps that file on the branch brain-cycle/state (the session commits it; this script does not).
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { candidateStage } from "../apps/api/src/brain/forge/forge.js";
import { CANDIDATES } from "../apps/api/src/brain/forge/candidates.js";
import { readToolsLock, verifyToolsImage } from "../apps/api/src/engine/tools/tools-image.js";
import { CLASS_RULES_VERSION } from "../apps/api/src/library/classes.js";
import { sha256 } from "../apps/api/src/library/isolation.js";
import { libraryProposals, libraryWeaknesses, PROPOSAL_RULES_VERSION } from "../apps/api/src/library/proposals.js";
import type { Entry, StudyRecord } from "../apps/api/src/library/types.js";
import { libraryViewOf } from "../apps/api/src/library/view-shape.js";
import { libraryLessons, MIN_REAL_PAIRS, NEEDS_RESEARCH_BELOW, UNDERSTANDING_RULES_VERSION, UNDERSTOOD_AT_LEAST, understandingMap, type MapRow } from "../apps/api/src/library/understanding.js";
import { ensureSources, EXPOSED_BEFORE_CUTOFF, imageKey, intake, libraryStore, readSources, SLITHER_LABEL, slitherRunner, STRUCTURAL_LABEL, STUDY_CUTOFF_YYYYMMDD, study } from "./library/build.js";
import { nothingNew, readState, writeState, type CandidateState, type CycleInputs, type CycleState } from "./brain-cycle/state.js";
import { brainFacts, buildRunReport, nothingNewEngines, renderReport, reportJson, type RunFacts } from "./brain-cycle/report.js";
import { applyFailures, buildCells, checkCells, engineCells, libraryInputs, readCells, slitherRawRunner, unmappedSlither, writeCells, type Cell, type ProvenanceFailure, type RawStore } from "./brain-cycle/cells.js";
import { ENGINE_REGISTRY, ENGINE_REGISTRY_VERSION } from "./brain-cycle/engines.js";
import { FOUNDRY_CYCLE_TIMEOUT_MS, foundryRunner } from "./brain-cycle/foundry.js";
import { investigate, writeBrain } from "./brain-cycle/investigate.js";
import type { CandidateRunner } from "./brain-cycle/experiments.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
export const RECORDS_DIR = "library/records";
export const GENERATED = "apps/api/src/library/library.generated.ts";
export const LIBRARY_USED = "eval/library-used.json";
/** the web panel's snapshot; library.test.ts holds it equal to GET /v1/brain/library */
export const WEB_FIXTURE = "apps/web/test/fixtures/library.json";

const NEXT_STEP: Record<string, string> = {
  building: "build it on a branch (a builder session)", built: "write its qualification suite (synthetic twins and library pairs)",
  "qualified-for-real-code-measurement": "a preregistered measurement on a development-pool repository whose selection checks S1-S7 all pass",
  rejected: "none: rejected, kept on record", "measured-on-real-code": "a promotion request: owner approval, independent review, blind measurement",
  "promotion-requested": "the owner's decision", promoted: "none",
};
export const candidateStates = (): CandidateState[] => CANDIDATES.map((c) => { const s = candidateStage(c).stage; return { id: c.id, stage: s, next_step: NEXT_STEP[s] ?? "unknown" }; });

/** What makes the library "new": its pinned sources, its authored pairs, the reservation registry, the rule versions and which engines can run (the stage 2 registry included). */
export function libraryManifestHash(root: string, slither: string): string {
  const syn = join(root, "library/synthetic");
  const files = readdirSync(syn).sort().flatMap((d) => readdirSync(join(syn, d)).sort().map((f) => `${d}/${f}:${sha256(readFileSync(join(syn, d, f)))}`));
  return sha256(JSON.stringify({ sources: sha256(readFileSync(join(root, "library/sources.json"))), reservations: sha256(readFileSync(join(root, "eval/reserved-sources.json"))), synthetic: files,
    rules: [CLASS_RULES_VERSION, UNDERSTANDING_RULES_VERSION, PROPOSAL_RULES_VERSION], engines: [STRUCTURAL_LABEL, slither],
    registry: [ENGINE_REGISTRY_VERSION, ...ENGINE_REGISTRY.map((e) => `${e.id}:${e.version}:${e.executes}`)] }));
}

const arg = (name: string): string | null => { const i = process.argv.indexOf(name); return i >= 0 ? process.argv[i + 1] ?? null : null; };
const jsonLines = (key: string, rows: readonly unknown[], head: Record<string, unknown>) => `${JSON.stringify(head).slice(0, -1)},${JSON.stringify(key)}:[\n${rows.map((r) => JSON.stringify(r)).join(",\n")}\n]}\n`;

export async function main(): Promise<number> {
  const t0 = Date.now(); const log = (s: string) => console.log(s);
  const store = libraryStore(); const statePath = arg("--state") ?? join(store, "state.json"); const offline = process.argv.includes("--offline");
  const image = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image"));
  const slitherLabel = image.ok ? imageKey(image) : `${SLITHER_LABEL} NOT RUN`;
  const inputs: CycleInputs = { main_sha: arg("--main-sha") ?? execFileSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim(), library_manifest_hash: libraryManifestHash(ROOT, slitherLabel), candidates: candidateStates() };
  const state = readState(statePath);
  const reportDir = arg("--report-dir") ?? join(dirname(statePath), "runs"); const date = arg("--date") ?? new Date().toISOString().slice(0, 10);
  if (nothingNew(state, inputs)) {
    log(`[brain:cycle] nothing new: commit ${inputs.main_sha.slice(0, 7)}, library manifest ${inputs.library_manifest_hash.slice(0, 12)}, ${inputs.candidates.length} candidate stages unchanged (${Date.now() - t0} ms)`);
    writeRunReport(reportDir, { run: state.runs, date, main_sha: inputs.main_sha, previous_main_sha: state.main_sha || null, nothing_new: true, changes: null, library: null,
      engines: nothingNewEngines(), provenance: null, slither_unmapped: [], classes: [], candidates: inputs.candidates, proposals: state.open_proposals.map((p) => ({ id: p.id, class: "", ready: p.ready, next_step: p.next_step })), min_real_pairs: MIN_REAL_PAIRS }, log);
    return 0;
  }
  log(`[brain:cycle] inputs changed: commit ${state.main_sha.slice(0, 7) || "none"} -> ${inputs.main_sha.slice(0, 7)}; manifest ${state.library_manifest_hash.slice(0, 12) || "none"} -> ${inputs.library_manifest_hash.slice(0, 12)}`);

  // intake
  mkdirSync(store, { recursive: true }); ensureSources(readSources(ROOT), store, offline, log);
  const { entries, manifest, counts, after_cutoff } = intake(ROOT, store);
  log(`[brain:cycle] intake: ${entries.length} entries (${Object.entries(counts).map(([k, v]) => `${k} ${v}`).join(", ")}); ${after_cutoff} DeFiHackLabs incidents dated after the study cutoff ${STUDY_CUTOFF_YYYYMMDD} not imported (decision 29); store manifest ${manifest.root.slice(0, 12)}`);
  // study
  if (image.ok) await import("../apps/api/src/engine/tools/tool-host/register.js"); // this cycle may run the pinned tools in their sandbox
  else log(`[brain:cycle] Slither NOT RUN: ${image.reason}`);
  const records: StudyRecord[] = await study(entries, store, image.ok ? { run: slitherRunner(image), key: slitherLabel } : { notRun: `NOT RUN: ${image.reason}` }, log);
  // map, lessons, weaknesses, proposals (no development-pool loop supports any class yet: eval/dev-pool/pool.json selects nothing)
  const map = understandingMap(entries, records, []); const lessons = libraryLessons(map); const weaknesses = libraryWeaknesses(map); const proposals = libraryProposals(map);
  const previous = readPrevious(ROOT);
  const written = writeRecords(ROOT, entries, records, manifest, map, lessons, weaknesses, proposals, image.ok ? SLITHER_LABEL : `${SLITHER_LABEL} NOT RUN: ${image.reason}`);
  for (const line of changeSummary(previous, { entries, map, proposals })) log(line);
  // stage 2: one cell per (entry, version, engine), raw output with provenance, checked before writing and again as read back (AM-3)
  const tool = (name: string, version?: string) => { const m = image.ok ? image.manifest.find((t) => t.name === name && (!version || t.version === version)) : undefined; return m ? { name, version: m.version, sha256: m.sha256 } : null; };
  const foundry = image.ok ? { run: foundryRunner(image), lockSha256: image.lockSha256, tools: [tool("forge"), tool("forge-std")].filter((t): t is NonNullable<typeof t> => !!t), solc: (v: string) => tool("solc", v) } : null;
  const built = await buildCells({ entries, records, store, slither: image.ok ? { run: slitherRawRunner(image), lockSha256: image.lockSha256 } : null, foundry, log });
  const ctx = { registry: ENGINE_REGISTRY, lock: readToolsLock(), inputFiles: libraryInputs(entries, store) };
  const before = checkCells(built.cells, { ...ctx, raw: built.raw });
  const cells = applyFailures(built.cells, before);
  const results = arg("--results-dir") ?? join(dirname(statePath), "engine-results"); // beside the state: the brain-cycle/state branch, never the source tree
  writeCells(results, cells, built.raw);
  const back = readCells(results); const after = checkCells(back.cells, { ...ctx, raw: back.raw });
  const failures = [...before, ...after.filter((f) => !before.some((b) => b.cell === f.cell && b.check === f.check))];
  log(`[brain:cycle] cells: ${cells.length} (${cells.filter((c) => c.state === "ran" || c.state === "abstained").length} executed); provenance failures ${failures.length}`);
  // stage 3: the Brain's investigation over the checked cells (selection, comparison, weaknesses, hypotheses, experiments, Sentinel, lessons)
  const candidateRun = image.ok ? async (i: Parameters<CandidateRunner>[0]) => (await import("../apps/api/src/engine/reproduction/candidate-ac-role-2.js")).runCandidate({ ...i, image, timeoutMs: FOUNDRY_CYCLE_TIMEOUT_MS }) : null;
  const brain = await investigate({ entries, cells: back.cells.filter((c) => !failures.some((f) => f.cell === c.id)), raw: back.raw, store, candidateRun, lockSha256: image.ok ? image.lockSha256 : null, log });
  writeBrain(results, brain);
  writeState(statePath, { schema: "agentsmith-brain-cycle-state/1", ...inputs, records_hash: written, open_proposals: proposals.slice(0, 5).map((p) => ({ id: p.id, ready: p.ready, next_step: p.next_step })), runs: state.runs + 1 });
  writeRunReport(reportDir, { ...runFacts(state, inputs, date, previous, entries, records, map, proposals, { cells, raw: back.raw, failures }), brain: brainFacts(brain) }, log);
  log(`[brain:cycle] done in ${Math.round((Date.now() - t0) / 1000)} s; records ${written.slice(0, 12)}; state ${statePath}`);
  return 0;
}

/** The facts of a run that rebuilt the records, for the English report (scripts/brain-cycle/report.ts). */
export function runFacts(state: CycleState, inputs: CycleInputs, date: string, previous: Previous | null, entries: Entry[], records: StudyRecord[], map: MapRow[], proposals: ReturnType<typeof libraryProposals>,
  stage2: { cells: Cell[]; raw: RawStore; failures: ProvenanceFailure[] }): RunFacts {
  const classOf = new Map(entries.map((e) => [e.id, e.class]));
  const ids = new Set(entries.map((e) => e.id)); const before = new Map(state.candidates.map((c) => [c.id, c.stage]));
  const tally = (r: MapRow, e: "structural" | "slither") => ({ detected: r.engines[e].detected, missed: r.engines[e].missed });
  return {
    run: state.runs + 1, date, main_sha: inputs.main_sha, previous_main_sha: state.main_sha || null, nothing_new: false,
    changes: { commit_changed: state.main_sha !== inputs.main_sha, library_changed: state.library_manifest_hash !== inputs.library_manifest_hash,
      candidates_changed: inputs.candidates.filter((c) => before.get(c.id) !== c.stage).map((c) => c.id),
      entries_added: previous ? [...ids].filter((i) => !previous.entries.includes(i)).length : ids.size, entries_removed: previous ? previous.entries.filter((i) => !ids.has(i)).length : 0,
      levels_changed: previous ? map.filter((r) => previous.levels[r.class] !== undefined && previous.levels[r.class] !== r.level).map((r) => ({ class: r.class, from: previous.levels[r.class]!, to: r.level })) : [] },
    library: { entries: entries.length, with_code: new Set(records.map((r) => r.entry)).size,
      two_versions: [...new Set(records.map((r) => r.entry))].filter((id) => records.some((r) => r.entry === id && r.version === "fixed")).length, real_pairs: entries.filter((e) => e.pair.status === "pair" && e.partition === "library").length, synthetic_pairs: entries.filter((e) => e.pair.status === "pair" && e.partition === "synthetic").length,
      versions_studied: new Set(records.map((r) => `${r.entry}\u0000${r.version}`)).size },
    engines: engineCells(stage2.cells, entries.length), provenance: { cells: stage2.cells.length, failures: stage2.failures },
    slither_unmapped: unmappedSlither(stage2.cells, stage2.raw, (id) => classOf.get(id) ?? "unknown"),
    classes: map.filter((r) => r.engines.structural.detected + r.engines.structural.missed + r.engines.slither.detected + r.engines.slither.missed > 0).map((r) => ({
      class: r.class, level: r.level, real_pairs: r.evidence.real_pairs, synthetic_pairs: r.evidence.synthetic_pairs,
      studied: Math.max(r.engines.structural.detected + r.engines.structural.missed, r.engines.slither.detected + r.engines.slither.missed), structural: tally(r, "structural"), slither: tally(r, "slither") })),
    candidates: inputs.candidates, proposals: proposals.slice(0, 5).map((p) => ({ id: p.id, class: p.class, ready: p.ready, next_step: p.next_step })), min_real_pairs: MIN_REAL_PAIRS,
  };
}
/** Writes runs/<date>.json and .md. A "nothing new" report never replaces a report already written that day. */
function writeRunReport(dir: string, facts: RunFacts, log: (s: string) => void): void {
  const r = buildRunReport(facts); mkdirSync(dir, { recursive: true });
  if (r.nothing_new && existsSync(join(dir, `${r.date}.md`))) { log(`[brain:cycle] report: ${r.date} already has a report; nothing new, so it is kept`); return; }
  writeFileSync(join(dir, `${r.date}.json`), reportJson(r)); writeFileSync(join(dir, `${r.date}.md`), renderReport(r));
  log(`[brain:cycle] report: ${join(dir, `${r.date}.md`)}: ${r.outcome}`);
}

interface Previous { entries: string[]; levels: Record<string, string>; proposals: string[] }
function readPrevious(root: string): Previous | null {
  try {
    const e = JSON.parse(readFileSync(join(root, RECORDS_DIR, "entries.json"), "utf8")) as { entries: Entry[] };
    const m = JSON.parse(readFileSync(join(root, RECORDS_DIR, "map.json"), "utf8")) as { rows: MapRow[] };
    const p = JSON.parse(readFileSync(join(root, RECORDS_DIR, "proposals.json"), "utf8")) as { proposals: Array<{ id: string; ready: boolean }> };
    return { entries: e.entries.map((x) => x.id), levels: Object.fromEntries(m.rows.map((r) => [r.class, r.level])), proposals: p.proposals.map((x) => `${x.id}${x.ready ? " (ready)" : ""}`) };
  } catch { return null; }
}
export function changeSummary(prev: Previous | null, now: { entries: Entry[]; map: MapRow[]; proposals: ReturnType<typeof libraryProposals> }): string[] {
  const out: string[] = []; const ids = new Set(now.entries.map((e) => e.id));
  if (!prev) out.push(`[brain:cycle] first map: ${now.map.length} classes; ${now.entries.length} entries; ${now.proposals.length} proposals (${now.proposals.filter((p) => p.ready).length} ready)`);
  else {
    const added = [...ids].filter((i) => !prev.entries.includes(i)); const removed = prev.entries.filter((i) => !ids.has(i));
    out.push(`[brain:cycle] entries: +${added.length} -${removed.length}${added.length ? ` (${added.slice(0, 5).join(", ")}${added.length > 5 ? ", ..." : ""})` : ""}`);
    const changed = now.map.filter((r) => prev.levels[r.class] !== r.level).map((r) => `${r.class}: ${prev.levels[r.class] ?? "new"} -> ${r.level}`);
    out.push(changed.length ? `[brain:cycle] levels changed: ${changed.join("; ")}` : "[brain:cycle] levels: no change");
    const ps = now.proposals.map((p) => `${p.id}${p.ready ? " (ready)" : ""}`);
    out.push(JSON.stringify(ps) === JSON.stringify(prev.proposals) ? "[brain:cycle] proposals: no change" : `[brain:cycle] proposals now: ${ps.slice(0, 6).join(", ")}`);
  }
  for (const r of now.map) out.push(`[brain:cycle]   ${r.class.padEnd(19)} ${r.level.padEnd(22)} real pairs ${r.evidence.real_pairs}, synthetic ${r.evidence.synthetic_pairs}, supplementary ${r.supplementary.studied}/${r.supplementary.entries}`);
  return out;
}

function writeRecords(root: string, entries: Entry[], records: StudyRecord[], manifest: { root: string; files: Array<{ path: string; sha256: string }> }, map: MapRow[], lessons: ReturnType<typeof libraryLessons>,
  weaknesses: ReturnType<typeof libraryWeaknesses>, proposals: ReturnType<typeof libraryProposals>, slither: string): string {
  const dir = join(root, RECORDS_DIR); mkdirSync(dir, { recursive: true });
  const sources = readSources(root);
  const tiers = (e: Entry) => e.labels.map((l) => l.tier).join("+");
  const by = (f: (e: Entry) => string) => entries.reduce<Record<string, number>>((a, e) => ({ ...a, [f(e)]: (a[f(e)] ?? 0) + 1 }), {});
  const summary = {
    entries: entries.length, by_source_and_tier: by((e) => `${e.source} ${tiers(e)}`), by_partition: by((e) => e.partition), by_pair: by((e) => `${e.source} ${e.pair.status}`),
    real_pairs: entries.filter((e) => e.pair.status === "pair" && e.partition === "library").length, synthetic_pairs: entries.filter((e) => e.pair.status === "pair" && e.partition === "synthetic").length,
    withheld_pairs: entries.filter((e) => e.pair.status === "withheld").map((e) => ({ entry: e.id, note: e.pair.note })),
    vulnerable_code_present: by((e) => `${e.source} ${e.parts.vulnerable_code.status}`),
    study: { structural: STRUCTURAL_LABEL, slither, versions_studied: records.filter((r) => r.engine === "structural").length, slither_ran: records.filter((r) => r.engine === "slither" && r.status === "ran").length, slither_abstained: records.filter((r) => r.engine === "slither" && r.status.startsWith("abstained")).length },
    sources: sources.sources.map((s) => ({ id: s.id, repository: s.repository, commit: s.commit, licence: s.licence })), verified_source_fetch: sources.verified_source_fetch.result,
    store_manifest_root: manifest.root, rules: { classes: CLASS_RULES_VERSION, understanding: UNDERSTANDING_RULES_VERSION, proposals: PROPOSAL_RULES_VERSION, thresholds: { min_real_pairs: MIN_REAL_PAIRS, needs_research_below: NEEDS_RESEARCH_BELOW, understood_at_least: UNDERSTOOD_AT_LEAST } },
  };
  const head = { schema: "agentsmith-library-records/1", generated_by: "npm run brain:cycle" };
  const files: Array<[string, string]> = [
    [join(dir, "entries.json"), jsonLines("entries", entries, head)],
    [join(dir, "study.json"), jsonLines("records", records, { ...head, engines: { structural: STRUCTURAL_LABEL, slither } })],
    [join(dir, "store-manifest.json"), jsonLines("files", manifest.files, { ...head, root: manifest.root })],
    [join(dir, "map.json"), `${JSON.stringify({ ...head, rules: summary.rules, rows: map, lessons }, null, 1)}\n`],
    [join(dir, "proposals.json"), `${JSON.stringify({ ...head, rules: PROPOSAL_RULES_VERSION, weaknesses, proposals }, null, 1)}\n`],
    [join(dir, "summary.json"), `${JSON.stringify({ ...head, ...summary }, null, 1)}\n`],
  ];
  const used = [...new Set([...sources.sources.map((s) => s.repository), ...entries.flatMap((e) => e.referenced_repositories.map((r) => r.name)), ...sources.fix_review.map((f) => f.repository), ...sources.reference_only.map((f) => f.repository), ...EXPOSED_BEFORE_CUTOFF])].sort();
  files.push([join(root, LIBRARY_USED), `${JSON.stringify({ schema: "agentsmith-library-used/1", note: "Every protocol or source repository the Security Knowledge Library references (names only, lowercase owner/repository), so a blind-set selector can exclude them. Generated by `npm run brain:cycle`; do not edit.", repositories: used }, null, 1)}\n`]);
  const record = { summary, map: map.map(({ entries: es, ...r }) => ({ ...r, entries: es.slice(0, 40), entries_total: es.length })), lessons, weaknesses, proposals };
  files.push([join(root, WEB_FIXTURE), `${JSON.stringify(libraryViewOf(JSON.parse(JSON.stringify(record)) as object), null, 1)}\n`]);
  files.push([join(root, GENERATED), `// GENERATED by \`npm run brain:cycle\` from the library records (library/records). Do not edit; library.test.ts checks it.\n\nexport const LIBRARY_RECORD = ${JSON.stringify(record, null, 1)};\n`]);
  for (const [p, t] of files) if (!existsSync(p) || readFileSync(p, "utf8") !== t) writeFileSync(p, t);
  return sha256(files.map(([p, t]) => `${p.slice(root.length)}:${sha256(t)}`).join("\n"));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(await main());
