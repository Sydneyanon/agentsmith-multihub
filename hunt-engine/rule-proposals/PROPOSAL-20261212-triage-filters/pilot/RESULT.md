# Triage-filters pilot: result (12 Dec 2026)

**Inconclusive on the question asked.** The agent promoted nothing, so the checker had no evidence to evaluate. The
pilot shows the agent can follow the task and the test conventions on a real case. It does not show that promoted
evidence passes or fails the checker correctly.

- Cost: 45,320 tokens (one Opus agent, 16 tool uses, about 2 minutes) of the 0.2M allowed. Stopped; no expansion.
- Outputs: `triage.json` parses, has 12 entries in input order and uses the required fields. `promoted.json` is `[]`.
  The checker (sha256 a3e36ad2…, unchanged since the freeze) ran once and returned `[]` (`output/verdicts.json`).
- Triage: 4 of 12 items triggered. A-L01 and A-D01 (Stable2 rounding) were tested at 6 and 18 decimals and showed at
  most 1 base unit gained. A-L05 and A-L06 (anyone can `init` the bored clone) were tested: the proxy owner was
  unchanged, `upgradeTo` reverted and HARM was 0. All 4 were dismissed. Every test passed on the unmodified code.
- Format seen in the agent's (non-promoted) tests: actors were made with `makeAddr` from the allowed list, HARM was
  logged with `log_named_uint`, the defaults deployment came from `_deployDefaults()`, and there were no storage pokes.
  No item needed the full control-plus-defaults triple, so that part is unexercised.
- Missing evidence / formatting failures: none in the required files. The isolation guard refused 2 of the agent's
  shell commands (one used `..`, one had `//` inside a heredoc). The agent rephrased both and carried on.
- Manual intervention: none during the run. No tuning after seeing output.
- Side note from the agent: `Stable2.decodeWellData` checks `decimal0` twice. This is the already-filed claim A-03,
  not a new lead.

What this means for the next step: the evidence-production question is still open. A pilot needs a case whose
dismissed items include at least one that the agent will actually promote; Basin's review A dismissals were all
genuinely low.
