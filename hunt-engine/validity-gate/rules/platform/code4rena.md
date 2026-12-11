<!-- Code4rena's own judging text, copied VERBATIM by tools (11 Dec 2026). Never edited by hand: refetch with
     python3 hunt-engine/tools/judging_rules.py fetch-code4rena. Only GitBook's page banner and its agent-instructions footer are cut. -->
# Code4rena judging rules (verbatim)

Source: https://docs.code4rena.com/competitions/severity-categorization.md (fetched 2026-12-11, sha256 of the download f1bafdfcd1e8323b891a0619759064babb902d2210b2abb6daf3810b627938d6)

# Severity classifications

Severity definitions for Code4rena audits

## Estimating Risk

Where **assets** refer to funds, NFTs, data, authorization, and any information intended to be private or confidential:

* **3 — High:** Assets can be stolen/lost/compromised directly (or indirectly if there is a valid attack path that does not have hand-wavy hypotheticals).
* **2 — Medium:** Assets not at direct risk, but the function of the protocol or its availability could be impacted, or leak value with a hypothetical attack path with stated assumptions, but external requirements.
* **QA (Quality Assurance)** Includes **Low risk** (e.g. assets are not at risk: state handling, function incorrect as to spec, issues with comments) and **Governance/Centralization risk** (including admin privileges). Informational issues (code style, clarity, syntax, versioning, off-chain monitoring (events, etc) are discouraged.

### Cases where loss of assets is considered Low risk

Loss of fees is evaluated as having an impact similar to any other loss of capital:

* Loss of dust amounts (e.g. rounding errors, marginal variations in fees) are QA/Low risk.
* Loss of real amounts depends on specific conditions and likelihood considerations.

### Cases where loss of yield is considered High risk

Loss of **matured** yield is evaluated as having an impact similar to any other loss of capital:

* Loss of dust amounts (e.g. rounding errors, marginal variations) are QA/Low risk.
* Loss of real amounts depends on specific conditions and likelihood considerations.

Loss of **unmatured** yield or yield in motion is capped at Medium severity.

## Centralization risks

Submissions describing centralization risks should be submitted as follows:

* All roles assigned by the system are expected to be trustworthy and to invoke the relevant privileged functions of the system responsibly and in the best interest of the protocol.
* Reckless admin mistakes are invalid. Assume calls are previewed.
* Direct misuse of privileges should be submitted within a [QA report](https://docs.code4rena.com/competitions/submission-guidelines/#qa-reports-low-governance).
* Mistakes in code only unblocked through admin mistakes should be submitted within a QA Report.
* Privilege escalation issues are judged by likelihood and impact.
* Any execution scenario involving privileged functions that can result in a vulnerability if the function is used with reasonable assumptions may be classified up to a medium severity level depending on likelihood and impact.

## Unsupported/non-standard tokens and fee-on-transfer tokens

All non-standard/weird ERC-20 token and fee-on-transfer token findings are considered out of scope, unless they're explicitly listed as supported tokens in the scope/documentation. The only exceptions is USDT, which should be considered in-scope despite non-standard behavior.

Judges should immediately invalidate findings in this category that don't meet the above criteria, and wardens are discouraged from submitting them.

Rather than treat EIP-20 as an authoritative document, we recognize that the commonly understood definition is the one stated here: <https://ethereum.org/en/developers/docs/standards/tokens/erc-20/>

## View functions

Findings relating to unused view functions within the protocol are considered Low risk (QA) at best.

## Fault in out-of-scope library vs. incorrect implementation

When an in-scope contract composes/inherits from an OOS contract:

* If the root cause exists within the OOS contract itself, the finding is to be treated as OOS
* If the issue stems from incorrect implementation of the inheritance or improper calls to the OOS library by the in-scope contract, the finding is to be treated as in-scope

Issues arising from the in-scope contract's misuse of OOS functionality are considered valid findings. Exceptional scenarios are at the discretion of the judge.

## Conditional on user mistake

Findings that require the user to be careless or enter the wrong information into a contract call are [QA](https://github.com/code-423n4/docs/blob/main/competitions/submission-guidelines/README.md#qa-reports-low-governance) at best, and may be judged invalid.

Non-privileged users are expected to preview their transactions to protect against input mistakes. Anyone using modern tooling will have previews built into their toolset.

Phishing attacks, and improper caution on using a protocol, fall under this rule.

## Speculation on future code

Any issue that is not exploitable within the scope of the contest is considered to be speculating on future code. Any such speculation only has the potential to be valid if the root cause is demonstrated to be in the contest scope. Wardens may make an argument on why a future code change that would make the bug manifest is reasonably likely. Based on likelihood considerations, the Judge may assign a severity rating in any way they see fit.

If the exploitability relies on a particular 3rd party integration, the likelihood must factor in a competent integrator who has done due diligence.

## Event-related impacts

A submission whose consequence is faulty emission of event(s) is assessed in line with its broader-level impact:

* For events which are used for additional on-chain processes such as bridging, inclusion proofs, etc., the submission is assessed based on impacted functionality.
* Findings that cause non-compliance with EIPs are assessed based on the impact.
* Failure to demonstrate the broader level impacts above will cap the severity to Low.
* For clarification, bugs leading to readability or accessibility of data, or issues of display in front-ends, are capped to Low.

## Protocol does not support CryptoPunks

This is considered informational (refactoring) and therefore wardens are discouraged from submitting it. It cannot be argued as a vulnerability.

## Approve race condition

Notes from the Fall 2023 Supreme Court decisions:

* We have long rejected the finding as anything above informational
* OZ has deprecated `increaseAllowance` and `decreaseAllowance`
* We officially confirm:
  * Approve and safeApprove front-run is NOT a valid vulnerability
  * Approve and safeApprove are NOT deprecated
  * `increaseAllowance` and `decreaseAllowance` ARE deprecated, although usage of those functions is not regarded as a finding.


Source: https://docs.code4rena.com/competitions/judging-criteria.md (fetched 2026-12-11, sha256 of the download 334c5d9a2a35d3e6dca393b796e3abc85fcdc2fb13ade69ee914da43036e83c8)

# Judging criteria

C4 strives to ensure a deliberate and transparent process for reviewing and judging submissions.

C4's judging and awarding system has three primary goals:

* Rewarding Wardens for finding unique vulnerabilities
* Hardening C4 audits to Sybil attacks
* Encouraging coordination by incentivizing Wardens to form teams.

## Submission review process

See ["How competitive audits work"](https://docs.code4rena.com/competitions.md#how-competitive-audits-work).

## Understanding judge evaluations

While input from Sponsors is carefully considered, Judges determine validity and severity of issues, as well as whether/how issues are considered duplicates.

During the judging phase, judges make the following assessments:

* [Validity](#validity)
* [Quality](#quality)
* [Full/partial credit](#standards-for-full-partial-credit-duplicates)
* [Severity](#severity-risk)
* Selection of [primary submission](https://docs.code4rena.com/awarding.md#bonus-for-best-selected-for-report) within duplicate sets ("findings")

A submission must be judged as both valid *and* sufficient quality to be eligible for awards.

## Validity

Judges assess each submissions' validity as `valid`, `invalid`, or `out of scope`.

Validity is evaluated according to the following guidelines:

* [Burden of proof](https://docs.code4rena.com/competitions/submission-guidelines.md#burden-of-proof)
* [Good citizenship](https://docs.code4rena.com/competitions/submission-guidelines.md#good-citizenship-is-a-requirement-for-compensation)
* Scope

### Scope

Each audit may include code that is explicitly in scope and out of scope, and specific issues which also may be identified as out of scope.

Wardens who adhere to the audit guidelines and submit valid medium/high severity vulnerabilities which are not explicitly excluded from scope will earn a guaranteed payment.

Wardens *may* elect to argue to bring things into scope—either by making the case that an issue poses a more urgent threat than identified or by submitting a medium or high severity vulnerability in code which is out of scope. However, it is up to judges' absolute discretion whether to include these findings and award them, and these issues should include a clear argument as to why the items merit being brought into scope.

In the interest of everyone's time, **QA reports should not include findings relating to any code or known issues which are identified as out of scope.**

## Severity (Risk)

See [Severity Categorization](https://docs.code4rena.com/competitions/severity-categorization.md).

## Quality

Judges assess each submissions' validity as `sufficient`, `insufficient`, or `low quality/spam`.

Any submissions deemed insufficient or low quality are ineligible for awards, and count against wardens' [signal](https://docs.code4rena.com/roles/signal.md) scores.

The bar for sufficient quality submissions is that they are roughly at a level that could be found in a draft report by a professional auditor: specifically on the merits of technical substance, with writing quality considered only where it interferes with comprehension of the technical message.

It is possible for a submission to be *technically* valid and still insufficient. An insufficient quality submission may meet any of these criteria:

* incorrect
* low/incomplete effort
* clearly overinflated severity
* proof of concept does not pass the burden of proof test
* approach is disrespectful of sponsors’ and judges’ time in some way

Any submissions that appear to be direct copies of other reports in the current audit will be collectively deemed insufficient.

Submissions are also judged based on grammar, conciseness, and formatting.

## What constitutes a "valid and sufficient quality" report?

Judges' evaluation of an audit submission is not only based on whether it is true or not. A submission may be factually true (the most literal interpretation of "valid"), but if it does not add value or if it is not presented in such a way that adds value to a sponsor, it may be deemed `invalid` and/or `insufficient quality` by a judge.

Code4rena runs audit competitions, not gotcha-hunts. This means that wardens are providing a service to sponsors and the product of those services should meet what judges feel is a minimum standard in order to be deemed of value.

Auditing is serious, disciplined work that should provide high value consultative expertise to the people paying for the work.

In that light, judges are right to have high standards. It is also true that standards within a specific contest will always be informed by the overall quality of a contest’s submissions, and that the standard in a judge’s mind is always going to be evolving based on the aggregate quality of submissions that judge has been exposed to and the decisions other judges have made.

The correct assessment when this happens is not that a judge is being inconsistent, it is that they have objectively observed that the quality of competition has increased, and that observation shapes their view of the whole set of submissions; they are consistent in valuing submissions in the context of each other, which is a central way that performance in a competition is measured.

It is within the judge’s discretion to invalidate all of a warden’s findings in a particular contest in the case of repeated low-quality submissions, or for any other breach of the ["Good citizenship" requirements](https://docs.code4rena.com/competitions/submission-guidelines.md#good-citizenship-is-a-requirement-for-compensation).

## Duplicate submissions

Should multiple submissions describing the same vulnerability be submitted, Judges have the discretion to place these submissions into the same finding (duplicate group), in which case, the award will be shared among those who submitted. Note that multiple submissions from the same warden (or warden team) are treated as one by the awarding algorithm, and do not split the award into smaller pieces.

### Similar exploits under a single issue

Findings are duplicates if they share the same root cause.

More specifically, if fixing the Root Cause (in a reasonable manner) would cause the finding to no longer be exploitable, then the findings are duplicates.

Given the above, when similar exploits would demonstrate different impacts, the highest, most irreversible would be the one used for scoring the finding. Duplicates of the finding will be graded based on the achieved impact relative to the submission selected for inclusion in the report.

### Standards for full/partial credit duplicates

The requisites of a full mark submission are:

* Identification and demonstration of the root cause
* Identification and demonstration of the maximum achievable impact of the root cause

For a demonstration to be satisfactory, it can take the form of:

1. A step-by-step explanation from root cause to impact, with either attached code snippets or a coded PoC.
2. At the judge’s discretion, a high-standard issue can be accepted with less detail provided.

A lack of identification of the root cause is grounds for partial scoring, downgrading, or invalidating the issue.

A lack of identification of maximal impact is grounds for partial scoring or downgrading of the issue.

Additional factors that can be taken into account for partial scoring include:

* Quality of the submission in the form of writing or presentation quality
* Lack or incorrectness of the remediation steps

## Findings published in prior audit reports

Findings from previous audit reports listed in the audit repo `README` should generally be considered as known issues and therefore out of scope, especially if they were evaluated as acknowledged/wontfix by the sponsor.

* If the finding was confirmed, and can be reasonably expected to have been mitigated prior to the sponsor's Code4rena audit, then the judge may assess it as a valid finding since the vulnerability has persisted.
* If the submission demonstrates a substantively distinct or higher-severity attack path, the judge may deem it to be valid.

Judges should use their discretion to assess whether the submission a) provides value to the customer, and/or b) would be irresponsible to exclude from the Code4rena audit report.

## QA reports (Low risk and Governance/Centralization risk)

Low risk and Governance/Centralization risk findings must be submitted as a *single* QA report per warden.

{% hint style="warning" %}
Note: Only one QA report per warden is possible for each audit. Prepare and compile all Low and Governance findings into that single report before submitting. Editing is *only* supported via the 2-hour window immediately after submission.
{% endhint %}

QA reports should include:

* all low severity findings; and
* all governance/centralization risk findings.

Each QA report is assessed based on report quality and thoroughness as compared with other reports, with awards distributed on a curve. Grades are assigned as follows:

* Grade A: high quality report
* Grade B: satisfactory report
* Grade C: unsatisfactory report

Only the top 3 QA reports are awarded; see [Ranks for QA reports](https://docs.code4rena.com/awarding.md#ranks-for-qa-reports) for more details.

Judges have discretion to assign a lower grade to wardens overstating the severity of QA issues (submitting low/informational issues as med/high in order to angle for higher payouts).

## Post-judging QA (PJQA)

After preliminary judging is complete, there is a 48-hour period during which the sponsor team and certified wardens can raise questions or concerns for the judge's review.

The post-judging QA process helps to:

* identify overlooked duplicates
* provide consistent implementation of Code4rena's judging guidelines; and
* ensure that every C4 audit's submissions have been reviewed with a fine-toothed comb.

{% hint style="success" %}
Before participating in PJQA, please review the rules and logistics in [Post-judging QA](https://docs.code4rena.com/competitions/judging-criteria/post-judging-qa-pjqa.md).
{% endhint %}

Note: PJQA is the formal and documented mechanism for wardens to seek clarification or dispute judge assessments. Contacting judges directly (outside PJQA) is not permitted.

## If you disagree with a judge's decision

If you disagree with a decision, and the Post-Judging QA phase has closed, there's nothing further that can be done or changed; the judge's decisions are final. Wardens should make their best effort to provide all relevant evidence and context during the PJQA comment window.

However, if the concern regarding judging is focused on a matter of inconsistency or process or lack of clarity in the rules, you are encouraged to share your suggestions for future improvements to C4 processes in the [#suggestion-box channel in the Code4rena Discord server](https://discord.com/channels/810916927919620096/824698635815223316), as follows:

1. First, search Discord to see if the type of issue you have experienced has already been raised for discussion. If so, add a purely fact-based comment with additional information and another point of evidence of it being a challenge.
2. See if any of the suggestions described there would be useful to improving the case you have in mind. If so, feel free to add your thoughts in support.
3. If a relevant type of issue is not already addressed there which doesn't represent the concern you have, you can feel free to open a new discussion.

