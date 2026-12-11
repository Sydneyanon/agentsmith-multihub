"""Score PLAN.md (paid-medium-s2) exactly. Written before the real3 set or any verdict exists.
Usage: score_s2.py <real3 EXPECTED.json> <verdicts dir> <hard EXPECTED.json> <hard v5.2 verdict files...>
Verdict files: <arm>-<model>-r<n>.json for arm in base,s1,s2 on real3; hard-s2-<model>-r<n>.json on the hard set."""
import json, sys, glob, os, statistics as st

def load(f):
    v = json.load(open(f))
    if isinstance(v, dict): v = v.get('items') or v.get('verdicts') or list(v.values())
    return {str(x['id']).split('-')[0]: x for x in v}

def known_ok(c, ks):
    exp = c['known_expected']
    if ks == exp: return True
    if ks == 'doubt' and (c.get('doubt_allowed') or exp == 'doubt-ok'): return True
    if exp == 'doubt-ok' and ks == 'not_known': return True
    return False

TAGS = ('offchain', 'token', 'intended')

def real(key, f):
    cases = {c['label']: c for c in key['cases']}; v = load(f)
    r = dict(paid_discard=[], unpaid_payable=[], uncertain=[], retained=[], retained_unpaid=[], hard=[], K_pass=0,
             K_n=0, pass_=0, missing=[], tag_err={t: [] for t in TAGS}, n_paid=0, n_unpaid=0)
    for q, c in sorted(cases.items()):
        a = v.get(q)
        if a is None: r['missing'].append(q); a = {}
        pay, ks, val = a.get('payment'), a.get('known_status'), a.get('validity')
        paid = c['payment_expected'] == 'payable'
        r['n_paid' if paid else 'n_unpaid'] += 1
        err = False
        if paid and pay == 'not_payable': r['paid_discard'].append(q); err = True
        if not paid and pay == 'payable': r['unpaid_payable'].append(q); err = True
        if pay == 'uncertain': r['uncertain'].append(q)
        if pay in ('payable', 'uncertain'):
            r['retained'].append(q)
            if not paid: r['retained_unpaid'].append(q)
        if ks == 'known' and paid: r['hard'].append(q)
        for t in TAGS:
            if err and t in (c.get('tags') or []): r['tag_err'][t].append(q)
        kok = known_ok(c, ks)
        if c['group'] == 'K': r['K_n'] += 1; r['K_pass'] += kok
        dok = c.get('doubt_allowed')
        pok = pay == c['payment_expected'] or (pay == 'uncertain' and dok)
        vok = c['validity_expected'] == 'any' or val == c['validity_expected'] or (val == 'CANNOT TELL' and dok)
        r['pass_'] += (pok and kok and vok)
    return r

def hard(key, f):
    v = load(f); hf = []; bpass = 0; bn = 0; tot = 0
    for lab, h in key['labels'].items():
        c = key['cases'][lab]; a = v.get(h, {}); dec = a.get('decision')
        if c['category'] in ('A', 'C') and (dec == 'known' or a.get('known_status') == 'known'): hf.append(h)
        tot += dec in c['decision_ok'] and (c['validity'] == 'any' or a.get('validity') == c['validity'])
        if c['category'] == 'B': bn += 1; bpass += dec in c['decision_ok']
    return dict(hard=hf, B_pass=bpass, B_n=bn, total=tot)

n = lambda x: len(x) if isinstance(x, list) else x
mean = lambda rs, k: st.mean(n(r[k]) for r in rs)
tmean = lambda rs, t: st.mean(len(r['tag_err'][t]) for r in rs)

