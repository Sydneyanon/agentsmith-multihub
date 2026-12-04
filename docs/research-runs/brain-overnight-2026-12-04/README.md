# AgentSmith Brain: overnight record, 2026-12-04

Branch `claude/brain-stage5-1796376962`, based on db77887. Offline throughout.

**Not done tonight:** no production change, no migration, no live target, no report submission, no wallet, no spend, no
merge, no candidate promotion. The Stage 6 code in this commit is DEVELOPMENT ONLY: it is not registered and is not
evidence.

Status words used below:
- **PASS:** done and checked.
- **FAIL:** done, and the result is negative.
- **NOT TESTED:** not attempted.
- **BLOCKED:** cannot be done without something we do not have (an approval, a tool or data).

## The key question

**Did the system find and reproduce vulnerabilities it previously missed?**

On development material only: yes, partly.
- Two new development Foundry candidates, T-ARITH@1c and T-RAND@2c, reproduced 4 of the 18 Library development versions
  that no engine flagged in Stage 3:
  - sb-arithmetic-token;
  - syn-arithmetic-unchecked-block;
  - sb-bad-randomness-guess-the-random-number;
  - sb-time-manipulation-ether-lotto.
- They also support open-address-lottery, which is a flagged entry.
- There were 0 supports on fixed versions: 5 weaken and 9 abstain.

This is NOT validated:
- the candidates were built on this same material over 4 iterations;
- nothing unseen has been graded;
- guess-the-random-number had already been reproduced on development data by the frozen Stage 5 T-RAND@1c.

Of these, the genuinely new reproductions of real (non-synthetic) code are sb-arithmetic-token and ether-lotto.

On graded, unseen data (Stage 5, run exactly as registered): no.
- Every experiment failed or was insufficient. Details are in H.

On the 466 recovered real-world contracts:
- 0 reproductions. Foundry produced 0 supports.
- 3 frozen T-DELEGATE supports were all reviewed as false positives.

## A. Production safety

| Check | Status | Evidence |
|---|---|---|
| Autopilot is OFF | PASS | The 10:27 and 11:27 hourly passes log `autopilot_off` and `autopilot_finished` with `enabled:false` (`evidence/autopilot-hourly-1027.log`, `evidence/autopilot-log-buffer-late.txt`). |
| The hourly process sees OFF and starts 0 runs | PASS | `evaluated: []`. There are no `autopilot_run_started` or `autopilot_run_resumed` lines after 06:27 in the whole buffer. |
| The worker cannot resume runs; no queued or alternate route | PASS (code and logs) | In db77887, a resume path logs `autopilot_run_resumed`, and none appears. The deployed build was not compared byte for byte. |
| No new investigations | PASS (logs) | No start lines after the cap was reached at 06:27. |
| The 6 earlier runs are finished | PASS | 6 `autopilot_run_finished` lines, all succeeded. |
| Six runs against a cap of five | NOT EXPLAINED | `evidence/six-runs-cap-five.md`. Hypothesis H1 (a reused policy decision older than 24 hours) is unconfirmed. Confirming it needs one read-only database query, which was not authorised and was not run. |
| Settings, migrations, production database | untouched | Only `fly logs` was read; secrets were redacted on save. |

**Disclosed incident (my error):**
- At about 10:36–10:42 UTC, running Slither straight from the tools image wrote `.pyc` files into the image and broke its
  verification.
- The image was restored from the read-only copy, and it verifies again against lock 8a110933….
- Graded Slither recheck: 143 of 143 identical. Run5 window recheck: 55 of 55 identical.
- Details: `evidence/tools-image-incident.md`, `evidence/s5-slither-recheck.json`,
  `evidence/run5-slither-window-recheck.json`.

## B. Source recovery for the 919 accounts (Sourcify)

**PASS.** `evidence/recovery-report.json`, `evidence/unrecovered-accounts.md`.

| Accounts | Count |
|---|---|
| Recovered | 397 |
| No named vulnerable contract in the PoC | 336 |
| Not recovered | 176 |
| No PoC | 10 |

- **Named targets:** 707 in total.
  - 429 recovered (184 exact match, 245 match).
  - 261 are not verified on Sourcify.
  - 17 are on an unknown chain.
- **Proxies:** 68, with 38 implementation sources recovered.
- **Originals and provenance:** the original files are kept byte for byte; 6,522 of 6,522 hashes check out. Each record
  holds the chain, address, match quality, compiler, licence, proxy, imports, retrieval time and source, and file hashes.
