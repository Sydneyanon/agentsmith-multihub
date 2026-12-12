#!/usr/bin/env python3
"""Case-preparation completeness check (improve-1, finding B/C). Lists the external types that in-scope code calls
(`ext:` / `ext*:` in the code map) and says whether the workspace holds a concrete contract implementing each one,
outside test/ and mocks. A type with no implementation means reviewers cannot run or read that dependency: the case
is PARTIAL, and the report names what is missing. Standard library types (ERC20, OpenZeppelin, forge-std) are listed
separately as 'library'.
Usage: completeness.py WORKSPACE MAP.md [--json OUT]"""
import json, re, sys
from pathlib import Path

LIBRARY = re.compile(r'^(I?ERC(20|721|1155|4626)\w*|IERC20Metadata|SafeERC20|IERC165|Address|Math|SafeCast|Strings|IAccessControl\w*|IWETH\w*|AggregatorV3Interface)$')
ws, mp = Path(sys.argv[1]), Path(sys.argv[2])
calls = {}   # type -> set of called function names
for line in mp.read_text().splitlines():
    for grp in re.findall(r'\bext\*?:([^|]+)', line):
        for t in grp.split(','):
            t = t.strip()
            if '.' in t:
                ty, fn = t.split('.', 1)
                calls.setdefault(ty, set()).add(fn.strip())
defined = set()   # function names defined in concrete contracts or libraries (any non-interface body)
for p in ws.rglob('*.sol'):
    s = str(p.relative_to(ws))
    if not p.is_file() or any(x in s.lower() for x in ('/test/', 'test/', 'mock', 'script/')):
        continue
    t = p.read_text(errors='ignore')
    for blk in re.finditer(r'^\s*(?:abstract\s+)?(contract|library)\s+\w+[^{]*\{', t, re.M):
        body = t[blk.end():blk.end() + 200000]
        depth, i = 1, 0
        while i < len(body) and depth:
            depth += {'{': 1, '}': -1}.get(body[i], 0); i += 1
        defined.update(re.findall(r'\bfunction\s+(\w+)', body[:i]))
        # public state variables are getters too
        defined.update(re.findall(r'\bpublic\b[^;=(]*?\b(\w+)\s*[;=]', body[:i]))
rows = []
for ty, fns in sorted(calls.items(), key=lambda x: -len(x[1])):
    miss = sorted(f for f in fns if f not in defined)
    status = 'library' if LIBRARY.match(ty) else ('MISSING' if miss else 'present')
    rows.append({'type': ty, 'functions_called': len(fns), 'status': status, 'missing_functions': miss})
missing = [r for r in rows if r['status'] == 'MISSING']
print(f"external types called: {len(rows)}; present {sum(r['status']=='present' for r in rows)}; "
      f"library {sum(r['status']=='library' for r in rows)}; MISSING {len(missing)} -> {'PARTIAL' if missing else 'COMPLETE'}")
for r in missing:
    print(f"  MISSING {r['type']}: no implementation of {', '.join(r['missing_functions'][:8])}")
if '--json' in sys.argv:
    Path(sys.argv[sys.argv.index('--json') + 1]).write_text(json.dumps(rows, indent=1))
