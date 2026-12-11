#!/usr/bin/env python3
"""PreToolUse guard for LW-1 reviewer runs. argv[1]=ROOT (the run dir), argv[2]=log. Read/Glob/Grep/Write/Edit only
inside ROOT. Bash only if every absolute path is inside ROOT (or the forge/solc toolchain), with no parent-dir escape,
no network, no interpreters and no reference to experiment material. Everything else denied."""
import json, os, re, sys
root = os.path.realpath(sys.argv[1]); log = sys.argv[2]
d = json.load(sys.stdin); t = d.get('tool_name', ''); ti = d.get('tool_input', {}) or {}
def inside(p):
    if not p: return False
    r = os.path.realpath(p if os.path.isabs(p) else os.path.join(root, p))
    return r == root or r.startswith(root + os.sep)
TOOLCHAIN = ('/root/.foundry/', '/root/.svm/', '/usr/bin/', '/bin/', '/usr/local/bin/', '/dev/null', '/root/.local/bin/forge', '/root/.foundry')
BAD = ['lw1-set', 'lw1-run', 'lw1-arms/map', 'KEY', 'NOTES', 'wt-integ', 'wt-hunt', 'practice', 'hunt-library', 'scratchpad/', 'claude-0',
       'curl', 'wget', 'git ', 'pip', 'npm', 'npx', 'yarn', 'ssh', 'scp', 'nc ', 'http:', 'https:', 'python', 'node ', 'perl', 'ruby',
       '~', '$HOME', '${HOME', '..', 'sudo', 'env ', 'printenv', 'cast ', 'anvil', 'chisel', '--fork-url', '--rpc-url', 'eval ', 'source ', 'bash -c', 'sh -c']
ok, why = False, ''
if t in ('Read', 'Glob', 'Grep', 'Write', 'Edit', 'NotebookEdit'):
    p = ti.get('file_path') or ti.get('path') or ti.get('notebook_path')
    if t in ('Glob', 'Grep') and not p: p = None
    ok = bool(p) and inside(p) and '..' not in str(ti.get('pattern', '')) and '..' not in str(ti.get('glob', ''))
    why = f'{t} {p}'
elif t == 'Bash':
    c = ti.get('command', '')
    c2 = c.replace(root, 'ROOT')
    hits = [b for b in BAD if b in c2]
    paths = [m for m in re.findall(r'(?:^|(?<=[\s\'"=(<>|;&`]))(/[^\s\'";|&<>()`]*)', c2)]
    outside = [p for p in paths if not p.startswith(TOOLCHAIN)]
    ok = c2.lstrip().startswith('cd ROOT') and not hits and not outside and 'cd /' not in c2.replace('cd ROOT', '') and 'cd -' not in c2
    why = f'Bash bad={hits} outside={outside[:3]}'
elif t == 'SubagentHandback':
    ok = True; why = 'handback'
else:
    why = f'{t} (tool not allowed)'
with open(log, 'a') as f: f.write(json.dumps({'tool': t, 'ok': ok, 'what': why, 'cmd': (ti.get('command') or '')[:300]}) + '\n')
if ok: sys.exit(0)
print(f'Denied by reviewer isolation guard: {why}. Work only inside {root} with absolute paths under it; no network, no interpreters, no "..".', file=sys.stderr)
sys.exit(2)
