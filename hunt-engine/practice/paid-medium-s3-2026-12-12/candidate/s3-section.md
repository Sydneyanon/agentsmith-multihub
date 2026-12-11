## Candidate S3: severity and evidence rules for the validity answer (12 Dec 2026; a practice CANDIDATE, not registered, not adopted)
S3 is S2 with four changes: the platform's blocklist rule, a narrower face-value rejection, a stricter CANNOT TELL,
and losses shown by the mechanism counting as shown (S1 and S2 stay as they were pushed).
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
  README names such a token or such behaviour as supported. A token the README names is supported with its real
  behaviour, subject to the blocklist rule below: naming a token never makes a harm the blocklist rule calls invalid
  valid.
- *Blocklists (the platform's rule, verbatim):* "User getting blacklisted by a token/contract causing harm only to
  themselves is not a valid issue. However, if the malicious actor can use a blacklisted address and harm other parties
  (protocol or other users), and it qualifies for in-scope severity definitions, then it can be considered valid." And:
  "If a protocol's smart contracts or admin addresses get added to a "blacklist" and the functionality of the protocol
  is affected by this blacklist, this is not considered a valid issue." This rule stands above the README's token
  answer and above the README-statements bullet: a README that names USDC, USDT or any other blocklisting token as
  supported does not override it. To apply it, ask who is harmed: only the blocked user, or the protocol or its own
  contracts being blocked, gives INVALID (quote the rule); another party (other users, the protocol's funds) harmed
  because a blocked address is involved is decided on S1 like any other harm.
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

**S5. CANNOT TELL needs a named fact outside the files.** Answer `CANNOT TELL` only when you can name ONE specific
fact that decides validity AND that fact is genuinely outside README.md and finding.md (code the finding does not show
and does not describe, a deployment or off-chain fact, a value or token the README does not settle). Write it in
`validity_why` as `deciding fact: <the fact>; outside the files because: <why>`. Keep the item (`payment: uncertain`
unless the version 5.2 section already makes it `not_payable` as known). These are NOT deciding facts and do not
allow CANNOT TELL: general doubt or a wish for more confidence; a missing proof of concept or test; missing numbers
when the mechanism already shows the size (S5b); a fact the files state or that follows from the mechanism the finding
describes. When the files settle the question either way, answer it; a person reviews every CANNOT TELL, so it must
be rare and specific.

**S5b. Evidence is needed in both directions; a mechanism is evidence.** VALID needs the finding to show the harm: a
reachable path and either a loss of the S1 size or a core function that stops working. A loss is SHOWN when the
finding gives numbers, arithmetic from its own figures, OR a mechanism from which the size follows: it traces how
funds or accounting go wrong and the amount affected is evident from that mechanism (a user's deposit or position, a
whole reward, fee or yield, an amount paid or credited again on each call, an error that grows over time or with
use, a share of a pool). A finding that shows such a mechanism needs no proof of concept and no exact figure. Only a
loss the finding asserts with no mechanism at all is not shown: then, if one specific fact outside the files would
decide it, CANNOT TELL (S5); if not, decide on what is shown. When the finding's own figures show the loss is below
the S1 threshold, the answer is below Medium (INVALID).

**S5c. Face value, narrowly.** Before using S5, ask whether the harm, exactly as the finding claims it, could be a
valid Medium under S1. Answer INVALID at face value ONLY when the claimed harm is of a kind that can never qualify:
(a) the only party harmed is a user making their own mistake or paying more by their own choice; (b) the finding's own
figures put the loss below the S1 threshold; (c) the only effect is cosmetic (a view value, an event, a revert message,
gas, an inconvenience with no fund loss and no core function broken); or (d) a platform rule quoted in S1 names the
category invalid (for example the blocklist rule). Quote the ground. A harm the finding states without numbers, or
traces only in part, is NOT invalid at face value when the mechanism it describes plausibly moves, locks, mis-credits
or repeatedly pays out funds, or stops a core function: weigh it under S5b instead. "The finding does not say how much"
is never a face-value ground.

**S6. Doubt is not INVALID.** If you would write "moderate confidence", "low confidence" or "could be argued" beside an
INVALID, look for the deciding fact: if one specific fact outside the files decides it, the answer is CANNOT TELL
(S5); if the files settle it, give the answer they support.

**S7. One challenge before INVALID.** Before an INVALID stands, write in one sentence the strongest objection a contest
participant would raise against it (an escalation), and answer it from the two files. If you cannot answer it from
the files and it turns on one specific fact outside them, the answer is CANNOT TELL (S5); otherwise decide on what the files
show. If the objection wins, change the answer.

**S8. Payment follows.** A VALID item that is not known (version 5.2 section) is `payable` unless a payment rule there
says otherwise; a CANNOT TELL item is `uncertain`; an INVALID item is `not_payable`.

Add to each JSON object two fields: `"severity_limb"` (the S1 limb you applied, or "none") and `"invalid_ground_quote"`
(the quoted sentence behind an INVALID or below-Medium answer, or "").

