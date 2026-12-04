# AgentSmith Brain: daily run 1 (2026-12-04)

**1. Outcome.** Engines executed this run: 5 of 5. Investigation: 530 locations compared across the five engines; 1 reproduced vulnerability, 4 false positives on fixed versions, 4 unresolved results; no confirmed finding (that needs you). 25 weaknesses detected, 5 hypotheses on record (3 with a preregistered experiment); graded: E-C1 insufficient, E-C2 insufficient, E-C3 pass; lessons measured: 1. No improvement can be called successful: the Library has 0 real before-and-after pairs, and each kind of bug needs at least 3.

Code: commit `8a85222` (previous run: none, this is the first).

### What was new

- Code: changed since the last run.
- Library sources, rules and engines: changed.
- Library entries: 0 added, 0 removed.
- Candidates whose stage changed: C-H2-STATE-2, C-X-STATE-SEQUENCE-2, C-FUNCTION-ID-1, C-SELECTION-1.
- Understanding levels changed: none.
- The Library now holds 1072 entries: 0 real before-and-after pairs and 10 practice pairs written by us. Of 1072 entries, 153 store code: 143 hold one version and 10 hold two (vulnerable and fixed), so 163 code versions were studied. The other 919 store no code.

## 2. Investigation

The Brain compared what the five engines said at 530 locations (a contract and function in one code version). Each location gets one plain status:

| status | locations | meaning |
|---|---|---|
| lead | 336 | one independent family raised it; not reproduced |
| question | 42 | only Weirdness asked about it; a question is not a claim |
| suspected vulnerability | 143 | two independent families raised it (the parser family and Slither); not reproduced |
| reproduced vulnerability | 1 | a frozen Foundry template supports it on the vulnerable version and not on the fixed one |
| false positive | 4 | raised on a fixed version, which the Library labels free of that bug |
| unresolved result | 4 | Foundry tried and could not decide, or its test also passes on the fixed version |
| confirmed finding | 0 | needs your review; the cycle never confirms one |

Independence: Structural, Weirdness and APEX read code through the same parser family and count as one source; Slither is a second; Foundry (execution) a third. No location is counted twice for agreement within one family.

Examples:

- reproduced vulnerability: `sb-unchecked-low-level-calls-0xb620cee6b52f96f3c6b253e6eea556aa2d214a99/vulnerable/DrainMe.DranMe`. Foundry's frozen template supports it on the vulnerable version (the entry stores no fixed version to check); independent analysis families: parser, slither.
- unresolved result: `sb-time-manipulation-ether-lotto/vulnerable/EtherLotto.play`. Foundry tried and could not decide (attack_not_executed).
- unresolved result: `sb-time-manipulation-governmental-survey/vulnerable/Governmental.resetInvestment`. Foundry tried and could not decide (harness_failed).
- unresolved result: `sb-unchecked-low-level-calls-0x19cf8481ea15427a98ba3cdd6d9e14690011ab10/vulnerable/daoPOLSKAtokens.FundsTransfer`. Foundry tried and could not decide (attack_not_executed).
- unresolved result: `sb-unchecked-low-level-calls-lotto/vulnerable/Lotto.withdrawLeftOver`. Foundry tried and could not decide (attack_not_executed).
- false positive: `syn-initializer-reinit/fixed/Pool.drain`. raised on the fixed version, which the Library labels free of the initializer bug (apex).
- false positive: `syn-reentrancy-cross-function/fixed/Bank.withdrawAll`. raised on the fixed version, which the Library labels free of the reentrancy bug (apex).
- false positive: `syn-unchecked-call-return/fixed/Payout.claim`. raised on the fixed version, which the Library labels free of the unchecked-call bug (apex).
- false positive: `syn-unchecked-send/fixed/Refunds.take`. raised on the fixed version, which the Library labels free of the unchecked-call bug (apex).
- suspected vulnerability: `sb-access-control-arbitrary-location-write-simple/vulnerable/Wallet.UpdateBonusCodeAt`. 2 independent analysis families (parser, slither); Foundry could not apply a template.
- suspected vulnerability: `sb-access-control-incorrect-constructor-name1/vulnerable/Missing.IamMissing`. 2 independent analysis families (parser, slither); Foundry could not apply a template.
- suspected vulnerability: `sb-access-control-incorrect-constructor-name3/vulnerable/Missing.Constructor`. 2 independent analysis families (parser, slither); Foundry could not apply a template.

Foundry reproduction of each engine's leads (anchors; one anchor can come from several engines):

