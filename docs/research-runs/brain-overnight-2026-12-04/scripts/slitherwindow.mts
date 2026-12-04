// Re-run Slither on the verified image for run5 records produced during the tools-image incident window; keep both results, change nothing in run5.
import { readFileSync, writeFileSync } from "node:fs"; import { join } from "node:path"; import { homedir } from "node:os";
const [W, ixP, runP, winP, outP] = process.argv.slice(2) as [string, string, string, string, string];
const { verifyToolsImage } = await import(`${W}/apps/api/src/engine/tools/tools-image.ts`); await import(`${W}/apps/api/src/engine/tools/tool-host/register.ts`);
const C = await import(`${W}/scripts/brain-cycle/cells.ts`);
const image: any = verifyToolsImage(join(homedir(), ".cache", "agentsmith-tools", "image")); if (!image.ok) throw new Error("tools " + image.reason);
const ix = JSON.parse(readFileSync(ixP, "utf8")) as any[]; const run = JSON.parse(readFileSync(runP, "utf8")); const win = new Set(readFileSync(winP, "utf8").split("\n").map((s) => s.trim()).filter(Boolean));
const sl = C.slitherRawRunner(image); const out: any[] = []; let same = 0, diff = 0;
for (const x of ix.filter((x) => win.has(x.entry))) {
  const key = `${x.entry}/${x.target}`; const old = run[key]?.slither ?? null; const text = readFileSync(x.path, "utf8");
  let now: any; try { const r: any = await sl([{ path: `contracts/${x.entry}__${x.target}.sol`, content: Buffer.from(text, "utf8") }]);
    now = !r.ok ? { state: "abstained", reason: r.code } : { state: "ran", classes: [...new Set(r.detections.map((d: any) => d.bugClass).filter(Boolean))].sort(), detections: r.detections.length }; } catch (e) { now = { state: "failed", reason: String(e).slice(0, 120) }; }
  const o = old ? { state: old.state, classes: old.classes, detections: old.detections, reason: old.reason } : null; const n = { state: now.state, classes: now.classes, detections: now.detections, reason: now.reason };
  const eq = JSON.stringify(o) === JSON.stringify(n); eq ? same++ : diff++; out.push({ key, identical: eq, during_window: old, recheck: now });
}
writeFileSync(outP, JSON.stringify({ checked: out.length, identical: same, different: diff, records: out }, null, 1)); console.log({ checked: out.length, identical: same, different: diff });
