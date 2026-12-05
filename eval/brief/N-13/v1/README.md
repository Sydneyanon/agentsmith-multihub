# N-13 fixed controls by mutation, and false-alarm rates

- Generator: `scripts/calibration/mutate.ts` (40af6d1). It makes 139 controls from the SmartBugs-curated entries: UC-REQUIRE 52, RE-GUARD 31, RE-TRANSFER 24, AC-GUARD 18, AR-CHECK 14. 8 entries had no applicable mutation. Each mutant differs from the original only on its declared lines (`mutate.test.ts` checks the whole set). Manifest: `controls.json`.
- Determinism: two runs, each from its own empty cache (`run-1.log`, `run-2.log`), gave 1,390 identical cells.
- Rates: `scripts/calibration/false-alarms.ts` (8ce49ef), output in `rates.json` and `rates.log`. A false alarm is a fixed version flagged with the claimed class, out of the fixed versions analysed. Weirdness and APEX name no class, so their figure is "any flag". Groups are never pooled.

| Engine | Mutation controls | Synthetic pairs |
|---|---|---|
| Structural (claimed class) | 7/139 = 5.0% | 0/10 |
| Slither (claimed class) | 46/119 = 38.7% | 0/10 |
| Weirdness (any flag) | 40/139 = 28.8% | 1/10 |
| APEX (any flag) | 7/135 = 5.2% | 4/9 |
| Foundry (template supports) | 1/17 | 0/0 |

By mutation kind (Structural, Slither): vulnerable detected | fixed false alarms / analysed | fix noticed (vulnerable detected and fixed quiet)

| Kind | Structural | Slither |
|---|---|---|
| UC-REQUIRE | 52 \| 1/52 \| 51/52 | 47 \| 3/47 \| 44/47 |
| RE-GUARD | 24 \| 1/31 \| 23/24 | 18 \| 17/18 \| 1/18 |
| RE-TRANSFER | 17 \| 0/24 \| 17/17 | 24 \| 24/24 \| 0/24 |
| AC-GUARD | 15 \| 5/18 \| 10/15 | 6 \| 2/17 \| 4/6 |
| AR-CHECK | 0 \| 0/14 | 0 \| 0/13 |

## Reading
- Slither does not notice reentrancy fixes. On RE-TRANSFER mutants, `reentrancy-unlimited-gas` fires on every `transfer()` (24/24), and that informational check is mapped to the reentrancy class. On RE-GUARD mutants, `reentrancy-eth` still fires with a guard modifier (18/18). This is a class-map and detector fact. Nothing was changed; it is a candidate for Phase 3, to be tuned on dev and graded on the sealed held-out set.
- Neither Structural nor Slither raises arithmetic on these contracts, so AR-CHECK says nothing about false alarms. Structural's AC-GUARD false alarms (5/18) are the next thing to look at.
- Caveats:
  - A mutant fixes only the labelled function. Cross-function reentrancy can survive a RE-GUARD mutant, so some Slither "false alarms" may be real.
  - RE-TRANSFER assumes 2300-gas `transfer()` is a fix, which is true for these pre-Istanbul contracts.
  - Mutants are synthetic, so they are controls and never evidence on real code.
- The brief's threshold is "APEX at most 5% false alarms on the classes it claims". APEX's any-flag rate is 5.2% on mutants and 4/9 on synthetic pairs. APEX claims no class, so this threshold cannot be graded as written. TSK needs to decide what "classes it claims" means for APEX.
- Status: graded on dev. Not "improved".