| leads from | version | anchors | supports | weakens | inconclusive | template could not apply | tool failed | no template for the class |
|---|---|---|---|---|---|---|---|---|
| apex | fixed | 5 | 0 | 0 | 0 | 5 | 0 | 0 |
| apex | vulnerable | 16 | 0 | 1 | 0 | 15 | 0 | 0 |
| slither | fixed | 4 | 0 | 0 | 0 | 4 | 0 | 0 |
| slither | vulnerable | 110 | 0 | 10 | 4 | 96 | 0 | 108 |
| structural | fixed | 4 | 0 | 0 | 0 | 4 | 0 | 0 |
| structural | vulnerable | 127 | 1 | 4 | 1 | 121 | 0 | 32 |

Engine selection (why each engine ran, was skipped or could not run), by code version:

- APEX: selected on 150: selected: every version with source.
- APEX: selected on 11: selected: every version with source; the engine abstained (abstained_at_deployment).
- APEX: selected on 2: selected: every version with source; the engine abstained (no_entry_points).
- Foundry: selected on 27: selected for its leads: 1 anchor(s): abstained 1; the engine abstained (unsupported_by_model).
- Foundry: selected on 13: selected for its leads: 2 anchor(s): weakens 1, abstained 1.
- Foundry: selected on 10: selected for its leads: 2 anchor(s): abstained 2; the engine abstained (unsupported_by_model).
- Foundry: selected on 4: selected for its leads: 2 anchor(s): abstained 2; 1 lead(s) with no template (reentrancy); the engine abstained (unsupported_by_model).
- Foundry: selected on 3: selected for its leads: 1 anchor(s): abstained 1; 2 lead(s) with no template (reentrancy); the engine abstained (unsupported_by_model).
- Foundry: selected on 3: selected for its leads: 1 anchor(s): abstained 1; 2 lead(s) with no template (tx-origin); the engine abstained (unsupported_by_model).
- Foundry: selected on 3: selected for its leads: 2 anchor(s): abstained 2; 3 lead(s) with no template (initializer, locked-ether, reentrancy); the engine abstained (unsupported_by_model).
- Foundry: selected on 2: selected for its leads: 1 anchor(s): abstained 1; 1 lead(s) with no template (reentrancy); the engine abstained (unsupported_by_model).
- Foundry: selected on 2: selected for its leads: 1 anchor(s): abstained 1; 2 lead(s) with no template (strict-equality, weak-randomness); the engine abstained (unsupported_by_model).
- Foundry: selected on 2: selected for its leads: 2 anchor(s): abstained 2; 3 lead(s) with no template (initializer, reentrancy); the engine abstained (unsupported_by_model).
- Foundry: selected on 2: selected for its leads: 3 anchor(s): abstained 3; 1 lead(s) with no template (reentrancy); the engine abstained (unsupported_by_model).
- Foundry: selected on 2: selected for its leads: 3 anchor(s): abstained 3; the engine abstained (unsupported_by_model).
- Foundry: selected on 2: selected for its leads: 4 anchor(s): abstained 4; the engine abstained (unsupported_by_model).
- Foundry: selected on 2: selected for its leads: 6 anchor(s): abstained 6; 4 lead(s) with no template (reentrancy, weak-randomness); the engine abstained (unsupported_by_model).
- Foundry: selected on 1: selected for its leads: 1 anchor(s): abstained 1; 1 lead(s) with no template (initializer); the engine abstained (unsupported_by_model).
- Foundry: selected on 1: selected for its leads: 1 anchor(s): abstained 1; 1 lead(s) with no template (uninitialized-state); the engine abstained (unsupported_by_model).
- Foundry: selected on 1: selected for its leads: 1 anchor(s): abstained 1; 2 lead(s) with no template (initializer, reentrancy); the engine abstained (unsupported_by_model).

Weaknesses found by the fixed rules: 25.

