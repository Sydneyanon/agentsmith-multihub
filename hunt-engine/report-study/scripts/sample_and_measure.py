import json, random, collections, math, sys, statistics as st
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from features import feats
S = Path('/tmp/claude-0/s/809855045107/scratchpad'); W = S / 'work'
R = [json.loads(l) for l in open(W / 'corpus.jsonl')]
rng = random.Random(20261209)
def text(r): return (W / 'texts' / f"{r['sha256'][:16]}.md").read_text()

for r in R:
    r['f'] = feats(text(r), r['platform'])
# drop empty / broken texts
R = [r for r in R if r['f']['words'] >= 30]

fam = collections.defaultdict(list)
for r in R:
    if r['platform'] == 'Sherlock' and r['role'] in ('winner', 'dup'): fam[r['family']].append(r)
dupfams = [k for k, v in fam.items() if sum(x['role'] == 'winner' for x in v) == 1 and any(x['role'] == 'dup' for x in v)]

def capped(pool, n, cap, key=lambda r: r['contest']):
    pool = pool[:]; rng.shuffle(pool)
    cnt = collections.Counter(); out = []
    # round-robin by contest so years / languages spread
    by = collections.defaultdict(list)
    for r in pool: by[key(r)].append(r)
    while len(out) < n and any(by.values()):
        for k in list(by):
            if by[k] and cnt[k] < cap and len(out) < n:
                out.append(by[k].pop()); cnt[k] += 1
            elif by[k] and cnt[k] >= cap: by[k] = []
    return out

# 100 Sherlock bugs with duplicates (winner + up to 2 dups), spread by contest
fam_pick = capped([fam[k] for k in dupfams], 100, 9, key=lambda v: v[0]['contest'])
pairs = []
for v in fam_pick:
    w = [x for x in v if x['role'] == 'winner'][0]
    d = [x for x in v if x['role'] == 'dup']; rng.shuffle(d)
    pairs.append((w, d[:2]))
sher_w = [w for w, _ in pairs]
rest = [r for r in R if r['platform'] == 'Sherlock' and r['role'] == 'winner' and r not in sher_w]
sher_w += capped(rest, 150 - len(sher_w), 12)
c4_w = capped([r for r in R if r['platform'] == 'Code4rena' and r['role'] == 'winner'], 150, 12)
winners = sher_w + c4_w
dups = [d for _, ds in pairs for d in ds]
inval = capped([r for r in R if r['role'] in ('lost-invalid', 'lost-invalid-family') and r['claimed'] in ('High', 'Medium')], 100, 8)
down = capped([r for r in R if r['role'] in ('winner', 'dup') and r['claimed'] == 'High' and r['severity'] == 'Medium' and r not in winners and r not in dups], 50, 6)
lost = inval + down
for r in winners: r['sample'] = 'winner'
for r in dups: r['sample'] = 'not-selected'
for r in inval: r['sample'] = 'lost-invalid'
for r in down: r['sample'] = 'lost-downgraded'
sample = winners + dups + lost
json.dump([{k: v for k, v in r.items()} for r in sample], open(W / 'sample.json', 'w'))
json.dump([[w['sha256'], [d['sha256'] for d in ds]] for w, ds in pairs], open(W / 'pairs.json', 'w'))
json.dump(R, open(W / 'all_feats.json', 'w'))
c = collections.Counter((r['sample'], r['platform']) for r in sample)
print(c)
print('winners by year', collections.Counter((r['platform'], r['year']) for r in winners))
print('winners by sev', collections.Counter((r['platform'], r['severity']) for r in winners))
print('winners by lang', collections.Counter(r['lang'] for r in winners))
print('lost contests', len({r['contest'] for r in lost}), 'claimed', collections.Counter((r['sample'], r['claimed']) for r in lost))
