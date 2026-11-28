import { spawn } from "node:child_process";
import { randomBytes, randomInt } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DEFAULT_SANDBOX_LIMITS, SANDBOX_SNAPSHOT, type Exec, type ExecOpts, type SandboxLimits, type SandboxRecord } from "../run-tool.js";
import { SANDBOX_SCRIPT } from "../tools-image.js";

/**
 * The ONLY module of the engine that starts processes. It is excluded from the production build (tsconfig.build.json), so the deployed
 * hub image cannot spawn a process at all; a worker environment that is approved to run audit tools (A39) runs from source or a
 * separate build that includes it. Callers load it dynamically through run-tool.ts, which applies the dry-run guard first.
 *
 * Every process starts in its OWN process group, and a timeout (or output beyond the limit) kills the WHOLE group with SIGKILL, so a
 * tool's children cannot outlive it. With `sandbox` (the verified tools image, C4) the command runs through deploy/tools/sandbox.sh:
 * no network, a minimal read-only root, a per-run uid, a fresh private workspace, and memory/pids/CPU limits by a per-run cgroup that is
 * emptied and removed afterwards. In the sandbox the snapshot is mounted at SANDBOX_SNAPSHOT; that path is mapped back to `cwd` in the
 * output, so callers see the same paths in both modes.
 */
const MIN_ENV = (home: string) => ({ PATH: "/usr/local/bin:/usr/bin:/bin", HOME: home, LANG: "C.UTF-8" });
const CG = "/sys/fs/cgroup";

function cgroupCreate(name: string, l: SandboxLimits): string | null {
  if (!existsSync(join(CG, "memory")) || !existsSync(join(CG, "pids")) || !existsSync(join(CG, "cpu"))) return null;
  for (const c of ["memory", "pids", "cpu"]) mkdirSync(join(CG, c, name), { recursive: true });
  writeFileSync(join(CG, "memory", name, "memory.limit_in_bytes"), String(l.memoryBytes));
  const sw = join(CG, "memory", name, "memory.memsw.limit_in_bytes"); if (existsSync(sw)) writeFileSync(sw, String(l.memoryBytes));
  writeFileSync(join(CG, "pids", name, "pids.max"), String(l.pids));
  writeFileSync(join(CG, "cpu", name, "cpu.cfs_period_us"), "100000"); writeFileSync(join(CG, "cpu", name, "cpu.cfs_quota_us"), String(Math.max(1, Math.round(l.cpus * 100000))));
  return name;
}
function cgroupStats(name: string): { oomKilled: boolean; maxMemoryBytes: number | null } {
  const rd = (f: string) => { try { return readFileSync(join(CG, "memory", name, f), "utf8"); } catch { return ""; } };
  const kills = /oom_kill (\d+)/.exec(rd("memory.oom_control"))?.[1]; const max = Number(rd("memory.max_usage_in_bytes").trim());
  return { oomKilled: kills !== undefined ? Number(kills) > 0 : Number(rd("memory.failcnt").trim() || 0) > 0, maxMemoryBytes: Number.isFinite(max) && max > 0 ? max : null };
}
/** whether any process (zombies included, until reaped) still runs as the run's uid */
function uidAlive(uid: number): boolean {
  const re = new RegExp(`^Uid:\\s+${uid}\\s`, "m");
  for (const p of readdirSync("/proc")) { if (!/^\d+$/.test(p)) continue; try { if (re.test(readFileSync(`/proc/${p}/status`, "utf8"))) return true; } catch { /* exited */ } }
  return false;
}
/** Kills whatever is still in the run's cgroup, then removes it (every controller). */
async function cgroupDestroy(name: string, uid: number): Promise<void> {
  // the pids controller lists every task of the run, including ones that left the others; kill until it is empty
  for (let i = 0; i < 100; i++) {
    let left = 0;
    for (const c of ["pids", "memory", "cpu"]) {
      let procs: string[] = []; try { procs = readFileSync(join(CG, c, name, "cgroup.procs"), "utf8").split("\n").filter(Boolean); } catch { /* gone */ }
      for (const p of procs) { left++; try { process.kill(Number(p), "SIGKILL"); } catch { /* exited */ } }
    }
    if (!left && !uidAlive(uid)) break;
    await new Promise((r) => setTimeout(r, 20));
  }
  for (const c of ["memory", "pids", "cpu"]) { try { rmdirSync(join(CG, c, name)); } catch { /* already removed */ } }
}

export function execFixed(bin: string, args: readonly string[], opts: ExecOpts): Promise<Exec> {
  const started = Date.now();
  const maxBuffer = opts.maxBuffer ?? 32 * 1024 * 1024;
  let file = bin; let argv = [...args]; let cleanup = async () => {}; let record: SandboxRecord | undefined; let cgName: string | null = null;
  if (opts.sandbox) {
    if (process.getuid?.() !== 0) return Promise.resolve({ exitCode: null, signal: null, stdout: "", stderr: "the tool sandbox needs root (namespaces, mounts, cgroups)", timedOut: false, spawnError: "SANDBOX_UNAVAILABLE", durationMs: 0 });
    const limits = { ...DEFAULT_SANDBOX_LIMITS, ...(opts.sandbox.limits ?? {}) };
    const uid = randomInt(200_000, 1_200_000);
    const runDir = mkdtempSync(join(tmpdir(), "agentsmith-sandbox-"));
    try { cgName = cgroupCreate(`agentsmith-tools/run-${randomBytes(6).toString("hex")}`, limits); } catch { cgName = null; }
    if (!cgName) { rmSync(runDir, { recursive: true, force: true }); return Promise.resolve({ exitCode: null, signal: null, stdout: "", stderr: "cgroup v1 memory/pids/cpu controllers are not writable: limits cannot be enforced, refusing to run", timedOut: false, spawnError: "SANDBOX_UNAVAILABLE", durationMs: 0 }); }
    record = { network: "none", uid, limits, oomKilled: false, maxMemoryBytes: null, cgroup: cgName };
    file = "/bin/sh";
    argv = [SANDBOX_SCRIPT, runDir, opts.cwd, opts.sandbox.image, String(uid), cgName, String(limits.diskBytes), String(limits.cpuSeconds), String(limits.fileBytes), String(limits.openFiles), String(limits.pids), "--", bin, ...args];
    const name = cgName;
    cleanup = async () => { if (record) Object.assign(record, cgroupStats(name)); await cgroupDestroy(name, uid); rmSync(runDir, { recursive: true, force: true }); };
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
