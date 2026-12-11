import re,sys,os
rep=sys.argv[1]; out=sys.argv[2]; os.makedirs(out,exist_ok=True)
t=open(rep+'/README.md',encoding='utf-8').read()
for p in re.split(r'(?m)^# Issue ',t)[1:]:
    iid=p.split(':')[0].strip()
    open(os.path.join(out,iid+'.md'),'w').write('# Issue '+p)
