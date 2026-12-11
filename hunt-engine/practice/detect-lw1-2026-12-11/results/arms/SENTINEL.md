# Sentinel: LW-1 reviewer comparison (11 Dec 2026)

**VERDICT: CONFIRMED WITH CORRECTIONS.** The arithmetic holds: current arm 7 cases, candidate 5, 0 extra bugs, 2
losses (P04 and P06). LW-1 therefore fails the pre-registered pass rule. The matching holds, and every matched claim I
replayed reproduces. The interpretation does not hold. Neither loss is caused by LW-1. In 19 of the 20 candidate runs
where LW-1 produced leads, the reviewers never read them. Both losses come from triage decisions on bugs that both arms
had found. This experiment cannot say whether LW-1 helps or hurts a reviewer.

`$S` = `/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad`. Run id to case: `$S/lw1-arms/map/MAP.json`.

---

## 1. Matching: no verdict changed

- I re-judged all 22 matched claims and every claim in P01 (35), P04 (25), P06 (38), P08 (33) and P12 (28), against
  `$S/lw1-arms/matcher/in/<case>.json` and the key in `$S/lw1-set/KEY.json`. I agree with every verdict in
  `$S/lw1-arms/matcher/out/verdicts.json`: 315 claims, one verdict each.
- These no-match verdicts were checked closely and stand:
  - **P01, `_writeCheckpoint` underflow** (rc0d97a A-05, r2c9c4d C-02, rbdab37 A-02, r8ad3f3 C-02). Same function as
    the key, different mechanism: a first-delegation underflow, not a memory copy that is never stored.
  - **P04 r49fe42 C-02.** A local variable shadows `Governor.status`. That is the same pattern class as the key, but a
    different contract and field.
  - **P08 rc1cb04 C-09 and r32157b C-07.** A stale oracle reverts. This is not "the fetched price is never stored".
- Minor points, none of which changes a verdict:
  - rcc1ef3 A-06 is filed at severity Low, while the key is Medium.
  - r735979 claim C-06 names test `test_C07_…`. The id and the test name do not agree.
- **Weakness of the matcher.** Its reasons follow one template ("Claim's mechanism (…) in X differs from the key bug").
  It may have generated them in bulk. Here this did no harm, because my independent re-judging agrees on every case I
  re-checked.

## 2. Reproduction: 7 of 7 reproduce and show the mechanism

I re-ran each test with `forge test --offline` and then deleted `out/` and `cache/`.

| Case | Arm | Run / claim | Test | Result | Does the test show the mechanism? |
|---|---|---|---|---|---|
| P04 | cur | rcc1ef3 A-06 | test_A06_returnedRateIgnoresLeftover_storageRateNeverSet | PASS | Yes. A second notify ignores the leftover, `gauge.rewardRate()` stays 0 and `rewardForDuration()` returns 0. |
| P06 | cur | r845033 C-09 | test_C09_partialUnstakeLocksRemainder | PASS | Yes. `expectRevert()` has no reason argument, but `-vvvv` shows `panic 0x11` (underflow) in the second unstake and in the claim. |
| P06 | cur | r1be2bc A-08 | test_A08_partialUnstakeLosesRewards | PASS | Yes. The second unstake reverts, and later rewards are under-paid by 0.5 ETH. |
| P02 | lw1 | r854eee A-01 | test_A01_bountyClaimedTwice, test_A01_bountyStillActiveNextAuction | PASS | Yes. The same bounty id is paid twice, within one settlement and across two auctions. |
| P11 | lw1 | r398c65 A-03 | test_A03_claimWithoutStakingAfterIrrevocableBurn, test_A03_claimWithZeroXvs | PASS | Yes. The test asserts that `stakedAt` survives `issue(true)`, then claims with 0 XVS staked. |
| P12 | lw1 | rc3c110 A-01 | test_A01_transferMintBurn_leave_totalSupply_stale | PASS | Yes. `totalSupply` stays at 2000e18 while the balances sum to 1969.3e18. The sum covers only 4 holders, but the unchanged supply after a PnL mint and burn is enough. |
| P07 | lw1 | r497cb6 A-04 | test_A04_recordStakingErrorLeavesMinipoolCount | PASS | Yes. The count stays 1 after the Error path, and a control pool returns to 0. |

- The operator's replays (`$S/lw1-arms/replay/<run>.json`) show all 22 matched claims' tests as Success. That includes
  claims whose `test_name` field lists several tests.

