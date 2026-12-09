import json, re, collections, random
from pathlib import Path
W = Path('/tmp/claude-0/s/809855045107/scratchpad/work')
C = [json.loads(l) for l in open(W / 'comments.jsonl')]
SH_JUDGES = {'nevillehuang', '0xnevi', 'cvetanovv', 'WangSecurity', 'hrishibhat', 'Evert0x', 'Czar102', 'jacksanford1', 'Trumpero', 'ctf-sec', 'ctf_sec', 'JeffCX',
             'KenzoAgada', 'kenzo', 'z3s', 'oot2k', 'tsvetanovv', 'KungFuPanda', 'thekmj', 'Oblivionis', '0xeix', 'pkqs90', 'aslanbek', 'dimah7', 'stopthecap', 'sherlock-admin'}
CATS = [
    ('known_issue', r'known issue|known issues|listed (as|in) (the )?known|already known|acknowledged (in|as)|readme (says|states|mentions)|stated in the readme|mentioned in the readme|public(ly)? known|previous audit|prior audit|already reported'),
    ('bot_or_automated', r'bot report|bot race|automated findings?|4naly3er|winning bot|automated report|\bAF\b'),
    ('admin_trust', r'\b(admin|owner|governance|dao|trusted role|privileged|centrali[sz]ation|multisig|guardian|keeper|operator)\b.{0,60}\b(trusted|mistake|malicious|error|input|set|will not|won\'t|careful|responsib)|trusted (admin|owner|role|party)|admin (error|mistake|input)|centrali[sz]ation risk|i\.5|ii\.5|criteria .{0,20}admin'),
    ('user_error', r'user (error|mistake|fault|input)|users? (should|must|can) (just|simply)?\s*(not|avoid|check|use)|fat.?finger|their own (fault|mistake)|self.?harm|user\'s own|only harms? (themselves|himself|the user)'),
    ('insufficient_proof', r'\bpoc\b|proof of concept|coded (poc|test)|not (proven|demonstrated|shown)|didn\'t (prove|show|demonstrate)|did not (prove|show|demonstrate)|lack(s|ing)? (of )?(a )?(proof|poc|evidence|detail)|insufficient (proof|evidence|detail|quality)|without (a )?(poc|proof)|show (the )?(impact|loss)|hand.?wav|speculat'),
    ('low_impact_or_qa', r'\bqa\b|\blow\b(?! level)|informational|dust|negligible|minimal (loss|impact)|small (loss|amount)|no (real |significant )?(impact|loss)|not (a )?(significant|meaningful)|0\.01%|\$10\b|grief(ing)? without|doesn\'t (lead|cause) (to )?(a )?loss'),
    ('likelihood_or_preconditions', r'likelihood|unlikely|low probability|edge case|external (condition|factor)|specific (state|conditions?)|requires? (a |that |the )?.{0,40}(to happen|condition)|highly constrained|constraints?|extensive|improbable|rare'),
    ('design_or_intended', r'intended|by design|design (choice|decision)|expected behaviou?r|works as (intended|expected)|this is the expected|is fine|not a bug|desired behaviou?r|on purpose|feature'),
    ('out_of_scope', r'out of scope|not in scope|oos\b|outside (of )?(the )?scope|scope (does not|doesn\'t)|not in the scope|future integration|future (code|upgrade|implementation)'),
    ('duplicate_or_dedup', r'duplicate|dup of|same root cause|different root cause|group(ed)? (with|together)|separate (issue|finding)|not a dup'),
    ('partial_credit_or_quality', r'partial|50%|25%|75%|satisfactory|unsatisfactory|quality|selected for report|best report|primary (issue|report)|chosen as|well.?written|more (detailed|thorough|complete)|lacks? (the )?(impact|detail)'),
    ('severity_down', r'downgrad|medium (is|seems|severity is) (more )?appropriate|should be medium|medium is more|not high|lower(ed)? (the )?severity|to medium|to low|to qa|severity is overinflated|overstat'),
    ('severity_up', r'upgrad|should be high|high (is|seems) (more )?appropriate|to high|raise (the )?severity|increase (the )?severity'),
    ('front_run_or_chain', r'front.?run|mempool|sequencer|private mempool|arbitrum|optimism|base chain|l2|block (stuffing|time)|reorg'),
    ('token_assumption', r'weird|fee.on.transfer|rebasing|non.?standard|blacklist|usdt|erc777|decimals'),
    ('rules_cited', r'sherlock(\'s)? (rules|criteria|docs|guidelines)|judging (rules|criteria|guidelines)|according to (the )?(rules|criteria|docs)|c4 (rules|criteria|severity)|code4rena (rules|severity|criteria)|section [ivx]+|rule [ivx]+\.|\bII\.\d|\bIV\.\d|\bV\.\d|supreme court|\bSC\b'),
]
def cats(t):
    tl = t.lower()
    return [n for n, p in CATS if re.search(p, tl, re.I | re.S)]

