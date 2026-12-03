import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { scoreDevBaseline, type HypothesisIn, type InvestigationIn, type KeyItem, type TemplateResult } from "./dev-baseline.js";

/** Scores the stored real-code run once, by the rules in eval/dev/engine-baseline-nssc-1/RULES.md (`npm run engine:dev-baseline`). */
export const BASELINE_DIR = "eval/dev/engine-baseline-nssc-1";
export const RUN_DIR = "docs/research-runs/local-real-run-3";
const INPUTS = ["investigations.json", "hypotheses.json", "reproduction.json", "records.json"].map((f) => `${RUN_DIR}/${f}`);

export function buildDevBaseline(root: string): Record<string, unknown> {
  const read = (p: string) => { const text = readFileSync(join(root, p), "utf8"); return { text, json: JSON.parse(text) as Record<string, any>, sha256: createHash("sha256").update(text).digest("hex") }; };
  const key = read(`${BASELINE_DIR}/key.json`); const rules = read0(root, `${BASELINE_DIR}/RULES.md`);
  const [inv, hyp, rep, rec] = INPUTS.map(read) as [ReturnType<typeof read>, ReturnType<typeof read>, ReturnType<typeof read>, ReturnType<typeof read>];
  const score = scoreDevBaseline(key.json.items as KeyItem[], inv.json.items as InvestigationIn[], hyp.json.items as HypothesisIn[], rep.json.validate_step.results as TemplateResult[]);
  return {
    ...score, repository: key.json.repository, commit: key.json.commit,
    rules_file: { path: `${BASELINE_DIR}/RULES.md`, sha256: rules }, key_file: { path: `${BASELINE_DIR}/key.json`, sha256: key.sha256 },
    inputs: INPUTS.map((p, i) => ({ path: p, sha256: [inv, hyp, rep, rec][i]!.sha256 })),
    time: { steps: (rec.json.step_timings as Array<{ step: string; status: string; seconds: number }>).map((s) => ({ step: s.step, status: s.status, seconds: s.seconds })),
      template_author_seconds: Math.round(rep.json.author_step.wall_ms / 100) / 10, template_validate_seconds: Math.round(rep.json.validate_step.wall_ms / 100) / 10 },
    ai_cost_usd: 0, ai_cost_basis: "the run's disclosure: no AI call",
  };
}
/** The committed result as a module, so the API can serve it (the image ships no eval/ folder). Generated: never edited by hand. */
export function renderDevBaselineModule(resultJson: string, keyJson: string): string {
  return ["// GENERATED from eval/dev/engine-baseline-nssc-1/{result,key}.json by `npm run engine:dev-baseline -- --module`. Do not edit.", 'import type { DevBaseline, KeyItem } from "./dev-baseline.js";', "",
    `export const DEV_BASELINE: DevBaseline & Record<string, unknown> = ${JSON.stringify(JSON.parse(resultJson), null, 1)};`, "",
    `export const DEV_BASELINE_KEY: KeyItem[] = ${JSON.stringify((JSON.parse(keyJson) as { items: unknown }).items, null, 1)};`, ""].join("\n");
}
function read0(root: string, p: string): string { return createHash("sha256").update(readFileSync(join(root, p), "utf8")).digest("hex"); }

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../..");
  const out = join(root, BASELINE_DIR, "result.json");
  if (existsSync(out) && !process.argv.includes("--check") && !process.argv.includes("--module")) { console.error("result.json exists: this baseline is scored once. A change of rules or key is a new baseline in a new folder."); process.exit(2); }
  const text = `${JSON.stringify(buildDevBaseline(root), null, 1)}\n`;
  const moduleOut = join(root, "apps/api/src/engine-evaluation/dev-baseline.generated.ts");
  if (process.argv.includes("--module")) { writeFileSync(moduleOut, renderDevBaselineModule(readFileSync(out, "utf8"), readFileSync(join(root, BASELINE_DIR, "key.json"), "utf8"))); console.log("dev-baseline.generated.ts written from the committed result.json"); process.exit(0); }
  if (process.argv.includes("--check")) { if (readFileSync(out, "utf8") !== text) { console.error("result.json does not match a re-scoring of the stored records"); process.exit(1); } console.log("result.json matches a re-scoring"); }
  else { writeFileSync(out, text); console.log(`engine development baseline written: ${BASELINE_DIR}/result.json`); }
}
