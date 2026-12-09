# Proposal (not applied): give the gate's judges the real judges' reasons

Status: proposal for whoever owns `VALIDITY-GATE.md` (Version 4 is being written in another session; this file does not
edit it). Evidence: `../JUDGE-REASONS.md`, `../report-study/`.

## Problem
In the K2 practice our gate judges rejected claims as "known issue", "ineligible" and "QA" much more often than real
judges did. In the public record, on bugs that were in the end paid: 30 escalations to invalidate were made and 29
rejected; "known issue" was the reason in 4 of 250 sampled judge comments and in none of 50 invalidate/downgrade
escalations; "admin trust", "design", "user error" and "too small" were raised often and rejected more often than accepted.
When real judges doubt validity, the commonest reason is "impact not shown" (11 of 29), which a stronger test answers.

## Proposed changes
1. Paste `JUDGE-REASONS.md` section 5 into every gate judge's prompt, after the platform rules.
2. Check 3 ("not intended"): a "known issue" or "bot report" verdict must quote the line that names the **same root
   cause**; a quote about a neighbouring topic does not count. No quote, no removal.
3. "Admin trust" removes a claim only if the harm needs the trusted role to act outside what the README allows.
4. "QA / too small" removes a claim only with the platform's bar quoted and the test's asserted number below it.
5. Likelihood and preconditions may lower severity; they never remove a claim on their own.
6. A judge verdict "impact not shown" sends the claim back for one strengthening round (test asserts the loss), not out.
7. Record, per removal, which of the above categories was used, so the rate can be compared with real judges'.

## How to test it (fixed before use)
On the next fresh Sherlock and Code4rena practice contests, run gate v-current and gate v-current + this proposal blind
on the same claims, seal both, grade. Keep the proposal only if it keeps more matched claims (no High lost) and the
surviving precision stays at or above the current gate's minus 0.05. One contest each is a minimum, not proof.

**Status update (9 Dec 2026):** registered on 9 Dec 2026 as candidate `RC-20261209-judge-reasons` (`hunt-engine/rule-proposals/RC-20261209-judge-reasons/`), with the condition fixed in `tools/rule_candidate.py`; the "How to test it" paragraph above is superseded by that condition.
