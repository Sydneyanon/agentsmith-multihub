# Harm verifier hv2: design record and test results

TSK, 12 Dec 2026: "Approve all three changes … I want this to be the last major redesign of the harm verifier. If this
architecture still cannot reliably distinguish real harm from fabricated harm, we should reconsider the approach."

hv1 (`tools/harm_verifier.py`) is kept unchanged, as are its review-1 failures (`../REVIEW1-RESULT.md`). hv2 is a new
file, `tools/harm_verifier_v2.py`. The minimum-impact threshold was pushed before any hv2 code existed:
`../HV2-THRESHOLD-PREREG.md`, commit 2069359.

## Why hv1 failed

The discovery agent controlled too much of the evidence:
- it wrote the control;
- hv1 compared test and control through a summary that left out exact ETH values, revert outcomes, gas, helper
  storage and code hashes.

Review 1 used those channels to get fabricated harm VERIFIED (b2, b3w) and to make results depend on the run (d4).

## Pipeline and who does what

1. **Discovery agent.** Writes one test file per item. It marks the trigger lines in the test function with a trailing
   `// @trigger`. It still writes a control, but only checker v5 uses it.
2. **Checker v5** (`triage_filters.py`, unchanged). Technical and security rules. CLAIM means eligible only.
3. **hv2 mechanical stage** (this design):
   - builds the control itself;
   - enforces the evidence format;
   - measures harm with the frozen oracle;
   - compares the two runs exactly;
   - applies the pre-registered threshold.
4. **Independent judge** (`tools/hv_judge.py` + `tools/hv_judge_prompt.txt`, prompt sha pinned):
   - a separate, capped model reviewer sees every item that passes stage 3;
   - CONFIRM → VERIFIED;
   - DOUBT, an error, a cap or an unreadable answer → HUMAN_REVIEW.
   - Nothing is accepted automatically.

## The three approved changes

### 1. The verifier writes the control

- **Where it comes from.** hv2 reads the agent's test function text and writes two functions into its own wrapper,
  under a random tag:
  - the test: the body, with the verifier's segment markers (`vm.label` on a fixed address) around each trigger line;
  - the control: the same body with the marked lines deleted.
- **Assertions.** Top-level assertion statements (`assert*(…)`, `vm.assume`) are removed from both. An honest test
  asserts harm, and that assertion would fail in the control.
- **The agent's control is never run here.** A test shows that two different agent controls give identical hv2
  evidence.

A marked line is accepted only if it is one complete top-level statement on one line, or `vm.prank(X);` followed by one
call on the same line, and the call goes to one of:
- a protocol or environment contract;
- a library helper;
- an agent internal function that:
  - writes no state variable (recursively);
  - keeps startPrank and stopPrank balanced;
  - makes no `this.` call;
  - calls no frozen base code.

Rejected markings:
- no marker in the test;
- a marker in a helper or at contract level (markers inside other `test*` functions belong to other items);
- `@trigger` anywhere other than as a trailing `//` comment;
- two calls on one line;
- a statement spanning lines;
- a marker inside a loop or block, or on a loop line;
- assignments, declarations and startPrank;
- a cheatcode or frozen base code as the trigger;
- a lone `vm.prank` on the line before a trigger, which would move to another call once the trigger is removed;
- `return` in the test body.

### 2. Restricted evidence format

- **Library.** Agent files may create only the frozen library helpers `HVActor` and `HVReenter` (`tools/hvlib/HVLib.sol`,
  sha256 `458f6d1f…`). The verifier installs its own copy of the library in every clean workspace and refuses to run if
  its copy does not match the pin.
- **Contracts.** Agent files may define only the test contract and its own ancestors. Interfaces are allowed.
- **Public functions.** Allowed only without arguments, return value or `payable`. A protocol callback into agent code
  is not compared, so callbacks are banned.
- **Banned constructs:**
  - try/catch, `{gas:}`, gasleft;
  - `.code`, `.codehash`, extcode*, creation/runtime code;
  - assembly, delegatecall, selfdestruct;
  - msg.sig, msg.data;
  - block randomness, coinbase, gas price or gas limit, blockhash;
  - receive/fallback, modifiers, override/virtual, libraries, constructors, setUp;
  - reserved verifier names (`HVW_`, `HVB_`, `HV2…`, `test_hv…`, `_hvm…`).
- **Cheatcodes allowed:** prank, startPrank, stopPrank, deal, warp, roll, skip, label, addr, toString,
  getBlockTimestamp, getBlockNumber.
- **The submission itself.** Any change to a frozen file, or any file added outside the agent folder, rejects the item.
  This includes files planted in the verifier's own folders.

### 3. Exact action comparison

- **What is recorded.** Every agent-level step after the frozen deployment:
  - caller, target and function;
  - the **exact** ETH value and labelled arguments;
  - **success or revert**;
  - creations;
  - world cheats.
- **What must match.** Outside the trigger segments, the test's steps must equal the control's, exactly and in order.
  Any difference fails V5: a step count that depends on the trigger, a value, an argument or a revert outcome.

