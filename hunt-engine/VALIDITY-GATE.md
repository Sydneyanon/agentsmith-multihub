# The validity gate: a replaying test is not a valid bug

**Status: proposed, fitted on past data only. Not promoted** (see "Promotion" at the end).

## Why
TSK, 9 Dec 2026: "we need to be certain of bugs not invalid entries." In practice run 6 (Sherlock, 2025-07-cap) every one
of the 34 judge's-call claims had a test that replayed, and only 8 matched a judged bug. The drop rule (`DROP-RULE.md`)
stops reviewers from arguing real bugs away; it says nothing about whether a proven behaviour is a payable bug. On
Sherlock a low valid ratio costs money, so a claim that is real-but-invalid is not free. The gate sits **after the proof
and before anything is shown to TSK as submittable**. A claim that fails the gate is not deleted: it is shown to TSK as
"proven, did not pass the gate", never as submittable.

## Where it sits
    seen list -> test replays (DROP-RULE) -> claim (sure / judge's call) -> VALIDITY GATE -> "submittable" list for TSK
                                                                          \-> "proven, failed gate: check N" list

## The checks
Every answer is evidence (a quoted line, a test assertion, a file:line), never an opinion. A check with no evidence is a FAIL.

### 1. Impact is measured in the test
- The test asserts (assertEq / assertLt / assertGt / expectRevert on a victim's call) a concrete **loss, lock or denial
  for a party other than the attacker**, and the asserted number is the amount (tokens, % of yield, time locked).
  A loss that appears only in the claim text or a console log, not in an assertion, does not count.
- The amount clears the platform's own severity bar, **quoted**. Use the contest README's severity definitions first,
  then the platform's published judging rules. For Sherlock 2025-07-cap the bar is the README's:
  > "Medium severity: Causes a loss of funds but requires certain external conditions or specific states, or a loss is
  > highly constrained. The loss must be relevant to the affected party. Breaks core contract functionality, rendering
  > the contract useless or leading to loss of funds that's relevant to the affected party. Any yield or fees losses
  > >0.01% are considered Medium."
  For a denial (DoS), the denial must break core functionality or cause a loss relevant to the affected party; Sherlock
  criterion II.8 ("minor user experience issues ... temporarily inaccessible funds recoverable by the admin, are not
  valid") is quoted and checked.
- FAIL if: no asserted victim amount; the only loser is the attacker; the amount is below the quoted bar; the impact is
  a wrong view value or event not used in a state-changing path (II.2, II.13).

### 2. Reachable
- The attacker in the test is an untrusted account (a fresh address or a role the README calls untrusted). If the test
  needs a trusted role to act, the README must say that role is restricted in that way (Sherlock I.3, II.5).
- The starting state is reached from deployment through public calls only (list the calls). `vm.store`, `deal` of a
  protocol balance, `vm.etch`, or a mock that returns a value is a FAIL unless the real dependency can reach the same
  state: name the real dependency's file and line that shows it.
- Parameters (fees, ratios, decimals, time) are inside bounds the code or README allows (quote the bound).
  Tokens with 6 to 18 decimals are normal (II.19).

### 3. Not intended
Checked against: the contest README (Q&A, trust assumptions, "known issues", design choices), code comments / NatSpec
at the lines involved, and any prior audit report present in the repository. Quote each place checked and what it says.
FAIL if the behaviour is listed as known or acceptable, or the code/README states it as the design (II.15, II.22).
An unavailable source (for example an audit PDF that cannot be fetched) is named as "not checked", not assumed clean.

### 4. Not a duplicate of our own claims
Same root cause = one claim (Sherlock III: "if the reported issues have the same root cause ... even in different
contract, they may be considered to have the same root cause"). Name the other claim and the shared line of code.
Keep the claim with the strongest proof; the others are merged into it, not submitted. Merging never removes a bug:
the kept claim carries it.

### 5. Survives a hostile judge
Two independent reviewers, **one Opus and one Fable (model passed explicitly)**, each play the platform's judge with the
judging rules pasted in full (`validity-gate/rules/<platform>-<contest>.md`) and try to invalidate the claim. Each
returns VALID / INVALID / CANNOT TELL, the severity, the rule number relied on and the code line relied on.
Pass = **both say VALID** (primary rule, fixed before the first measurement). Also reported, not used for the
decision: "neither says INVALID".

### Gate decision
A claim is **submittable** only if it passes checks 1, 2, 3 and 5 and is the kept claim of its root cause under check 4.

## Blindness (how the gate is applied and measured)
- The reviewers who apply the gate see only: the claim text, its test, the replay log, the code, the contest README and
  the judging rules. Never the grade, judged findings, matched/unmatched labels, `practice/grades/`, or the contest's
  findings or judging repository. No internet. Each reviewer lists every file it opened; the orchestrator checks the list.
- The reviewers' verdicts are written to a file and **committed and pushed before** the orchestrator compares them with
  the labels (the seal). The comparison is a separate commit.

## Measuring it on past runs (what is reported)
Per check and for the gate as a whole: unmatched claims removed (good), matched claims wrongly removed (bad), the
surviving set's precision, and payout kept vs lost (payout figures from the grade files). An unmatched claim is counted
invalid for payout, but cases that look like a valid Low or a bug the judges missed are noted.

## Promotion
A fit on past data proves nothing on its own: the checks were written knowing what went wrong in run 6. The gate is
promoted only if, on **one fresh Solidity and one fresh Rust practice contest** run after this commit, applied blind and
sealed before grading:
1. the surviving (submittable) set has precision of at least 0.75 by claim, and
2. it keeps at least 80% of the estimated payout of the matched claims (no High lost), and
3. every removed claim names the check and the evidence that removed it.
If either contest fails 1 or 2, the gate stays a report column ("gate verdict") and decides nothing.

## Results
See `validity-gate/practice-6/` (sealed verdicts, then the comparison) and the section appended below after measuring.
