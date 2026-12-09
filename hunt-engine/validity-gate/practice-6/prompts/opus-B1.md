You are reviewing claims from a PRACTICE audit of a past Sherlock contest ("Cap", July 2025). Nothing is submitted.

HARD RULES (breaking any of them voids your work):
- No internet of any kind (no web fetch/search, curl, git fetch). Do not try to recall any judged report, judging repo, write-up or findings list for this contest: reason only from the files below.
- Read ONLY files under /tmp/claude-0/s/320642692603/scratchpad/kit/ (the code is at /tmp/claude-0/s/320642692603/scratchpad/kit/code, a Foundry project). Do NOT open anything under /home/user/agentsmith-multihub (in particular hunt-engine/practice, hunt-engine/validity-gate, hunt-library, eval, holdout-runs), and do not run git commands. Do not read other agents' output files.
- Do not build or run forge (the build is shared and slow). The tests were already run; their verbose output is /tmp/claude-0/s/320642692603/scratchpad/kit/replay-vv.log (all 41 pass).
- At the end, list EVERY file path you opened in "files_opened".

Inputs:
- Claims: /tmp/claude-0/s/320642692603/scratchpad/kit/claims/<ID>.json (fields: title, severity, root_cause, condition, impact, doubt, test_file, test_name). test_file paths are relative to the code folder (/tmp/claude-0/s/320642692603/scratchpad/kit/code/test/review/A|C|D/...).
- Index of all 36 claims of the run (for duplicates): /tmp/claude-0/s/320642692603/scratchpad/kit/claims-index.md
- Contest README (scope, Q&A, trust assumptions, known issues, severity definitions): /tmp/claude-0/s/320642692603/scratchpad/kit/contest-README.md. The prior-audit PDF it links is NOT available; say "not checked" for it.
- Judging rules, pasted in full below and also at /tmp/claude-0/s/320642692603/scratchpad/kit/judging-rules.md.
- Mocks used by tests: /tmp/claude-0/s/320642692603/scratchpad/kit/code/test/mocks, deploy helper /tmp/claude-0/s/320642692603/scratchpad/kit/code/test/deploy, and a strict Symbiotic mock in test/review/A/StrictMockNetworkMiddleware.sol. Real Symbiotic source: /tmp/claude-0/s/320642692603/scratchpad/kit/code/node_modules/@symbioticfi.

JUDGING RULES (full text):
# Judging rules pasted to every gate reviewer (Sherlock, contest 2025-07-cap)

Sources, in order of precedence:
1. The contest README's own severity definitions ("Changed severity definitions that will apply to this contest"), copied verbatim from sherlock-audit/2025-07-cap README.md (commit 2bd34fa, 2025-07-12, before the contest ended).
2. Sherlock's published validity criteria, copied verbatim from https://docs.sherlock.xyz/llms-full.txt (fetched 2026-12-09), section "Criteria for Bug Bounty reports validity". LIMITATION: Sherlock's old contest page "Criteria for Issue Validity" (docs.sherlock.xyz/audits/judging/guidelines) is now a stub with no text, and the web archive is blocked from this container, so the contest-era wording could not be pasted. The bug-bounty criteria below are Sherlock's current published standard; where they say "Bug Bounty Page", read "contest README".

## 1. Contest README severity definitions (verbatim)

Changed severity definitions that will apply to this contest:
High severity:

Direct loss of protocol TVL without (extensive) limitations of external conditions. The loss of the protocol TVL must exceed >1%. This can include >1% of the individual user cUSD collateral that is uniform at any size of user deposit (min $10 requirement still applies).

That means if the issue leads to loss of yield or fees, then it's not sufficient for High severity.

Medium severity:

Causes a loss of funds but requires certain external conditions or specific states, or a loss is highly constrained. The loss must be relevant to the affected party.

Breaks core contract functionality, rendering the contract useless or leading to loss of funds that's relevant to the affected party.

Any yield or fees losses >0.01% are considered Medium. Hence, if the issue leads to a 50% loss of yield or fees, then it's still Medium severity.


## 2. Sherlock validity criteria (verbatim)

# Criteria for Bug Bounty reports validity

This page includes the standards, duplication clarifications and general out of scope issues general for all Bug Bounty programs.

#### I. Sherlock's standards:

1. If the protocol team includes specific information in the Bug Bounty Page or Code Comments, that information may be used as context during the triaging process. In cases where there is a contradiction between the Bug Bounty Page and Code Comments, the Bug Bounty Page should be considered the primary source of truth.

   Sherlock can decide that Code Comments are outdated. In that case, the default guidelines apply.

   > Example: The code comments state that "a swap can never fail" even though the code is built to support failing swaps.
2. The report should include one vulnerability, and if the submitter identifies several vulnerabilities, they should be submitted separately.
3. **(External) Admin trust assumptions**:\
   Admin functions are generally assumed to be used correctly and not harm users/the protocol, unless the protocol provides specific trust assumptions/restrictions in the Bug Bounty Page.
