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

