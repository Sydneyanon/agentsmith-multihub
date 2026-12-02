import { describe, expect, it } from "vitest";
import { cgroupDirs, cgroupLimitFiles, detectCgroupMode, limitReadBackOk, missingControllers, oomKills } from "./tool-host/cgroup.js";
import { DEFAULT_SANDBOX_LIMITS } from "./run-tool.js";

/** The sandbox's cgroup plumbing (tool-host/cgroup.ts) as pure functions: runs everywhere. The real v2 behaviour is evidence of the
 *  emulated Ubuntu 24.04 VM (deploy/bench-vm/tests/qemu), where sandbox.test.ts runs on the unified hierarchy. */
const V2_MOUNTS = "sysfs /sys sysfs rw 0 0\ncgroup2 /sys/fs/cgroup cgroup2 rw,nosuid,nodev,noexec,relatime,nsdelegate,memory_recursiveprot 0 0\n";
const V1_MOUNTS = "tmpfs /sys/fs/cgroup tmpfs rw 0 0\ncgroup /sys/fs/cgroup/memory cgroup rw,memory 0 0\ncgroup /sys/fs/cgroup/pids cgroup rw,pids 0 0\ncgroup /sys/fs/cgroup/cpu,cpuacct cgroup rw,cpu,cpuacct 0 0\n";
const files = (...p: string[]) => (f: string) => p.includes(f);

describe("cgroup hierarchy detection", () => {
  it("v1 when the memory, pids and cpu v1 controllers are mounted (preferred, also on a hybrid host)", () => {
    const v1 = files("/sys/fs/cgroup/memory/cgroup.procs", "/sys/fs/cgroup/pids/cgroup.procs", "/sys/fs/cgroup/cpu/cgroup.procs");
    expect(detectCgroupMode(V1_MOUNTS, v1, () => "")).toBe("v1");
    expect(detectCgroupMode(V1_MOUNTS + V2_MOUNTS.replace(" /sys/fs/cgroup ", " /sys/fs/cgroup/unified "), v1, () => "")).toBe("v1"); // hybrid
    // a v2 cgroup that happens to be named "memory" is not a v1 hierarchy
    expect(detectCgroupMode(V2_MOUNTS, files("/sys/fs/cgroup/memory/cgroup.procs", "/sys/fs/cgroup/pids/cgroup.procs", "/sys/fs/cgroup/cpu/cgroup.procs", "/sys/fs/cgroup/cgroup.controllers"), () => "cpuset cpu io memory pids")).toBe("v2");
    expect(detectCgroupMode(V1_MOUNTS.replace("rw,pids", "rw,freezer"), v1, () => "")).toBeNull(); // pids not a v1 hierarchy
  });
  it("v2 only on the unified cgroup2 mount at /sys/fs/cgroup with memory, pids and cpu offered", () => {
    const v2 = files("/sys/fs/cgroup/cgroup.controllers");
    expect(detectCgroupMode(V2_MOUNTS, v2, () => "cpuset cpu io memory hugetlb pids rdma misc\n")).toBe("v2");
    expect(detectCgroupMode(V2_MOUNTS, v2, () => "cpuset io memory pids")).toBeNull(); // no cpu
    expect(detectCgroupMode(V2_MOUNTS, v2, () => "cpu memory")).toBeNull(); // no pids
    expect(detectCgroupMode(V2_MOUNTS, files(), () => "cpu memory pids")).toBeNull(); // no cgroup.controllers
    expect(detectCgroupMode("cgroup2 /sys/fs/cgroup/unified cgroup2 rw 0 0\n", v2, () => "cpu memory pids")).toBeNull(); // hybrid's v2 only
  });
  it("neither: the sandbox refuses (fail closed)", () => {
    expect(detectCgroupMode("tmpfs /sys/fs/cgroup tmpfs rw 0 0\n", files(), () => "")).toBeNull();
    expect(detectCgroupMode(V1_MOUNTS, files("/sys/fs/cgroup/memory/cgroup.procs"), () => "")).toBeNull(); // only one v1 controller
  });
});

describe("cgroup paths and limits", () => {
  it("v1: one directory per controller; v2: one directory", () => {
    expect(cgroupDirs("v1", "agentsmith-tools/run-ab")).toEqual(["/sys/fs/cgroup/memory/agentsmith-tools/run-ab", "/sys/fs/cgroup/pids/agentsmith-tools/run-ab", "/sys/fs/cgroup/cpu/agentsmith-tools/run-ab"]);
    expect(cgroupDirs("v2", "agentsmith-tools/run-ab")).toEqual(["/sys/fs/cgroup/agentsmith-tools/run-ab"]);
  });
  it("v2 imposes the same limits as v1: memory, no swap beyond it, pids, CPU quota per 100 ms", () => {
    const l = { ...DEFAULT_SANDBOX_LIMITS, memoryBytes: 128 * 1024 * 1024, pids: 32, cpus: 1.5 };
    expect(cgroupLimitFiles("v1", l)).toEqual([
      { dir: "memory", file: "memory.limit_in_bytes", value: "134217728" }, { dir: "memory", file: "memory.memsw.limit_in_bytes", value: "134217728", optional: true },
      { dir: "pids", file: "pids.max", value: "32" }, { dir: "cpu", file: "cpu.cfs_period_us", value: "100000" }, { dir: "cpu", file: "cpu.cfs_quota_us", value: "150000" }]);
    expect(cgroupLimitFiles("v2", l)).toEqual([
      { dir: "", file: "memory.max", value: "134217728" }, { dir: "", file: "memory.swap.max", value: "0", optional: true },
      { dir: "", file: "pids.max", value: "32" }, { dir: "", file: "cpu.max", value: "150000 100000" }]);
    expect(cgroupLimitFiles("v2", { ...l, cpus: 0 }).find((f) => f.file === "cpu.max")!.value).toBe("1 100000"); // never unlimited
  });
  it("read-back: exact, except that the kernel may round memory down to a page; never 'max'", () => {
    expect(limitReadBackOk("memory.max", "134217728", "134217728\n")).toBe(true);
    expect(limitReadBackOk("memory.max", "134217729", "134217728\n")).toBe(true);
    expect(limitReadBackOk("memory.max", "134217728", "max\n")).toBe(false);
    expect(limitReadBackOk("memory.max", "134217728", "268435456\n")).toBe(false);
    expect(limitReadBackOk("memory.swap.max", "0", "0\n")).toBe(true);
    expect(limitReadBackOk("pids.max", "32", "max\n")).toBe(false);
    expect(limitReadBackOk("cpu.max", "150000 100000", "150000 100000\n")).toBe(true);
    expect(limitReadBackOk("cpu.max", "150000 100000", "max 100000\n")).toBe(false);
  });
  it("controller lists and OOM counters", () => {
    expect(missingControllers("cpu io memory pids\n")).toEqual([]);
    expect(missingControllers("memory pids")).toEqual(["cpu"]);
    expect(missingControllers("")).toEqual(["memory", "pids", "cpu"]);
    expect(oomKills("low 0\nhigh 0\nmax 12\noom 1\noom_kill 1\noom_group_kill 0\n")).toBe(1);
    expect(oomKills("oom_kill_disable 0\nunder_oom 0\noom_kill 0\n")).toBe(0);
    expect(oomKills("oom_kill_disable 0\nunder_oom 0\n")).toBeNull();
  });
});
