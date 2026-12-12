#!/usr/bin/env python3
"""Rescue pilot R1 driver. Builds blinded run folders and launches capped agents, enforcing the pilot hard cap.

  pilot.py harness CASE...          one harness agent per case
  pilot.py base CASE...             reviewers A and C per case
  pilot.py rescue CASE...           one rescue agent per case (needs base runs and a frozen case)
  pilot.py agent KIND ROOT PROMPT   any other capped run (matcher, sentinel) on a prepared folder
  pilot.py ledger                   spend so far

State (map, ledger) lives in OPS, outside every sandbox. Runs launched by one command run in parallel.
"""
import json, os, secrets, shutil, subprocess, sys, threading, time
from pathlib import Path

S = Path('/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad')
U = S / 'unseen1'; H = S / 'wt-integ-1210/hunt-engine'; HERE = Path(__file__).resolve().parent.parent
OPS = U / 'ops'; RUNS = U / 'runs'; OPS.mkdir(exist_ok=True); RUNS.mkdir(exist_ok=True)
MAPF, LEDGER = OPS / 'MAP.json', OPS / 'ledger.jsonl'
HARD_TOKENS, HARD_USD = 2_500_000, 120.0
CAPS = {  # kind: (cap tokens, margin, usd, seconds, model)
    'harness': (120_000, 15_000, 8, 3600, 'opus'),
    'base': (160_000, 15_000, 10, 5400, 'opus'),
    'rescue': (180_000, 15_000, 12, 5400, 'opus'),
    'matcher': (60_000, 12_000, 3, 1800, 'opus'),
    'sentinel': (120_000, 15_000, 8, 3600, 'fable'),
}
LENS = {'A': 'A value flows', 'C': 'C state over time'}
LINKED = {'lib', 'node_modules'}
_lock = threading.Lock()


def load_map():
    return json.loads(MAPF.read_text()) if MAPF.exists() else {}


def ledger():
    rows = [json.loads(l) for l in LEDGER.read_text().splitlines()] if LEDGER.exists() else []
    done = {r['rid']: r for r in rows if r['ev'] == 'done'}
    tok = usd = 0
    for r in rows:
        if r['ev'] != 'start':
            continue
        d = done.get(r['rid'])
        tok += d['tokens'] if d else r['cap']
        usd += d['usd'] if d else r['usd_cap']
    return tok, usd, rows


def log(row):
    with _lock, open(LEDGER, 'a') as f:
        f.write(json.dumps(row) + '\n')


def copy_ws(src, dst):
    dst.mkdir(parents=True)
    for e in src.iterdir():
        if e.name in ('out', 'cache', 'cache_forge', '.git'):
            continue
        if e.name in LINKED and e.is_dir():
            subprocess.run(['cp', '-al', str(e), str(dst / e.name)], check=True)
        elif e.is_dir():
            shutil.copytree(e, dst / e.name, symlinks=True)
        else:
            shutil.copy2(e, dst / e.name, follow_symlinks=False)


def new_root(kind, case, extra):
    M = load_map()
    rid = kind[0] + secrets.token_hex(3)
    root = RUNS / rid
    root.mkdir()
    M[rid] = dict(kind=kind, case=case, root=str(root), **extra)
    MAPF.write_text(json.dumps(M, indent=1))
    return rid, root


def launch(rid, kind, root, prompt):
    cap, margin, usd, secs, model = CAPS[kind]
    with _lock:
        tok, spent, _ = ledger()
        if tok + cap > HARD_TOKENS or spent + usd > HARD_USD:
            print(f'[pilot] REFUSED {rid}: committed {tok} tokens / ${spent:.2f}; cap would pass the hard cap', flush=True)
            return None
        with open(LEDGER, 'a') as f:
            f.write(json.dumps({'ev': 'start', 'rid': rid, 'kind': kind, 'cap': cap, 'usd_cap': usd, 't': time.time()}) + '\n')
    pf = OPS / f'prompt-{rid}.txt'; pf.write_text(prompt)
    out = OPS / f'out-{rid}'
    t0 = time.time()
    subprocess.run([sys.executable, str(H / 'tools/capped_agent.py'), '--root', str(root), '--prompt-file', str(pf),
                    '--cap-tokens', str(cap), '--margin', str(margin), '--model', model,
                    '--guard', str(H / 'tools/iso_guard.py'), '--guard-log', str(OPS / f'guard-{rid}' / 'guard.log'),
                    '--budget-usd', str(usd), '--max-seconds', str(secs), '--out', str(out)],
                   stdout=open(OPS / f'runner-{rid}.log', 'w'), stderr=subprocess.STDOUT)
    s = json.load(open(out / 'summary.json')) if (out / 'summary.json').exists() else {}
    row = {'ev': 'done', 'rid': rid, 'kind': kind, 'tokens': s.get('tokens', cap), 'processed': s.get('processed_tokens'),
           'usd': s.get('cost_usd') or usd, 'capped': s.get('capped'), 'secs': round(time.time() - t0)}
    log(row)
    print('[pilot]', json.dumps(row), flush=True)
    return row


