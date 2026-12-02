# Weirdness Engine v0: preregistered local measurement

**What this is.** This is the first measurement of a deterministic anomaly engine. Weirdness asks "why is X different from Y?" and
runs inside the shared pipeline, on public teaching repositories, in local development only. **Nothing here is a discovery
claim, nothing is a bounty submission, and no paid AI or model API was used.** Every Weirdness output is a tier-1 vulnerability
hypothesis (a question). Where noted, a few were also reproduced (tier 2). Tier 3, a valid bounty submission, does not arise anywhere.

Pipeline vocabulary used throughout: **Discovery → Hypothesis → Independent challenge → Reproduction → Evidence → Classification
→ (potential bounty submission)**. Weirdness only performs Discovery → Hypothesis. The other stages are other engines.

| | |
|---|---|
| preregistration | `552f4d504500bf6fe36c5e85cb1c8eff6c59735e` ("PREREGISTRATION: Weirdness v0", 2026-11-28T23:51:03Z), [PREREGISTRATION.md](../../../apps/api/src/engine/weirdness/PREREGISTRATION.md), `RULES_SHA256 c26889a1…` |
| first target run | crytic, step `weirdness_questions` created 2026-11-28T23:54:04Z, **after** the preregistration commit. The run outputs were committed later, at `28d3ae0`, on top of it |
| rules | `apps/api/src/engine/weirdness/rules.ts` (W1–W5b), unchanged since the preregistration |
| pipeline steps | `apps/api/src/engine/weirdness/steps.ts`: `weirdness_questions` (generator) and `weirdness_challenge` (evaluator), appended to a finished `repository_research` run by `scripts/local-research-demo.ts --weirdness` |
| identity | `weirdness-rules@0`, family `weirdness-anomaly`, **substrate `agentsmith-solidity-parser`**. Draft row `db/drafts/w0-weirdness-identity`, applied to the disposable databases only |
| scorecard | `scripts/weirdness-scorecard.ts` → [scorecard.json](scorecard.json) |

## Runs

| set | target | how | result |
|---|---|---|---|
| P, N1, H1 | `crytic/not-so-smart-contracts` @ `020dbdb` (47 files) | full demo with the same flags as local-real-run-2 (`--slither-scan --apex-shadow`), plus `--weirdness` | run `dc93979e…` succeeded in 43 s. 120 hypotheses = 35 structural + 58 Slither + **27 Weirdness**. Weirdness stage 9.7 s, 8 Foundry attempts. [crytic/](crytic/) |
| H2 | `smartbugs/smartbugs-curated` @ `230e649` (143 dataset files) | full demo, `--slither-scan --weirdness`. APEX is not approved for this target | run `cdb79d91…` succeeded in 199 s. 677 hypotheses = 193 structural + 383 Slither + **101 Weirdness**. Weirdness stage 17 s, 17 Foundry attempts. [smartbugs/](smartbugs/); the 7 MB dossier was not committed |
| N2 | `eval/dev/contracts` (5 files, labelled) | pure mode (the same rule function on `buildProtocolModel` + `buildSharedModel`) | 5 questions |
| N3 | forge-std 1.9.7 @ `77041d2` (28 files, tools image) | pure mode | 0 questions |

**Disclosures.**
- **The first H2 run abstained, by design.** Its shared model (`36aa1c34…`) is larger than one blob and was never stored, so
  Weirdness could not read it by hash. The record is [smartbugs/weirdness-first-run-abstained.json](smartbugs/weirdness-first-run-abstained.json).
- I then added an **integration fix, not a rule change** (`cf22741`). It re-derives the model from the sealed sources and uses it
  only when BOTH the re-derived hashes equal the hashes the analysis step recorded. They did. The step output records
  `read: "re_derived"`. No rule or threshold changed, so H2 remains held-out.
- The same unstored-model condition means **Slither recorded no lead keys on H2**. This is a pipeline gap found here. The scorecard
  falls back to Slither's own lead list. The `investigation.relation` that the questions step records on H2 therefore covers
  structural leads only.
- The draft identity row was applied only to the demo's disposable databases (created and dropped by the demo). No migration in
  `db/migrations` was touched.
- The Foundry steps ran in direct mode on the verified tools image (`scripts/tools-image.sh`, image `5ef8a654…`).

## The rules (as preregistered)

