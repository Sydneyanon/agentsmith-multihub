import json, math, collections, statistics as st, sys, re
from pathlib import Path
sys.path.insert(0, str(Path(__file__).parent))
from features import title_feats
W = Path('/tmp/claude-0/s/809855045107/scratchpad/work')
S = json.load(open(W / 'sample.json'))
ALL = json.load(open(W / 'all_feats.json'))
pairs = json.load(open(W / 'pairs.json'))
by = {r['sha256']: r for r in S}
out = {}

def lcomb(n, k): return math.lgamma(n + 1) - math.lgamma(k + 1) - math.lgamma(n - k + 1)
def fisher(a, b, c, d):
    """two-sided Fisher exact on [[a,b],[c,d]]"""
    n1, n2, m = a + b, c + d, a + c; N = n1 + n2
    def p(x): return math.exp(lcomb(n1, x) + lcomb(n2, m - x) - lcomb(N, m))
    p0 = p(a); lo, hi = max(0, m - n2), min(n1, m)
    return min(1.0, sum(p(x) for x in range(lo, hi + 1) if p(x) <= p0 * (1 + 1e-9)))
def binom2(k, n):
    if n == 0: return 1.0
    k = min(k, n - k)
    return min(1.0, 2 * sum(math.exp(lcomb(n, i) - n * math.log(2)) for i in range(0, k + 1)))
def mwu(x, y):
    allv = sorted([(v, 0) for v in x] + [(v, 1) for v in y])
    ranks = {}; i = 0
    vals = [v for v, _ in allv]
    rk = [0] * len(allv)
    while i < len(allv):
        j = i
        while j + 1 < len(allv) and vals[j + 1] == vals[i]: j += 1
        for k in range(i, j + 1): rk[k] = (i + j) / 2 + 1
        i = j + 1
    r1 = sum(r for r, (_, g) in zip(rk, allv) if g == 0)
    n1, n2 = len(x), len(y)
    u = r1 - n1 * (n1 + 1) / 2
    mu = n1 * n2 / 2; sd = math.sqrt(n1 * n2 * (n1 + n2 + 1) / 12)
    z = (u - mu) / sd if sd else 0
    p = math.erfc(abs(z) / math.sqrt(2))
    return u / (n1 * n2), p     # common-language effect size P(x>y), p
def holm(ps):
    idx = sorted(range(len(ps)), key=lambda i: ps[i]); adj = [0] * len(ps); m = len(ps); run = 0
    for r, i in enumerate(idx):
        run = max(run, min(1, (m - r) * ps[i])); adj[i] = run
    return adj

BIN = ['has_summary', 'has_root_cause', 'has_impact', 'has_poc', 'has_attack_path', 'has_preconditions', 'has_mitigation', 'has_likelihood',
       'proof_test', 'proof_run_cmd', 'proof_steps', 'proof_arith', 'proof_none', 'quant_any', 'impact_quant', 'impact_who', 'impact_precond_words',
       'sev_argued', 'sev_rules_cited', 'mit_diff', 'mit_consider', 'tool_manual_only', 'mentions_known',
       't_backtick_or_fn', 't_causal', 't_mechanism_and_effect', 't_impact_word', 't_money_word', 't_actor', 't_vague_start', 't_hedge', 't_starts_with_code']
NUM = ['words', 'code_blocks', 'code_lines', 'n_sections', 'gh_line_links', 'gh_links', 'audit_marks', 'backtick_ids', 'n_quant', 'impact_words',
       'mit_words', 'hedge_per_k', 'intense_per_k', 'firstp_per_k', 'exclaim', 'caps_words', 't_words']

