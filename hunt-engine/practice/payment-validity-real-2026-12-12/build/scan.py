import re,sys,os,json
root=sys.argv[1]
kw=re.compile(r"known issue|known-issue|publicly known|out of scope|out-of-scope|\bOOS\b|not in scope|intended|by design|design choice|trusted|admin|late|after the contest|eligib|reward|won't be rewarded|readme",re.I)
out=[]
for rep in sorted(os.listdir(root)):
    p=os.path.join(root,rep,'README.md')
    if not rep.endswith('-judging') or not os.path.exists(p): continue
    t=open(p,encoding='utf-8',errors='replace').read()
    parts=re.split(r'(?m)^# Issue ',t)[1:]
    for part in parts:
        title=part.split('\n',1)[0]
        if '## Discussion' not in part: continue
        disc=part.split('## Discussion',1)[1]
        hits=[m.group(0).lower() for m in kw.finditer(disc)]
        esc='Escalate' in disc
        if hits: out.append((rep,title[:90],esc,len(disc),sorted(set(hits))))
for o in out: print(o)