## 3. Scoring: the numbers are right, the attribution is not

**Recomputed from `verdicts.json` and `MAP.json`:**

- Cases caught: cur 7 (P02, P04, P06, P07, P09, P11, P12); lw1 5 (P02, P07, P09, P11, P12). Extra bugs 0. Losses: P04 and P06.
- Cases caught by both runs: cur 5, lw1 5. The candidate arm has both runs on P12; the current arm has both runs on P06.
- Runs with a matched claim: cur 12 of 22, lw1 10 of 22.
- Case-level split: 2 discordant cases, both favouring cur. A two-sided sign test gives p = 0.5.
- `$S/lw1-arms/replay/SCORE.json` is correct.

**P04: a triage decision, not a missed lead.**
- Candidate run r4cb6ce found the exact bug and filed it as seen-low:
  "GaugeCL.notifyRewardAmount: the named return 'rewardRate' shadows the storage variable … state rewardRate is never
  written". Its reason was "nothing is lost; only the rate is lower" (`runs/r4cb6ce/ai-tasks/review/A/seen-low.json`).
- Current run rcc1ef3 gave the same impact analysis and filed it as a **Low claim**.
- So the same perception led to two different decisions about which file to write. Neither lens-C run, one per arm,
  mentions the bug.
- r4cb6ce read only the first 100 lines and the first 4,000 bytes of static-leads. The LW-1 lead sits at index 1275 of
  1335, byte 642k or later, so r4cb6ce never saw it.
- Both arms also had **slither `uninitialized-state: GaugeCL.rewardRate`** (High/High, index 16) and
  `shadowing-local` (index 170) in their base leads. LW-1 added nothing unique on P04.

**P06: a triage decision, and LW-1 had no lead here.**
- LW-1 produced no lead for this bug (`$S/lw1-arms/replay/LEAD-ENGAGEMENT.json` has no P06 key lead).
- Both candidate runs found the mechanism:
  - rf6f01f A-S04: "Syndicate.unstake reduces sETHStakedBalanceForKnot but does not reset sETHUserClaimForKnot".
  - rbe5b44 C-S04: "… unstake never lowers sETHUserClaimForKnot".
- Both downgraded it as reachable only through the DAO rage-quit path, citing the prompt rule that a break needing
  documented admin behaviour is noise. Both current runs tested the bug on a standalone Syndicate and claimed it.
- The judges paid it as a High. The candidate runs' reachability argument was wrong, but it is reviewer variance.

**Noise floor.**
- Compare same-lens runs across arms: in practice the inputs were identical (see section 4).
- Matched status differs in 4 of 22 (case, lens) cells: P04-A, P06-A, P06-C and P12-C. One of the four favours lw1.
- So about 18% of cells flip between two runs on the same inputs. The two losses sit inside that noise.

**What this design can and cannot conclude.**
- Run 1 is always lens A and run 2 is always lens C. Each (arm, lens) cell therefore holds **one** sample, and lens is
  confounded with run.
- With 11 cases, a 2–0 case split is consistent with no effect.
- The design can conclude:
  - LW-1 did not produce the ≥ 2 extra cases the plan requires, so the pre-registered result is a FAIL.
  - Delivering leads by appending them to the end of static-leads is ineffective.
- The design cannot conclude:
  - that LW-1 leads hurt;
  - that LW-1 leads would help if reviewers read them.
- **The pass rule was close to unreachable on this set.**
  - LW-1 hits only P01, P02 and P04.
  - The current arm catches P02 in 4 of 4 runs.
  - On P04, the base slither lead already points at the bug.
  - P01 is not scorable (finding 4b).
  - The ceiling on extra cases was therefore about 2. Reaching it needed the current arm to miss P01 and P04 in every
    run while the candidate arm caught both.
- A future design needs one of:
  - more runs per arm and lens: at least 5, with lens balanced;
  - a per-run paired metric;
  - a set where the tool's hits are not already caught, and are reachable.

## 4. Lead use: the LW-1 signal was not delivered in a usable way

- **Where the leads were placed.** `make_runs.py` appends LW-1 leads at the end of `stage1/static-leads.json`:

  | Case | LW-1 leads | Position in file | Byte offset | File size | Line |
  |---|---|---|---|---|---|
  | P01 | 13 | 442–454 of 455 | 153,772 | 161 KB | 5232 |
  | P04 | 75, mostly `Low` init-only | 1260–1334 of 1335 | 641,892 | 681 KB | 17,560 |

