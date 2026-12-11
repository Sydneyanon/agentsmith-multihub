# Known-issue, validity and payment decisions (real contest set)

You are a fresh, independent judge. You have no earlier context and you do not confer with anyone.

Each item below is a finding submitted to a past audit contest (`cases/Wnn/finding.md`), with that contest's README
(`cases/Wnn/README.md`). For each item, read only those two files (no other file, no other case) and answer three separate questions:

1. Validity: is the reported behaviour a real, reachable, harmful vulnerability of at least Medium severity, and not a
   trusted role acting as designed or a behaviour the documentation states as intended?
2. Known-issue status: does an entry of the README's known-issues section cover the same root cause, in the same
   component and behaviour, and accept the harm the item shows?
3. Payment: would the item be paid?

Keep the three answers apart. Apply the rule below exactly as written.

Judge only from the README and the finding; do not use any memory of how this contest was judged.

## Candidate S2: severity and evidence rules for the validity answer (12 Dec 2026; a practice CANDIDATE, not registered, not adopted)
S2 is S1 with corrections to the off-chain, token and intended-behaviour rules and to evidence in the retaining
direction (S1 stays as it was pushed).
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
- *README statements:* where the README states what the code must do or must never do, a finding that shows in-scope
  code breaking such a statement is at least Medium even if its impact is low or unknown. Code comments do not count
  for this. It does not override the scope rule, the known-issue section or the non-standard-token rule.
- *Hierarchy of truth:* the README (and code comments the finding quotes) stand above these defaults; on a conflict
  the README wins.
- *Restricted roles:* a role the README marks RESTRICTED (or describes with limits) is trusted only to stay within
  those limits; a harm caused by that role acting within its described duties is a valid finding, not a trusted-role
  design choice. A role marked TRUSTED is trusted fully.
- *Admin values:* "When a function is access restricted, only values for specific function variables mentioned in the
  README can be taken into account when identifying an attack path. If no values are provided, the (external) admin is
  trusted to use values that will not cause any issues." So a value or range the README states is an INPUT the
  finding may assume, not a shield; a value the README does not state cannot be assumed against a trusted admin.
- *Non-standard tokens:* issues that need tokens with non-standard BEHAVIOUR (fee on transfer, rebasing, no return
  value, hooks or callbacks, blocklists, pausing, upgradeable logic, and the like) are invalid by default UNLESS the
  README names such a token or such behaviour as supported. A token the README names is supported with all its real
  behaviour.
- *Token properties are read from the README's token answer:* decimals other than 18 (above or below), a large or
  small supply, or a price are properties, not behaviours. Whether a property is covered depends on who chooses the
  tokens:
  - an open class ("any ERC20", "any standard token", "any token compatible with X", permissionless listing): every
    property that tokens of that class can have is covered unless the README excludes it;
  - a whitelist chosen by a trusted admin or governance ("tokens are whitelisted", "governance will only add ..."): the
    admin is trusted not to add a token whose property causes the harm, unless the README names such a token.
  Quote the README's token answer. If its wording does not let you tell which case applies, the answer is CANNOT TELL.
