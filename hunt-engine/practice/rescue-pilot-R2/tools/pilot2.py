#!/usr/bin/env python3
"""Rescue pilot R2 driver (DRAFT until TSK approves R2). Same design as R1's pilot.py, with the reading method
accepted after the R1 diagnosis: runner v2 (compaction allowed, new-token and dollar caps) and, for every agent that
reads the contest code, the code map plus MAP-PREAMBLE-v3. Both arms use exactly the same reading tools: rescue
runs are the normal arm's runs plus one stage.

  pilot2.py maps                    build the code map of each case into U/codemap2/<case> (local, free)
  pilot2.py harness CASE...         one harness agent per case
  pilot2.py base CASE...            reviewers A and C per case
  pilot2.py rescue CASE...          one rescue agent per case (needs base runs and a frozen case)
  pilot2.py agent KIND ROOT PROMPT  any other capped run (matcher, sentinel) on a prepared folder
  pilot2.py ledger                  spend so far
  --dry (anywhere)                  build folders and prompts in a throw-away OPS/RUNS, launch nothing

State (map, ledger) lives in OPS2, outside every sandbox; R1's ops/ and runs/ are never touched.
"""
import json, os, secrets, shutil, subprocess, sys, tempfile, threading, time
from pathlib import Path

S = Path('/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad')
U = S / 'unseen1'; H = S / 'wt-integ-1210/hunt-engine'
R1 = H / 'practice/rescue-pilot-R1'; HERE = Path(__file__).resolve().parent.parent
DRY = '--dry' in sys.argv
if DRY:
    sys.argv.remove('--dry')
    _t = Path(tempfile.mkdtemp(prefix='r2dry-', dir=S))
    OPS, RUNS = _t / 'ops2', _t / 'runs2'
else:
    OPS, RUNS = U / 'ops2', U / 'runs2'
OPS.mkdir(parents=True, exist_ok=True); RUNS.mkdir(parents=True, exist_ok=True)
MAPS = U / 'codemap2'
MAPF, LEDGER = OPS / 'MAP.json', OPS / 'ledger.jsonl'
INCOMPLETE = OPS / 'INCOMPLETE'
SLITHER_PY = '/root/.local/share/uv/tools/slither-analyzer/bin/python'

MIN_FREE = 4e9              # DEVIATION-4: free-disk floor checked before every launch
HARD_USD = 120.0            # absolute ceiling (TSK); the per-stage caps below add up to US$118 at most
EST_FACTOR = 1.3            # runner backstop: usage estimate x 1.3 (the estimate ran 22% low on the calibration)
PRICE = {'opus': '4,8,0.2,20', 'fable': '8,16,0.2,40'}   # in, 1-hour cache write, cache read, out ($/MTok)
CAPS = {  # kind: (cap_new, nominal usd, cap_processed, seconds, model, reads_code)
    'harness': (300_000, 5.0, 8_000_000, 3600, 'opus', True),     # 3 runs  = 15
    'base': (500_000, 7.5, 12_000_000, 5400, 'opus', True),       # 6 runs  = 45
    'rescue': (450_000, 7.0, 12_000_000, 5400, 'opus', True),     # 3 runs  = 21
    'matcher': (120_000, 2.0, 4_000_000, 1800, 'opus', False),    # 3 runs  =  6
    'sentinel': (160_000, 5.0, 6_000_000, 3600, 'fable', True),   # 3 runs  = 15
}                                                                 # judge: 8 items x 2 = 16 (judge_gate.py); total 118
MAX_RUNS = {'harness': 3, 'base': 6, 'rescue': 6, 'matcher': 3, 'sentinel': 3}
OVERSHOOT = {'opus': 0.75, 'fable': 1.0}   # the CLI cap is checked after the crossing request: leave one request's room
CAP_STOPS = {'new_tokens_cap', 'est_usd_cap', 'processed_cap', 'peak_backstop', 'timeout', 'cli_error_max_budget_usd'}
COMPACT_WINDOW, PEAK_BACKSTOP = 160_000, 220_000
LENS = {'A': 'A value flows', 'C': 'C state over time'}
LINKED = {'lib', 'node_modules'}
_lock = threading.Lock()


