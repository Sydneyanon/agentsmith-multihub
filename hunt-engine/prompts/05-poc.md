# AI step 05 — Proof-of-concept tests

For each primary TRUE group in `{run}/ai-tasks/out/dedupe.json` without a reproduced repro:
- Start from the generated repro if any (`{run}/repro/Repro_*.sol`), else write `{run}/ai-tasks/poc/PoC_<group>.t.sol`
  extending the harness (`contract PoC is Test, TargetFunctions, FoundryAsserts {{ function setUp() public {{ setup(); }} }}`).
- The test must FAIL on the vulnerable code with a clear assertion message stating the money impact (who loses how much).
- Run: `cp {run}/ai-tasks/poc/*.sol {run}/workspace/test/recon/ && cd {run}/workspace && forge test --match-path 'test/recon/PoC_*' -vvv`.
Borrowed (MIT): plamen `MANDATORY PoC EXECUTION` + `POC TESTABILITY TRIAGE`; chain-shield/ai-agent-audit (every finding gets an executable PoC).
Record results in `{run}/ai-tasks/out/poc.json`.
