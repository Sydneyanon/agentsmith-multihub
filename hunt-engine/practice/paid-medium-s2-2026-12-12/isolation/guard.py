#!/usr/bin/env python3
"""PreToolUse guard for isolated judges. argv[1] = the judge's ROOT. Allows Read/Glob/Grep only inside ROOT and Write
only to ROOT/verdict.json. Everything else is denied (exit 2). Every decision is logged to ROOT/../guard-<name>.log."""
import json, os, sys
root = os.path.realpath(sys.argv[1]); log = os.path.realpath(sys.argv[2])
d = json.load(sys.stdin); t = d.get('tool_name', ''); ti = d.get('tool_input', {}) or {}
def inside(p):
    if not p: return False
    r = os.path.realpath(p if os.path.isabs(p) else os.path.join(root, p))
    return r == root or r.startswith(root + os.sep), r
ok, why = False, ''
if t in ('Read', 'Glob', 'Grep'):
    p = ti.get('file_path') if t == 'Read' else ti.get('path')
    res = inside(p) if p else (False, None)
    ok = res[0]; why = f'{t} {res[1]}'
    if t == 'Glob' and '..' in str(ti.get('pattern', '')): ok = False
elif t == 'Write':
    p = ti.get('file_path', ''); r = os.path.realpath(p) if p else ''
    ok = r == os.path.join(root, 'verdict.json'); why = f'Write {r}'
elif t == 'SubagentHandback':
    ok = True; why = 'SubagentHandback (report to orchestrator, no file access)'
else:
    why = f'{t} (tool not allowed)'
with open(log, 'a') as f: f.write(json.dumps({'tool': t, 'ok': ok, 'what': why}) + '\n')
if ok: sys.exit(0)
print(f'Denied by judge isolation guard: {why}. Only files inside {root} may be read, and only {root}/verdict.json written.', file=sys.stderr)
sys.exit(2)
