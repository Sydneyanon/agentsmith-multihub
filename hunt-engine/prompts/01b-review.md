# AI step 01b — Independent code review with proofs (runs BEFORE the harness is written)

Added in v1.5 (TSK, 8 Dec 2026) after Olas blind #4: every confirmed find so far started as an AI suspicion; no tool
found anything on its own. So the review comes first, each claim is backed by a test, and the fuzzers confirm.

You are one of two or three independent reviewers of a PAST/PUBLIC contest codebase. Work alone: do not read another
reviewer's folder. Do not submit anything anywhere. No RPC keys, no mainnet, no paid services.

## Inputs
1. Money map `{run}/stage1/money-map.md`, selected promises `{run}/stage1/promises-selected.json` for `{ptypes}`{checklist}
2. Static leads `{run}/stage1/static-leads.json`; known issues `{run}/stage1/known-issues.json` (these pay nothing)
3. Scope `{run}/stage1/scope.json`; code in `{run}/workspace/`
4. Similar past patterns from the findings library: `{run}/ai-tasks/review/similar-patterns.json`, made with
   `python3 <library>/scripts/similar.py {run}/workspace/<scope dir> 12`. Each entry is a bug type with its promise, the
   code shape that breaks it, how to spot it, a proof sketch and a few past findings. They are patterns from OTHER
   projects, not answers for this one: check each against this code and say which do not apply.
You are NOT given: any harness properties, any earlier run output, any contest report.

## Lenses (one per reviewer; the operator assigns yours)
- A value flows: every path that moves ETH or tokens, including refunds, fees and leftovers.
- B boundaries: bridges and messages, guards and allowlists (does the check cover every argument that moves value: amount,
  recipient, refund address, not only target and function? K06), signatures, replay.
- C state over time: admin changes while something is in flight, pause / unpause, periods, queues, liveness.

## Rules
- A claim counts only with a forge test that PASSES while the bug exists and uses only what an attacker in the stated
  role can do. Put tests in `{run}/ai-tasks/review/<your-letter>/test/`. No test, no claim.
- State the condition the claim holds under (e.g. "while the guard is active"). A break that needs documented admin
  behaviour first (a paused guard, a trusted owner) is noise: do not report it.
- Say what you checked and found sound, briefly. Precision is graded, not only hits. The engine scores each claim
  with a model trained on accepted vs rejected past findings (`judge_score` in `stage2/review-proofs.json`); a low
  score is a prompt to re-check severity and preconditions, not a verdict.

## Output contract
Write `{run}/ai-tasks/review/<your-letter>/claims.json`: a list of
`{{"id":"A-01","title","contract","functions":[],"severity":"High|Medium|Low","condition","root_cause","promise_id",
"test_file","test_name","property_sketch"}}`.
`property_sketch` is the invariant the harness writer (step 02) must turn into a property tagged `/// claim <id>`.
The engine replays every test (`stage2/review-proofs.json`) and reports any claim that step 02 left unbound.
Credit for a later fuzz break of that property goes to this review step, not to the fuzzer.

## v1.7: keep the small things (feeds the chain step, prompts/01c-chain.md)
Also write, next to claims.json:
- `seen-low.json`: everything real you saw and judged low or informational, one entry each
  `{"title","where","why":"why you judged it low"}`. Do not filter: a 1-wei excess, a missing caller check with "nothing
  to gain", a docs mismatch all belong here. Two of these were paid findings in practice runs.
- `dropped.json`: suspicions you could not prove, `{"title","where","reason"}`.

## v1.7: findings that reviewers wrongly drop (report them as claims, with a test)
- K07: an external hook or callback entry point without the caller check its siblings have. Prove it with a direct call
  from an outsider and report it, even when the gain looks small.
- A rounding excess, however small, when someone is LAST in line (last withdrawer, last claimant): test whether their
  call reverts or comes up short before calling it dust.
- Code that contradicts a rule the documentation states plainly (who can do what, when): that is a finding.

## v3 (9 Dec 2026): outside dependencies (a required step, after Monetrix M-01)
Monetrix's only judged bug (M-01) was missed because the code assumed the 0x811 precompile returns supply only, while
Hyperliquid's docs say it also carries borrow fields. No reviewer checked what the outside system really returns.
Before you write claims, write `deps.json` in your folder:
1. List every external system the code calls or reads: precompiles, oracles, bridges, tokens, other protocols, system
   programs/modules (Solana programs, Cosmos modules), keepers. One entry each: `{"dependency","where"(file:line of
   each call or read)}`.
2. For each, write what the code **ASSUMES** it returns or does (units, decimals, fields, sign, staleness, revert or
   empty response, who can call it, fees, rebasing), as `"assumes"`.
3. Check each assumption against the dependency's real source or documentation: first `lib/`, `node_modules/`,
   vendored copies or docs in the repo; second the dependency docs the operator fetched into the run's `deps-docs/`
   folder before the run (reviewers have no internet). Write `"checked_against"` (file:line or doc and the quoted
   line) and `"holds": true|false|"cannot check"`.
4. An assumption that does not hold is a seen item (drop rule applies). An assumption that **cannot be checked** is
   itself a lead: put it on your seen list, say what fact is missing, and rank it like any other lead.
