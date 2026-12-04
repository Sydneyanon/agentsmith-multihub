import { readFileSync } from "node:fs"; import { join } from "node:path"; import { homedir } from "node:os";
const W = process.argv[2]!;
const { verifyToolsImage } = await import(`${W}/apps/api/src/engine/tools/tools-image.ts`); await import(`${W}/apps/api/src/engine/tools/tool-host/register.ts`);
const { runSlither } = await import(`${W}/apps/api/src/engine/tools/slither.ts`);
const image = verifyToolsImage(join(homedir(), ".cache", "agentsmith-tools", "image")); if (!image.ok) throw new Error("tools");
for (const e of process.argv[3]!.split(",")) {
  const text = readFileSync(join(homedir(), ".cache/agentsmith-library/entries", e, "vulnerable.sol"), "utf8");
  const r: any = await runSlither({ files: [{ path: `contracts/${e}_vulnerable.sol`, content: Buffer.from(text, "utf8") }], image, slitherBin: image.slitherBin, solcBin: "", timeoutMs: 300000 });
  console.log(JSON.stringify({ entry: e, ok: r.ok, failure: r.ok ? null : { code: r.failure.code, detail: String(r.failure.detail).slice(0, 500) }, compilations: r.compilations }).slice(0, 900));
}
