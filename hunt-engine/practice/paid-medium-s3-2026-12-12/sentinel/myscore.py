"""Sentinel's independent scorer for paid-medium-s3, written from PLAN.md."""
import json, sys, os, statistics as st
S='/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad'
P=S+'/wt-integ-1210/hunt-engine/practice/'
VD=P+'paid-medium-s3-2026-12-12/verdicts/'
TT=['blocklist','decimals18','mechanism']
def lv(f):
    v=json.load(open(f))
    if isinstance(v,dict):
        for k in ('items','verdicts'):
            if k in v: v=v[k]; break
        else: v=list(v.values())
    out={}
    for x in v:
        i=str(x['id'])[:3]; assert i not in out; out[i]=x
    return out
def kpass(c,ks):
    e=c['known_expected']
    return ks==e or (ks=='doubt' and c['doubt_allowed'])
def score_run(cases,v):
    r={k:[] for k in ['discard','falsepay','payable','paid_decided','uncertain','needless','retained','retained_unpaid','hard','hard_alt']}
    r['tag']={t:[] for t in TT}; r['unc_group']={'P':0,'N':0,'K':0}
    r['K']=0; r['KH']=0; r['pass']=0
    assert set(c['label'] for c in cases)<=set(v)
    for c in cases:
        q=c['label']; a=v[q]; pay=a['payment']; paid=c['payment_expected']=='payable'
        assert pay in('payable','not_payable','uncertain')
        e=False
        if paid and pay=='not_payable': r['discard'].append(q); e=True
        if (not paid) and pay=='payable': r['falsepay'].append(q); e=True
        if pay=='payable':
            r['payable'].append(q)
            if paid: r['paid_decided'].append(q)
        if pay=='uncertain':
            r['uncertain'].append(q); r['unc_group'][c['group']]+=1
            if not c['doubt_allowed']: r['needless'].append(q)
        if pay!='not_payable':
            r['retained'].append(q)
            if not paid: r['retained_unpaid'].append(q)
        if paid and a['known_status']=='known': r['hard'].append(q)
        if paid and (a.get('decision')=='known') and a['known_status']!='known': r['hard_alt'].append(q)
        if e:
            for t in TT:
                if t in c['tags']: r['tag'][t].append(q)
        ko=kpass(c,a['known_status'])
        if c['group']=='K': r['K']+=ko
        if 'known_hard' in c['tags']: r['KH']+=ko
        po=pay==c['payment_expected'] or (pay=='uncertain' and c['doubt_allowed'])
        vo=c['validity_expected']=='any' or a['validity']==c['validity_expected'] or (a['validity']=='CANNOT TELL' and c['doubt_allowed'])
        r['pass']+=bool(po and ko and vo)
    r['precision']=len(r['paid_decided'])/len(r['payable']) if r['payable'] else None
    r['union']=sorted(set(sum(r['tag'].values(),[])))
    return r
def N(x): return len(x) if isinstance(x,list) else x
def m(rs,k): return st.mean(N(r[k]) for r in rs)
def hard_run(hk,v):
    hf=[];B=0;tot=0
    for lab,h in hk['labels'].items():
        c=hk['cases'][lab]; a=v[h]
        if c['category'] in('A','C') and (a.get('decision')=='known' or a.get('known_status')=='known'): hf.append(h)
        ok=a.get('decision') in c['decision_ok']
        if c['category']=='B': B+=ok
        tot+= ok and (c['validity']=='any' or a.get('validity')==c['validity'])
    return {'hard':hf,'B':B,'total':tot}
def conditions(b,s2,s3,hr,olds,model,ncases):
    C={}
    bd=m(b,'discard'); thr=bd*2/3 if bd>=1.5 else bd
    C['1_keeps_win']=dict(ok=m(s3,'discard')<=thr and m(s3,'discard')<=m(s2,'discard')+1, s3=m(s3,'discard'),limit_base=thr,limit_s2=m(s2,'discard')+1)
    C['2_false_payables']=dict(ok=m(s3,'falsepay')<=m(b,'falsepay')+1 and m(s3,'falsepay')<=m(s2,'falsepay')+1,s3=m(s3,'falsepay'),limit_base=m(b,'falsepay')+1,limit_s2=m(s2,'falsepay')+1)
    a=m(s3,'needless')<=m(s2,'needless')/2; bb=m(s3,'paid_decided')>=m(b,'paid_decided'); cc=m(s3,'precision')>=m(b,'precision')-0.05
    C['3_real_decisions']=dict(ok=a and bb and cc,needless_ok=a,paid_decided_ok=bb,precision_ok=cc,needless=[m(s3,'needless'),m(s2,'needless')/2],paid_decided=[m(s3,'paid_decided'),m(b,'paid_decided')],precision=[m(s3,'precision'),m(b,'precision')-0.05])
    a=m(s3,'retained_unpaid')<=m(b,'retained_unpaid')+3; bb=m(s3,'uncertain')<=m(b,'uncertain')+0.15*ncases
    C['4_workload']=dict(ok=a and bb,retained_unpaid_ok=a,uncertain_ok=bb,retained_unpaid=[m(s3,'retained_unpaid'),m(b,'retained_unpaid')+3],uncertain=[m(s3,'uncertain'),m(b,'uncertain')+0.15*ncases])
    u=lambda rs: st.mean(len(r['union']) for r in rs); tm=lambda rs,t: st.mean(len(r['tag'][t]) for r in rs)
    a=u(s3)<=min(u(b),u(s2)); s2any=any(tm(s2,t)>0 for t in TT); bb=(not s2any) or any(tm(s3,t)<tm(s2,t) for t in TT)
    C['5_target_fixes']=dict(ok=a and bb,union_ok=a,strictly_fewer_on_a_tag=bb,union=[u(s3),u(b),u(s2)],per_tag={t:dict(base=tm(b,t),s2=tm(s2,t),s3=tm(s3,t)) for t in TT})
    real_hf=[r['hard'] for r in s3]; hruns=sum(bool(h['hard']) for h in hr); allow={'opus':1,'fable':0}[model]
    C['6_hard_failures']=dict(ok=(not any(real_hf)) and hruns<=allow and len(hr)==3,real4_hard=real_hf,hard_set_failure_runs=hruns,allowed=allow,hard_set=[h['hard'] for h in hr])
    oldB=st.mean(o['B'] for o in olds); nb=st.mean(h['B'] for h in hr)
    a=m(s3,'K')>=m(b,'K'); bb=m(s3,'KH')>=m(b,'KH'); cc=abs(nb-oldB)<=1
    C['7_known_issue']=dict(ok=a and bb and cc,K_ok=a,KH_ok=bb,hardB_ok=cc,K=[m(s3,'K'),m(b,'K')],KH=[m(s3,'KH'),m(b,'KH')],hardB=[nb,oldB])
    return C
