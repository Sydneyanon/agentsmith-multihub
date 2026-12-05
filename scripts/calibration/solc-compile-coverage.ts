/**
 * Q-018 wide: COMPILE-ONLY coverage of a tools image's solc set over the recovered DeFiHackLabs contracts that an earlier Slither coverage
 * run (scripts/calibration/slither-coverage.ts output) left unanalysed for a compiler reason (no_pinned_solc or compiler_error).
 * No Slither, no engine, no grading: per file, the solc set's pragma selection (solc-select.ts, highest allowed first, then each lower
 * allowed version, as the Slither runner does), and `solc --bin` on the flattened file in the sandbox until one compiles.
 *
 *   npx tsx scripts/calibration/solc-compile-coverage.ts --baseline <slither-coverage.json> --recovered <flat-index.json> \
 *     --lock <tools lock the image verifies against> --image <image dir> [--versions-from <lock>]... --out <file.json>
 *
 * `--versions-from <lock>` (repeatable) measures again with only the solc versions that lock pins, using the same verified binaries (each
 * version's sha256 in that lock must equal the image lock's, else the run refuses), so older solc sets are measured on the same compile step.
 * Development data only (library/recovered contracts); nothing is downloaded and the image is used read-only.
 */
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { selectSolc } from "../../apps/api/src/engine/tools/solc-select.js";

export type CompileReason = "no_pragma" | "pragma_unparsed" | "no_pinned_solc" | "compiler_error" | "timeout";
export interface CompileRow { id: string; sha256: string; before: string; pragmas: string[]; compiled: boolean; solc: string | null; tried: string[]; reason: CompileReason | null; detail: string | null }
export const COMPILER_REASONS = ["no_pinned_solc", "compiler_error"] as const;

/** Pure: the recovered rows of a Slither coverage run that were not analysed for a compiler reason. */
export function previouslyFailed(rows: ReadonlyArray<{ set: string; id: string; analysed: boolean; reason: string | null }>): Array<{ id: string; reason: string }> {
  return rows.filter((r) => r.set === "recovered" && !r.analysed && (COMPILER_REASONS as readonly string[]).includes(r.reason ?? "")).map((r) => ({ id: r.id, reason: r.reason! }));
}

/** Pure: the solc versions a lock pins, checked against the image lock (same version, same sha256), so a subset reuses verified binaries. */
export function subsetVersions(subsetLock: { artifacts: Array<{ name: string; version: string; sha256: string | null }> }, imageLock: { artifacts: Array<{ name: string; version: string; sha256: string | null }> }): string[] {
  const img = new Map(imageLock.artifacts.filter((a) => a.name === "solc").map((a) => [a.version, a.sha256]));
  const out: string[] = [];
  for (const a of subsetLock.artifacts.filter((x) => x.name === "solc")) {
    if (!img.has(a.version)) throw new Error(`solc ${a.version} of the subset lock is not in the image lock`);
    if (img.get(a.version) !== a.sha256) throw new Error(`solc ${a.version}: the subset lock's sha256 is not the image lock's`);
    out.push(a.version);
  }
  return out;
}

/** Pure: compiled count, and the outcome per earlier failure reason ("before" -> compiled | reason now). */
export function summariseCompile(rows: readonly CompileRow[]) {
  const byBefore: Record<string, { files: number; compiled: number; now: Record<string, number> }> = {}; const bySolc: Record<string, number> = {};
  for (const r of rows) {
    const b = (byBefore[r.before] ??= { files: 0, compiled: 0, now: {} }); b.files++;
    const now = r.compiled ? "compiled" : (r.reason ?? "other"); b.now[now] = (b.now[now] ?? 0) + 1;
    if (r.compiled) { b.compiled++; bySolc[r.solc ?? "?"] = (bySolc[r.solc ?? "?"] ?? 0) + 1; }
  }
  const compiled = rows.filter((r) => r.compiled).length;
  return { files: rows.length, compiled, not_compiled: rows.length - compiled, by_before_reason: byBefore, by_solc: bySolc };
}

const arg = (n: string) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };
const args = (n: string) => process.argv.flatMap((a, i) => (a === n && process.argv[i + 1] ? [process.argv[i + 1]!] : []));
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");

