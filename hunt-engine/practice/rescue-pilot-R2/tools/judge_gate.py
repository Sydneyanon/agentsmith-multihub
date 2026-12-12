#!/usr/bin/env python3
"""R2 judge gate: hv2.1 calls this as its --judge-cmd for each mechanically passing item. It runs the frozen
tools/hv_judge.py (unchanged, Fable, its own v1 runner) under the R2 ledger: at most 8 judge runs, US$2 nominal each
(CLI budget 1.25 to leave room for one request's overshoot), no retries. An item beyond the 8th is marked UNJUDGED
(not counted as a find) and the pilot is marked INCOMPLETE; a judge stopped by its cap also marks it INCOMPLETE.
Usage: judge_gate.py PACK"""
import json, os, subprocess, sys, time
from pathlib import Path
sys.argv, _argv = sys.argv[:1], sys.argv[1:]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import pilot2 as P  # noqa: E402

MAX_JUDGE, NOMINAL, CLI_BUDGET = 8, 2.0, 1.25


def main(pack):
    pack = os.path.abspath(pack)
    with P._lock:
        spent, rows = P.ledger()
        n = sum(1 for r in rows if r['ev'] == 'start' and r['kind'] == 'judge')
        why = None
        if P.INCOMPLETE.exists():
            why = 'pilot already INCOMPLETE'
        elif n >= MAX_JUDGE:
            why = f'judge limit of {MAX_JUDGE} reached'
            P.INCOMPLETE.write_text(f'judge stage: more than {MAX_JUDGE} items needed a judge\n')
        elif spent + NOMINAL > P.HARD_USD:
            why = 'ceiling'
            P.INCOMPLETE.write_text('judge stage: ceiling reached\n')
        if why:
            Path(pack, 'UNJUDGED').write_text(why + '\n')
            print('[judge_gate] UNJUDGED', pack, why, flush=True)
            return 1
        rid = 'j' + os.urandom(3).hex()
        P.log({'ev': 'start', 'rid': rid, 'kind': 'judge', 'usd_cap': NOMINAL, 'pack': pack, 't': time.time()})
    r = subprocess.run([sys.executable, str(P.H / 'tools/hv_judge.py'), '--pack', pack, '--budget-usd', str(CLI_BUDGET)])
    s = {}
    try:
        s = json.load(open(pack + '.run/summary.json'))
    except Exception:
        pass
    cost = s.get('cost_usd') or NOMINAL
    P.log({'ev': 'done', 'rid': rid, 'kind': 'judge', 'usd': cost, 'capped': s.get('capped'), 'rc': r.returncode})
    if s.get('capped') or not s:
        P.INCOMPLETE.write_text(f'judge {rid} stopped by its cap or left no summary\n')
    return r.returncode


if __name__ == '__main__':
    sys.exit(main(_argv[0]))
