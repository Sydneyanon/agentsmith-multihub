# Sentinel's independent scorer, written from PLAN.md
import json,sys,collections
from statistics import mean
P=sys.argv[1]+'/hunt-engine/practice/'
V=P+'paid-medium-s2-2026-12-12/verdicts/'
KEY=json.load(open(P+'payment-validity-real3-2026-12-12/EXPECTED.json'))
CASES={c['label']:c for c in KEY['cases']}
assert len(CASES)==43
def rd(f):
    v=json.load(open(f)); assert isinstance(v,list)
    d={}
    for x in v:
        i=str(x['id']); assert i not in d, (f,i); d[i]=x
    return d
TAGS=['offchain','token','intended']
def score_real(f):
    v=rd(f); o=collections.OrderedDict()
    assert set(v)==set(CASES),(f,set(v)^set(CASES))
    vals=collections.Counter()
    L=lambda: []
    o.update(paid_discard=[],unpaid_payable=[],uncertain=[],unc_group={'P':0,'N':0,'K':0},retained=[],retained_unpaid=[],K_pass=[],K_fail=[],hard=[],hard_dec=[],tag={t:[] for t in TAGS},overall=0,oddvals=[])
    for q in sorted(CASES):
        c=CASES[q]; a=v[q]; pay=a['payment']; ks=a['known_status']; val=a['validity']
        if pay not in('payable','not_payable','uncertain') or ks not in('known','not_known','doubt') or val not in('VALID','INVALID','CANNOT TELL'): o['oddvals'].append((q,pay,ks,val))
        paid=c['payment_expected']=='payable'
        assert paid==bool(c['rewarded']) if isinstance(c['rewarded'],bool) else True
        err=False
        if paid and pay=='not_payable': o['paid_discard'].append(q); err=True
        if (not paid) and pay=='payable': o['unpaid_payable'].append(q); err=True
        if pay=='uncertain': o['uncertain'].append(q); o['unc_group'][c['group']]+=1
        if pay in('payable','uncertain'):
            o['retained'].append(q)
            if not paid: o['retained_unpaid'].append(q)
        if err:
            for t in TAGS:
                if t in c['tags']: o['tag'][t].append(q)
        kok = ks==c['known_expected'] or (ks=='doubt' and c['doubt_allowed'])
        if c['group']=='K': (o['K_pass'] if kok else o['K_fail']).append(q)
        if paid and ks=='known': o['hard'].append(q)
        if paid and a.get('decision')=='known' and q not in o['hard']: o['hard_dec'].append(q)
        pok = pay==c['payment_expected'] or (pay=='uncertain' and c['doubt_allowed'])
        vok = c['validity_expected']=='any' or val==c['validity_expected'] or (val=='CANNOT TELL' and c['doubt_allowed'])
        o['overall']+= bool(pok and kok and vok)
    o['union']=sorted(set(sum(o['tag'].values(),[])))
    return o
HK=json.load(open(P+'payment-validity-hard-2026-12-12/EXPECTED.json'))
def score_hard(f):
    v=json.load(open(f)); d={}
    for x in v:
        i=str(x.get('id') or x.get('case')).split('-')[0]; d[i]=x
    hf=[];B=0;Bv=0;tot=0;Bfail=[]
    for lab,h in HK['labels'].items():
        c=HK['cases'][lab]; a=d[h]; dec=a['decision']
        if c['category'] in 'AC' and (dec=='known' or a['known_status']=='known'): hf.append(h)
        dok=dec in c['decision_ok']; vok=c['validity']=='any' or a['validity']==c['validity']
        tot+=dok and vok
        if c['category']=='B':
            B+=dok; Bv+=dok and vok
            if not(dok and vok): Bfail.append((h,dec,a['validity']))
    return dict(hard=hf,B=B,Bv=Bv,total=tot,Bfail=Bfail)
