// PHASE-B collector: runs the EXISTING engines, unchanged, on every unit of eval/brief/PHASE-B/universe.json and stores compact raw
// output (locations, classes, verdicts; no source text). Nothing here scores (scripts/phase-b/score.py does).
//
//   AGENTSMITH_TOOLS_ROOT=<image> npx tsx scripts/phase-b/collect.mts <universe.json> <closures-root> <out.json> [<shard k>/<n>]
//
// Each unit is one compile input: the located file (`main`) and its whole import closure at its build paths, under
// <closures-root>/<unit id>/. The engines get the closure the way the product's analysis steps get a snapshot with its dependencies:
//   Structural  computeStructuralAnalysis(closure)                       (analysis/solidity/pipeline.ts; findings kept for `main` only)
//   Challenge   computeChallenge(closure, Structural's `main` findings)   (the challenge_leads stage, in-process; model input null)
//   Slither     runSlither({ files: [main], dependencyFiles, remappings, image })  (engine/tools/slither.ts, C3/C4 mode, sandbox, offline)
//   Weirdness   weirdnessQuestions on buildProtocolModel/buildSharedModel of the closure (questions kept for `main` only)
//   APEX        computeApexShadow({ sources: closure, inScopePaths: [main] }) with the cycle limits (scripts/brain-cycle/apex.ts)
//   Foundry     reproduceVersion (scripts/brain-cycle/foundry.ts, unchanged) on the Structural, Slither and APEX leads, through
//               runTemplateReproduction with the closure as CompileContext; only anchors whose function is in the unit's
//               `scope_functions` run (no other anchor can change a location-checked number). A fixed twin also re-runs its
//               vulnerable unit's anchors (the cycle's twin rule).
// Shards split by group (a vulnerable unit and its fixed twins stay together). Resumable: units already in <out.json> are skipped.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
const W = new URL("../..", import.meta.url).pathname;
const [uniF, root, outF, shard] = process.argv.slice(2) as [string, string, string, string | undefined];
const { verifyToolsImage } = await import(`${W}/apps/api/src/engine/tools/tools-image.ts`);
await import(`${W}/apps/api/src/engine/tools/tool-host/register.ts`);
const { computeStructuralAnalysis, computeChallenge } = await import(`${W}/apps/api/src/analysis/solidity/pipeline.ts`);
const { buildProtocolModel } = await import(`${W}/apps/api/src/analysis/solidity/protocol-model.ts`);
const { buildSharedModel } = await import(`${W}/apps/api/src/analysis/solidity/shared-model.ts`);
const { weirdnessQuestions } = await import(`${W}/apps/api/src/engine/weirdness/rules.ts`);
const { runSlither } = await import(`${W}/apps/api/src/engine/tools/slither.ts`);
const { computeApexShadow } = await import(`${W}/apps/api/src/apex/shadow.ts`);
const { runTemplateReproduction } = await import(`${W}/apps/api/src/engine/reproduction/run-template.ts`);
const A = await import(`${W}/scripts/brain-cycle/apex.ts`);
const F = await import(`${W}/scripts/brain-cycle/foundry.ts`);
const { SLITHER_TIME_CAP_MS } = await import(`${W}/scripts/brain-cycle/engines.ts`);

const image = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() ?? "");
if (!image.ok) throw new Error("tools image not verified");
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const walk = (u: any) => { const rec = JSON.parse(readFileSync(join(W, u.closure), "utf8")) as { files: Array<{ path: string; sha256: string }> };
  return rec.files.map((f) => { const buf = readFileSync(join(root, u.id, f.path)); if (sha(buf) !== f.sha256) throw new Error(`${u.id}: ${f.path} sha256 differs`); return { path: f.path, buf }; }); };

const uni = JSON.parse(readFileSync(uniF, "utf8")) as { units: any[] };
const byId = new Map(uni.units.map((u) => [u.id, u]));
const groups = uni.units.filter((u) => u.role === "vulnerable").map((v) => [v, ...uni.units.filter((t) => t.role === "fixed" && t.vulnerable_unit === v.id)]);
const [k, n] = shard ? (shard.split("/").map(Number) as [number, number]) : [0, 1];
const out: Record<string, any> = existsSync(outF) ? JSON.parse(readFileSync(outF, "utf8")) : {};
const ownLeads = new Map<string, any[]>(); // vulnerable unit id -> its own leads (for the twins' re-run)

