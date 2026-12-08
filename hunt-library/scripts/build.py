import json,glob,re,csv,statistics,sys
from collections import defaultdict,Counter
sys.path.insert(0,'/workspace/hunt-lib')
import patterns
OUT='/home/box/hunt-library'
fs=json.load(open('raw_findings.json'))
tags={}
for f in sorted(glob.glob('tags/t*.txt')):
    for l in open(f):
        l=l.rstrip('\n')
        if not l: continue
        p=l.split('|',4)
        tags[int(p[0])]=dict(code=p[1],root=p[2],promise=p[3],trigger=p[4])
noya=json.load(open('noya_dupcounts.json'))

rows=[]
for i,f in enumerate(fs):
    t=tags[i]; code=t['code']
    fam,promise_generic,inv,breaks,tool=patterns.P[code]
    finders=[re.sub(r'\s*\(View (additional|multiple) reports submitted by (other|additional) wardens\)','',x).strip() for x in f['finders']]
    truncated = f['contest']=='2024-04-noya' and f['finding_id'] in noya
    n=f['n_finders']
    basis='report lists all finders'
    subs=None
    if truncated:
        subs=1+noya[f['finding_id']]['dup_satisfactory']
        n=None
        basis=f"report names only the submitter and links to duplicate reports; satisfactory duplicate submissions = {subs-1} (upper bound on finders)"
    src=f['source_url']
    if f['platform']=='C4':
        issue=f.get('issue_url')
    else:
        issue=f.get('issue_url')
    rows.append(dict(
        contest=f['contest'],platform='Code4rena' if f['platform']=='C4' else 'Sherlock',
        contest_end_date=f['contest_end_date'],protocol_type=f['protocol_type'],
        finding_id=f['finding_id'],title=f['title'],severity=f['severity'],
        n_finders=n,n_finders_basis=basis,duplicate_submissions_upper_bound=subs,
        finders_listed=finders,payout_usd=None,
        pattern_id=code,promise_pattern=fam,
        promise_broken=t['promise'],root_cause_pattern=t['root'],trigger=t['trigger'],
        invariant_template=inv,tool_hint=tool,
        source_url=src,issue_url=issue))
with open(f'{OUT}/findings.jsonl','w') as fh:
    for r in rows: fh.write(json.dumps(r,ensure_ascii=False)+'\n')
json.dump(rows,open('rows.json','w'),ensure_ascii=False,indent=1)
print(len(rows), 'unknown n_finders:',sum(r['n_finders'] is None for r in rows))
