import { readFileSync, writeFileSync } from "node:fs"; import { join } from "node:path"; import { homedir } from "node:os";
import { intake, libraryStore } from "./wt-s4/scripts/library/build.ts";
import { half } from "./wt-s4/scripts/brain-cycle/experiments.ts";
import { verifyToolsImage } from "./wt-s4/apps/api/src/engine/tools/tools-image.ts";
await import("./wt-s4/apps/api/src/engine/tools/tool-host/register.ts");
const { runStage6 } = await import("./wt-s4/apps/api/src/engine/reproduction/candidates-stage6-run.ts");
const only = process.argv[3]?.split(",") ?? null; const ids = (process.argv[4] ?? "T-ARITH@1c,T-RAND@2c").split(",");
const store = libraryStore(); const { entries } = intake(process.argv[2]!, store);
const image = verifyToolsImage(join(homedir(), ".cache", "agentsmith-tools", "image")); if (!image.ok) throw new Error("tools");
const out: unknown[] = [];
for (const e of entries.filter((e) => half(e.id) === "dev" && e.parts.vulnerable_code.status === "present" && (!only || only.some((o) => e.id.includes(o))))) {
  for (const [v, p] of [["vulnerable", e.parts.vulnerable_code], ["fixed", e.parts.fixed_code]] as const) {
    if (p.status !== "present" || !p.where?.endsWith(".sol")) continue;
    const src = readFileSync(join(store, p.where), "utf8");
    for (const id of ids) { const r = await runStage6(id as never, { path: `contracts/${e.id}.sol`, source: src, image }); out.push({ entry: e.id, class: e.class, version: v, ...r });
      console.log(`${e.id} ${v} [${e.class}] ${id}: ${r.outcome} ${r.code}`); }
  }
}
writeFileSync(process.argv[5] ?? "dev6.json", JSON.stringify(out, null, 1));
