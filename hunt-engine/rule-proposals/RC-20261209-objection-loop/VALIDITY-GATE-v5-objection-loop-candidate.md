# Validity gate, Version 5 candidate: the objection loop (RC-20261209-objection-loop)

VALIDITY-GATE.md Version 4 stays as written except Rule 2 step 4 ("No second round") and nothing else. Rule 4 (v4),
what counts as an upgrade, applies to EVERY round below exactly as it applies to the one round today.

### Rule 2 (v5 candidate). Up to three strengthening rounds, each answering a named objection
1. Rounds run only for a claim where at least one judge named, as Rule 2 step 2 requires, the exact evidence that
   would change its verdict, and that evidence is something a test can show. A claim a judge excluded from the round
   by rule (quoted known issue with the same root cause, trusted role acting as designed) stays excluded.
2. Round n (n = 1, 2, 3): the claim's author gets the judges' asks from round n-1, word for word, and adds that
   evidence to the test. Evidence only: the claim text, severity and argument may not change. The diff is kept.
3. The same two judges re-rule, each seeing its own earlier verdicts and the diff. A judge that still does not say
   VALID must again name one concrete ask, and it must be a NEW ask or the same ask shown unmet in the diff (quote
   the missing line). Repeating a met ask, or "still not convinced", is recorded as "no evidence named".
4. The loop stops for a claim as soon as any of these holds: both judges say VALID; a round's evidence shows the
   opposite of an ask (Rule 4 v4 part 2: downgrade, no promotion); the author reports "could not produce" for every
   open ask; no judge named a new or unmet ask; three rounds are done.
5. Promotion is by Rule 4 (v4) part 3, applied to the verdicts after the LAST round. Nothing else about the lists
   changes. Every ask, diff and ruling of every round is written to `strengthening.json` and sealed.

Why three and not until agreement: a loop with no end lets an author wear a judge down. Each extra round must add a
line a judge asked for; a round that adds nothing ends the loop.
