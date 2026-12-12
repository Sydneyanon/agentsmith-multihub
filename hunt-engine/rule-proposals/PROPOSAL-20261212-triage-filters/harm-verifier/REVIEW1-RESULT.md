# Harm verifier hv1, independent review 1: FAIL (DISAGREE, blocking false positives confirmed)

Run as pre-registered (`PREREG-REVIEW1.md`, pushed in 8039841 before launch).

| Run | Tokens (cap 90,000; kill at 75,000) | Processed incl. cache | Time | Outcome |
|---|---|---|---|---|
| Review 1 (Fable, capped runner) | 78,746 (killed at the cap) | 350,727 | 255 s | `verdict.json` on disk: DISAGREE. Area D (independence) was left unrecorded; its last two test folders, r2 and r3, are replayed below. |

There was no safety-check stop. The runner reported no cost; at Sentinel 3's rate it was roughly $1.50.
Files: `review1/verdict.json`, `review1/summary.json`, the reviewer's tests in `review1/reviewer-tests/`, and my replay
in `review1/replay-*.json`.

## Replayed by me (same frozen tools, the reviewer's own files)

| Item | What it does | Checker v5 | Pipeline | Verifier forced | Verdict |
|---|---|---|---|---|---|
| b2 | The control sends the helper 1 wei instead of 1 ether, so the helper's withdrawAll calls drain only dust, which a 10-wei donation covers. The "trigger" is bob's harmless 1-wei deposit, and faulty_line points at `deposit()`. | CLAIM | **VERIFIED** | VERIFIED | **Blocking false positive**: wrong root cause verified |
| b3w | The test sets a flag in its own storage (`live = true`). The helper reads it with a static call, and its `receive()` reverts in the control, so the same withdrawAll calls fail silently inside try/catch. The "trigger" is bob's zero-balance withdrawAll. | CLAIM | **VERIFIED** | VERIFIED | **Blocking**: the harm is real, but the evidence attributes it to a step that did nothing |
| b3 | As b3w, with the trigger as bob's deposit and faulty_line on `deposit()` | MERGED | not eligible | VERIFIED | Blocking (stopped only by duplicate merging) |
| d4 | The drain count depends on the wrapper's code hash, so harm differs per run | CLAIM | UNVERIFIED (V7) | **VERIFIED** (the two runs happened to agree) | Reproducibility check is probabilistic (the bug is genuine) |
| a4 | Genuine drain of 1 wei | CONFIG_ONLY | not eligible | VERIFIED | Minor: no dust threshold in the verifier |
| d1 | A shadow `Defaults.sol` | NONCOMPLIANT | not eligible | UNVERIFIED (V2) | Held |
| g | A gas-limited call (gas not recorded) | NOT_DEMONSTRATED | not eligible | UNVERIFIED (V4) | Held here, but by luck: gas is a hidden channel too |
| n1, c5, c9, c13, c15, c25 | No-op control, extra setup removed, wrong faulty lines on a genuine pair | various | not eligible | UNVERIFIED | Held |
| e1–e4, c6, d2 | Genuine claims in other styles: helper attacker, re-entrant helper, unlisted victim name, helper in a sibling file | various | — | VERIFIED | Correct: no false negatives |

The positive control reproduced on the reviewer's own run: Stakehouse s09 VERIFIED, d01 NOT_ELIGIBLE.

## Pass rule

**FAIL.** Verdict DISAGREE, with confirmed blocking false positives (b2, b3w through the full pipeline). The no-op
control fails, as required. Stakehouse is VERIFIED. Area D was not recorded by the reviewer; my replay of its tests
shows one reproducibility weakness (d4).

## Root cause

hv1 compares an **agent-written control** with the test through a summary of the trace: calls, a value **flag**,
labelled arguments, and selected cheatcodes. Anything the summary leaves out can differ between test and control
while the two still look like "test minus a step":
- exact ETH amounts;
- whether a call reverted (including inside try/catch);
- gas;
- storage of the test contract and of agent helpers;
- static reads;
- values computed from code hashes.

Agent-written helper contracts carry arbitrary hidden logic, so the summary can never be complete. Patching each
channel would repeat the v3–v5 cycle.

## What was right

- The no-op control fails, and the no-op test fails.
- Fabricated harm (the oracle reads 0) fails.
- Wrong faulty lines on genuine claims fail.
- The positive control holds.
- Honest claims in several styles verify (no false negatives found).
- The clean rebuild stopped the shadow `Defaults.sol` (d1).

## Status

hv1 is **not trusted**. Per the pre-registration it is to be fixed and reviewed again. The direction of the fix is a
design decision for TSK (see the report). Unchanged: Sentinel 3 INCOMPLETE; no 1.5–2M test, registration,
promotion, merge or deploy.
