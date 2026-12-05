/**
 * The CH-1 and HU-1 per-case prompts (C5, U6): the committed fixed template plus the committed input files only. Nothing else is read,
 * so no per-case text can be added by hand. Prints nothing to a model; it only renders.
 *
 *   npx tsx scripts/rp/prompt.ts ch1 <eval/brief/CH-1/inputs/NNN>             prints the prompt; template and prompt sha256 to stderr
 *   npx tsx scripts/rp/prompt.ts hu1 <eval/brief/HU-1/inputs/NNN/<version>>
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { numbered, renderPrompt } from "./trial-core.js";

export const TEMPLATE_PATHS = { ch1: "scripts/rp/templates/ch1-challenger.md", hu1: "scripts/rp/templates/hu1-hunter.md" } as const;
const REPO = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
export const readTemplate = (trial: keyof typeof TEMPLATE_PATHS, repo = REPO): string => readFileSync(join(repo, TEMPLATE_PATHS[trial]), "utf8");

export interface Ch1Finding { engine: string; class: string | null; contract: string | null; function: string | null; lines: number[]; message: string }
/** CH-1: engine, finding (without the engine field, which is shown on its own line) and the numbered file */
export function ch1Vars(target: string, finding: Ch1Finding): Record<string, string> {
  const { engine, ...rest } = finding;
  return { ENGINE: engine, FINDING: JSON.stringify(rest, null, 1), TARGET: numbered(target) };
}
/** HU-1: the pragma line and the numbered file */
export function hu1Vars(target: string, pragma: string): Record<string, string> { return { PRAGMA: pragma.trim(), TARGET: numbered(target) }; }

export function ch1Prompt(dir: string, template = readTemplate("ch1")) {
  return renderPrompt(template, ch1Vars(readFileSync(join(dir, "Target.sol"), "utf8"), JSON.parse(readFileSync(join(dir, "finding.json"), "utf8")) as Ch1Finding));
}
export function hu1Prompt(dir: string, template = readTemplate("hu1")) {
  return renderPrompt(template, hu1Vars(readFileSync(join(dir, "Target.sol"), "utf8"), readFileSync(join(dir, "pragma.txt"), "utf8")));
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const [trial, dir] = process.argv.slice(2);
  if ((trial !== "ch1" && trial !== "hu1") || !dir) { console.error("usage: prompt.ts ch1|hu1 <input dir>"); process.exit(2); }
  const r = trial === "ch1" ? ch1Prompt(dir) : hu1Prompt(dir);
  process.stdout.write(`${r.prompt}\n`); console.error(`template_sha256 ${r.template_sha256}\nprompt_sha256 ${r.prompt_sha256}`);
}
