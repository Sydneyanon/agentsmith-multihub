import { join } from "node:path"; import { homedir } from "node:os";
const { verifyToolsImage } = await import(`${process.argv[2]}/apps/api/src/engine/tools/tools-image.ts`);
const r: any = verifyToolsImage(join(homedir(), ".cache", "agentsmith-tools", "image")); console.log(JSON.stringify(r.ok ? { ok: true, lock: r.lockSha256 } : r).slice(0, 1500));
