import { readFileSync } from "node:fs"; import { join } from "node:path"; import { homedir } from "node:os";
const W = process.argv[2]!;
const { verifyToolsImage } = await import(`${W}/apps/api/src/engine/tools/tools-image.ts`); await import(`${W}/apps/api/src/engine/tools/tool-host/register.ts`);
const C = await import(`${W}/scripts/brain-cycle/cells.ts`);
const image = verifyToolsImage(join(homedir(), ".cache", "agentsmith-tools", "image")); if (!image.ok) throw new Error("tools");
const run = C.slitherRawRunner(image); const out: unknown[] = [];
for (const e of process.argv[3]!.split(",")) {
  const text = readFileSync(join(homedir(), ".cache/agentsmith-library/entries", e, "vulnerable.sol"), "utf8");
  const r = await run([{ path: `contracts/${e}_vulnerable.sol`, content: Buffer.from(text, "utf8") }]);
  const row = r.ok ? { entry: e, ok: true, compilations: r.compilations.map((c: any) => ({ outcome: c.outcome, solc: c.solc ?? c.version, detail: String(c.detail ?? c.reason ?? "").slice(0, 300) })) } : { entry: e, ok: false, code: r.code, detail: String(r.detail ?? "").slice(0, 300) };
  out.push(row); console.log(JSON.stringify(row));
}