def load_map():
    return json.loads(MAPF.read_text()) if MAPF.exists() else {}


def ledger():
    rows = [json.loads(l) for l in LEDGER.read_text().splitlines()] if LEDGER.exists() else []
    done = {r['rid']: r for r in rows if r['ev'] == 'done'}
    usd = 0.0
    for r in rows:
        if r['ev'] == 'start':
            d = done.get(r['rid'])
            usd += d['usd'] if d else r['usd_cap']
    return usd, rows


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


def add_map(case, root):
    src = MAPS / case
    assert (src / 'OVERVIEW.md').exists(), f'{case}: run `pilot2.py maps` first'
    shutil.copytree(src, root / 'codemap', ignore=shutil.ignore_patterns('codemap.json'))


def preamble(root):
    t = (R1 / 'diagnosis/MAP-PREAMBLE-v3.txt').read_text().replace('{ROOT}', str(root))
    return ('\n\nReading the code\n' + t + f'File paths in the map are relative to {root}/workspace.\n')


def new_root(kind, case, extra):
    M = load_map()
    rid = kind[0] + secrets.token_hex(3)
    root = RUNS / rid
    root.mkdir()
    M[rid] = dict(kind=kind, case=case, root=str(root), **extra)
    MAPF.write_text(json.dumps(M, indent=1))
    return rid, root


def launch(rid, kind, root, prompt):
    cap_new, usd, cap_proc, secs, model, _ = CAPS[kind]
    pf = OPS / f'prompt-{rid}.txt'; pf.write_text(prompt)
    if DRY:
        print(f'[pilot2] DRY {rid} {kind} root={root} prompt={pf} ({len(prompt)} chars)', flush=True)
        return None
    with _lock:
        spent, rows = ledger()
        if INCOMPLETE.exists():
            print(f'[pilot2] REFUSED {rid}: pilot marked INCOMPLETE ({INCOMPLETE.read_text().strip()})', flush=True)
            return None
        if sum(1 for r in rows if r['ev'] == 'start' and r['kind'] == kind) >= MAX_RUNS[kind]:
            print(f'[pilot2] REFUSED {rid}: {kind} already has its {MAX_RUNS[kind]} runs (no retries)', flush=True)
            return None
        if shutil.disk_usage(S).free < MIN_FREE:   # DEVIATION-4: never launch onto a nearly full disk
            print(f'[pilot2] REFUSED {rid}: free disk {shutil.disk_usage(S).free/1e9:.1f} GB < {MIN_FREE/1e9:.0f} GB', flush=True)
            return None
        if spent + usd > HARD_USD:
            print(f'[pilot2] REFUSED {rid}: committed ${spent:.2f}; its ${usd} cap would pass ${HARD_USD}', flush=True)
            return None
        with open(LEDGER, 'a') as f:
            f.write(json.dumps({'ev': 'start', 'rid': rid, 'kind': kind, 'usd_cap': usd, 'cap_new': cap_new,
                                't': time.time()}) + '\n')
    out = OPS / f'out-{rid}'
    t0 = time.time()
    subprocess.run([sys.executable, str(H / 'tools/capped_agent_v2.py'), '--root', str(root), '--prompt-file', str(pf),
                    '--model', model, '--guard', str(H / 'tools/iso_guard.py'),
                    '--guard-log', str(OPS / f'guard-{rid}' / 'guard.log'), '--out', str(out),
                    '--cap-new', str(cap_new), '--budget-usd', str(usd - OVERSHOOT[model]), '--price', PRICE[model],
                    '--est-factor', str(EST_FACTOR), '--cap-processed', str(cap_proc),
                    '--compact-window', str(COMPACT_WINDOW), '--peak-backstop', str(PEAK_BACKSTOP),
                    '--max-seconds', str(secs)],
                   stdout=open(OPS / f'runner-{rid}.log', 'w'), stderr=subprocess.STDOUT)
    s = json.load(open(out / 'summary.json')) if (out / 'summary.json').exists() else {}
    cost = s.get('cost_usd')
    if cost is None:  # stopped by the runner: no CLI figure; count the corrected estimate, never less than half the cap
        cost = max((s.get('est_usd') or 0) * EST_FACTOR, usd / 2) if s else usd
    row = {'ev': 'done', 'rid': rid, 'kind': kind, 'usd': round(cost, 4), 'cli_cost': s.get('cost_usd'),
           'est_usd': s.get('est_usd'), 'stop': s.get('stop'), 'new_tokens': s.get('new_tokens'),
           'peak_context': s.get('peak_context'), 'compactions': s.get('compactions'),
           'processed': s.get('processed_tokens'), 'secs': round(time.time() - t0)}
    log(row)
    print('[pilot2]', json.dumps(row), flush=True)
    if row['stop'] in CAP_STOPS or not s:
        with _lock:
            INCOMPLETE.write_text(f"{rid} ({kind}) stopped: {row['stop'] or 'no summary'}\n")
        print(f'[pilot2] INCOMPLETE: {rid} ({kind}) hit {row["stop"]}; no further run will start', flush=True)
    return row


