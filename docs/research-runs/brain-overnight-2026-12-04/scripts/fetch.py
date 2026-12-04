"""Recover verified source for the DeFiHackLabs written accounts from Sourcify (public, free, no key). Read-only on the chain-indexing
service; nothing touches a chain or a target. For each account: the contract(s) its PoC names as vulnerable/victim -> chain id ->
Sourcify v2 (exact or partial match) -> one level of proxy resolution. Stores sources + metadata; resumable."""
import json, os, re, sys, time, hashlib, urllib.request, urllib.error
LIB = os.path.expanduser('~/.cache/agentsmith-library'); DF = f'{LIB}/sources/defihacklabs'; OUT = f'{LIB}/recovered'
REC = json.load(open(sys.argv[1]))['list']
CH = {'mainnet':1,'eth':1,'ethereum':1,'mainnet_archive':1,'bsc':56,'bsc_archive_rpc':56,'binance':56,'base':8453,'arbitrum':42161,'polygon':137,'matic':137,
      'avalanche':43114,'avax':43114,'optimism':10,'fantom':250,'linea':59144,'blast':81457,'gnosis':100,'sonic':146,'mantle':5000,'zksync':324,'scroll':534352,'celo':42220,'moonbeam':1284,'cronos':25,'metis':1088,'bera':80094,'berachain':80094,'unichain':130,'sei':1329,'hyperevm':999,'plasma':9745,'monad':143}
HOST = {'etherscan.io':1,'bscscan.com':56,'basescan.org':8453,'arbiscan.io':42161,'polygonscan.com':137,'snowtrace.io':43114,'snowscan.xyz':43114,'optimistic.etherscan.io':10,'ftmscan.com':250,'lineascan.build':59144,'blastscan.io':81457,'gnosisscan.io':100,'sonicscan.org':146}
A = re.compile(r'0x[0-9a-fA-F]{40}')
def chain_of(txt, line):
    m = re.search(r'https?://(?:www\.)?([\w.-]+)/address/', line)
    if m and m.group(1) in HOST: return HOST[m.group(1)]
    f = re.search(r'createSelectFork\(\s*"?([\w-]+)"?', txt)
    return CH.get(f.group(1).lower()) if f else None
def get(url):
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={'user-agent': 'library-recovery/1'}), timeout=40) as r: return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            if e.code == 429: time.sleep(5 * (i + 1)); continue
            time.sleep(2 * (i + 1))
        except Exception: time.sleep(2 * (i + 1))
    return {'_error': 'unreachable'}
def fetch(cid, addr):
    return get(f'https://sourcify.dev/server/v2/contract/{cid}/{addr}?fields=sources,compilation,proxyResolution')
def save(eid, cid, addr, d, role):
    base = f'{OUT}/{eid}/{cid}-{addr.lower()}'; os.makedirs(f'{base}/src', exist_ok=True); files = {}; paths = {}
    for p, s in (d.get('sources') or {}).items():
        c = s.get('content', ''); q = re.sub(r'[^\w./@-]', '_', p).lstrip('/').replace('..', '_')
        q = os.path.normpath(q); k = 1
        while q in files: q = f'__dup{k}/' + os.path.normpath(re.sub(r'[^\w./@-]', '_', p).lstrip('/').replace('..', '_')); k += 1
        os.makedirs(os.path.dirname(f'{base}/src/{q}') or '.', exist_ok=True)
        open(f'{base}/src/{q}', 'w').write(c); files[q] = hashlib.sha256(c.encode()).hexdigest(); paths[q] = p
    spdx = sorted({m for c in (s.get('content','') for s in (d.get('sources') or {}).values()) for m in re.findall(r'SPDX-License-Identifier:\s*([\w.+-]+)', c)})
    meta = {'entry': eid, 'chain_id': cid, 'address': addr, 'role': role, 'source': 'sourcify', 'url': f'https://sourcify.dev/server/v2/contract/{cid}/{addr}',
            'match': d.get('match'), 'verified_at': d.get('verifiedAt'), 'compilation': d.get('compilation'), 'proxy': d.get('proxyResolution'),
            'spdx': spdx, 'files': files, 'source_paths': paths, 'retrieved': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}
    json.dump(meta, open(f'{base}/meta.json', 'w'), indent=1); return meta
log = open(f'{OUT}/log.jsonl', 'a') if os.makedirs(OUT, exist_ok=True) is None else None
done = {json.loads(l)['entry'] for l in open(f'{OUT}/log.jsonl')} if os.path.getsize(f'{OUT}/log.jsonl') else set()
for x in REC:
    eid = x['id']
    if eid in done: continue
    m = re.search(r'/blob/[0-9a-f]{40}/(src/test/.+\.sol)$', x['poc'] or ''); p = f'{DF}/{m.group(1)}' if m else None
    txt = open(p, errors='replace').read() if p and os.path.exists(p) else ''
    lines = [l for l in txt.splitlines() if re.search(r'vulnerable|victim', l, re.I) and A.search(l) and not re.search(r'attack(er)?\b|exploiter', l, re.I)]
    targets = []
    for l in lines:
        cid = chain_of(txt, l)
        for a in A.findall(l):
            if (cid, a.lower()) not in [(c, b.lower()) for c, b in targets]: targets.append((cid, a))
    rec = {'entry': eid, 'targets': [], 'status': None}
    if not txt: rec['status'] = 'no_poc'
    elif not targets: rec['status'] = 'no_named_vulnerable_contract'
    for cid, a in targets[:4]:
        t = {'chain_id': cid, 'address': a}
        if cid is None: t['status'] = 'unknown_chain'; rec['targets'].append(t); continue
        d = fetch(cid, a)
        if d is None or d.get('match') is None: t['status'] = 'not_verified_on_sourcify'
        elif '_error' in d: t['status'] = 'error'
        else:
            meta = save(eid, cid, a, d, 'named'); t['status'] = 'recovered'; t['match'] = d.get('match'); t['name'] = (d.get('compilation') or {}).get('name')
            pr = d.get('proxyResolution') or {}
            for imp in (pr.get('implementations') or [])[:2] if pr.get('isProxy') else []:
                ia = imp.get('address'); di = fetch(cid, ia) if ia else None
                if di and di.get('match') and '_error' not in di:
                    save(eid, cid, ia, di, f'implementation of {a}'); t.setdefault('implementations', []).append({'address': ia, 'name': (di.get('compilation') or {}).get('name')})
        rec['targets'].append(t); time.sleep(0.25)
    if rec['status'] is None: rec['status'] = 'recovered' if any(t['status'] == 'recovered' for t in rec['targets']) else 'not_recovered'
    log.write(json.dumps(rec) + '\n'); log.flush()
