"""Build the raw corpus (texts stay in scratch) from cloned Sherlock judging repos, Code4rena findings/validation
repos and Code4rena report pages. Writes work/corpus.jsonl (one row per submission, text path, no text) and
work/comments.jsonl (judge / sponsor / escalation comments)."""
import json, re, glob, os, hashlib, csv, datetime as D
from pathlib import Path
S = Path('/tmp/claude-0/s/809855045107/scratchpad')
RAW, W = S / 'raw', S / 'work'
TX = W / 'texts'; TX.mkdir(parents=True, exist_ok=True)
EXC = ["tare", "v4lend", "midnight", "royco", "metric", "dreusd", "vault-v2", "olas", "autonolas", "brix", "megapot", "althea",
       "ramses", "usx", "cap", "mantra", "monetrix", "karak", "wildcat", "munchables", "loopfi", "basin", "pump", "woofi", "coded-estate"]

def refused(name):
    n = name.lower()
    return any(re.search(r'(^|[^a-z])' + re.escape(w) + r'([^a-z]|$)', n) for w in EXC)

def save(text):
    h = hashlib.sha256(text.encode()).hexdigest()
    (TX / f'{h[:16]}.md').write_text(text)
    return h

rows, comments = [], []
def add(**r):
    r['sha256'] = save(r.pop('text')); r['chars'] = r.pop('chars', None) or (TX / f"{r['sha256'][:16]}.md").stat().st_size
    rows.append(r)

def sev_word(t):
    m = re.search(r'^\s*(high|medium|low|info\w*|critical)\s*$', '\n'.join(t.splitlines()[:6]), re.I | re.M)
    return m.group(1).capitalize() if m else None

# ---------------- Sherlock ----------------
picks = {p['repo'].split('/')[1]: p for p in json.load(open(S / 'sl/picks.json'))}
def sherlock_readme_blocks(readme):
    out = {}
    for b in re.split(r'\n(?=# Issue [HM]-\d+:)', '\n' + readme):
        m = re.match(r'\s*# Issue ([HM])-(\d+):\s*(.*)', b)
        if not m: continue
        src = re.search(r'Source:\s*\S*/issues/(\d+)', b)
        body, _, disc = b.partition('\n## Discussion')
        fb = re.search(r'## Found by\s*\n+([^\n#]*)', b)
        out[src.group(1) if src else f'{m.group(1)}{m.group(2)}'] = dict(fid=f'{m.group(1)}-{int(m.group(2))}', sev='High' if m.group(1) == 'H' else 'Medium',
            title=m.group(3).strip(), body=body, disc=disc, finders=[x.strip() for x in fb.group(1).split(',')] if fb else [])
    return out

def disc_comments(disc):
    parts = re.split(r'\n\*\*([^*\n]{2,40})\*\*\s*\n', '\n' + disc)
    res = []
    for i in range(1, len(parts) - 1, 2):
        res.append((parts[i].strip(), parts[i + 1].strip()))
    return res

for repo, p in picks.items():
    d = RAW / f's-{repo}'
    cname = repo.replace('-judging', '')
    if refused(cname): continue
    year = p['end'][:4]; lang = 'Rust' if 'rs' in p['langs'] and 'sol' not in p['langs'] else ('Solidity' if 'sol' in p['langs'] or not p['langs'] else '+'.join(p['langs']))
    if 'rs' in p['langs'] and 'sol' in p['langs']: lang = 'Solidity+Rust'
    if p['langs'] and 'go' in p['langs'] and 'sol' in p['langs']: lang = 'Solidity+Go'
    readme = (d / 'README.md').read_text(errors='replace') if (d / 'README.md').exists() else json.load(open(S / f"sl/d/{p['id']}.json")).get('report') or ''
    blocks = sherlock_readme_blocks(readme)
    base = dict(platform='Sherlock', contest=cname, contest_id=p['id'], end=p['end'], year=year, lang=lang, lead_judge=None)
    # comments
    for src, b in blocks.items():
        for who, txt in disc_comments(b['disc']):
            comments.append(dict(platform='Sherlock', contest=cname, finding=b['fid'], severity=b['sev'], issue=src, who=who, text=txt[:4000],
                                 url=f"https://github.com/{p['repo']}/issues/{src}"))
    fams = sorted([x for x in d.glob('[0-9]*') if x.is_dir()]) if d.exists() else []
    srcnums = {int(k): k for k in blocks if k.isdigit()}
    used = set()
    for fam in fams:
        files = sorted(fam.glob('*.md'))
        nums = {f: int(re.match(r'\d+', f.name).group(0)) for f in files}
        win = [f for f in files if nums[f] in srcnums]
        valid = bool(win)
        b = blocks[srcnums[nums[win[0]]]] if valid else None
        for f in files:
            t = f.read_text(errors='replace'); n = nums[f]
            if valid:
                role = 'winner' if f == win[0] else 'dup'; used.add(n)
            else:
                role = 'lost-invalid-family'
            add(**base, role=role, family=f'{cname}/{fam.name}', issue=n, finding_id=b['fid'] if b else None,
                severity=b['sev'] if b else 'Invalid', claimed=sev_word(t), url=f"https://github.com/{p['repo']}/issues/{n}", text=t,
                fam_size=len(files), marked_best='best' in f.name)
    for n, k in srcnums.items():
        if n in used: continue
        bb = blocks[k]
        f = d / f'{n:03d}.md'
        if not f.exists(): f = d / f'{n}.md'
        t = f.read_text(errors='replace') if f.exists() else bb['body']
        add(**base, role='winner', family=f'{cname}/{bb["fid"]}', issue=n, finding_id=bb['fid'], severity=bb['sev'],
            claimed=sev_word(t), url=f"https://github.com/{p['repo']}/issues/{n}", text=t, fam_size=len(bb['finders']) or None, readme_only=not f.exists())
    for inv in ('invalid', 'false'):
        for f in sorted((d / inv).glob('*.md')) if (d / inv).exists() else []:
            t = f.read_text(errors='replace'); num = re.match(r'\d+', f.name)
            add(**base, role='lost-invalid', family=None, issue=int(num.group(0)) if num else None, finding_id=None, severity='Invalid',
                claimed=sev_word(t), url=f"https://github.com/{p['repo']}/issues/{int(num.group(0))}" if num else f"https://github.com/{p['repo']}", text=t)

