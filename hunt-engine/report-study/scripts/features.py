"""Regex features of a report text. Transparent on purpose: every feature is a rule anyone can re-run."""
import re

CANON = [
    ('summary', r'summary|tl;?dr|overview'),
    ('description', r'vulnerability details?|finding description|description|details?|bug description|issue details?|explanation|the (bug|issue|problem)'),
    ('root_cause', r'root cause'),
    ('internal_pre', r'internal pre-?conditions?'),
    ('external_pre', r'external pre-?conditions?'),
    ('attack_path', r'attack path|attack scenario|exploit scenario|scenario|steps to reproduce'),
    ('impact', r'impact'),
    ('likelihood', r'likelihood'),
    ('severity', r'severity|risk'),
    ('poc', r'proof of concept|poc|coded poc|test case|proof'),
    ('code_snippet', r'code snippets?|lines of code|affected code|relevant code'),
    ('tool', r'tools? used'),
    ('mitigation', r'mitigation|recommendation|recommended|fix|remediation|suggested'),
    ('references', r'references?|links?'),
]

def canon(h):
    h = re.sub(r'[`*_#:\[\]]', '', h).strip().lower()
    for name, pat in CANON:
        if re.match(r'^(\d+[\.\)]\s*)?(' + pat + r')\b', h): return name
    return None

def clean(text, platform):
    t = text
    if platform == 'Sherlock':
        # drop the anonymised author line and the claimed severity line Sherlock puts on top
        lines = t.splitlines()
        i = 0
        while i < min(6, len(lines)) and not lines[i].lstrip().startswith('#'): i += 1
        t = '\n'.join(lines[i:]) if i < 6 else t
    else:
        # Code4rena report: drop the platform-added 'Submitted by' line and the bare lines-of-code link block
        t = re.sub(r'^\*Submitted by.*$', '', t, flags=re.M)
        t = re.sub(r'^(<https?://[^>]+>(<br>)?\s*)+$', '', t, flags=re.M)
        t = re.sub(r'^##\s+\[\[?([HM])-\d+\]\s*(.*?)\]?\(\S+\)\s*$', lambda m: '# ' + m.group(2).rstrip(']'), t, count=1, flags=re.M)
    return t

def sections(t):
    out = []
    for m in re.finditer(r'^(#{1,6}\s+(.+)|\*\*([^*\n]{3,60})\*\*:?\s*$)', t, re.M):
        h = m.group(2) or m.group(3)
        c = canon(h)
        if c and (not out or out[-1] != c): out.append(c)
    return out

def section_text(t, name):
    parts = re.split(r'^(?:#{1,6}\s+(.+)|\*\*([^*\n]{3,60})\*\*:?\s*)$', t, flags=re.M)
    # parts: [pre, h1a, h1b, body1, h2a, h2b, body2...]
    res = []
    for i in range(1, len(parts) - 2, 3):
        h = parts[i] or parts[i + 1] or ''
        if canon(h) == name: res.append(parts[i + 2] or '')
    return '\n'.join(res)

CODE = re.compile(r'```(\w*)\n(.*?)```', re.S)
HEDGE = re.compile(r'\b(may|might|could|possibly|potentially|perhaps|seems?|appears?|likely|probably)\b', re.I)
INTENSE = re.compile(r'\b(critical|severe|severely|catastrophic|devastating|huge|massive|enormous|completely|totally|entire|all funds|drain(s|ed)?)\b', re.I)
FIRSTP = re.compile(r'\b(I|I\'m|I\'ve|we|our|my)\b')

def title_of(t):
    m = re.search(r'^#{1,2}\s+(.+)$', t, re.M)
    ti = m.group(1).strip() if m else t.strip().splitlines()[0][:200] if t.strip() else ''
    ti = re.sub(r'^\[\[?[HM]-\d+\]\s*', '', ti)
    ti = re.sub(r'\]\(https?://\S+\)\s*$', '', ti).strip('[] ')
    return ti

