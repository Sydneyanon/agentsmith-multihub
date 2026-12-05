/**
 * Q-018 (CLAUDE-BRIEF, Phase 2 toolchain): Slither coverage of a tools image. Runs ONLY Slither, through the same runSlither path as the
 * calibration runner (verified image, sandbox, per-file solc from the pragma, lower pinned solc retried on a compile error), on:
 *   - every SmartBugs-curated Library version with Solidity source (library/records/entries.json + the Library store), and
 *   - the recovered DeFiHackLabs contracts (a flat index: [{ entry, target, path, compiler }], the overnight run's flat-index.json).
 * Each file that is not analysed gets one recorded reason: no_pragma, no_pinned_solc (with the pragma), compiler_error (the first
 * "Error" line of the solc it was given, run in the sandbox) or slither_crashed (Slither itself failed after solc compiled the file).
 *
 *   npx tsx scripts/calibration/slither-coverage.ts --recovered <flat-index.json> --out <file.json> [--entries ...] [--store ...] [--limit n]
 *
 * Measurement only: no engine code changes, nothing is downloaded, and the image is used read-only.
 */
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { selectSolc } from "../../apps/api/src/engine/tools/solc-select.js";

export type Reason = "no_pragma" | "pragma_unparsed" | "no_pinned_solc" | "compiler_error" | "slither_crashed" | "timeout" | "other";
export interface CoverageRow { set: "smartbugs" | "recovered"; id: string; sha256: string; pragmas: string[]; analysed: boolean; solc: string | null; reason: Reason | null; detail: string | null }

/** Pure: analysed count, total and failure reasons per set. */
export function summarise(rows: readonly CoverageRow[]) {
  const out: Record<string, { files: number; analysed: number; not_analysed: number; failure_rate: number; by_reason: Record<string, number>; by_solc: Record<string, number> }> = {};
  for (const r of rows) {
    const s = (out[r.set] ??= { files: 0, analysed: 0, not_analysed: 0, failure_rate: 0, by_reason: {}, by_solc: {} });
    s.files++;
    if (r.analysed) { s.analysed++; s.by_solc[r.solc ?? "?"] = (s.by_solc[r.solc ?? "?"] ?? 0) + 1; } else { s.not_analysed++; s.by_reason[r.reason ?? "other"] = (s.by_reason[r.reason ?? "other"] ?? 0) + 1; }
  }
  for (const s of Object.values(out)) s.failure_rate = s.files ? Math.round((1000 * s.not_analysed) / s.files) / 1000 : 0;
  return out;
}

/** Pure: the reason for a file that was not analysed, from the solc selection and the per-file compilation outcome. */
export function reasonOf(sel: ReturnType<typeof selectSolc>, failure: { code: string; detail?: string }): Reason {
  if (!sel.ok) return sel.code;
  if (failure.code === "timeout") return "timeout";
  if (/: tool_failed\b/.test(failure.detail ?? "")) return "slither_crashed";
  if (failure.code === "compile_failed") return "compiler_error";
  return "other";
}

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

