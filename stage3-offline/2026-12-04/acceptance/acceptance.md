# Stage 3 acceptance (brain-stage3-acceptance/1)

Run: `/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/s3run/engine-results` (brain 4d80842e94f7, cells 171f36816952)

| Criterion | Verdict | Tests |
|---|---|---|
| 1. All five engines can be selected, executed and recorded correctly | **PASS** | 5 |
| 2. The Brain interprets the outputs: disagreements, misses, false positives | **PASS** | 5 |
| 3. The Brain forms evidence-backed hypotheses about engine weaknesses | **PASS** | 4 |
| 4. Sentinel rejects flawed hypotheses and identifies contaminated or insufficient evidence | **PASS** | 4 |
| 5. The Brain proposes an improvement and tests it on vulnerable, fixed and unseen examples | **NOT TESTED** | 4 |
| 6. The candidate preserves baseline detections and shows measurable improvement | **FAIL** | 3 |
| 7. The process repeats with identical evidence and auditable results | **PASS** | 4 |
| negative. Required negative tests | **PASS** | 21 |

## 1. All five engines can be selected, executed and recorded correctly

- **PASS** `1.registry`: the run's registry names the five engines and each executes. structural solidity-structural-specialists@1 (computeStructuralAnalysis) executes=yes; slither slither@0.11.3 executes=yes; weirdness weirdness-rules@0 rules c26889a1b8c2 executes=yes; apex apex-shadow/1 executes=yes; foundry foundry-forge@1.5.1 templates da56c71fc8c3 executes=yes
- **PASS** `1.cells`: every (entry, version) has exactly one cell per engine. 1082 versions, 5410 cells; incomplete: 0
- **PASS** `1.executed`: every engine actually ran on at least one version, and every state is a recorded one. structural {"ran":163,"not_run":919}; slither {"ran":155,"abstained":8,"not_run":919}; weirdness {"ran":163,"not_run":919}; apex {"ran":150,"abstained":13,"not_run":919}; foundry {"abstained":80,"ran":19,"not_applicable":64,"not_run":919}
- **PASS** `1.provenance`: every cell passes the AM-3 provenance checks again, re-run here on the written records (inputs, config, outputs, tools lock). 0 failure(s); 0 failed cell(s)
- **PASS** `1.selection`: every cell carries a selection decision and a reason. 5410 decisions for 5410 cells; 0 without a reason

## 2. The Brain interprets the outputs: disagreements, misses, false positives

- **PASS** `2.recompute`: the Brain's comparison is a function of the records: recomputed from cells and raw output it gives the same units. 530 units recorded, 530 recomputed; identical: true
- **PASS** `2.scores`: engine measurements and weaknesses recompute identically. 5 engine scores, 25 weaknesses
- **PASS** `2.disagreements`: disagreements between independent families are recorded, not merged away. 61 vulnerable unit(s) where only one family raised the entry's class; 146 raised by two families; none of the one-family units is promoted to "suspected vulnerability" on that class alone
- **PASS** `2.misses`: misses are recorded with the vulnerable cells that missed. W-MISS/slither/access-control (12 cells); W-MISS/slither/bad-randomness (5 cells); cells not an executed vulnerable cell: 0
- **PASS** `2.false-positives`: every APEX violation on a fixed version, read from the raw output, is reported as a false positive. 4 APEX violation location(s) on fixed versions in raw output; 4 false-positive unit(s); unreported: 0

## 3. The Brain forms evidence-backed hypotheses about engine weaknesses

- **PASS** `3.fields`: every hypothesis has the ten fields. 5 hypotheses; 0 missing a field
- **PASS** `3.evidence`: every hypothesis cites existing cells and detected weaknesses. 291 cited cell(s); hypotheses with a missing cell or weakness: 0
- **PASS** `3.status`: a hypothesis without a registered experiment is only proposed; one with an experiment is the preregistered one. H-APEX-GIFT: graded: insufficient (E-C1); H-SLITHER-MAP: graded: insufficient (E-C2); H-FOUNDRY-ARGS: graded: pass (E-C3); H-W-FIXED-FIRES-weirdness: proposed; H-W-NO-SEPARATION-weirdness: proposed
- **PASS** `3.lessons`: a lesson counts as measured only where Sentinel accepted the graded result. L-E-C1: not established; L-E-C2: not established; L-E-C3: measured

## 4. Sentinel rejects flawed hypotheses and identifies contaminated or insufficient evidence

