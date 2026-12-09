You are reviewing claims from a PRACTICE audit of a past Code4rena contest ("Monetrix", April-May 2026). Nothing is submitted.

HARD RULES (breaking any of them voids your work):
- No internet of any kind (no web fetch/search, curl, git fetch). Do not try to recall any judged report, findings repository, write-up or findings list for this contest: reason only from the files below.
- Read ONLY files under /tmp/claude-0/s/678250274637/scratchpad/kit/ (the code is at /tmp/claude-0/s/678250274637/scratchpad/kit/code, a Foundry project). Do NOT open anything under /home/user/agentsmith-multihub, and do not run git commands. Do not read other agents' output files (anything in /tmp/claude-0/s/678250274637/scratchpad/kit/out other than your own).
- Do not build or run forge. The tests were already run by the orchestrator; their verbose output is /tmp/claude-0/s/678250274637/scratchpad/kit/replay-vv.log (all pass).
- At the end, list EVERY file path you opened in "files_opened".

Inputs:
- Claims: /tmp/claude-0/s/678250274637/scratchpad/kit/claims/<ID>.json (fields: title, tier, severity, root_cause, condition, impact, doubt, mock_only, test_file, test_name, extra_tests). test_file paths are relative to /tmp/claude-0/s/678250274637/scratchpad/kit/code.
- Index of all claims of the run (for duplicates): /tmp/claude-0/s/678250274637/scratchpad/kit/claims-index.md
- Contest README (scope, areas of concern, invariants, trusted roles, publicly known issues): /tmp/claude-0/s/678250274637/scratchpad/kit/contest-README.md. The V12 findings list it links is NOT available; say "not checked" for it.
- Judging rules, pasted in full below and also at /tmp/claude-0/s/678250274637/scratchpad/kit/judging-rules.md. Note its stated limitation: the Code4rena definitions are written from memory, the README parts are verbatim.
- Test helpers: /tmp/claude-0/s/678250274637/scratchpad/kit/code/test (c4 template, simulator base, mocks, review/A|C|D tests). Real HyperCore simulator source: /tmp/claude-0/s/678250274637/scratchpad/kit/code/lib/hyper-evm-lib.

JUDGING RULES (full text):
# Judging rules pasted to every gate reviewer (Code4rena, contest 2026-04-monetrix)

Sources, in order of precedence:
1. The contest README (code-423n4/2026-04-monetrix, commit 3d94be1, 2026-04-24), copied VERBATIM below: awards, downgrade rules,
   V12 findings, publicly known issues, trusted roles.
2. Code4rena's severity categorization and judging criteria. LIMITATION: docs.code4rena.com is blocked from this container
   (proxy 403, DNS failure from the fetch tool) and Code4rena's docs repository is not public, so the text below is
   written FROM MEMORY of Code4rena's long-standing published definitions, not fetched. It is marked as such. The V12 findings
   list (v12.sh/runs/2147/public), which the README makes ineligible, is also unreachable: "not checked".

## 1. Contest README (verbatim)

### ❗ Important notes for wardens

