import json,sys,statistics
from collections import defaultdict,Counter
sys.path.insert(0,'/workspace/hunt-lib')
import patterns
OUT='/home/box/hunt-library'
rows=json.load(open('rows.json'))

def fw(n):
    if n is None: return 0.5
    if n<=3: return 1.0
    if n<=10: return 0.6
    return 0.3
def fclass(n):
    if n is None: return 'unknown'
    if n<=3: return 'rare (<=3)'
    if n<=10: return 'moderate (4-10)'
    return 'crowd (>10)'

groups=defaultdict(list)
for r in rows:
    groups[(r['protocol_type'],r['pattern_id'])].append(r)

out=[]
for (pt,code),rs in groups.items():
    fam,promise,inv,breaks,tool=patterns.P[code]
    known=[r['n_finders'] for r in rs if r['n_finders'] is not None]
    hi=sum(r['severity']=='High' for r in rs)
    rare=sum(1 for n in known if n<=3)
    crowd=sum(1 for n in known if n>10)
    score=sum(fw(r['n_finders'])*(1.5 if r['severity']=='High' else 1.0) for r in rs)
    ex=sorted(rs,key=lambda r:(r['n_finders'] if r['n_finders'] is not None else 999, 0 if r['severity']=='High' else 1))[:3]
    out.append(dict(
        protocol_type=pt,pattern_id=code,promise_pattern=fam,
        promise=promise,invariant_template=inv,how_it_typically_breaks=breaks,tool_hint=tool,
        count=len(rs),high_count=hi,medium_count=len(rs)-hi,
        n_finders_known=len(known),n_finders_unknown=len(rs)-len(known),
        median_n_finders=statistics.median(known) if known else None,
        rare_share=round(rare/len(known),3) if known else None,
        crowd_share=round(crowd/len(known),3) if known else None,
        rank_score=round(score,2),
        contests=sorted(set(r['contest'] for r in rs)),
        examples=[dict(contest=r['contest'],finding_id=r['finding_id'],severity=r['severity'],n_finders=r['n_finders'],title=r['title'],root_cause_pattern=r['root_cause_pattern'],source_url=r['source_url']) for r in ex],
        root_cause_variants=sorted(set(r['root_cause_pattern'] for r in rs)),
    ))
# rank within type
by_type=defaultdict(list)
for o in out: by_type[o['protocol_type']].append(o)
for pt,lst in by_type.items():
    lst.sort(key=lambda o:(-o['rank_score'],-o['count']))
    for i,o in enumerate(lst,1): o['rank_in_type']=i

# global aggregation for checklist
glob=defaultdict(list)
for r in rows: glob[r['pattern_id']].append(r)
G=[]
for code,rs in glob.items():
    fam,promise,inv,breaks,tool=patterns.P[code]
    known=[r['n_finders'] for r in rs if r['n_finders'] is not None]
    hi=sum(r['severity']=='High' for r in rs)
    rare=sum(1 for n in known if n<=3)
    G.append(dict(pattern_id=code,promise_pattern=fam,promise=promise,invariant_template=inv,how_it_typically_breaks=breaks,tool_hint=tool,
        count=len(rs),high_count=hi,median_n_finders=statistics.median(known) if known else None,
        rare_share=round(rare/len(known),3) if known else None,
        n_finders_unknown=len(rs)-len(known),
        rank_score=round(sum(fw(r['n_finders'])*(1.5 if r['severity']=='High' else 1.0) for r in rs),2),
        protocol_types=sorted(set(r['protocol_type'] for r in rs))))
G.sort(key=lambda o:-o['rank_score'])
for i,o in enumerate(G,1): o['global_rank']=i

meta=dict(
  version='v1',generated='2026-12-08 (Sydney)',
  split_rule='Training library: contests that ENDED BEFORE 2025-06-01. Contests ending on/after 2025-06-01 are held out and were not read. Excluded entirely: 2024-02-althea-liquid-infrastructure, 2024-10-ramses-exchange.',
  scoring=dict(
    finder_weight={'n<=3':1.0,'4<=n<=10':0.6,'n>10':0.3,'unknown':0.5},
    severity_weight={'High':1.5,'Medium':1.0},
    rank_score='sum over the pattern\'s findings of finder_weight * severity_weight',
    crowd_miss_score='rare_share = share of findings with known n_finders <= 3 (higher = more often missed by the crowd)'),
  patterns_catalog={k:dict(promise_pattern=v[0],promise=v[1],invariant_template=v[2],how_it_typically_breaks=v[3],tool_hint=v[4]) for k,v in patterns.P.items()},
  by_protocol_type={pt:sorted(lst,key=lambda o:o['rank_in_type']) for pt,lst in sorted(by_type.items())},
  global_ranking=G)
json.dump(meta,open(f'{OUT}/promises.json','w'),ensure_ascii=False,indent=1)