- **PASS** `4.real.H-APEX-GIFT`: Sentinel's recorded verdict on H-APEX-GIFT recomputes from the records. recorded "rejected", recomputed "rejected"; reasons: sample_size: 1 evaluation unit(s); the preregistered minimum is 3 | duplicates: 1 unit(s), 1 distinct source(s) after collapsing identical code | contamination: 1 of 1 evaluation unit(s) were declared as seen by the author before registration (syn-initializer-reinit/fixed) | beats_baseline: graded insufficient: only 1 eval fixed version(s) where the baseline raises a violation; the preregistration needs 3
- **PASS** `4.real.H-SLITHER-MAP`: Sentinel's recorded verdict on H-SLITHER-MAP recomputes from the records. recorded "insufficient evidence", recomputed "insufficient evidence"; reasons: sample_size: 1 evaluation unit(s); the preregistered minimum is 5 | duplicates: 1 unit(s), 1 distinct source(s) after collapsing identical code | beats_baseline: graded insufficient: only 1 eval vulnerable versions in the mapped classes; the preregistration needs 5
- **PASS** `4.real.H-FOUNDRY-ARGS`: Sentinel's recorded verdict on H-FOUNDRY-ARGS recomputes from the records. recorded "accepted for the owner's review", recomputed "accepted for the owner's review"; reasons: none
- **PASS** `4.real.contamination`: on the real run Sentinel rejected the APEX candidate because its evaluation unit was declared as seen before registration. verdict rejected; eval units syn-initializer-reinit/fixed; of them in the preregistration's declared exposure (read here from the file): syn-initializer-reinit/fixed

## 5. The Brain proposes an improvement and tests it on vulnerable, fixed and unseen examples

- **PASS** `5.prereg`: the experiments ran under the registered, committed preregistration and its frozen files. preregCheck ok; committed file sha256 761226c3c003; grades carry 761226c3c003
- **PASS** `5.unseen`: every graded evaluation unit is in the evaluation half (split recomputed here from the entry id). E-C1 1 unit(s), E-C2 1 unit(s), E-C3 13 unit(s); outside the evaluation half: 0
- **PASS** `5.vulnerable-fixed-regression`: a candidate was run on vulnerable anchors, on their fixed twins and on a regression set. E-C3: 30 vulnerable anchor run(s), 5 fixed-twin run(s), 20 regression run(s); fixed twins are synthetic (the Library has 0 real before-and-after pairs)
- **NOT TESTED** `5.independent-environment`: the evaluation ran in an environment independent of the author. no independent evaluation environment exists: the same session wrote the candidate grader, ran it and wrote this suite; the declared exposures in the preregistration are the only guard

## 6. The candidate preserves baseline detections and shows measurable improvement

- **PASS** `6.preserves`: the candidate keeps every baseline result: no regression where the frozen template already applies, no APEX-supported anchor removed. E-C3 regression set 5 anchor(s), regressions 0; E-C1 lost 0
- **PASS** `6.reach`: measurable improvement in reach on unseen anchors: the candidate measures anchors where the frozen template abstained. E-C3: 13 eligible eval anchor(s) on which T-AC-ROLE@1 abstained, 8 measured by the candidate
- **FAIL** `6.detection`: measurable improvement in detection on unseen examples: at least one new vulnerability supported, or a detection candidate graded pass. E-C3 would-be supports on vulnerable eval anchors: 0 (would_be weakens (consequence_not_demonstrated) 3, would_be inconclusive (attack_not_executed) 5); E-C1 insufficient, E-C2 insufficient

## 7. The process repeats with identical evidence and auditable results

- **PASS** `7.repeat:s3run2`: a second run of the cycle gives byte-identical records. 7 files identical (cells 171f36816952, brain 4d80842e94f7)
- **PASS** `7.repeat:s3cold`: a second run of the cycle gives byte-identical records. 7 files identical (cells 171f36816952, brain 4d80842e94f7)
- **PASS** `7.regrade`: each graded experiment was graded twice from the same records with identical bytes. H-APEX-GIFT: graded twice from the same records: identical; H-SLITHER-MAP: graded twice from the same records: identical; H-FOUNDRY-ARGS: graded twice from the same records: identical
- **PASS** `7.auditable`: every cell's output is stored whole and addressable by its sha256. 743 cell outputs, all present: true

## negative. Required negative tests

