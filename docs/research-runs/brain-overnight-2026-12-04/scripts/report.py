"""Recovery report for the 919 written accounts: counts, per-target provenance, unrecovered list with reasons. Reads only local files."""
import json, os, sys, glob, collections, hashlib
OUT = sys.argv[1]
ROOT = os.path.expanduser('~/.cache/agentsmith-library/recovered')
log = [json.loads(l) for l in open(os.path.join(ROOT, 'log.jsonl'))]
flat = json.load(open(os.path.join(os.path.dirname(__file__), 'flat-index.json')))
cov = {(r['entry'], r['target']): r for r in json.load(open(os.path.join(os.path.dirname(__file__), 'compiler-coverage.json')))['rows']}
flat_by = {(f['entry'], f['target']): f for f in flat}
REASON = {
  'no_named_vulnerable_contract': 'the PoC names no vulnerable/victim contract address (only attacker, token or router addresses, or none)',
  'no_poc': 'no PoC file in the DeFiHackLabs checkout for this account',
  'not_verified_on_sourcify': 'the named contract is not verified on Sourcify (Etherscan/BscScan are blocked from this environment)',
  'unknown_chain': 'the PoC fork target chain is not in the mapping table (no chain id)',
}
targets, per_entry = [], collections.Counter()
for r in log:
  per_entry[r['status']] += 1
  for t in r['targets']:
    tag = f"{t['chain_id']}-{t['address'].lower()}" if t.get('chain_id') else None
    rec = {'entry': r['entry'], 'chain_id': t.get('chain_id'), 'address': t['address'], 'status': t['status'], 'name': t.get('name')}
    if t['status'] == 'recovered':
      for m in glob.glob(os.path.join(ROOT, r['entry'], '*', 'meta.json')):
        meta = json.load(open(m))
        if meta['address'].lower() != t['address'].lower(): continue
        comp = meta.get('compilation') or {}
        rec.update(match=meta['match'], verified_at=meta.get('verified_at'), retrieved=meta.get('retrieved'), source=meta.get('source'), url=meta.get('url'),
                   compiler=comp.get('compilerVersion'), language=comp.get('language'), licence=meta.get('spdx'),
                   proxy=(meta.get('proxy') or {}).get('isProxy'), proxy_type=(meta.get('proxy') or {}).get('proxyType'),
                   files=len(meta.get('files') or {}), role=meta.get('role'))
      f = flat_by.get((r['entry'], tag))
      if f:
        c = cov.get((r['entry'], tag), {})
        rec.update(prepared=f['path'], prepared_sha256=f['sha256'], main_contract=f['contract'], files_used=f.get('files_used'),
                   unresolved_imports=f.get('unresolved_imports') or [], pinned_solc=c.get('chosen'), compile_block=c.get('code'))
    targets.append(rec)
# implementations recovered through proxies are separate meta.json files with role 'implementation'
impl = []
for m in glob.glob(os.path.join(ROOT, '*', '*', 'meta.json')):
  meta = json.load(open(m))
  if meta.get('role') != 'named': impl.append({'entry': meta['entry'], 'address': meta['address'], 'role': meta.get('role'), 'match': meta['match']})
rec_t = [t for t in targets if t['status'] == 'recovered']
entries_recovered = {t['entry'] for t in rec_t}
entries_any_target = {t['entry'] for t in targets}
summary = {
  'accounts': len(log),
  'account_status': dict(per_entry),
  'accounts_with_named_target': len(entries_any_target),
  'accounts_with_at_least_one_recovered_target': len(entries_recovered),
  'targets_named': len(targets),
  'target_status': dict(collections.Counter(t['status'] for t in targets)),
  'recovered_match_quality': dict(collections.Counter(t.get('match') for t in rec_t)),
  'proxies': sum(1 for t in rec_t if t.get('proxy')), 'implementation_sources_recovered': len(impl),
  'chains_recovered': dict(collections.Counter(str(t['chain_id']) for t in rec_t)),
  'licences': dict(collections.Counter(l for t in rec_t for l in (t.get('licence') or ['(none)'])).most_common(12)),
  'prepared_flat_files': len(flat), 'flat_files_with_unresolved_imports': sum(1 for f in flat if f.get('unresolved_imports')),
  'multi_file_sources': sum(1 for t in rec_t if (t.get('files') or 0) > 1),
  'compile_with_pinned_solc': sum(1 for c in cov.values() if c['pinned_ok']), 'compile_blocked': sum(1 for c in cov.values() if not c['pinned_ok']),
  'originals_unchanged_check': 'every original file is stored as fetched under recovered/<entry>/<chain>-<addr>/src with its sha256 in meta.json; verified below',
}
# verify originals against their recorded sha256
bad = 0; checked = 0
for m in glob.glob(os.path.join(ROOT, '*', '*', 'meta.json')):
  meta = json.load(open(m)); base = os.path.join(os.path.dirname(m), 'src')
  for rel, h in (meta.get('files') or {}).items():
    p = os.path.join(base, rel)
    if not os.path.exists(p): bad += 1; continue
    checked += 1
    if hashlib.sha256(open(p, 'rb').read()).hexdigest() != h: bad += 1
summary['original_files_checked'] = checked; summary['original_files_mismatch_or_missing'] = bad
unrec = [{'entry': r['entry'], 'status': r['status'], 'reason': REASON.get(r['status'], r['status']),
          'targets': [{'chain_id': t.get('chain_id'), 'address': t['address'], 'status': t['status'], 'reason': REASON.get(t['status'], t['status'])} for t in r['targets'] if t['status'] != 'recovered']}
         for r in log if r['entry'] not in entries_recovered]
json.dump({'summary': summary, 'targets': targets, 'implementations': impl, 'unrecovered_accounts': unrec}, open(OUT, 'w'), indent=1)
print(json.dumps(summary, indent=1)); print('unrecovered accounts', len(unrec))
