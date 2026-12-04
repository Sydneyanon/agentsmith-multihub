/**
 * `npx tsx scripts/brain-stage4.ts --run <engine-results dir> --out <dir> [--memory <ledger.jsonl>] [--dev-only] [--date YYYY-MM-DD]`
 *
 * Stage 4 over a finished Brain cycle (the engine-results folder of `npm run brain:cycle`: cells.json, raw/, brain.json):
 *   4B  connected memory: one record per investigated location, appended to an append-only ledger (stable ids, versions, provenance);
 *       every vulnerable version's behaviour description, the retrieval key.
 *   4C  E-F1: T-UC-SEND@2-candidate on the unchecked-call anchors the frozen T-UC-SEND@1 abstained on (forge, local, pinned tools).
 *   4D  learning loop: outcomes, recurring weaknesses and specific improvement proposals (the eleven fields).
 *   4E  E-M1 and E-F1 graded under the Stage 4 preregistration, against the frozen baselines; Sentinel reviews every candidate.
 *   4F  investigation plans: per entry, what the Brain understands, its ranked hypotheses, engine selection, uncertainty and abstentions.
 * `--dev-only` measures on the development half and grades nothing (used before registration).
 *
 * Offline: no network, no AI call, no chain, no target outside the Library. Never merges, pushes, deploys, promotes or enables anything.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { readToolsLock, verifyToolsImage } from "../apps/api/src/engine/tools/tools-image.js";
import type { Entry } from "../apps/api/src/library/types.js";
import { intake, libraryStore } from "./library/build.js";
import { readCells } from "./brain-cycle/cells.js";
import type { Unit } from "./brain-cycle/brain.js";
import { appendRun, behaviourOf, BEHAVIOUR_VERSION, latestOf, MEMORY_RULES_VERSION, parseLedger, recordsFromUnits, scoreRetrieval, wordsOf, type Case } from "./brain-cycle/stage4/memory.js";
import { half } from "./brain-cycle/experiments.js";
import { gradeF1, gradeM1, prereg4Check, PREREG4_SHA256, RETRIEVAL_K, type Grade4, type UcRunner } from "./brain-cycle/stage4/experiments4.js";
import { learningLoop } from "./brain-cycle/stage4/learning.js";
import { sentinel4 } from "./brain-cycle/stage4/sentinel4.js";
import { investigationPlans } from "./brain-cycle/stage4/plan.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const arg = (n: string): string | null => { const i = process.argv.indexOf(n); return i >= 0 ? process.argv[i + 1] ?? null : null; };
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
export const STAGE4_SCHEMA = "agentsmith-brain-stage4/1";
export const F1_CACHE = "raw-cache-f1.json";

export async function main(): Promise<number> {
  const runDir = arg("--run"); const out = arg("--out");
  if (!runDir || !out) { console.error("usage: --run <engine-results dir> --out <dir> [--memory <ledger.jsonl>] [--dev-only] [--date YYYY-MM-DD]"); return 2; }
  const devOnly = process.argv.includes("--dev-only"); const date = arg("--date") ?? new Date().toISOString().slice(0, 10);
  const log = (s: string) => console.log(`[brain:stage4] ${s}`);
  mkdirSync(out, { recursive: true });
  const store = libraryStore(); const { entries } = intake(ROOT, store);
  const { cells, raw } = readCells(runDir);
  const brainText = readFileSync(join(runDir, "brain.json"), "utf8"); const brain = JSON.parse(brainText) as { units: { list: Unit[] }; weaknesses: unknown[]; scores: unknown[]; grades: unknown[]; hypotheses: unknown[] };
  const cycleRecords = { "cells.json": sha(readFileSync(join(runDir, "cells.json"))), "brain.json": sha(brainText), ...Object.fromEntries(["structural", "slither", "weirdness", "apex", "foundry"].map((e) => [`raw/${e}.json`, sha(readFileSync(join(runDir, "raw", `${e}.json`)))])) };
  log(`run ${runDir}: ${cells.length} cells, ${brain.units.list.length} units; records ${sha(JSON.stringify(cycleRecords)).slice(0, 12)}`);

  // ---- sources and behaviour (4B)
  const byId = new Map(entries.map((e) => [e.id, e]));
  const source = (entry: string, version: string) => {
    const e = byId.get(entry); const p = version === "vulnerable" ? e?.parts.vulnerable_code : e?.parts.fixed_code;
    const c = cells.find((x) => x.entry === entry && x.version === version && x.engine === "foundry"); const f = c?.provenance.input.files[0];
    if (!p?.where || p.status !== "present" || !f) return null; return { path: f.path, text: readFileSync(join(store, p.where), "utf8"), sha256: f.sha256 };
  };
  const codeSha = (entry: string, version: string): string | null => { const e = byId.get(entry); const p = version === "vulnerable" ? e?.parts.vulnerable_code : e?.parts.fixed_code; return p?.status === "present" ? p.sha256 : null; };
  const withCode: Entry[] = entries.filter((e) => e.parts.vulnerable_code.status === "present" && e.parts.vulnerable_code.where?.endsWith(".sol"));
  const cases: Case[] = withCode.map((e) => { const t = readFileSync(join(store, e.parts.vulnerable_code.where!), "utf8"); return { id: e.id, entry: e.id, class: e.class, code_sha256: sha(t), behaviour: behaviourOf(`contracts/${e.id}.sol`, t).features, words: wordsOf(t) }; });
  writeFileSync(join(out, "cases.json"), `${JSON.stringify({ schema: STAGE4_SCHEMA, behaviour_version: BEHAVIOUR_VERSION, cases: cases.map(({ words: _w, ...c }) => c) }, null, 1)}\n`);

  // ---- memory ledger (4B): append-only
  const ledger = arg("--memory") ?? join(out, "memory.jsonl");
  const before = existsSync(ledger) ? readFileSync(ledger, "utf8") : "";
  const fresh = recordsFromUnits({ units: brain.units.list, entries, codeSha, runDate: date, cycleRecords, rules: [BEHAVIOUR_VERSION] });
  const app = appendRun(before, fresh);
  if (app.problems.length) { log(`memory ledger refused: ${app.problems.slice(0, 3).map((p) => `line ${p.line}: ${p.problem}`).join("; ")}`); return 1; }
  if (app.lines.length) appendFileSync(ledger, `${app.lines.join("\n")}\n`);
  const mem = parseLedger(readFileSync(ledger, "utf8"));
  log(`memory: ${app.added} new, ${app.changed} changed, ${app.unchanged} unchanged; ledger ${mem.records.length} versions, ${new Set(mem.records.map((r) => r.id)).size} records, problems ${mem.problems.length}`);

  // ---- experiments (4C, 4E)
  const image = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image"));
  let runner: UcRunner | null = null; let lockSha = "";
  if (image.ok) {
    await import("../apps/api/src/engine/tools/tool-host/register.js"); // forge runs locally, in the pinned tools' sandbox, in this process only
    const { runUcCandidate } = await import("../apps/api/src/engine/reproduction/candidate-uc-send-2.js");
    runner = (i) => runUcCandidate({ ...i, image, timeoutMs: 600_000 }); lockSha = readToolsLock().sha256;
  }
  const cacheFile = join(store, F1_CACHE); const cache = existsSync(cacheFile) ? JSON.parse(readFileSync(cacheFile, "utf8")) : {};
  const grades: Grade4[] = []; const regrades: Grade4[] = [];
  const pre = prereg4Check();
  if (devOnly) {
    const f1 = await gradeF1(cells, raw, source, runner, cache, lockSha, ["dev"], "development-measurement"); grades.push(f1);
    log(`development only: E-F1 dev ${JSON.stringify(f1.dev)}`);
  } else if (!pre.ok) { log(`not graded: ${pre.reason}`); }
  else {
    const exposedM1 = pre.doc.declared_exposure.filter((x) => x.experiment === "E-M1").flatMap((x) => x.entries);
    grades.push(gradeM1(cases, pre.sha256, exposedM1), await gradeF1(cells, raw, source, runner, cache, lockSha, ["dev", "eval"], pre.sha256));
    // reproducibility: graded a second time from the same records (the candidate's runs come from the cache written by the first)
    regrades.push(gradeM1(cases, pre.sha256, exposedM1), await gradeF1(cells, raw, source, runner, cache, lockSha, ["dev", "eval"], pre.sha256));
    for (const g of grades) log(`${g.experiment} ${g.result}: ${g.why}`);
  }
  if (runner) writeFileSync(cacheFile, JSON.stringify(cache));

  // ---- learning loop (4D), Sentinel (4E), plans (4F)
  const learning = learningLoop({ memory: mem.records, brain: brain as never, grades, cases });
  const sentinel = sentinel4({ grades, regrades, prereg: pre.ok ? pre.doc : null, cases, entries, cells });
  const devPrecision = scoreRetrieval(cases.filter((c) => half(c.entry) === "dev"), cases, RETRIEVAL_K, true).behaviour_precision;
  const allPlans = investigationPlans({ entries: withCode, cases, memory: mem.records, cells, devPrecision });
  // before registration only the development half's plan accuracy is computed (the evaluation half's would expose E-M1)
  const plans = devOnly ? { ...allPlans, accuracy: { dev: allPlans.accuracy.dev, eval: "withheld until the Stage 4 preregistration is graded" } } : allPlans;
  const doc = { schema: STAGE4_SCHEMA, date, preregistration: pre.ok ? { sha256: pre.sha256, registered: PREREG4_SHA256 } : { refused: pre.reason }, dev_only: devOnly,
    inputs: { run: cycleRecords, memory_rules: MEMORY_RULES_VERSION, behaviour: BEHAVIOUR_VERSION, tools_lock_sha256: lockSha || null },
    memory: { versions: mem.records.length, records: new Set(mem.records.map((r) => r.id)).size, appended: app.lines.length, latest_by_status: count([...latestOf(mem.records).values()].map((r) => r.status)), problems: mem.problems },
    grades, sentinel, learning, plans };
  const text = `${JSON.stringify(doc, null, 1)}\n`; writeFileSync(join(out, "stage4.json"), text);
  log(`wrote ${join(out, "stage4.json")} (${sha(text).slice(0, 12)}); ${learning.proposals.length} proposals; ${plans.plans.length} plans; Sentinel: ${sentinel.reviews.map((r) => `${r.experiment} ${r.verdict}`).join(", ") || "nothing to review"}`);
  return 0;
}
const count = (xs: readonly string[]) => { const m: Record<string, number> = {}; for (const x of xs) m[x] = (m[x] ?? 0) + 1; return Object.fromEntries(Object.entries(m).sort()); };

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().then((c) => process.exit(c), (e) => { console.error(e); process.exit(1); });
