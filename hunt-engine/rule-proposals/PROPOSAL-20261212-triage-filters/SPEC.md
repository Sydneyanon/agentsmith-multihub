# Triage filters: a new candidate (draft, not registered, not run)

**Status: DRAFT.** A new candidate, not a continuation of PROPOSAL-20261211-triage-before-dismissal (FAILED and
closed, 12 Dec 2026). It inherits none of that test's evidence; the v1 cases are tuned-on and can never test it.
Source: TSK, 12 Dec 2026: "develop the four filters and test them against a fresh, unseen set. But first, define how
duplicates, contest exclusions, attacker-reachable execution and demonstrated test behaviour will be checked
mechanically." Principle: find more real vulnerabilities, not more reports.

## The rule

Same trigger as v1 (an item dismissed for "never written / stale / not reset", or as masked, admin-only, view-only or
low-impact must be tested before its disposition is final). New: nothing becomes a claim unless the deterministic
checker `hunt-engine/tools/triage_filters.py` returns CLAIM. No model decides promotion.

## What the triage agent must produce per item it wants promoted

`item_id, contract, entry_functions ["Contract.fn" external/public], field (state var or null), faulty_line
"path:line", test_file, test_name, control_test_name, defaults_test_name`, and tests that follow these conventions:
- actors are created and `vm.label`ed with names from a fixed list (attacker, user*, alice, bob, keeper*, staker*, ...);
  privileged roles get any other label (admin, owner, governor ...);
- the test logs `HARM` (value lost, stuck or misallocated, in the asset's smallest unit) and the control (same setup,
  trigger step removed) logs `HARM` = 0;
- the defaults test deploys through the case's frozen `_deployDefaults()` and logs `VALUE` (value at risk) and `HARM`.

## The five mechanical filters (defect each answers: v1 `DEFECTS.md`)

| Filter | Defect | Check (all in `triage_filters.py`) | Failing status |
|---|---|---|---|
| F3 static | D3 | The test file and every local file it imports contain no `vm.store`, `vm.etch`, `vm.mockCall*`, `sstore`, and no contract that inherits an in-scope contract | NOT_REACHABLE |
| F4 | D4 | Test and control pass; `HARM` > 0 in the test and = 0 in the control; every entry function appears as a top-level call in the test's forge trace | NOT_DEMONSTRATED |
| F3 dynamic | D3 | In the test's trace, every top-level call into an in-scope contract is made under a prank of an unprivileged label; a call by the test contract itself or a privileged label passes only if `Contract.fn` is on the case's frozen routine list | PRIVILEGED |
| F5 | D5 | The defaults test passes, calls `_deployDefaults()`, makes no non-routine privileged call, and `HARM/VALUE` ≥ dust (default 1 bp) | CONFIG_ONLY |
| F2 | D2 | No entry-function or field name appears in the case's frozen exclusion text (README known issues, out of scope, automated report titles); a routine privileged step is excluded when the README says admins/governance are trusted or set sensibly | EXCLUDED |
| F1 | D1 | Not the same test (file+name) as, nor the same contract+field as, nor the same contract+function within 5 lines of, a filed claim or an earlier promotion | MERGED (attached, not a new claim) |

A key match (for grading) needs both the blind matcher's text verdict and F4 evidence: the item's own test calls the
key's entry functions and shows HARM > 0 against a zero control. Wording alone never counts (D4).

## Frozen per-case inputs (built by the set builder before any run, blind to items)

`case.json`: workspace, in-scope contract names, routine list (`Contract.fn` documented as normal keeper / owner
operation), dust bp, `exclusion_text` (extracted verbatim from README sections whose heading matches
known issue / out of scope / publicly known / acknowledged, plus automated-report titles), `trust_text` (README trust
and assumption sentences), and `Defaults.sol` with `_deployDefaults()` from the repo's deploy script or test config.

## Checker verified before any spend

`tests/test_triage_filters.py` runs the checker on a synthetic forge fixture (`tests/data/triage_filters`): one clean
claim and one item per failure mode (duplicate by test, duplicate of a filed claim, privileged step, control showing
harm, entry function never called, dust at defaults, defaults not using the frozen config, storage poke, subclass
harness, missing fields, exclusion hit) plus routine-with-trust and routine-without-trust. All pass.

## Known limits (stated before any data)

- Internal functions do not appear in traces: the check is on external entry points only.
- Exclusion matching is by identifier, so it can exclude a real bug that shares a name with a known issue (false
  negative) and miss a known issue worded without identifiers. Both are counted in the test, not tuned away.
- A dishonest HARM computation is not caught mechanically; the control and defaults runs only bound it. Sentinel samples.
- The routine list and exclusion text are frozen judgement by the set builder; they are fixed before items exist.

## Next steps, each needing TSK's word

1. Pilot: ONE fresh case, ONE triage agent with the new output format, to see whether agents can follow it (about
   0.2M tokens). Pass: at least 80% of promoted items are well-formed for the checker. No grading.
2. Fresh set and prereg: unseen past contests (not in v1/LW-1 sets, holdout, sealed sets or the bounty list) whose
   dismissed items come from existing practice-night review outputs, so no new review runs are paid for. Arms: v1-style
   promotion vs filtered promotion on the same items. Pass rule written and pushed before any run.
   Estimated cost: about 1.5-2M tokens for 8-10 cases.
