# Stage 6 preregistration: DRAFT for the owner's review (NOT registered, NOT frozen, no grading done)

This draft states what would be frozen before any unseen grading of the Stage 6 development candidates.

- Nothing in this file has been graded.
- The candidates have been run only on the Library development half (half 0–7).

## Candidates (development state at the end of the overnight session)

| Id | Class | Oracle | Controls |
|---|---|---|---|
| T-ARITH@1c | arithmetic | an attacker-keyed word (mapping slots 0..15) jumps to ≥ 2^255 after one call with a wrapping input, and differs from the input | before the call (C-PRE); with V = 0 (C-ZERO); a plain-slot wrap without attacker credit is "mechanism without impact", never support |
| T-RAND@2c | bad-randomness, time-manipulation | an attacker contract that reverts losing bets ends richer | a constant-guess plain bet run in all 32 contexts, independently of the attack; if it wins in every one, the result is inconclusive |

Files and hashes are taken at freeze time. The iteration history:
- **Iteration 1:** the original.
- **Iteration 2:** address inputs are tried as the attacker and as a third party; the RAND control covers all 32 contexts,
  independently of the attack. Code sha256 e395e52a…
- **Iteration 3:** probe calls forward capped gas; the attacker bets only the smallest stake the contract accepts. Code
  sha256 88cec21e…
  - REGRESSION: open-address-lottery, supported in iterations 1 and 2, fell to weakens. It accepts 1 wei but plays only
    at ≥ 0.1 ether.
- **Iteration 4:** the attacker, the honest pre-bets and the constant-guess control all use every accepted stake, not only
  the smallest. The loops moved into helper functions because of a "stack too deep" error. A first attempt with that error
  (`dev6d-stacktoodeep.json`, every T-RAND run `tool_failed`) is kept. Code sha256 66d6a568…

Each change was triggered by a named development case:
- sb-arithmetic-token: a self-transfer cancels its own wrap;
- the RAND control: it was judged on a single context;
- sb-time-manipulation-ether-lotto: a 0.4 assert burns all forwarded gas;
- sb-other-open-address-lottery: the iteration 3 regression (a minimum stake).

## Development results (disclosed; they are NOT evidence)

| Iteration | T-ARITH supports (vulnerable) | T-RAND supports (vulnerable) | supports on fixed versions |
|---|---|---|---|
| 1 | syn-arithmetic-unchecked-block | guess-the-random-number, open-address-lottery | 0 |
| 2 | + sb-arithmetic-token | same | 0 |
| 3 | sb-arithmetic-token, syn-arithmetic-unchecked-block | guess-the-random-number, ether-lotto (open-address-lottery LOST) | 0 |
| 4 (final) | sb-arithmetic-token, syn-arithmetic-unchecked-block | guess-the-random-number, ether-lotto, open-address-lottery (recovered) | 0 (5 fixed versions weaken, 9 abstain) |

- open-address-lottery's Library class is "other", not bad-randomness. A support there counts as off-class under the metric,
  although the contract is a randomness lottery. This would be graded as written, not re-labelled.
- sb-arithmetic-token, guess-the-random-number and ether-lotto were among the 18 development versions that NO engine flagged
  in Stage 3.
- syn-arithmetic-unchecked-block is a complete vulnerable/fixed pair: supports on the vulnerable version, weakens on the fixed
  one.

## Declared exposure (would go into the frozen file verbatim)

1. The whole Library development half was used to build these candidates over 3 iterations.
2. The 17 validation-half versions that no engine flagged were READ on 2026-12-04, after Stage 5 grading
   (`unflagged-eval17.json`). The rest of the validation half was graded in aggregate in Stages 3–5.
3. The SWC-registry and not-so-smart-contracts sets were graded in Stage 5 (independent set). They are no longer unseen.
4. The recovered DeFiHackLabs contracts were run through the FROZEN Stage 5 candidates and the five engines (run5). Stage 6
   candidates were NOT run on them. Their account texts were parsed into `knowledge-919.json`.

## The owner's decision needed: which material is unseen for Stage 6

| Option | Size | Pros | Cons |
|---|---|---|---|
| A. Recovered DeFiHackLabs contracts with Library class arithmetic / bad-randomness / time-manipulation that compile on the pinned solc | small (arithmetic 36 accounts in total; far fewer recovered and compilable) | real deployed code, never seen by Stage 6 | most are solc ≥ 0.8 (checked arithmetic) and real-world "arithmetic" is mostly precision or rounding, which T-ARITH does not target; labels are the DeFiHackLabs category, not independent |
| B. A new public benchmark imported under the same reserved-source rules (for example SolidiFI's injected-bug sets, or the SWC test cases not used in Stage 5) | medium | genuinely unseen; vulnerable/fixed variants | synthetic injections; import work and an owner check of licences first |
| C. Library validation half (8–f), minus the 17 read | the arithmetic and randomness subset | already in the Library | partly exposed (aggregate grading in Stages 3–5); a pass could not be called independent |

Recommendation: B for grading, plus A as a secondary real-code report that is never pooled with B. C should not be used.

## Fixed parts (as in Stage 5, unchanged)

- **Nulls and baseline:** the frozen pipeline alone, five engines plus the frozen Foundry templates.
- **Metric:**
  - candidate supports on vulnerable versions of the target class;
  - the false-positive rate on fixed versions and on other classes;
  - abstentions reported separately.
- **Pass rule (proposed, unchanged in shape from Stage 5):**
  - at least 3 independent positives, with a support in each dataset;
  - 0 supports on fixed versions;
  - precision of at least 0.5;
  - the result beats the frozen pipeline alone by at least 2;
  - the grade is repeated identically;
  - Sentinel reviews the result before it is reported.
- **Cost model:** local forge runs only, no paid services.