def title_feats(ti):
    ti0 = ti
    tl = ti.lower()
    w = len(re.findall(r'\S+', ti))
    return dict(
        t_words=w,
        t_backtick_or_fn=bool(re.search(r'`[^`]+`|\w+\(\)|\b[a-z]+[A-Z]\w*\b|\b[A-Z][a-z]+[A-Z]\w*\b', ti0)),
        t_causal=bool(re.search(r'\b(leads? to|leading to|result(s|ing)? in|causes?|causing|allows?|allowing|enables?|lets|can be|can|will|due to|because|which|so that|making|preventing|prevents?)\b', tl)),
        t_mechanism_and_effect=bool(re.search(r'\b(leads? to|leading to|result(s|ing)? in|causes?|causing|allows?|allowing|enables?|due to|because|making|preventing|prevents?|so)\b', tl) and w >= 6),
        t_impact_word=bool(re.search(r'\b(loss|lose|losses|steal|stolen|drain|lock(ed|s)?|stuck|frozen|freeze|dos|denial|brick|insolven|bad debt|overpay|underpay|inflat|manipulat|theft|grief|block(ed|s)?|revert|unable|cannot|can\'t|prevent|incorrect|wrong|excess|more|less|fail)\w*', tl)),
        t_money_word=bool(re.search(r'\b(loss|lose|losses|steal|stolen|drain|theft|funds?|insolven|bad debt|overpay|underpay|profit)\w*', tl)),
        t_actor=bool(re.search(r'\b(attacker|malicious|user|users|anyone|lender|borrower|depositor|liquidator|lp|lps|owner|admin|protocol|staker|holder|victim|whale)s?\b', tl)),
        t_vague_start=bool(re.match(r'^(incorrect|wrong|improper|missing|lack of|no |insufficient|potential|possible|issue|bug|unsafe|inconsistent)\b', tl)),
        t_hedge=bool(re.search(r'\b(may|might|could|possibly|potentially|potential)\b', tl)),
        t_starts_with_code=bool(re.match(r'^`|^\w+\.\w+|^\w+\(\)|^[A-Z]\w*[a-z][A-Z]\w*', ti0)),
    )

