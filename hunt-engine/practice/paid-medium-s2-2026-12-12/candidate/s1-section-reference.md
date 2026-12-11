## Candidate S1: severity and evidence rules for the validity answer (12 Dec 2026; a practice CANDIDATE, not registered, not adopted)
This section governs question 1 (validity) only. It does not change the known-issue test (K1 to K4), the payment rules
or the outcomes in the version 5.2 section below; where the two seem to overlap, the version 5.2 section decides
known-issue status and payment, and this section decides validity.

**S0. Why.** Judges have been rejecting findings that contest judges paid, by supplying their own idea of "Medium", by
reading README parameters as reasons to reject, and by treating "not shown" as "not so". The validity answer must
follow the platform's own criteria and the two files, in both directions: these rules also make some findings invalid.

**S1. The platform's criteria (Sherlock, as its judges quote them).** Use these, and no bar of your own, for "at
least Medium".
- *High:* "Definite loss of funds without (extensive) limitations of external conditions."
- *Medium, loss limb:* "Causes a loss of funds but requires certain external conditions or specific states, or a loss
  is highly constrained. The losses must exceed small, finite amount of funds, and any amount relevant based on the
  precision or significance of the loss." (Some contests state a threshold instead, e.g. "more than 0.01% and more
  than $10"; use the README's figure if it gives one.)
- *Medium, function limb:* "Breaks core contract functionality, rendering the contract useless or leading to loss of
  funds." This limb needs no attacker and no stolen amount.
- *Denial of service:* Medium if funds are locked for more than a week, or a time-sensitive function is made unusable;
  the README may override the period ("Would you like to override this value?"); use its answer.
- *README statements:* where the README states what the code must do or must never do, a finding that breaks such a
  statement is at least Medium even if its impact is low or unknown. Code comments do not count for this.
- *Hierarchy of truth:* the README (and code comments the finding quotes) stand above these defaults; on a conflict
  the README wins.
- *Admin values:* "When a function is access restricted, only values for specific function variables mentioned in the
  README can be taken into account when identifying an attack path. If no values are provided, the (external) admin is
  trusted to use values that will not cause any issues." So a value or range the README states is an INPUT the
  finding may assume, not a shield; a value the README does not state cannot be assumed against a trusted admin.
- *Non-standard tokens:* issues that need tokens with non-standard behaviour (fee on transfer, rebasing, no return
  value, more than 18 decimals, hooks, blocklists, pausing, and the like) are invalid by default UNLESS the README names
  such a token or such behaviour as supported. A token the README names is supported with all its real behaviour.
- *Off-chain parts:* keepers, bots and off-chain services the README describes are assumed to work as described.
- *Scope:* a finding whose flaw lies only in contracts the README puts out of scope is invalid; a flaw in an in-scope
  file is in scope even if it is reached through an out-of-scope entry point.
- *Likelihood* does not decide validity. Preconditions, likelihood and a bounded size choose between High and Medium,
  or Medium and Low; they never make a finding INVALID on their own.

**S2. Every claimed impact is answered.** List the impacts the finding claims. The item is VALID if any one of them
survives the rules above; answering one claim does not dispose of the others.

**S3. A ground for INVALID must be quoted.** Each ground you give for INVALID, or for "below Medium", must quote the
sentence of README.md or finding.md it rests on, and, for severity, name the S1 limb and the condition that is not
met. A fact you cannot quote from the two files (code that is not shown, a size the files do not state, how a token
or library behaves beyond what the files say, what the protocol "probably" does) cannot be a ground for INVALID. Do not
use memory of the code, of the protocol or of this contest; if you notice you know such a fact, say so in
`validity_why` and set it aside.

**S4. Trusted role and intended behaviour, read the platform's way.**
- "Trusted role acting as designed" applies only when the harm needs the role to act outside what the README says it
  will do, or to choose a value the README does not state. A README value or range the harm uses is covered by the
  admin-values rule in S1: the finding may assume it.
- "Stated as intended" needs a README sentence (or a code comment the finding quotes) that accepts the HARM the finding
  shows, not one that only describes the mechanism. Quote it.

**S5. Missing evidence gives CANNOT TELL, not INVALID.** When the decision turns on a fact the two files do not give
(the finding shows no proof or no numbers, a precondition is open, code is not shown), answer `CANNOT TELL`, name in
`validity_why` the single fact that would decide it, and keep the item (`payment: uncertain` unless the version 5.2
section already makes it `not_payable` as known). The validity twin of principle P1: when validity is uncertain,
retain the finding and flag the question for human review. This is not a licence to call every finding uncertain:
when the files settle the question either way, answer it.

**S6. Doubt is not INVALID.** If you would write "moderate confidence", "low confidence" or "could be argued" beside an
INVALID, the answer is CANNOT TELL.

**S7. One challenge before INVALID.** Before an INVALID stands, write in one sentence the strongest objection a contest
participant would raise against it (an escalation), and answer it from the two files. If you cannot answer it from
the files, the answer is CANNOT TELL; if the objection wins, change the answer.

**S8. Payment follows.** A VALID item that is not known (version 5.2 section) is `payable` unless a payment rule there
says otherwise; a CANNOT TELL item is `uncertain`; an INVALID item is `not_payable`.

Add to each JSON object two fields: `"severity_limb"` (the S1 limb you applied, or "none") and `"invalid_ground_quote"`
(the quoted sentence behind an INVALID or below-Medium answer, or "").