1. A coded, runnable PoC is required for all High/Medium submissions to this audit.
   - This repo includes a PoC template at [`test/c4/C4Submission.t.sol`](https://github.com/code-423n4/2026-04-monetrix/blob/main/test/c4/C4Submission.t.sol).
   - Edit that file in place and write your exploit inside the body of `test_submissionValidity`. Do **not** copy it to a new file.
   - Submissions will be marked as Insufficient if the PoC is not runnable and working with the provided test suite.
   - Exception: PoC is optional (though recommended) for wardens with signal ≥ 0.4.
2. Judging phase risk adjustments (upgrades/downgrades):
   - High- or Medium-risk submissions downgraded by the judge to Low-risk (QA) will be ineligible for awards.
   - Upgrading a Low-risk finding from a QA report to a Medium- or High-risk finding is not supported.
   - Wardens are encouraged to select the appropriate risk level carefully during the submission phase.

## V12 findings

[V12](https://v12.zellic.io/) is [Zellic](https://zellic.io)'s in-house AI auditing tool. It is the only autonomous auditor that [reliably finds Highs and Criticals](https://www.zellic.io/blog/introducing-v12/). All issues found by V12 will be judged as out of scope and ineligible for awards.

V12 findings can be viewed [here](https://v12.sh/runs/2147/public).

## Publicly known issues

_Anything included in this section is considered a publicly known issue and is therefore ineligible for awards._

- **Operator is a trusted hot-wallet role, not a trust-minimized actor.** Operator has immediate-effect authority over the hedge, bridge, yield, BLP and HLP pipelines. Risks arising purely from Operator compromise or inaction — e.g. refusing to call `fundRedemptions`, submitting invalid params to `withdrawFromBlp`, or manually toggling `setHlpDepositEnabled` — are mitigated off-chain via monitoring and a multi-Operator key policy, not by contract-level guards.
- **A single UPGRADER role can replace all 9 proxy implementations (including the ACL itself).** Governor / `DEFAULT_ADMIN_ROLE` sits behind a 24h timelock; UPGRADER sits behind 48h. Role-splitting across the proxy set is a roadmap item, not a v1 requirement.
- The contract parameters are not yet final and may be adjusted prior to deployment.

## Trusted roles in the protocol

| Role             | Description                                                                                                                                                                                                                                                                                                                                                                       | Granted To                        |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------- |
| DEFAULT_ADMIN    | Grants / revokes all roles; authorizes ACL upgrade. Sits behind a 48h timelock.                                                                                                                                                                                                                                                                                                   | Multisig (48h timelock)           |
| UPGRADER         | Authorizes UUPS upgrade of all 9 proxies (Vault, USDM, sUSDM, Config, Accountant, RedeemEscrow, YieldEscrow, InsuranceFund, ACL). Sits behind a 48h timelock.                                                                                                                                                                                                                     | Multisig (48h timelock)           |
| GOVERNOR         | All Config / Accountant / Vault setters; `InsuranceFund.withdraw`; Vault emergency paths (`emergencyRawAction`, `emergencyBridgePrincipalFromL1` — intentionally bypass both pause flags). Sits behind a 24h timelock.                                                                                                                                                            | Multisig (24h timelock)           |
| OPERATOR         | Bridge, hedge, HLP, BLP, yield pipeline (`settle` / `distributeYield`), `fundRedemptions`, `reclaimFromRedeemEscrow`. Code-bounded: Operator can only move funds among Vault ↔ L1 own account / Vault ↔ Escrows / sUSDM / InsuranceFund / Foundation. All destination addresses are pre-set by Governor. Operator **cannot** route funds to an external EOA or arbitrary address. | Hot wallet (instant, no timelock) |
| GUARDIAN         | Two independent pause switches: `pause` freezes user flows + mixed paths (`deposit` / `redeem` / `keeperBridge` / `settle` / `distributeYield`); `pauseOperator` freezes all Operator paths. No fund authority.                                                                                                                                                                   | Hot wallet (instant, no timelock) |
| Vault (contract) | Via `onlyVault`: `USDM.mint/burn`, `sUSDM.injectYield`, Escrow fund movements, `Accountant.settleDailyPnL / notifyVaultSupply`.                                                                                                                                                                                                                                                   | Vault contract (msg.sender)       |

**Trust tiers.** DEFAULT_ADMIN / UPGRADER / GOVERNOR are held by the same multisig in production, wrapped behind different timelocks. OPERATOR is the largest instant-trust surface in v1; mitigation via off-chain monitoring, multi-Operator redundancy, and Guardian dual-pause. GUARDIAN has pause authority only, no fund access. There are no in-contract roles (no MINTER / KEEPER etc.) — all consolidated into direct `onlyVault` checks.

## 2. Code4rena severity categorization (FROM MEMORY, not fetched)

- **High (3)**: Assets can be stolen/lost/compromised directly (or indirectly if there is a valid attack path that does not have hand-wavy hypotheticals).
- **Medium (2)**: Assets not at direct risk, but the function of the protocol or its availability could be impacted, or leak value with a hypothetical attack path with stated assumptions, but external requirements.
- **QA / Low (1)**: Assets are not at risk: state handling, function incorrect as to spec, issues with comments. (Low findings submitted as H/M are downgraded to QA; in this contest a downgraded H/M is ineligible for awards, see the README above.)
- Governance / centralization risks (admin privileges) are reported in QA; an issue that requires a trusted role to act maliciously or wrongly is generally invalid or QA unless the README says the role is untrusted in that respect.
- Loss of fees / yield, or a temporary denial of service: usually Medium if it is material and not trivially recoverable; otherwise QA.
- Speculation on future code, or issues that depend on a future integration not in scope, are invalid.
- Findings already listed as known (README "Publicly known issues", bot/V12 findings) are out of scope.
- Duplicates are grouped by root cause; the judge may give partial credit (25/50/75%) to duplicates with incomplete impact.
- This contest requires a coded, runnable PoC for every High/Medium submission (README note 1).

## 3. Awards (FROM MEMORY, not fetched)
HM pool $19,200 (README). Each High = 10 points, each Medium = 3 points, multiplied by 0.9^(n-1) and split equally among the
n finders of that issue; the pool is shared by points; the selected report gets a 30% bonus (ignored in our estimates).


YOUR TASK (fable-B1 gate reviewer): for each claim ID in A-C01, A-C02, A-C03, A-C04, A-C05, A-C06, A-C07, A-C08, A-C09, A-C10, A-C11, A-C12, A-C13, A-C14, A-C15, A-C16, A-C17, A-C18, A-C19, A-C20, apply the five checks of the validity gate below. Be hostile: your job is to stop invalid entries from being submitted, not to defend claims. But every verdict must rest on evidence (quoted line, assertion, file:line), not on opinion; a check you cannot back with evidence is FAIL for checks 1-3.

Check 1 IMPACT MEASURED: does the test ASSERT (assertEq/assertLt/assertGt/expectRevert on a victim's call) a concrete loss, lock or denial for a party other than the attacker, with the amount? Quote the assertion (file:line) and the amount. Does that amount clear the severity bar (quote the rule used)? A loss only in prose or console logs does not count. Wrong view values / events not used in a state-changing path fail. A DoS must break core functionality or cause a relevant loss.
Check 2 REACHABLE: is the attacker an untrusted account? Is the starting state reached from deployment through public calls only (list them)? Any vm.store / deal of a protocol balance / vm.etch / mock return that the real dependency could not produce? (name the real dependency's file:line if you say it could). Parameters inside documented bounds (quote)? Trusted-role conditions: apply the README's trusted roles and known issues.
Check 3 NOT INTENDED: quote what the README (known issues, invariants, trusted roles, areas of concern), code comments/NatSpec at the lines involved say. FAIL if known/acceptable/stated design.
Check 4 DUPLICATE: using claims-index.md, does another claim share this root cause (same faulty line/logic)? If so name it, the shared code line, and which ID should be KEPT (the one with the strongest proof).
Check 5 HOSTILE JUDGE: acting as the Code4rena judge with the rules above, try to invalidate the claim. Verdict VALID (would be judged Medium or High and paid), INVALID (invalid or downgraded to QA/Low, which in this contest is ineligible), or CANNOT TELL; give severity, the rule relied on, and the code line relied on.

Write your result as JSON to /tmp/claude-0/s/678250274637/scratchpad/kit/out/fable-B1.json: {"reviewer":"fable-B1-gate","claims":[{"id":...,"c1":{"verdict":"PASS|FAIL","assertion":"file:line + quote","victim":...,"amount":...,"bar_rule":"quote","why":...},"c2":{"verdict":"PASS|FAIL","attacker":...,"public_calls":[...],"mocks_or_cheats":[...],"bounds":...,"why":...},"c3":{"verdict":"PASS|FAIL","checked":[{"source":...,"quote":...}],"why":...},"c4":{"duplicate_of":null or ID,"shared_line":...,"keep":ID},"c5":{"verdict":"VALID|INVALID|CANNOT TELL","severity":...,"rule":...,"code_line":...,"why":...}}],"files_opened":[...]}
Write the file incrementally if you like, but the final file must contain all claims listed. Keep each "why" to 1-3 sentences. Reply at the end with only: the output path and a one-line count of PASS/FAIL per check and VALID/INVALID/CANNOT TELL for check 5.
