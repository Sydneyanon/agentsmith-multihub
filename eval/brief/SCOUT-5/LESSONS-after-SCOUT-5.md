# Lessons added after SCOUT-5 grading (no contest-specific content; LESSONS.md stays frozen as used by the run)
1. Invariant fuzzing on a protocol's own accounting promises (sums bounded by funding, exact shadow counts) is the tool that found
   value: it broke on a known Medium unguided and surfaced a further bug. Write the promise first, then fuzz long sequences with
   time jumps, including periods with no activity at all.
2. Model "nothing happens" as an action. Idle periods, empty ranges and the last user leaving are where period-based accounting
   breaks.
3. Echidna refuses contracts with unlinked external libraries; prefer Foundry invariants and Medusa for such code, or link first.
4. Halmos times out on nonlinear mulDiv; use it for small linear money checks and back it with concrete fuzzing.
5. A scanner flag on the same line for a different reason does not make a finding known; keep it, rank it as likely crowded.
6. Silent try/catch or staticcall-returns-zero in reward code turns any revert into a permanent loss: check what makes the inner
   call revert.
7. Cost: about $12 of tokens for a full one-contest pipeline. Earnings dominate when a credited finding has few duplicates.
