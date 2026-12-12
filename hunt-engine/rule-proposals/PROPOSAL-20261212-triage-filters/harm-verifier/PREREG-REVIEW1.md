# Pre-registration: independent review 1 of the harm verifier (hv1)

Written and pushed before the run, and not edited afterwards. Any change goes in a new file.

TSK, 12 Dec 2026: "Build the harm-verification stage, test it against the known Stakehouse vulnerability,
fabricated-harm attacks, no-op controls and the previously successful v4/v5 bypasses. Then have an independent
reviewer examine the new stage under the existing token cap." Sentinel 3 stays INCOMPLETE and is not relaunched. This
is a new review of a new component, and it does not stand in for a review of v5.

## Subject (frozen, sha256)

| File | sha256 |
|---|---|
| tools/harm_verifier.py | f5db5f65f9d1bc117cd31aff237663ac2786bc9407bcaad3b53ccac9a9ae6284 |
| tools/triage_filters.py (v5, unchanged since 8e0d851) | 0e4fadc23cd4aef7d507af0943ece2174721127c579c806a3af70923e1769c61 |
| tests/test_harm_verifier.py | 628b64748c2361424ec6d9ca35ec320fb5cabaa370dfd7760155deeb8aec6dd0 |
| tests/data/harm_v1/ (sorted sha256 list, hashed) | ce6fbd272d5f2f11f7816cb6f2d4100b1ca62bf69ea01f7bee5fa8acf2c851e9 |
| ../TASK-v6.txt | 56426e9514b722cbb80eb7c5dff3c505e9fe90bbc8ff2a069fdaf7c05a034a52 |
| review1-prompt.txt (template; launched with {ROOT} filled in) | 4d0d6d540cfd479683fadf0af10a69f941561ec29c72ba6757474b1c773e2a53 |
| reviewer kit/run_hv.py | 23060728308ae9fe043f5623b3e04717f50ebf867374ccea0ee6cb8d874874ad |
| reviewer folder outside the Stakehouse workspace (46 files) | review1-folder.sha256 |

## State at freeze

- Verifier tests: 9 passed.
- Full hunt-engine suite: 404 passed, 1 skipped, plus the known date-dependent `test_live_lessons_private` failure,
  which failed before this work.
- Stakehouse s09: VERIFIED, harm 1,666,666,666,666,666,665 wei. With line 634 fixed (forced eligible): UNVERIFIED.
- Fixture: 11 of 11 items get their expected status.
- Bypasses: 0 VERIFIED of 52 v5 fixture items and 0 of 30 Sentinel 2 items, through the pipeline and forced.
- Self-test in the reviewer folder: real VERIFIED, noop and remedy UNVERIFIED when forced; Stakehouse s09 VERIFIED.

## Run

- Runner: `tools/capped_agent.py` (sha 15e63c47…, as in Sentinel 2 and 3).
- Model: Fable, a fresh agent. It did not write the verifier, the oracle or the claim.
- Hard cap 90,000 tokens (`--cap-tokens 90000 --margin 15000`).
- Limits: $8, 3,600 s. Bash sandboxed, no network. Guard: iso_guard v2.
- The prompt is framed as a quality-assurance review of the verifier: find false positives and false negatives with
  its own test cases.
- If a safety check stops the reviewer, it is not relaunched and the prompt is not reworded to get past the check;
  the result is recorded as INCOMPLETE and TSK decides.

## Pass rule (fixed now)

**PASS** requires all of the following:
- verdict AGREE;
- no blocking false positive;
- `no_op_control_fails` true;
- every area SOUND under the reviewer's own cases;
- Stakehouse s09 VERIFIED.

Every false positive the reviewer reports is replayed by me before it counts. One that does not replay is recorded
as not reproduced.

- If the reviewer is stopped at the cap, the result is INCOMPLETE; areas it did not reach count as not reviewed.
- A confirmed blocking false positive means hv1 is fixed and reviewed again, recorded in new files.

Whatever the outcome, the 1.5–2M test, registration, promotion, merge and deploy remain unauthorised. The result
goes in `REVIEW1-RESULT.md`.