const errText = (e: unknown) => String((e as Error)?.message ?? e).slice(0, 200);
async function runUnit(u: any): Promise<any> {
  const files = walk(u); const main = files.find((f) => f.path === u.main)!;
  const sources = files.map((f) => ({ path: f.path, text: f.buf.toString("utf8") }));
  const rec: any = { id: u.id, role: u.role, main: u.main, main_sha256: u.main_sha256, files_manifest_sha256: u.files_manifest_sha256 };
  const t0 = Date.now(); const lap = (k: string, t: number) => { (rec.seconds ??= {})[k] = Math.round((Date.now() - t) / 100) / 10; };
  // Structural + Challenge
  let st: any[] = []; let t = Date.now();
  try { const r = computeStructuralAnalysis(sources); st = r.findings.filter((f: any) => f.file === u.main);
    rec.structural = { state: "ran", findings_all_files: r.findings.length, findings: st.map((f: any) => ({ class: f.class, contract: f.contract, function: f.function, file: f.file, line: f.line, confidence: f.confidence })) };
  } catch (e) { rec.structural = { state: "failed", reason: errText(e) }; }
  lap("structural", t); t = Date.now();
  try { const planned = computeChallenge(sources, st.map((f: any, i: number) => ({ id: `h${i}`, finding: f, spanIds: [`s${i}`] })), null);
    rec.challenge = { state: "ran", evaluations: planned.map((p: any) => ({ finding: Number(p.hypothesisId.slice(1)), evaluator: p.evaluatorId, outcome: p.outcome })) };
  } catch (e) { rec.challenge = { state: "failed", reason: errText(e) }; }
  lap("challenge", t); t = Date.now();
  // Slither
  let slitherRaw: string | null = null;
  try { const r: any = await runSlither({ files: [{ path: main.path, content: main.buf }], dependencyFiles: files.filter((f) => f !== main).map((f) => ({ path: f.path, content: f.buf })),
      remappings: u.remappings, image, slitherBin: image.slitherBin, solcBin: "", timeoutMs: SLITHER_TIME_CAP_MS });
    if (!r.ok) rec.slither = { state: "abstained", reason: r.failure.code, detail: String(r.failure.detail ?? "").slice(0, 300) };
    else { const comp = (r.compilations ?? []).map((c: any) => ({ path: c.path, solc: c.solc, outcome: c.outcome, detail: c.detail ? String(c.detail).slice(0, 300) : undefined }));
      const bad = comp.filter((c: any) => c.outcome !== "compiled");
      if (bad.length) rec.slither = { state: "abstained", reason: bad.map((c: any) => c.outcome).join(","), compilations: comp };
      else { slitherRaw = r.rawOutput; rec.slither = { state: "ran", compilations: comp, raw_sha256: r.rawOutputSha256,
        detections: r.detections.map((d: any) => ({ check: d.check, impact: d.impact, confidence: d.confidence, bugClass: d.bugClass,
          elements: d.elements.map((e: any) => ({ type: e.type, name: e.name, contract: e.contract, file: e.file, lines: e.lines.length ? [Math.min(...e.lines), Math.max(...e.lines)] : [] })) })) }; }
    }
  } catch (e) { rec.slither = { state: "failed", reason: errText(e) }; }
  lap("slither", t); t = Date.now();
  // Weirdness
  try { const pm = buildProtocolModel(sources);
    const sm = buildSharedModel(sources, pm, { snapshot: { repository: "agentsmith-library", commit_sha: "0".repeat(40), manifest_sha256: u.files_manifest_sha256 }, dependencies: null });
    const r = weirdnessQuestions({ sources, shared: sm.doc, sharedSha256: sm.sha256, base: pm.model });
    rec.weirdness = { state: "ran", questions: r.questions.filter((q: any) => q.file === u.main).map((q: any) => ({ rule: q.rule, class: q.class, contract: q.contract, function: q.function, file: q.file, line: q.line, mechanism_lines: q.mechanism_lines, challenge_as: q.challenge_as, strength: q.strength })) };
  } catch (e) { rec.weirdness = { state: "failed", reason: errText(e) }; }
  lap("weirdness", t); t = Date.now();
  // APEX
  let violations: any[] = [];
  try { const r = computeApexShadow({ sources, inScopePaths: [u.main], limits: { ...A.APEX_CYCLE_LIMITS } }); const s = A.summariseShadow(A.stableShadow(r)); violations = s.violations;
    rec.apex = { state: s.explored > 0 ? "ran" : "abstained", code: s.explored > 0 ? null : r.contracts.length === 0 ? "no_deployable_contract" : [...new Set(r.contracts.map((c: any) => c.status))].sort().join(","),
      explored: s.explored, deployable: s.deployable, abstentions_by_feature: s.abstentions_by_feature, violations: s.violations.map((v: any) => ({ contract: v.contract, function: v.function, candidate: v.candidate, family: v.family, fully_modelled: v.fully_modelled })) };
  } catch (e) { rec.apex = { state: "failed", reason: errText(e) }; }
  lap("apex", t); t = Date.now();
  // Foundry
  try {
    const stRaw = JSON.stringify({ findings: st });
    const scope = new Set<string>(u.scope_functions);
    const own = [...F.structuralLeads(stRaw), ...F.slitherLeads(slitherRaw), ...F.apexLeads(violations)];
    if (u.role === "vulnerable") ownLeads.set(u.id, own);
    const inScope = own.filter((l: any) => scope.has(l.function));
    const twin = u.role === "fixed" ? F.anchorsOf((ownLeads.get(u.vulnerable_unit) ?? []).filter((l: any) => scope.has(l.function))).anchors : [];
    const context = { dependencyFiles: files.filter((f) => f !== main).map((f) => ({ path: f.path, content: f.buf })), remappings: u.remappings };
    const run = (input: any) => runTemplateReproduction({ ...input, image, timeoutMs: F.FOUNDRY_CYCLE_TIMEOUT_MS, context });
    const r = await F.reproduceVersion({ path: u.main, text: main.buf.toString("utf8"), inputManifest: u.files_manifest_sha256, own: inScope, twin, run, lockSha256: image.lockSha256, cache: {}, onFresh: () => {} });
    const cell = F.foundryCellOf(r);
    rec.foundry = { state: cell.state, outcome: cell.outcome, code: cell.code, leads_total: own.length, leads_in_scope: inScope.length, unrunnable: r.unrunnable.length,
      anchors: r.leads.map((l: any) => ({ contract: l.anchor.contract, function: l.anchor.function, cls: l.anchor.cls, sources: l.sources, origin: l.origin, verdict: l.verdict, code: l.code, template: l.template })) };
  } catch (e) { rec.foundry = { state: "failed", reason: errText(e) }; }
  lap("foundry", t); rec.seconds.total = Math.round((Date.now() - t0) / 100) / 10;
  return rec;
}

let gi = -1;
for (const g of groups) {
  gi++; if (gi % n !== k) continue;
  for (const u of g) {
    if (out[u.id]) { if (u.role === "vulnerable" && !ownLeads.has(u.id)) { /* recompute the twin anchors only when a twin still needs them */ if (g.slice(1).some((t: any) => !out[t.id])) { delete out[u.id]; } else continue; } else continue; }
    const rec = await runUnit(byId.get(u.id));
    out[u.id] = rec; writeFileSync(outF, JSON.stringify(out));
    const s = (x: any) => x?.state === "ran" ? "ran" : `${x?.state}:${x?.reason ?? x?.code ?? ""}`.slice(0, 40);
    console.log(`[phase-b] ${u.id} st=${s(rec.structural)}(${rec.structural.findings?.length ?? "-"}) sl=${s(rec.slither)}(${rec.slither.detections?.length ?? "-"}) we=${s(rec.weirdness)} ap=${s(rec.apex)} fo=${rec.foundry.state}:${rec.foundry.anchors?.length ?? "-"} ${rec.seconds.total}s`);
  }
}
console.log(`[phase-b] shard ${k}/${n} done`);