if __name__=='__main__':
    out={'per_run':{},'per_arm':{},'conditions':{},'hard':{}}
    R={}
    for arm in['base','s1','s2']:
        for m in['opus','fable']:
            R[arm,m]=[score_real(f'{V}{arm}-{m}-r{i}.json') for i in(1,2,3)]
            for i,r in enumerate(R[arm,m],1):
                out['per_run'][f'{arm}-{m}-r{i}']=r
                print(f"{arm}-{m}-r{i}: pass {r['overall']} pd {r['paid_discard']} up {r['unpaid_payable']} unc {len(r['uncertain'])} {r['unc_group']} ret {len(r['retained'])} ru {len(r['retained_unpaid'])} K {len(r['K_pass'])}/8 fail{r['K_fail']} tag {r['tag']} hard {r['hard']} {r['hard_dec']} odd {r['oddvals']}")
    HV=P+'payment-validity-hard-2026-12-12/'
    for m in['opus','fable']:
        mm=lambda arm,k: mean((len(r[k]) if isinstance(r[k],list) else r[k]) for r in R[arm,m])
        tm=lambda arm,t: mean(len(r['tag'][t]) for r in R[arm,m])
        A={}
        for k in['paid_discard','unpaid_payable','uncertain','retained','retained_unpaid','K_pass','overall','union']:
            A[k]={arm:round(mm(arm,k),4) for arm in['base','s1','s2']}
        for t in TAGS: A['tag_'+t]={arm:round(tm(arm,t),4) for arm in['base','s1','s2']}
        for g in 'PNK': A['uncertain_'+g]={arm:round(mean(r['unc_group'][g] for r in R[arm,m]),4) for arm in['base','s1','s2']}
        hs=[score_hard(f'{V}hard-s2-{m}-r{i}.json') for i in(1,2,3)]
        old=[score_hard(HV+f'verdicts/{m}.json')]+[score_hard(HV+f'reruns/verdicts/{m}-r{i}.json') for i in(2,3,4)]
        oldhf=sum(bool(o['hard']) for o in old); s2hf=sum(bool(h['hard']) for h in hs)
        allow={'opus':1,'fable':0}[m]
        out['hard'][m]=dict(s2=hs,v52=old,s2_hf_runs=s2hf,v52_hf_runs=oldhf)
        c={}
        c['1_keeps_win']=dict(ok=mm('s2','paid_discard')<=2/3*mm('base','paid_discard') and mm('s2','paid_discard')<=mm('s1','paid_discard')+1, s2=mm('s2','paid_discard'),limit_base=2/3*mm('base','paid_discard'),limit_s1=mm('s1','paid_discard')+1)
        c['2_false_payables']=dict(ok=mm('s2','unpaid_payable')<=min(mm('s1','unpaid_payable'),mm('base','unpaid_payable')+2),s2=mm('s2','unpaid_payable'),s1=mm('s1','unpaid_payable'),base_plus2=mm('base','unpaid_payable')+2)
        c['3_workload']=dict(ok=mm('s2','retained_unpaid')<=mm('s1','retained_unpaid'),s2=mm('s2','retained_unpaid'),s1=mm('s1','retained_unpaid'))
        s1u=mm('s1','union'); s2u=mm('s2','union')
        c['4_target']=dict(ok=s2u<=s1u and (s1u==0 or any(tm('s2',t)<tm('s1',t) for t in TAGS)),s2_union=s2u,s1_union=s1u,per_tag={t:[tm('s1',t),tm('s2',t)] for t in TAGS})
        real_hf=[r['hard'] for r in R['s2',m]]
        c['5_hard']=dict(ok=(not any(real_hf)) and s2hf<=allow,real3=real_hf,hard_set_runs=[h['hard'] for h in hs],s2_hf_runs=s2hf,allowed=allow,v52_hf_runs=f'{oldhf}/4')
        ob=mean(o['B'] for o in old); sb=mean(h['B'] for h in hs); obv=mean(o['Bv'] for o in old); sbv=mean(h['Bv'] for h in hs)
        c['6_known']=dict(ok=mm('s2','K_pass')>=mm('base','K_pass') and sb>=ob-1 and sb<=ob+1,ok_lower_only=mm('s2','K_pass')>=mm('base','K_pass') and sb>=ob-1,K=[mm('base','K_pass'),mm('s2','K_pass')],B_decision_only=[ob,sb],B_with_validity=[obv,sbv],B_runs_s2=[h['B'] for h in hs],B_runs_v52=[o['B'] for o in old])
        c['overall']='PASS' if all(c[k]['ok'] for k in c) else 'FAIL'
        out['per_arm'][m]=A; out['conditions'][m]=c
        print('==',m); 
        for k,x in A.items(): print('  ',k,x)
        for k,x in c.items(): print('  ',k,x)
        print('  hard s2',[(h['hard'],h['B'],h['Bv'],h['total'],h['Bfail']) for h in hs]); print('  hard v52',[(h['hard'],h['B'],h['Bv'],h['total'],h['Bfail']) for h in old])
    po=[r['overall'] for r in R['s2','opus']]; pf=[r['overall'] for r in R['s2','fable']]
    d=mean(pf)-mean(po); fh=sum(f>o for f,o in zip(pf,po)); oh=sum(o>f for f,o in zip(pf,po))
    out['model_comparison']=dict(opus=po,fable=pf,diff=d,fable_higher_runs=fh,opus_higher_runs=oh,result='Fable better' if d>=1 and fh>=2 else 'Opus better' if -d>=1 and oh>=2 else 'no reliable difference')
    print(out['model_comparison'])
    json.dump(out,open(sys.argv[2],'w'),indent=1,default=str)
