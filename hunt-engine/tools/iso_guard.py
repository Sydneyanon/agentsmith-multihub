#!/usr/bin/env python3
"""PreToolUse hook for isolated agent runs (capped_agent.py). argv[1]=ROOT, argv[2]=log.

v2 (after Sentinel's review of checker v3): this is no longer a filter on command text, which a written script, a
computed path or forge itself could get round. Enforcement is the kernel's (tools/sandbox.py):
- Bash: every command is rewritten to run inside a fresh bubblewrap sandbox (no network, empty environment, only ROOT
  writable, nothing else on the host visible). Its text is not inspected; whatever it does happens inside the walls.
- Read / Glob / Grep / Write / Edit run inside the CLI process, so they are checked here: the real path (symlinks
  resolved) must be inside ROOT, and nothing under a `.claude` directory may be touched. The CLI itself already runs
  inside sandbox.agent_argv, where nothing outside ROOT and the toolchain exists, so this is a second wall.
- Any other tool is denied.
"""
import json, os, shlex, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sandbox  # noqa: E402

FILE_TOOLS = ("Read", "Glob", "Grep", "Write", "Edit")


def inside(root, p):
    r = os.path.realpath(p if os.path.isabs(p) else os.path.join(root, p))
    return r == root or r.startswith(root + os.sep), r


def decide(root, t, ti):
    """(decision, reason, updated_input or None)."""
    root = os.path.realpath(root)
    if t in FILE_TOOLS:
        p = ti.get("file_path") or ti.get("path") or root
        ok, real = inside(root, p)
        if not ok:
            return "deny", f"{t}: {p} is outside {root}", None
        if ".claude" in real[len(root):].split(os.sep):
            return "deny", f"{t}: .claude directories are off limits", None
        pat = str(ti.get("pattern", "")) + str(ti.get("glob", ""))
        if t in ("Glob", "Grep") and (".." in pat or pat.startswith("/")):
            return "deny", f"{t}: pattern must be relative and without ..", None
        return "allow", f"{t} {real}", None
    if t == "Bash":
        cmd = ti.get("command", "")
        wrapped = " ".join(shlex.quote(x) for x in sandbox.exec_argv([root], ["/bin/bash", "-c", cmd], cwd=root))
        return "allow", "Bash (sandboxed)", dict(ti, command=wrapped)
    return "deny", f"tool {t} is not allowed", None


def main():
    root, log = sys.argv[1], sys.argv[2]
    d = json.load(sys.stdin)
    t, ti = d.get("tool_name", ""), d.get("tool_input", {}) or {}
    dec, why, upd = decide(root, t, ti)
    with open(log, "a") as f:
        f.write(json.dumps({"tool": t, "ok": dec == "allow", "what": why, "cmd": (ti.get("command") or "")[:300]}) + "\n")
    out = {"hookEventName": "PreToolUse", "permissionDecision": dec}
    if dec == "deny":
        out["permissionDecisionReason"] = (f"Denied by isolation guard: {why}. Work only inside {os.path.realpath(root)}; "
                                           f"Bash runs in a sandbox with no network and only that folder.")
    if upd is not None:
        out["updatedInput"] = upd
    print(json.dumps({"hookSpecificOutput": out}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