# ---------------- Code4rena ----------------
CM = re.compile(r'^\*\*\[([^\]]+?)\s*\(([^)]*)\)\s*([a-z ,]*?)\]\(([^)]*)\)[^\n]*', re.M)
def c4_blocks(txt):
    out = []
    for b in re.split(r'\n(?=## \[\[?[HM]-\d+\])', '\n' + txt):
        m = re.match(r'\s*## \[\[?([HM])-(\d+)\]\s*(.*?)\]?\((\S+?)\)\s*$', b.split('\n', 2)[1] if b.startswith('\n') else b.split('\n', 1)[0], re.M)
        hdr = b.strip().split('\n', 1)[0]
        m = re.match(r'## \[\[?([HM])-(\d+)\]\s*(.*)', hdr)
        if not m: continue
        title = re.sub(r'\]\((\S+)\)\s*$', '', m.group(3)).strip('[] ')
        url = re.search(r'\]\((\S+)\)\s*$', hdr)
        # cut at next top-level section
        b = re.split(r'\n# ', b, maxsplit=1)[0]
        sub = re.search(r'\*Submitted by (.*?)\*\s*\n', b, re.S)
        links = re.findall(r'/issues/(\d+)|/submissions/(S-\d+)', sub.group(1)) if sub else []
        first = CM.search(b)
        body = b[:first.start()] if first else b
        cms = []
        if first:
            seg = b[first.start():]
            ms = list(CM.finditer(seg))
            for i, mm in enumerate(ms):
                end = ms[i + 1].start() if i + 1 < len(ms) else len(seg)
                cms.append(dict(who=mm.group(1), role=mm.group(2), verb=mm.group(3).strip(), url=mm.group(4), text=seg[mm.end():end].strip()[:4000]))
        out.append(dict(fid=f'{m.group(1)}-{int(m.group(2)):02d}', sev='High' if m.group(1) == 'H' else 'Medium', title=title, url=url.group(1) if url else None,
                        body=body, comments=cms, family_issue_ids=[a or b2 for a, b2 in links]))
    return out

def c4_contest(slug, txt, year, src):
    if refused(slug): return
    langs = set(re.findall(r'\.(sol|rs|go|cairo|move|vy|ts)\b', txt[:200000]))
    lang = 'Rust' if 'rs' in langs and 'sol' not in langs else 'Solidity' if 'sol' in langs and 'rs' not in langs else '+'.join(sorted(langs))
    for b in c4_blocks(txt):
        body = b['body']
        add(platform='Code4rena', contest=slug, end=None, year=year, lang=lang, role='winner', family=f"{slug}/{b['fid']}", finding_id=b['fid'],
            issue=None, severity=b['sev'], claimed=None, url=b['url'], text=body, fam_size=1 + max(0, len(b['family_issue_ids']) - 1), source=src)
        for c in b['comments']:
            comments.append(dict(platform='Code4rena', contest=slug, finding=b['fid'], severity=b['sev'], who=c['who'], role=c['role'], verb=c['verb'], text=c['text'], url=c['url']))
    return c4_blocks(txt)

c4_subs = []   # every submission title + claimed risk + outcome (titles only; bodies of non-selected are not public via git)
for d in sorted(RAW.glob('c-*')):
    slug = d.name[2:]
    if slug == 'size': slug = '2024-06-size'
    if refused(slug) or not (d / 'report.md').exists(): continue
    txt = (d / 'report.md').read_text(errors='replace')
    blocks = c4_contest(slug, txt, slug[:4], 'findings-repo report.md') or []
    fam = {}
    for b in blocks:
        for i in b['family_issue_ids']: fam[str(i)] = (b['fid'], b['sev'])
    for f in (d / 'data').glob('*.json'):
        try: j = json.load(open(f))
        except Exception: continue
        if j.get('risk') not in ('2', '3'): continue
        o = fam.get(str(j.get('issueId')))
        c4_subs.append(dict(contest=slug, handle=j['handle'], issue=j['issueId'], claimed='High' if j['risk'] == '3' else 'Medium', title=j['title'],
                            outcome=('selected' if o and any(b['url'] and b['url'].endswith('/' + str(j['issueId'])) for b in blocks) else 'credited-dup') if o else 'not-credited-HM',
                            final=o[1] if o else None, fid=o[0] if o else None))
for f in sorted((S / 'c4').glob('2025-*.md')):
    c4_contest(f.stem, f.read_text(), '2025', 'code4rena.com report page')

with open(W / 'corpus.jsonl', 'w') as o:
    for r in rows: o.write(json.dumps(r) + '\n')
with open(W / 'comments.jsonl', 'w') as o:
    for r in comments: o.write(json.dumps(r) + '\n')
with open(W / 'c4_subs.jsonl', 'w') as o:
    for r in c4_subs: o.write(json.dumps(r) + '\n')
import collections
print(len(rows), collections.Counter((r['platform'], r['role']) for r in rows))
print(len(comments), collections.Counter(c['platform'] for c in comments))
print(len(c4_subs), collections.Counter(c['outcome'] for c in c4_subs))