def par(jobs):
    ts = [threading.Thread(target=launch, args=j) for j in jobs]
    [t.start() for t in ts]; [t.join() for t in ts]


def fill(t, **kw):
    for k, v in kw.items():
        t = t.replace('{' + k + '}', str(v))
    return t


def maps(cases):
    for c in cases:
        base = U / 'base' / c
        out = MAPS / c
        if out.exists():
            print(f'[pilot2] map {c}: exists'); continue
        r = subprocess.run([SLITHER_PY, str(H / 'tools/codemap.py'), '.', '--scope', str(base / 'stage1/scope.json'),
                            '--out', str(out)], cwd=base / 'workspace', capture_output=True, text=True)
        print(f'[pilot2] map {c}:', (r.stdout.strip().splitlines() or ['FAILED: ' + r.stderr[-300:]])[-1])


def harness(cases):
    jobs = []
    for c in cases:
        base = U / 'base' / c
        rid, root = new_root('harness', c, {})
        copy_ws(base / 'workspace', root / 'workspace')
        (root / 'stage1').mkdir(); shutil.copy(base / 'stage1/scope.json', root / 'stage1/scope.json')
        add_map(c, root)
        jobs.append((rid, 'harness', root, fill((R1 / 'prompts/HARNESS.txt').read_text(), ROOT=root) + preamble(root)))
    par(jobs)


def base_runs(cases):
    jobs = []
    wrapper = (R1 / 'prompts/WRAPPER-R1.txt').read_text()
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
            add_map(c, root)
            jobs.append((rid, 'base', root, fill(wrapper, LETTER=L, LENS=LENS[L], ROOT=root) + preamble(root)))
    par(jobs)


def rescue(cases):
    M = load_map(); jobs = []
    for c in cases:
        frozen = U / 'frozen2' / c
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
        (root / 'workspace/test/hvlib').mkdir(parents=True, exist_ok=True)   # DEVIATION-3
        shutil.copy(H / 'tools/hvlib/HVLib.sol', root / 'workspace/test/hvlib/HVLib.sol')
        (root / 'ai-tasks/triage/test').mkdir(parents=True)
        (root / 'ai-tasks/triage/items.json').write_text(json.dumps(items, indent=1))
        add_map(c, root)
        jobs.append((rid, 'rescue', root, fill((R1 / 'prompts/RESCUE.txt').read_text(), ROOT=root) + preamble(root)))
    par(jobs)


if __name__ == '__main__':
    cmd, args = sys.argv[1], sys.argv[2:]
    if cmd == 'maps': maps(args)
    elif cmd == 'harness': harness(args)
    elif cmd == 'base': base_runs(args)
    elif cmd == 'rescue': rescue(args)
    elif cmd == 'agent':
        kind, root, prompt = args
        p = fill(Path(prompt).read_text(), ROOT=root)
        launch(Path(root).name, kind, Path(root), p + (preamble(Path(root)) if CAPS[kind][5] and (Path(root) / 'codemap').exists() else ''))
    elif cmd == 'ledger':
        usd, rows = ledger(); print(f'committed ${usd:.2f} of ${HARD_USD}, {sum(r["ev"]=="start" for r in rows)} runs')
    if DRY:
        print('[pilot2] dry folders in', OPS.parent)