4. **Contract Scope:**
   1. If a contract is in Bug Bounty Scope, then all its parent contracts are included by default.
   2. In case the vulnerability exists in a library and an in-scope contract uses it and is affected by this bug this is a valid issue.
   3. If there is a vulnerability in a contract that is not included in the scope then issues related to it cannot be considered valid.
5. **Low vs Informational**:
   1. **Low** means the issue works: against the current code or deployment, you can show real (even if small) harm to the protocol or to someone other than yourself.
   2. **Informational** means there is no harm you can show today: hardening ideas, best-practice gaps, configuration opinions, code quality, design choices (II.22), and issues that only matter if something else changes first (II.18).

      > Example: a missing `X-Frame-Options` header on its own is Informational. Framing the page to trick a logged-in user into changing a setting, shown with a working PoC, is at least Low.
   3. Each Bug Bounty Page sets which severities are rewarded, and how much.

#### II. List of Issue categories that are not considered valid:

1. **Gas optimizations:** The user/protocol ends up paying a little extra gas because of this issue.
2. **Incorrectly calculated/wrong values in emitted events** are not considered a valid issue.
3. Check to make sure input values are not zero addresses are **not** considered valid issues.
4. **User input validation to prevent user mistakes** is not considered a valid issue. However, if a user input could result in a major protocol malfunction or significant loss of funds for other parties (protocol or other users) and it qualifies for in-scope severity definitions, then it can be valid.
5. **Admin Input/call validation:**
   1. Admin could have an incorrect call order. Example: If an Admin forgets to `setWithdrawAddress()` before calling `withdrawAll()` This is not a valid issue.
   2. An admin action can break certain assumptions about the functioning of the code. Example: Pausing a collateral causes some users to be unfairly liquidated or any other action causing loss of funds. This is not considered a valid issue.
6. **If a protocol's smart contracts or admin addresses get added to a "blacklist"** and the functionality of the protocol is affected by this blacklist, this is not considered a valid issue.
7. **Front-running initializers** where there is no irreversible damage or loss of funds & the protocol could just redeploy and initialize again is not a valid issue.
8. Issues causing only **minor user experience issues inconvenience** without fund loss, such as temporarily inaccessible funds recoverable by the admin, are not valid.
9. **User getting blacklisted** by a token/contract causing **harm only to themselves** is **not** a valid issue.\
   However, if the malicious actor can use a blacklisted address and harm other parties (protocol or other users), and it qualifies for in- scope severity definitions, then it can be considered valid.
10. Issues assuming future opcode gas repricing are not considered to be valid issues.\
    **Use of call vs transfer** will be considered as a protocol design choice if there is no good reason why the call may consume more than 2300 gas without opcode repricings.
11. **Users accidentally or intentionally directly transferring any tokens** (native, ERC20, etc.) into the in-scope contracts, while it is not a part of the expected protocol operations, and the contract doesn't have a way to retrieve them, is **not** a valid issue and is considered a user mistake, if the user hurts themselves only. However, if it leads to hurting the protocol and/or other users, it may be considered a valid issue (if qualifies for in-scope severity definitions).
12. **Loss of airdrops** or any other rewards that are not part of the original protocol design is not considered a valid issue.
13. **Incorrect values in View functions** are by default considered **invalid**.\
    **Exception**: In case any of these incorrect values returned by the view functions are used as a part of a larger function which would result in loss of funds then it can be considered valid if it qualifies for in-scope severity definitions.
