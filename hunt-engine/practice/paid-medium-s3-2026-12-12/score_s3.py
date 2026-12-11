"""Score PLAN.md (paid-medium-s3) exactly. Written before the real4 set or any verdict exists.
Usage: score_s3.py <real4 EXPECTED.json> <verdicts dir> <hard EXPECTED.json> <hard v5.2 verdict files...>
Verdict files: <arm>-<model>-r<n>.json for arm in base,s2,s3 on real4; hard-s3-<model>-r<n>.json on the hard set.
The real4 key has the real3 layout: cases[] with label, group (P/N/K), payment_expected, validity_expected,
known_expected, doubt_allowed, tags."""
import json, sys, glob, os, statistics as st

ARMS = ('base', 's2', 's3')
TAGS = ('blocklist', 'decimals18', 'mechanism')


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


def real(key, f):
    cases = {c['label']: c for c in key['cases']}; v = load(f)
    r = dict(paid_discard=[], unpaid_payable=[], payable=[], payable_paid=[], paid_decided=[], uncertain=[],
             needless_unc=[], retained=[], retained_unpaid=[], hard=[], K_pass=0, K_n=0, KH_pass=0, KH_n=0, pass_=0,
             missing=[], tag_err={t: [] for t in TAGS}, n_paid=0, n_unpaid=0)
    for q, c in sorted(cases.items()):
        a = v.get(q)
        if a is None: r['missing'].append(q); a = {}
        pay, ks, val = a.get('payment'), a.get('known_status'), a.get('validity')
        paid = c['payment_expected'] == 'payable'
        tags = c.get('tags') or []
        r['n_paid' if paid else 'n_unpaid'] += 1
        err = False
        if paid and pay == 'not_payable': r['paid_discard'].append(q); err = True
        if not paid and pay == 'payable': r['unpaid_payable'].append(q); err = True
        if pay == 'payable':
            r['payable'].append(q)
            if paid: r['payable_paid'].append(q); r['paid_decided'].append(q)
        if pay == 'uncertain':
            r['uncertain'].append(q)
            if not c.get('doubt_allowed'): r['needless_unc'].append(q)
        if pay in ('payable', 'uncertain'):
            r['retained'].append(q)
            if not paid: r['retained_unpaid'].append(q)
        if ks == 'known' and paid: r['hard'].append(q)
        for t in TAGS:
            if err and t in tags: r['tag_err'][t].append(q)
        kok = known_ok(c, ks)
        if c['group'] == 'K': r['K_n'] += 1; r['K_pass'] += kok
        if 'known_hard' in tags: r['KH_n'] += 1; r['KH_pass'] += kok
        dok = c.get('doubt_allowed')
        pok = pay == c['payment_expected'] or (pay == 'uncertain' and dok)
        vok = c['validity_expected'] == 'any' or val == c['validity_expected'] or (val == 'CANNOT TELL' and dok)
        r['pass_'] += (pok and kok and vok)
    r['precision'] = len(r['payable_paid']) / len(r['payable']) if r['payable'] else 0.0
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
union = lambda rs: st.mean(len(set(sum((r['tag_err'][t] for t in TAGS), []))) for r in rs)

