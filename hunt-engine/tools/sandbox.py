#!/usr/bin/env python3
"""Kernel-enforced sandboxes (bubblewrap) for isolated agents and for running agent-written forge tests.

Replaces the courtesy guard (TSK, 12 Dec 2026: "replace the courtesy sandbox guard with enforcement the agent cannot
bypass"). Nothing here inspects command text: the sandbox decides what exists and what is reachable, so a written script,
a computed path, an interpreter or forge's own ffi / file cheatcodes all run inside the same walls.

  exec_argv(rw, ...)   one command (an agent's Bash call, or a forge run by the checker): no network (own network
                       namespace), own IPC / UTS namespaces, empty environment except PATH / HOME / the given vars,
                       filesystem = /usr, the forge toolchain and solc read-only, `rw` read-write, a private /tmp.
                       Nothing else on the host exists inside.
  agent_argv(rw, ...)  the whole `claude` CLI of an isolated run: same filesystem walls plus what the CLI needs to start
                       (its binary, CA bundle, DNS files, the guard script), own PID namespace, network shared (the CLI
                       must reach the model API; its Bash calls get no network because the guard wraps each one in
                       exec_argv), environment = only the variables passed (no secrets).

Every agent Bash call therefore runs two walls deep: inside agent_argv, then inside exec_argv.
"""
import os, shutil

BWRAP = shutil.which("bwrap") or "/usr/bin/bwrap"
TOOLCHAIN_RO = ("/root/.foundry", "/root/.svm")
PATH = "/usr/local/bin:/usr/bin:/bin:/root/.foundry/bin"


def _toolchain_link_targets():
    """solc binaries installed as symlinks to files elsewhere (e.g. /root/.cache/...): bind just those files read-only."""
    out = []
    for d in TOOLCHAIN_RO:
        for base, _, files in os.walk(d):
            for f in files:
                p = os.path.join(base, f)
                if os.path.islink(p):
                    t = os.path.realpath(p)
                    if os.path.isfile(t) and not any(t.startswith(x + "/") for x in TOOLCHAIN_RO):
                        out.append(t)
    return sorted(set(out))


def _base(rw, ro=()):
    a = ["--die-with-parent", "--new-session", "--clearenv",
         "--ro-bind", "/usr", "/usr", "--symlink", "usr/bin", "/bin", "--symlink", "usr/sbin", "/sbin",
         "--symlink", "usr/lib", "/lib", "--symlink", "usr/lib64", "/lib64",
         "--dev", "/dev", "--tmpfs", "/tmp"]
    for d in TOOLCHAIN_RO + tuple(ro):
        if os.path.exists(d):
            a += ["--ro-bind", d, d]
    for t in _toolchain_link_targets():
        a += ["--ro-bind", t, t]
    for d in rw:
        a += ["--bind", d, d]
    return a


def exec_argv(rw, cmd, cwd=None, env=None, ro=(), proc_ro=True):
    """argv running `cmd` (a list) with no network, inside `rw` (list of read-write dirs). proc_ro: bind the
    surrounding /proc read-only (works nested inside agent_argv, where a fresh /proc cannot be mounted)."""
    rw = [os.path.realpath(d) for d in rw]
    a = [BWRAP, "--unshare-net", "--unshare-ipc", "--unshare-uts"] + _base(rw, ro)
    a += ["--ro-bind", "/proc", "/proc"] if proc_ro else ["--proc", "/proc"]
    for k, v in {"PATH": PATH, "HOME": "/root", "LANG": "C.UTF-8", **(env or {})}.items():
        a += ["--setenv", k, str(v)]
    a += ["--chdir", os.path.realpath(cwd or rw[0])]
    return a + ["--"] + list(cmd)


def agent_argv(rw, cmd, env, ro=(), cwd=None, home="/home/agent", files=()):
    """argv running the agent CLI `cmd`: filesystem walls of exec_argv plus the read-only paths in `ro`, a private
    empty HOME, own PID namespace and a fresh /proc; network shared (model API); environment = `env` only.
    `files`: (source, destination) pairs bound read-only after HOME is made (the CLI's sign-in file)."""
    rw = [os.path.realpath(d) for d in rw]
    a = [BWRAP, "--unshare-pid", "--unshare-ipc", "--unshare-uts"] + _base(rw, ro)
    a += ["--proc", "/proc", "--tmpfs", home]
    for src, dst in files:
        a += ["--ro-bind", src, dst]
    for k, v in {"PATH": PATH, **env, "HOME": home}.items():
        a += ["--setenv", k, str(v)]
    a += ["--chdir", os.path.realpath(cwd or rw[0])]
    return a + ["--"] + list(cmd)


def available():
    return os.path.exists(BWRAP)
