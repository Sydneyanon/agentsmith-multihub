# Triage-filters pilot 2: result (12 Dec 2026). Final pilot step.

**Answer to the pilot question: NO, not yet.** The agent found and proved the real dismissed bug, but it did not
submit it as a claim. Run on the agent's own test as a diagnostic, the frozen checker would also have rejected it for
the wrong reasons. Both failures come from defects in the rule text and the checker, not from the agent's analysis.

## What happened
- Agent (Opus, isolated, 61,790 tokens): 13 items, 11 triggered, 0 promoted (`output/triage.json`, `promoted.json` = []).
  It reproduced r1be2bc-s09/d01 on unmodified code. HARM was 4,999,999,999,999,999,998 wei (about 5 ETH over-paid,
  with the SLOT owner short) and the control was 0. It then dismissed the item because the attack needs the owner's
  register/de-register calls and the TASK says privileged calls count against an item. **The TASK never told the agent
  that the case's routine list allows documented owner/DAO operations.**
- Checker on the agent's output: `[]`. Checker sha256 a3e36ad2..., unchanged.
- Diagnostic (manual intervention, recorded; not a result): the checker was run on an item built from the agent's own
  test (`output/diag-items.json`). The register/de-register steps passed as routine. HARM > 0 against a 0 control and
  the entry functions were called. The item then got **PRIVILEGED** because the test contract itself sent ETH rewards
  (`receive`) and made a view call.
- Independent check (Opus, `output/VERIFY.md`): the bug is **real**, and **distinct** from the filed claim A-09
  (different root cause and fix). PRIVILEGED is what the SPEC says, but it is **wrong on the merits**: `receive` is open
  to anyone and the preview is a read-only view. Without those two calls the item would still be CONFIG_ONLY, because no
  defaults test logs VALUE.
- Case defect: the TASK names `scope.txt`, which this repo does not have. The agent used the README.

## Defects to fix before any larger test (all mechanical)
1. TASK: list the case's routine operations to the agent, so a documented owner/DAO step does not stop it promoting.
2. F3 dynamic: a call by the test contract is privileged only if the callee is access-controlled. Exempt staticcalls
   (views) and plain ETH transfers to `receive`/`fallback`.
3. F5: accept `_deployDefaults()` reached through a helper. The trace already proves it, because the deployment's
   calls were stripped.
4. F1: filed claims carry no `faulty_line`/`field`, so duplicate detection against them never fires. Matching on
   function names alone would also merge distinct bugs (S09 vs A-09). The set builder must give each claim a
   file:line, and F1 needs a root-cause key, not only function names.
5. Static scan follows only relative imports. That is acceptable for agent-written files but should be stated.

## Cost
Pilot 2 spent the agent's 61,790 tokens plus the independent check, within the 155k limit. Both pilots together:
about 0.2M of the 0.2M + 155k approved.
