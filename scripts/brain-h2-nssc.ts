/**
 * Development measurement of Brain rule H2 on crytic/not-so-smart-contracts @ 020dbdb (eval/dev/brain-h2-nssc-1/RULES.md, committed
 * with this file before it is run). Local tools only; no network; no AI call; writes one file, once.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, relative, resolve } from "node:path";
import "../apps/api/src/engine/tools/tool-host/register.js";
import { ProgramIndex } from "../apps/api/src/analysis/solidity/index.js";
import { buildProtocolModel } from "../apps/api/src/analysis/solidity/protocol-model.js";
import { buildSharedModel } from "../apps/api/src/analysis/solidity/shared-model.js";
import { buildStateConditions, STATE_CONDITIONS_BUILDER } from "../apps/api/src/analysis/solidity/state-conditions.js";
import { generateHypotheses } from "../apps/api/src/brain/hypothesize.js";
import { generateStateHypotheses, STATE_RULES_VERSION } from "../apps/api/src/brain/hypothesize-state.js";
import { runStateSequence, STATE_SEQUENCE } from "../apps/api/src/engine/reproduction/brain-state-sequence.js";
import { verifiedTools } from "../apps/api/src/engine/tools/tools-image.js";

const ROOT = resolve(import.meta.dirname, "..");
const DIR = join(ROOT, "eval/dev/brain-h2-nssc-1"); const OUT = join(DIR, "result.json");
const RUN = join(ROOT, "docs/research-runs/local-real-run-3");
const COMMIT = "020dbdbde3e0c2e8de5f3944e7455e438b0995d5"; const REPO = "crytic/not-so-smart-contracts"; const CAP = 60;
const clone = process.argv[2];
if (!clone) { console.error("usage: brain-h2-nssc.ts <clone of crytic/not-so-smart-contracts>"); process.exit(2); }
if (existsSync(OUT)) { console.error("result.json exists: this measurement is run once."); process.exit(2); }
const head = execFileSync("git", ["-C", clone, "rev-parse", "HEAD"], { encoding: "utf8" }).trim();
if (head !== COMMIT) { console.error(`the clone is at ${head}, not ${COMMIT}`); process.exit(2); }
const image = verifiedTools({ AGENTSMITH_TOOLS_ROOT: process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image") });
if (!image.ok || !("root" in image)) { console.error(`no verified tools image: ${"reason" in image ? image.reason : "?"}`); process.exit(2); }

type J = Record<string, any>;
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { if (n === ".git") return []; const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith(".sol") ? [p] : []; });
const files = walk(clone).map((p) => ({ path: relative(clone, p), content: readFileSync(p) })).sort((a, b) => a.path.localeCompare(b.path));
const sources = files.map((f) => ({ path: f.path, text: f.content.toString("utf8") }));
const records = JSON.parse(readFileSync(join(RUN, "records.json"), "utf8")) as J;
const as = records.step_outputs.analyze_structure as J;
const snapshot = { repository: REPO, commit_sha: COMMIT, manifest_sha256: as.manifest_sha256 as string };

// models, built now with the committed builders
const pm = buildProtocolModel(sources); const v1 = buildSharedModel(sources, pm, { snapshot, dependencies: null });
const v2 = buildStateConditions(sources, { sha256: v1.sha256, base_sha256: pm.sha256 }, snapshot);
const h2 = generateStateHypotheses(v1.doc, v2.doc, v1.sha256); const h1 = generateHypotheses(v1.doc);

// identity of a function: (file, contract without the index's @file suffix, name)
const bare = (c: string) => c.replace(/@.*$/, ""); const nameOf = (f: string) => f.replace(/\(.*$/, "");
const idOf = (file: string, contract: string, fn: string) => `${file}\u0000${bare(contract)}\u0000${nameOf(fn)}`;
const split = (q: string) => { const i = q.indexOf("."); return { contract: q.slice(0, i), fn: q.slice(i + 1) }; };
const ix = new ProgramIndex(sources); const overloaded = new Set<string>();
for (const c of ix.contracts.values()) { const n = new Map<string, number>(); for (const f of c.functions) n.set(f.name, (n.get(f.name) ?? 0) + 1); for (const [k, v] of n) if (v > 1) overloaded.add(idOf(c.file, c.name, k)); }

const leads = new Map<string, Array<{ producer: string; class: string; lead_key: string }>>();
for (const [step, producer] of [["analyze_structure", "structural"], ["slither_scan", "slither"]] as const)
  for (const k of records.step_outputs[step].lead_keys as J[]) { const id = idOf(k.facts.file, k.anchor.contract, k.anchor.function); (leads.get(id) ?? leads.set(id, []).get(id)!).push({ producer, class: k.anchor.class, lead_key: k.lead_key }); }

const fnOf = (h: J, i: number, q: string) => { const { contract, fn } = split(q); return { q, file: h.supporting_evidence[i].at[0].file as string, contract: bare(contract), name: nameOf(fn) }; };
const h1Guarded = new Set(h1.hypotheses.map((h) => { const { contract, fn } = split(h.target.function); return `${bare(contract)}\u0000${nameOf(fn)}`; }));
const named = new Set<string>(); const rows: J[] = [];
for (const [n, h] of h2.hypotheses.entries()) {
  const G = fnOf(h, 0, h.target.function), W = fnOf(h, 1, h.target.unlocked_by!);
  const gId = idOf(G.file, G.contract, G.name), wId = idOf(W.file, W.contract, W.name); named.add(gId); named.add(wId);
  const onG = leads.get(gId) ?? [], onW = leads.get(wId) ?? [];
  const category = onG.length ? "overlap_guarded" : onW.length ? "overlap_writer_only" : "brain_only";
  const row: J = { id: h.id, kind: h.condition.kind, condition: h.condition.text, guarded: G, writer: W, category,
    engine_leads_on_guarded: onG, engine_leads_on_writer: onW, overloaded_name: overloaded.has(gId) || overloaded.has(wId),
    h1_on_same_guarded: h1Guarded.has(`${G.contract}\u0000${G.name}`), at: { guarded: h.supporting_evidence[0].at, writer: h.supporting_evidence[1].at }, experiment: null };
  if (n < CAP) {
    const r = await runStateSequence({ files, file: G.file, contract: G.contract, writer: `${G.contract}.${split(h.target.unlocked_by!).fn}`, guarded: `${G.contract}.${split(h.target.function).fn}`, image, timeoutMs: 300_000 });
    row.experiment = r;
    console.log(`${h.id}: ${category}; ${r.outcome} ${r.code}${r.direction ? ` ${JSON.stringify(r.direction)}` : ""}`);
  }
  rows.push(row);
}
const key = JSON.parse(readFileSync(join(ROOT, "eval/dev/engine-baseline-nssc-1/key.json"), "utf8")) as J;
const count = <T,>(xs: T[], f: (x: T) => string) => xs.reduce((m: Record<string, number>, x) => { const k = f(x); m[k] = (m[k] ?? 0) + 1; return m; }, {});
const engineOnly = [...leads.entries()].filter(([id]) => !named.has(id));
const ran = rows.filter((r) => r.experiment);
const demo = ran.filter((r) => r.category === "brain_only" && r.experiment.outcome === "supported" && r.experiment.tools_verified === true);
writeFileSync(OUT, `${JSON.stringify({
  label: "DEVELOPMENT MEASUREMENT on a seen repository; nothing adjudicated; supported means an availability change, not a vulnerability",
  repository: REPO, commit: COMMIT, rule: STATE_RULES_VERSION, builder: STATE_CONDITIONS_BUILDER, experiment: STATE_SEQUENCE.id,
  rules: { path: "eval/dev/brain-h2-nssc-1/RULES.md", sha256: sha(readFileSync(join(DIR, "RULES.md"))) },
  runner_sha256: sha(readFileSync(join(ROOT, "scripts/brain-h2-nssc.ts"))),
  inputs: { sources: files.length, sources_sha256: sha(files.map((f) => `${f.path}\u0000${sha(f.content)}`).join("\n")), records_sha256: sha(readFileSync(join(RUN, "records.json"))) },
  models: { schema1_sha256: v1.sha256, run3_schema1_sha256: as.shared_model_sha256, schema1_equal_to_run3: v1.sha256 === as.shared_model_sha256, schema2_sha256: v2.sha256, condition_counts: v2.doc.sections.state_conditions.counts },
  h2: { considered: h2.considered, hypotheses: h2.hypotheses.length, by_kind: count(rows, (r) => r.kind), not_generated: h2.not_generated },
  comparison: { by_category: count(rows, (r) => r.category), overloaded_names: rows.filter((r) => r.overloaded_name).length, h1_hypotheses: h1.hypotheses.length, h2_sharing_guarded_with_h1: rows.filter((r) => r.h1_on_same_guarded).length,
    engine_only_functions: engineOnly.length, engine_only_by_class: count(engineOnly.flatMap(([, l]) => [...new Set(l.map((x) => x.class))]), (c) => c),
    key_items: (key.items as J[]).map((k) => ({ id: k.id, class: k.class, named_by_h2: named.has(idOf(k.file, k.contract, k.function)) })),
    false_positives: "NOT MEASURED", misses: "NOT MEASURED" },
  experiments: { cap: CAP, run: ran.length, not_run: rows.length - ran.length, by_outcome: count(ran, (r) => r.experiment.outcome), by_code: count(ran, (r) => `${r.experiment.outcome}:${r.experiment.code}`) },
  predictions: { P1: h2.hypotheses.length >= 1, P2: rows.length ? rows.filter((r) => r.category !== "brain_only").length > rows.length / 2 : null,
    P3: ran.filter((r) => ["abstained", "tool_failed"].includes(r.experiment.outcome)).length > ran.filter((r) => r.experiment.outcome === "supported").length,
    P4: "decided by the author review in RESULT.md", demonstration_candidates_before_review: demo.map((r) => r.id) },
  rows }, null, 1)}\n`);
console.log(`written: ${relative(ROOT, OUT)}`);
