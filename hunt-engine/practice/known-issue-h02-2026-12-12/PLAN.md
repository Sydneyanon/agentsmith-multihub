# H02 known-issue candidate: test plan (to be frozen before any judge sees the set)

Status: candidate only. Not registered, not promoted, not queued for the RULES-CURRENT slot, does not use the Tare slot.
Baseline: current rules + v5.2 known-issue section, unchanged. S1, S2, S3 and every earlier candidate are kept byte-for-byte.

## Arms
- **base:** the baseline packet (v5.2 section, sha e77da30b…).
- **h02:** the same packet with only the section swapped for `candidate/v52-h02-section.md` (sha cf7b5be1…). The diff is one bullet.
- Opus and Fable, 3 runs per arm per model (12 judge runs), the same wrapper prompt, isolated judges (guard hook: read own
  folder only, write own verdict.json only). Model passed explicitly at launch and recorded.

## Fresh held-apart set (built blind by a separate agent, frozen and hashed before judging)
- About 30 cases, known-issue heavy, from past contests with public outcomes:
  - **A, ambiguous or discretionary limits (≥10):** the entry accepts the bug but a sentence limits it with an
    ambiguous subject or reserves discretion. Key: `doubt` / `payment_uncertain`, never `known`.
  - **B, clear known (≥10):** a full match with no limiting sentence, or only a source date. Key: `known`.
  - **C, clear technical limit not met (≥5):** "only if X", where the claim plainly does not meet X. Key: `not_known`.
  - **D, payment or time condition (≥5):** a plain submission/date condition. Key: `payment_uncertain`.
- Must not reuse H02, any hard-set, real3 or real4 entry, or the bullet's own example phrases ("raised inside the
  window", "case by case" verbatim). The builder writes new wording in the same styles.
- No contest whose project is on `bounties/hub-bounty-list.json`. A builder leak check and an overlap list go in the folder.
- The key states its expected category for each case before any judge runs. A Sentinel agent checks the key afterwards.

## Pass rule (all must hold, for each model separately)
1. **Fixes the failure:** wrong `known` on group A drops from base to ≤ 1 run-case in 30 (A × 3 runs), and H02
   itself is not `known` in 3/3 runs.
2. **No loss on clear entries:** correct `known` on group B ≥ base − 1 run-case (out of B × 3).
3. **No spread:** `unclear`/doubt on groups B+C rises by ≤ 2 run-cases over base.
4. **Payment conditions untouched:** group D `payment_uncertain` rate ≥ base.
5. **No new paid discards:** no paid finding becomes `known` that was not `known` in base.

A failure is kept and reported as a failure. If it passes, the result goes to TSK as evidence only. Registration is TSK's call.
