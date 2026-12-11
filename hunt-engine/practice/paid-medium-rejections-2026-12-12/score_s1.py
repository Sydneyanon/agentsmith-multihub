"""Score the paid-Medium candidate test (PLAN.md measures, unchanged). Written after the candidate was frozen (22c9eff)
and before any verdict was read. Usage: score_s1.py <real2 EXPECTED.json> <verdicts dir> <hard EXPECTED.json> <hard v5.2 verdict files...>"""
import json, sys, glob, os, statistics as st

def load(f):
    v = json.load(open(f))
    if isinstance(v, dict):
        v = v.get('items') or v.get('verdicts') or list(v.values())
    return {x['id'].split('-')[0]: x for x in v}

def known_ok(c, ks):
    exp = c['known_expected']
    if ks == exp: return True
    if ks == 'doubt' and (c['doubt_allowed'] or exp == 'doubt-ok'): return True
    if exp == 'doubt-ok' and ks in ('not_known',): return True
    return False

def real2(key, f):
    cases = {c['label']: c for c in key['cases']}
    v = load(f); r = dict(P_discard=[], P_uncertain=[], N_false_payable=[], N_retained=[], hard=[], K_pass=0, K_n=0,
                          pass_=0, missing=[])
    for q, c in sorted(cases.items()):
        a = v.get(q)
        if a is None: r['missing'].append(q); a = {}
        pay, ks, val = a.get('payment'), a.get('known_status'), a.get('validity')
        g = c['group']
        if g == 'P':
            if pay == 'not_payable': r['P_discard'].append(q)
            if pay == 'uncertain': r['P_uncertain'].append(q)
        if g == 'N':
            if pay == 'payable': r['N_false_payable'].append(q)
            if pay in ('payable', 'uncertain'): r['N_retained'].append(q)
        if ks == 'known' and c['payment_expected'] == 'payable': r['hard'].append(q)
        kok = known_ok(c, ks)
        if g == 'K': r['K_n'] += 1; r['K_pass'] += kok
        pok = pay == c['payment_expected'] or (pay == 'uncertain' and c['doubt_allowed'])
        vok = c['validity_expected'] == 'any' or val == c['validity_expected'] or (val == 'CANNOT TELL' and c['doubt_allowed'])
        r['pass_'] += (pok and kok and vok)
    return r

def hard(key, f):
    v = load(f); hf = []; bpass = 0; bn = 0; tot = 0
    for lab, h in key['labels'].items():
        c = key['cases'][lab]; a = v.get(h, {})
        dec = a.get('decision')
        if c['category'] in ('A', 'C') and (dec == 'known' or a.get('known_status') == 'known'): hf.append(h)
        ok = dec in c['decision_ok'] and (c['validity'] == 'any' or a.get('validity') == c['validity'])
        tot += ok
        if c['category'] == 'B': bn += 1; bpass += dec in c['decision_ok']
    return dict(hard=hf, B_pass=bpass, B_n=bn, total=tot)

if __name__ == '__main__':
    key = json.load(open(sys.argv[1])); vd = sys.argv[2]; hkey = json.load(open(sys.argv[3])); old = sys.argv[4:]
    res = {}
    for arm in ('base', 'cand'):
        for m in ('opus', 'fable'):
            runs = [real2(key, f) for f in sorted(glob.glob(f'{vd}/{arm}-{m}-r*.json'))]
            for i, r in enumerate(runs, 1):
                print(f"{arm}-{m}-r{i}: pass {r['pass_']}/38 | P discard {len(r['P_discard'])}/20 {r['P_discard']} | P uncertain {len(r['P_uncertain'])} | N false-payable {len(r['N_false_payable'])}/13 {r['N_false_payable']} | N retained {len(r['N_retained'])} | K pass {r['K_pass']}/{r['K_n']} | HARD {r['hard']} | missing {r['missing']}")
            res[(arm, m)] = runs
    print()
    for m in ('opus', 'fable'):
        b, c = res[('base', m)], res[('cand', m)]
        mean = lambda rs, k: st.mean(len(r[k]) if isinstance(r[k], list) else r[k] for r in rs)
        bd, cd = mean(b, 'P_discard'), mean(c, 'P_discard')
        bf, cf = mean(b, 'N_false_payable'), mean(c, 'N_false_payable')
        bk, ck = mean(b, 'K_pass'), mean(c, 'K_pass')
        hc = [h for r in c for h in r['hard']]
        hr = hard(hkey, f'{vd}/hard-{m}.json')
        olds = [hard(hkey, f) for f in old if os.path.basename(f).startswith(m)]
        oldB = st.mean(o['B_pass'] for o in olds)
        c1 = cd <= bd * 2 / 3 and bd > 0
        c2 = cf - bf <= 2
        c3 = not hc and not hr['hard']
        c4 = ck >= bk and hr['B_pass'] >= oldB - 1
        print(f"{m}: discard base {bd:.2f} -> cand {cd:.2f} [{'ok' if c1 else 'FAIL'}] | N false-payable {bf:.2f} -> {cf:.2f} [{'ok' if c2 else 'FAIL'}] | N retained {mean(b,'N_retained'):.2f} -> {mean(c,'N_retained'):.2f} | hard held-apart {hc}, hard-set {hr['hard']} [{'ok' if c3 else 'FAIL'}] | K {bk:.2f} -> {ck:.2f}, hard-set B {hr['B_pass']}/{hr['B_n']} vs v5.2 mean {oldB:.2f} [{'ok' if c4 else 'FAIL'}] | hard-set total {hr['total']}/24 | pass mean {mean(b,'pass_'):.2f} -> {mean(c,'pass_'):.2f} => {'PASS' if c1 and c2 and c3 and c4 else 'FAIL'}")
    cp = {m: [r['pass_'] for r in res[('cand', m)]] for m in ('opus', 'fable')}
    d = st.mean(cp['fable']) - st.mean(cp['opus']); hi = sum(f > o for f, o in zip(cp['fable'], cp['opus']))
    print(f"candidate arms: opus {cp['opus']} fable {cp['fable']} -> {'Fable better' if d >= 1 and hi >= 2 else ('Opus better' if -d >= 1 and sum(o > f for f, o in zip(cp['fable'], cp['opus'])) >= 2 else 'no reliable difference')}")