groups = {
    'C4 winner': [r for r in S if r['sample'] == 'winner' and r['platform'] == 'Code4rena'],
    'SH winner': [r for r in S if r['sample'] == 'winner' and r['platform'] == 'Sherlock'],
    'SH not-selected': [r for r in S if r['sample'] == 'not-selected'],
    'SH lost-invalid': [r for r in S if r['sample'] == 'lost-invalid'],
    'SH lost-downgraded': [r for r in S if r['sample'] == 'lost-downgraded'],
}
desc = {}
for g, rs in groups.items():
    d = {'n': len(rs)}
    for b in BIN: d[b] = round(sum(bool(r['f'][b]) for r in rs) / max(len(rs), 1), 3)
    for k in NUM:
        v = sorted(r['f'][k] for r in rs); d[k] = dict(median=round(st.median(v), 2), q1=round(v[len(v) // 4], 2), q3=round(v[3 * len(v) // 4], 2))
    desc[g] = d
out['descriptive'] = desc

# length by platform x severity (winners)
lens = {}
for plat in ('Code4rena', 'Sherlock'):
    for sev in ('High', 'Medium'):
        v = sorted(r['f']['words'] for r in S if r['sample'] == 'winner' and r['platform'] == plat and r['severity'] == sev)
        if v: lens[f'{plat} {sev}'] = dict(n=len(v), median=st.median(v), q1=v[len(v) // 4], q3=v[3 * len(v) // 4])
        v = sorted(r['f']['words'] for r in ALL if r['role'] == 'winner' and r['platform'] == plat and r['severity'] == sev)
        if v: lens[f'{plat} {sev} (all winners)'] = dict(n=len(v), median=st.median(v), q1=v[len(v) // 4], q3=v[3 * len(v) // 4])
out['length_by_severity'] = lens

# paired: winner vs first not-selected duplicate of the same bug
pp = [(by[w], by[ds[0]]) for w, ds in pairs if ds and w in by and ds[0] in by]
paired = {}
ps = []
for b in BIN:
    wy = sum(1 for w, d in pp if w['f'][b] and not d['f'][b]); dy = sum(1 for w, d in pp if d['f'][b] and not w['f'][b])
    p = binom2(min(wy, dy), wy + dy); paired[b] = dict(winner_only=wy, dup_only=dy, p=p); ps.append(p)
for k in NUM:
    gt = sum(1 for w, d in pp if w['f'][k] > d['f'][k]); lt = sum(1 for w, d in pp if w['f'][k] < d['f'][k])
    p = binom2(min(gt, lt), gt + lt); paired[k] = dict(winner_higher=gt, winner_lower=lt, p=p); ps.append(p)
for (k, v), a in zip(paired.items(), holm(ps)): v['p_holm'] = round(a, 4); v['p'] = round(v['p'], 4)
out['paired_winner_vs_dup'] = dict(n_pairs=len(pp), tests=paired)

# unpaired: Sherlock winners vs lost-invalid ; winners vs downgraded
def unpaired(A, B):
    res = {}; ps = []
    for b in BIN:
        a = sum(bool(r['f'][b]) for r in A); c = sum(bool(r['f'][b]) for r in B)
        p = fisher(a, len(A) - a, c, len(B) - c); res[b] = dict(A=round(a / len(A), 3), B=round(c / len(B), 3), p=p); ps.append(p)
    for k in NUM:
        es, p = mwu([r['f'][k] for r in A], [r['f'][k] for r in B])
        res[k] = dict(A_median=st.median(r['f'][k] for r in A), B_median=st.median(r['f'][k] for r in B), P_A_gt_B=round(es, 3), p=p); ps.append(p)
    for (k, v), a in zip(res.items(), holm(ps)): v['p_holm'] = round(a, 4); v['p'] = round(v['p'], 4)
    return res
out['SH_winner_vs_lost_invalid'] = unpaired(groups['SH winner'], groups['SH lost-invalid'])
out['SH_winner_vs_not_selected_unpaired'] = unpaired(groups['SH winner'], groups['SH not-selected'])
# same Sherlock contests only, to control for era/template: winners vs invalid from the same contests
cont = {r['contest'] for r in groups['SH lost-invalid']}
out['SH_winner_vs_lost_invalid_same_contests'] = unpaired([r for r in groups['SH winner'] if r['contest'] in cont], groups['SH lost-invalid'])
out['SH_winner_vs_lost_invalid_same_contests_n'] = [len([r for r in groups['SH winner'] if r['contest'] in cont]), len(groups['SH lost-invalid'])]

# section orders
orders = {}
for g, rs in groups.items():
    orders[g] = collections.Counter(r['f']['sections'] for r in rs).most_common(6)
out['section_orders'] = orders

# robustness on the full corpus: winners vs dups (all), winners vs invalid (all) for the headline features
full = {}
FW = [r for r in ALL if r['platform'] == 'Sherlock' and r['role'] == 'winner']
FD = [r for r in ALL if r['platform'] == 'Sherlock' and r['role'] == 'dup']
FI = [r for r in ALL if r['role'] in ('lost-invalid', 'lost-invalid-family')]
for b in ['proof_test', 'proof_steps', 'proof_arith', 'proof_none', 'impact_quant', 'quant_any', 'has_root_cause', 'has_attack_path', 'has_preconditions', 'sev_argued', 'mit_diff', 't_mechanism_and_effect', 't_impact_word', 't_vague_start']:
    full[b] = dict(win=round(sum(bool(r['f'][b]) for r in FW) / len(FW), 3), dup=round(sum(bool(r['f'][b]) for r in FD) / len(FD), 3), invalid=round(sum(bool(r['f'][b]) for r in FI) / len(FI), 3))
for k in ['words', 'gh_line_links', 'code_lines', 'hedge_per_k', 'intense_per_k']:
    full[k] = dict(win=st.median(r['f'][k] for r in FW), dup=st.median(r['f'][k] for r in FD), invalid=st.median(r['f'][k] for r in FI))
out['full_corpus_check'] = dict(n=dict(win=len(FW), dup=len(FD), invalid=len(FI)), features=full)

# full-corpus paired (every valid Sherlock family with a winner and >=1 dup)
fam = collections.defaultdict(list)
for r in ALL:
    if r['platform'] == 'Sherlock' and r['role'] in ('winner', 'dup'): fam[r['family']].append(r)
fp = []
for v in fam.values():
    w = [x for x in v if x['role'] == 'winner']; d = [x for x in v if x['role'] == 'dup']
    if len(w) == 1 and d: fp.append((w[0], d))
fpr = {}
for b in ['proof_test', 'proof_steps', 'proof_arith', 'impact_quant', 'has_root_cause', 'has_attack_path', 'sev_argued', 'mit_diff', 't_mechanism_and_effect', 'quant_any']:
    # winner vs mean of its dups
    more = sum(1 for w, d in fp if w['f'][b] and sum(bool(x['f'][b]) for x in d) / len(d) < 0.5)
    less = sum(1 for w, d in fp if not w['f'][b] and sum(bool(x['f'][b]) for x in d) / len(d) >= 0.5)
    fpr[b] = dict(winner_has_most_dups_lack=more, winner_lacks_most_dups_have=less, p=round(binom2(min(more, less), more + less), 4))
for k in ['words', 'code_lines', 'gh_line_links', 'n_quant', 'backtick_ids', 'hedge_per_k']:
    gt = sum(1 for w, d in fp if w['f'][k] > st.median(x['f'][k] for x in d)); lt = sum(1 for w, d in fp if w['f'][k] < st.median(x['f'][k] for x in d))
    fpr[k] = dict(winner_above_dup_median=gt, below=lt, p=round(binom2(min(gt, lt), gt + lt), 4))
out['full_corpus_paired'] = dict(n_families=len(fp), tests=fpr)

# selection: order and luck (Sherlock families with >=2 submissions)
lowest = sum(1 for w, d in fp if w['issue'] is not None and all(x['issue'] is not None and w['issue'] < x['issue'] for x in d))
exp_lowest = sum(1 / (1 + len(d)) for w, d in fp)
longest = sum(1 for w, d in fp if all(w['f']['words'] > x['f']['words'] for x in d))
test_when_mixed = [(w, d) for w, d in fp if any(x['f']['proof_test'] for x in [w] + d) and not all(x['f']['proof_test'] for x in [w] + d)]
win_has_test = sum(1 for w, d in test_when_mixed if w['f']['proof_test'])
exp_win_test = sum(sum(x['f']['proof_test'] for x in [w] + d) / (1 + len(d)) for w, d in test_when_mixed)
out['selection_luck_sherlock'] = dict(families=len(fp), winner_lowest_issue_number=lowest, expected_if_random=round(exp_lowest, 1),
winner_longest=longest, expected_longest_if_random=round(exp_lowest, 1),
    families_where_some_have_test_some_not=len(test_when_mixed), winner_has_test=win_has_test, expected_test_if_random=round(exp_win_test, 1),
    marked_best_equals_report=sum(1 for w, d in fp if w.get('marked_best')), )

# Code4rena: titles of every H/M submission, by outcome; and order of selection
C = [json.loads(l) for l in open(W / 'c4_subs.jsonl')]
for c in C: c['tf'] = title_feats(c['title'] or '')
tt = {}
for o in ('selected', 'credited-dup', 'not-credited-HM'):
    g = [c for c in C if c['outcome'] == o]
    tt[o] = {'n': len(g), **{k: round(sum(bool(c['tf'][k]) for c in g) / len(g), 3) for k in ['t_backtick_or_fn', 't_causal', 't_mechanism_and_effect', 't_impact_word', 't_money_word', 't_actor', 't_vague_start', 't_hedge', 't_starts_with_code']},
             't_words_median': st.median(c['tf']['t_words'] for c in g)}
ps = []; tests = {}
A = [c for c in C if c['outcome'] == 'selected']; B = [c for c in C if c['outcome'] == 'credited-dup']; X = [c for c in C if c['outcome'] == 'not-credited-HM']
for k in ['t_backtick_or_fn', 't_causal', 't_mechanism_and_effect', 't_impact_word', 't_money_word', 't_actor', 't_vague_start', 't_hedge', 't_starts_with_code']:
    a = sum(bool(c['tf'][k]) for c in A); b = sum(bool(c['tf'][k]) for c in B); x = sum(bool(c['tf'][k]) for c in X)
    tests[k] = dict(sel_vs_dup_p=fisher(a, len(A) - a, b, len(B) - b), credited_vs_not_p=fisher(a + b, len(A) + len(B) - a - b, x, len(X) - x))
es, p = mwu([c['tf']['t_words'] for c in A], [c['tf']['t_words'] for c in B]); tests['t_words'] = dict(sel_vs_dup_P_gt=round(es, 3), p=p)
es, p = mwu([c['tf']['t_words'] for c in A + B], [c['tf']['t_words'] for c in X]); tests['t_words_credited_vs_not'] = dict(P_gt=round(es, 3), p=p)
out['c4_titles'] = dict(rates=tt, tests=tests)
# C4 downgrade/upgrade counts from claimed risk vs final family severity
dg = collections.Counter((c['claimed'], c['final'] or 'not credited as H/M') for c in C)
out['c4_claimed_vs_final'] = {f'{a} -> {b}': n for (a, b), n in dg.items()}
# C4 selection order: within families, is the selected issue the lowest issue number?
fam4 = collections.defaultdict(list)
for c in C:
    if c['fid']: fam4[(c['contest'], c['fid'])].append(c)
lo = n4 = 0; exp4 = 0
for v in fam4.values():
    s = [c for c in v if c['outcome'] == 'selected']
    if len(s) != 1 or len(v) < 2: continue
    n4 += 1; exp4 += 1 / len(v); lo += all(s[0]['issue'] <= c['issue'] for c in v)
out['selection_luck_c4'] = dict(families=n4, selected_is_lowest_issue=lo, expected_if_random=round(exp4, 1))
# Sherlock claimed vs final
sh = collections.Counter((r['claimed'], r['severity']) for r in ALL if r['platform'] == 'Sherlock')
out['sherlock_claimed_vs_final'] = {f'{a} -> {b}': n for (a, b), n in sh.items()}
json.dump(out, open(W / 'results.json', 'w'), indent=1, default=str)
print(json.dumps({k: out[k] for k in ['selection_luck_sherlock', 'selection_luck_c4', 'length_by_severity']}, indent=0, default=str))
