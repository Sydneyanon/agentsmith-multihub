// FOUNDRY-2 measurement: compile and reach rate of the frozen Foundry engine (v1) against the foundry/2 candidate, on NON-SEALED real
// multi-file projects already in the scratchpad. Engineering measurement only: no detection is graded, no source text is written.
//
//   AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image-fuzz npx tsx scripts/foundry2/measure.mts <scratchpad> <out.json>
//
// Corpus A, DEV-LIB (the Phase B universe, branch claude/phase-b-baseline d7322c9): 124 units, each the located file and its import
//   closure as DEV-LIB built it (<scratchpad>/devlib/work/closures/<id>/, every file re-hashed against closure.json). No config files.
// Corpus B, HUNTER-2 work dirs (<scratchpad>/h2/w/<id>/, read only): 30 Foundry-layout projects (foundry.toml, remappings.txt, lib/,
//   node_modules/); the target file is the one TASK.md names; test/ is left out (it holds a model-written test, not project code).
//
// Compile arms, one target contract per unit (Phase B's anchor contract when it has one, else the contract named like the file, else the
// last concrete contract the file declares):
//   v1-cycle    compileTarget({ files: [target] })  -- exactly what scripts/brain-cycle/foundry.ts reproduceVersion hands the runner
//   v1-context  compileTarget with every other file as CompileContext.dependencyFiles and the known remappings (as Phase B ran it)
//   v2          compileProject({ files: whole unit })  -- foundry/2, no remapping given: it infers them
//   v2-known    the same, given the unit's known remappings (what v1-context gets; a dependency manifest would supply them)
// Reach arms, the 47 Phase B Foundry anchors (engines-raw.json; contract, function, class): runTemplateReproduction (v1-cycle and
//   v1-context) against runProjectReproduction (v2, given the same known remappings as v1-context). "Reached" = forge ran the authored harness twice and the derivation ran.
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
const W = new URL("../..", import.meta.url).pathname;
const [S, outF] = process.argv.slice(2) as [string, string];
const { verifyToolsImage, toolsImageId } = await import(`${W}/apps/api/src/engine/tools/tools-image.ts`);
await import(`${W}/apps/api/src/engine/tools/tool-host/register.ts`);
const { compileTarget, runTemplateReproduction } = await import(`${W}/apps/api/src/engine/reproduction/run-template.ts`);
const { compileProject } = await import(`${W}/apps/api/src/engine/reproduction/foundry2/compile.ts`);
const { runProjectReproduction } = await import(`${W}/apps/api/src/engine/reproduction/foundry2/run.ts`);
const F = await import(`${W}/scripts/brain-cycle/foundry.ts`);
const image = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() ?? "");
if (!image.ok) throw new Error(`tools image not verified: ${image.reason}`);
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
type File = { path: string; content: Buffer };
type Unit = { corpus: "devlib" | "hunter2"; id: string; main: string; files: File[]; remappings: string[]; contract: string };

const PB = join(S, "wt-phaseb/eval/brief/PHASE-B");
const uni = JSON.parse(readFileSync(join(PB, "universe.json"), "utf8")) as { units: any[] };
const raw = JSON.parse(readFileSync(join(PB, "raw/engines-raw.json"), "utf8")) as Record<string, any>;

const strip = (s: string) => s.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/[^\n]*/g, " ");
function pickContract(main: File, prefer?: string): string {
  if (prefer) return prefer;
  const src = strip(main.content.toString("utf8"));
  const decl = [...src.matchAll(/\b(abstract\s+contract|contract|interface|library)\s+([A-Za-z_]\w*)/g)].map((m) => ({ kind: m[1]!.replace(/\s+/g, " "), name: m[2]! }));
  const base = main.path.split("/").pop()!.replace(/\.sol$/, "");
  return decl.find((d) => d.name === base)?.name ?? [...decl].reverse().find((d) => d.kind === "contract")?.name ?? decl[0]?.name ?? base;
}

