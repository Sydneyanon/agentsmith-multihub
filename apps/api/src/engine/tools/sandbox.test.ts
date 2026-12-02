import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import "./tool-host/register.js";
import { runFixed, type ExecOpts } from "./run-tool.js";
import { cgroupDirs, currentCgroupMode } from "./tool-host/cgroup.js";
import { verifiedTools } from "./tools-image.js";

/**
 * EVIDENCE for the C4 sandbox (deploy/tools/sandbox.sh through tool-host/exec.ts). Runs only where the sandbox can run: as root, with
 * writable cgroup v1 or v2 memory/pids/cpu controllers, and with a verified tools image in AGENTSMITH_TOOLS_ROOT (its pinned Python is
 * the probe program). The cgroup hierarchy in use is printed (this development host: v1; the emulated Ubuntu 24.04 VM: v2).
 */
const tools = verifiedTools();
const mode = currentCgroupMode();
const canRun = process.getuid?.() === 0 && mode !== null && tools.ok;
const root = tools.ok ? tools.root : "";
const py = join(root, "python", "bin", "python3");
const src = mkdtempSync(join(tmpdir(), "sandbox-probe-src-")); writeFileSync(join(src, "A.sol"), "pragma solidity ^0.8.0; contract A {}\n");
afterAll(() => rmSync(src, { recursive: true, force: true }));
const sb = (code: string, over: Partial<ExecOpts> & { limits?: NonNullable<ExecOpts["sandbox"]>["limits"] } = {}) =>
  runFixed(py, ["-I", "-c", code], { cwd: src, timeoutMs: over.timeoutMs ?? 60_000, home: tmpdir(), sandbox: { image: root, ...(over.limits ? { limits: over.limits } : {}) } });
const uidAlive = (uid: number) => readdirSync("/proc").filter((p) => /^\d+$/.test(p)).some((p) => { try { return new RegExp(`^Uid:\\s+${uid}\\s`, "m").test(readFileSync(`/proc/${p}/status`, "utf8")); } catch { return false; } });

