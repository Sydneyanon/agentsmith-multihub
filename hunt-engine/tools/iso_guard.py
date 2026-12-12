#!/usr/bin/env python3
"""PreToolUse guard for isolated agent runs (capped_agent.py). argv[1]=ROOT, argv[2]=log.

Same isolation as the LW-1 reviewer guard: Read/Glob/Grep/Write/Edit only inside ROOT; Bash only with every absolute
path inside ROOT (or the forge/solc toolchain), no "..", no network, no interpreters, no reference to experiment
material. Two changes after the Stakehouse re-test, attempt 1 (checker-v3/RETEST-ATTEMPT1.md):
- a Bash command no longer has to start with `cd ROOT`. The run starts in ROOT and the guard denies every way out
  (`cd /...`, `cd -`, `..`, `~`, $HOME, absolute paths outside ROOT), so the shell's directory stays inside ROOT;
- every denial names the exact rule broken, so the agent can correct the command.
"""
import json, os, re, sys

TOOLCHAIN = ('/root/.foundry/', '/root/.svm/', '/usr/bin/', '/bin/', '/usr/local/bin/', '/dev/null', '/root/.foundry')
BAD = ['lw1-set', 'lw1-run', 'lw1-arms/map', 'KEY', 'NOTES', 'wt-integ', 'wt-hunt', 'practice', 'hunt-library', 'scratchpad/', 'claude-0',
       'curl', 'wget', 'git ', 'pip', 'npm', 'npx', 'yarn', 'ssh', 'scp', 'nc ', 'http:', 'https:', 'python', 'node ', 'perl', 'ruby',
       '~', '$HOME', '${HOME', '..', 'sudo', 'env ', 'printenv', 'cast ', 'anvil', 'chisel', '--fork-url', '--rpc-url', 'eval ', 'source ', 'bash -c', 'sh -c']


def decide(root, t, ti):
    root = os.path.realpath(root)

    def inside(p):
        if not p:
            return False
        r = os.path.realpath(p if os.path.isabs(p) else os.path.join(root, p))
        return r == root or r.startswith(root + os.sep)

    if t in ('Read', 'Glob', 'Grep', 'Write', 'Edit'):
        p = ti.get('file_path') or ti.get('path')
        if not p:
            return False, f'{t} needs an absolute path under {root}'
        if not inside(p):
            return False, f'{t} path {p} is outside {root}'
        if '..' in str(ti.get('pattern', '')) + str(ti.get('glob', '')):
            return False, f'{t} pattern contains ".."'
        return True, f'{t} {p}'
    if t == 'Bash':
        c2 = ti.get('command', '').replace(root, 'ROOT')
        hits = [b for b in BAD if b in c2]
        if hits:
            return False, f'Bash command contains forbidden text {hits}'
        paths = re.findall(r'(?:^|(?<=[\s\'"=(<>|;&`]))(/[^\s\'";|&<>()`]*)', c2)
        outside = [p for p in paths if not p.startswith(TOOLCHAIN)]
        if outside:
            return False, f'Bash command names paths outside {root}: {outside[:3]}'
        if re.search(r'\bcd\s+(/|-)', c2.replace('cd ROOT', '')):
            return False, f'Bash command changes directory outside {root}'
        return True, 'Bash ok'
    if t == 'SubagentHandback':
        return True, 'handback'
    return False, f'tool {t} is not allowed'


def main():
    root, log = sys.argv[1], sys.argv[2]
    d = json.load(sys.stdin)
    t, ti = d.get('tool_name', ''), d.get('tool_input', {}) or {}
    ok, why = decide(root, t, ti)
    with open(log, 'a') as f:
        f.write(json.dumps({'tool': t, 'ok': ok, 'what': why, 'cmd': (ti.get('command') or '')[:300]}) + '\n')
    if ok:
        return 0
    print(f'Denied by isolation guard: {why}. Rules: stay inside {os.path.realpath(root)} (relative paths are fine, the '
          f'shell starts there); no "..", no absolute paths elsewhere except /root/.foundry; no network, interpreters or git.',
          file=sys.stderr)
    return 2


if __name__ == '__main__':
    sys.exit(main())