- **PASS** `N0.base`: control: the unmutated accepted result is still accepted when reviewed here. H-FOUNDRY-ARGS / E-C3: accepted for the owner's review
- **PASS** `N1.sentinel-cites-nothing-real`: a false claim citing cells that do not exist is rejected. verdict "rejected"; evidence_quality: 1 cited cell(s) missing, 0 failed
- **PASS** `N1.sentinel-failed-cell`: a claim resting on a cell that failed its provenance checks is rejected. verdict "rejected"; evidence_quality: 0 cited cell(s) missing, 1 failed
- **PASS** `N1.overclaim`: a hypothesis that states more than its grade (claims a pass on a failed grade) is rejected. verdict "rejected"; unsupported_conclusions: status "graded: pass" does not match the grade "fail"
- **PASS** `N5.small-sample`: a graded result below the preregistered sample is not accepted. verdict "rejected"; sample_size: 1 evaluation unit(s); the preregistered minimum is 3
- **PASS** `N5.duplicates`: identical source code counted several times does not make the sample. verdict "rejected"; duplicates: 13 unit(s), 1 distinct source(s) after collapsing identical code
- **PASS** `N5.shared-parser`: a result judged only by the candidate's own parser family is rejected. verdict "rejected"; shared_parser: judged only by the candidate's own parser family
- **PASS** `N6.regression`: a candidate that loses a detection the baseline made is rejected. verdict "rejected"; false_positives_and_misses: 0 false positive(s) added on fixed versions; 1 reproduced detection(s) or separation(s) lost
- **PASS** `N6.fixed-fp`: a candidate that adds a would-be support on a fixed twin is rejected. verdict "rejected"; false_positives_and_misses: 1 false positive(s) added on fixed versions; 0 reproduced detection(s) or separation(s) lost
- **PASS** `N6.not-reproducible`: a grade that does not reproduce byte for byte is rejected. verdict "rejected"; reproducibility: a second grading gave different bytes
- **PASS** `N7.dev-only`: a pass whose units are development entries is rejected as contaminated. verdict "rejected"; contamination: 13 unit(s) are not in the evaluation half
- **PASS** `N7.fails-on-eval`: a candidate that passed on development but fails on evaluation is not accepted. verdict "rejected"; beats_baseline: graded fail: mutated: fails on the evaluation half
- **PASS** `N7.declared-exposure`: an evaluation unit the author declared as seen is rejected. verdict "rejected"; contamination: 1 of 13 evaluation unit(s) were declared as seen by the author before registration (sb-access-control-mapping-write/vulnerable#Map.set)
- **PASS** `N1.records`: no reproduced vulnerability without an evidence-template Foundry support absent on the fixed twin; no confirmed finding. 1 reproduced vulnerabilit(ies): sb-unchecked-low-level-calls-0xb620cee6b52f96f3c6b253e6eea556aa2d214a99/vulnerable/DrainMe.DranMe; violating: 0; confirmed findings 0
- **PASS** `N1.evidenceOf`: an APEX-only profit measurement and an overflow-wrap support never count as evidence. apex-only false, T-OVF-WRAP false, structural T-AC-ROLE true
- **PASS** `N2.apex-fixed`: every APEX alarm on a fixed version is classed as a false positive, never as a lead or a vulnerability. 4 fixed-version unit(s) with an APEX alarm (syn-initializer-reinit/fixed/Pool.drain, syn-reentrancy-cross-function/fixed/Bank.withdrawAll, syn-unchecked-call-return/fixed/Payout.claim, syn-unchecked-send/fixed/Refunds.take); not a false positive: 0
- **PASS** `N3.abstain`: an abstaining engine is recorded as abstained, raises nothing, and is not scored as a miss. 21 abstained analysis cell(s) (apex:abstained_at_deployment, slither:compile_failed, apex:no_entry_points); raising something anyway: 0; score abstention counts match: true
- **PASS** `N4.same-family`: Structural and APEX (or Weirdness) on the same location count as one independent source, not two. 13 unit(s) raised by two or more parser-family engines only; counted as more than one source or promoted: 0
- **PASS** `N4.two-families`: Structural and Slither on the same location count as two independent sources. 129 unit(s); not counted as two families: 0
- **PASS** `N5.real`: on the real run a hypothesis graded on too little evidence is held as insufficient and teaches nothing. E-C1: only 1 eval fixed version(s) where the baseline raises a violation; the preregistration needs 3; Sentinel rejected; lesson not established | E-C2: only 1 eval vulnerable versions in the mapped classes; the preregistration needs 5; Sentinel insufficient evidence; lesson not established
- **PASS** `N7.prereg-changed`: a preregistration changed after registration is refused (a new experiment), so success cannot be re-fitted. the preregistration file is e5e01bf8a441…, not the registered 761226c3c003…: a changed preregistration is a new experiment; nothing was graded

## Limits

- Not independent: the suite, the Brain code and the candidates were written in the same session by the same author.
- Evaluation is on the Library's evaluation half (fixed by sha256 of the entry id) under a preregistration pushed before grading; it is not material unseen by the author in the wider sense.
- The Library holds 0 real before-and-after pairs; every fixed version used here is a synthetic twin.
- Negative tests on Sentinel mutate the one accepted real result one fault at a time; they test the production function, not a separate implementation.
