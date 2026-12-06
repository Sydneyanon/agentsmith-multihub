// Five engines over recovered (flattened) contracts: Structural, Slither, Weirdness, APEX (frozen runners from the brain cycle) and
// Foundry (frozen templates on the static leads) + the Stage 5 candidates (measurement only). Offline; no chain; resumable.
import { readFileSync, writeFileSync, existsSync } from "node:fs"; import { join } from "node:path"; import { homedir } from "node:os"; import { createHash } from "node:crypto";
const W = process.argv[2]!; const idx = JSON.parse(readFileSync(process.argv[3]!, "utf8")); const outF = process.argv[4]!;
const { verifyToolsImage } = await import(`${W}/apps/api/src/engine/tools/tools-image.ts`); await import(`${W}/apps/api/src/engine/tools/tool-host/register.ts`);
const C = await import(`${W}/scripts/brain-cycle/cells.ts`); const A = await import(`${W}/scripts/brain-cycle/apex.ts`); const F = await import(`${W}/scripts/brain-cycle/foundry.ts`);
const { runStage5 } = await import(`${W}/apps/api/src/engine/reproduction/candidates-stage5-run.ts`);
const image = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image")); if (!image.ok) throw new Error("tools image not verified");
const slither = C.slitherRawRunner(image); const frun = F.foundryRunner(image); const fcache: Record<string, unknown> = {};
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const out: Record<string, unknown> = existsSync(outF) ? JSON.parse(readFileSync(outF, "utf8")) : {};
const only = process.argv[5] ? new Set(process.argv[5].split(",")) : null;
for (const x of idx) {
  if (x.error || out[`${x.entry}/${x.target}`] || (only && !only.has(x.entry))) continue;
  const text = readFileSync(x.path, "utf8"); const path = `contracts/${x.entry}__${x.target}.sol`; const im = C.manifestOf([{ path, sha256: sha(text) }]);
  const rec: Record<string, any> = { entry: x.entry, target: x.target, role: x.role, contract: x.contract, compiler: x.compiler, sha256: x.sha256, t0: Date.now() };
  try { const s = C.structuralRaw(path, text); rec.structural = s.ok ? { state: "ran", classes: s.classes } : { state: "abstained", reason: "crashed" }; var sRaw = s.ok ? s.raw : null; } catch (e) { rec.structural = { state: "failed", reason: String(e).slice(0, 120) }; var sRaw = null; }
  let slRaw: string | null = null;
  try { const r = await slither([{ path, content: Buffer.from(text, "utf8") }]);
    if (!r.ok) rec.slither = { state: "abstained", reason: r.code };
    else { const bad = r.compilations.filter((c: any) => c.outcome !== "compiled").map((c: any) => c.outcome);
      rec.slither = bad.length ? { state: "abstained", reason: bad.join(",") } : { state: "ran", classes: [...new Set(r.detections.map((d: any) => d.bugClass).filter(Boolean))].sort(), detections: r.detections.length, solc: r.compilations.map((c: any) => c.solc) };
      if (!bad.length) slRaw = r.rawOutput; } } catch (e) { rec.slither = { state: "failed", reason: String(e).slice(0, 120) }; }
  try { const w = C.weirdnessRaw(path, text, im); rec.weirdness = w.state === "ran" ? { state: "ran", questions: w.questions.length, rules: [...new Set(w.questions.map((q: any) => q.rule))].sort() } : { state: w.state, reason: w.code }; } catch (e) { rec.weirdness = { state: "failed", reason: String(e).slice(0, 120) }; }
  let viol: any[] = [];
  try { const a = A.apexRaw(path, text); if (a.state === "failed") rec.apex = { state: "abstained", reason: a.code }; else { viol = a.summary.violations; rec.apex = { state: a.state, reason: a.code, violations: viol.length, detail: A.apexDetail(a.summary).slice(0, 200) }; } } catch (e) { rec.apex = { state: "failed", reason: String(e).slice(0, 120) }; }
  try { const leads = [...F.structuralLeads(sRaw), ...F.slitherLeads(slRaw), ...F.apexLeads(viol)];
    const fr = await F.reproduceVersion({ path, text, inputManifest: im, own: leads, twin: [], run: frun, lockSha256: image.lockSha256, cache: fcache as any, onFresh: () => {} });
    const c = F.foundryCellOf(fr); rec.foundry = { state: c.state, outcome: c.outcome, reason: c.code, detail: c.detail, leads: leads.length };
  } catch (e) { rec.foundry = { state: "failed", reason: String(e).slice(0, 120) }; }
  rec.stage5 = {};
  for (const id of ["T-REENT@1c", "T-TXORIGIN@1c", "T-RAND@1c", "T-DELEGATE@1c"]) {
    try { const r = await runStage5(id as never, { path, source: text, image }); rec.stage5[id] = { outcome: r.outcome, code: r.code }; } catch (e) { rec.stage5[id] = { outcome: "failed", code: String(e).slice(0, 80) }; } }
  rec.seconds = Math.round((Date.now() - rec.t0) / 1000); delete rec.t0;
  out[`${x.entry}/${x.target}`] = rec; writeFileSync(outF, JSON.stringify(out, null, 1));
  console.log(`${x.entry} ${x.contract} st=${rec.structural.state}:${(rec.structural.classes ?? []).join("+")} sl=${rec.slither.state}:${rec.slither.reason ?? (rec.slither.classes ?? []).join("+")} w=${rec.weirdness.questions ?? rec.weirdness.state} apex=${rec.apex.state}:${rec.apex.violations ?? rec.apex.reason} f=${rec.foundry.state}:${rec.foundry.outcome ?? rec.foundry.reason} s5=${Object.values(rec.stage5).map((v: any) => v.outcome[0]).join("")} ${rec.seconds}s`);
}