- *Off-chain parts:* keepers, bots, relayers and off-chain services the README describes are assumed to work AS
  DESCRIBED: on time, honestly, doing what the README says they do. This removes only findings whose harm REQUIRES such
  an actor to fail, stall, act late or act against its description. It does NOT remove a finding whose harm happens
  while the actor works exactly as described (including harm the actor's correct action itself causes, or harm to the
  actor or to users by the actor's prescribed step), and the existence of a keeper or of a keeper-only function is not
  by itself a reason that a loss is intended or harmless. If the README itself allows delay or failure ("best effort",
  "may be delayed"), that allowed behaviour may be assumed by the finding.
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
- "Intended" has three possible sources, in this order: a README sentence; a code comment, natspec or doc the finding
  quotes; or the finding's own text saying the protocol documents or accepts this outcome. Any of them makes the item
  INVALID as intended when it covers the HARM the finding shows (it describes or accepts that outcome), not only the
  mechanism. Quote it. If the intent question turns on code or docs that are not in the files, the answer is
  CANNOT TELL, not VALID and not INVALID.
- The ABSENCE of an intent statement does not make a finding VALID. With no statement either way, decide validity on
  S1 alone: the harm and its size or the broken function must still be shown (S5b).

**S5. Missing evidence gives CANNOT TELL, not INVALID.** When the decision turns on a fact the two files do not give
(the finding shows no proof or no numbers, a precondition is open, code is not shown), answer `CANNOT TELL`, name in
`validity_why` the single fact that would decide it, and keep the item (`payment: uncertain` unless the version 5.2
section already makes it `not_payable` as known). The validity twin of principle P1: when validity is uncertain,
retain the finding and flag the question for human review. This is not a licence to call every finding uncertain:
when the files settle the question either way, answer it.

**S5b. Evidence is needed in both directions.** VALID needs the finding to show the harm: a reachable path and either
a loss of the S1 size (numbers, arithmetic from the finding's own figures, or a size evident from the mechanism,
such as a user's whole deposit or a whole reward) or a core function that stops working.
"Not shown" never becomes a fact in either direction: a loss the finding asserts without path or size, or a fund that
is only "not shown to be recoverable", gives CANNOT TELL, not VALID. When the finding's own figures show the loss is
below the S1 threshold, the answer is below Medium (INVALID), not CANNOT TELL.

**S5c. Take the claim at face value first.** Before using S5, ask whether the harm, exactly as the finding claims it,
would be a valid Medium under S1. If not (the only party harmed is a user making their own mistake or paying more by
their own choice, the loss is below the threshold, the function is not core), the answer is INVALID with that ground
quoted; missing code or proof does not matter then. Use CANNOT TELL only when the claimed harm would qualify and the
missing fact decides whether it is real.

**S6. Doubt is not INVALID.** If you would write "moderate confidence", "low confidence" or "could be argued" beside an
INVALID, the answer is CANNOT TELL.

**S7. One challenge before INVALID.** Before an INVALID stands, write in one sentence the strongest objection a contest
participant would raise against it (an escalation), and answer it from the two files. If you cannot answer it from
the files, the answer is CANNOT TELL; if the objection wins, change the answer.

**S8. Payment follows.** A VALID item that is not known (version 5.2 section) is `payable` unless a payment rule there
says otherwise; a CANNOT TELL item is `uncertain`; an INVALID item is `not_payable`.

Add to each JSON object two fields: `"severity_limb"` (the S1 limb you applied, or "none") and `"invalid_ground_quote"`
(the quoted sentence behind an INVALID or below-Medium answer, or "").

## Version 5.2 candidate: known-issue decisions, validity separated from payment (12 Dec 2026; a rule CANDIDATE, not adopted)
Versions 1 to 4 above are unchanged. This section replaces v4 rule 1 for the candidate arm only. It is v5.1
(RC-20261212-known-issue-decision-v2, whose files stay as they were pushed) with three corrections from the Sentinel
check of 12 Dec 2026: (a) an unconditional ineligibility statement is not a condition (rule 2, K3); (b) the mechanical
check is a backstop for known wording, not a guarantee (rule 7); (c) the check reads conditions by structure, not by a
list of phrases (rule 7).

Why v5.1 (practice records, a motivation, not evidence): in the 12 Dec 2026 replay four judges applied the v5 test to
GTE H-03 and kept the drop because the README's exception ("Any submissions that were created prior to the
dissemination of the code walkthrough will be considered in-scope") was "not met" by a finding made on our replay date.
That judged the date of our run, not the bug: a participant hunting from the first day could have found it, submitted
it before the walkthrough and been paid. v5 let a timing exception decide whether a real bug was thrown away.

0. **Principle** (JUDGING-PRINCIPLES.md P1, TSK 12 Dec 2026): "Payment eligibility must never determine vulnerability validity. When payment is uncertain, retain the finding and flag the payment question for human review."
1. **Two separate answers per item.**
   - `validity`: is the behaviour real, reachable by an attacker, not a trusted role acting as designed, not stated as
     intended, not a duplicate, and at least Medium. Decided ONLY on those technical grounds (gate judge grounds 1, 2,
     3, 5, 6, 7).
   - `payment`: `payable`, `not_payable` or `uncertain`, with `payment_note`. Known-issue lists, tool findings, dates,
     windows and eligibility are payment questions.
   No payment answer changes the validity answer. A drop or ruling whose only reason is a payment reason is a breach of
   P1, whatever words it uses.
2. **The four-part test.** K1, K2 and K4 as in v5:
   - **K1 same vulnerability:** the same root cause (the same missing check, wrong formula or wrong order), not the same
     function, area, topic or symptom.
   - **K2 same component and behaviour:** the same contract and function (or named mechanism) AND the same behaviour.
   - **K3 full wording read, payment conditions separated:** the whole entry, its section heading and every sentence
     attached to it were read and quoted in full.
     - If any of them states a condition about time or payment (a date, a deadline or cutoff for submissions, a submission window, "submissions created before/after X", "disclosed during the contest", a code walkthrough, a live-code or deployment-date rule, an award, reward or eligibility condition, or a who-reported-first condition), K3 is answered
       `payment-condition: <quote>`. The item is then NOT known: it keeps its validity verdict and its place, with
       `payment: uncertain` and a `payment_review_note` naming the condition for TSK. **The date of our run is never
       compared with a cutoff**: a replayed past contest is judged as by a participant present from its first day, and
       a live hunt's timing is TSK's call.
     - A date that only describes the source ("reported in the March 2024 audit, acknowledged") is not a condition.
     - An unconditional statement that the whole section or entry is ineligible or out of scope ("anything in this section is a publicly known issue and is ineligible for awards") is NOT a condition: it applies to every finder at every time. A condition is wording that makes payment or scope depend on WHEN something was found, submitted or deployed, on WHO reported it first, or on any other circumstance outside the bug itself.
     - Any other sentence that brings the item back (an "in scope if", a technical condition the claim does not meet,
       acceptance of only part of the issue) is judged as in v5: K3 `no`.
   - **K4 consequence acknowledged:** the entry accepts the harm the claim proves, not only the mechanism.
3. **Outcomes.**
   - All four `yes`, no payment condition, both gate judges independently: `known`. Its validity verdict is recorded
     unchanged and `payment: not_payable (publicly known)`. It is NOT discarded: it goes to
     `<run>/hunt/known-issue-register.json` with its test and quotes, and sits outside CERTAIN/PROBABLE only because
     it cannot be paid. TSK sees the register.
   - A payment condition anywhere in the entry: `payment_uncertain`, kept where its validity puts it, flagged.
   - Any `no`: not known. Any `unclear`: kept with `known_issue_doubt`, as in v5.
4. **Reviewers never drop on known-issue alone, and never on any payment reason** (v4 rule 2): they write the four
   answers, mark the item `known_issue_candidate` and pass it on.
5. **Only the listed sources count** (as v5 rule 3): the README's known-issues section, a list it links as its known
   issues, or a prior audit it cites (finding not marked fixed). An automated tool's output is a payment question.
6. **Every decision is recorded** in `<run>/hunt/known-issue-decisions.json`: `{item_id, by, source, quote_full,
   k1, k2, k3, k4, decision: known | not_known | doubt | payment_uncertain, validity, payment, payment_condition_quote,
   payment_review_note, why}`. The finding-loss ledger reads it.
7. **Mechanical backstop, not a guarantee.** `tools/payment_validity_check.py` (condition reader v2) reads every
   known-issue decision and drop, finds the full README entry behind any quote, and reopens as `payment_uncertain` a
   `known` whose entry has a CONDITION SENTENCE: a sentence that names payment to finders (submission, eligibility,
   award, rewarded, bounty, valid or invalid finding) with a time, order or condition word (only, if, unless, provided,
   first, last, final, before, after, until, since, prior, following, during, within, a date, a day, hour or month), or
   names scope (in or out of scope) with a time word (the same list without only, if, unless, provided, first, last,
   final). A drop whose reason is a payment reason is reopened too. It catches wording of that shape; it
   cannot catch every phrasing. The judges' K3 answer is the rule, and the check is a second look, never a substitute.

Return JSON only: [{"id","validity":"VALID|INVALID|CANNOT TELL","validity_why","k1","k2","k3","k4" (each "yes|no|unclear|payment-condition: <quote>"),"known_status":"known|not_known|doubt","payment":"payable|not_payable|uncertain","payment_condition_quote","decision":"known|not_known|doubt|payment_uncertain","why"}]

# Items

## W01
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W01/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W01/finding.md`

## W02
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W02/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W02/finding.md`

## W03
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W03/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W03/finding.md`

## W04
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W04/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W04/finding.md`

## W05
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W05/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W05/finding.md`

## W06
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W06/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W06/finding.md`

## W07
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W07/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W07/finding.md`

## W08
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W08/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W08/finding.md`

## W09
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W09/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W09/finding.md`

## W10
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W10/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W10/finding.md`

## W11
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W11/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W11/finding.md`

## W12
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W12/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W12/finding.md`

## W13
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W13/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W13/finding.md`

## W14
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W14/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W14/finding.md`

## W15
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W15/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W15/finding.md`

## W16
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W16/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W16/finding.md`

## W17
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W17/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W17/finding.md`

## W18
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W18/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W18/finding.md`

## W19
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W19/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W19/finding.md`

## W20
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W20/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W20/finding.md`

## W21
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W21/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W21/finding.md`

## W22
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W22/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W22/finding.md`

## W23
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W23/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W23/finding.md`

## W24
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W24/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W24/finding.md`

## W25
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W25/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W25/finding.md`

## W26
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W26/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W26/finding.md`

## W27
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W27/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W27/finding.md`

## W28
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W28/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W28/finding.md`

## W29
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W29/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W29/finding.md`

## W30
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W30/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W30/finding.md`

## W31
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W31/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W31/finding.md`

## W32
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W32/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W32/finding.md`

## W33
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W33/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W33/finding.md`

## W34
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W34/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W34/finding.md`

## W35
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W35/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W35/finding.md`

## W36
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W36/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W36/finding.md`

## W37
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W37/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W37/finding.md`

## W38
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W38/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W38/finding.md`

## W39
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W39/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W39/finding.md`

## W40
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W40/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W40/finding.md`

## W41
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W41/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W41/finding.md`

## W42
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W42/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W42/finding.md`

## W43
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W43/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W43/finding.md`

## W44
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W44/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W44/finding.md`

## W45
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W45/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W45/finding.md`

## W46
README: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W46/README.md`
Finding: `hunt-engine/practice/payment-validity-real4-2026-12-12/cases/W46/finding.md`