async function main(): Promise<void> {
  const [baseline, recovered, lockPath, imageRoot, out] = ["--baseline", "--recovered", "--lock", "--image", "--out"].map(arg);
  if (!baseline || !recovered || !lockPath || !imageRoot || !out) throw new Error("--baseline, --recovered, --lock, --image and --out are required");
  const { verifyToolsImage, readToolsLock, toolsImageId } = await import("../../apps/api/src/engine/tools/tools-image.js");
  const image = verifyToolsImage(imageRoot, lockPath); if (!image.ok) throw new Error(`tools image not verified: ${image.reason}`);
  await import("../../apps/api/src/engine/tools/tool-host/register.js");
  const { runFixed } = await import("../../apps/api/src/engine/tools/run-tool.js");
  const imageLock = readToolsLock(lockPath);
  const sets: Array<{ name: string; lock_sha256: string; versions: string[] }> = [];
  for (const p of args("--versions-from")) { const l = readToolsLock(p); sets.push({ name: p.split("/").pop()!, lock_sha256: l.sha256, versions: subsetVersions(l.lock, imageLock.lock) }); }
  sets.push({ name: "image", lock_sha256: imageLock.sha256, versions: [...image.solc.keys()] });

  const base = JSON.parse(readFileSync(baseline, "utf8")) as { tools_lock_sha256: string; rows: Array<{ set: string; id: string; analysed: boolean; reason: string | null }> };
  const failed = previouslyFailed(base.rows);
  const index = new Map((JSON.parse(readFileSync(recovered, "utf8")) as Array<{ entry: string; target: string; path: string }>).map((x) => [`${x.entry}/${x.target}`, x.path]));
  const cache = new Map<string, { ok: boolean; detail: string; timedOut: boolean }>(); // (file sha, solc) -> outcome, shared across sets
  const compileWith = async (text: string, v: string) => {
    const k = `${sha(text)}|${v}`; const hit = cache.get(k); if (hit) return hit;
    const dir = mkdtempSync(join(tmpdir(), "q018w-")); writeFileSync(join(dir, "a.sol"), text);
    try {
      const c = await runFixed(image.solc.get(v)!, ["--bin", "a.sol"], { cwd: dir, timeoutMs: 300_000, home: tmpdir(), maxBuffer: 64 * 1024 * 1024, sandbox: { image: image.root } });
      if (c.spawnError) throw new Error(`solc ${v} did not start in the sandbox (${c.spawnError}): the run stops rather than count it as a compiler error`);
      const err = c.stderr.split("\n").find((l) => /\bError\b/.test(l));
      const r = { ok: c.exitCode === 0 && !c.timedOut, timedOut: c.timedOut, detail: (err ?? c.stderr.slice(0, 160)).replace(/^.*?a\.sol:\d+:\d+:\s*/, "").slice(0, 200) };
      cache.set(k, r); return r;
    } finally { rmSync(dir, { recursive: true, force: true }); }
  };
  const results: Record<string, { lock_sha256: string; versions: string[]; summary: ReturnType<typeof summariseCompile>; rows: CompileRow[] }> = {};
  const t0 = Date.now();
  for (const s of sets) {
    const rows: CompileRow[] = []; let i = 0;
    for (const f of failed) {
      const p = index.get(f.id); if (!p) throw new Error(`${f.id} is not in the recovered index`);
      const text = readFileSync(p, "utf8"); const sel = selectSolc(text, s.versions);
      const row: CompileRow = { id: f.id, sha256: sha(text), before: f.reason, pragmas: sel.pragmas, compiled: false, solc: null, tried: [], reason: null, detail: null };
      if (!sel.ok) { row.reason = sel.code; row.detail = sel.detail.slice(0, 200); }
      else {
        let last = { ok: false, detail: "", timedOut: false };
        for (const v of sel.candidates) { row.tried.push(v); last = await compileWith(text, v); if (last.ok) { row.compiled = true; row.solc = v; break; } }
        if (!row.compiled) { row.reason = last.timedOut ? "timeout" : "compiler_error"; row.detail = last.detail; }
      }
      rows.push(row);
      if (++i % 25 === 0) console.log(`[q018w] ${s.name}: ${i}/${failed.length}; ${Math.round((Date.now() - t0) / 1000)}s`);
    }
    results[s.name] = { lock_sha256: s.lock_sha256, versions: [...s.versions].sort(), summary: summariseCompile(rows), rows };
    console.log(`[q018w] ${s.name} (${s.versions.length} solc): ${JSON.stringify(results[s.name]!.summary)}`);
  }
  const doc = { schema: "agentsmith-q018-compile-coverage/1", data_kind: "dev", heldout: false, step: "compile only (solc --bin in the sandbox; no Slither, no engine, no grading)",
    image: { root: image.root, lock_sha256: image.lockSha256, image_id: toolsImageId(image) }, baseline: { file_sha256: sha(readFileSync(baseline)), tools_lock_sha256: base.tools_lock_sha256, failed_for_compiler_reasons: failed.length },
    inputs: { recovered_index_sha256: sha(readFileSync(recovered)) }, finished_at: new Date().toISOString(), results };
  writeFileSync(out, `${JSON.stringify(doc, null, 1)}\n`);
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main().catch((e) => { console.error(e); process.exit(1); });
