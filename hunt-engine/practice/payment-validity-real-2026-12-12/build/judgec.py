import re,sys
J={'WangSecurity','cvetanovv','Evert0x','z3s','mystery0x','merlinboii','0xRandluck','sherlock-admin2','sherlock-admin3','sherlock-admin4','sherlock-admin','rcstanciu','ziankork','Hash01011122','0xjuaan'}
f=sys.argv[1]; n=int(sys.argv[2]) if len(sys.argv)>2 else 700
t=open(f).read()
print(t.split('\n')[0])
d=t.split('## Discussion',1)[1] if '## Discussion' in t else ''
for m in re.finditer(r'(?ms)^\*\*([^*\n]+)\*\*\n\n(.*?)(?=^\*\*[^*\n]+\*\*\n\n|\Z)',d):
    a,b=m.group(1),m.group(2).strip()
    if a in J and not b.startswith('> Escalate') and "You've created" not in b:
        print('--',a+':',b[:n].replace('\n',' '))
    elif b.lower().startswith('escalate'):
        print('-- [ESC]',a+':',b[:300].replace('\n',' '))
