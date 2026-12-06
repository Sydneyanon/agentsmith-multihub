// RE-PRECISION collector: runs the INCUMBENT Structural and Slither engines (unchanged, through the frozen brain-cycle runners) over a
// universe index and stores compact raw output: every Structural finding and every Slither detection with its elements. Nothing here
// scores; the incumbent and the candidate are both computed later from this one raw file (scripts/re-precision/score.ts).
//
//   AGENTSMITH_TOOLS_ROOT=<image> npx tsx scripts/re-precision/collect.mts <universe.json> <out.json> [<shard k>/<n>]
//
// Universe rows: { id, path, sha256 }. Resumable: rows already in <out.json> are skipped. Offline; the image is verified first.
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path"; import { homedir } from "node:os"; import { createHash } from "node:crypto";
const W = new URL("../..", import.meta.url).pathname;
const [uniF, outF, shard] = process.argv.slice(2) as [string, string, string | undefined];
const { verifyToolsImage } = await import(`${W}/apps/api/src/engine/tools/tools-image.ts`); await import(`${W}/apps/api/src/engine/tools/tool-host/register.ts`);
const C = await import(`${W}/scripts/brain-cycle/cells.ts`);
const { parseSlitherJson } = await import(`${W}/apps/api/src/engine/tools/slither.ts`);
const image = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image"));
if (!image.ok) throw new Error("tools image not verified");
const slither = C.slitherRawRunner(image);
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const rows: Array<{ id: string; path: string; sha256: string }> = JSON.parse(readFileSync(uniF, "utf8"));
const [k, n] = shard ? shard.split("/").map(Number) as [number, number] : [0, 1];
const out: Record<string, unknown> = existsSync(outF) ? JSON.parse(readFileSync(outF, "utf8")) : {};
let i = -1;
for (const x of rows) {
  i++; if (i % n !== k || out[x.id]) continue;
  const buf = readFileSync(x.path); if (sha(buf) !== x.sha256) throw new Error(`${x.id}: sha256 differs from the universe index`);
  const text = buf.toString("utf8"); const path = `contracts/${x.id.replace(/[^A-Za-z0-9_.-]/g, "_")}.sol`;
  const rec: Record<string, any> = { id: x.id, sha256: x.sha256, path, t0: Date.now() };
  try { const s = C.structuralRaw(path, text);
    rec.structural = s.ok ? { state: "ran", classes: s.classes, findings: (JSON.parse(s.raw).findings as any[]).map((f) => ({ class: f.class, contract: f.contract, function: f.function, line: f.line, confidence: f.confidence, detail: f.detail, claim: f.claim })) } : { state: "abstained", reason: "crashed" };
  } catch (e) { rec.structural = { state: "failed", reason: String(e).slice(0, 160) }; }
  try { const r = await slither([{ path, content: buf }]);
    if (!r.ok) rec.slither = { state: "abstained", reason: r.code };
    else { const bad = r.compilations.filter((c: any) => c.outcome !== "compiled").map((c: any) => c.outcome);
      if (bad.length) rec.slither = { state: "abstained", reason: bad.join(",") };
      else { const p = parseSlitherJson(r.rawOutput);
        if (!("detections" in p)) rec.slither = { state: "abstained", reason: p.code };
        else rec.slither = { state: "ran", solc: r.compilations.map((c: any) => c.solc), raw_sha256: r.rawOutputSha256, classes: [...new Set(p.detections.map((d: any) => d.bugClass).filter(Boolean))].sort(),
          detections: p.detections.map((d: any) => ({ check: d.check, impact: d.impact, confidence: d.confidence, bugClass: d.bugClass,
            elements: d.elements.map((e: any) => ({ type: e.type, name: e.name, contract: e.contract, lines: e.lines.length ? [Math.min(...e.lines), Math.max(...e.lines)] : [], ...(e.role ? { role: e.role } : {}), ...(e.variable ? { variable: e.variable } : {}) })) })) };
      } } } catch (e) { rec.slither = { state: "failed", reason: String(e).slice(0, 160) }; }
  rec.seconds = Math.round((Date.now() - rec.t0) / 1000); delete rec.t0;
  out[x.id] = rec; writeFileSync(outF, JSON.stringify(out));
  console.log(`[re-precision] ${x.id} st=${rec.structural.state}:${(rec.structural.classes ?? []).join("+")} sl=${rec.slither.state}:${rec.slither.reason ?? rec.slither.detections.length} ${rec.seconds}s`);
}
