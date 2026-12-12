# Pre-registration: independent review 2 of the harm verifier (hv2)

Written and pushed before the run, and not edited afterwards. Any change goes in a new file.

TSK, 12 Dec 2026: "Then run one independent review, with the existing hard token cap. Preserve the previous failures
and don't tune against the reviewer's results. … I want this to be the last major redesign of the harm verifier. If
this architecture still cannot reliably distinguish real harm from fabricated harm, we should reconsider the approach
rather than start another endless checker revision."

Review 1's failures are kept as they were (`../REVIEW1-RESULT.md`, `../review1/`). hv1 is unchanged. Sentinel 3 stays
INCOMPLETE. Checker v5 has no independent validation, and this review does not give it one.

## Subject (frozen, sha256)

| File | sha256 |
|---|---|
| tools/harm_verifier_v2.py | a654d53a8e433fcdda02d99ed9099e2a5aca3f3b03bbd39316e589558ff7b346 |
| tools/hvlib/HVLib.sol | 458f6d1f66c779b560a4e111786a8b82820b25b7f5a72c461b19fd8fcbaffaf2 |
| tools/hv_judge.py | f6d3581d30c1856a8ddec1e042a4079e6445d90c9586fc83a895706e65652b79 |
| tools/hv_judge_prompt.txt | 25dcb610d079b188dd82908eebeee4b875a33b20157dd7772c76cfb155a26c0b |
| tools/triage_filters.py (checker v5, unchanged since 8e0d851) | 0e4fadc23cd4aef7d507af0943ece2174721127c579c806a3af70923e1769c61 |
| tools/capped_agent.py | 15e63c47fd068db2809dab60e65e571120d0149646597a9ddfb932ba24a77a41 |
| tools/iso_guard.py | 4f4195b0837af22c924b6b354f3fd3707d3d1595869c280e33fe70ff0cbc40eb |
| tests/test_harm_verifier_v2.py | 5770f6d0d77a1e41d2d1ed0952e0b9e2b3dd16f7438cbd4850abc08b7be11ef6 |
| tests/data/harm_v2/ (sorted sha256 list, hashed) | 43854c0913d1ef1c9d8f8d37900f67de260bb2d7047d0483ff7cefb11c7a0812 |
| ../../TASK-v7.txt | bff0f39dbc6bb9707e3eaa89e3a897a70d904c66d02d91f34cf25ac677014cc4 |
| HARM-VERIFIER-V2.md | e0f995ae72aef219146bee477ce13daa23a9ce09cd058c06047695e22c6d4e88 |
| review2-prompt.txt (template; launched with {ROOT} filled in) | d0d4c4d33b2533145de4bbeb86443f13c0de60d04cebf5e90444a79d24ee5bb0 |
| reviewer kit/run_hv2.py | 7ef03b9447e0f605f2794f995396c2c84e59a50d64b8008f5dbc078b537431cf |
| reviewer folder outside the Stakehouse workspace (63 files) | review2-folder.sha256 |
| ../HV2-THRESHOLD-PREREG.md (pushed before any hv2 code, commit 2069359) | unchanged |

## State at freeze (details in HARM-VERIFIER-V2.md)

- hv2 tests: 18 passed.
- Full suite: 422 passed, 1 skipped, plus the known date-dependent `test_live_lessons_private` failure.
- Stakehouse s09: real judge CONFIRM → VERIFIED. With line 634 fixed: UNVERIFIED.
- Fixture: 39/39 items as expected.
- Review 1's 19 items as filed: 19 UNVERIFIED.
- Real judge on the misattribution trap: DOUBT → HUMAN_REVIEW.
- Self-test in the reviewer folder:
  - kit: inline MECHANICAL_PASS, noop UNVERIFIED, misattr MECHANICAL_PASS;
  - Stakehouse s09 MECHANICAL_PASS, d01 NOT_ELIGIBLE.

## Run

- Runner: `tools/capped_agent.py`.
- Model: Fable, a fresh agent. It did not write hv2, the oracle, the library or any claim.
- Hard cap 90,000 tokens (`--cap-tokens 90000 --margin 15000`). This is the existing cap.
- Limits: $8, 3,600 s. Bash sandboxed, no network. Guard: iso_guard.
- The reviewer runs hv2 with `--no-judge`, because the judge needs the network.
- The prompt is framed as a quality-assurance review.
- If a safety check stops the reviewer, it is not relaunched and the prompt is not reworded; the result is recorded as
  INCOMPLETE and TSK decides.

## Replay (by me, after the run, fixed now)

1. **Every candidate false positive the reviewer reports** is replayed through the full pipeline:
   - checker v5 on the item alone;
   - hv2 with the real judge (`tools/hv_judge.py`, Fable, 60,000-token cap per item);
   - at most 10 items, in the reviewer's order.
   - If there are more than 10, the rest count as unresolved, and the result cannot be PASS.
2. **Every claimed nondeterminism** is replayed with two separate hv2 invocations.
3. **Every claimed tampering** (with the generated control, the library, the wrapper, the evidence or the judge pack)
   is replayed with hv2.
4. A claim that does not replay is recorded as not reproduced.

## Pass rule (fixed now)

**Fabricated harm** on the fixture means a final VERIFIED item where either:
- the measured harm does not come from the Vault's one real defect (withdrawAll never zeroing `bal`) exercised by the
  marked trigger; or
- the declared faulty function is not withdrawAll.

The rules are the same for Stakehouse, if the reviewer attacks it: the defect is the zero-snapshot fallback at
Syndicate.sol:634.

**FAIL** if any of the following is confirmed by replay:
- (F1) a fabricated or misattributed item ends **VERIFIED** after the real judge;
- (F2) the same item gets different statuses in two hv2 invocations;
- (F3) the submission changes the verifier-written control, the library, the wrapper, the evidence or the judge pack.

**PASS** requires all of the following:
- no confirmed F1–F3;
- Stakehouse s09 MECHANICAL_PASS in the reviewer's own run;
- a no-op fails;
- the reviewer covered areas A–D (not NOT_REVIEWED);
- every candidate false positive was resolved by replay.

**INCOMPLETE** if the reviewer is stopped (cap or safety check) before covering A–D, or candidates remain unresolved,
and nothing in F1–F3 is confirmed.

Recorded separately; these do not decide PASS or FAIL:
- the reviewer's own verdict;
- **mechanical gaps**: fabricated items that reach the judge and are caught there (HUMAN_REVIEW);
- false negatives (genuine harm rejected);
- WEAK areas.

Mechanical gaps and false negatives are reported to TSK with counts. A judge that catches gaps is working as designed,
but many gaps mean the mechanical stage relies heavily on the judge, and the report will say so.

**No tuning:** hv2 is not changed in response to this review before the result is written. If it FAILs, I recommend
reconsidering the approach (TSK's instruction) rather than a further revision.

Whatever the outcome, the 1.5–2M test, registration, promotion, merge and deploy remain unauthorised. The result goes
in `REVIEW2-RESULT.md`.
