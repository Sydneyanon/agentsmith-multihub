# Blind test #4: Olas governance (C4, 22 Jan - 9 Feb 2026), three passes

Graded 8 Dec 2026, after every tool and reviewer had stopped and the pre-reveal notes were written
(`OLAS-PRE-REVEAL-all-passes-2026-12-08.md`). Answer key: `examples/olas-gov-key-findings/key-findings.json`.

## What the judges accepted

The contest covered three repositories (governance, tokenomics, registries): 11 High, 12 Medium.
We ran the governance repository only. Exactly ONE judged High/Medium is in that code:

- M-01: GuardCM checks only target + selector + chain. It ignores the ETH value of a scheduled call and the Arbitrum
  refund addresses, so a compromised Community Multisig can send Timelock ETH to itself. 16 wardens found it.

No governance finding appears in the published Low list either. The other 22 H/M are outside what we ran.

## Scorecard

| Pass | What it was | M-01 | Other claims | Who gets the credit |
|---|---|---|---|---|
| 1 | engine + v1 harness (before the Megapot lessons) | MISSED | 7 broken properties: 2 unjudged, 5 noise | - |
| 2 | engine + library v1.1 + harness rules v1.4 | FOUND, proof replays | 13 other broken properties: 5 noise, 8 unjudged | AI harness step (H3, written down before the run). Foundry and Medusa confirmed it. |
| 3 | three independent AI code reviewers with forge proofs | FOUND by all three (A-01, B3, C-05), proofs replay | about 9 other distinct claims, none judged | AI review |

Per tool, pass 2 (the only engine pass with a hit):
- Foundry invariant: confirmed M-01 (pre-registered hint). Medusa: confirmed M-01 (same).
- Echidna 0. ItyFuzz 0. forge symbolic: timeout. Halmos: timeout. fork_diff 0. order_swap 0. shadow_ledger 0.
- Static (Slither, Aderyn, Wake, xchain detectors): 0 on M-01.
- Money map v1.3: listed `GuardCM.checkTransaction` as a value flow (triage only, never a catch). The pass-1 map did not.
- time_adversary: 7 hits, all on the two Wormhole liveness properties (unjudged).

Un-hinted engine finds (a tool finding something the AI step had not already written down): 0, as predicted.

## Predictions vs result

- "R1 (unchecked value/refund) is the most likely judged H/M": correct, it was the only one.
- Pass 1 0-1: got 0. Pass 2 1-3: got 1. Pass 3 2-4: got 1 (too optimistic: there was only one to find).

## What to challenge in this result

1. One finding is a tiny sample. "1/1" says pass 2 and 3 cleared a low bar (16 wardens found M-01), nothing more.
2. Contamination cannot be ruled out. The report was published 18 May 2026; the model cutoff is June 2026. The
   harness writer and the reviewers may have seen it in training. Against pure recall: pass 1 used the same model
   and missed it. Still, treat pass 2 and 3 as "blind to the file, not provably blind to the world".
3. Pass 2 is a second pass on the same target. It never saw the answers, but it did see pass 1's output.
4. Precision is poor. Pass 2: 1 judged hit out of 14 breaks. Pass 3: 1 out of about 10 claims. The WRT selector
   mismatch (found by pass 1, pass 2 and all three reviewers) was not accepted by the judges at all. Whether those
   extra claims are real-but-unjudged or wrong is unknown; none earns credit.
5. What changed between pass 1 (miss) and pass 2 (hit) was the prompt and the library (K04 "no user-chosen call
   from a custodian", "caps on every path"), not the fuzzers. Same tools, same budget.

## Cost

- Pass 3: about 664k tokens for three reviewers (190k + 208k + 266k). No fuzz time needed beyond replaying proofs.
- Pass 2: the harness-writing step plus about 2 hours of machine time for the fuzzers and provers.

## Cumulative scorecard (blind only; rechecks never count)

| Contest | In-scope H/M | Engine found | By which part |
|---|---|---|---|
| Brix #2 | 3 | 0 | - |
| Megapot #3 | 11 | 1 (partial) | fuzzers on an AI-written property |
| Olas #4, pass 1 (the comparable run) | 1 | 0 | - |
| Total, engine as it stood at each run | 15 | 1 | |
| Olas pass 2 (after lessons; same target) | 1 | 1 | AI harness step, fuzzers confirm |
| Olas pass 3 (AI reviewers only) | 1 | 1 | AI review |

Per tool across all blind runs: Foundry invariant 2 confirmations, Medusa 2, Echidna 1, everything else 0
(ItyFuzz, forge symbolic, Halmos, order_swap, shadow_ledger, fork_diff, Slither/Aderyn/Wake as finders).

## The pattern so far (TSK, 8 Dec 2026)

Every confirmed find in the blind runs started as an AI suspicion written down before the tools ran (Megapot M-01
partial, Olas M-01 in passes 2 and 3). No tool has found anything new on its own in any blind run. The next blind
contest tests whether that holds. If it does, the engine is redesigned around AI review plus proof replay, with fuzzing
used to confirm.

## Scoring decisions (TSK, 8 Dec 2026)

- The blind total stays at 1 of 15. Olas passes 2 and 3 are shown but not added to it.
- Olas governance is now SPENT (folded into library v1.2). Any rerun of Olas with the changes below is a RECHECK, not
  a score, same as Brix.
- Contamination: the Olas report (18 May 2026) is inside the model's knowledge window. The next blind contest must
  have its judged report published after the cutoff (July 2026 or later) and be picked from metadata only. Both
  "engine as of today" and "AI review first, fuzzers confirm" run on it, with time and token cost logged for each.

## Proposals: merged on TSK's word, 8 Dec 2026

See `hunt-library/proposals/2026-12-08-olas-blind4.jsonl` (each row carries its status).
- AI review step before the harness: `prompts/01b-review.md`; the engine replays each claim's test and reports
  proven claims the harness left unbound (`stage2/review-proofs.json`).
- Library v1.2, rule K06: a guard must check every argument that moves value (amount, recipient, refund address).
  Detector GUARD-PARTIAL-DECODE: fires on Olas GuardCM and its Arbitrum / Wormhole verifiers, nothing else in 1,766
  files on disk. Written after reading M-01, so no blind credit.
- Noise fix: a guard promise applies only while the guard is on (`prompts/02-harness.md`, v1.5 rules).
- Off by default, not deleted: ItyFuzz, order_swap, forge symbolic (`--enable-tool <name>`). On notice for one more
  blind contest: Halmos, shadow_ledger, fork_diff.
- Left until after the next blind run: stage time overruns, the Ramses detector re-score, the Brix recheck update.