function devlibUnits(): Unit[] {
  return uni.units.map((u) => {
    const cl = JSON.parse(readFileSync(join(S, "wt-phaseb", u.closure), "utf8")) as { files: Array<{ path: string; sha256: string }> };
    const files = cl.files.map((f) => { const content = readFileSync(join(S, "devlib/work/closures", u.id, f.path)); if (sha(content) !== f.sha256) throw new Error(`${u.id}: ${f.path} differs`); return { path: f.path, content }; });
    const anchor = (raw[u.id]?.foundry?.anchors ?? [])[0];
    return { corpus: "devlib" as const, id: u.id, main: u.main, files, remappings: u.remappings as string[], contract: pickContract(files.find((f) => f.path === u.main)!, anchor?.contract) };
  });
}
function hunterUnits(): Unit[] {
  const root = join(S, "h2/w"); const out: Unit[] = [];
  for (const id of readdirSync(root).sort()) {
    const dir = join(root, id); const task = readFileSync(join(dir, "TASK.md"), "utf8");
    const main = /The file to audit is\s+`([^`]+)`/.exec(task)?.[1]; if (!main) continue;
    const files: File[] = [];
    const walk = (d: string) => { for (const n of readdirSync(d).sort()) { const p = join(d, n); const r = relative(dir, p); if (r === "test" || r === "TASK.md" || r === "run-tests.sh") continue; const st = statSync(p);
      if (st.isDirectory()) walk(p); else if (/\.sol$|^remappings\.txt$|^foundry\.toml$/.test(r) || /(^|\/)(remappings\.txt|foundry\.toml)$/.test(r)) files.push({ path: r, content: readFileSync(p) }); } };
    walk(dir);
    const rm = existsSync(join(dir, "remappings.txt")) ? readFileSync(join(dir, "remappings.txt"), "utf8").split("\n").map((l) => l.trim()).filter(Boolean) : [];
    out.push({ corpus: "hunter2", id, main, files, remappings: rm, contract: pickContract(files.find((f) => f.path === main)!) });
  }
  return out;
}

const out: any = { schema: "agentsmith-foundry2-measure/1", data_kind: "dev (non-sealed: DEV-LIB closures and HUNTER-2 work dirs, pre-2023 audit contests)", tools_lock_sha256: image.lockSha256, tools_image_id: toolsImageId(image),
  started_at: new Date().toISOString(), compile: [] as any[], reach: [] as any[] };
const save = () => writeFileSync(outF, JSON.stringify(out, null, 1));
const v1Code = (r: any) => (r.ok ? null : r.failure.code === "compile_failed" ? "old_solidity_not_compiled" : r.failure.code);
const v1Detail = (r: any) => (r.ok ? null : String(r.failedAttempts?.[0]?.detail ?? r.failure.detail).slice(0, 200));

// optional: FOUNDRY2_ONLY=<substring of unit ids> limits the run; FOUNDRY2_NO_REACH=1 skips the reach arms (for debugging only)
const ONLY = process.env.FOUNDRY2_ONLY ?? "";
const units = [...devlibUnits(), ...hunterUnits()].filter((u) => !ONLY || u.id.includes(ONLY));
console.log(`[foundry2] ${units.length} units`);
for (const u of units) {
  const main = u.files.find((f) => f.path === u.main)!; const t0 = Date.now();
  const a = await compileTarget({ files: [main], path: u.main, contract: u.contract, image });
  const deps = u.files.filter((f) => f !== main && f.path.endsWith(".sol"));
  const b = await compileTarget({ files: [main], path: u.main, contract: u.contract, image, context: { dependencyFiles: deps, remappings: u.remappings } });
  const c = await compileProject({ files: u.files, path: u.main, contract: u.contract, image });
  const k = await compileProject({ files: u.files, path: u.main, contract: u.contract, image, remappings: u.remappings });
  const rec = { corpus: u.corpus, id: u.id, main: u.main, contract: u.contract, files: u.files.length,
    v1_cycle: { ok: a.ok, solc: a.ok ? a.solc : null, code: v1Code(a), detail: v1Detail(a) },
    v1_context: { ok: b.ok, solc: b.ok ? b.solc : null, code: v1Code(b), detail: v1Detail(b) },
    v2: { ok: c.ok, solc: c.ok ? c.solc : null, code: c.ok ? null : c.abstain.code, detail: c.ok ? null : c.abstain.reason.slice(0, 300), layout: c.project.layout?.kind ?? null, root: c.project.root ?? null,
      closure: c.project.closure?.length ?? null, remappings: (c.project.remappings ?? []).map((r: any) => `${r.prefix}=${r.target} (${r.origin})`), stack_retry: c.ok ? c.project.stack_retry : null, attempts: c.failedAttempts.length },
    v2_known: { ok: k.ok, solc: k.ok ? k.solc : null, code: k.ok ? null : k.abstain.code, detail: k.ok ? null : k.abstain.reason.slice(0, 300), stack_retry: k.ok ? k.project.stack_retry : null },
    seconds: Math.round((Date.now() - t0) / 100) / 10 };
  out.compile.push(rec); save();
  console.log(`[foundry2] compile ${u.corpus} ${u.id.slice(0, 60)} v1c=${rec.v1_cycle.ok ? "ok" : rec.v1_cycle.code} v1x=${rec.v1_context.ok ? "ok" : rec.v1_context.code} v2=${rec.v2.ok ? `ok ${rec.v2.solc}` : rec.v2.code} v2k=${rec.v2_known.ok ? "ok" : rec.v2_known.code} ${rec.seconds}s`);
}

// reach: the Phase B anchors
const devById = new Map(units.filter((u) => u.corpus === "devlib").map((u) => [u.id, u]));
for (const [id, r] of process.env.FOUNDRY2_NO_REACH ? [] : Object.entries(raw).filter(([k]) => devById.has(k))) {
  for (const an of r.foundry?.anchors ?? []) {
    const u = devById.get(id)!; const main = u.files.find((f) => f.path === u.main)!;
    const anchor = { file: u.main, contract: an.contract, function: an.function };
    const deps = u.files.filter((f) => f !== main);
    const p = await runTemplateReproduction({ files: [main], anchor, cls: an.cls, image, timeoutMs: F.FOUNDRY_CYCLE_TIMEOUT_MS });
    const q = await runTemplateReproduction({ files: [main], anchor, cls: an.cls, image, timeoutMs: F.FOUNDRY_CYCLE_TIMEOUT_MS, context: { dependencyFiles: deps, remappings: u.remappings } });
    const v = await runProjectReproduction({ files: u.files, anchor, cls: an.cls, image, timeoutMs: F.FOUNDRY_CYCLE_TIMEOUT_MS, remappings: u.remappings });
    const sum = (x: any) => ({ status: x.status, reached_forge: x.status === "derived", code: x.status === "abstained" ? x.abstention?.code : x.status === "tool_failed" ? x.failure?.code : x.derived?.code,
      outcome: x.derived?.outcome ?? null, template: x.author?.template ?? null, detail: x.status === "abstained" ? String(x.abstention?.reason ?? "").slice(0, 200) : x.status === "tool_failed" ? String(x.failure?.detail ?? "").slice(0, 200) : null });
    const rec = { id, contract: an.contract, function: an.function, cls: an.cls, phase_b: { verdict: an.verdict, code: an.code }, v1_cycle: sum(p), v1_context: sum(q), v2: sum(v) };
    out.reach.push(rec); save();
    console.log(`[foundry2] reach ${id.slice(0, 50)} ${an.contract}.${an.function} v1c=${rec.v1_cycle.code} v1x=${rec.v1_context.code} v2=${rec.v2.status}:${rec.v2.code}`);
  }
}
out.finished_at = new Date().toISOString(); save();
console.log("[foundry2] done");
