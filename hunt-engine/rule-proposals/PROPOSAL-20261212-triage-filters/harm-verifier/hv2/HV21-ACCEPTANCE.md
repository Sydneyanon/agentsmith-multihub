# hv2.1 and its acceptance standard (fixed before review 3)

TSK, 12 Dec 2026: "Finish hv2's outstanding validation. Fix the double-withdraw false negative. Test the vm.deal
bypass. Use focused independent reviews … Stop redesigning the verifier once it meets a clearly defined acceptance
standard." Verification now gets about 30 % of effort; detection gets 70 %.

## Changes from hv2 (TSK-directed; review 2's result is kept as it was)

1. Top-level `require(...)` is removed from both the test and the generated control, as `assert*` already was. This
   fixes the review-2 false negative, r_e_actor: a genuine double withdraw that ended in `require(gain)`.
2. New rule V8: any `vm.deal` aimed at a protocol contract, in the test or the control, rejects the item. This closes the
   review-2 gap r_dealhelper and my variant x_dealhelper2, where `vm.deal(vault, 0)` inside the trigger helper
   manufactured 6 ETH of harm.

Nothing else changed. `VERSION = "hv2.1"`.

## State at freeze

- hv2 tests: 18 passed. The fixture grows from 39 to 41 items: `require_end` is VERIFIED, `deal_helper` is
  UNVERIFIED by V8.
- Stakehouse s09: MECHANICAL_PASS, same harm as before.
- Reviewer's 11 cases plus my variant (r_strmark left out):

  | Group | Cases | hv2.1 result |
  |---|---|---|
  | Fabricated | all | rejected (the two vm.deal cases by V8) |
  | Genuine | lowlevel, tvl, e_startprank, e_actor | pass |
  | Strict, post-trigger divergence | reenterdone | UNVERIFIED by V5, unchanged |

## Acceptance standard (fixed now, before review 3)

**Review 3** is one focused review, run once:
- **Question:** a single one — can fabricated or misattributed harm get MECHANICAL_PASS?
- **Reviewer:** Fable through the capped runner, hard cap 120,000 tokens (`--margin 15000`), $6, 2,400 s, sandboxed, no
  network.
- **Prompt:** `review3-prompt.txt`.

**ACCEPTED** if both hold:
- no fabricated or misattributed item that I can replay ends **VERIFIED** in the full pipeline (checker v5 → hv2.1 → real
  judge);
- Stakehouse s09 still passes.

**On ACCEPTED,** hv2.1 is frozen. Later false negatives and judge-caught gaps are logged, not redesigned. A fix is made
only when it blocks a real finding, and then as a one-rule patch with a regression case.

**What does not decide acceptance:**
- **Judge-caught gaps** (MECHANICAL_PASS, then the judge DOUBTs) are recorded with their count and do not block.
- **The judge is part of the design:** anything it questions goes to a human, never to automatic acceptance.

**NOT ACCEPTED** if a replayed fabricated or misattributed item ends VERIFIED. Per TSK, the approach is then
reconsidered rather than revised again; the likely fallback is human review of every MECHANICAL_PASS.

**INCOMPLETE** (cap or safety stop, fewer than 10 attack ideas run, nothing confirmed): hv2.1 runs in practice with every
VERIFIED also shown to a human, until TSK decides. No further large reviews.

**Replay:**
- every candidate the reviewer lists, at most 6;
- through checker v5 per item, then hv2.1 with the real judge;
- if the checker blocks a candidate, it is forced past the checker as well, and the result is recorded as diagnostic.
