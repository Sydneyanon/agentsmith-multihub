#!/usr/bin/env python3
"""Improve-1 development runs on the used-up R2 cases (development only, never a graded result). Reuses the R2 driver
(capped runner v2, ledger, refusals) with its own folders and a US$25 hard ceiling (operator's own cap, told to TSK).
Usage: devrun.py sweep | rescue2 | agent KIND ROOT PROMPT | ledger"""
import json, shutil, sys
from pathlib import Path
_argv = sys.argv[1:]; sys.argv = sys.argv[:1]
HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1] / 'rescue-pilot-R2/tools'))
import pilot2 as P  # noqa: E402

P.OPS, P.RUNS = P.U / 'ops-dev', P.U / 'runs-dev'
P.OPS.mkdir(exist_ok=True); P.RUNS.mkdir(exist_ok=True)
P.MAPF, P.LEDGER, P.INCOMPLETE = P.OPS / 'MAP.json', P.OPS / 'ledger.jsonl', P.OPS / 'INCOMPLETE'
P.HARD_USD = 25.0
P.CAPS = {'sweep': (250_000, 2.5, 8_000_000, 3600, 'opus', True),
          'rescue2': (250_000, 2.5, 8_000_000, 3600, 'opus', True),
          'matcher': (120_000, 2.0, 4_000_000, 1800, 'opus', False),   # was 1.0: CLI budget 0.25 after the overshoot reserve, too small
          'sentinel': (250_000, 6.0, 8_000_000, 3600, 'fable', True)}
P.MAX_RUNS = {'sweep': 5, 'rescue2': 3, 'matcher': 2, 'sentinel': 2}
PROMPTS = HERE.parent / 'prompts'

PARTS = {  # hybra, by area
    'S1': ['contracts/VotingEscrow.sol', 'contracts/libraries/VotingBalanceLogic.sol', 'contracts/libraries/VotingDelegationLib.sol',
           'contracts/VeArtProxyUpgradeable.sol', 'contracts/libraries/Base64.sol', 'contracts/libraries/Math.sol',
           'contracts/libraries/SignedSafeMath.sol'],
    'S2': ['contracts/GaugeManager.sol', 'contracts/GaugeV2.sol', 'contracts/factories/GaugeFactory.sol',
           'contracts/libraries/PoolsAndRewardsLibrary.sol', 'contracts/libraries/HybraTimeLibrary.sol'],
    'S3': ['contracts/CLGauge/GaugeCL.sol', 'contracts/CLGauge/GaugeFactoryCL.sol', 'contracts/CLGauge/libraries/FullMath.sol',
           'contracts/CLGauge/libraries/FixedPoint128.sol', 'contracts/VoterV3.sol', 'contracts/libraries/VoterFactoryLib.sol'],
    'S4': ['contracts/GovernanceHYBR.sol', 'contracts/RewardHYBR.sol', 'contracts/RewardsDistributor.sol', 'contracts/Bribes.sol',
           'contracts/factories/BribeFactoryV3.sol'],
    'S5': ['contracts/HYBR.sol', 'contracts/MinterUpgradeable.sol', 'contracts/PermissionsRegistry.sol', 'contracts/TokenHandler.sol',
           'contracts/swapper/HybrSwapper.sol', 'contracts/APIHelper/RewardAPI.sol', 'contracts/APIHelper/veNFTAPIV1.sol'],
}


def sweep():
    c = 'hybra'; base = P.U / 'base' / c
    scope = set(json.load(open(base / 'stage1/scope.json')))
    assert set(f for v in PARTS.values() for f in v) == scope, 'partitions must cover the scope exactly'
    jobs = []
    for L, files in PARTS.items():
        rid, root = P.new_root('sweep', c, {'letter': L})
        for sub in ('stage0', 'stage1', 'ai-tasks'):
            shutil.copytree(base / sub, root / sub)
        for f in (root / 'ai-tasks').rglob('*.md'):
            f.write_text(f.read_text().replace(str(base), str(root)))
        (root / 'ai-tasks/review' / L).mkdir(parents=True, exist_ok=True)
        (root / 'ai-tasks/review/similar-patterns.json').write_text('[]')
        P.copy_ws(base / 'workspace', root / 'workspace')
        P.add_map(c, root)
        jobs.append((rid, 'sweep', root, P.fill((PROMPTS / 'SWEEP.txt').read_text(), LETTER=L, ROOT=root,
                                               FILES=', '.join(files)) + P.preamble(root)))
    P.par(jobs)


def rescue2():
    R2 = json.load(open(P.U / 'ops2/MAP.json')); jobs = []
    for c in ('sukukfi', 'bitvault', 'hybra'):
        old = [Path(v['root']) for v in R2.values() if v['kind'] == 'rescue' and v['case'] == c][0]
        frozen = P.U / 'frozen2' / c
        rid, root = P.new_root('rescue2', c, {})
        P.copy_ws(P.U / 'base' / c / 'workspace', root / 'workspace')
        t = root / 'workspace/test/triage'; t.mkdir(parents=True, exist_ok=True)
        for f in ('Defaults.sol', 'DeployRef.t.sol', 'HarmOracle.sol', 'OracleSanity.t.sol'):
            shutil.copy(frozen / f, t / f)
        (root / 'workspace/test/hvlib').mkdir(parents=True, exist_ok=True)
        shutil.copy(P.H / 'tools/hvlib/HVLib.sol', root / 'workspace/test/hvlib/HVLib.sol')
        shutil.copy(frozen / 'scope.json', root / 'scope.json')
        (root / 'ai-tasks/triage/test').mkdir(parents=True)
        shutil.copy(old / 'ai-tasks/triage/items.json', root / 'ai-tasks/triage/items.json')   # the same 83 dismissed items
        P.add_map(c, root)
        jobs.append((rid, 'rescue2', root, P.fill((PROMPTS / 'RESCUE-v2.txt').read_text(), ROOT=root) + P.preamble(root)))
    P.par(jobs)


cmd = _argv[0]
if cmd == 'sweep': sweep()
elif cmd == 'rescue2': rescue2()
elif cmd == 'agent':
    kind, root, prompt = _argv[1:4]
    P.launch(Path(root).name, kind, Path(root), P.fill(Path(prompt).read_text(), ROOT=root))
elif cmd == 'ledger':
    usd, rows = P.ledger(); print(f'committed ${usd:.2f} of ${P.HARD_USD}, {sum(r["ev"]=="start" for r in rows)} runs')