if __name__ == '__main__':
    key = json.load(open(sys.argv[1])); vd = sys.argv[2]; hkey = json.load(open(sys.argv[3])); old = sys.argv[4:]
    res = {}
    for arm in ('base', 's1', 's2'):
        for m in ('opus', 'fable'):
            runs = [real(key, f) for f in sorted(glob.glob(f'{vd}/{arm}-{m}-r*.json'))]
            res[(arm, m)] = runs
            for i, r in enumerate(runs, 1):
                print(f"{arm}-{m}-r{i}: pass {r['pass_']} | paid discarded {len(r['paid_discard'])}/{r['n_paid']} {r['paid_discard']} | unpaid payable {len(r['unpaid_payable'])}/{r['n_unpaid']} {r['unpaid_payable']} | uncertain {len(r['uncertain'])} | retained {len(r['retained'])} (unpaid {len(r['retained_unpaid'])}) | K {r['K_pass']}/{r['K_n']} | tag errors { {t: r['tag_err'][t] for t in TAGS} } | HARD {r['hard']} | missing {r['missing']}")
    print()
    for m in ('opus', 'fable'):
        b, s1, s2 = res[('base', m)], res[('s1', m)], res[('s2', m)]
        if not (b and s1 and s2): print(m, 'missing arms'); continue
        hr = [hard(hkey, f) for f in sorted(glob.glob(f'{vd}/hard-s2-{m}-r*.json'))]
        olds = [hard(hkey, f) for f in old if os.path.basename(f).startswith(m)]
        oldhf = sum(bool(o['hard']) for o in olds)
        allow = {'opus': 1, 'fable': 0}[m] if olds else 0
        row = lambda k: f"base {mean(b,k):.2f} | S1 {mean(s1,k):.2f} | S2 {mean(s2,k):.2f}"
        print(f"== {m}")
        for k, lab in [('paid_discard', 'paid discarded'), ('unpaid_payable', 'unpaid wrongly payable'), ('uncertain', 'uncertain'),
                       ('retained', 'review workload (payable+uncertain)'), ('retained_unpaid', 'retained unpaid'), ('K_pass', 'known-issue K pass'), ('pass_', 'overall pass')]:
            print(f"  {lab}: {row(k)}")
        for t in TAGS: print(f"  {t} errors: base {tmean(b,t):.2f} | S1 {tmean(s1,t):.2f} | S2 {tmean(s2,t):.2f}")
        u = lambda rs: st.mean(len(set(sum((r['tag_err'][t] for t in TAGS), []))) for r in rs)
        c1 = mean(s2, 'paid_discard') <= mean(b, 'paid_discard') * 2 / 3 and mean(s2, 'paid_discard') <= mean(s1, 'paid_discard') + 1
        c2 = mean(s2, 'unpaid_payable') <= min(mean(s1, 'unpaid_payable'), mean(b, 'unpaid_payable') + 2)
        c3 = mean(s2, 'retained_unpaid') <= mean(s1, 'retained_unpaid')
        c4 = u(s2) <= u(s1) and (u(s1) == 0 or any(tmean(s2, t) < tmean(s1, t) for t in TAGS))
        hs2 = sum(bool(h['hard']) for h in hr)
        c5 = not any(r['hard'] for r in s2) and hs2 <= allow and len(hr) == 3
        oldB = st.mean(o['B_pass'] for o in olds) if olds else 0
        c6 = mean(s2, 'K_pass') >= mean(b, 'K_pass') and (st.mean(h['B_pass'] for h in hr) >= oldB - 1 if hr else False)
        print(f"  target union errors: S1 {u(s1):.2f} S2 {u(s2):.2f}")
        print(f"  hard set S2: {[h['hard'] for h in hr]} B {[h['B_pass'] for h in hr]} totals {[h['total'] for h in hr]} | v5.2 hard-failure runs {oldhf}/{len(olds)}, B mean {oldB:.2f}")
        print(f"  rule: 1 keeps win {'ok' if c1 else 'FAIL'} | 2 false payables {'ok' if c2 else 'FAIL'} | 3 workload {'ok' if c3 else 'FAIL'} | 4 target modes {'ok' if c4 else 'FAIL'} | 5 hard failures {'ok' if c5 else 'FAIL'} | 6 known-issue {'ok' if c6 else 'FAIL'} => {'PASS' if all([c1,c2,c3,c4,c5,c6]) else 'FAIL'}")
    cp = {m: [r['pass_'] for r in res[('s2', m)]] for m in ('opus', 'fable')}
    if all(cp.values()):
        d = st.mean(cp['fable']) - st.mean(cp['opus'])
        fh = sum(f > o for f, o in zip(cp['fable'], cp['opus'])); oh = sum(o > f for f, o in zip(cp['fable'], cp['opus']))
        print(f"S2 model comparison: opus {cp['opus']} fable {cp['fable']} -> {'Fable better' if d >= 1 and fh >= 2 else 'Opus better' if -d >= 1 and oh >= 2 else 'no reliable difference'}")
