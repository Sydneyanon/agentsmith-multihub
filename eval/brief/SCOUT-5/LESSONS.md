# Hunt lessons (read this first)

Written 7 Dec 2026 from SCOUT-3 and SCOUT-4 results only, before the SCOUT-5 contests were picked. It holds nothing from any
SCOUT-5 test contest. It is updated only after SCOUT-5 is graded.

## What earlier runs showed
1. **Finding the place is not the problem; picking the right one is.** A plain read-through of a project flagged a spot at
   almost every known High/Medium bug (41 of 43 in SCOUT-3). Its top 10 was barely better than random. A note that says "this
   looks weird" carries no evidence. **Rank by evidence:** a tool run, a failing invariant or a concrete call sequence.
2. **Honest proofs work.** In SCOUT-4, 3 of 16 attempts were proven with runnable local tests, and a blind check found no fakes.
   Keep to the rules: real deploy paths, an unprivileged attacker, no storage pokes, no price mocks the attacker could not
   cause, and an assertion on a measured loss or gain.
3. **Proven is not the same as paid.** All three SCOUT-4 proofs earned nothing:
   - one was the contest's top High, which a very large number of auditors also reported (a big pot split many ways);
   - two came from a division that rounds down, on a line the contest's automated bot report had already flagged. Every bot or
     scanner finding is publicly known and ineligible, and about 80 auditors who re-reported that line were all ruled out of scope.
4. **So check the known-issue sources before spending effort on a candidate.** Read the bot report, the 4naly3er/scanner report
   and the README's known issues. If a candidate has the same root cause as anything there, it pays nothing, however serious it is.
5. **Crowded patterns pay little even when valid.** Rounding or precision loss at a single division, token decimals (6 vs 18),
   first-depositor share inflation, missing zero-address or input checks, admin or centralisation trust, fee-on-transfer and
   rebasing tokens in general, unchecked ERC20 return values, `block.timestamp` use, missing events, and generic reentrancy
   warnings. Report them as Low at most, unless they chain into something specific and larger.
6. **Where the value is.** SCOUT-4's only paid-grade bug was a broken accounting promise reached through a normal sequence of user
   actions, not a single bad line. The rounding finding mattered only through its consequence: who ends up with the money across
   rounds. Look for promises (solvency, withdrawals, reward totals, access) that a sequence of ordinary calls can break.
7. **Cost.** A 16-attempt proof round on one project cost about 1.9M tokens (about $8-9). Budget the deep work for the
   candidates with evidence.
8. **Infrastructure stops are not results.** Attempts cut off by usage limits or a safety classifier say nothing about the code.
   Finish what you start, and keep your final answer in the format asked.