describe.skipIf(!canRun)("C4 sandbox evidence (root + cgroups + a verified tools image)", { timeout: 180_000 }, () => {
  it(`runs on cgroup ${mode ?? "none"}`, () => { console.log("cgroup hierarchy:", mode); expect(["v1", "v2"]).toContain(mode); });

  it("NO network: only a down loopback exists; TCP connect to a public address and to the session proxy fails; DNS fails", async () => {
    const proxy = (process.env["HTTPS_PROXY"] ?? process.env["https_proxy"] ?? "http://127.0.0.1:3128").replace(/^https?:\/\//, "").split("/")[0]!;
    const [ph, pp] = [proxy.split(":")[0]!, Number(proxy.split(":")[1] ?? 80)];
    const r = await sb(`
import socket, json
out = {"ifaces": [l.split(":")[0].strip() for l in open("/proc/net/dev").read().splitlines()[2:]]}
for name, addr in [("public", ("1.1.1.1", 443)), ("proxy", (${JSON.stringify(ph)}, ${pp})), ("loopback", ("127.0.0.1", 80))]:
    s = socket.socket(); s.settimeout(3)
    try: s.connect(addr); out[name] = "CONNECTED"
    except OSError as e: out[name] = type(e).__name__ + ":" + str(e.errno)
try: socket.getaddrinfo("github.com", 443); out["dns"] = "RESOLVED"
except OSError as e: out["dns"] = type(e).__name__
print(json.dumps(out))`);
    const o = JSON.parse(r.stdout.trim()); console.log("network probe:", JSON.stringify(o));
    expect(o.ifaces).toEqual(["lo"]);
    for (const k of ["public", "proxy", "loopback"]) expect(o[k]).not.toBe("CONNECTED");
    expect(o.dns).not.toBe("RESOLVED");
    expect(r.sandbox).toMatchObject({ network: "none" });
  });

  it("minimal environment, non-root uid without capabilities; no host home, no credentials visible", async () => {
    const r = await sb(`
import os, json
st = {l.split(":")[0]: l.split(":")[1].strip() for l in open("/proc/self/status") if l.startswith(("Uid", "CapEff", "CapBnd", "NoNewPrivs"))}
chain = []; d = "/"
for part in ${JSON.stringify(root)}.strip("/").split("/"):
    chain.append(sorted(os.listdir(d))); d = os.path.join(d, part)
print(json.dumps({"env": dict(os.environ), "uid": os.getuid(), "status": st, "root_entries": sorted(os.listdir("/")), "etc": sorted(os.listdir("/etc")), "chain": chain}))`);
    const o = JSON.parse(r.stdout.trim()); console.log("identity probe:", JSON.stringify({ env: Object.keys(o.env), uid: o.uid, status: o.status, root: o.root_entries, etc: o.etc }));
    expect(Object.keys(o.env).sort()).toEqual(expect.arrayContaining(["HOME", "LANG", "PATH"]));
    expect(Object.keys(o.env).every((k: string) => ["HOME", "LANG", "PATH", "PWD", "OLDPWD", "LC_CTYPE"].includes(k))).toBe(true);
    const hostSecrets = Object.entries(process.env).filter(([k, v]) => /TOKEN|SECRET|PASSWORD|KEY|PROXY/i.test(k) && v && v.length >= 8).map(([, v]) => v!);
    for (const v of hostSecrets) expect(r.stdout).not.toContain(v);
    expect(o.uid).toBeGreaterThanOrEqual(200_000); expect(o.status.CapEff).toBe("0000000000000000"); expect(o.status.NoNewPrivs).toBe("1");
    expect(o.root_entries).not.toContain("home"); expect(o.etc).toEqual(["group", "passwd"]);
    // the host is not visible: below "/", each directory on the way to the image holds ONLY the next component (e.g. /root holds only .cache)
    const parts = root.replace(/^\//, "").split("/");
    expect(o.root_entries.filter((e: string) => !["agentsmith-snapshot", "agentsmith-work", "bin", "dev", "etc", "lib", "lib64", "proc", "sbin", "tmp", "usr"].includes(e))).toEqual(parts[0] === "usr" ? [] : [parts[0]]);
    for (let i = 1; i < o.chain.length; i++) expect(o.chain[i]).toEqual([parts[i]]);
  });

  it("the memory limit triggers: an allocation beyond it is killed and recorded as OOM", async () => {
    const r = await sb(`b = bytearray(512 * 1024 * 1024)\nfor i in range(0, len(b), 4096): b[i] = 1\nprint("ALLOCATED")`, { limits: { memoryBytes: 128 * 1024 * 1024 } });
    console.log("memory probe:", JSON.stringify({ exitCode: r.exitCode, signal: r.signal, sandbox: r.sandbox }));
    expect(r.stdout).not.toContain("ALLOCATED"); expect(r.exitCode).not.toBe(0); expect(r.sandbox!.oomKilled).toBe(true);
    for (const d of cgroupDirs(mode!, r.sandbox!.cgroup!)) expect(existsSync(d)).toBe(false);
  });

  it("a run within the memory limit is not recorded as OOM, and its peak memory is recorded", async () => {
    const r = await sb(`b = bytearray(32 * 1024 * 1024)\nfor i in range(0, len(b), 4096): b[i] = 1\nprint("ALLOCATED")`, { limits: { memoryBytes: 256 * 1024 * 1024 } });
    console.log("memory (within) probe:", JSON.stringify({ exitCode: r.exitCode, sandbox: r.sandbox }));
    expect(r.stdout).toContain("ALLOCATED"); expect(r.exitCode).toBe(0); expect(r.sandbox!.oomKilled).toBe(false);
    expect(r.sandbox!.maxMemoryBytes).toBeGreaterThan(32 * 1024 * 1024); expect(r.sandbox!.maxMemoryBytes).toBeLessThanOrEqual(256 * 1024 * 1024);
  });

  it("the CPU bandwidth limit triggers: a busy loop gets at most about `cpus` CPU seconds per wall second", async () => {
    const r = await sb(`import os, time, json\nt0 = time.monotonic(); c0 = os.times()\nwhile time.monotonic() - t0 < 3: pass\nc1 = os.times()\nprint(json.dumps({"wall": time.monotonic() - t0, "cpu": (c1.user - c0.user) + (c1.system - c0.system)}))`, { limits: { cpus: 0.25 } });
    const o = JSON.parse(r.stdout.trim()); console.log("cpu bandwidth probe (cpus 0.25):", JSON.stringify(o));
    expect(o.cpu / o.wall).toBeLessThan(0.4);
  });

  it("the CPU-seconds limit triggers: a busy loop is killed after cpuSeconds", async () => {
    const t = Date.now();
    const r = await sb(`while True: pass`, { limits: { cpuSeconds: 2 }, timeoutMs: 60_000 });
    console.log("cpu seconds probe:", JSON.stringify({ exitCode: r.exitCode, signal: r.signal, timedOut: r.timedOut, ms: Date.now() - t }));
    expect(r.timedOut).toBe(false); expect(r.exitCode === 0 && r.signal === null).toBe(false);
  });

  it("the timeout kills the WHOLE process group: no process of the run's uid survives, and the cgroup is removed", async () => {
    const t = Date.now();
    const r = await sb(`import subprocess, time\nps = [subprocess.Popen(["sleep", "300"]) for _ in range(3)]\nsubprocess.Popen(["sh", "-c", "sleep 300 & sleep 300"])\nprint("SPAWNED", flush=True)\ntime.sleep(300)`, { timeoutMs: 2_000 });
    console.log("timeout probe:", JSON.stringify({ timedOut: r.timedOut, ms: Date.now() - t, uid: r.sandbox?.uid, cgroup: r.sandbox?.cgroup }));
    expect(r.timedOut).toBe(true); expect(Date.now() - t).toBeLessThan(15_000);
    expect(uidAlive(r.sandbox!.uid)).toBe(false);
    for (const d of cgroupDirs(mode!, r.sandbox!.cgroup!)) expect(existsSync(d)).toBe(false);
  });

  it("a fork bomb hits the cgroup's pids limit (its pids.events counts refusals) and is cleaned up", async () => {
    const pending = sb(`import os, time\nn = 0\ntry:\n    while True:\n        if os.fork() == 0: time.sleep(30); os._exit(0)\n        n += 1\nexcept OSError as e: print("REFUSED", n, e.errno, flush=True); time.sleep(8)`, { limits: { pids: 24 }, timeoutMs: 40_000 });
    // while it runs (it waits 8 s after the refused fork; its children die with it, the namespace's init), read the run cgroup's pids.events from outside: "max N" counts forks the cgroup refused
    const dir = mode === "v1" ? "/sys/fs/cgroup/pids/agentsmith-tools" : "/sys/fs/cgroup/agentsmith-tools"; let events = "";
    for (let i = 0; i < 150 && !/^max [1-9]/m.test(events); i++) {
      await new Promise((res) => setTimeout(res, 200));
      try { events = readdirSync(dir).filter((n) => n.startsWith("run-")).map((n) => { try { return readFileSync(join(dir, n, "pids.events"), "utf8"); } catch { return ""; } }).join("\n"); } catch { /* not yet */ }
    }
    const r = await pending;
    console.log("fork bomb probe:", JSON.stringify({ out: r.stdout.trim(), pids_events: events.trim(), timedOut: r.timedOut, uid: r.sandbox?.uid, cgroup: r.sandbox?.cgroup }));
    expect(r.stdout).toMatch(/^REFUSED (\d+) 11/); expect(Number(/REFUSED (\d+)/.exec(r.stdout)![1])).toBeLessThan(24);
    expect(events).toMatch(/^max [1-9]/m);
    expect(uidAlive(r.sandbox!.uid)).toBe(false);
    for (const d of cgroupDirs(mode!, r.sandbox!.cgroup!)) expect(existsSync(d)).toBe(false);
  }, 60_000);

  it("the process limit triggers", async () => {
    const r = await sb(`import subprocess\nn = 0\ntry:\n    for _ in range(200): subprocess.Popen(["sleep", "30"]); n += 1\nexcept OSError as e: print("REFUSED", n, e.errno)`, { limits: { pids: 32 } });
    console.log("pids probe:", r.stdout.trim());
    expect(r.stdout).toMatch(/^REFUSED (\d+) 11/); expect(Number(/REFUSED (\d+)/.exec(r.stdout)![1])).toBeLessThan(32);
  });

  it("the disk limit triggers, and the snapshot is read-only", async () => {
    const r = await sb(`import errno\ntry: open("/agentsmith-snapshot/x", "w")\nexcept OSError as e: print("SNAPSHOT", errno.errorcode[e.errno])\ntry:\n    with open("/agentsmith-work/big", "wb") as f:\n        for _ in range(200): f.write(b"0" * 1024 * 1024)\n    print("WROTE")\nexcept OSError as e: print("DISK", errno.errorcode[e.errno])`, { limits: { diskBytes: 32 * 1024 * 1024 } });
    console.log("disk probe:", r.stdout.trim().replace(/\n/g, "; "));
    expect(r.stdout).toContain("SNAPSHOT EROFS"); expect(r.stdout).toMatch(/DISK (ENOSPC|EFBIG)/); expect(r.stdout).not.toContain("WROTE");
  });

  it("workspaces are not shared: a file one run writes is not visible to the next; each run has its own uid", async () => {
    const a = await sb(`open("/agentsmith-work/marker", "w").write("a"); open("/tmp/marker", "w").write("a"); import os; print(os.getuid())`);
    const b = await sb(`import os, json; print(json.dumps({"work": os.listdir("/agentsmith-work"), "tmp": os.listdir("/tmp"), "uid": os.getuid()}))`);
    const o = JSON.parse(b.stdout.trim()); console.log("workspace probe:", JSON.stringify({ first_uid: Number(a.stdout.trim()), second: o }));
    expect(o.work).toEqual(["home"]); expect(o.tmp).toEqual([]); expect(o.uid).not.toBe(Number(a.stdout.trim()));
    expect(readdirSync(src)).toEqual(["A.sol"]); // nothing written into the materialised snapshot on the host
  });
});
