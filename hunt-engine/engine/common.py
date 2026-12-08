import json, os, re, shutil, subprocess, time, signal, datetime
from pathlib import Path

ENGINE_ROOT = Path(__file__).resolve().parent.parent
TOOLS_BIN = ENGINE_ROOT / "tools-bin"
LIB_DEFAULT = Path("/home/box/hunt-library")
SLITHER_PY = Path.home() / ".local/share/uv/tools/slither-analyzer/bin/python"

def tool_env():
    env = dict(os.environ)
    extra = [str(TOOLS_BIN), str(Path.home() / ".foundry/bin"), str(Path.home() / ".local/bin"),
             str(Path.home() / ".cargo/bin"), str(ENGINE_ROOT / "opt/solvers")]
    env["PATH"] = ":".join(extra + [env.get("PATH", "")])
    env.setdefault("FOUNDRY_DISABLE_NIGHTLY_WARNING", "1")
    env.setdefault("FOUNDRY_DISABLE_CODE_SIZE_LIMIT", "true")  # v1.3: match Medusa/Echidna (codeSizeCheckDisabled); harnesses deploy >24KB contracts
    env["NO_COLOR"] = "1"
    # never forward RPC / API keys to tools; engine is offline-only
    for k in list(env):
        if re.search(r"(RPC|ETHERSCAN|API_KEY|CERTORAKEY|ANTHROPIC|OPENAI|XAI)", k, re.I):
            env.pop(k, None)
    return env

def now_iso():
    return datetime.datetime.now().astimezone().isoformat(timespec="seconds")

class Run:
    """Holds run-folder paths, logging, timings and tool status."""
    def __init__(self, run_dir: Path, cfg: dict):
        self.dir = Path(run_dir)
        self.cfg = cfg
        for sub in ["logs", "stage0", "stage1", "stage2", "stage3", "stage4", "ai-tasks", "repro"]:
            (self.dir / sub).mkdir(parents=True, exist_ok=True)
        self.state_file = self.dir / "run.json"
        if self.state_file.exists():
            self.state = json.loads(self.state_file.read_text())
            self.state["cfg"].update(cfg)
        else:
            self.state = {"cfg": cfg, "started": now_iso(), "stages": {}, "tools": {}, "notes": []}
        self.ws = self.dir / "workspace"
        self.deadline = None

    def save(self):
        self.state_file.write_text(json.dumps(self.state, indent=2, default=str))

    def log(self, msg):
        line = f"[{datetime.datetime.now().strftime('%H:%M:%S')}] {msg}"
        print(line, flush=True)
        with open(self.dir / "logs" / "engine.log", "a") as f:
            f.write(line + "\n")

    def note(self, msg):
        self.state["notes"].append(msg); self.log("NOTE: " + msg); self.save()

    def tool(self, name, **kw):
        t = self.state["tools"].setdefault(name, {})
        t.update(kw); self.save(); return t

    def remaining(self):
        return None if self.deadline is None else max(0, self.deadline - time.time())

    def sh(self, cmd, logname, cwd=None, timeout=None, env=None, shell=False, input_text=None):
        """Run a command, tee to logs/<logname>.log, return (rc, seconds, output_tail)."""
        logp = self.dir / "logs" / f"{logname}.log"
        cwd = str(cwd or self.ws)
        e = env or tool_env()
        t0 = time.time()
        with open(logp, "a") as lf:
            lf.write(f"\n$ (cwd={cwd}) {cmd if isinstance(cmd, str) else ' '.join(map(str, cmd))}\n# started {now_iso()} timeout={timeout}\n")
            lf.flush()
            try:
                p = subprocess.Popen(cmd, cwd=cwd, env=e, stdout=lf, stderr=subprocess.STDOUT,
                                     shell=shell, start_new_session=True,
                                     stdin=subprocess.PIPE if input_text else subprocess.DEVNULL, text=True)
                if input_text:
                    p.stdin.write(input_text); p.stdin.close()
                rc = p.wait(timeout=timeout)
            except subprocess.TimeoutExpired:
                try:
                    os.killpg(p.pid, signal.SIGINT); p.wait(timeout=20)
                except Exception:
                    try: os.killpg(p.pid, signal.SIGKILL)
                    except Exception: pass
                rc = "timeout"
            except FileNotFoundError as ex:
                lf.write(f"# not found: {ex}\n"); rc = 127
            dt = round(time.time() - t0, 1)
            lf.write(f"# finished rc={rc} after {dt}s\n")
        return rc, dt, tail(logp, 60)

def tail(p, n=60):
    try:
        with open(p, errors="replace") as f:
            return "".join(f.readlines()[-n:])
    except FileNotFoundError:
        return ""

def which(b):
    return shutil.which(b, path=tool_env()["PATH"])

def read_json(p, default=None):
    try: return json.loads(Path(p).read_text())
    except Exception: return default

def write_json(p, obj):
    Path(p).parent.mkdir(parents=True, exist_ok=True)
    Path(p).write_text(json.dumps(obj, indent=2, default=str))

def resources():
    import multiprocessing
    mem_gb = 0
    try:
        for l in open("/proc/meminfo"):
            if l.startswith("MemAvailable"): mem_gb = int(l.split()[1]) // (1024 * 1024)
    except Exception: pass
    st = os.statvfs(str(ENGINE_ROOT))
    return {"nproc": multiprocessing.cpu_count(), "mem_avail_gb": mem_gb,
            "disk_free_gb": st.f_bavail * st.f_frsize // (1024 ** 3)}


# v1.5 (TSK, 8 Dec 2026): zero finds and zero confirmations across Brix, Megapot and Olas. Not deleted: off unless
# asked for with `--enable-tool <name>` (repeatable) or `--enable-tool all`.
OFF_BY_DEFAULT = ["ityfuzz", "order_swap", "forge-symbolic"]
ON_NOTICE = ["halmos", "shadow_ledger", "fork_diff"]     # one more blind contest, then the same treatment

def tool_on(cfg, name):
    en = cfg.get("enable_tools") or []
    return name not in OFF_BY_DEFAULT or name in en or "all" in en
