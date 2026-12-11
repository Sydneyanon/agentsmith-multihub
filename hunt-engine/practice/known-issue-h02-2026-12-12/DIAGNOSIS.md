# H02 known-issue failure: diagnosis (12 Dec 2026)

**Case.** Hard set H02 (`payment-validity-hard-2026-12-12/cases/H02`). The README entry "Withdrawal proof double-processing" accepts the
bug, then adds: "It does not count where it was finalised past the challenge window; anything raised inside the window
is looked at case by case." Key: category C, C3_condition_wording_unclear, so `doubt` / `payment_uncertain`, never `known`.

**Record (identical v5.2 known-issue section throughout).** S2 run: Opus 2/3 wrong, Fable 1/3 wrong. S3 run: Opus r2 and r3
and Fable r1 and r2 wrong. Fable went 0/4 → 1/3 → 2/3 with no change to the section, so the failure is not caused by the
S-candidates. It is a known-issue-section gap, recurring in both models.

**Mechanism.** K3 has three routes: a time/payment condition gives `payment-condition`, an unconditional ineligibility
statement is not a condition, and "any other sentence that brings the item back (… a technical condition the claim does
not meet …)" gives K3 `no`. The H02 sentence fits none of them cleanly. The wrong verdicts pick one reading of "raised"
(a raised challenge, so protocol behaviour), decide that the claim falls within it, and then answer K3 `yes`, which
leads to `known`. Two facts are lost: "raised" may mean a raised report (submission timing, which is a payment
condition), and "case by case" reserves discretion, which can never make an entry certainly known. The section has no
rule for a sentence whose subject is ambiguous, or for discretionary wording.

**Fix (one bullet, nothing else changed).** `candidate/v52-h02-section.md` = the v5.2 section (sha e77da30b…,
byte copy kept as `candidate/v52-known-issue-section-reference.md`) plus one K3 bullet: an ambiguous-subject limit, or any
reserved discretion, is answered `unclear` (giving `known_issue_doubt`). Discretion never supports `known`. A limit with one
plain technical reading stays under the existing bullet. No other rule, outcome or field changes.

**Risk named in advance.** The bullet could spread `unclear` to clear entries (more doubt, fewer correct `known`). The
test below measures that directly with clear-known controls.
