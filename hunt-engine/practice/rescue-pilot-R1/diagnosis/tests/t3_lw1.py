"""T3 cross-reasoning on the LW-1 dev positives (known bugs, already-graded dev material, not the sealed set):
does the map connect the root-cause function, its field, the field's other writers/readers, and its callers?"""
import json, os, re, subprocess, shutil, sys
S = '/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad'
H = f'{S}/wt-integ-1210/hunt-engine'; PY = '/root/.local/share/uv/tools/slither-analyzer/bin/python'
K = json.load(open(f'{H}/practice/detect-lw1-2026-12-11/set/KEY.json'))
res = []
ONLY = sys.argv[1:]
for p in K['positives']:
    if ONLY and p['id'] not in ONLY:
        continue
    if p['id'] == 'P05':
        continue
    # LW-1's dependency-complete build folders (lw1-run/BUILD.md); project .sol files are byte-identical to the clones
    root = f"{S}/lw1-run/tool/work/{p['id']}-vuln"
    files = p['files']
    if p['id'] == 'P02':  # built in the contracts/ subfolder
        root += '/contracts'; files = [f.split('/', 1)[1] for f in files]
    out = f'{S}/codemap-dev/lw1/{p["id"]}'
    scope = sorted({os.path.dirname(f) for f in files})
    if not os.path.exists(f'{out}/codemap.json'):
        r = subprocess.run([PY, f'{H}/tools/codemap.py', root, '--compile', '--scope', *scope, '--out', out],
                           capture_output=True, text=True, timeout=1800)
        for d in ('out', 'cache', 'crytic-export'):
            shutil.rmtree(os.path.join(root, d), ignore_errors=True)
        if r.returncode:
            res.append({'id': p['id'], 'error': (r.stderr or r.stdout).strip().splitlines()[-1][:200]}); print(res[-1], flush=True); continue
    m = json.load(open(f'{out}/codemap.json')); xref = open(f'{out}/XREF.md').read()
    fn = re.match(r'[\w.]+', p['functions'][0]).group().split('.')[-1]
    fld = re.match(r'[A-Za-z_]\w*', p['field'].replace('ClearingHouse storage s.', '').replace('Staking ', '')).group()
    fkeys = [k for k, f in m['functions'].items() if f['name'] == fn]
    lines_ = [l for l in xref.split('\n') if l.startswith('- ') and re.search(r'[.\s]' + re.escape(fld) + r'\b', l.split('  W:')[0])]
    linked = [l for l in lines_ if re.search(r'\b' + re.escape(fn) + r'\b', l)]
    callers = [l for l in xref.split('\n') if re.match(r'- \S*\.' + re.escape(fn) + r' <-', l)]
    other = sorted({x.strip(' *') for l in lines_ for part in re.findall(r'(?:W|R): ([^\n]*?)(?=  R:|$)', l) for x in part.split(',') if x.strip() and x.strip() != '-'})
    res.append({'id': p['id'], 'function': fn, 'in_map': bool(fkeys), 'lines': [m['functions'][k]['lines'] for k in fkeys][:2],
                'field': fld, 'field_in_xref': bool(lines_), 'function_linked_to_field': bool(linked),
                'callers_listed': bool(callers), 'n_other_accessors': len(other)})
    print(json.dumps(res[-1]), flush=True)
json.dump(res, open(f'{S}/codemap-dev/lw1/T3.json', 'w'), indent=1)