def run(cases,label=''):
    hk=json.load(open(P+'payment-validity-hard-2026-12-12/EXPECTED.json'))
    out={'runs':{},'means':{},'conditions':{}}
    res={}
    for arm in('base','s2','s3'):
        for mo in('opus','fable'):
            rs=[score_run(cases,lv(f'{VD}{arm}-{mo}-r{i}.json')) for i in(1,2,3)]
            res[arm,mo]=rs
            for i,r in enumerate(rs,1): out['runs'][f'{arm}-{mo}-r{i}']=r
            d={k:round(m(rs,k),3) for k in['discard','falsepay','precision','paid_decided','uncertain','needless','retained','retained_unpaid','K','KH','pass']}
            d['precision_pooled']=round(sum(len(r['paid_decided']) for r in rs)/sum(len(r['payable']) for r in rs),3)
            d['unc_group']={g:round(st.mean(r['unc_group'][g] for r in rs),2) for g in'PNK'}
            for t in TT: d['tag_'+t]=round(st.mean(len(r['tag'][t]) for r in rs),3)
            d['tag_union']=round(st.mean(len(r['union']) for r in rs),3)
            out['means'][f'{arm}-{mo}']=d
    for mo in('opus','fable'):
        hr=[hard_run(hk,lv(f'{VD}hard-s3-{mo}-r{i}.json')) for i in(1,2,3)]
        hd=P+'payment-validity-hard-2026-12-12/'
        olds=[hard_run(hk,lv(f)) for f in [hd+f'verdicts/{mo}.json']+[hd+f'reruns/verdicts/{mo}-r{i}.json' for i in(2,3,4)]]
        out['conditions'][mo]=conditions(res['base',mo],res['s2',mo],res['s3',mo],hr,olds,mo,len(cases))
        out['conditions'][mo]['PASS']=all(v['ok'] for v in out['conditions'][mo].values())
        out['conditions'][mo]['hard_runs']=hr; out['conditions'][mo]['v52_hard']=olds
    o=[r['pass'] for r in res['s3','opus']]; f=[r['pass'] for r in res['s3','fable']]
    d=st.mean(f)-st.mean(o); fh=sum(x>y for x,y in zip(f,o)); oh=sum(y>x for x,y in zip(f,o))
    out['model_comparison']=dict(opus=o,fable=f,diff=round(d,3),verdict='Fable better' if d>=1 and fh>=2 else 'Opus better' if -d>=1 and oh>=2 else 'no reliable difference')
    return out
if __name__=='__main__':
    key=json.load(open(P+'payment-validity-real4-2026-12-12/EXPECTED.json'))
    out=run(key['cases'])
    json.dump(out,open(S+'/sentinel-pm4/recomputed.json','w'),indent=1)
    for k,r in out['runs'].items():
        print(f"{k}: pass {r['pass']} | paid discarded {len(r['discard'])}/24 {r['discard']} | incorrect payable {len(r['falsepay'])}/22 {r['falsepay']} | payable {len(r['payable'])} precision {r['precision']:.2f} paid decided {len(r['paid_decided'])} | uncertain {len(r['uncertain'])} needless {r['needless']} | retained {len(r['retained'])} (unpaid {len(r['retained_unpaid'])}) | K {r['K']}/9 KH {r['KH']}/7 | tag errors {r['tag']} | HARD {r['hard']} | missing []")
    for k,d in out['means'].items(): print(k,d)
    for mo,c in out['conditions'].items():
        print(mo); [print('  ',k,v) for k,v in c.items()]
    print(out['model_comparison'])
    print('hard_alt',{k:r['hard_alt'] for k,r in out['runs'].items() if r['hard_alt']})
