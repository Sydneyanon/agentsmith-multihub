# LX-0001 result: PASS under the registered rule, Sentinel confirmed-with-limits

The test was graded once on 2026-12-04 at 17:04 UTC with the frozen grader at registration commit 76be631. The raw output is `result.json` and the independent review is `sentinel-review.md`.

| Check (prereg §6) | Value | Result |
|---|---|---|
| Evaluable pairs ≥ 30 | 50 | ✓ |
| Detected pairs ≥ half | 50 / 50 | ✓ |
| Rebuilt originals with any alarm ≤ 10% | 0 / 50 | ✓ |
| Location precision ≥ 0.8 | 876 / 876 = 1.0 | ✓ |
| Beats the baseline (active analyzer) | 50 against 0 | ✓ |
| Beats the keyword null on net | 50 against 40 (the null alarms on 10 originals) | ✓ |

The rule hit 876 of the 1,381 injected instances. It missed all 505 instances of the two snippet templates it deliberately leaves alone:

- 255 are `view` functions returning `block.timestamp >= …`;
- 250 are contract-level `uint256 x = block.timestamp`.

## Limits (Sentinel)

- This benchmark cannot tell the rule from a text search. A one-token regex (`now %`) also passes all six checks, because no original uses `==` or `%` with a timestamp. So the false-alarm and precision checks do not discriminate here.
- Rebuilt original 46 is broken Solidity. A few injected lines remain in 5 originals (mislocated SolidiFI log rows). Neither changes the verdict.
- Contamination was declared in prereg §5. The evidence covers injected snippets only. On the library's development half, the same rule found 1 of 5 real time-manipulation cases.

## What this means

- **Claim allowed:** "structural-time/c1 detects injected exact-time (`==`) and chance (`%`) block-timestamp patterns, at their exact lines, with no alarms on the same contracts without the injection."
- **Not shown:**
  - a general time-manipulation capability;
  - performance on real-world code;
  - quietness on harmless `==`/`%` uses;
  - that it beats a text search.

**State:** evaluated on unseen data, verified with limits, **awaiting the owner's approval**. The active analyzer is unchanged.

**For the next registration:**

- add a text-search null;
- add harmless `==`/`%` controls;
- hash the imported files;
- mark broken originals as not evaluable.
