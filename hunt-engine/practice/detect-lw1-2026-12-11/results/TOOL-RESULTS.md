# LW-1 tool alone: results on the frozen set (11 Dec 2026)

The frozen tool (`candidate/lost_write.py`, CANDIDATE.sha256) was run twice on copies of every positive, every
available fixed version and every codebase control. The copies were made to compile by a separate agent; see
`BUILD.md`. No project `.sol` file was changed. Raw outputs are in `raw/`; the flag check is in `FLAG-VERIFY.md`.
This is the tool alone. The pre-registered test is the reviewer comparison, which has not been run yet.

## Coverage (kept visible, not dropped)

| Case | Status |
|---|---|
| P05 Marginswap | **Not run.** The contest repo lacks `interfaces/IWETH.sol` and `interfaces/IMarginTrading.sol`, and they are not in its history. Fixing it would mean adding source files. |
| P03 Astaria | **Tool failed.** Slither's compile step failed (forge build succeeds). The tool then crashed while printing an empty error message (`IndexError` in `_slither_or_explain`). That is a tool defect, recorded and not fixed: the candidate is frozen. N08, the near-miss file in the same repo, is not run for the same reason. |
| The other 10 positives, 4 fixed versions, 6 controls | Ran. Output was byte-identical across the two runs for each one. Run times were 1.6–80 s. |

## Recall on the 10 positives that ran: 3 of 10

| Case | Lead | Matched |
|---|---|---|
| P01 Golom H-07 | kind a, high, `_writeCheckpoint` `VoteEscrowDelegation.sol:104`, field `delegatedTokenIds` | yes (function, file and field) |
| P02 DefiProtocol M-22 | kind a, medium, `withdrawBounty` `Auction.sol:147`, field `active` | yes (function, file and field) |
| P04 Blackhole M-08 | kind b, high, `GaugeCL.sol:38`, state variable `rewardRate` | yes (file, line and variable). The first scorer missed it (see the matching correction below). |
| P06 P07 P08 P09 P10 P11 P12 | no lead at the judged function and field | no |

The seven misses are not memory-copy or never-written cases. In them the value is written on one path but not on
another, written from the wrong source, or a stored value is not refreshed when the logic expects it. The check
cannot see any of these by design.

**Matching correction (made after seeing results, disclosed).** The first, unregistered scorer required the lead's
function to be one of the key's functions. Kind-b leads have no function, because they flag a state variable rather
than a function. The corrected rule matches a lead when the key file matches and either the function matches, or the
lead's field or variable matches the key's field and lies at the key's location. This changes one case, P04. The flag
checker confirmed independently, without the key, that P04's `rewardRate` is never written and that this has an
effect (flag 1 in FLAG-VERIFY).

## False alarms

The flag checker did not see the key. It read the code to find every possible writer of each medium or high flag
outside the key hits.

| Flag | Verdict |
|---|---|
| P04 `GenesisInfo.threshold`, P04 `Checkpoint.tokenIds`, P11 `Proposal.proposalType`, P11 `vestings`, P11 `withdrawalRequests`, C01 Drips `nextSqueezed` | **False alarm (6).** A writer exists that the tool missed. Four write through a local storage pointer or a library storage parameter. Two store a whole struct from calldata or memory. |
| P04 `VoterV3.pools`, P11 `mintVAIGuardianPaused`, P11 `repayVAIGuardianPaused`, P12 `ComptrollerShim.ovl` | **Never written, harmless (4).** These are dead slots or a test shim. The claim is true but not a bug. |
| P04 `GaugeCL.rewardRate` | **Never written, with effect.** This is the judged bug. |

Two tool weaknesses were found: storage-pointer aliasing, and whole-struct stores. Both are general defects, not
tuned to this set. Per the plan, the candidate is not changed during the experiment.

## Pre-registered tool-level conditions

| Condition | Result |
|---|---|
| ≤ 1 false alarm per 1,000 lines on codebase controls | **Met.** 1 medium/high false alarm (C01 Drips) across the six controls. C01 alone has 3,003 lines, about 0.33 per 1,000. Over all controls it is well below 0.1 per 1,000. |
| ≤ 20 % of near-miss files flagged | **Met.** 0 of 11 run near-miss files have a medium/high flag. Four have only `low` init-only notes. N08 was not run. |
| ≤ 20 % of fixed versions flagged | **Met.** 0 of 4 fixed versions keep a flag at the bug site, and P01's high flag is gone on the fixed version. P11-fixed keeps the same 5 unrelated high flags as P11-vuln (all FA or harmless above). |
| Byte-identical output on two runs | **Met** for all 20 projects that ran. |

`low` leads (init-only fields and variables) are a separate tool category, defined before the set existed
(candidate README). They are reported in raw output and counted here only as notes, not as flags. They are still
passed to reviewers in the candidate arm, because the frozen candidate emits them by default.

## What this does and does not show

It shows that the check is precise on clean code, reproducible and cheap. It finds a narrow class: 3 of 10 judged
lost-write bugs that it could run on. It does not show
that the hunt system finds more bugs. That is the reviewer comparison, which runs next with the candidate, prompts
and scoring frozen.