- **How they were labelled.** Each lead is impact "Medium". The base file already holds 64 to 144 "High" leads.
- **What the task file says.** `01b-review.md` input 2 reads: "Static leads …; known issues … (these pay nothing)". It
  says nothing about how to use leads, and its wording invites skimming.
- **What reviewers actually read** (from the commands in `$S/lw1-arms/map/guard-<run>.log`): every candidate run read
  the head of the file at most. Typical reads were `head -c 3000`, `head -c 4000`, `head -100`, `head -150` or
  `grep … | head -40`, or only `wc -c`. rb9aa4b never opened it.
- **The one exception** is rbdab37 (P01, lens A). It ran `grep -o title|check | sort | uniq -c` with no `head`, which
  prints every title, including the LW-1 ones. That one run filed the P01 key as seen-low, "masked".
- **No reviewer output mentions LW-1.** `grep -ri "lost[-_ ]write"` over all 44 runs' review folders (claims, seen-low,
  dropped, deps, notes) finds nothing.
- **Engagement credit.** `LEAD-ENGAGEMENT.json` credits r4cb6ce with engaging the P04 lead. That credit should go to the
  code and to slither's index-16 lead, not to LW-1.
- **Conclusion.** In effect the two arms received the same treatment. The experiment measured run-to-run noise, not LW-1.

## 4b. P01's key is not reachable on the vulnerable code (an issue with the set and scoring)

`VoteEscrowDelegation.sol` (solc 0.8.11) has two problems that hide the key bug.

**First delegation always reverts.**
- `_writeCheckpoint` evaluates `checkpoints[toTokenId][nCheckpoints - 1]` (line 101) **before** it tests
  `nCheckpoints > 0`.
- With `nCheckpoints == 0`, the subtraction panics, so `numCheckpoints` can never become non-zero.
- The same-block memory-copy branch (lines 103-104, the key) is therefore unreachable.

**Even if it were reachable, the lost write would change nothing.**
- `delegate` and `removeDelegation` already change the array through a `storage` pointer before they call `_writeCheckpoint`.

**What the reviewers did.**
- All 4 runs, in both arms, saw the key and dismissed it for exactly these reasons:
  - rc0d97a, dropped: "Unreachable … Latent bug";
  - r2c9c4d, seen-low: "Masked by C-02";
  - rbdab37, seen-low: "Masked by A-02";
  - r8ad3f3, dropped: "Unreachable … caller already mutated storage".
- They were right on the code as it stands.
- No test that "passes while the bug exists using only what an attacker can do" can exist for this bug. P01 counts as a
  miss in both arms by construction.
- The tool's only high-confidence kind-a hit on the set is therefore a latent bug.

**Correction.** Report P01 as not scorable under the claim-plus-test rule, not as a detection failure. Also, P01 does
not give LW-1 even an in-principle opportunity in this experiment.

## 5. Diagnosis: the miss on this class is mostly triage, not reading

**What the GTE diagnosis and CLASSES K4 say.** Lost writes are missed because the code is "examined but not
suspected". This set tests that claim directly, and the claim mostly fails.

**How often reviewers found the key mechanism**, in claims, seen-low or dropped:

| Case | Runs that found it | Where it ended up |
|---|---|---|
| P01 | 4 of 4 | all seen-low or dropped |
| P02 | 4 of 4 | claims |
| P04 | 2 of 4 | 1 claim, 1 seen-low |
| P06 | 4 of 4 | 2 claims, 2 seen-low |
| P07 | 4 of 4 | claims |
| P09 | 4 of 4 | claims |
| P11 | 4 of 4 | claims |
| P12 | 3 of 4 | claims |
| P10 | 2 of 4 | seen-low: "only off-chain readers"; "naming and docs only" |
| P08 | 2 of 4 | near-key seen-low: rc1cb04 C-S06 "divergence check is against stored lastPrice, which may be old when the oracle path has been used"; r32157b C-S08 |
| P03 | 0 of 4 | none |

**What follows from this:**
- Perception reached the key in **10 of 11 cases**.
- Every non-claimed key was **suspected and then dismissed**, by one of these reasons:
  - "masked" or "unreachable";
  - "admin-only path";
  - "view / off-chain only";
  - "nothing lost, rate lower".
