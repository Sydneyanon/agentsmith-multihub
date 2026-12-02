import { readFileSync } from "node:fs";
import { analyzeSources } from "../../apps/api/src/analysis/solidity/specialists.js";
let ok=0, prob=0, err=0;
for (const f of process.argv.slice(2)) {
  try {
    const r = analyzeSources([{ path: f, text: readFileSync(f,"utf8") }]);
    const cls = [...new Set(r.findings.map(x=>x.class))];
    if (r.problems.length) prob++; else ok++;
    console.log(`${f.split('/').slice(-2).join('/').padEnd(42)} findings=${r.findings.length} classes=[${cls.join(',')}] problems=${r.problems.length}${r.problems[0]?(' :: '+r.problems[0].slice(0,60)):''}`);
  } catch(e:any){ err++; console.log(`${f.split('/').slice(-2).join('/')}  THREW: ${String(e.message).slice(0,70)}`); }
}
console.error(`\nsummary: clean=${ok} withProblems=${prob} threw=${err}`);
