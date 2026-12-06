/**
 * RE-CORPUS compile check: COMPILE ONLY. No Slither, no Structural, no engine, no rule, no grading.
 *
 *   AGENTSMITH_TOOLS_ROOT=<image> npx tsx scripts/re-corpus/compile-check.ts <inputs.json> <out.json>
 *
 * <inputs.json>: [{ id, dir, main, remappings?: string[], profile?: string[] }]. `dir` holds the file (and, for a multi-file input, its whole import closure
 * at the paths its build uses); `main` is the file to compile, relative to `dir`. The solc version comes from the project's pragma
 * selection over the image's pinned solc set (solc-select.ts): every `pragma solidity` of every file in the input must hold; the
 * highest allowed version is tried first, then each lower allowed one, as the Slither runner and Q-018's compile coverage do.
 * Each attempt is `solc [remappings] --bin [--base-path .] <main> <every other file of the closure>` (all sources in one
 * compilation, as a Hardhat or Foundry build does; this matters for circular `import "x"` graphs) inside the project sandbox (run-tool.ts runFixed, network none).
 * `profile` (always) and `repo_profile` (only after a "Stack too deep" failure with the default settings) hold only optimizer flags read from the origin repository's own build file at that commit (foundry.toml `optimizer`,
 * `optimizer_runs`, `via_ir`), recorded per row. Source text is never changed. Resumable: ids already in <out.json> are skipped.
 */
import { createHash } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join, relative } from "node:path";
import { selectSolc } from "../../apps/api/src/engine/tools/solc-select.js";

const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
const walk = (d: string): string[] => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : p.endsWith(".sol") ? [p] : []; });
const ge = (v: string, w: string) => { const a = v.split(".").map(Number), b = w.split(".").map(Number); return a[0]! - b[0]! || a[1]! - b[1]! || a[2]! - b[2]!; };

export type Row = { id: string; profile: string[]; main_sha256: string; files: number; pragmas: string[]; compiled: boolean; solc: string | null; tried: string[]; reason: string | null; detail: string | null };

async function main(): Promise<void> {
  const [inF, outF] = process.argv.slice(2) as [string, string];
  const { verifyToolsImage, toolsImageId } = await import("../../apps/api/src/engine/tools/tools-image.js");
  const image = verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image"));
  if (!image.ok) throw new Error(`tools image not verified: ${(image as { reason?: string }).reason}`);
  await import("../../apps/api/src/engine/tools/tool-host/register.js");
  const { runFixed } = await import("../../apps/api/src/engine/tools/run-tool.js");
  const versions = [...image.solc.keys()];
  const inputs = JSON.parse(readFileSync(inF, "utf8")) as Array<{ id: string; dir: string; main: string; remappings?: string[]; profile?: string[]; repo_profile?: string[] }>;
  const doc = existsSync(outF) ? JSON.parse(readFileSync(outF, "utf8")) : { schema: "agentsmith-re-corpus-compile/1", step: "compile only (solc --bin in the sandbox; no engine, no rule, no grading)", image: { root: image.root, lock_sha256: image.lockSha256, image_id: toolsImageId(image) }, rows: {} as Record<string, Row> };
  for (const x of inputs) {
    if (doc.rows[x.id]) continue;
    const all = walk(x.dir); const mainText = readFileSync(join(x.dir, x.main));
    const sel = selectSolc(all.map((p) => readFileSync(p, "utf8")).join("\n"), versions);
    const row: Row = { id: x.id, profile: x.profile ?? [], main_sha256: sha(mainText), files: all.length, pragmas: sel.pragmas, compiled: false, solc: null, tried: [], reason: null, detail: null };
    const attempt = async (profile: string[]) => {
      for (const v of (sel as { candidates: string[] }).candidates) {
        row.tried.push(profile.length ? `${v}+${profile.join(" ")}` : v);
        const work = mkdtempSync(join(tmpdir(), "recorpus-")); cpSync(x.dir, work, { recursive: true, filter: (p) => !p.endsWith("closure.json") });
        try {
          const args = [...(x.remappings ?? []), ...profile, "--bin", ...(ge(v, "0.8.8") >= 0 ? ["--base-path", "."] : []), "--allow-paths", ".", x.main, ...all.map((p) => relative(x.dir, p)).filter((p) => p !== x.main).sort()];
          const c = await runFixed(image.solc.get(v)!, args, { cwd: work, timeoutMs: 600_000, home: tmpdir(), maxBuffer: 256 * 1024 * 1024, sandbox: { image: image.root } });
          if (c.spawnError) throw new Error(`solc ${v} did not start in the sandbox (${c.spawnError})`);
          if (c.exitCode === 0 && !c.timedOut) { row.compiled = true; row.solc = v; row.profile = profile; row.reason = null; row.detail = null; return; }
          row.reason = c.timedOut ? "timeout" : "compiler_error";
          const at = c.stderr.search(/\bError\b/); row.detail = c.stderr.slice(Math.max(0, at), Math.max(0, at) + 400);
        } finally { rmSync(work, { recursive: true, force: true }); }
      }
    };
    if (!sel.ok) { const bad = sel as { code: string; detail: string }; row.reason = bad.code; row.detail = bad.detail.slice(0, 200); }
    else {
      await attempt(x.profile ?? []);
      // "Stack too deep" with the default settings: one more pass with the optimizer settings the origin repository's own build
      // file declares (repo_profile), recorded in `profile`
      if (!row.compiled && /Stack too deep/.test(row.detail ?? "") && x.repo_profile?.length) await attempt(x.repo_profile);
    }
    doc.rows[x.id] = row; doc.finished_at = new Date().toISOString(); writeFileSync(outF, `${JSON.stringify(doc, null, 1)}\n`);
    console.log(`[re-corpus] ${x.id}: ${row.compiled ? `compiled ${row.solc}` : `${row.reason} (${row.tried.join(",")})`}`);
  }
}

if (process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href) main().catch((e) => { console.error(e); process.exit(1); });