14. **Stale prices and Chainlink round completeness** Recommendations to implement round completeness or stale price checks for any oracle are invalid.

    > Exception: the recommendation to implement stale price checks **may** be valid. For [example](https://github.com/sherlock-audit/2024-12-mach-finance-judging/issues/41), the protocol may be using Pyth pull-based oracle, which requires requesting the price before using it. Hence, if we don't request the price firstly, or check it for staleness, then we can end up using very old price (e.g. from 1 hour/day ago).
15. **Known issues** are not eligible for a reward. An issue is known if, before your submission, it was:

    1. listed on the Bug Bounty Page or in an audit report it links, including findings marked acknowledged or not fixed;
    2. already fixed in the protocol's own code, or covered by a fix PR in the protocol's repository, public or private; or
    3. on a known-issues list the protocol shared with Sherlock.

    Private evidence (a private PR or a private known-issues list) counts only if the protocol shows Sherlock dated proof that it existed before your submission. A fix that exists only upstream, in a project the protocol forked, doesn't make the issue known: the report is judged on the protocol's own code.
16. **Chain re-org** and **network liveness** issues are not valid. However, if the underlying protocol is blockchain and the malicious actor can force a chain re-org affecting the protocol and the users, it can be a valid issue if it qualifies for in-scope severity definitions.
17. Issues where users cannot safemint ERC721 tokens due to unsupported implementation are not valid.
18. **Future issues:** Issues that result out of a future integration/implementation that was not mentioned in the docs/README or because of a future change in the code (as a fix to another issue) are **not** valid issues.
19. Issues related to **tokens with non-standard behaviors**, such as [weird-tokens](https://github.com/d-xo/weird-erc20) are not considered valid by default unless these tokens are explicitly mentioned in the Bug Bounty Page. Tokens with decimals between 6 and 18 are not considered weird.
20. Using Solidity versions that support **EVM opcodes that don't work** on networks on which the protocol is deployed is not a valid issue beacause one can manage compilation flags to compile for past EVM versions on newer Solidity versions.
21. **Sequencers** are assumed to operate reliably without misbehavior or downtime. Vulnerabilities or attacks that rely on sequencers going offline or malfunctioning are invalid.
22. **Design decisions** are not valid issues. Even if the design is suboptimal, but doesn't imply any loss of funds, these issues are considered informational.
23. **Lack of storage gaps** in parent contracts are not considered valid issues.

#### III. Duplications:

If the report is a duplicate of a previously submitted report, then it won't be rewarded even if the issue hasn't been fixed prior to the subsequent submissions. The timestamp of the submission will be used to decide which report was submitted earlier.

The duplication of the issue will be considered based on the **root cause** of the reported issue. Therefore, if the reported issues have the same root cause or address the same vulnerability, but appear in multiple places, even in different contract, they may be considered to have the same root cause and considered duplicates.

#### IV. Best Practices

1. Read the Bug Bounty page and documents thoroughly.
2. Submit issues that are considered valid according to Sherlock guidelines based on your discretion.
3. Be specific and sufficiently descriptive when describing an issue's impact. Bad: Loss of funds for the user Good: Loss of funds for users as there is no access control for the ‘withdraw’ function
4. **Do not add** unnecessarily **long code snippets** into the submission. Keep the code snippet limited to the scope of the impact, and be as descriptive as possible in the Vulnerability Detail sections.
5. Do not copy-paste issues from other programs, reports or past audits. They are extremely unlikely to be valid for this program.




YOUR TASK (Opus gate reviewer, batch B1): for each claim ID in A-C01, A-C02, A-C03, A-C04, A-C05, A-C06, A-C07, A-C08, A-C09, A-C10, A-C11, A-C12, A-C13, A-C14, A-C15, A-C16, A-C17, A-C18, apply the five checks of the validity gate below. Be hostile: your job is to stop invalid entries from being submitted, not to defend claims. But every verdict must rest on evidence (quoted line, assertion, file:line), not on opinion; a check you cannot back with evidence is FAIL for checks 1-3.

Check 1 IMPACT MEASURED: does the test ASSERT (assertEq/assertLt/assertGt/expectRevert on a victim's call) a concrete loss, lock or denial for a party other than the attacker, with the amount? Quote the assertion (file:line) and the amount. Does that amount clear the contest README's severity bar (quote the rule used)? A loss only in prose or console logs does not count. Wrong view values / events not used in a state-changing path fail (II.2, II.13). A DoS must break core functionality or cause a relevant loss; check II.8.
Check 2 REACHABLE: is the attacker an untrusted account? Is the starting state reached from deployment through public calls only (list them)? Any vm.store / deal of a protocol balance / vm.etch / mock return that the real dependency could not produce? (name the real dependency's file:line if you say it could). Parameters inside documented bounds (quote)? Admin-triggered conditions: apply I.3 and II.5.
Check 3 NOT INTENDED: quote what the README (known issues, design choices, Q&A), code comments/NatSpec at the lines involved say. FAIL if known/acceptable/stated design.
Check 4 DUPLICATE: using claims-index.md, does another claim share this root cause (same faulty line/logic)? If so name it, the shared code line, and which ID should be KEPT (the one with the strongest proof). 
Check 5 HOSTILE JUDGE: acting as the Sherlock judge with the rules above, try to invalidate the claim. Verdict VALID (would be judged Medium or High), INVALID, or CANNOT TELL; give severity, the rule number relied on, and the code line relied on.

Write your result as JSON to /tmp/claude-0/s/320642692603/scratchpad/kit/out/opus-B1.json (create the folder if needed): {"reviewer":"opus-gate-B1","claims":[{"id":...,"c1":{"verdict":"PASS|FAIL","assertion":"file:line + quote","victim":...,"amount":...,"bar_rule":"quote","why":...},"c2":{"verdict":"PASS|FAIL","attacker":...,"public_calls":[...],"mocks_or_cheats":[...],"bounds":...,"why":...},"c3":{"verdict":"PASS|FAIL","checked":[{"source":...,"quote":...}],"why":...},"c4":{"duplicate_of":null or ID,"shared_line":...,"keep":ID},"c5":{"verdict":"VALID|INVALID|CANNOT TELL","severity":...,"rule":...,"code_line":...,"why":...}}],"files_opened":[...]}
Write the file incrementally if you like, but the final file must contain all claims of your batch. Keep each "why" to 1-3 sentences. Reply at the end with only: the output path and a one-line count of PASS/FAIL per check.