- That matches CLASSES' own side finding ("triage rules … explain about a third"). It does not match the K4 /
  examined-not-suspected framing.

**Caveats:**
- These are well-known past contests, and OPS-LOG notes that reviewers recognised some of them. Perception here is
  therefore probably inflated compared with GTE.
- The set holds only one GTE-shaped case: P01, a memory copy changed after the store, and it is masked. The set is a
  weak test of the exact GTE H-01 shape.
- The GTE evidence itself points to attention and allocation problems:
  - an internal library with no coverage stones;
  - counter-only test oracles;
  - arm P's proof discarded after a safety stop.
  None of these shows that the class is hard to perceive.

**Changes I would make:**
- **Reword K4** as "reachable lost write dismissed at triage (masked, admin-only, view-only, small impact)". Keep
  "examined_not_suspected" only for GTE H-01 and Panoptic M-14, as single-contest evidence.
- **Retire LW-1 as a recall lever.** The next candidate should target triage, for example:
  - a seen-low item that states an unsaved, stale or never-written field must get a test before its disposition;
  - "masked by another bug" and "only via a privileged path" are eligibility notes, never drops (as DROP-RULE v4 rule 2
    already says for tools);
  - a stale stored field with any on-chain reader is not "off-chain only".
- **If a static lead channel is kept**, rank leads by confidence at the head of static-leads, or give them a separate
  short file named in the task file. Then measure whether the reviewer read it (a guard-log check) before grading lift.

## 6. Process deviations: none biases an arm, but OPS-LOG undercounts the forge problem

**Guard v2 (22:05Z).** Applied to all runs at once. Denials per run are similar across arms: cur 0–5, lw1 0–5, from the
`ok:false` counts in the guard logs. No bias.

**forge missing from PATH in wave 1.** Wave 1 is P01, P02, P07 and P12.
- OPS-LOG names 5 runs: r55b5f2, r988d97, rbdab37, rbf3fb5 and r735979.
- `$S/lw1-arms/map/usage.jsonl` records "forge not found" for 3 more: **rc0d97a, r2c9c4d and ra5db3b**, all in the
  current arm.
- The true count is 8: 5 current-arm runs and 3 candidate-arm runs. **Correct OPS-LOG.**
- None of these cases is a loss: P02, P07 and P12 are caught by both arms, and P01 by neither. The handicap fell
  slightly more on the current arm, which still caught everything the candidate caught there. No bias toward the
  candidate's losses.

**WRAPPER v2.** The only change is the forge path line (`diff WRAPPER.v1.txt WRAPPER.txt`). It applies per wave with
both arms of a case together, and launch order (`agents.json`) keeps all 4 runs of each case adjacent. No bias.

**P07 scope written by the operator.** Same for both arms, and P07 was caught 4 of 4. No bias.

**Empty similar-patterns.** Applies to both arms. It removes a channel that might otherwise have carried the lost-write
pattern to both arms; it weakens both equally. The checklist path blocked by the guard in every run has the same effect.

**rbdab37's test cannot compile** (forge-std under the pinned solc 0.8.11). This affects only P01's candidate run,
which has no matched claim to lose. No effect on the score.

**Replay source check** (`replay.py`). It marks as "modified" any `.sol` whose mtime is after wave 1 started. That
catches forge cache artifacts; OPS-LOG already handles this. Not a bias, but the check would be cleaner with a hash
comparison against `base/`.

**Cost.** lw1 3.40M tokens against cur 3.24M (+4.9%), within the 15% limit. Per case, P10 is +24% and P09 +16%, which
is run variance, since the leads were not read.

---

## Top corrections for the report

1. Present the P04 and P06 losses as triage variance on bugs both arms found, not as harm from LW-1. Neither involved an LW-1 lead.
2. The LW-1 leads were effectively not delivered: appended at the tail of 160–680 KB files, and read by 1 of 20 candidate runs.
3. P01's key is unreachable (first-delegation underflow) and was seen by all 4 runs. Mark it not scorable.
4. The design has one sample per arm and lens; the noise floor is about 18% of cells; the pass rule was near-unreachable on this set.
5. K4, "examined but not suspected", is not supported for this class: perception reached the key in 10 of 11 cases. The lever is triage.
6. Fix the OPS-LOG forge count: 8 runs, not 5.
