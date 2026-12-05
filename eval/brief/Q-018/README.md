# Q-018: wider solc coverage (proposal, tested locally; development data)

**A proposal only.** The active `deploy/tools/tools.lock.json` (sha256 `8a110933…`) is unchanged. The proposal is
`deploy/tools/tools.lock.proposed-q018.json` (sha256 `f567d6ef…`). It is the active lock plus 17 solc builds, and nothing else changes.
Each new build's sha256 is the one published in solc-bin `linux-amd64/list.json` (file sha256 `a2e356d3…`, the same list file the
lock already cites). Building that image for anything other than this local test, and any production use, need TSK's approval.

Added: 0.4.24, 0.4.25, 0.5.16, 0.5.17, 0.6.12, 0.7.6, 0.8.4, 0.8.9, 0.8.10, 0.8.15, 0.8.17, 0.8.18, 0.8.19, 0.8.20, 0.8.23, 0.8.25, 0.8.26.
They were chosen by greedy set cover over the release versions that the unanalysed files' pragmas allow (recovered and SmartBugs together), stopping where the recovered failure rate is under 25%.

## Method

`scripts/calibration/slither-coverage.ts` runs only Slither, through the calibration runner's path: the verified image, the sandbox,
per-file solc from the pragma, and the next lower pinned solc retried on a compile error. It covers every SmartBugs-curated Library
version (143) and the 466 recovered DeFiHackLabs contracts (the overnight flat index, sha256 in `inputs`). Every file it does not
analyse gets one reason.

    npx tsx scripts/calibration/slither-coverage.ts --recovered <flat-index.json> --out eval/brief/Q-018/before.json   # active image (lock 8a110933…)
    npx tsx scripts/calibration/slither-coverage.ts --recovered <flat-index.json> --out eval/brief/Q-018/after.json    # proposed image (lock f567d6ef…), built locally

The proposed image was built at the fixed image root, measured, then removed. The active image was put back and verifies against
8a110933… again.

## Result

| set | before (6 solc) | after (23 solc) | brief target |
|---|---|---|---|
| SmartBugs versions not analysed | 8 of 143 | **4 of 143** | ≤ 2: **not met** |
| Recovered contracts not analysed | 242 of 466 (51.9%) | **86 of 466 (18.5%)** | ≤ 25%: **met** |

No file that was analysed before is lost, and no such file changed compiler (they keep the highest pinned solc).

Not analysed after, by reason category:

| category | SmartBugs | recovered |
|---|---|---|
| **No solc build for the pragma** (`no_pinned_solc`) | 1: parity_wallet_bug_1 pins 0.4.9, and solc-bin has no linux-amd64 0.4.9 | 29: exact pragmas not in the proposal (0.8.14, 0.8.16, 0.8.24, 0.8.35 ×2 each, …). Pinnable on request |
| **Slither internal error** (`slither_crashed`) | 3: reentrancy_bonus and reentrancy_cross_function (AssertionError `isinstance(right, TupleVariable)`); 0x89c1b380… (NotConstant in constants_folding). Each compiles with solc 0.4.26 | 0 |
| **Compiler error** (`compiler_error`) | 0 | 53: stack too deep 24 (the project's own settings such as via-ir and the optimizer are not known for a flattened file); flattening artefacts 18 (duplicate SPDX lines 8, identifier declared twice 8, text before the pragma 2); other 11 |
| **No pragma** | 0 | 3 |
| **Other** | 0 | 1: Slither output over the size limit |

The three Slither internal errors are a tool defect, not "not vulnerable". They are lesson L13 and Forge weakness W-TOOL-L13.
The SmartBugs target of ≤ 2 cannot be reached by pinning alone: 1 has no build, and 3 are Slither's own failures.
