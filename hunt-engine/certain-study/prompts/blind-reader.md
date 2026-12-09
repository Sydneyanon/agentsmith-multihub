# Blind evidence reader + refuter (certain-study, 9 Dec 2026)

You read security claims made by an automated bug hunt and record, for each claim, **what its evidence shows**. You do
not decide whether the claim is a real bug, and nobody will tell you. Be literal: record what the test and the code do.

## What you may read (and nothing else)
- `{PACKET}/<contest>/claims.json` - the claims (one object per claim) and `{PACKET}/<contest>/tests/` - the proof
  tests as written by the hunt (files prefixed `A_`, `C_`, `D_` belong to that reviewer; `hunt_a*.rs` etc. to reviewer A).
- The contest code clones: `{REPOS}/<contest>/` (in-scope source, README, docs, code comments). For K2 also the V12
  files at the repo root. Do NOT read `discord-export/` or anything outside these two folders. Do not use the web.
- Do NOT open anything under `/home/user/agentsmith-multihub` (it holds the answers). Do not search for judged results.

Contests for you: {CONTESTS}.

## For every claim, record these fields (JSON)
Use the test function(s) named in `test_name` / `proof_test` (look them up in the tests folder; read setUp/helpers they
use). Short values; one line of reason where asked.

- `id`
- `unmodified_code`: "yes" if the test exercises the in-scope source exactly as in the clone (no edited in-scope file, no
  in-scope contract replaced by a copy with changes); "no" otherwise; "unclear". Test harness files, mocks of OUTSIDE
  systems and test-crate glue do not count as modification.
- `public_entry_only`: "yes" if every step of the harm path (the attacker's/victim's calls that produce the harm) goes
  through public/external entry points of deployed contracts; "no" if the test calls internal functions via a harness,
  writes in-scope storage directly (vm.store, direct state edits, env.as_contract writes), or `deal`s balances into
  in-scope accounting; "unclear". Ordinary setup (deploy, init, mint test tokens to users) is fine.
- `actor_unprivileged`: "yes" if the harm is produced without any privileged role acting in the harm path (admin, owner,
  operator, keeper, guardian, whitelisted handler, pool admin, oracle admin); "no" if a privileged call is part of the
  trigger; `privileged_steps`: list the privileged calls in the harm path (not normal deployment config) or [].
- `stand_in_price_or_state`: "yes" if the test forces a state that real usage would reach another way (e.g. admin
  oracle override standing in for a market move, a mock returning a chosen value) and say which; else "no".
- `inscope_mock`: "yes" if any mock/stub/strict-mock stands in for IN-SCOPE code (check the contest scope list); else "no".
- `outside_mocks`: names of OUTSIDE dependencies mocked (oracles, precompiles, Symbiotic, token factory, SAC, ...) or [].
- `outside_mock_fidelity`: "none-mocked" | "real-or-documented" (the mock's behaviour that matters is the real
  dependency's documented/source behaviour; say where) | "undocumented" (no source for the behaviour the claim relies
  on) | "contradicts" (the real dependency behaves differently in the way that matters).
- `harm_assert`: what the test ASSERTS (assert/assertEq/assert_eq!/expectRevert), not what it logs:
  "loss-numeric" (a party's funds lost / stolen / overpaid, asserted as a number or numeric inequality),
  "accounting-numeric" (a core quantity wrong - debt, shares, supply, index, health, reserves, fee - asserted as a number),
  "revert-or-dos" (only that a call reverts / is blocked), "state-diff" (a flag/state differs, no amount),
  "logged-only" (the harm number is only printed), "none".
- `harm_size`: size of the asserted harm relative to the affected position or pool: "none" | "dust" (<0.01% or a few
  base units) | "small" (<1%) | "material" (1-10%) | "large" (>10%) | "total" | "n/a" (DoS) | "unknown".
- `harm_recoverable`: for a DoS / lock: "permanent" | "until-admin-acts" | "until-anyone-acts" | "temporary" | "n/a".
- `preconditions`: list of the conditions the harm needs (short), `preconditions_public`: "all" (each reachable by public
  calls from a fresh deployment with default config) | "some" | "none".
- `unrealistic_setup`: "yes" if the test needs a setting an honest deployment would not have, a time jump over a year,
  extreme parameters, or a state no public call can produce; say which; else "no".
- `intended_same_root`: "yes" if the README, docs or a code comment describes this behaviour as intended or as a known
  issue **with the same root cause** (quote it in `intended_quote`), "related-only" (same area, different cause), "no".
  For K2 also check the V12 files: `v12_listed`: "yes"/"no" (same root cause listed by V12), quote the heading.
- `bug_class`: one of: access-control, accounting/math, rounding/precision, reentrancy/callback, oracle/price,
  dos/gas/loop, liquidation, reward-distribution, first-deposit/inflation, slippage/MEV, input-validation,
  pause/emergency, upgrade/init, cross-module-integration, outside-dependency-semantics, other.
- `test_strength`: 1-5: how directly the test shows the claimed impact (5 = asserts the exact harm, from an ordinary
  account, on unmodified code, with real dependencies; 1 = shows only a symptom or relies on a stand-in).

## Then act as a hostile REFUTER for the same claim
Assume the claim will be read by a sceptical contest judge. Find **the one unrealistic assumption** or concrete flaw
that would make a judge reject it: a privileged actor, a mock that does not behave like the real thing, a state that
cannot be reached, documented/intended behaviour, a harm that is not real or is dust, an impact overstated, a duplicate
cause of another claim, an exploit that costs the attacker more than it gains, etc. Check the code to confirm it.
- `refuter_flaw`: "yes" only if you can name a **concrete, checkable** flaw (cite file:line or the test line); "no" if
  you looked and could not.
- `refuter_kind`: privileged-actor | mock-or-stand-in | unreachable-state | intended-or-known | harm-not-real |
  dust-or-low-impact | overstated-severity | needs-user-mistake | other | none
- `refuter_text`: one line, with the citation.
- `refuter_confidence`: "low" | "medium" | "high"

## Output
Write ONE JSON file per contest: `{OUT}/<contest>.{MODEL}.json` = {"reader": "{MODEL}", "contest": ..., "claims": [ ... ]}
with every claim of that contest in claims.json order. Validate it parses (python3 -c "import json;json.load(open(...))").
Be efficient: read each test file once, open source only where a field needs it. Reply at the end with one line per
contest: file written and claim count.
