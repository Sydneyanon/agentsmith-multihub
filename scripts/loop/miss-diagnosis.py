import json,sys,collections
R=sys.argv[1]; M=sys.argv[2]
cells=json.load(open(f"{R}/cells.json")); cells=cells['cells'] if isinstance(cells,dict) else cells
raw={o['sha256']:o['output'] for o in json.load(open(f"{R}/raw/slither.json"))['outputs']}
m=json.load(open(M)); rows={r['entry']:r for r in m['rows']}
def checks(entry,version):
    c=[x for x in cells if x['entry']==entry and x['version']==version and x['engine']=='slither']
    if not c or c[0]['state']!='ran': return None
    h=c[0]['provenance']['output']['sha256']; o=json.loads(raw[h])
    return sorted({d['check'] for d in (o.get('results') or {}).get('detectors',[])})
# background rate of each detector across all vulnerable versions, by class
allv=[r for r in m['rows']]
fire=collections.defaultdict(lambda: collections.Counter()); tot=collections.Counter()
for r in allv:
    ch=checks(r['entry'],'vulnerable')
    if ch is None: continue
    tot[r['class']]+=1
    for k in ch: fire[k][r['class']]+=1
out=[]
for r in m['rows']:
    if r['status'] not in ('missed','flagged_only'): continue
    ch=checks(r['entry'],'vulnerable')
    # detectors that fire on >=50% of this class and <=20% of other classes
    sig=[]
    for k in ch or []:
        n_in=fire[k][r['class']]; n_cls=tot[r['class']]; n_out=sum(v for c,v in fire[k].items() if c!=r['class']); t_out=sum(v for c,v in tot.items() if c!=r['class'])
        if n_cls and n_in/n_cls>=0.5 and t_out and n_out/t_out<=0.2: sig.append(f"{k} ({n_in}/{n_cls} in class, {n_out}/{t_out} elsewhere)")
    out.append(dict(entry=r['entry'],cls=r['class'],status=r['status'],slither=ch,specific=sig,flagged_by=r['flagged_by'],
      foundry=(r['vulnerable']['foundry']['result'],r['vulnerable']['foundry']['reason']),apex=(r['vulnerable']['apex']['result'],r['vulnerable']['apex']['reason'])))
json.dump(out,open(sys.argv[3],'w'),indent=1)
for x in out: print(x['cls'][:14].ljust(14), x['entry'][:52].ljust(52), '|', '; '.join(x['specific']) or '-', '| all:', ','.join(x['slither'] or ['NOT RUN'])[:110])
