/**
 * Layer 1 scorer (pre-registered; eval/layer1/REGISTRATION.md). Contract-level capability measurement of the FROZEN structural analyzer
 * (apps/api/src/analysis/solidity/specialists.ts analyzeSources, byte-identical to 88031fc) on SmartBugs-curated @230e649.
 * A labelled (contract, in-scope category) pair is DETECTED iff analyzeSources reports >=1 finding whose class is in the mapping.
 * Descriptive only; every in-scope category reported including zeros; out-of-scope categories reported, not scored. Scored once.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeSources } from "../../apps/api/src/analysis/solidity/specialists.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "corpus");
const MAP: Record<string, string[]> = {
  reentrancy: ["reentrancy", "reentrancy-execution-validator"],
  access_control: ["access-control", "tx-origin", "delegatecall", "delegatecall-target", "selfdestruct"],
  arithmetic: ["overflow"],
  unchecked_low_level_calls: ["unchecked", "unchecked-call"],
};
const INSCOPE = new Set(Object.keys(MAP));
type Entry = { name: string; path: string; vulnerabilities: { category: string; lines: number[] }[] };
const data = JSON.parse(readFileSync(join(ROOT, "vulnerabilities.json"), "utf8")) as Entry[];

const perCat: Record<string, { pos: number; hit: number }> = {};
let parseProblems = 0, crashed = 0, totalFindings = 0, extraOnLabelled = 0;
const outScopeDetect: Record<string, number> = {};

for (const e of data) {
  let findings: { class: string }[] = []; let problems = 0;
  try { const r = analyzeSources([{ path: e.path, text: readFileSync(join(ROOT, e.path), "utf8") }]); findings = r.findings; problems = r.problems.length; }
  catch { crashed++; continue; }
  if (problems) parseProblems++;
  totalFindings += findings.length;
  const classes = new Set(findings.map((f) => f.class));
  const cats = new Set(e.vulnerabilities.map((v) => v.category));
  let anyMappedHit = false;
  for (const cat of cats) {
    if (!INSCOPE.has(cat)) { if (!outScopeDetect[cat]) outScopeDetect[cat] = 0; continue; }
    perCat[cat] ??= { pos: 0, hit: 0 }; perCat[cat].pos++;
    const hit = MAP[cat].some((c) => classes.has(c));
    if (hit) { perCat[cat].hit++; anyMappedHit = true; }
  }
  // out-of-scope incidental detection: any mapped class fired on a contract whose only labels are out-of-scope
  for (const cat of cats) if (!INSCOPE.has(cat)) {
    const fired = Object.values(MAP).some((cs) => cs.some((c) => classes.has(c)));
    if (fired) outScopeDetect[cat]++;
  }
  if (findings.length && !anyMappedHit) extraOnLabelled += findings.length;
}

const line = (c: string) => { const x = perCat[c] ?? { pos: 0, hit: 0 }; return `${c.padEnd(26)} positives=${x.pos}  detected=${x.hit}  recall=${x.pos ? (x.hit / x.pos).toFixed(3) : "n/a"}`; };
console.log("# Layer 1 result (structural analyzer, frozen 88031fc) on SmartBugs-curated @230e649\n");
console.log("IN-SCOPE (scored):");
for (const c of Object.keys(MAP)) console.log("  " + line(c));
const pos = Object.values(perCat).reduce((a, b) => a + b.pos, 0), hit = Object.values(perCat).reduce((a, b) => a + b.hit, 0);
console.log(`  POOLED (4 in-scope)        positives=${pos}  detected=${hit}  recall=${(hit / pos).toFixed(3)}`);
console.log(`\nOUT-OF-SCOPE (reported, NOT scored): ${Object.entries(outScopeDetect).map(([k, v]) => `${k}=${v} contracts with any mapped-class finding`).join("; ") || "none"}`);
console.log(`\nparse problems=${parseProblems}/${data.length}  crashed=${crashed}  total findings=${totalFindings}  findings on labelled contracts with no in-scope hit=${extraOnLabelled}`);
