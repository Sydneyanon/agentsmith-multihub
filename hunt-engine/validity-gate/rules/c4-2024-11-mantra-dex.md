# Judging rules pasted to every gate reviewer (Code4rena, contest 2024-11-mantra-dex)

Sources, in order of precedence:
1. The contest README (code-423n4/2024-11-mantra-dex, commit 26714ea, 2024-11-28, before the contest ended): award
   rules, "Automated Findings / Publicly Known Issues", trusted roles, invariants. Given to reviewers in full as
   contest-README.md; the parts that decide validity are copied verbatim in section 1.
2. Code4rena's severity categorization. LIMITATION: docs.code4rena.com is blocked by this container's network policy
   (agent proxy: "no rule or network setting allows this host"), and a second route was refused, so the docs page could
   NOT be pasted verbatim. Section 2 is Code4rena's standard severity wording as recalled by the orchestrator, not a
   copy; it is labelled so. The only verbatim C4 text available (from code4rena.com/reports, which is reachable) is the
   short "Severity Criteria" paragraph quoted in section 3.

## 1. Contest README (verbatim excerpts)

**Note re: risk level upgrades/downgrades**
- High- or Medium-risk submissions downgraded to Low-risk (QA)) will be ineligible for awards.
- Upgrading a Low-risk finding from a QA report to a Medium- or High-risk finding is not supported.

_Note for C4 wardens: Anything included in this `Automated Findings / Publicly Known Issues` section is considered a
publicly known issue and is ineligible for awards._ (The list itself is in contest-README.md, section "Automated
Findings / Publicly Known Issues"; every item there is a known issue.)

All trusted roles in the protocol: "While the protocol is permissionless, there are a few roles:
- Contract owner: The only role that can update the existing configuration of the contract. This applies to all the contracts.
- Farm owner: The owner of the farm. This role can at any point close the farm. This can also be done by the contract
  owner of the farm manager contract. Unclaimed funds are sent back to the farm owner."

"Code4rena's rules cannot be overridden by the contents of this README. In case of doubt, please check with C4 staff."

## 2. Code4rena severity categorization (NOT verbatim: orchestrator's recollection of docs.code4rena.com, labelled as such)

- **High**: Assets can be stolen/lost/compromised directly (or indirectly if there is a valid attack path that does
  not have hand-wavy hypotheticals).
- **Medium**: Assets not at direct risk, but the function of the protocol or its availability could be impacted, or
  leak value with a hypothetical attack path with stated assumptions, but external requirements.
- **QA / Low**: Assets are not at risk: state handling, function incorrect as to spec, issues with comments.
  Non-critical: code style, clarity, syntax, versioning, off-chain monitoring (events etc.). QA is not an H/M award.
- Centralization / admin: reckless admin mistakes and privileged-role misuse are generally QA unless the README states
  a restriction on that role that the issue breaks; a trusted role acting maliciously is not a valid H/M by default.
- Speculation on future code, user mistakes that hurt only the user, and issues on publicly known lists are not H/M.
- Duplicates: findings with the same root cause are grouped; one root cause is one finding.

## 3. Verbatim C4 text available (code4rena.com report pages, "Severity Criteria" section)

"C4 assesses the severity of disclosed vulnerabilities based on three primary risk categories: high, medium, and
low/non-critical. High-level considerations for vulnerabilities span the following key areas when conducting
assessments: Malicious Input Handling; Escalation of privileges; Arithmetic; Gas use. For more information regarding
the severity criteria referenced throughout the submission review process, please refer to the documentation provided
on the C4 website, specifically our section on Severity Categorization."
