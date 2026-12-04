"""Candidate Slither interpretation map, measured on the Library DEVELOPMENT half only (half(id) 0-7). The production map
(capabilities.ts SLITHER_DETECTOR_CLASS) is not edited. A new mapping is only an interpretation of what Slither already said."""
import json,hashlib,os,re,collections,sys
half=lambda i:'dev' if int(hashlib.sha256(i.encode()).hexdigest()[0],16)<8 else 'eval'
raw=json.load(open(os.path.expanduser('~/.cache/agentsmith-library/raw-cache-slither.json')))
c=json.load(open('s3run/engine-results/cells.json')); cells=c if isinstance(c,list) else c.get('cells')
cls={}
for x in cells: cls[x['entry']]=None
lib=os.path.expanduser('~/.cache/agentsmith-library/entries')
inv=json.load(open('audit/inventory-1072.json'))['entries']
klass={e['id']:e.get('class') for e in inv}
CANDIDATE={'timestamp':'time-manipulation','weak-prng':'bad-randomness','costly-loop':'denial-of-service','uninitialized-storage':'other','incorrect-equality':'time-manipulation'}
checks=collections.defaultdict(set)
for k,v in raw.items():
  if not v.get('ok'): continue
  for d in json.loads(v['rawOutput']).get('results',{}).get('detectors',[]):
    for el in d.get('elements',[]):
      m=re.search(r'contracts/(.+)_(vulnerable|fixed)\.sol',el.get('source_mapping',{}).get('filename_relative',''))
      if m: checks[(m.group(1),m.group(2))].add(d['check'])
rows=collections.defaultdict(lambda: collections.Counter())
for (e,ver),cs in checks.items():
  if half(e)!='dev': continue
  for chk,newc in CANDIDATE.items():
    if chk not in cs: continue
    hit = klass.get(e)==newc
    rows[chk][f"{ver}:{'label_class' if hit else 'other_class'}"]+=1
print('dev versions with slither output:', sum(1 for (e,v) in checks if half(e)=='dev'))
out={chk:{'maps_to':CANDIDATE[chk],**dict(rows[chk])} for chk in CANDIDATE}
print(json.dumps(out,indent=1))
json.dump({'note':__doc__,'candidate':CANDIDATE,'dev_measure':out},open('overnight/slither-map-candidate.json','w'),indent=1)
