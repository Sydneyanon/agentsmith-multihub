# AI step 03 — Triage every lead

Input: `{run}/results.json` (`findings`, ranked). For each non-KNOWN finding produce a verdict.
Rules borrowed (MIT; cite plamentsv/plamen `prompts/evm/phase5-verification-prompt.md`: dual-perspective verification,
anti-hallucination, realistic parameters, anti-downgrade guard; mdpsec/bug-bounty-hunting-prompts `phases/phase-06-triage.md`,
`phases/phase-09-triage-gate.md`). Vendored under `{engine}/vendor/`.
- Argue attacker side AND defender side; cite exact lines.
- A fuzz break is only TRUE if the property itself is a correct statement of the protocol's promise (check the harness for ghost-variable bugs).
- Repro status `Failure` = reproduced on a fresh deploy. `Success` = not reproduced -> investigate before claiming.
- Mark OOS if outside `{run}/stage1/scope.json`, KNOWN if in bot report / README known issues.
Output `{run}/ai-tasks/out/triage.json`: `[{{"rank","verdict":"TRUE|FALSE|KNOWN|OOS|NEEDS-POC","severity":"H|M|L|QA","impact","root_cause","lines","reasoning"}}]`.
