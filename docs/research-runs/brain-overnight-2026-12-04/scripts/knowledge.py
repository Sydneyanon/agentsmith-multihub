"""Structured knowledge from the 919 DeFiHackLabs written accounts, linked to the recovered contracts and the five-engine run.
Every field says where it came from: 'account' (explanation.md), 'plan' (code-recovery-919.json), 'poc' (static text features of the
local PoC file; never executed), 'recovered' (Sourcify meta), 'engines' (run5-all.json). PoC-derived features are parser-derived text
hints about the ATTACK, not evidence about the vulnerable contract and not independent of each other."""
import json, os, re, sys, collections
S = os.path.dirname(os.path.abspath(__file__)); LIB = os.path.expanduser('~/.cache/agentsmith-library')
DF = f'{LIB}/sources/defihacklabs'
plan = {x['id']: x for x in json.load(open(f'{S}/../audit/code-recovery-919.json'))['list']}
rep = json.load(open(sys.argv[1])); targets = collections.defaultdict(list)
for t in rep['targets']: targets[t['entry']].append(t)
run5 = json.load(open(f'{S}/run5-all.json')) if os.path.exists(f'{S}/run5-all.json') else {}
FEAT = {  # attack primitive -> regex over the PoC text (static hints)
  'flash_loan': r'flash(Loan|loan|Swap|swap)|\bflash\(|executeOperation|uniswapV2Call|pancakeCall|uniswapV3FlashCallback|receiveFlashLoan|DPPFlashLoanCall|onMorphoFlashLoan',
  'amm_swap': r'swapExactTokensFor|swapTokensForExact|\.swap\(|getAmountsOut|exactInput',
  'reserves_or_spot_price': r'getReserves|\.sync\(\)|\.skim\(|balanceOf\(address\(pair|slot0\(',
  'reentry_callback': r'receive\(\) external payable|fallback\(\) external|onERC721Received|onERC1155Received|tokensReceived|onFlashLoan',
  'oracle': r'latestRoundData|getPrice|oracle|Oracle|TWAP|consult\(',
  'approval_abuse': r'transferFrom\(\s*(victim|address\(victim|user)|permit\(|approve\(address\(this\)',
  'initializer': r'initialize\(|init\(',
  'signature': r'ecrecover|vm\.sign|signature|permit\(',
  'governance': r'propose\(|castVote|delegate\(|execute\(',
  'bridge_crosschain': r'bridge|Bridge|relay|Relay|crossChain|lzReceive',
  'donation_or_inflation': r'donate|transfer\(address\(vault|deposit\(1\)|mint\(1\)',
  'rounding_precision': r'rounding|precision|1e18 \- 1|\bwei\b',
}
CAT = [  # account free-text root cause -> coarse family (the Library class is kept as recorded; this is a second, documented reading)
  ('price-oracle-manipulation', r'price|oracle|manipulat'), ('access-control', r'access|permission|unprotected|authori|owner|privilege'),
  ('reentrancy', r'reentr|re-entr'), ('input-validation', r'validat|input|parameter|check'), ('logic', r'logic|calculat|accounting|incorrect'),
  ('arithmetic-precision', r'overflow|underflow|precision|rounding|division'), ('flash-loan', r'flash'), ('signature', r'signature|replay'),
  ('key-or-offchain', r'private key|compromis|phish|social|front-?end|key leak'), ('bridge', r'bridge|cross-?chain'),
  ('business-logic', r'business'), ('governance', r'governance|vote|proposal'),
]
out = []
for d in sorted(os.listdir(f'{LIB}/entries')):
  if not d.startswith('dfhl-'): continue
  txt = open(f'{LIB}/entries/{d}/explanation.md').read()
  lines = [l.strip() for l in txt.splitlines() if l.strip() and not l.startswith('<!--')]
  title = lines[0].lstrip('# ').strip() if lines else d
  cause = next((l for l in lines[1:] if not l.startswith(('Source:', 'Lost:', 'Proof of concept', 'Vulnerable contract', 'Attack', 'Reference'))), None)
  lost = next((l[5:].strip() for l in lines if l.startswith('Lost:')), None)
  usd = None
  if lost:
    m = re.search(r'\$\s*([\d.,]+)\s*([KkMmBb])?', lost)
    if m:
      try: usd = float(m.group(1).replace(',', '')) * {'k': 1e3, 'm': 1e6, 'b': 1e9}.get((m.group(2) or '').lower(), 1)
      except ValueError: usd = None
  p = plan.get(d, {}); feats = {}
  m = re.search(r'/blob/[0-9a-f]{40}/(src/test/.+\.sol)$', p.get('poc') or '')
  if m and os.path.exists(f'{DF}/{m.group(1)}'):
    poc = open(f'{DF}/{m.group(1)}', errors='replace').read()
    feats = {k: bool(re.search(v, poc)) for k, v in FEAT.items()}
  fam = [f for f, rx in CAT if cause and re.search(rx, cause, re.I)]
  rec_t = [t for t in targets.get(d, []) if t['status'] == 'recovered']
  eng = {}
  for t in rec_t:
    r = run5.get(f"{d}/{t['chain_id']}-{t['address'].lower()}")
    if r: eng[t['address']] = {k: (r.get(k) or {}).get('state') for k in ('structural', 'slither', 'weirdness', 'apex', 'foundry')} | {
      'structural_classes': (r.get('structural') or {}).get('classes'), 'slither_classes': (r.get('slither') or {}).get('classes'),
      'foundry_outcome': (r.get('foundry') or {}).get('outcome'), 'stage5': {k: v['outcome'] for k, v in (r.get('stage5') or {}).items()}}
  out.append({'entry': d, 'title': title, 'year': p.get('year'), 'chain': p.get('chain'),
    'account': {'root_cause_text': cause, 'lost_text': lost, 'lost_usd_parsed': usd},
    'plan': {'library_class': p.get('class'), 'fork_block': p.get('fork_block'), 'protocol_source_links': p.get('protocol_source_links')},
    'derived': {'cause_families': fam, 'poc_attack_primitives': [k for k, v in feats.items() if v], 'poc_read': bool(feats)},
    'recovered': [{k: t.get(k) for k in ('chain_id', 'address', 'name', 'match', 'compiler', 'proxy', 'prepared', 'pinned_solc')} for t in rec_t],
    'engines': eng})