def par(jobs):
    ts = [threading.Thread(target=launch, args=j) for j in jobs]
    [t.start() for t in ts]; [t.join() for t in ts]


def fill(t, **kw):
    for k, v in kw.items():
        t = t.replace('{' + k + '}', str(v))
    return t


def harness(cases):
    jobs = []
    for c in cases:
        base = U / 'base' / c
        rid, root = new_root('harness', c, {})
        copy_ws(base / 'workspace', root / 'workspace')
        (root / 'stage1').mkdir(); shutil.copy(base / 'stage1/scope.json', root / 'stage1/scope.json')
        jobs.append((rid, 'harness', root, fill((HERE / 'prompts/HARNESS.txt').read_text(), ROOT=root)))
    par(jobs)


def base_runs(cases):
    jobs = []
    wrapper = (HERE / 'prompts/WRAPPER-R1.txt').read_text()
    for c in cases:
        base = U / 'base' / c
        for L in ('A', 'C'):
            rid, root = new_root('base', c, {'letter': L})
            for sub in ('stage0', 'stage1', 'ai-tasks'):
                shutil.copytree(base / sub, root / sub)
            for f in (root / 'ai-tasks').rglob('*.md'):
                f.write_text(f.read_text().replace(str(base), str(root)))
            (root / 'ai-tasks/review' / L).mkdir(parents=True, exist_ok=True)
            (root / 'ai-tasks/review/similar-patterns.json').write_text('[]')
            copy_ws(base / 'workspace', root / 'workspace')
            jobs.append((rid, 'base', root, fill(wrapper, LETTER=L, LENS=LENS[L], ROOT=root)))
    par(jobs)


def rescue(cases):
    M = load_map(); jobs = []
    for c in cases:
        frozen = U / 'frozen' / c
        assert (frozen / 'case.json').exists(), f'{c}: case not frozen'
        items = []
        for rid, m in M.items():
            if m['kind'] != 'base' or m['case'] != c:
                continue
            d = Path(m['root']) / 'ai-tasks/review' / m['letter']
            for lst, fn in (('seen-low', 'seen-low.json'), ('dropped', 'dropped.json')):
                try:
                    L = json.load(open(d / fn))
                except Exception:
                    L = []
                for i, x in enumerate(L if isinstance(L, list) else []):
                    x = x if isinstance(x, dict) else {'title': str(x)}
                    items.append({'item_id': f'{rid}-{lst[0]}{i:02d}', 'list': lst, 'title': x.get('title') or x.get('id'),
                                  'where': x.get('where') or x.get('location') or x.get('file'),
                                  'why': x.get('why') or x.get('reason') or x.get('note')})
        rid, root = new_root('rescue', c, {'n_items': len(items)})
        copy_ws(U / 'base' / c / 'workspace', root / 'workspace')
        t = root / 'workspace/test/triage'; t.mkdir(parents=True, exist_ok=True)
        for f in ('Defaults.sol', 'DeployRef.t.sol', 'HarmOracle.sol', 'OracleSanity.t.sol'):
            shutil.copy(frozen / f, t / f)
        shutil.copy(frozen / 'scope.json', root / 'scope.json')
        (root / 'ai-tasks/triage/test').mkdir(parents=True)
        (root / 'ai-tasks/triage/items.json').write_text(json.dumps(items, indent=1))
        jobs.append((rid, 'rescue', root, fill((HERE / 'prompts/RESCUE.txt').read_text(), ROOT=root)))
    par(jobs)


if __name__ == '__main__':
    cmd, args = sys.argv[1], sys.argv[2:]
    if cmd == 'harness': harness(args)
    elif cmd == 'base': base_runs(args)
    elif cmd == 'rescue': rescue(args)
    elif cmd == 'agent':
        kind, root, prompt = args
        launch(Path(root).name, kind, Path(root), fill(Path(prompt).read_text(), ROOT=root))
    elif cmd == 'ledger':
        tok, usd, rows = ledger(); print(f'committed {tok} tokens, ${usd:.2f}, {sum(r["ev"]=="start" for r in rows)} runs')