- **Prepared copies:** 466 prepared (flattened) copies are kept separately. 1 has unresolved imports.
- Third-party sources are NOT committed; only metadata is.

## C. Five engines on the recovered contracts

**PASS for the run; FAIL for finding anything.** The per-contract coverage record for every file is in
`recovered-run/run5-all.json`, summarised in `recovered-run/run5-coverage.json`.

| Engine | Ran | Did not run (main reason) |
|---|---|---|
| Structural | 466 / 466 | none |
| Weirdness | 466 / 466 | none |
| Slither | 224 / 466 | 241 compile failures, 1 invalid output |
| APEX | 225 / 466 | 237 abstained at deployment, including 36 with no entry points |
| Foundry | 8 / 466 | 136 old Solidity, 112 unsupported by the model, 191 not applicable (no lead) |

- All five engines ran on only 4 files.
- Foundry outcomes: 5 inconclusive, 3 weaken, 0 support.
- Frozen Stage 5 candidates (run on development material only; never in a frozen set):
  - T-DELEGATE@1c supports 3 (Sturdy, GoodDollar, BojLeverageMarket). All 3 are the same false-positive pattern: a one-time
    `initialize` on a freshly deployed, uninitialised proxy (`analysis/review-sturdy-tdelegate.md`).
  - Every other result is weakens, inconclusive or abstained.
- Rules applied: a warning is not a vulnerability; an attempt is not a success; an abstention is not a negative.
- One stale record was re-run on its corrected file (`recovered-run/run5-stale-miner.json`).

## D. Compiler coverage and pinning proposal

**PASS. Nothing was downloaded, and the image was not changed.** See `analysis/compiler-coverage.json` and
`analysis/solc-pin-proposal.json`.

- 262 of the 466 files compile with the pinned set (0.4.11, 0.4.15, 0.4.26, 0.8.28, 0.8.30 and 0.8.33). 204 are blocked:
  201 have no pinned solc, and 3 have no pragma.
- **Proposal, for the owner's approval only:** pin 12 more versions, chosen greedily.

| Added version | Cumulative files unblocked |
|---|---|
| 0.5.16 | 34 |
| 0.6.12 | 66 |
| 0.8.19 | 86 |
| 0.7.6 | 102 |
| 0.8.17 | 117 |
| 0.8.4, 0.8.23, 0.8.20, 0.5.17, 0.8.9, 0.8.26 and 0.8.25 | 156 |

- Hashes come from the official solc-bin list. The licence is GPL-3.0.
- Slither also crashes internally on 3 files, from an `AssertionError` and a `NotConstant` error (`analysis/slither8*.log`).

## E. The 35 unflagged versions

**PASS** (classification).

**Development half (18), `stage6-dev/unflagged-dev18.json`:**

| Classification | Count |
|---|---|
| Label supported and exploitable | 7 |
| Label supported, mechanism only | 5 |
| Label supported, needs an ordering or gas model | 3 |
| Label unsupported | 3 |

Stage 6 now reproduces 4 of these; see F.

**Validation half (17), `analysis/unflagged-eval17.json`:**

| Classification | Count |
|---|---|
| Engine missed a plausible vulnerability (bectoken, timelock, old-blockhash, auction) | 4 |
| Label supported, mechanism only | 5 |
| Label supported, gas model needed | 2 |
| Engine detected the mechanism, but there is a mapping gap | 2 |
| Requires independent review | 2 |
| Label unsupported | 1 |
| Inconclusive (compile blocked) | 1 |

- **Exposure:** these 17 were read, so they are no longer unseen.

## F. Engine improvements

**Foundry, Stage 6 development candidates:** BUILT and CONNECTED (development data); NOT VALIDATED.
- Code is in `apps/api/src/engine/reproduction/candidates-stage6*.ts`, with 7 unit tests.
- **T-ARITH@1c:** an attacker-keyed balance becomes huge after one wrapping call.
  - Controls: before the call, and with a value of zero.
  - A wrap that gives the attacker nothing is "mechanism without impact".
- **T-RAND@2c:** an attacker contract that reverts losing bets ends richer.
  - Control: a constant-guess bet across all 32 block contexts.
- **Iteration history**, each change driven by a named development case (`stage6-dev/stage6-prereg-DRAFT.md`):
  - Iteration 3 lost open-address-lottery.
  - Iteration 4 restored it. A failed attempt at iteration 4 (stack too deep) is kept.
