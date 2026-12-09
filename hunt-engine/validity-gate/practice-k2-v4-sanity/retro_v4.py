import json,glob,re,sys,collections
def ground(v,rule,why):
  t=(str(rule)+' '+str(why)).lower()
  if v=='VALID': return 'VALID'
  if re.search(r'v12|ineligible for awards|automated finding',t): return 'eligibility'
  if re.search(r'known issue|publicly known|known-issue|listed as known|known front',t): return 'known-issue'
  if re.search(r'trusted|admin|operator|governor|guardian|multisig|farm owner|ii\.5|i\.3',t): return 'trusted-role'
  if re.search(r'design|ii\.22|natspec|documented|intended|stated',t): return 'intended-design'
  if re.search(r'dup',t) and 'duplicates are grouped' in t: return 'duplicate'
  if re.search(r'mock|unreachable|cannot happen|not deployed|ii\.18|speculation|dead code|unverified|cannot be checked|hinges',t): return 'not-real/not-reachable'
  return 'severity'
def load(p):
  V={}
  for f in sorted(glob.glob(p+'/verdicts/*.json')):
    n=f.split('/')[-1]
    if not n.startswith(('opus','fable')) or 'round2' in n: continue
    if p.endswith('practice-7') and n in ('opus.json','fable.json'): continue
    w='opus' if n.startswith('opus') else 'fable'
    for x in json.load(open(f))['claims']:
      c5=x.get('c5') or x; c1=(x.get('c1') or {}).get('verdict')
      V.setdefault(x['id'],{})[w]=dict(v=(c5.get('verdict') or 'CANNOT TELL').upper(),rule=c5.get('rule'),why=c5.get('why'),c1=c1,sev=str(c5.get('severity')),bl=c5.get('severity_borderline'))
  return V
for p in sys.argv[1:]:
  comp=json.load(open(p+'/comparison.json'))['per_claim'] if 'k2' not in p else None
  V=load(p); cnt=collections.Counter(); rows=[]
  for cid,j in V.items():
    lab=(comp or {}).get(cid,{}).get('label','?') if comp else '?'
    gs={w:ground(d['v'],d['rule'],d['why']) for w,d in j.items()}
    for w,g in gs.items(): cnt[(w,g)]+=1
    rows.append((cid,lab,gs,{w:d['c1'] for w,d in j.items()}))
  print('=====',p); print(sorted(cnt.items()))
  for cid,lab,gs,c1 in rows:
    if any(g in('eligibility','known-issue','severity') for g in gs.values()) and 'VALID' not in gs.values() or (list(gs.values()).count('VALID')==1):
      print(f"  {cid} [{lab}] {gs} c1={c1}")
