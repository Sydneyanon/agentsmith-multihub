# Brain rule H2 on real code, development measurement 1: result

Run once on 2026-12-03 under [RULES.md](RULES.md) (committed first, at `2c4a059`; sha256 `4c91841a…` and runner `a14f258a…`
recorded in [result.json](result.json) and equal to the committed files). Development evidence on a seen repository. Nothing here
is adjudicated, and nothing is a discovery.

## Headline

**The demonstration rule was not met.** No H2 question was both raised only by the Brain and supported by the experiment. The
experiment supported nothing on this repository: of 60 questions run, **59 abstained** and **1 was not supported**. The objective
("a state-dependent, multi-step hypothesis the engines did not identify, tested and judged correct") is **NOT DEMONSTRATED**.

## Numbers

| | |
|---|---|
| state conditions in schema 2 | 198 (input 84, state 40, unresolved 32, accounting 17, payment 9, per-account 8, deadline 6, time 2; pause 0, initialisation 0) |
| in an H2 kind | 54; unresolved (missing information) 32 |
| H2 questions | **83** (state 75, deadline 6, per-account 2) |
| engine lead on the guarded function | 58 |
| engine lead on the writer only | 11 |
| **no engine lead on either function (Brain-only)** | **14** |
| functions with an engine lead that H2 never names | 30 (unchecked-call 9, reentrancy 8, access-control 6, missing-zero-check 6, other 6) |
| H1 questions on the same model | 6; H2 questions sharing a guarded function with H1: 12 |
| experiments | 60 run, 23 not run (cap); abstained 59, not supported 1, supported **0** |
| schema 1 rebuilt now vs run 3 | different hash (`6ec7b9f6…` vs `f9a4a22d…`): the builder has changed since run 3, as expected; reported, nothing depends on it |

Documented items (key): H2 names K2 (`LedgerChannel.LCOpenTimeout`, as a deadline-guarded function) and K6 (the `WalletLibrary`
initialiser, as a writer). Neither is in a class H2 asks about, and naming a function is not finding its documented bug. Misses and
false positives: NOT MEASURED.

## Predictions

| | prediction | observed |
|---|---|---|
| P1 | H2 asks at least one question | **held** (83) |
| P2 | more than half overlap an engine lead | **held** (69 of 83) |
| P3 | abstained + failed outnumber supported | **held** (59 vs 0) |
| P4 | no question meets the demonstration rule | **held**: no candidate reached the author review |

All four held. They were cautious predictions; holding them shows the rule and the runner behave as expected, not that H2 is useful.

## Why the experiment abstained (59 of 60)

| cause | n | what it means |
|---|---|---|
| `LedgerChannel`: no creation bytecode | 50 | the contract links the `ECTools` library; the compiled bytecode holds a link placeholder, and the experiment, like the templates, deploys no libraries |
| `WalletLibrary`: no pinned solc allows the pragma | 3 | the tools image has no compiler for that file's pragma (the 23 not run are all `WalletLibrary` too) |
| `Rubixi.fallback`: not a single ABI function | 3 | the writer is the fallback; the experiment calls named functions only |
| `HumanStandardToken`: constructor takes arguments | 2 | no policy for constructor arguments |
| `NEW_YEARS_GIFT.SetPass`: `bytes` argument | 1 | outside the fixed argument policy |
| `Overflow.safe_add <- add`: **not supported** (`no_change`) | 1 | `add` did not change whether `safe_add` succeeds for either account |

The binding limit on this repository is the experiment's reach (library linking, compiler coverage, fallback writers, constructor
and dynamic arguments), not the hypothesis count.

## What the 14 Brain-only questions are (author reading, after the result; not an adjudication)

None was supported, so the rules call for no review. Reading them anyway, to learn what H2 gets wrong on real code:

- **11 are on `WalletLibrary` (Parity)**, where the writers (`addOwner`, `removeOwner`, `changeRequirement`, `changeOwner`,
  `setDailyLimit`, `resetSpentToday`) are restricted by `onlymanyowners(sha3(msg.data))`. That modifier gates the body with
  `if (confirmAndCheck(...)) _;`, a multi-signature confirmation made through an internal call. Schema 2 records these writes as
  `caller_guarded: false` (`no-caller-check-found`). **That is a model defect**: the write is guarded by something the model does
  not resolve, so the honest value is *unknown*, not *false*. H2's third alternative explanation names exactly this case, but the
  question should not have been asked as an open-writer question at all. These are false leads in kind, whatever their
  adjudication.
- **2 are `HumanStandardToken.transferFrom <- transfer`**, one in each of the two SpankChain files that declare a contract of that name.
  The condition reads `balances` and `allowed`; `balances` is a ledger and should have been skipped as accounting. The schema 1
  roles are keyed by the declaring contract (`StandardToken`), and H2 looks them up under the inheriting contract, so the
  accounting skip missed it (checked after the result: schema 1 lists `StandardToken.balances` as `ledger (established, strong)` and
  has no `HumanStandardToken.balances`). **That is a rule defect** (role lookup ignores inheritance).
- **1 is `Overflow.safe_add <- add`**, an arithmetic check on a state value; the experiment did not support it.

Several of the overlapping questions on `LedgerChannel` are per-channel state machines (`Channels[id].isOpen`) whose writers are
meant to be called by channel parties; by the rule's own alternative "by design", most would be expected not to be vulnerabilities.

## A defect in the runner (found after the result; the result is not rewritten)

The runner splits a function id at its first `.`. For a contract the index renames `Name@path.sol` (a name declared in two files),
that split is wrong, so one row records its function names as `sol.transferFrom` / `sol.transfer`
(`HumanStandardToken@reentrancy/SpankChain_source_code/SpankChain.sol`). Its file is right. Neither engine has a lead on
`transfer` or `transferFrom` in that file (checked in run 3's lead keys), so the row's category, `brain_only`, is unchanged; its
experiment abstained at the constructor, before any function was resolved. No other row is affected. The runner stays as committed.

## The runner and the type-check (after the result)

The committed runner fails the repository's strict type-check (`noUncheckedIndexedAccess`) at line 67: it indexes
`supporting_evidence[0]` and `[1]` without a check. It ran correctly, because every H2 hypothesis carries both entries. The runner is
kept byte-identical, so its recorded hash still matches. It is moved out of the main type-check (`tsconfig.json`) into
`tsconfig.frozen-runners.json`, which `npm run typecheck` also runs: every base setting applies except `noUncheckedIndexedAccess`.
This is a **known, listed exception**, not a clean pass: that one flag is not checked on this file.

## What this means

1. On this repository, H2 produces many questions (83), mostly where the engines already point (69), and most of the rest come from
   two defects found here: unresolved modifier gates read as "no caller check", and role lookup that ignores inheritance.
2. The independence of H2 from the engines is **not supported** by this measurement. No hypothesis is called independent.
3. The state-sequence experiment can be run on real code with verified local tools, but it abstains on most real targets; its
   reach is the first thing to improve.
4. Every conditional reliability cell stays NOT MEASURED.

## Not done, on purpose

- Rule H2 and the classifier are **not** changed in response to this result and **not** rerun here. The two defects above are
  recorded for a new rule and builder version, to be fixed against new synthetic fixtures and measured on a repository not yet seen,
  under a new preregistration. A rerun on this repository would be tuning.