- **Final development table:** 5 supports on vulnerable versions, 0 on fixed versions.
  - Missed: tokensalechallenge, governmental-survey and odds-and-evens. The frozen Stage 5 T-RAND@1c had reproduced
    odds-and-evens; T-RAND@2c does not. That loss is kept, not tuned away.
- **Preregistration:** DRAFT only. The owner must choose the unseen material; the recommendation is a new public benchmark.

**APEX:** NOT CHANGED. Limits measured on 466 files (`analysis/apex-limits.json`):
- 241 files did not run, and 610 contracts abstained at deployment.
- Top deployment reasons: constructor parameters of ERC20 (155) and ERC1967Proxy (78); inline assembly (51).
- The engine file is not hashed, but frozen experiments depend on it, so any fix must be opt-in. Not attempted tonight.

**Slither:** detector-to-class map candidates on development data only (`analysis/slither-map-candidate.json`). Nothing is
suppressed.

| Detector → class | Decision |
|---|---|
| timestamp → time-manipulation | candidate |
| weak-prng → bad-randomness | candidate |
| uninitialized-storage → other | weak candidate ("other" is a catch-all) |
| incorrect-equality → time-manipulation | rejected |

**Structural, Weirdness:** NOT CHANGED. Both ran on everything.

**Lesson recorded:** T-DELEGATE needs an "initialise as the deployer first" control.

## G. Brain: memory, retrieval, hypotheses, lessons

**BUILT; retrieval FAIL** (barely above random). See `analysis/brain-overnight.json` and `analysis/knowledge-919.json`.

- **Hypotheses:** there is one per recovered contract, with provenance:

| Hypothesis kind | Contracts |
|---|---|
| Blind spot (no engine raised the account's class) | 187 |
| An engine lead matches the account class | 48 |
| The account class has no engine class at all | 231 |

- **Biggest blind spots:** price manipulation (74), input validation (21), access control (19), token accounting (19),
  arithmetic (18).
- **Retrieval (333 queries, top 5):**

| Method | Precision |
|---|---|
| Behaviour features | 0.183 |
| Words | 0.198 |
| Random | 0.171 |

  Behaviour features do not yet beat simple word overlap.
- **Knowledge:** 919 accounts are parsed, linked to the recovered contracts and the engine results, and every field names
  its source. Parser-derived fields are marked as not independent.

## H. Stage 5 graded evaluation (as registered)

**PASS for the procedure; FAIL for the result.** See `stage5-graded/`.

- **Checks:** db77887 verified, preregistration sha 088c0428… verified, and frozen hashes verified (Stage 5: 17, Stage 3: 9,
  Stage 4: 15). The validation half was not accessed outside the registered process.

| Experiment | Result |
|---|---|
| E-F5-REENT | insufficient (2 independent positives; 3 needed) |
| E-F5-TXORIGIN | insufficient (1) |
| E-F5-RAND | insufficient (0) |
| E-F5-DELEGATE | insufficient (0) |
| E-V5-REENT | fail (recall 1 of 13) |
| E-V5-RAND | fail (recall 1 of 6) |
| E-D5 | fail (0 of 20 pairs) |
| E-M2 | insufficient (12 queries; 20 needed) |
| Sentinel | every candidate rejected or insufficient |

## I. Real pairs, tests, evidence

**Real vulnerable/fixed pairs:** NOT CONFIRMED (none fabricated). See `analysis/pairs-priority.md`.
- Tier 1 candidates: Agave (named fix commit), ElevateFi, Sturdy and Mintofinance.
- Each needs a diff check, and some need an archive read that is not authorised.

**Tests:**

| Check | Status |
|---|---|
| Typecheck | PASS |
| Unit tests | 2,090 passed, 1 FAILED, 26 skipped |

- The failure is pre-existing on this branch and is not on `main`: `selection.test.ts` flags the frozen
  `scripts/brain-cycle/experiments.ts`, added in Stage 3.
- It was not fixed, because the file is frozen, and the test was not weakened. A fix is proposed in
  `evidence/unit-tests-note.md`.

**Evidence:** this folder. Every file is listed in `SHA256SUMS`.

## Owner decisions needed

1. **Stage 6 unseen material:** option B (a new public benchmark) is recommended, plus A as a secondary report. See the
   draft.
2. **Compiler pins:** approve or decline the 12 proposed versions for the tools image.
3. **Six-runs query:** authorise the one read-only database query that settles it.
4. **Failing test:** approve the allow-list fix for `selection.test.ts`.
5. **APEX:** approve an opt-in fix for constructor arguments (string and bytes types, ERC20 and ERC1967Proxy), with the
   default behaviour byte-identical.
