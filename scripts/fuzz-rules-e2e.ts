/**
 * RULES-1 end-to-end check on the synthetic fixture pairs (apps/api/src/engine/fuzz-rules/fixtures/fixtures.json): every rule must
 * BREAK on its vulnerable contract and HOLD on its fixed one, for each tool. Each fixture runs as its own one-file project, through
 * the same runner as scripts/fuzz-rules.ts (verified image, C4 sandbox, no network).
 *
 *   npx tsx scripts/fuzz-rules-e2e.ts [--rules R01,R02] [--tools medusa,echidna] [--out eval/brief/RULES-1/e2e-1.json]
 *
 * Exit 0 only when every run gives the expected verdict.
 */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CATALOGUE_VERSION } from "../apps/api/src/engine/fuzz-rules/catalogue.js";
import { DEFAULT_CAMPAIGN, runRules, type FuzzTool, type RunRow } from "../apps/api/src/engine/fuzz-rules/run.js";
import "../apps/api/src/engine/tools/tool-host/register.js";

type Side = { file: string; contract: string };
export type FixturePair = { rule: string; vulnerable: Side; fixed: Side };
const HERE = dirname(fileURLToPath(import.meta.url));
export const FIXTURE_DIR = join(HERE, "..", "apps", "api", "src", "engine", "fuzz-rules", "fixtures");
export const loadPairs = (): FixturePair[] => JSON.parse(readFileSync(join(FIXTURE_DIR, "fixtures.json"), "utf8")).pairs;

export async function runPairs(o: { rules?: string[] | undefined; tools?: FuzzTool[] | undefined; log?: (s: string) => void }) {
  const pairs = loadPairs().filter((p) => !o.rules || o.rules.includes(p.rule));
  const rows: Array<{ rule: string; side: "vulnerable" | "fixed"; contract: string; expected: "broken" | "held"; ok: boolean; applicable: boolean; run: RunRow | null }> = [];
  let lock: string | null = null; let imageId: string | null = null;
  for (const p of pairs) {
    for (const side of ["vulnerable", "fixed"] as const) {
      const fx = p[side]; const dir = mkdtempSync(join(tmpdir(), "fuzz-rules-fx-"));
      try {
        mkdirSync(dir, { recursive: true }); cpSync(join(FIXTURE_DIR, fx.file), join(dir, fx.file));
        const res = await runRules({ projectDir: dir, contract: fx.contract, rules: [p.rule], tools: o.tools, log: o.log });
        lock = res.tools_lock_sha256; imageId = res.tools_image_id;
        const sel = res.selection.find((s) => s.rule === p.rule)!;
        const expected = side === "vulnerable" ? "broken" : "held";
        if (!sel.applicable) rows.push({ rule: p.rule, side, contract: fx.contract, expected, ok: false, applicable: false, run: null });
        for (const r of res.runs) rows.push({ rule: p.rule, side, contract: fx.contract, expected, ok: r.verdict === expected, applicable: true, run: r });
      } finally { rmSync(dir, { recursive: true, force: true }); }
    }
  }
  return { schema: "agentsmith-fuzz-rules-e2e/1", data_kind: "synthetic", catalogue_version: CATALOGUE_VERSION, tools_lock_sha256: lock, tools_image_id: imageId,
    campaign: DEFAULT_CAMPAIGN, all_ok: rows.length > 0 && rows.every((r) => r.ok), rows };
}

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const t0 = Date.now();
  const doc = await runPairs({ rules: arg("--rules")?.split(","), tools: arg("--tools")?.split(",") as FuzzTool[] | undefined });
  const out = arg("--out"); if (out) writeFileSync(out, JSON.stringify({ ...doc, wall_ms: Date.now() - t0 }, null, 1) + "\n");
  for (const r of doc.rows) console.log([r.rule, r.side.padEnd(10), r.contract.padEnd(22), (r.run?.tool ?? "-").padEnd(7), `expected ${r.expected}`.padEnd(15), `got ${r.run?.verdict ?? "not applicable"}`.padEnd(14), r.ok ? "OK" : "MISMATCH", `${r.run?.duration_ms ?? 0} ms`, r.run?.error ?? ""].join("  "));
  console.log(`all_ok ${doc.all_ok}; ${doc.rows.filter((r) => r.ok).length}/${doc.rows.length} runs as expected; wall ${Math.round((Date.now() - t0) / 1000)} s`);
  process.exitCode = doc.all_ok ? 0 : 1;
}
