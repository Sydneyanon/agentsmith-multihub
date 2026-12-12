"""Build the bundle for the second (final) independent review of the reading method (TSK, 12 Dec 2026).
Dev cases only (P01, P07, P11, renzo). No unseen-case material, no calibration claims, no answer key beyond the
three published dev bugs already given to the first review."""
import json, random, re, shutil, sys
from pathlib import Path

S = Path('/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad')
H = S / 'wt-integ-1210/hunt-engine'
D = H / 'practice/rescue-pilot-R1/diagnosis'
R1 = S / 'review1/root'
ROOT = S / 'review2/root'
OPS = S / 'review2/ops'
MAPS = {'P01': S / 'codemap-dev/lw1/P01', 'P07': S / 'codemap-dev/lw1/P07', 'P11': S / 'codemap-dev/lw1/P11',
        'renzo': S / 'codemap-dev/renzo-v2'}
LIMITS = ['--model', 'fable', '--cap-new', '120000', '--budget-usd', '2.8', '--price', '8,10,0.2,40',
          '--cap-processed', '4000000', '--compact-window', '160000', '--peak-backstop', '220000',
          '--max-seconds', '2400']


def prepare():
    if ROOT.exists():
        sys.exit('review2 bundle exists')
    (ROOT / 'tools').mkdir(parents=True)
    for t in ('codemap.py', 'capped_agent_v2.py', 'capped_agent.py'):
        shutil.copy(H / 'tools' / t, ROOT / 'tools' / t)
    shutil.copy(D / 'MAP-PREAMBLE-v2.txt', ROOT / 'MAP-PREAMBLE-v2.txt')
    shutil.copytree(R1 / 'runner-test', ROOT / 'runner-test')
    (ROOT / 'results').mkdir()
    shutil.copy(R1 / 'results/runner-v2-tests.txt', ROOT / 'results/runner-v2-tests.txt')
    (ROOT / 'calibration').mkdir()
    shutil.copy(D / 'calibration/summary.json', ROOT / 'calibration/summary.json')
    (ROOT / 'first-review').mkdir()
    shutil.copy(D / 'review1/verdict.json', ROOT / 'first-review/verdict.json')
    shutil.copy(D / 'review1/summary.json', ROOT / 'first-review/run-summary.json')
    (ROOT / 'cases').mkdir()
    shutil.copy(R1 / 'cases/KNOWN-BUGS.md', ROOT / 'cases/KNOWN-BUGS.md')
    for c, m in MAPS.items():
        shutil.copytree(R1 / 'cases' / c / 'src', ROOT / 'cases' / c / 'src')
        shutil.copytree(m, ROOT / 'cases' / c / 'codemap', ignore=shutil.ignore_patterns('codemap.json'))

    # FIXCHECK: old (first-review) map line vs new map line for the functions behind each reported gap
    def line(base, contract, fname):
        out = []
        for p in sorted((base / 'contracts').glob('*.md')):
            for ln in p.read_text().splitlines():
                if re.match(rf'- f {re.escape(fname)}\(', ln):
                    out.append(f'{p.name}: {ln}')
        return out
    checks = [
        ('1 virtual override dispatch', 'P01', '_transferFrom'),
        ('2 this.f() self-calls', 'P01', '_transferFrom'),
        ('3 memory-copy edit', 'P01', '_writeCheckpoint'),
        ('4 storage-pointer parameter writes (caller)', 'P01', 'removeDelegation'),
        ('4b storage-pointer parameter writes (callee)', 'P01', 'removeElement'),
        ('5 assembly builtin listed as call', 'P01', 'safeTransferFrom'),
        ('6 external calls / ETH through internal calls', 'P01', 'transferFrom'),
    ]
    fx = ['# Before/after map lines for the gaps the first review reported',
          'OLD = map the first review saw; NEW = current map in cases/<case>/codemap. Verify NEW against the source.', '']
    for title, c, fn in checks:
        fx.append(f'## {title} ({c} {fn})')
        for tag, base in (('OLD', R1 / 'cases' / c / 'codemap'), ('NEW', ROOT / 'cases' / c / 'codemap')):
            for ln in line(base, None, fn):
                fx.append(f'{tag} {ln}')
        fx.append('')
    xr = (ROOT / 'cases/P01/codemap/XREF.md').read_text().splitlines()
    fx.append('## XREF lines naming VoteEscrow._transferFrom (NEW), to check (virtual)/(this.) callers')
    fx += [l for l in xr if 'VoteEscrow._transferFrom' in l and ('(virtual)' in l or '(this.)' in l)][:6]
    (ROOT / 'FIXCHECK.md').write_text('\n'.join(fx) + '\n')

    # FLAGS: every new-style flag on the dev cases, for the noise assessment
    fl = ['# Every MEMCOPY-EDIT, W-via-storage-param and W-own-storage-param flag on the dev cases', '']
    for c in MAPS:
        for p in sorted((ROOT / 'cases' / c / 'codemap/contracts').glob('*.md')):
            for ln in p.read_text().splitlines():
                if any(k in ln for k in ('MEMCOPY-EDIT', 'W-via-storage-param', 'W-own-storage-param')):
                    fl.append(f'{c} {p.name}: {ln}')
    (ROOT / 'FLAGS.md').write_text('\n'.join(fl) + '\n')

    # SAMPLE: 15 non-view functions, seeded, spread over the four cases
    rnd, rows = random.Random(20261212), []
    for c, k in (('P01', 4), ('P07', 4), ('P11', 4), ('renzo', 3)):
        pool = []
        for p in sorted((ROOT / 'cases' / c / 'codemap/contracts').glob('*.md')):
            for ln in p.read_text().splitlines():
                if ln.startswith('- f ') and ' view]' not in ln and ' pure]' not in ln and re.search(r'L\d+-\d+', ln):
                    pool.append(f'{c} {p.name}: {ln}')
        rows += rnd.sample(pool, k)
    (ROOT / 'SAMPLE-15.md').write_text('# 15 functions sampled with seed 20261212 (non-view, with a body)\n'
                                       'Compare each W/R/Wf/Rf/calls/ext line with the source.\n\n' + '\n'.join(rows) + '\n')
    (ROOT / 'out').mkdir()
    OPS.mkdir(parents=True, exist_ok=True)
    (OPS / 'guard').mkdir(exist_ok=True)
    (OPS / 'prompt.txt').write_text((D / 'REVIEW2-PROMPT.txt').read_text().replace('{ROOT}', str(ROOT)))
    print('bundle ready', ROOT)


def launch():
    import subprocess, time
    if (OPS / 'out').exists():
        sys.exit('review2 already started: no re-run without TSK')
    (OPS / 'ledger.jsonl').open('a').write(json.dumps({'ev': 'start', 't': time.time(), 'limits': LIMITS}) + '\n')
    subprocess.run([sys.executable, str(H / 'tools/capped_agent_v2.py'), '--root', str(ROOT),
                    '--prompt-file', str(OPS / 'prompt.txt'), '--guard', str(H / 'tools/iso_guard.py'),
                    '--guard-log', str(OPS / 'guard/guard.log'), '--out', str(OPS / 'out'), *LIMITS])
    s = json.load(open(OPS / 'out/summary.json'))
    (OPS / 'ledger.jsonl').open('a').write(json.dumps({'ev': 'done', 't': time.time(), **{
        k: s.get(k) for k in ('stop', 'peak_context', 'new_tokens', 'processed_tokens', 'requests', 'tool_calls',
                              'compactions', 'cost_usd', 'est_usd', 'seconds')}}) + '\n')


if __name__ == '__main__':
    {'prepare': prepare, 'launch': launch}[sys.argv[1]]()
