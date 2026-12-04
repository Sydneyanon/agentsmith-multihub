/**
 * Measurement of the CANDIDATE opt-in `constructorArgs: "synthesize"` (docs/apex-constructor-optin.md) on DEVELOPMENT data only.
 *
 * Input: the recovered-run index (docs/research-runs/brain-overnight-2026-12-04/recovered-run/flat-index.json) and its flattened sources.
 * Rows are split by the Stage 3 rule used in eval/loop/grade-selection.ts (`half`): first hex digit of sha256(entry) <= 7 is dev. Only dev
 * rows are opened; an unseen row's source path is never read. Each dev file runs twice through `computeApexShadow`, exactly as
 * `scripts/brain-cycle/apex.ts: apexRaw` runs it (path `contracts/x.sol`, APEX_CYCLE_LIMITS), once with the option absent (default) and
 * once with it on. Output: one JSON document on stdout (per-row outcomes and totals). Offline; writes nothing.
 *
 *   npx tsx scripts/apex-ctor-optin-dev.ts <flat-index.json> [shard] [shards]
 */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { computeApexShadow, type ShadowResult } from "../apps/api/src/apex/shadow.js";
import { APEX_CYCLE_LIMITS } from "./brain-cycle/apex.js";

/** identical to eval/loop/grade-selection.ts: half */
export const half = (entry: string): "dev" | "unseen" => (parseInt(createHash("sha256").update(entry).digest("hex")[0]!, 16) <= 7 ? "dev" : "unseen");
/** the reason normalisation of docs/research-runs/brain-overnight-2026-12-04/scripts/apexwhy.mts */
export const reasonKey = (r: unknown): string => String(r).replace(/0x[0-9a-f]+|\d+/gi, "N").replace(/@.*$/, "").slice(0, 140);

type Outcome = {
  state: "ran" | "abstained" | "failed"; error?: string;
  contracts: Array<{ contract: string; status: string; reason: string | null; path?: string; synthesized?: number; supplied?: number; proxy?: string }>;
  hypotheses: number; withheldBySynth: number;
};
function run(text: string, synth: boolean): Outcome {
  let r: ShadowResult;
  try { r = computeApexShadow({ sources: [{ path: "contracts/x.sol", text }], inScopePaths: ["contracts/x.sol"], limits: { ...APEX_CYCLE_LIMITS }, ...(synth ? { constructorArgs: "synthesize" as const } : {}) }); }
  catch (e) { return { state: "failed", error: (e as Error).message.slice(0, 120), contracts: [], hypotheses: 0, withheldBySynth: 0 }; }
  return {
    state: r.contracts.some((c) => c.status === "explored") ? "ran" : "abstained",
    contracts: r.contracts.map((c) => ({ contract: c.contract, status: c.status, reason: c.reason, ...(c.deployment ? { path: c.deployment.path, synthesized: c.deployment.arguments.filter((a) => a.source !== "supplied").length, supplied: c.deployment.arguments.filter((a) => a.source === "supplied").length, ...(c.deployment.proxy ? { proxy: c.deployment.proxy.implementation } : {}) } : {}) })),
    hypotheses: r.would_be_hypotheses.length, withheldBySynth: r.withheld.filter((w) => w.kinds.includes("synthesized-argument")).length,
  };
}

const [indexPath, shardArg, shardsArg] = process.argv.slice(2);
const shard = Number(shardArg ?? 0); const shards = Number(shardsArg ?? 1);
const index = JSON.parse(readFileSync(indexPath!, "utf8")) as Array<{ entry: string; target: string; path: string }>;
const dev = index.map((x, i) => ({ ...x, i })).filter((x) => half(x.entry) === "dev");
const rows: Array<{ i: number; entry: string; target: string; off: Outcome; on: Outcome }> = [];
for (const x of dev.filter((_x, k) => k % shards === shard)) {
  const text = readFileSync(x.path, "utf8");
  rows.push({ i: x.i, entry: x.entry, target: x.target, off: run(text, false), on: run(text, true) });
  process.stderr.write(`[${rows.length}] ${x.entry}\n`);
}
console.log(JSON.stringify({ indexRows: index.length, devRows: dev.length, shard, shards, rows }));
