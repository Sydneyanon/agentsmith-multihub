import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, normalize, sep } from "node:path";
import { assertSideEffectAllowed } from "../effects.js";

/**
 * Shared, reproducible execution for external audit tools. The sealed snapshot is materialised byte for byte into a fresh private
 * directory (paths validated: no absolute paths, no `..`), the tool runs with a fixed argument list, a minimal environment (PATH and a
 * private HOME only; no proxy, token or credential variables are passed) and a hard timeout, and the directory is always deleted.
 * Every call is refused inside a dry run (subprocess and filesystem effects).
 */
export type ToolFailureCode = "tool_unavailable" | "tool_unverified" | "version_mismatch" | "compile_failed" | "timeout" | "output_invalid" | "crashed" | "input_invalid";
export type ToolFailure = { code: ToolFailureCode; detail: string };
export type Exec = { exitCode: number | null; signal: string | null; stdout: string; stderr: string; timedOut: boolean; spawnError: string | null; durationMs: number; sandbox?: SandboxRecord };
/** C4 sandbox (tool-host/exec.ts + deploy/tools/sandbox.sh): limits of one tool process tree, and what was enforced */
export type SandboxLimits = { memoryBytes: number; pids: number; cpus: number; cpuSeconds: number; diskBytes: number; fileBytes: number; openFiles: number };
export type SandboxRecord = { network: "none"; uid: number; limits: SandboxLimits; oomKilled: boolean; maxMemoryBytes: number | null; cgroup: string | null };
export type ExecOpts = { cwd: string; timeoutMs: number; home: string; maxBuffer?: number; sandbox?: { image: string; limits?: Partial<SandboxLimits> } };
/** where the snapshot (read-only) and the private workspace are mounted inside the sandbox */
export const SANDBOX_SNAPSHOT = "/agentsmith-snapshot";
export const SANDBOX_WORK = "/agentsmith-work";
export const DEFAULT_SANDBOX_LIMITS: SandboxLimits = { memoryBytes: 4 * 1024 ** 3, pids: 256, cpus: 2, cpuSeconds: 1200, diskBytes: 2 * 1024 ** 3, fileBytes: 1024 ** 3, openFiles: 1024 };

export const sha256 = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
export function inputManifestSha256(files: ReadonlyArray<{ path: string; content: Buffer }>): string {
  return sha256([...files].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0)).map((f) => `${f.path}\t${sha256(f.content)}\n`).join(""));
}

export function materialise(files: ReadonlyArray<{ path: string; content: Buffer }>): { dir: string; cleanup: () => void } {
  assertSideEffectAllowed("filesystem", `materialise ${files.length} snapshot files`);
  const dir = mkdtempSync(join(tmpdir(), "agentsmith-tool-"));
  try {
    for (const f of files) {
      const rel = normalize(f.path);
      if (rel.startsWith(sep) || rel.split(sep).includes("..") || /^[A-Za-z]:/.test(rel)) throw new Error(`unsafe snapshot path ${f.path}`);
      const abs = join(dir, rel); mkdirSync(dirname(abs), { recursive: true }); writeFileSync(abs, f.content, { flag: "wx" });
    }
  } catch (e) { rmSync(dir, { recursive: true, force: true }); throw e; }
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

/**
 * The process-starting host is REGISTERED, never imported from here: only entry points allowed to run tools (the operator CLI script,
 * tests, and a future approved tool worker, A39) import `tool-host/register.ts`. The production image contains neither the host nor a
 * dynamic import, so there a tool run fails as tool_unavailable.
 */
export type ToolHost = { execFixed: (bin: string, args: readonly string[], opts: ExecOpts) => Promise<Exec> };
let host: ToolHost | null = null;
export function registerToolHost(h: ToolHost | null): void { host = h; }
export function loadToolHost(): ToolHost {
  if (!host) throw new Error("tool execution is not part of this build (production images cannot start processes; see A39)");
  return host;
}

export async function runFixed(bin: string, args: readonly string[], opts: ExecOpts): Promise<Exec> {
  assertSideEffectAllowed("subprocess", bin);
  let h: ToolHost;
  try { h = loadToolHost(); } catch (e) { return { exitCode: null, signal: null, stdout: "", stderr: (e as Error).message, timedOut: false, spawnError: "TOOL_HOST_UNAVAILABLE", durationMs: 0 }; }
  return h.execFixed(bin, args, opts);
}

/** Reads `<bin> --version`; returns the first version-looking token or a failure. */
export async function toolVersion(bin: string, home: string, cwd: string, sandbox?: ExecOpts["sandbox"]): Promise<{ version: string } | ToolFailure> {
  const r = await runFixed(bin, ["--version"], { cwd, timeoutMs: 30_000, home, ...(sandbox ? { sandbox } : {}) });
  if (r.spawnError) return { code: "tool_unavailable", detail: `${bin}: ${r.spawnError}` };
  const m = /(\d+\.\d+\.\d+)/.exec(`${r.stdout}\n${r.stderr}`);
  return m ? { version: m[1]! } : { code: "tool_unavailable", detail: `${bin} --version printed no version` };
}
