import { readFileSync } from "node:fs"; import { join } from "node:path"; import { homedir } from "node:os";
const W = process.argv[2]!; const [file, id] = process.argv.slice(3) as [string, string];
const { verifyToolsImage } = await import(`${W}/apps/api/src/engine/tools/tools-image.ts`); await import(`${W}/apps/api/src/engine/tools/tool-host/register.ts`);
const { runStage5 } = await import(`${W}/apps/api/src/engine/reproduction/candidates-stage5-run.ts`);
const image: any = verifyToolsImage(join(homedir(), ".cache", "agentsmith-tools", "image")); if (!image.ok) throw new Error("tools");
const r: any = await runStage5(id as never, { path: "contracts/T.sol", source: readFileSync(file, "utf8"), image });
console.log(JSON.stringify({ outcome: r.outcome, code: r.code, contracts: r.contracts.filter((c: any) => c.status === "measured").map((c: any) => ({ contract: c.contract, anchors: c.anchors })) }, null, 1).slice(0, 3000));
