import { spawn } from "node:child_process";
import { randomBytes, randomInt } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_SANDBOX_LIMITS, SANDBOX_SNAPSHOT, type Exec, type ExecOpts, type SandboxRecord } from "../run-tool.js";
import { SANDBOX_SCRIPT } from "../tools-image.js";
import { cgroupCreate, cgroupDestroy, cgroupStats, currentCgroupMode } from "./cgroup.js";

/**
 * The ONLY module of the engine that starts processes. It is excluded from the production build (tsconfig.build.json), so the deployed
 * hub image cannot spawn a process at all; a worker environment that is approved to run audit tools (A39) runs from source or a
 * separate build that includes it. Callers load it dynamically through run-tool.ts, which applies the dry-run guard first.
 *
 * Every process starts in its OWN process group, and a timeout (or output beyond the limit) kills the WHOLE group with SIGKILL, so a
 * tool's children cannot outlive it. With `sandbox` (the verified tools image, C4) the command runs through deploy/tools/sandbox.sh:
 * no network, a minimal read-only root, a per-run uid, a fresh private workspace, and memory/pids/CPU limits by a per-run cgroup (v1 or
 * v2, tool-host/cgroup.ts) that is emptied and removed afterwards; with neither hierarchy usable it refuses (SANDBOX_UNAVAILABLE). In
 * the sandbox the snapshot is mounted at SANDBOX_SNAPSHOT; that path is mapped back to `cwd` in the output, so callers see the same
 * paths in both modes.
 */
const MIN_ENV = (home: string) => ({ PATH: "/usr/local/bin:/usr/bin:/bin", HOME: home, LANG: "C.UTF-8" });

export function execFixed(bin: string, args: readonly string[], opts: ExecOpts): Promise<Exec> {
  const started = Date.now();
  const maxBuffer = opts.maxBuffer ?? 32 * 1024 * 1024;
  let file = bin; let argv = [...args]; let cleanup = async () => {}; let record: SandboxRecord | undefined; let cgName: string | null = null;
  if (opts.sandbox) {
    if (process.getuid?.() !== 0) return Promise.resolve({ exitCode: null, signal: null, stdout: "", stderr: "the tool sandbox needs root (namespaces, mounts, cgroups)", timedOut: false, spawnError: "SANDBOX_UNAVAILABLE", durationMs: 0 });
    const limits = { ...DEFAULT_SANDBOX_LIMITS, ...(opts.sandbox.limits ?? {}) };
    const uid = randomInt(200_000, 1_200_000);
    const runDir = mkdtempSync(join(tmpdir(), "agentsmith-sandbox-"));
    const mode = currentCgroupMode(); const want = `agentsmith-tools/run-${randomBytes(6).toString("hex")}`; let why = "";
    if (mode) { try { cgroupCreate(mode, want, limits); cgName = want; } catch (e) { why = `: ${(e as Error).message}`; void cgroupDestroy(mode, want, uid); cgName = null; } }
    if (!mode || !cgName) { rmSync(runDir, { recursive: true, force: true }); return Promise.resolve({ exitCode: null, signal: null, stdout: "", stderr: `no writable cgroup v1 or v2 memory/pids/cpu controllers${why}: limits cannot be enforced, refusing to run`, timedOut: false, spawnError: "SANDBOX_UNAVAILABLE", durationMs: 0 }); }
    record = { network: "none", uid, limits, oomKilled: false, maxMemoryBytes: null, cgroup: cgName };
    file = "/bin/sh";
    argv = [SANDBOX_SCRIPT, runDir, opts.cwd, opts.sandbox.image, String(uid), `${mode}:${cgName}`, String(limits.diskBytes), String(limits.cpuSeconds), String(limits.fileBytes), String(limits.openFiles), String(limits.pids), "--", bin, ...args];
    const name = cgName;
    cleanup = async () => { if (record) Object.assign(record, cgroupStats(mode, name)); await cgroupDestroy(mode, name, uid); rmSync(runDir, { recursive: true, force: true }); };
  }
  return new Promise((resolve) => {
    let stdout = ""; let stderr = ""; let size = 0; let timedOut = false; let overflow = false; let done = false;
    const child = spawn(file, argv, { cwd: opts.cwd, env: MIN_ENV(opts.home), detached: true, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
    const killGroup = () => { if (child.pid) { try { process.kill(-child.pid, "SIGKILL"); } catch { /* group gone */ } } };
    const timer = setTimeout(() => { timedOut = true; killGroup(); }, opts.timeoutMs);
    const take = (which: "out" | "err") => (c: Buffer) => {
      size += c.length; if (size > maxBuffer) { if (!overflow) { overflow = true; killGroup(); } return; }
      if (which === "out") stdout += c.toString("utf8"); else stderr += c.toString("utf8");
    };
    child.stdout!.on("data", take("out")); child.stderr!.on("data", take("err"));
    const finish = async (code: number | null, signal: string | null, spawnError: string | null) => {
      if (done) return; done = true; clearTimeout(timer); killGroup(); await cleanup();
      const back = (s: string) => (opts.sandbox ? s.split(SANDBOX_SNAPSHOT).join(opts.cwd) : s);
      resolve({ exitCode: code, signal, stdout: back(stdout), stderr: back(stderr), timedOut, spawnError: spawnError ?? (overflow ? "ERR_CHILD_PROCESS_STDIO_MAXBUFFER" : null), durationMs: Date.now() - started, ...(record ? { sandbox: record } : {}) });
    };
    child.on("error", (e: NodeJS.ErrnoException) => { void finish(null, null, e.code ?? "ESPAWN"); });
    child.on("close", (code, signal) => { void finish(code, signal, null); });
  });
}