- W-FIXED-FIRES/apex: apex raised something on 4 fixed version(s).
- W-FIXED-FIRES/weirdness: weirdness raised something on 1 fixed version(s).
- W-FOUNDRY-REACH/foundry: the frozen templates could not be applied to 180 of 200 anchors; most often: the anchor takes parameters or is payable (T-UC-SEND@1 calls no-input, non-payable anchors only) (64); the anchor takes parameters (T-AC-ROLE@1 calls no-input anchors only) (35); the constructor takes parameters: the template cannot satisfy them without a protocol-specific setup (23).
- W-MISS/slither/access-control: slither missed access-control on 12 of 20 in-scope vulnerable versions.
- W-MISS/slither/bad-randomness: slither missed bad-randomness on 5 of 9 in-scope vulnerable versions.
- W-NO-SEPARATION/apex: apex raised on both versions in 4 of 5 pairs where it raised anything.
- W-NO-SEPARATION/weirdness: weirdness raised on both versions in 1 of 1 pairs where it raised anything.
- W-UNMAPPED/slither/bad-randomness/controlled-array-length: Slither detector controlled-array-length fires on 4 of 9 vulnerable bad-randomness versions (44%; 22% of other classes' versions) but is mapped to no class.
- W-UNMAPPED/slither/bad-randomness/deprecated-standards: Slither detector deprecated-standards fires on 5 of 9 vulnerable bad-randomness versions (56%; 20% of other classes' versions) but is mapped to no class.
- W-UNMAPPED/slither/other/constable-states: Slither detector constable-states fires on 3 of 3 vulnerable other versions (100%; 23% of other classes' versions) but is mapped to no class.
- W-UNMAPPED/slither/reentrancy/constable-states: Slither detector constable-states fires on 14 of 30 vulnerable reentrancy versions (47%; 19% of other classes' versions) but is mapped to no class.
- W-UNMAPPED/slither/reentrancy/controlled-array-length: Slither detector controlled-array-length fires on 19 of 30 vulnerable reentrancy versions (63%; 13% of other classes' versions) but is mapped to no class.
- W-UNMAPPED/slither/reentrancy/external-function: Slither detector external-function fires on 20 of 30 vulnerable reentrancy versions (67%; 29% of other classes' versions) but is mapped to no class.
- W-UNMAPPED/slither/reentrancy/low-level-calls: Slither detector low-level-calls fires on 29 of 30 vulnerable reentrancy versions (97%; 43% of other classes' versions) but is mapped to no class.
- W-UNMAPPED/slither/reentrancy/timestamp: Slither detector timestamp fires on 9 of 30 vulnerable reentrancy versions (30%; 13% of other classes' versions) but is mapped to no class.
- W-UNMAPPED/slither/time-manipulation/timestamp: Slither detector timestamp fires on 5 of 5 vulnerable time-manipulation versions (100%; 14% of other classes' versions) but is mapped to no class.
- W-UNMAPPED/slither/unchecked-call/calls-loop: Slither detector calls-loop fires on 11 of 52 vulnerable unchecked-call versions (21%; 2% of other classes' versions) but is mapped to no class.
- W-UNMAPPED/slither/unchecked-call/events-access: Slither detector events-access fires on 7 of 52 vulnerable unchecked-call versions (13%; 3% of other classes' versions) but is mapped to no class.
- W-UNMAPPED/slither/unchecked-call/external-function: Slither detector external-function fires on 29 of 52 vulnerable unchecked-call versions (56%; 26% of other classes' versions) but is mapped to no class.
- W-UNMAPPED/slither/unchecked-call/incorrect-modifier: Slither detector incorrect-modifier fires on 9 of 52 vulnerable unchecked-call versions (17%; 4% of other classes' versions) but is mapped to no class.
- W-UNMAPPED/slither/unchecked-call/low-level-calls: Slither detector low-level-calls fires on 45 of 52 vulnerable unchecked-call versions (87%; 35% of other classes' versions) but is mapped to no class.
- W-UNMAPPED/slither/unchecked-call/shadowing-local: Slither detector shadowing-local fires on 4 of 52 vulnerable unchecked-call versions (8%; 1% of other classes' versions) but is mapped to no class.
- W-UNMAPPED/slither/unchecked-call/shadowing-state: Slither detector shadowing-state fires on 7 of 52 vulnerable unchecked-call versions (13%; 1% of other classes' versions) but is mapped to no class.
- W-UNMAPPED/slither/unchecked-call/too-many-digits: Slither detector too-many-digits fires on 4 of 52 vulnerable unchecked-call versions (8%; 2% of other classes' versions) but is mapped to no class.
- W-UNMAPPED/slither/unchecked-call/unused-state: Slither detector unused-state fires on 4 of 52 vulnerable unchecked-call versions (8%; 3% of other classes' versions) but is mapped to no class.

### Lessons

- L-E-C1 (not established): apex-gift-filter/c1: graded insufficient (only 1 eval fixed version(s) where the baseline raises a violation; the preregistration needs 3). Sentinel: rejected (sample_size: 1 evaluation unit(s); the preregistered minimum is 3; duplicates: 1 unit(s), 1 distinct source(s) after collapsing identical code; contamination: 1 of 1 evaluation unit(s) were declared as seen by the author before registration (syn-initializer-reinit/fixed); beats_baseline: graded insufficient: only 1 eval fixed version(s) where the baseline raises a violation; the preregistration needs 3). Nothing is learned from this result yet.
- L-E-C2 (not established): slither-class-map/c1: graded insufficient (only 1 eval vulnerable versions in the mapped classes; the preregistration needs 5). Sentinel: insufficient evidence (sample_size: 1 evaluation unit(s); the preregistered minimum is 5; duplicates: 1 unit(s), 1 distinct source(s) after collapsing identical code; beats_baseline: graded insufficient: only 1 eval vulnerable versions in the mapped classes; the preregistration needs 5). Nothing is learned from this result yet.
- L-E-C3 (measured): T-AC-ROLE@2-candidate met its preregistered criteria on unseen evaluation entries (8 eval anchors measured, no supports on a fixed twin, no regression); Sentinel found no reason to reject it. Ready for the owner's review; nothing was promoted.

## 3. Hypotheses

5 hypotheses. Generating a hypothesis is not learning: only a graded result that Sentinel does not reject becomes a lesson.

### H-APEX-GIFT: graded: insufficient

1. Weakness: APEX raises value violations on fixed versions and does not separate a bug from its fix.
2. Evidence: apex raised something on 4 fixed version(s); apex raised on both versions in 4 of 5 pairs where it raised anything (4 cell(s) cited).
3. Engines affected: apex.
4. Suspected reason: the actor-value invariant ('the attacker never receives more ether than it sent') also breaks when another actor deliberately gives the attacker value (it names the attacker as beneficiary, then the attacker collects). A fix that guards the attacker's own path does not remove such gifts, so APEX fires on both versions.
5. Proposed improvement: apex-gift-filter/c1: do not raise an actor-value violation whose minimised path has a step by another actor that passes `attacker` as an argument (a filter over APEX's output; APEX itself unchanged).
6. Experiment: E-C1.
7. Baseline: apex-shadow/1 unchanged.
8. Examples: vulnerable `sb-access-control-incorrect-constructor-name1/vulnerable/Missing.withdraw`, `sb-access-control-incorrect-constructor-name2/vulnerable/Missing.withdraw`, `sb-access-control-incorrect-constructor-name3/vulnerable/Missing.withdraw`; fixed `syn-initializer-reinit/fixed/Pool.drain`, `syn-reentrancy-cross-function/fixed/Bank.withdrawAll`, `syn-unchecked-call-return/fixed/Payout.claim`.
9. Expected outcome: fewer fixed versions raised, the same pairs separated, no Foundry-supported APEX anchor lost.
10. Criteria (registered in `scripts/brain-cycle/prereg/stage3-experiments-1.json` before grading): success: ALL of: eval fixed versions raised: candidate < baseline; Foundry-supported APEX anchors removed = 0; eval pairs separated (vulnerable raised, fixed not): candidate >= baseline. Failure: any of: eval fixed versions raised: candidate >= baseline while baseline > 0; a Foundry-supported APEX anchor removed; eval pairs separated: candidate < baseline. Insufficient: fewer than 3 eval fixed versions where the baseline raises a violation (the result is then reported, not graded).

Result: **insufficient**. only 1 eval fixed version(s) where the baseline raises a violation; the preregistration needs 3.

Sentinel: **rejected**. sample_size: 1 evaluation unit(s); the preregistered minimum is 3; duplicates: 1 unit(s), 1 distinct source(s) after collapsing identical code; contamination: 1 of 1 evaluation unit(s) were declared as seen by the author before registration (syn-initializer-reinit/fixed); beats_baseline: graded insufficient: only 1 eval fixed version(s) where the baseline raises a violation; the preregistration needs 3.

### H-SLITHER-MAP: graded: insufficient

1. Weakness: Slither misses Library classes it has detectors for: slither missed access-control on 12 of 20 in-scope vulnerable versions; slither missed bad-randomness on 5 of 9 in-scope vulnerable versions; 18 unmapped detector(s) fire specifically on one class.
2. Evidence: Slither detector controlled-array-length fires on 4 of 9 vulnerable bad-randomness versions (44%; 22% of other classes' versions) but is mapped to no class; Slither detector deprecated-standards fires on 5 of 9 vulnerable bad-randomness versions (56%; 20% of other classes' versions) but is mapped to no class; Slither detector constable-states fires on 3 of 3 vulnerable other versions (100%; 23% of other classes' versions) but is mapped to no class; Slither detector constable-states fires on 14 of 30 vulnerable reentrancy versions (47%; 19% of other classes' versions) but is mapped to no class; Slither detector controlled-array-length fires on 19 of 30 vulnerable reentrancy versions (63%; 13% of other classes' versions) but is mapped to no class; Slither detector external-function fires on 20 of 30 vulnerable reentrancy versions (67%; 29% of other classes' versions) but is mapped to no class (105 cell(s) cited).
3. Engines affected: slither.
4. Suspected reason: the detector-to-class map (capabilities.ts) lists only detectors judged to be bug classes; some unmapped detectors (for example `timestamp`, `low-level-calls`) may still indicate a Library class in this corpus. They may equally be style signals that correlate with the corpus, not with the bug.
5. Proposed improvement: slither-class-map/c1: extra mappings derived mechanically on the development half only (preregistered rule), never used by the engine.
6. Experiment: E-C2.
7. Baseline: SLITHER_DETECTOR_CLASS unchanged.
8. Examples: vulnerable `sb-bad-randomness-blackjack/vulnerable/slither`, `sb-bad-randomness-blackjack/vulnerable/slither`, `sb-other-crypto-roulette/vulnerable/slither`; fixed none.
9. Expected outcome: if the signal is real: at least 3 added true positives on eval at 50% precision or better, none on fixed versions; if it is corpus correlation: precision below 50%.
10. Criteria (registered in `scripts/brain-cycle/prereg/stage3-experiments-1.json` before grading): success: ALL of: added true positives >= 3; precision of the added mappings >= 0.5; added false positives on fixed versions = 0. Failure: a mapping was derived and any pass condition is not met. Insufficient: no mapping derived on dev, or fewer than 5 eval vulnerable versions in the mapped classes.

Result: **insufficient**. only 1 eval vulnerable versions in the mapped classes; the preregistration needs 5.

Sentinel: **insufficient evidence**. sample_size: 1 evaluation unit(s); the preregistered minimum is 5; duplicates: 1 unit(s), 1 distinct source(s) after collapsing identical code; beats_baseline: graded insufficient: only 1 eval vulnerable versions in the mapped classes; the preregistration needs 5.

### H-FOUNDRY-ARGS: graded: pass

1. Weakness: the frozen templates could not be applied to 180 of 200 anchors; most often: the anchor takes parameters or is payable (T-UC-SEND@1 calls no-input, non-payable anchors only) (64); the anchor takes parameters (T-AC-ROLE@1 calls no-input anchors only) (35); the constructor takes parameters: the template cannot satisfy them without a protocol-specific setup (23).
2. Evidence: 35 access-control anchor(s) abstained with "the anchor takes parameters (T-AC-ROLE@1 calls no-input anchors only)" (180 cell(s) cited).
3. Engines affected: foundry.
4. Suspected reason: T-AC-ROLE@1 calls only anchors without inputs; most access-control anchors in the corpus take an address or an amount
5. Proposed improvement: T-AC-ROLE@2-candidate (existing, measurement only): the same frozen harness with the anchor's arguments filled by a fixed policy.
6. Experiment: E-C3.
7. Baseline: frozen T-AC-ROLE@1.
8. Examples: vulnerable `sb-access-control-fibonaccibalance/vulnerable/foundry#FibonacciBalance.withdraw`, `sb-access-control-arbitrary-location-write-simple/vulnerable/foundry#Wallet.UpdateBonusCodeAt`, `sb-access-control-incorrect-constructor-name1/vulnerable/foundry#Missing.IamMissing`; fixed none.
9. Expected outcome: at least 3 eval anchors measured, no would-be support on a fixed twin, no change where T-AC-ROLE@1 already applies.
10. Criteria (registered in `scripts/brain-cycle/prereg/stage3-experiments-1.json` before grading): success: ALL of: eval anchors measured >= 3; would_be supports on any fixed twin = 0; regressions = 0. Failure: any of: a would_be supports on a fixed twin; a regression; eval anchors eligible >= 3 and measured < 3. Insufficient: fewer than 3 eligible eval anchors.

Result: **pass**. 8 eval anchors measured, no supports on a fixed twin, no regression.

Sentinel: **accepted for the owner's review**.

Proposed only (no experiment built, nothing graded): 2.

- H-W-FIXED-FIRES-weirdness: weirdness raised something on 1 fixed version(s).
- H-W-NO-SEPARATION-weirdness: weirdness raised on both versions in 1 of 1 pairs where it raised anything.

## 4. Proposals

- Engine-improvement proposals from the Brain: not built yet (stage 4). None awaits your decision.
- Your decisions since the last run: none recorded (the decision record is built at stage 4).
- The Library's existing proposal list (phase 1 rule, unchanged):
  - P-LIB-01-arithmetic (arithmetic): not ready. Next: intake: seek arithmetic pairs (fix commit or reproduced test) from an approved source.
  - P-LIB-02-access-control (access-control): not ready. Next: intake: seek access-control pairs (fix commit or reproduced test) from an approved source.
  - P-LIB-03-bad-randomness (bad-randomness): not ready. Next: intake: seek bad-randomness pairs (fix commit or reproduced test) from an approved source.
  - P-LIB-04-denial-of-service (denial-of-service): not ready. Next: intake: seek denial-of-service pairs (fix commit or reproduced test) from an approved source.
  - P-LIB-05-time-manipulation (time-manipulation): not ready. Next: intake: seek time-manipulation pairs (fix commit or reproduced test) from an approved source.

## 5. Builds

- Building on your authorisation: not built yet (stage 4). No build is in progress.
- Forge candidates already on record:
  - C-H2-STATE-2: qualified-for-real-code-measurement. Next: a preregistered measurement on a development-pool repository whose selection checks S1-S7 all pass.
  - C-X-STATE-SEQUENCE-2: qualified-for-real-code-measurement. Next: a preregistered measurement on a development-pool repository whose selection checks S1-S7 all pass.
  - C-FUNCTION-ID-1: built. Next: write its qualification suite (synthetic twins and library pairs).
  - C-SELECTION-1: built. Next: write its qualification suite (synthetic twins and library pairs).

## 6. Grading

Every grade here is **auditable restriction, not isolated**: the grader runs in the same process as the cycle, under the preregistration `scripts/brain-cycle/prereg/stage3-experiments-1.json` (sha256 `761226c3c003…`), on the evaluation half of the Library (entries whose sha256 starts 8-f). Results are kept whether they pass or not.

- **E-C1** (apex-gift-filter/c1, for H-APEX-GIFT): **insufficient**. only 1 eval fixed version(s) where the baseline raises a violation; the preregistration needs 3.
  - Evaluation: fixed versions 3; fixed raised baseline 1; fixed raised candidate 1; vulnerable versions 59; vulnerable raised baseline 5; vulnerable raised candidate 4; pairs 3; pairs separated baseline 0; pairs separated candidate 0; foundry supported apex anchors removed 0.
  - Development (not graded): fixed versions 6; fixed raised baseline 3; fixed raised candidate 0; vulnerable versions 82; vulnerable raised baseline 10; vulnerable raised candidate 6; pairs 6; pairs separated baseline 1; pairs separated candidate 1.
- **E-C2** (slither-class-map/c1, for H-SLITHER-MAP): **insufficient**. only 1 eval vulnerable versions in the mapped classes; the preregistration needs 5.
  - Evaluation: added true positives 1; added false positives 29; added false positives on fixed 0; precision pct 3; precision at least half 0; vulnerable versions in mapped classes 1.
  - Development (not graded): added true positives 2; added false positives 33; added false positives on fixed 0; precision pct 6; precision at least half 0; vulnerable versions in mapped classes 2.
- **E-C3** (T-AC-ROLE@2-candidate, for H-FOUNDRY-ARGS): **pass**. 8 eval anchors measured, no supports on a fixed twin, no regression.
  - Evaluation: eligible anchors 13; measured 8; would be supports vulnerable 0; twin runs 2; would be supports fixed 0; regression checked 5; regressions 0; n: would be weakens (consequence not demonstrated) 3; n: would be inconclusive (attack not executed) 5; n: abstained: unsupported by model 5.
  - Development (not graded): eligible anchors 17; measured 4; would be supports vulnerable 1; twin runs 3; would be supports fixed 0; regression checked 15; regressions 0; n: would be weakens (consequence not demonstrated) 1; n: would be inconclusive (attack not executed) 1; n: would be supports (oracle fired) 1; n: would be weakens (mechanism rejected by contract) 1; n: abstained: unsupported by model 11; n: abstained: unsupported parameter 2.

## 7. Promotion

- Awaiting your promotion approval: none.
- Promoted this run: none. Nothing is ever promoted automatically.

## 8. Engines

Capability, coverage, reliability and limitations, per engine. Coverage and reliability are measured this run; capability and limitations are fixed descriptions.

- **Structural Analysis** (independence family: parser). Can: parses Solidity and raises findings for 7 classes (reentrancy, access control, initializer, delegatecall, unchecked call, selfdestruct, tx.origin) at a contract and function.
  - Coverage: ran or declined on 163 code versions (0 declined); raised something on 99 vulnerable and 0 fixed versions; practice pairs: 8 told apart, 0 raised on both, 2 on neither. Against the Library labels: access-control 18 caught, 3 missed; initializer 1 caught, 0 missed; reentrancy 26 caught, 7 missed; unchecked-call 54 caught, 0 missed.
  - Reliability: 0 failed result(s); every kept result passed the provenance checks.
  - Limitations: pattern rules over one parse; no execution; shares the parser family with Weirdness and APEX.
- **Slither** (independence family: slither). Can: Slither 0.11.3 in the sandbox, every default detector; detectors mapped to a class become leads, the rest are kept and counted.
  - Coverage: ran or declined on 163 code versions (8 declined); raised something on 94 vulnerable and 0 fixed versions; practice pairs: 7 told apart, 0 raised on both, 3 on neither. Against the Library labels: access-control 8 caught, 12 missed; bad-randomness 4 caught, 5 missed; reentrancy 30 caught, 0 missed; unchecked-call 52 caught, 0 missed.
  - Reliability: 0 failed result(s); every kept result passed the provenance checks.
  - Limitations: needs the verified tools image and a pinned solc the pragma accepts; no arithmetic detector for old Solidity.
- **Weirdness** (independence family: parser). Can: asks questions where a function differs from its peers (guard, co-write, bound, return, name and twin gaps).
  - Coverage: ran or declined on 163 code versions (0 declined); raised something on 44 vulnerable and 1 fixed versions; practice pairs: 0 told apart, 1 raised on both, 9 on neither.
  - Reliability: 0 failed result(s); every kept result passed the provenance checks.
  - Limitations: questions only, never findings; development only; same parser family as Structural and APEX.
- **APEX** (independence family: parser). Can: deploys each contract in its own interpreter and searches transaction sequences for broken value and state invariants (measurement only).
  - Coverage: ran or declined on 163 code versions (13 declined); raised something on 15 vulnerable and 4 fixed versions; practice pairs: 1 told apart, 4 raised on both, 5 on neither.
  - Reliability: 0 failed result(s); every kept result passed the provenance checks; repeat runs give identical raw bytes (timings removed).
  - Limitations: every violation is unvalidated; abstains on features it does not model (external calls, other contracts, arrays, hashing, structs); its value invariant also fires on deliberate gifts; same parser family as Structural and Weirdness.
- **Foundry** (independence family: execution). Can: compiles the version with the pinned solc and runs a frozen template test (T-AC-ROLE@1, T-UC-SEND@1, T-OVF-WRAP@1) twice on the original bytecode, offline: an independent execution check of another engine's lead.
  - Coverage: ran or declined on 99 code versions (80 declined); raised something on 1 vulnerable and 0 fixed versions; practice pairs: 0 told apart, 0 raised on both, 8 on neither, 2 not executed on both sides.
  - Reliability: 0 failed result(s); every kept result passed the provenance checks; repeat runs give identical raw bytes (timings removed).
  - Limitations: only three templates; anchors with parameters, payable anchors, constructors with parameters and contracts with no role getter are out of reach; a passing test shows the local defect, not live exploitability.

Engines that executed this run: **5 of 5**. An engine counts as executed on an entry only when it ran there or declined with its own reason; "not run" is never counted.

| engine | executed on | ran | declined | not run | failed |
|---|---|---|---|---|---|
| Structural Analysis | 153 of 1072 entries | 163 | 0 | 919: the entry stores no source code | 0 |
| Slither | 153 of 1072 entries | 155 | 8: compile_failed | 919: the entry stores no source code | 0 |
| Weirdness | 153 of 1072 entries | 163 | 0 | 919: the entry stores no source code | 0 |
| APEX | 153 of 1072 entries | 150 | 11: abstained_at_deployment; 2: no_entry_points | 919: the entry stores no source code | 0 |
| Foundry | 91 of 1072 entries | 19 | 1: input_invalid; 2: old_solidity_not_compiled; 77: unsupported_by_model | 919: the entry stores no source code | 0 |

Entries and code versions are different counts. "Executed on" counts Library entries; the other columns count results, one per code version, or one for an entry that stores no code. Of 1072 entries, 153 store code: 143 hold one version and 10 hold two (vulnerable and fixed), so 163 code versions were studied. The other 919 store no code.
Weirdness raises questions from its rules, for development only. A Weirdness flag is not a detected or reproduced vulnerability: reproduction is a separate standard (a Foundry test that demonstrates the issue). APEX output is measurement only: every APEX violation is unvalidated until Foundry or another family supports it.

Provenance: all 5410 engine results passed the checks (engine and tool versions, input hash, configuration hash, outcome, output hash).

Slither detectors that fired but map to no kind of bug, by the entry's kind (number of code versions). Counted only: what they mean is a stage 3 question.

| kind of bug | detectors not mapped (versions) |
|---|---|
| access-control | solc-version 23, naming-convention 10, low-level-calls 5, immutable-states 4, controlled-array-length 3, deprecated-standards 3, constable-states 2, external-function 2, incorrect-modifier 2, calls-loop 1, events-access 1, events-maths 1, missing-inheritance 1, tautology 1, timestamp 1, unused-state 1 |
| arithmetic | solc-version 16, naming-convention 4, constable-states 2, erc20-interface 1, external-function 1, tautology 1, timestamp 1, too-many-digits 1 |
| bad-randomness | solc-version 10, deprecated-standards 5, controlled-array-length 4, naming-convention 4, cache-array-length 2, constable-states 2, costly-loop 2, events-access 2, events-maths 2, timestamp 2, calls-loop 1, dead-code 1, erc20-interface 1, incorrect-modifier 1, shadowing-local 1, tautology 1, too-many-digits 1 |
| denial-of-service | solc-version 5, controlled-array-length 2, cache-array-length 1, costly-loop 1, timestamp 1 |
| front-running | solc-version 4, deprecated-standards 2, constable-states 1, events-maths 1, external-function 1, unused-state 1 |
| initializer | solc-version 2 |
| other | constable-states 3, solc-version 3, deprecated-standards 2, naming-convention 2, timestamp 2, boolean-equal 1, controlled-array-length 1 |
| reentrancy | solc-version 32, low-level-calls 31, naming-convention 24, external-function 20, controlled-array-length 19, constable-states 14, timestamp 9, deprecated-standards 7, erc20-interface 2, assembly 1, boolean-equal 1, constant-function-asm 1, incorrect-modifier 1, redundant-statements 1, shadowing-state 1, tautology 1, unused-state 1 |
| short-addresses | solc-version 1 |
| time-manipulation | solc-version 5, timestamp 5, deprecated-standards 2, naming-convention 2, constable-states 1, tautology 1 |
| unchecked-call | solc-version 54, low-level-calls 46, naming-convention 42, external-function 29, calls-loop 11, constable-states 11, deprecated-standards 11, incorrect-modifier 9, events-access 7, shadowing-state 7, controlled-array-length 5, events-maths 4, shadowing-local 4, too-many-digits 4, unused-state 4, timestamp 3, assembly 2, constant-function-asm 2, dead-code 2, boolean-equal 1, missing-inheritance 1, return-bomb 1, shadowing-builtin 1, unused-return 1 |

What Structural and Slither caught. "Caught" means the engine flagged a vulnerable version: labelled development files and our practice pairs.

| kind of bug | level | versions studied | Structural caught | Slither caught |
|---|---|---|---|---|
| reentrancy | insufficient evidence | 33 | 26 of 33 | 30 of 30 |
| access-control | insufficient evidence | 21 | 18 of 21 | 8 of 20 |
| initializer | insufficient evidence | 1 | 1 of 1 | 0 of 1 |
| unchecked-call | insufficient evidence | 54 | 54 of 54 | 52 of 52 |
| arithmetic | insufficient evidence | 16 | 0 of 16 | 0 of 15 |
| bad-randomness | insufficient evidence | 9 | 0 of 9 | 4 of 9 |
| denial-of-service | insufficient evidence | 6 | 0 of 6 | 0 of 5 |
| front-running | insufficient evidence | 4 | 0 of 4 | 0 of 4 |
| time-manipulation | insufficient evidence | 5 | 0 of 5 | 0 of 5 |
| short-addresses | insufficient evidence | 1 | 0 of 1 | 0 of 1 |
| other | insufficient evidence | 3 | 0 of 3 | 0 of 3 |

## 9. What the Brain cannot yet claim

- No improvement can be called successful: the Library has 0 real before-and-after pairs; each kind of bug needs at least 3.
- Practice pairs are written by us; they never count as real evidence. There are no real before-and-after pairs, so nothing here measures false alarms on real fixed code.
- No false-alarm rate is stated for any engine: that needs at least 30 safe real examples from 10 independent projects.
- A hypothesis is not knowledge, and a graded pass is not a promotion: the Brain records lessons only from graded results Sentinel did not reject, and only you can promote.
- Nothing here changes a production engine, promotes anything or runs on a live chain.
- This report is generated from the run's records by fixed templates, not by an AI.
