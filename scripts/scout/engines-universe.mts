// SCOUT-1 arm E, step 1: turn a scout project folder into a Phase B universe, one unit per IN-SCOPE file, so the Phase B collector
// (scripts/phase-b/collect.mts at commit d7322c9 on claude/phase-b-baseline, run unchanged) runs today's engines on every in-scope
// file exactly as Phase B ran them on DEV-LIB's located files. Nothing here reads a finding: units are the scope list, not the bugs.
//
//   npx tsx scripts/scout/engines-universe.mts <project dir> <scope file> <contest id> <collector repo root> <out dir>
//
// Each unit's closure comes from foundry/2's project half (resolveClosure: layout, remappings, imports), at source-unit paths. Out:
//   <out>/closures/<unit id>/<path>   the closure files, byte for byte
//   <out>/records/<unit id>.json      {files: [{path, sha256}]}  (what collect.mts re-hashes)
//   <out>/universe.json               {units: [{id, role: "vulnerable", closure, main, main_sha256, remappings, files_manifest_sha256,
//                                      scope_functions: [], vulnerable_unit: null}]}
// `closure` is written relative to <collector repo root>, because collect.mts reads join(<its repo root>, unit.closure).
// `scope_functions` is empty: the Foundry stage runs no template (Phase B's Foundry anchors added no hint; hints.py ignores them).
// A file whose closure cannot be resolved is listed in universe.json `unresolved` with the reason, and E has no output for it.
import { createHash } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const W = new URL("../..", import.meta.url).pathname;
const P = await import(`${W}/apps/api/src/engine/reproduction/foundry2/project.ts`);
const [projDir, scopeF, contest, collectorRoot, out] = process.argv.slice(2) as [string, string, string, string, string];
if (!out) { console.error("usage: engines-universe.mts <project dir> <scope file> <contest> <collector repo root> <out dir>"); process.exit(2); }
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const KEEP = /\.sol$|(^|\/)(foundry\.toml|remappings\.txt|package\.json|hardhat\.config\.(js|ts|cjs|mjs)|truffle(-config)?\.(js|cjs|ts))$/;
const files: Array<{ path: string; content: Buffer }> = [];
(function walk(d: string) { for (const n of readdirSync(d)) { if (n === ".git") continue; const p = join(d, n); if (statSync(p).isDirectory()) walk(p); else { const r = relative(projDir, p).split("\\").join("/"); if (KEEP.test(r)) files.push({ path: r, content: readFileSync(p) }); } } })(projDir);
const byPath = new Map(files.map((f) => [f.path, f.content]));
const scope = readFileSync(scopeF, "utf8").split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
const units: any[] = []; const unresolved: any[] = [];
for (const s of scope) {
  const cl = P.resolveClosure(files, s);
  if (!cl.ok) { unresolved.push({ file: s, reason: `${cl.abstain.code}: ${cl.abstain.reason}`.slice(0, 300) }); continue; }
  const id = `${contest}__${s.replace(/[^A-Za-z0-9._-]/g, "_")}`;
  const recs = cl.units.map((u: any) => ({ path: u.unit, sha256: u.sha256 }));
  for (const u of cl.units) { const fp = join(out, "closures", id, u.unit); mkdirSync(dirname(fp), { recursive: true }); writeFileSync(fp, byPath.get(u.path)!); }
  const recF = join(out, "records", `${id}.json`); mkdirSync(dirname(recF), { recursive: true });
  writeFileSync(recF, JSON.stringify({ id, files: recs }, null, 1));
  const main = cl.units.find((u: any) => u.path === s)!.unit;
  units.push({ id, role: "vulnerable", closure: relative(collectorRoot, recF), main, main_sha256: sha(byPath.get(s)!), project_path: s,
    remappings: cl.remappings.map((r: any) => `${r.context ? `${r.context}:` : ""}${r.prefix}=${r.target}`), files: recs.length,
    files_manifest_sha256: sha(recs.map((f: any) => `${f.path}\t${f.sha256}\n`).sort().join("")), scope_functions: [], vulnerable_unit: null });
}
writeFileSync(join(out, "universe.json"), JSON.stringify({ schema: "agentsmith-scout-1-engine-universe/1", contest, units, unresolved }, null, 1));
console.log(JSON.stringify({ contest, units: units.length, unresolved: unresolved.length }));