### Kept from hv1

- V1: checker CLAIM.
- V2: clean rebuild and checker static rules.
- V3: baseline harm 0.
- V4: test harm > 0, control harm 0.
- V6: attribution. Every in-scope trigger call reaches the one faulty function or is routine.
- V7: two runs under different tags must be identical.

### Threshold (pre-registered)

- `threshold = max(min_harm_abs, ceil(VALUE * min_harm_bps / 10000))`.
- Defaults: 10 bps and 1 wei. The fixture and Stakehouse use 1e15 wei and 10 bps.
- 0 < harm < threshold → BELOW_THRESHOLD. Such items are not sent to the judge.

## What is not mechanical, and is left to the judge

hv2 cannot tell mechanically whether the declared faulty function is really the root cause when:
- the trigger touches it, but
- the harm comes from a later, unmarked step that behaves identically in both runs.

Example: the fixture item `misattr`. Bob's deposit is marked as the trigger and the faulty line is declared as deposit,
but the real drain happens in an unmarked `withdrawAll`. Such items pass every mechanical rule and reach the judge. The
judge must DOUBT them. With the real judge it did: see below.

## Results (before the independent review)

| Required test (TSK) | Result |
|---|---|
| Stakehouse still passes | s09 v5 CLAIM → hv2 mechanical pass (harm 1,666,666,666,666,666,665 wei; threshold 1e16) → **real judge CONFIRM → VERIFIED** (37,810 tokens, $0.49). Only change to the agent file: `// @trigger` on `_deRegisterKnotOne(syndicate);` (`stakehouse/marked.diff`). With line 634 fixed: UNVERIFIED (V4, harm 0). d01 NOT_ELIGIBLE (v5 MERGED). |
| b2 and b3w now fail | As filed against hv1 (review-1 files, forced eligible): **all 19 review-1 items UNVERIFIED**. Rewritten for the hv2 format: f_b2 (custom helper) F, f_b3w (constructor, try/catch) V2; library-only variants b2count, b2value (count and value channels) and b3wL (revert-outcome channel) V5. |
| d4 eliminated deterministically | f_d4 (codehash) and f_sig (msg.sig) rejected by the static format rule before forge runs; identical result on every invocation (test). |
| No-op and fabricated fail | noop and fake V4 (harm 0); unmarked M. In the pipeline, v5 already refuses noop and fake. |
| Small and large harm per threshold | wei1 (harm 2 wei) and small (1.994e15 < 5.001e15) BELOW_THRESHOLD; above (1.994e16), inline (2.991e18), large (2.991e20) pass to the judge. Threshold arithmetic checked against the prereg formula (test). |
| Honest tests in different styles pass | inline prank+call lines, internal helper, HVActor, HVReenter re-entry, asserting test (assertion removed), trigger in the middle (order), large: all mechanical pass and VERIFIED under the judge stub; inline confirmed by the **real judge**. |
| The agent cannot modify the control or evidence | Two different agent controls give identical evidence; a tampered library in the submission → V2; the verifier refuses to run if its own library copy is altered; a file planted in the verifier's wrapper folder → V2; own `HVActor`, reserved names → F; the judge pack is written by the verifier, with agent code comment-stripped. |
| Questionable items go to humans | misattr: mechanical pass → **real judge DOUBT** ("wrong root cause … the real defect is in withdrawAll") → HUMAN_REVIEW. Judge DOUBT / crash / garbage / missing file → HUMAN_REVIEW (stub tests). |

Fixture: 39 items in `tests/data/harm_v2`, all with the expected status (forced eligible).
Pipeline with the real checker v5 run per item:
- 8 VERIFIED (the honest items);
- 1 BELOW_THRESHOLD (small);
- 1 HUMAN_REVIEW (misattr);
- 22 UNVERIFIED;
- 7 NOT_ELIGIBLE.

v5 alone CLAIMs every one of the 22 items that hv2 rejects, including f_b2, f_d4, b2value and b3wL. hv2 stops them.

Tests:
- `tests/test_harm_verifier_v2.py`: 18 passed.
- Full suite: 422 passed, 1 skipped, plus the known date-dependent `test_live_lessons_private` failure.

Real judge: 3 runs, all under the 60,000 cap. 89,503 tokens in total, $1.05.

## Known costs and limits (stated before the review)

- **Honest findings must use the hv2 format.** Review 1's genuine items (e1–e4, c6, d2, a4), written with custom
  helper contracts, are rejected as filed. Rewritten in the hv2 style, the same kinds of drains pass. Some real-world
  proofs need callbacks (flash loans, ERC721 receivers) that the library does not offer yet. Those findings would go to
  human review instead.
- **The judge is a model.** It can be wrong, and agent identifiers and strings reach it (comments are stripped). It can
  only turn a mechanical pass into VERIFIED, never accept anything mechanical rules refused.
- **One synthetic fixture and one real case.** The format and comparison rules were tested on these two only.
- **Checker v5 itself has no independent validation.** Sentinel 3 is INCOMPLETE and was not relaunched.
