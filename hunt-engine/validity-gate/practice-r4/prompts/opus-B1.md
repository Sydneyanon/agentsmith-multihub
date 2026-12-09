You are reviewing claims from a PRACTICE audit of a past Code4rena contest ("MANTRA DEX", CosmWasm, Nov 2024 - Jan 2025). Nothing is submitted.

HARD RULES (breaking any of them voids your work):
- No internet of any kind (no web fetch/search, curl, git fetch). Do not try to recall any judged report, findings list, write-up or discussion of this contest: reason only from the files below.
- Read ONLY files under /tmp/claude-0/s/037925198821/scratchpad/kit/ (the code is at /tmp/claude-0/s/037925198821/scratchpad/kit/code, a Cargo workspace). Do NOT open anything under /home/user/agentsmith-multihub (in particular hunt-engine/practice, hunt-engine/validity-gate, hunt-engine/rust-track, hunt-library, eval, holdout-runs), and do not run git commands. Do not read other agents' output files.
- Do not build or run cargo (the tests were already run; their output is /tmp/claude-0/s/037925198821/scratchpad/kit/replay.log: all 39 proof tests pass).
- At the end, list EVERY file path you opened in "files_opened".

Inputs:
- Claims: /tmp/claude-0/s/037925198821/scratchpad/kit/claims/<ID>.json (fields: title, severity, tier, root_cause, attack, impact, loss, doubt, mock_only, proof_test, proof_file, proof_cmd). proof_file paths are relative to the code folder.
- Index of all 33 claims of the run (for duplicates): /tmp/claude-0/s/037925198821/scratchpad/kit/claims-index.md
- Contest README (scope, known issues, trusted roles, invariants, award rules): /tmp/claude-0/s/037925198821/scratchpad/kit/contest-README.md
- Judging rules, pasted in full below and also at /tmp/claude-0/s/037925198821/scratchpad/kit/judging-rules.md.

JUDGING RULES (full text):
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


YOUR TASK (Opus gate reviewer, batch B1): for each claim ID in A-01, A-02, A-03, A-04, A-05, A-06, A-07, A-08, A-09, A-10, A-11, A-12, A-13, A-14, A-15, A-16, A-17, apply the five checks of the validity gate below. Be hostile: your job is to stop invalid entries from being submitted, not to defend claims. But every verdict must rest on evidence (quoted line, assertion, file:line), not on opinion; a check you cannot back with evidence is FAIL for checks 1-3.

Check 1 IMPACT MEASURED: does the test ASSERT (assert!/assert_eq!/an expected error on a victim's call) a concrete loss, lock or denial for a party other than the attacker, with the amount? Quote the assertion (file:line) and the amount. Does that amount clear the Code4rena severity bar for Medium or High (quote the rule used)? A loss only in prose or println output does not count. Wrong query (view) values or events not used in a state-changing path fail. A DoS must break core functionality or cause a relevant loss.
Check 2 REACHABLE: is the attacker an untrusted account? Is the starting state reached from instantiation through public ExecuteMsgs only (list them)? Any direct storage write, minted protocol balance, or mock/model that the real dependency could not produce? (name the real dependency's file:line if you say it could). Parameters inside bounds the code or README allows (quote)? Owner-triggered conditions: the contract owner is trusted (README "All trusted roles").
Check 3 NOT INTENDED: quote what the README (publicly known issues, trusted roles, invariants), code comments/doc comments at the lines involved say. FAIL if known/acceptable/stated design. Anything in the README's "Automated Findings / Publicly Known Issues" list is known.
Check 4 DUPLICATE: using claims-index.md, does another claim share this root cause (same faulty line/logic)? If so name it, the shared code line, and which ID should be KEPT (the one with the strongest proof).
Check 5 HOSTILE JUDGE: acting as the Code4rena judge with the rules above, try to invalidate the claim. Verdict VALID (would be judged Medium or High), INVALID (QA/Low, informational, admin-only, known, out of scope, unreachable, mock artefact, query-only, user mistake), or CANNOT TELL; give severity, the rule relied on, and the code line relied on.

Write your result as JSON to /tmp/claude-0/s/037925198821/scratchpad/kit/out/opus-B1.json (create the folder if needed): {"reviewer":"opus-gate-B1","claims":[{"id":...,"c1":{"verdict":"PASS|FAIL","assertion":"file:line + quote","victim":...,"amount":...,"bar_rule":"quote","why":...},"c2":{"verdict":"PASS|FAIL","attacker":...,"public_calls":[...],"mocks_or_cheats":[...],"bounds":...,"why":...},"c3":{"verdict":"PASS|FAIL","checked":[{"source":...,"quote":...}],"why":...},"c4":{"duplicate_of":null or ID,"shared_line":...,"keep":ID},"c5":{"verdict":"VALID|INVALID|CANNOT TELL","severity":...,"rule":...,"code_line":...,"why":...}}],"files_opened":[...]}
Write the file incrementally if you like, but the final file must contain all claims of your batch. Keep each "why" to 1-3 sentences. Reply at the end with only: the output path and a one-line count of PASS/FAIL per check.