# cross-account patterns
pat = {
  'accounts': len(out),
  'with_recovered_code': sum(1 for o in out if o['recovered']),
  'library_class': collections.Counter(o['plan']['library_class'] for o in out).most_common(),
  'cause_family': collections.Counter(f for o in out for f in o['derived']['cause_families'] or ['(unmatched)']).most_common(),
  'poc_primitives': collections.Counter(f for o in out for f in o['derived']['poc_attack_primitives']).most_common(),
  'by_year': sorted(collections.Counter(o['year'] for o in out).items(), key=lambda x: str(x[0])),
  'loss_usd_total_parsed': sum(o['account']['lost_usd_parsed'] or 0 for o in out),
  'loss_by_class_usd': sorted(((k, round(v)) for k, v in collections.Counter({}).items()), key=lambda x: -x[1]),
}
lc = collections.Counter()
for o in out: lc[o['plan']['library_class']] += o['account']['lost_usd_parsed'] or 0
pat['loss_by_class_usd'] = [(k, round(v)) for k, v in lc.most_common()]
co = collections.Counter()
for o in out:
  ps = sorted(o['derived']['poc_attack_primitives'])
  for i in range(len(ps)):
    for j in range(i + 1, len(ps)): co[(ps[i], ps[j])] += 1
pat['primitive_pairs'] = [(f'{a}+{b}', n) for (a, b), n in co.most_common(10)]
json.dump({'note': __doc__, 'patterns': pat, 'accounts': out}, open(sys.argv[2], 'w'), indent=1)
print(json.dumps(pat, indent=1)[:3500])