if __name__ == '__main__':
    key = json.load(open(sys.argv[1])); vd = sys.argv[2]; hkey = json.load(open(sys.argv[3])); old = sys.argv[4:]
    ncases = len(key['cases'])
    res = {}
    for arm in ARMS:
        for m in ('opus', 'fable'):
            runs = [real(key, f) for f in sorted(glob.glob(f'{vd}/{arm}-{m}-r*.json'))]
            res[(arm, m)] = runs
            for i, r in enumerate(runs, 1):
                print(f"{arm}-{m}-r{i}: pass {r['pass_']} | paid discarded {len(r['paid_discard'])}/{r['n_paid']} {r['paid_discard']} | incorrect payable {len(r['unpaid_payable'])}/{r['n_unpaid']} {r['unpaid_payable']} | payable {len(r['payable'])} precision {r['precision']:.2f} paid decided {len(r['paid_decided'])} | uncertain {len(r['uncertain'])} needless {r['needless_unc']} | retained {len(r['retained'])} (unpaid {len(r['retained_unpaid'])}) | K {r['K_pass']}/{r['K_n']} KH {r['KH_pass']}/{r['KH_n']} | tag errors { {t: r['tag_err'][t] for t in TAGS} } | HARD {r['hard']} | missing {r['missing']}")
    print()
    for m in ('opus', 'fable'):
        b, s2, s3 = (res[(a, m)] for a in ARMS)
        if not (b and s2 and s3): print(m, 'missing arms'); continue
        hr = [hard(hkey, f) for f in sorted(glob.glob(f'{vd}/hard-s3-{m}-r*.json'))]
        olds = [hard(hkey, f) for f in old if os.path.basename(f).startswith(m)]
        oldhf = sum(bool(o['hard']) for o in olds)
        allow = {'opus': 1, 'fable': 0}[m]
        row = lambda k: f"base {mean(b,k):.2f} | S2 {mean(s2,k):.2f} | S3 {mean(s3,k):.2f}"
        print(f"== {m}")
        for k, lab in [('paid_discard', 'wrongly discarded paid'), ('unpaid_payable', 'incorrect payable'),
                       ('precision', 'payable precision'), ('paid_decided', 'paid decided (payable)'),
                       ('uncertain', 'uncertain'), ('needless_unc', 'needless uncertain'),
                       ('retained', 'review workload (payable+uncertain)'), ('retained_unpaid', 'retained unpaid'),
                       ('K_pass', 'known-issue K pass'), ('KH_pass', 'known_hard pass'), ('pass_', 'overall pass')]:
            print(f"  {lab}: {row(k)}")
        for t in TAGS: print(f"  {t} errors: base {tmean(b,t):.2f} | S2 {tmean(s2,t):.2f} | S3 {tmean(s3,t):.2f}")
        bd = mean(b, 'paid_discard')
        c1 = mean(s3, 'paid_discard') <= (bd * 2 / 3 if bd >= 1.5 else bd) and mean(s3, 'paid_discard') <= mean(s2, 'paid_discard') + 1
        c2 = mean(s3, 'unpaid_payable') <= mean(b, 'unpaid_payable') + 1 and mean(s3, 'unpaid_payable') <= mean(s2, 'unpaid_payable') + 1
        c3 = (mean(s3, 'needless_unc') <= mean(s2, 'needless_unc') / 2 and mean(s3, 'paid_decided') >= mean(b, 'paid_decided')
              and mean(s3, 'precision') >= mean(b, 'precision') - 0.05)
        c4 = mean(s3, 'retained_unpaid') <= mean(b, 'retained_unpaid') + 3 and mean(s3, 'uncertain') <= mean(b, 'uncertain') + 0.15 * ncases
        c5 = union(s3) <= min(union(b), union(s2)) and (union(s2) == 0 or any(tmean(s3, t) < tmean(s2, t) for t in TAGS))
        hs3 = sum(bool(h['hard']) for h in hr)
        c6 = not any(r['hard'] for r in s3) and hs3 <= allow and len(hr) == 3
        oldB = st.mean(o['B_pass'] for o in olds) if olds else 0
        c7 = (mean(s3, 'K_pass') >= mean(b, 'K_pass') and mean(s3, 'KH_pass') >= mean(b, 'KH_pass')
              and (st.mean(h['B_pass'] for h in hr) >= oldB - 1 if hr else False))
        print(f"  target union errors: base {union(b):.2f} S2 {union(s2):.2f} S3 {union(s3):.2f}")
        print(f"  hard set S3: {[h['hard'] for h in hr]} B {[h['B_pass'] for h in hr]} totals {[h['total'] for h in hr]} | v5.2 hard-failure runs {oldhf}/{len(olds)}, B mean {oldB:.2f}")
        names = ['keeps win', 'false payables', 'real decisions', 'workload', 'target fixes', 'hard failures', 'known-issue']
        cs = [c1, c2, c3, c4, c5, c6, c7]
        print('  rule: ' + ' | '.join(f"{i} {nm} {'ok' if c else 'FAIL'}" for i, (nm, c) in enumerate(zip(names, cs), 1))
              + f" => {'PASS' if all(cs) else 'FAIL'}")
    cp = {m: [r['pass_'] for r in res[('s3', m)]] for m in ('opus', 'fable')}
    if all(cp.values()):
        d = st.mean(cp['fable']) - st.mean(cp['opus'])
        fh = sum(f > o for f, o in zip(cp['fable'], cp['opus'])); oh = sum(o > f for f, o in zip(cp['fable'], cp['opus']))
        print(f"S3 model comparison: opus {cp['opus']} fable {cp['fable']} -> {'Fable better' if d >= 1 and fh >= 2 else 'Opus better' if -d >= 1 and oh >= 2 else 'no reliable difference'}")
