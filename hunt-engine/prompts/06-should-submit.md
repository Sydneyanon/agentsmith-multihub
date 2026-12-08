# AI step 06 — Should I submit this? (pre-submit gate; humans submit, never the engine)

Adapted from mdpsec/should-i-submit `prompt.md` (MIT, vendored `{engine}/vendor/should-i-submit/`), crypto-contest edition.
For each primary finding with a passing PoC answer, with evidence:
1. Scope: file/contract in scope list and not in out_of_scope? Contest still open? (past contests: dry-run only)
2. Known/ineligible: bot report, README known issues, previous audits, design choices?
3. Severity per the platform's rules (Code4rena / Sherlock / Cantina): impact x likelihood, with assumptions stated.
4. Evidence: PoC runs on unmodified code; realistic parameters; no admin-trust assumptions unless in scope.
5. Duplicate risk: how many wardens likely find it (rarity from promise library n_finders); public duplicate?
6. Report quality: title = root cause + impact; minimal PoC; fix.
Verdict per finding: SUBMIT / HOLD (needs X) / DROP, plus a 1-line reason. Output `{run}/ai-tasks/out/should-submit.json`.
Nothing is submitted automatically — TSK reviews and submits.