| rule | question |
|---|---|
| W1 guard gap | Why does F lack guard x, when most comparable functions have it? Comparable means sharing a written non-mapping state variable, or sharing a leading verb |
| W2 co-write gap | Why does F update a without b, when ≥ 2 functions (≥ 66% of a's writers) update both? |
| W3 bound gap | Why is this add/sub/mul on v unbounded, when another function bounds it (with SafeMath or a guard)? |
| W4 return outlier | Why is this send/call result ignored, when sites in the same contract (else file, else snapshot) check theirs? |
| W5a name contradiction | Why does a withdraw/claim/refund-named function move value without any state change? |
| W5b twin divergence | Why does F differ from its `_safe`/`_fixed`/`secure` twin in guards, bounds, call checks or write ordering? |

## Per-engine contribution scorecard

Column definitions:
- **found**: hypotheses in the set.
- **unique**: no other engine raised the same contract and function anywhere in the run.
- **survived (x)**: `supports` from a CROSS-family or cross-substrate evaluator. For Weirdness and structural that is only Foundry;
  for Slither it is also the parser validators.
- **corr (same)**: `supports` from a same-substrate evaluator. This is corroboration, not independence.
- **reproduced**: Foundry `supports`, or a measurement whose oracle fired, out of the attempts.
- **weakened**: weakened by a validator or by Foundry.
- **noise**: weakened, plus questions on negative controls, plus (H2) off target.

Structural and Slither reproduction on crytic is the stage-4 result of local-real-run-2 (same commit). It was not re-run.

**P (positives, development, known answers: mechanism only).**

| engine | found | unique | survived (x) | corr (same) | reproduced | weakened | noise |
|---|---|---|---|---|---|---|---|
| structural | 1 | 0 | 1 | 1 | 1/1 | 0 | 0 |
| Slither | 1 | 0 | 1 | 0 | 1/1 | 0 | 0 |
| APEX (measurement) | 1 | 0 | 0 | 0 | 1/1 | 0 | 0 |
| **Weirdness** | 3 | 0 | 1 | 1 | **3/3** | 0 | 0 |

- `SecureAuction.withdraw`: W4 (low, file scope: `DosAuction.bid` checks its send). Same statement as the structural and Slither
  leads. Both the unchecked-call validator and T-UC-SEND support it.
- `Overflow.add`: W3 (medium) and W5b (bound twin `safe_add`). T-OVF-WRAP is a measurement, and its oracle fired. Only APEX
  raised this function before, and APEX output is never stored. **The Weirdness W3 question is the first stored hypothesis on
  `Overflow.add`.**

**N1 (crytic safe twins and fixed versions: 5 functions).**

| engine | found | noise |
|---|---|---|
| structural | 0 | 0 |
| Slither | 1 (`reentrancy-unlimited-gas` on `withdrawBalance_fixed_2`) | 1 |
| APEX | 0 | 0 |
| **Weirdness** | **0** | 0 |

**N2 (eval/dev).** Weirdness raised 5 questions, **all 5 on functions labelled vulnerable**: `setOracleOpen` (W1 high), `setFeeOpen`
(W1 low), `addMinter` (W1 low), `Misc.ignored` (W4 medium) and `ModArg.setOtherWrongArg` (W1 medium). It raised **0 on the 14
negative functions**. That is recall 5/14, with no false positive.

**N3 (forge-std).** 0 questions.

**H1 (crytic held-out files; partially contaminated, no line-level ground truth).**

| engine | found | unique | survived (x) | corr (same) | reproduced | weakened |
|---|---|---|---|---|---|---|
| structural | 33 | 15 | 0 | 5 | 0/1 | 1 |
| Slither | 54 | 20 | 0 | 0 | 0/0 | 0 |
| APEX | 2 | 1 | 0 | 0 | 0/1 | 0 |
| **Weirdness** | 23 | 16 | 0 | 1 | 0/5 (5 template abstentions) | 0 |

The 16 unique questions sit on 12 functions:
- 5 W5a: owner sweeps and honeypot payouts (`Multiplicator.withdraw`, `Test1.withdraw`, `Missing.withdraw`, `ManagedAccount.payOut`,
  `CrowdFundBad.refundDos`);
- 8 W2 and 1 W1 on `WalletLibrary` (changeOwner, changeRequirement, setDailyLimit, resetSpentToday, execute), all unchallenged;
- `OpenAddressLottery.participate` (W1), which is public by design (noise by inspection);
- `TokenCreation.createTokenProxy` (W4; Foundry abstained, old Solidity).

**H2 (smartbugs-curated, clean held-out, ground truth `vulnerabilities.json` opened only after the runs).**

| engine | found | unique | survived (x) | corr (same) | reproduced | weakened | noise | on target |
|---|---|---|---|---|---|---|---|---|
| structural | 193 | 73 | 0 | 44 | 0/0 | 4 | 90 (0.47) | 106 |
| Slither | 383 | 235 | 5 | 0 | 0/0 | 45 | 254 (0.66) | 154 |
| **Weirdness** | 101 | 60 | 1 | 2 | 1/17 | 1 | **81 (0.80)** | 20 |

| Weirdness rule (H2) | questions | on target | unique | unique and on target |
|---|---|---|---|---|
| W1 | 18 | 2 | 3 | 0 |
| W2 | 43 | 2 | 37 | 0 |
| W3 | 3 | 0 | 3 | 0 |
| W4 | 6 | **5** | 0 | 0 |
| W5a | 31 | 11 | 17 | **2** |
| W5b | 0 | — | — | — |

**Combination effect (H2).**
- 169 functions contain a documented vulnerable line. Structural and Slither together reach 131 of them; adding Weirdness reaches
  **133**.
- The two added functions are:
  - `wallet_02_refund_nosub.sol: Wallet.refund`. The W5a question is "a refund that transfers value without recording any state
    change". **That is exactly the documented bug** (the refund never subtracts the balance).
  - `send_loop.sol: Refunder.refundAll`. W5a also fires here, but it asks the wrong question: the documented issue is DoS by a send
    loop. It is on target by line, not by mechanism.
- On crytic, adding Weirdness changed what was stored (`Overflow.add` is now a registered hypothesis with a fired measurement). It
  did not change what was validated: every Weirdness question that was supported was already raised by structural or Slither.

## Where engines challenged or complemented each other in these runs (none manufactured)

- **Complement, explaining a known lead from a new angle.**
  - `WalletLibrary.initMultiowned` (Parity). W1 high: it lacks `onlymanyowners`, which its comparable functions carry. This is the
    same statement as the structural `initializer` lead. No validator covers that modifier, so the question stays open.
  - `Rubixi.DynamicPyramid`. W1: it lacks `onlyowner`. Same statement as the structural access-control lead (the wrong constructor
    name).
- **Complement, Weirdness alone.** `Wallet.refund` (H2, above). `Overflow.add` against structural and Slither (they are silent),
  where it agrees with APEX at the function level only.
- **Cross-family reproduction of a Weirdness question.** `DrainMe.DranMe` (H2). W1, same statement as structural. The parser
  validator supports it, and **T-AC-ROLE supports it** (`oracle_fired`): tier 2, a reproduced technical issue. It is not unique.
- **Challenge against Weirdness (negative retained).**
  - `daoPOLSKAtokens.setBonusCreationRate` (H2, W1 low) was **weakened** by the access-control validator. It is kept with its
    evaluation.
  - On `Unprotected.changeOwner`, the validator supports W1 while Foundry abstains (`unsupported_by_model`). The two challengers do
    not agree on whether the question can be tested.
- **Same function, different question, no agreement.**
  - `CEOThrone.withdraw` (KOTH). APEX's would-be counterexample is profit. Weirdness W5a asks why a payout writes no state. In
    run 2, Foundry showed that APEX's path is rejected by `onlyOwner`. The Weirdness question is about an owner sweep that is
    intended, so neither engine supports the other.
  - `RaceCondition.buy`. W1 sits beside structural access-control and three Slither leads, with different mechanisms; nothing is
    merged.
- **Weirdness never weakened another engine's lead.** It has no evaluator role, by design: no engine self-evidences, and Weirdness
  does not judge others in v0.

## Every discovery's record: where each element is kept, for three questions

| element | (a) crytic `SecureAuction.withdraw` W4 | (b) H2 `Wallet.refund` W5a | (c) H2 `daoPOLSKAtokens.setBonusCreationRate` W1 |
|---|---|---|---|
| originating engine | `hypotheses.generator_kind/id/version` = deterministic_rule / weirdness-rules / 0; family `weirdness-w4`; `produced_by_step_id` → `weirdness_questions` (its output repeats the identity, rules hash and preregistration commit) | same, family `weirdness-w5a` | same, family `weirdness-w1` |
| supporting evidence | one hash-verified primary `evidence_spans` row (auction.sol:51). The comparison set (DosAuction.bid:16) is **only in the step output** (`question.comparison_set`, `evidence`), not stored as spans | primary span on the transfer line; comparison set empty (W5a has none) | primary span; comparison set in the step output |
| contradictory evidence | none recorded | none recorded | the `hypothesis_evaluations` row `execution-challenge-access-control: weakens`, with its provenance blob. **Missing:** no `contradicts` (P1/P2 not implemented); intended design is listed only as `alternative_explanations` |
| independent verification | `evaluation_independence` view; the scorecard applies the substrate rule. **Defect:** with the draft row, the view labels the parser validator's `supports` as `cross_family`, because 0016 has no substrate column. The validator shares Weirdness's parser, so this is corroboration on one substrate | `no-independent-validator: inconclusive` (abstention) | the parser validator's weakens, labelled `cross_family` by the view (same defect) |
| reproduction | `weirdness_challenge.output.foundry[]`: T-UC-SEND, `supports`, `oracle_fired`, test sha256. **Only in step output**, not an evaluation row (by design here) | not attempted (no template for W5a) | T-AC-ROLE abstained (`unsupported_by_model`) |
| confidence and limitations | `question.strength` (low) in the step output and in the claim text; `required_checks`, `alternative_explanations` on the hypothesis row. **Missing:** per-question limitations (the rule-level ones are only in PREREGISTRATION.md) | medium | low |
| investigation history | `hypothesis_events` (registered, evaluation_recorded); scheme-2 lead key in `weirdness_questions.output.lead_keys`; `investigation.relation = same_statement` with the structural and Slither leads. **Missing:** the dossier was built before the Weirdness steps, so its investigations do not include the questions; no `research_decisions` row (drafts 0009/0010 not applied in this run) | `relation: none` (Slither keys missing on H2, see the disclosures) | `relation: none` |

## Predictions vs results

| # | prediction | result |
|---|---|---|
| 1 | SecureAuction.withdraw: W4 low, file scope; validator and T-UC-SEND support; not unique | **as predicted** |
| 2 | Overflow.add: W3 medium and W5b medium; unique against structural and Slither, not against APEX; T-OVF-WRAP fired | **as predicted** |
| 3 | N1: 0 questions; withdrawBalance gets W5b effects_first | **as predicted** |
| 4 | N2: ≤ 2 false positives | **0** |
| 5 | N3: ≥ 1 question | **wrong: 0** |
| 6 | H2: W4 on target ≥ 50%, W2 < 30%; most questions W4 and W1; unique on-target mainly W1 and W3 | W4 5/6 and W2 2/43 **as predicted**; the composition was **wrong** (W2 and W5a dominate), and the unique on-target questions are **W5a only** |
| 7 | H2 noise > 50% | **0.80** |
| 8 | verdict: inconclusive | **"mostly noise" by the preregistered thresholds**: noise 0.802 > 0.8, and 2 < 3 unique on-target questions. This is borderline |

## Technical success

**Yes.**
- The rules run deterministically on every set.
- The questions reach the pipeline as hypotheses, with hash-verified spans, scheme-2 lead keys, and recorded relations to other
  engines' leads.
- The stored model is read by hash; an unstored model is re-derived with both hashes checked.
- A separate evaluator step challenged every question: execution validators where a class fits, `no-independent-validator`
  otherwise, and Foundry where a template fits. Every outcome is retained, including weakened questions and the many that no validator can challenge.
- 128 questions in total, with no crash and no lost question.
- The structural evaluation totals are unchanged (see Verification).

## Architectural success

**Partial.**
- **Genuinely different questions exist, but few.** On H2 there are 2 unique on-target questions out of 101; one of them
  (`Wallet.refund`) explains the documented bug.
- **Its negative controls are clean** (0 on N1 and N2, 0 on forge-std). Its precision problem is breadth on vulnerable corpora:
  W2 (co-write gaps) and W5a (owner sweeps) produce most of the noise.
- **Independent challenge is weak.** Only 1 of 101 H2 questions survived a cross-substrate challenge (Foundry on DrainMe). 17 of
  101 had a template at all; the rest stay open. Parser validators share Weirdness's substrate, so their support is corroboration.
- **W4 is precise (5/6) but never unique.** Slither and structural already ask it.

## Verdict

**Mostly noise, by the preregistered rule (borderline: noise 0.802 against the 0.8 threshold).** Weirdness v0 contributes a small
amount of genuinely different intelligence: the W5a refund question, and the first stored hypothesis on `Overflow.add`. Most of its
output is W2 and W5a breadth that no validator can challenge. It is not yet worth running unattended. A W2/W5a revision would be a
v1 with its own preregistration and a new held-out set. It must not be a post-hoc edit of v0, because the H2 results would then
stop being held-out.

## Post-hoc changes

- **None to the rules or thresholds.**
- The integration fix `cf22741` (re-derived model, both hashes checked) was made after the first H2 run abstained. It changes how
  the model is read, not what the rules compute.
- The scorecard's Slither lead fallback was added while writing the scorecard. It changes the baseline's counting, not Weirdness.
- A pre-existing test failure at `df18e2c` was fixed (`build-output.test.ts` read a Solidity import inside a template literal as a
  JS import).

## Designed vs implemented

| | status |
|---|---|
| rules W1–W5b, deterministic, preregistered | implemented |
| `weirdness_questions` and `weirdness_challenge` steps; hypotheses, spans, lead keys, investigation relation | implemented (local demo, direct mode) |
| identity row in 0016 | **draft only** (`db/drafts/w0-weirdness-identity`); not in `ANALYSIS_IDENTITIES` |
| substrate-aware independence (parser validators are not independent of Weirdness) | **designed**: applied in the scorecard; the DB view overclaims (see the record table) |
| Foundry results as evaluations | not done (records only; no `contradicts`; P1/P2 not implemented) |
| questions inside the dossier's investigations | not done (the dossier precedes the Weirdness steps) |
| Weirdness as an automatic `repository_research` stage | **not done**; see below |

**What would have to change for Weirdness to run automatically in a real `repository_research` run.** This is not small, so it was
not done here:
1. a run-plan flag and the two step keys in `createRepositoryResearchRunIn`, after `challenge_leads` and before `build_dossier`, so
   that the dossier groups the questions;
2. dispatch of the two step keys in the direct worker (`worker-runtime.ts`) and in option D. The remote worker has no database
   credential, so the API would compute the questions itself, as it does for the challenge (D1), and expose them on the worker API
   with run-scoped authorisation;
3. promotion of the identity row as a numbered migration, mirrored in `ANALYSIS_IDENTITIES`, plus a substrate rule in 0016's views
   (or the parser family for Weirdness), so `cross_family` is never claimed for a parser validator;
4. Slither lead keys and the Weirdness model read on runs whose shared model exceeds one blob (store it in chunks, or re-derive
   with a hash check in both);
5. a per-run question cap and budget accounting, because W2 grows quadratically with the state variables (1,702 pairs considered
   on H2).

## Limitations

- The positives are known answers: they show the mechanism, not discovery power.
- H1 is partially contaminated and has no ground truth.
- The H2 labels are incomplete (about one category per file), so "off target" is an upper bound on noise.
- N2 and N3 ran in pure mode, not through the HTTP pipeline. N3 is library code, mostly internal functions, which Weirdness does
  not consider.
- W4 sees only direct call sites, not results checked through helpers. W3 ignores guards inside modifiers. Local shadowing is not
  modelled.
- Foundry templates fit few questions, and many 0.4 contracts abstain.

## Verification (at `28d3ae0`, plus the build-output test fix)

- `npm run verify` → **exit 0**. Lockfile, typecheck, tests, build, integration and restricted-role integration all PASS. The
  first attempt failed on the pre-existing build-output test, which was then fixed.
- `bash eval/verify-frozen.sh` → **exit 0**.
- `eval/run-eval.ts … structural` TOTALs, all unchanged:

  | corpus | tp/fp/fn/tn |
  |---|---|
  | dev | 17/0/0/14 |
  | heldout | 18/0/0/29 |
  | heldout2 | 31/8/6/51 |
  | heldout3 | 21/1/10/47 |
  | heldout4 | 20/1/18/40 |
  | benchmark-b | 0/0/8/8 |

  eval/heldout* and benchmark-b contents were not read; only their totals were printed.
- Tools, reproduction and Weirdness tests with `AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image` → **exit 0**
  (52 passed, 1 skipped).
