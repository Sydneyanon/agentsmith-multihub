import { readFileSync, writeFileSync } from "node:fs"; import { join } from "node:path"; import { homedir } from "node:os";
const W = process.argv[2]!; const [entry, id, contract] = process.argv.slice(3) as [string, string, string];
const { verifyToolsImage } = await import(`${W}/apps/api/src/engine/tools/tools-image.ts`); await import(`${W}/apps/api/src/engine/tools/tool-host/register.ts`);
const { compileTarget } = await import(`${W}/apps/api/src/engine/reproduction/run-template.ts`);
const { authorStage6 } = await import(`${W}/apps/api/src/engine/reproduction/candidates-stage6.ts`);
const { runForgeTest } = await import(`${W}/apps/api/src/engine/tools/foundry.ts`);
const image: any = verifyToolsImage(join(homedir(), ".cache", "agentsmith-tools", "image")); if (!image.ok) throw new Error("tools");
const src = readFileSync(join(homedir(), ".cache/agentsmith-library/entries", entry, "vulnerable.sol"), "utf8"); const path = `contracts/${entry}.sol`;
const comp: any = await compileTarget({ files: [{ path, content: Buffer.from(src) }], path, contract, image });
if (!comp.ok) { console.log("compile", comp.failure); process.exit(0); }
const a: any = authorStage6(id as never, { file: path, contract, abi: comp.abi, bytecode: comp.bytecode, compiler: comp.solc });
if (!a.ok) { console.log("abstain", a.reason); process.exit(0); }
writeFileSync(`../overnight/dbg6-${entry}.t.sol`, a.content);
const r: any = await runForgeTest({ files: [], test: { files: [{ path: "test/S6.t.sol", content: Buffer.from(a.content) }], matchTest: "test_" }, forgeBin: "", solcBin: "", image, timeoutMs: 600000 });
console.log(r.ok ? r.results.map((x: any) => `${x.passed ? "PASS" : "FAIL"} ${x.test.split("::")[1]} ${x.reason ?? ""}`).join("\n") : r.failure);
