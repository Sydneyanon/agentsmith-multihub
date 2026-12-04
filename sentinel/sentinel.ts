/**
 * Sentinel: independent verification of a claimed engine or Brain improvement (loop task Q-014).
 *
 * Independence is structural, not a promise:
 * - this directory imports only Node built-ins (sentinel.test.ts fails on any other import), so no engine, Brain, loop or grader
 *   code can shape its verdict;
 * - it never reads a claimed number: it recomputes every count from the raw engine cells named in the claim;
 * - it re-implements the outcome rules itself (SENTINEL_RULES) instead of importing the matrix builder;
 * - every input is pinned by sha256 in the claim, and a file whose bytes differ is a rejection, not a warning;
 * - with a git repository it checks that the preregistration was committed before the candidate's results (`git log`).
 *
 * `npx tsx sentinel/sentinel.ts <claim.json> [--repo <dir>] [--out <verdict.json>]`
 *
 * Verdict: "confirmed" (every check passed and the recomputed result meets the preregistered rule), "rejected" (a check failed or
 * the recomputed result does not meet the rule, or the claim misstates a number) or "insufficient" (fewer evaluation units than the
 * preregistered minimum). Sentinel never promotes anything; a confirmed verdict is the precondition for calling a gain proven.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";

export const SENTINEL_VERSION = "sentinel/1";
export const SENTINEL_RULES = [
  "a vulnerable version counts as found by an engine when its cell ran and its outcome is detected (structural, slither) or supports (foundry)",
  "a fixed version counts as a false positive when its cell ran and its outcome is false-alarm, flagged, fired or supports",
  "only the engines named in the claim are counted; only entries in the preregistered evaluation list are graded",
  "pass rule: candidate found > baseline found + min_gain, candidate fixed false positives <= baseline fixed false positives + max_fp_increase, and no evaluation entry found by the baseline is lost",
] as const;

export interface Pinned { path: string; sha256: string }
export interface Claim {
  schema: "agentsmith-sentinel-claim/1";
  experiment: string;
  engines: string[];
  prereg: Pinned;                       // holds the evaluation list and the pass rule; Sentinel reads them from here, not from the claim
  baseline_cells: Pinned;
  candidate_cells: Pinned;
  frozen?: Pinned[];                    // any further files the experiment froze (grader, candidate code)
  claimed: { baseline_found: number; candidate_found: number; baseline_fixed_fp: number; candidate_fixed_fp: number };
}
export interface Prereg {
  experiment: string;
  evaluation_entries: string[];
  development_entries: string[];
  min_eval_units: number;
  min_gain: number;                     // strictly more than baseline + min_gain
  max_fp_increase: number;
}
interface CellLike { entry: string; version: string; engine: string; state: string; outcome: string | null }
export interface Check { check: string; ok: boolean; detail: string }
export interface Verdict {
  sentinel: string; experiment: string; verdict: "confirmed" | "rejected" | "insufficient";
  checks: Check[];
  recomputed: { eval_units: number; baseline_found: number; candidate_found: number; baseline_fixed_fp: number; candidate_fixed_fp: number; lost: string[]; gained: string[] } | null;
}

const sha256 = (b: Buffer): string => createHash("sha256").update(b).digest("hex");
const FOUND = new Set(["detected", "supports"]);
const FALSE_POSITIVE = new Set(["false-alarm", "flagged", "fired", "supports"]);

function cellsOf(raw: Buffer): CellLike[] {
  const j = JSON.parse(raw.toString("utf8")) as unknown;
  const list = Array.isArray(j) ? j : (j as { cells?: unknown }).cells;
  if (!Array.isArray(list)) throw new Error("no cells array");
  return list as CellLike[];
}

export function count(cells: readonly CellLike[], engines: readonly string[], evalEntries: ReadonlySet<string>): { found: Set<string>; fixedFp: Set<string>; units: Set<string> } {
  const found = new Set<string>(), fixedFp = new Set<string>(), units = new Set<string>();
  for (const c of cells) {
    if (!evalEntries.has(c.entry) || !engines.includes(c.engine)) continue;
    if (c.version === "vulnerable") { units.add(c.entry); if (c.state === "ran" && c.outcome && FOUND.has(c.outcome)) found.add(c.entry); }
    if (c.version === "fixed" && c.state === "ran" && c.outcome && FALSE_POSITIVE.has(c.outcome)) fixedFp.add(c.entry);
  }
  return { found, fixedFp, units };
}

/** first commit that added `path`, as a unix time; null when git cannot say */
function firstCommitTime(repo: string, path: string): number | null {
  try {
    const out = execFileSync("git", ["log", "--diff-filter=A", "--format=%ct", "--", path], { cwd: repo, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim().split("\n").filter(Boolean);
    return out.length ? Number(out[out.length - 1]) : null;
  } catch { return null; }
}

export function verify(claimPath: string, opts: { repo?: string } = {}): Verdict {
  const checks: Check[] = [];
  const ok = (check: string, pass: boolean, detail: string) => { checks.push({ check, ok: pass, detail }); return pass; };
  const claim = JSON.parse(readFileSync(claimPath, "utf8")) as Claim;
  const base = opts.repo ?? process.cwd();
  const resolve = (p: string) => (isAbsolute(p) ? p : join(base, p));
  const reject = (): Verdict => ({ sentinel: SENTINEL_VERSION, experiment: claim.experiment ?? "?", verdict: "rejected", checks, recomputed: null });

  if (!ok("claim schema", claim.schema === "agentsmith-sentinel-claim/1" && Array.isArray(claim.engines) && claim.engines.length > 0, `schema ${String(claim.schema)}`)) return reject();
  const bytes = new Map<string, Buffer>();
  for (const p of [claim.prereg, claim.baseline_cells, claim.candidate_cells, ...(claim.frozen ?? [])]) {
    const f = resolve(p.path);
    if (!ok(`pinned ${p.path}`, existsSync(f), existsSync(f) ? "present" : "missing")) return reject();
    const b = readFileSync(f); const h = sha256(b);
    if (!ok(`hash ${p.path}`, h === p.sha256, h === p.sha256 ? "matches" : `is ${h.slice(0, 12)}…, claim pins ${p.sha256.slice(0, 12)}…`)) return reject();
    bytes.set(p.path, b);
  }
  if (!ok("distinct runs", claim.baseline_cells.sha256 !== claim.candidate_cells.sha256, "baseline and candidate cells must be different runs")) return reject();

  const prereg = JSON.parse(bytes.get(claim.prereg.path)!.toString("utf8")) as Prereg;
  if (!ok("prereg names the experiment", prereg.experiment === claim.experiment, `prereg ${prereg.experiment}, claim ${claim.experiment}`)) return reject();
  const evalSet = new Set(prereg.evaluation_entries ?? []);
  const overlap = (prereg.development_entries ?? []).filter((e) => evalSet.has(e));
  if (!ok("evaluation entries unseen in development", overlap.length === 0, overlap.length ? `${overlap.length} overlap: ${overlap.slice(0, 5).join(", ")}` : `${evalSet.size} eval, ${(prereg.development_entries ?? []).length} dev, disjoint`)) return reject();

  if (opts.repo) {
    const tp = firstCommitTime(opts.repo, claim.prereg.path), tc = firstCommitTime(opts.repo, claim.candidate_cells.path);
    if (!ok("prereg committed before candidate results", tp !== null && (tc === null || tp <= tc), `prereg ${tp ?? "not committed"}, candidate results ${tc ?? "not committed"}`)) return reject();
  }

  const b = count(cellsOf(bytes.get(claim.baseline_cells.path)!), claim.engines, evalSet);
  const c = count(cellsOf(bytes.get(claim.candidate_cells.path)!), claim.engines, evalSet);
  const lost = [...b.found].filter((e) => !c.found.has(e)).sort(), gained = [...c.found].filter((e) => !b.found.has(e)).sort();
  const recomputed = { eval_units: c.units.size, baseline_found: b.found.size, candidate_found: c.found.size, baseline_fixed_fp: b.fixedFp.size, candidate_fixed_fp: c.fixedFp.size, lost, gained };
  const misstated = (Object.keys(claim.claimed) as Array<keyof Claim["claimed"]>).filter((k) => claim.claimed[k] !== recomputed[k]);
  const honest = ok("claimed numbers equal recomputed", misstated.length === 0, misstated.length ? misstated.map((k) => `${k}: claimed ${claim.claimed[k]}, recomputed ${recomputed[k]}`).join("; ") : "all equal");
  const sameUnits = ok("same evaluation units in both runs", b.units.size === c.units.size, `baseline ${b.units.size}, candidate ${c.units.size}`);
  if (!ok("sample size", c.units.size >= prereg.min_eval_units, `${c.units.size} eval units; preregistered minimum ${prereg.min_eval_units}`) && honest && sameUnits)
    return { sentinel: SENTINEL_VERSION, experiment: claim.experiment, verdict: "insufficient", checks, recomputed };
  const gain = ok("gain", c.found.size > b.found.size + prereg.min_gain, `found ${b.found.size} -> ${c.found.size}; rule: more than baseline + ${prereg.min_gain}`);
  const fp = ok("fixed-version false positives", c.fixedFp.size <= b.fixedFp.size + prereg.max_fp_increase, `${b.fixedFp.size} -> ${c.fixedFp.size}; allowed increase ${prereg.max_fp_increase}`);
  const noLoss = ok("no regression", lost.length === 0, lost.length ? `lost ${lost.join(", ")}` : "nothing the baseline found is lost");
  return { sentinel: SENTINEL_VERSION, experiment: claim.experiment, verdict: honest && sameUnits && gain && fp && noLoss ? "confirmed" : "rejected", checks, recomputed };
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const claimPath = process.argv[2];
  if (!claimPath) { console.error("usage: sentinel.ts <claim.json> [--repo <dir>] [--out <verdict.json>]"); process.exit(2); }
  const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
  const repo = arg("--repo");
  const v = verify(claimPath, repo ? { repo } : {});
  const out = arg("--out"); if (out) writeFileSync(out, `${JSON.stringify(v, null, 1)}\n`);
  console.log(`[sentinel] ${v.experiment}: ${v.verdict.toUpperCase()}`);
  for (const c of v.checks) console.log(`  ${c.ok ? "ok  " : "FAIL"} ${c.check}: ${c.detail}`);
  process.exit(v.verdict === "confirmed" ? 0 : v.verdict === "insufficient" ? 3 : 1);
}
