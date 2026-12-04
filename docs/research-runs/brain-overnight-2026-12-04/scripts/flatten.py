"""Flatten one recovered contract (Sourcify sources) into a single Solidity file: the main file and everything it imports, in
dependency order, import statements removed, one SPDX line and the main file's pragmas kept. Pure text; no compiler."""
import json, os, re, posixpath, sys
IMP = re.compile(r'^\s*import\s+[^;]*?["\']([^"\']+)["\'][^;]*;', re.M | re.S)
def flatten(base):
    meta = json.load(open(f'{base}/meta.json')); comp = meta.get('compilation') or {}
    keys = list(meta['files']); src = {k: open(f'{base}/src/{k}', errors='replace').read() for k in keys}
    main = (comp.get('fullyQualifiedName') or '').rsplit(':', 1)[0]; main = re.sub(r'[^\w./@-]', '_', main).lstrip('/').replace('..', '_')
    if main not in src: return None, 'main file not among the sources'
    rem = sorted([r.split('=', 1) for r in ((comp.get('compilerSettings') or {}).get('remappings') or []) if '=' in r], key=lambda x: -len(x[0].split(':')[-1]))
    def resolve(frm, p):
        if p.startswith('.'): q = posixpath.normpath(posixpath.join(posixpath.dirname(frm), p))
        else:
            q = p
            for a, b in rem:
                a = a.split(':')[-1]
                if p.startswith(a): q = b + p[len(a):]; break
        q = q.lstrip('/')
        if q in src: return q
        c = [k for k in src if k.endswith('/' + q.split('/')[-1]) and k.endswith(q.lstrip('./'))] or [k for k in src if posixpath.basename(k) == posixpath.basename(q)]
        return c[0] if len(c) == 1 else None
    order, seen, missing = [], set(), []
    def visit(k):
        if k in seen: return
        seen.add(k)
        for p in IMP.findall(src[k]):
            r = resolve(k, p)
            if r: visit(r)
            else: missing.append(p)
        order.append(k)
    visit(main)
    pr = re.findall(r'^\s*pragma\s+(?:solidity|experimental|abicoder)[^;]*;', src[main], re.M)
    lic = (meta.get('spdx') or ['UNLICENSED'])[0]
    body = []
    for k in order:
        t = IMP.sub('', src[k]); t = re.sub(r'^\s*pragma\s+[^;]*;', '', t, flags=re.M); t = re.sub(r'//\s*SPDX-License-Identifier:[^\n]*', '', t)
        body.append(f'// ---- {k} ----\n{t.strip()}\n')
    out = f'// SPDX-License-Identifier: {lic}\n' + '\n'.join(p.strip() for p in pr) + '\n\n' + '\n'.join(body)
    return {'text': out, 'main': main, 'contract': comp.get('name'), 'compiler': comp.get('compilerVersion'), 'files_used': len(order), 'unresolved_imports': missing}, None
if __name__ == '__main__':
    r, err = flatten(sys.argv[1]); print(err or {k: v for k, v in r.items() if k != 'text'}); print(r['text'][:400] if r else '')
