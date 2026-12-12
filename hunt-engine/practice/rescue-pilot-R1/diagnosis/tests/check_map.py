"""T1 completeness: every `function|modifier NAME` declared in an in-scope source file (comments blanked) is in the map
for that file. T2 line ranges: the map's start line holds that declaration and the range is inside the file."""
import json, os, re, sys
ws, cm, scope = sys.argv[1], sys.argv[2], sys.argv[3]
m = json.load(open(os.path.join(cm, 'codemap.json')))
sc = json.load(open(scope)); files = sc if isinstance(sc, list) else sc.get('files', [])
def blank(s):
    s = re.sub(r'/\*.*?\*/', lambda x: re.sub(r'[^\n]', ' ', x.group()), s, flags=re.S)
    return re.sub(r'//[^\n]*', '', s)
bym = {}
for k, f in m['functions'].items():
    bym.setdefault(f['file'], []).append(f)
miss, badline, total = [], [], 0
for fn in files:
    p = os.path.join(ws, fn)
    if not os.path.isfile(p): continue
    raw = open(p, errors='replace').read(); src = blank(raw).split('\n')
    decl = [(i + 1, mt.group(2)) for i, l in enumerate(src) for mt in [re.search(r'\b(function|modifier)\s+(\w+)\s*\(', l)] if mt]
    decl += [(i + 1, nm) for i, l in enumerate(src) for nm in ('constructor', 'receive', 'fallback') if re.search(r'^\s*' + nm + r'\s*\(', l)]
    have = bym.get(os.path.normpath(fn), [])
    for ln, name in decl:
        total += 1
        ok = [f for f in have if f['name'] == name and f['lines'][0] <= ln <= f['lines'][1]]
        if not ok:
            # interface/abstract declarations without a body are not in the map by design
            body = '\n'.join(src[ln - 1: ln + 6])
            if re.search(r'\)[^{;]*;', body.split('{')[0]) and '{' not in body.split(';')[0]:
                total -= 1; continue
            miss.append(f'{fn}:{ln} {name}')
    for f in have:
        lo, hi = f['lines']
        if not (1 <= lo <= hi <= len(src)) or (f['name'] not in src[lo - 1] and not any(f['name'] in x for x in src[lo - 1: lo + 2]) and not f['name'].startswith('slither')):
            badline.append(f"{fn}:{lo} {f['name']}")
print(json.dumps({'declared_with_body': total, 'missing': len(miss), 'missing_examples': miss[:8], 'bad_ranges': len(badline), 'bad_examples': badline[:8]}))
