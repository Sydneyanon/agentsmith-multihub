import { existsSync, mkdirSync, readdirSync, readFileSync, rmdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import type { SandboxLimits } from "../run-tool.js";

/**
 * The per-run cgroup of the C4 sandbox (tool-host/exec.ts, deploy/tools/sandbox.sh), on either hierarchy:
 *
 *   v1 (legacy; this development host): one directory per controller, /sys/fs/cgroup/{memory,pids,cpu}/agentsmith-tools/run-*.
 *   v2 (unified; Debian 12's and Ubuntu 24.04's default): one directory, /sys/fs/cgroup/agentsmith-tools/run-*. The parent
 *      agentsmith-tools is a direct child of the root cgroup and holds NO process (so the "no internal processes" rule is met: only
 *      the leaves run-* hold processes, and the root cgroup is exempt from the rule). It enables memory, pids and cpu for its children
 *      in its cgroup.subtree_control (after making sure the root enables them for its own children). Not a systemd-delegated subtree:
 *      systemd neither migrates nor removes processes or cgroups it did not create, and while agentsmith-tools enables a controller
 *      for its children the kernel refuses (EBUSY) to disable it at the root, so systemd cannot switch a limit off underneath a run.
 *      Every limit is written and READ BACK before the run starts; anything missing or different refuses the run (fail closed).
 *
 * Limits, the same on both: memory (RAM) <= memoryBytes and no swap beyond it (v1 memory.memsw.limit_in_bytes = memoryBytes, v2
 * memory.swap.max = 0, each where the kernel accounts swap), pids <= pids, CPU bandwidth <= cpus (quota per 100 ms period).
 * Destroy kills every process of the run (v2: cgroup.kill, then SIGKILL of anything still listed) before removing the cgroup.
 */
export type CgroupMode = "v1" | "v2";
export const CG_ROOT = "/sys/fs/cgroup";
export const CG_PARENT = "agentsmith-tools";
const CONTROLLERS = ["memory", "pids", "cpu"] as const;
const PERIOD_US = 100_000;

/** v1 if the memory, pids and cpu v1 hierarchies are mounted (hybrid included); else v2 if /sys/fs/cgroup is the unified cgroup2
 *  mount and offers all three controllers; else null (the sandbox then refuses to run). Pure: the mounts text and a file probe. */
export function detectCgroupMode(mounts: string, exists: (p: string) => boolean, read: (p: string) => string): CgroupMode | null {
  const lines = mounts.split("\n").map((l) => l.split(" "));
  const v1 = CONTROLLERS.every((c) => exists(join(CG_ROOT, c, "cgroup.procs"))
    && lines.some((f) => f[2] === "cgroup" && (f[1] ?? "").startsWith(`${CG_ROOT}/`) && (f[3] ?? "").split(",").includes(c)));
  if (v1) return "v1";
  const unified = lines.some((f) => f[1] === CG_ROOT && f[2] === "cgroup2");
  if (!unified || !exists(join(CG_ROOT, "cgroup.controllers"))) return null;
  const have = new Set(read(join(CG_ROOT, "cgroup.controllers")).trim().split(/\s+/));
  return CONTROLLERS.every((c) => have.has(c)) ? "v2" : null;
}
export function currentCgroupMode(): CgroupMode | null {
  const read = (p: string) => { try { return readFileSync(p, "utf8"); } catch { return ""; } };
  return detectCgroupMode(read("/proc/self/mounts"), existsSync, read);
}

/** the directories of a run's cgroup (v1: one per controller) */
export function cgroupDirs(mode: CgroupMode, name: string): string[] {
  return mode === "v1" ? CONTROLLERS.map((c) => join(CG_ROOT, c, name)) : [join(CG_ROOT, name)];
}
/** the files and values that impose `l` (relative to the run's directory; v1: per controller). Optional files: written if present. */
export function cgroupLimitFiles(mode: CgroupMode, l: SandboxLimits): Array<{ dir: string; file: string; value: string; optional?: true }> {
  const quota = String(Math.max(1, Math.round(l.cpus * PERIOD_US)));
  if (mode === "v1") return [
    { dir: "memory", file: "memory.limit_in_bytes", value: String(l.memoryBytes) },
    { dir: "memory", file: "memory.memsw.limit_in_bytes", value: String(l.memoryBytes), optional: true },
    { dir: "pids", file: "pids.max", value: String(l.pids) },
    { dir: "cpu", file: "cpu.cfs_period_us", value: String(PERIOD_US) },
    { dir: "cpu", file: "cpu.cfs_quota_us", value: quota },
  ];
  return [
    { dir: "", file: "memory.max", value: String(l.memoryBytes) },
    { dir: "", file: "memory.swap.max", value: "0", optional: true },
    { dir: "", file: "pids.max", value: String(l.pids) },
    { dir: "", file: "cpu.max", value: `${quota} ${PERIOD_US}` },
  ];
}
/** whether a value read back from a limit file is the one written (the kernel rounds memory limits down to whole pages) */
export function limitReadBackOk(file: string, written: string, read: string): boolean {
  const r = read.trim();
  if (file === "cpu.max") return r === written;
  if (/^memory\./.test(file) && /^\d+$/.test(written) && /^\d+$/.test(r)) { const w = Number(written); const g = Number(r); return g <= w && w - g < 65_536; }
  return r === written;
}
/** controllers named in a `+a -b` style list that are not in `enabled` (a cgroup.subtree_control or cgroup.controllers text) */
export function missingControllers(enabled: string): string[] {
  const have = new Set(enabled.trim().split(/\s+/).filter(Boolean));
  return CONTROLLERS.filter((c) => !have.has(c));
}
/** v2 memory.events / v1 memory.oom_control: the oom_kill count (null if the kernel does not report it) */
export function oomKills(text: string): number | null {
  const m = /^oom_kill (\d+)$/m.exec(text); return m ? Number(m[1]) : null;
}

const rd = (p: string) => { try { return readFileSync(p, "utf8"); } catch { return ""; } };

/** Creates the run's cgroup with every limit in place (read back). Throws on any failure; the caller refuses the run. */
export function cgroupCreate(mode: CgroupMode, name: string, l: SandboxLimits): void {
  if (mode === "v2") {
    const root = join(CG_ROOT, "cgroup.subtree_control");
    for (const c of missingControllers(rd(root))) writeFileSync(root, `+${c}`);
    const parent = join(CG_ROOT, CG_PARENT);
    mkdirSync(parent, { recursive: true });
    if (rd(join(parent, "cgroup.procs")).trim()) throw new Error(`${parent} holds processes: cannot enable controllers for its children`);
    const sub = join(parent, "cgroup.subtree_control");
    for (const c of missingControllers(rd(sub))) writeFileSync(sub, `+${c}`);
    if (missingControllers(rd(sub)).length) throw new Error(`${sub} does not enable ${missingControllers(rd(sub)).join(" ")}`);
  }
  for (const d of cgroupDirs(mode, name)) mkdirSync(d, { recursive: true });
  const base = (dir: string) => (mode === "v1" ? join(CG_ROOT, dir, name) : join(CG_ROOT, name));
  if (mode === "v2" && missingControllers(rd(join(base(""), "cgroup.controllers"))).length) throw new Error(`${name}: memory, pids or cpu not available`);
  for (const f of cgroupLimitFiles(mode, l)) {
    const p = join(base(f.dir), f.file);
    if (!existsSync(p)) { if (f.optional) continue; throw new Error(`${p} missing`); }
    writeFileSync(p, f.value);
    if (!limitReadBackOk(f.file, f.value, rd(p))) throw new Error(`${p}: wrote ${f.value}, reads ${rd(p).trim()}`);
  }
}

export function cgroupStats(mode: CgroupMode, name: string): { oomKilled: boolean; maxMemoryBytes: number | null } {
  if (mode === "v1") {
    const m = (f: string) => rd(join(CG_ROOT, "memory", name, f));
    const kills = oomKills(m("memory.oom_control")); const max = Number(m("memory.max_usage_in_bytes").trim());
    return { oomKilled: kills !== null ? kills > 0 : Number(m("memory.failcnt").trim() || 0) > 0, maxMemoryBytes: Number.isFinite(max) && max > 0 ? max : null };
  }
  const d = join(CG_ROOT, name); const ev = rd(join(d, "memory.events"));
  const kills = oomKills(ev); const peak = Number(rd(join(d, "memory.peak")).trim());
  return { oomKilled: kills !== null ? kills > 0 : Number(/^oom (\d+)$/m.exec(ev)?.[1] ?? 0) > 0, maxMemoryBytes: Number.isFinite(peak) && peak > 0 ? peak : null };
}

/** whether any process (zombies included, until reaped) still runs as the run's uid */
export function uidAlive(uid: number): boolean {
  const re = new RegExp(`^Uid:\\s+${uid}\\s`, "m");
  for (const p of readdirSync("/proc")) { if (!/^\d+$/.test(p)) continue; try { if (re.test(readFileSync(`/proc/${p}/status`, "utf8"))) return true; } catch { /* exited */ } }
  return false;
}

/** Kills whatever is still in the run's cgroup (v2: cgroup.kill first), then removes it (every controller on v1). */
export async function cgroupDestroy(mode: CgroupMode, name: string, uid: number): Promise<void> {
  // v1: the pids controller lists every task of the run, including ones that left the others; kill until every list is empty
  const dirs = mode === "v1" ? ["pids", "memory", "cpu"].map((c) => join(CG_ROOT, c, name)) : [join(CG_ROOT, name)];
  if (mode === "v2") { try { writeFileSync(join(CG_ROOT, name, "cgroup.kill"), "1"); } catch { /* kernel < 5.14 or gone: the loop kills */ } }
  for (let i = 0; i < 100; i++) {
    let left = 0;
    for (const d of dirs) {
      let procs: string[] = []; try { procs = readFileSync(join(d, "cgroup.procs"), "utf8").split("\n").filter(Boolean); } catch { /* gone */ }
      for (const p of procs) { left++; try { process.kill(Number(p), "SIGKILL"); } catch { /* exited */ } }
    }
    if (!left && !uidAlive(uid)) break;
    await new Promise((r) => setTimeout(r, 20));
  }
  for (const d of dirs) {
    for (let i = 0; i < 50; i++) { try { rmdirSync(d); break; } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") break; await new Promise((r) => setTimeout(r, 20)); } }
  }
}