def feats(text, platform):
    t = clean(text, platform)
    body_wo_code = CODE.sub(' ', t)
    words = len(re.findall(r'\S+', body_wo_code))
    codes = CODE.findall(t)
    code_lines = sum(c[1].count('\n') for c in codes)
    secs = sections(t)
    imp = section_text(t, 'impact')
    poc = section_text(t, 'poc') + '\n' + section_text(t, 'attack_path')
    mit = section_text(t, 'mitigation')
    lines = t.splitlines()
    numbered = sum(1 for l in lines if re.match(r'^\s*(\d+[\.\)]|step \d+)\s+\S', l, re.I))
    test_code = any(re.search(r'function\s+test\w*\s*\(|forge test|vm\.(prank|startPrank|warp|deal|expectRevert|roll)|#\[test\]|cargo test|\bit\(\s*["\']|describe\(|assert(Eq|Lt|Gt|Le|Ge|True|False|ApproxEq\w*)?\s*\(|assert(_eq)?!\(', c[1]) for c in codes)
    run_cmd = bool(re.search(r'forge test|cargo test|npx hardhat test|yarn test|npm (run )?test|--match-test|--mt\b|make test', t))
    arith = len(re.findall(r'\d[\d_,\.]*(e\d+)?\s*[\*/\+\-x×]\s*\d[\d_,\.]*(e\d+)?\s*(=|≈|->|→)\s*-?\d', body_wo_code)) + len(re.findall(r'^\s*[-*]?\s*\w[\w ]{0,30}=\s*\d[\d_,\.]*(e\d+)?\s*[\*/\+\-]\s*\d', body_wo_code, re.M))
    gh_line_links = len(re.findall(r'github\.com/[^\s)\]>]+#L\d+', t))
    any_links = len(re.findall(r'https?://github\.com/[^\s)\]>]+/blob/', t))
    audit_marks = len(re.findall(r'@audit|@>|<-{2,}|<=+\s*(here|bug|issue)|// ?(BUG|ISSUE|HERE|VULN|!!!)|\^{3,}', t, re.I))
    quant = re.findall(r'(\$\s?\d[\d,\.]*\s?[kKmM]?\b|\d[\d,\.]*\s?%|\d[\d_,\.]*(e\d+)?\s*(USDC|USDT|DAI|WETH|ETH|BTC|WBTC|tokens?|shares?|wei|gwei)\b)', body_wo_code)
    imp_quant = re.findall(r'(\$\s?\d[\d,\.]*|\d[\d,\.]*\s?%|\d[\d_,\.]*(e\d+)?\s*(USDC|USDT|DAI|WETH|ETH|BTC|WBTC|tokens?|shares?|wei))', CODE.sub(' ', imp))
    f = dict(
        words=words, code_blocks=len(codes), code_lines=code_lines,
        sections='>'.join(secs), n_sections=len(secs),
        has_summary='summary' in secs, has_root_cause='root_cause' in secs, has_impact='impact' in secs, has_poc='poc' in secs,
        has_attack_path='attack_path' in secs, has_preconditions=('internal_pre' in secs or 'external_pre' in secs),
        has_mitigation='mitigation' in secs, has_tool='tool' in secs, has_likelihood='likelihood' in secs or bool(re.search(r'\blikelihood\b', t, re.I)),
        gh_line_links=gh_line_links, gh_links=any_links, audit_marks=audit_marks,
        backtick_ids=len(re.findall(r'`[^`\n]{2,60}`', body_wo_code)),
        proof_test=test_code, proof_run_cmd=run_cmd, proof_steps=numbered >= 3, proof_arith=arith >= 1,
        proof_none=not (test_code or numbered >= 3 or arith >= 1),
        quant_any=len(quant) > 0, n_quant=len(quant), impact_words=len(re.findall(r'\S+', CODE.sub(' ', imp))), impact_quant=len(imp_quant) > 0,
        impact_who=bool(re.search(r'\b(users?|depositors?|lenders?|borrowers?|lps?|liquidity providers?|stakers?|holders?|protocol|treasury|vault|victims?|liquidators?)\b', imp, re.I)),
        impact_precond_words=bool(re.search(r'\b(if|when|only|requires?|provided that|as long as|precondition|assum)\b', imp, re.I)),
        sev_argued=bool(re.search(r'\b(severity|likelihood)\b.{0,80}\b(high|medium|low)\b|\b(high|medium)\b.{0,40}\b(because|since|as)\b|according to (the )?(sherlock|c4|code4rena)|sherlock(\'s)? (rules|criteria|guidelines)|judging (rules|criteria|guidelines)|code4rena severity|c4 severity', t, re.I | re.S)),
        sev_rules_cited=bool(re.search(r'sherlock(\'s)? (rules|criteria|guidelines|docs)|judging (rules|criteria|guidelines)|docs\.sherlock|docs\.code4rena|severity (criteria|categorization|definitions?)|c4 (severity|criteria)', t, re.I)),
        mit_diff=bool(re.search(r'```diff', t)) or bool(re.search(r'^\s*[+-]\s{1,4}\S.*;\s*$', mit, re.M)),
        mit_words=len(re.findall(r'\S+', CODE.sub(' ', mit))),
        mit_consider=bool(re.match(r'\s*(consider|it is recommended|we recommend|recommend)', CODE.sub(' ', mit).strip(), re.I)),
        hedge_per_k=1000 * len(HEDGE.findall(body_wo_code)) / max(words, 1),
        intense_per_k=1000 * len(INTENSE.findall(body_wo_code)) / max(words, 1),
        firstp_per_k=1000 * len(FIRSTP.findall(body_wo_code)) / max(words, 1),
        exclaim=body_wo_code.count('!') - body_wo_code.count('!='),
        caps_words=len(re.findall(r'\b[A-Z]{4,}\b', re.sub(r'\b(USDC|USDT|WETH|WBTC|ERC\d+|EOA|DAO|NFT|TWAP|POC|OOG|DOS|AMM|LTV|APR|APY|ETH|HIGH|MEDIUM|NOTE|TODO|ETHE|README)\b', '', body_wo_code))),
        tool_manual_only=bool(re.search(r'tools? used\W+\s*manual (review|audit)\s*$', t, re.I | re.M)),
        mentions_known=bool(re.search(r'known issue|not a known|readme', t, re.I)),
    )
    f.update(title_feats(title_of(t)))
    return f