# promises.md
L=[]
L.append('# Promises library v1\n')
L.append('Reusable "promises" (rules a protocol implicitly guarantees) mined from paid High/Medium findings in 41 Code4rena and Sherlock contests that ended before 2025-06-01. Each promise is tied to a generic invariant a fuzzer/symbolic tool can check.\n')
L.append('**Ranking.** Within each protocol type, patterns are ranked by `rank_score` = sum over findings of finder_weight x severity_weight, where finder_weight is 1.0 for n_finders <= 3, 0.6 for 4-10, 0.3 for > 10 (0.5 if unknown), and severity_weight is 1.5 for High, 1.0 for Medium. **Crowd-miss score** = `rare_share`, the share of the pattern\'s findings (with known finder counts) found by 3 or fewer finders.\n')
L.append('Pattern codes (A = accounting, R = rewards, S = staking/emissions, L = lending/liquidation, O = oracle, D = decimals, F = fees, G = general safety, T = timing/MEV, V = voting, B = bridge, P = precision, X = implementation/integration) are defined in `promises.json -> patterns_catalog`.\n')
for pt,lst in sorted(by_type.items()):
    nfind=sum(o['count'] for o in lst)
    L.append(f'\n## {pt}  ({nfind} findings, {len(lst)} promise patterns)\n')
    L.append('| # | Code | Promise | Count (H/M) | Median n_finders | Crowd-miss | Rank score | Tool |')
    L.append('|---|---|---|---|---|---|---|---|')
    for o in sorted(lst,key=lambda o:o['rank_in_type']):
        cm='n/a' if o['rare_share'] is None else f"{o['rare_share']:.2f}"
        md='n/a' if o['median_n_finders'] is None else f"{o['median_n_finders']:g}"
        L.append(f"| {o['rank_in_type']} | {o['pattern_id']} | {o['promise']} | {o['count']} ({o['high_count']}/{o['medium_count']}) | {md} | {cm} | {o['rank_score']} | {o['tool_hint']} |")
    L.append('')
    for o in sorted(lst,key=lambda o:o['rank_in_type']):
        L.append(f"### {o['rank_in_type']}. [{o['pattern_id']}] {o['promise_pattern']}")
        L.append(f"- **Promise:** {o['promise']}")
        L.append(f"- **Invariant template:** `{o['invariant_template']}`")
        L.append(f"- **How it typically breaks:** {o['how_it_typically_breaks']}")
        L.append(f"- **Findings:** {o['count']} (High {o['high_count']}, Medium {o['medium_count']}); median n_finders {o['median_n_finders'] if o['median_n_finders'] is not None else 'n/a'}; crowd-miss {o['rare_share'] if o['rare_share'] is not None else 'n/a'}" + (f"; {o['n_finders_unknown']} with unknown finder count" if o['n_finders_unknown'] else ''))
        L.append(f"- **Tool hint:** {o['tool_hint']}")
        L.append(f"- **Root-cause variants seen:** " + '; '.join(o['root_cause_variants'][:8]))
        L.append(f"- **Examples (fewest finders first):**")
        for e in o['examples']:
            L.append(f"  - {e['contest']} {e['finding_id']} ({e['severity']}, n_finders={e['n_finders'] if e['n_finders'] is not None else 'unknown'}): {e['title']} ([source]({e['source_url']}))")
        L.append('')
open(f'{OUT}/promises.md','w').write('\n'.join(L))

# checklist: top 30 global
C=['# Hunter checklist: top 30 promises to check first on any new target\n',
   'Ranked across all protocol types by rank_score (count weighted toward findings with <= 3 finders and High severity). "Crowd-miss" = share of findings found by <= 3 finders. Use the invariant template as the starting point for a fuzz/symbolic property.\n',
   '| # | Code | Promise to check | Findings | High | Median n_finders | Crowd-miss | Tool |','|---|---|---|---|---|---|---|---|']
for o in G[:30]:
    cm='n/a' if o['rare_share'] is None else f"{o['rare_share']:.2f}"
    md='n/a' if o['median_n_finders'] is None else f"{o['median_n_finders']:g}"
    C.append(f"| {o['global_rank']} | {o['pattern_id']} | {o['promise']} | {o['count']} | {o['high_count']} | {md} | {cm} | {o['tool_hint']} |")
C.append('\n## Invariant templates\n')
for o in G[:30]:
    C.append(f"{o['global_rank']}. **[{o['pattern_id']}] {o['promise_pattern']}**: `{o['invariant_template']}`  ")
    C.append(f"   Breaks by: {o['how_it_typically_breaks']} (seen in: {', '.join(o['protocol_types'])})\n")
open(f'{OUT}/checklist.md','w').write('\n'.join(C))
json.dump(G,open('global.json','w'),indent=1)
print('patterns in library:',len(out),'global patterns:',len(G))
