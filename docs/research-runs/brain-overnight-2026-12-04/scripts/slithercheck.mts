// Re-run Slither for every graded inventory version on the verified image and compare with the graded run's cached raw output.
import { readFileSync, writeFileSync } from "node:fs"; import { join } from "node:path"; import { homedir } from "node:os"; import { createHash } from "node:crypto";
const W = process.argv[2]!; const store = join(homedir(), ".cache/agentsmith-library");
const { verifyToolsImage, readToolsLock } = await import(`${W}/apps/api/src/engine/tools/tools-image.ts`); await import(`${W}/apps/api/src/engine/tools/tool-host/register.ts`);
const C = await import(`${W}/scripts/brain-cycle/cells.ts`);
const image: any = verifyToolsImage(join(homedir(), ".cache", "agentsmith-tools", "image")); if (!image.ok) throw new Error("tools " + image.reason);
const sha = (s: string) => createHash("sha256").update(s).digest("hex"); const lock = readToolsLock().sha256;
const cache = JSON.parse(readFileSync(join(store, "raw-cache-s5.json"), "utf8")); const inv = JSON.parse(readFileSync(process.argv[3]!, "utf8")).versions as any[];
const run = C.slitherRawRunner(image); let same = 0, diff = 0, missing = 0; const diffs: any[] = [];
for (const v of inv) {
  const text = readFileSync(join(store, v.store), "utf8"); const k = `${lock}:slither:${sha(text)}`; const old = cache[k];
  if (!old) { missing++; continue; }
  const now: any = await run([{ path: `contracts/${v.id}.sol`, content: Buffer.from(text, "utf8") }]);
  const a = JSON.stringify(old.ok ? { ok: true, raw: old.rawOutputSha256, det: old.detections, comp: old.compilations } : old);
  const b = JSON.stringify(now.ok ? { ok: true, raw: now.rawOutputSha256, det: now.detections, comp: now.compilations } : { ok: now.ok, code: now.code, tools: now.tools });
  if (a === b) same++; else { diff++; diffs.push({ id: v.id, old: a.slice(0, 200), now: b.slice(0, 200) }); }
}
const out = { checked: same + diff, identical: same, different: diff, not_in_cache: missing, diffs };
writeFileSync(process.argv[4]!, JSON.stringify(out, null, 1)); console.log(JSON.stringify({ ...out, diffs: diffs.slice(0, 5) }, null, 1));