def is_judge(c):
    if c['platform'] == 'Code4rena': return c.get('role', '').lower() == 'judge'
    return c['who'] in SH_JUDGES and not c['who'].startswith('sherlock-admin')

out = {}
J = [c for c in C if is_judge(c) and len(c['text']) > 40]
for c in J: c['cats'] = cats(c['text'])
out['judge_comments'] = dict(n=len(J), by_platform=collections.Counter(c['platform'] for c in J),
                             cats={k: dict(n=sum(k in c['cats'] for c in J), sherlock=sum(k in c['cats'] for c in J if c['platform'] == 'Sherlock'),
                                           c4=sum(k in c['cats'] for c in J if c['platform'] == 'Code4rena')) for k, _ in CATS})
# Sponsor comments (C4 sponsor roles; Sherlock: handles that are not judges, not admin, and not escalating)
SP = [c for c in C if c['platform'] == 'Code4rena' and c.get('role', '').lower() not in ('judge', 'warden', 'lookout', 'validator', 'zenith', 'c4 staff', 'c4') and len(c['text']) > 20]
for c in SP: c['cats'] = cats(c['text'])
verbs = collections.Counter(c.get('verb') for c in C if c['platform'] == 'Code4rena' and c.get('role', '').lower() not in ('judge', 'warden', 'lookout', 'validator'))
out['c4_sponsor_verbs'] = verbs.most_common(12)
out['c4_sponsor_cats'] = {k: sum(k in c['cats'] for c in SP) for k, _ in CATS}
out['c4_sponsor_n'] = len(SP)
# disputes: C4 findings where the sponsor disputed and what the judge said
disp = collections.defaultdict(list)
for c in C:
    if c['platform'] == 'Code4rena': disp[(c['contest'], c['finding'])].append(c)
nd = [k for k, v in disp.items() if any('disput' in (x.get('verb') or '') for x in v)]
out['c4_findings_sponsor_disputed_but_valid'] = dict(n=len(nd), of=len(disp))

# Sherlock escalations
esc, res = [], {}
by_issue = collections.defaultdict(list)
for c in C:
    if c['platform'] == 'Sherlock': by_issue[(c['contest'], c['finding'])].append(c)
for key, cs in by_issue.items():
    status = {}
    for c in cs:
        for m in re.finditer(r'^\s*-\s*\[?@?([\w\-\.]+)\]?(?:\([^)\n]*\))?\s*:\s*(accepted|rejected)', c['text'], re.M | re.I): status[m.group(1)] = m.group(2).lower()
    for c in cs:
        if c['who'].startswith('sherlock-admin') or not re.match(r'\s*escalate', c['text'], re.I): continue
        t = c['text']; tl = t.lower()
        sev = c['severity']
        if re.search(r'\b(invalid|not valid|low|informational|qa|should be (closed|excluded))\b', tl) and not re.search(r'should be (valid|medium|high)', tl): direction = 'to invalid/low'
        elif sev == 'High' and re.search(r'\bmedium\b', tl): direction = 'High to Medium'
        elif sev == 'Medium' and re.search(r'\bhigh\b', tl): direction = 'Medium to High'
        elif re.search(r'duplicate|dup\b|same root', tl): direction = 'duplication'
        else: direction = 'other'
        esc.append(dict(contest=c['contest'], finding=c['finding'], severity=sev, who=c['who'], direction=direction, cats=cats(t),
                        outcome=status.get(c['who'], 'unknown'), url=c['url'], text=t[:600]))
out['sherlock_escalations'] = dict(n=len(esc),
    by_direction={d: dict(n=sum(e['direction'] == d for e in esc), accepted=sum(e['direction'] == d and e['outcome'] == 'accepted' for e in esc),
                          rejected=sum(e['direction'] == d and e['outcome'] == 'rejected' for e in esc)) for d in ['to invalid/low', 'High to Medium', 'Medium to High', 'duplication', 'other']},
    invalidation_arguments={k: dict(n=sum(k in e['cats'] for e in esc if e['direction'] == 'to invalid/low'),
                                     accepted=sum(k in e['cats'] and e['outcome'] == 'accepted' for e in esc if e['direction'] == 'to invalid/low'),
                                     rejected=sum(k in e['cats'] and e['outcome'] == 'rejected' for e in esc if e['direction'] == 'to invalid/low')) for k, _ in CATS})
json.dump(esc, open(W / 'escalations.json', 'w'), indent=0)
json.dump(J, open(W / 'judge_comments.json', 'w'), indent=0)
json.dump(out, open(W / 'judge_results.json', 'w'), indent=1, default=str)
print(json.dumps(out, indent=1, default=str)[:6000])
