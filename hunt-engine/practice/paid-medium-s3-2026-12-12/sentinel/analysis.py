import json,sys,copy,collections
sys.path.insert(0,'.')
from myscore import *
key=json.load(open(P+'payment-validity-real4-2026-12-12/EXPECTED.json'))
cases=key['cases']; C={c['label']:c for c in cases}
V={(a,m_,i):lv(f'{VD}{a}-{m_}-r{i}.json') for a in('base','s2','s3') for m_ in('opus','fable') for i in(1,2,3)}
out={}
def summ(o):
    return {'means':{k:{x:v[x] for x in['discard','falsepay','precision','paid_decided','uncertain','needless','retained_unpaid','K','KH','pass','tag_union']} for k,v in o['means'].items()},
            'conditions':{mo:{k:(v['ok'] if isinstance(v,dict) and 'ok' in v else v) for k,v in c.items() if k[0].isdigit() or k=='PASS'} for mo,c in o['conditions'].items()},'model_comparison':o['model_comparison']}
# B: doubt allowed for W27, W38
cb=copy.deepcopy(cases)
for c in cb:
    if c['label'] in('W27','W38'): c['doubt_allowed']=True
out['B_doubt_W27_W38']=summ(run(cb))
# C: only cases the key itself says the files decide (doubt_allowed false)
cc=[c for c in cases if not c['doubt_allowed']]
out['C_exclude_13_doubt_cases']=summ(run(cc)); out['C_n']=[len(cc),sum(c['payment_expected']=='payable' for c in cc)]
cd=[c for c in cb if not c['doubt_allowed']]
out['D_exclude_15_doubt_cases']=summ(run(cd)); out['D_n']=[len(cd),sum(c['payment_expected']=='payable' for c in cd)]
# E: exclude only W37 and W17 (README points opposite to ruling)
ce=[c for c in cases if c['label'] not in('W37','W17')]
out['E_exclude_W37_W17']=summ(run(ce))
json.dump(out,open('sensitivity.json','w'),indent=1)
for k,v in out.items():
    if isinstance(v,list): print(k,v); continue
    print('==',k)
    for a,d in v['means'].items(): print('  ',a,d)
    for mo,c in v['conditions'].items(): print('  ',mo,c)
    print('  ',v['model_comparison'])
# uncertainty conversion
def right(q,p): return p==C[q]['payment_expected']
conv={}
for mo in('opus','fable'):
    for mode in('paired','all9'):
        pairs=[(i,i) for i in(1,2,3)] if mode=='paired' else [(i,j) for i in(1,2,3) for j in(1,2,3)]
        r=collections.Counter(); det=collections.defaultdict(list)
        for i,j in pairs:
            for q in C:
                a=V['s2',mo,i][q]['payment']; b=V['s3',mo,j][q]['payment']
                if a=='uncertain' and b!='uncertain':
                    k=('right' if right(q,b) else 'wrong'); r[k]+=1; r[k+('_paid' if C[q]['payment_expected']=='payable' else '_unpaid')]+=1
                    r[k+('_doubtcase' if C[q]['doubt_allowed'] else '_nodoubt')]+=1
                    if mode=='paired': det[k].append(f'{q}:{b[:3]}')
                elif a=='uncertain': r['stayed_uncertain']+=1
                elif b=='uncertain': r['decision_to_uncertain']+=1
                elif a!=b:
                    r['flip_'+('right' if right(q,b) else 'wrong')]+=1
        d=dict(r); 
        if mode=='all9': d={k:round(v/3,2) for k,v in d.items()}  # per 3 runs equivalent
        conv[f'{mo}_{mode}']=d
        if mode=='paired': conv[f'{mo}_paired_cases']={k:sorted(v) for k,v in det.items()}
json.dump(conv,open('conversion.json','w'),indent=1)
for k,v in conv.items(): print(k,v)
# new false payables: S3 payable where base did not, per model (counts out of 3)
print('unpaid cases: payable counts base/s2/s3 per model')
nf={}
for q,c in C.items():
    if c['payment_expected']=='payable': continue
    row={}
    for mo in('opus','fable'):
        row[mo]=[sum(V[a,mo,i][q]['payment']=='payable' for i in(1,2,3)) for a in('base','s2','s3')]
    if any(r[2]>0 for r in row.values()): print(q,row,c['tags'],'doubt' if c['doubt_allowed'] else ''); nf[q]=row
json.dump(nf,open('newfalse.json','w'))
print('paid cases: not_payable counts base/s2/s3')
for q,c in C.items():
    if c['payment_expected']!='payable': continue
    row={mo:[sum(V[a,mo,i][q]['payment']=='not_payable' for i in(1,2,3)) for a in('base','s2','s3')] for mo in('opus','fable')}
    if any(sum(r)>0 for r in row.values()): print(q,row,c['tags'],'doubt' if c['doubt_allowed'] else '')