async function main(): Promise<void> {
  const repo = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
  const out = arg("--out"); const recovered = arg("--recovered"); if (!out || !recovered) throw new Error("--out <file> and --recovered <flat-index.json> are required");
  const entriesPath = arg("--entries") ?? join(repo, "library/records/entries.json");
  const store = arg("--store") ?? (process.env.AGENTSMITH_LIBRARY_DIR?.trim() || join(homedir(), ".cache", "agentsmith-library"));
  const limit = Number(arg("--limit") ?? Infinity);
  const { verifyToolsImage, readToolsLock, toolsImageId } = await import("../../apps/api/src/engine/tools/tools-image.js");
  const image = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image"));
  if (!image.ok) throw new Error(`tools image not verified: ${image.reason}`);
  await import("../../apps/api/src/engine/tools/tool-host/register.js");
  const { runSlither } = await import("../../apps/api/src/engine/tools/slither.js");
  const { runFixed } = await import("../../apps/api/src/engine/tools/run-tool.js");
  const { SLITHER_TIME_CAP_MS } = await import("../brain-cycle/engines.js");
  const pinned = [...image.solc.keys()]; const startedAt = new Date().toISOString();

  type Item = { set: CoverageRow["set"]; id: string; path: string; text: string };
  const items: Item[] = [];
  const ej = JSON.parse(readFileSync(entriesPath, "utf8")) as { entries: Array<{ id: string; source: string; parts: Record<"vulnerable_code" | "fixed_code", { status: string; where: string | null }> }> };
  for (const e of ej.entries.filter((x) => x.source === "smartbugs-curated"))
    for (const [v, p] of [["vulnerable", e.parts.vulnerable_code], ["fixed", e.parts.fixed_code]] as const)
      if (p.status === "present" && p.where?.endsWith(".sol")) items.push({ set: "smartbugs", id: `${e.id}|${v}`, path: `contracts/${p.where.split("/").slice(-2).join("_")}`, text: readFileSync(join(store, p.where), "utf8") });
  for (const x of JSON.parse(readFileSync(recovered, "utf8")) as Array<{ entry: string; target: string; path: string }>)
    items.push({ set: "recovered", id: `${x.entry}/${x.target}`, path: `contracts/${x.entry}__${x.target}.sol`, text: readFileSync(x.path, "utf8") });

  const rows: CoverageRow[] = []; let i = 0; const t0 = Date.now();
  for (const it of items.slice(0, limit)) {
    const sel = selectSolc(it.text, pinned);
    const r = await runSlither({ files: [{ path: it.path, content: Buffer.from(it.text, "utf8") }], image, slitherBin: image.slitherBin, solcBin: "", timeoutMs: SLITHER_TIME_CAP_MS });
    const row: CoverageRow = { set: it.set, id: it.id, sha256: sha(it.text), pragmas: sel.pragmas, analysed: r.ok, solc: r.ok ? (r.compilations?.find((c) => c.outcome === "compiled")?.solc ?? null) : null, reason: null, detail: null };
    if (!r.ok) {
      row.reason = reasonOf(sel, r.failure);
      if (row.reason === "compiler_error" && sel.ok) { // the compiler's own first error, from the lowest candidate it was given (the last one tried)
        const dir = mkdtempSync(join(tmpdir(), "q018-")); writeFileSync(join(dir, "a.sol"), it.text);
        const last = sel.candidates[sel.candidates.length - 1]!;
        const c = await runFixed(image.solc.get(last)!, ["--bin", "a.sol"], { cwd: dir, timeoutMs: 120_000, home: tmpdir(), maxBuffer: 4 * 1024 * 1024, sandbox: { image: image.root } });
        row.solc = last; row.detail = (c.stderr.split("\n").find((l) => /\bError\b/.test(l)) ?? c.stderr.slice(0, 160)).replace(/^.*?a\.sol:\d+:\d+:\s*/, "").slice(0, 200);
        rmSync(dir, { recursive: true, force: true });
      } else row.detail = !sel.ok ? sel.detail.slice(0, 200) : (r.failure.detail ?? "").replace(/\/tmp\/[^\s:]+/g, "<tmp>").slice(0, 200);
    }
    rows.push(row);
    if (++i % 50 === 0) console.log(`[q018] ${i}/${Math.min(items.length, limit)} files; ${Math.round((Date.now() - t0) / 1000)}s`);
  }
  const result = { schema: "agentsmith-q018-slither-coverage/1", data_kind: "dev", heldout: false, tools_lock_sha256: readToolsLock().sha256, image_id: toolsImageId(image), started_at: startedAt, finished_at: new Date().toISOString(), pinned_solc: pinned.sort(),
    inputs: { entries_sha256: sha(readFileSync(entriesPath, "utf8")), recovered_index_sha256: sha(readFileSync(recovered, "utf8")) }, summary: summarise(rows), rows };
  writeFileSync(out, `${JSON.stringify(result, null, 1)}\n`);
  console.log(JSON.stringify(result.summary));
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main().catch((e) => { console.error(e); process.exit(1); });
