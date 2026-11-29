# Local real run 3: one integrated investigation per lead, with finding tiers, under a recorded approval (step 4)

**What this is.** The same real investigation as [local-real-run-2](../local-real-run-2/README.md): the public teaching repository
`crytic/not-so-smart-contracts` at commit `020dbdbde3e0c2e8de5f3944e7455e438b0995d5`, served by the local GitHub stand-in, through the
same API, remote worker (option D), real pinned Slither 0.11.3, execution validators, APEX shadow and stage-4 template reproduction.
What is new is step 4:

- **Workstream A:** the run was created under a recorded human approval (draft migration 0034, below), and a run without one was refused.
- **Workstream B:** every lead identity is one integrated investigation record across all engines, with a finding tier computed by a
  stated rule, cross-engine links, the challenges each hypothesis received, independence, and traceability (`investigations.json`, the
  dossier's `findings`, the hub's Investigations view).
- **Challenges:** the reproduction round covered EVERY hypothesis whose class has a preregistered evidence template (36), not just the
  run-2 targets (3). The templates, registry and derivation are unchanged (frozen at 88031fc).

This is a capability check on deliberately vulnerable examples. **It is NOT a discovery**, nothing here is eligible for any bounty, and
no tier is a confirmation.

Reproduce it with `scripts/tools-image.sh build`, `npm run build`, then:

```
TEST_DATABASE_URL=… npx tsx scripts/local-research-demo.ts --clone <clone> --repository crytic/not-so-smart-contracts \
  --commit 020dbdbde3e0c2e8de5f3944e7455e438b0995d5 --out docs/research-runs/local-real-run-3 \
  --slither-scan --tools-root "$(scripts/tools-image.sh path)" --apex-shadow --apex-approved-by owner \
  --reproduce --challenge-all --approvals
```

**Disclosures.**
- Draft migrations **0009 and 0010** (reproduction decision and effort records) and the new draft **0034** (research approvals) were
  applied to the demo's **disposable** database only; the demo creates and drops it. Nothing was applied to `db/migrations` or any other
  database. No deploy, no worker activation outside this process tree, no AI call, no paid service, no network beyond loopback.
- The approval of this run is an `operator_targeted` approval named `owner` (from `--apex-approved-by owner`), recorded by the demo
  script that the coordinating agent ran at the owner's request for this run. No person clicked anything in the hub for it.
- Intake never offers APEX, so (as in run 2) the run was created through `createRepositoryResearchRunIn`, now with that approval.
- The reproduction round's decision is a `research_decisions` row with `decided_by_kind = human`, mode `manual`,
  `decided_by = coordinator (step 4 local-real-run-3, owner-requested; selection rule: evidence-template class)`, like run 2's.
  Selection used the lead anchors' class only, never claim text. The two reproduction steps ran in direct mode in the demo process.
- Screenshots (`screenshots/`) were taken of this run's real records in Chromium.

## The run

| | |
|---|---|
| run | `b572ec2d-b5fd-47e8-99db-299d27dd2ad8`, succeeded in 33 s; snapshot `c5da5141-…`, 47 files, manifest `b0d4fb23…` (identical to runs 1 and 2) |
| stages | acquire 0.4 s → analyze_structure 0.5 s → slither_scan 28.7 s → challenge_leads 0.3 s → build_dossier < 0.1 s → apex_shadow 2.0 s; then the reproduction round (13.6 s, 36 claims) |
| shared model | `f9a4a22d…` (identical to runs 1 and 2) |
| hypotheses / investigations | 93 (35 structural + 58 Slither) in 83 investigations, lead-key scheme 2 (identical to run 2) |
| Slither | `slither@0.11.3`, verified, 313 detections (245 informational, counted only), 6 file abstentions, raw output `88782c75…` (identical to run 2) |
| approval | decision `f429d55f-…`, kind `operator_targeted`, `decided_by_kind = human`, exact commit `020dbdb…`, stages structural + Slither + APEX shadow, the local-development scope, sha256 `3e9d8893…` (`approval.json`) |
| refused | a second run of the same repository and commit **without** an approval: `a repository_research run of crytic/not-so-smart-contracts needs a recorded human approval; nothing was created` |
| dossier | content hash `ed22af48…`; it now carries `findings` (rule, summary, 83 records) and a "Investigations by finding tier" section |

## The finding tiers (rule `agentsmith-finding-tier/1`, `apps/api/src/analysis/solidity/findings.ts` `TIER_RULES`)

Computed mechanically from the stored records, per investigation (the relation of every evaluation is taken to the WHOLE investigation:
an evaluator sharing a family with ANY contributing generator is same-family) and, separately, per hypothesis (relation to its own
generator). Only the LATEST evaluation per (hypothesis, evaluator) counts, as in `hypothesis_status`. Shadow (APEX) output is excluded
before anything is computed. The first rule that holds wins:

1. **weakened (W):** at least one latest evaluation, of any evaluator and any family, is `weakens` or `contradicts` (`contradicts` is
   written today only by the existing parser-family reentrancy validator's executed counterexample; none occurred here and none was
   introduced). A weakening is never outweighed: supports and reproductions are then listed as a disagreement.
2. **reproduced (R):** not W, and a member hypothesis has a template-reproduction record that passes ALL of: (1) its latest
   `foundry-forge` evaluation is `supports` (written only by the preregistered `derive.ts`: two identical pinned runs, every observation
   pair well formed, every control passed, verified tools); (2) the stored step result says `supports` / `oracle_fired`; (3) its template
   is a preregistered EVIDENCE template (T-AC-ROLE@1, T-UC-SEND@1; T-OVF-WRAP@1 is measurement-only); (4) the stored tool record is
   verified, has two runs with identical per-test results, and both raw outputs hashed; (5) the harness blob is stored and re-hashes to
   its sha256; (6) the evaluator's family (`evm-execution`) differs from every generator family of the investigation.
3. **supported (S):** not W or R, and at least one latest non-abstaining `supports` is cross-family to the whole investigation (and every
   generator's family is known). A support from a generator's own family, or from an unknown family, is listed as corroboration only.
4. **inconclusive (I):** not W, R or S, and at least one latest non-abstaining evaluation exists.
5. **hypothesis (H):** no latest evaluation other than recorded abstentions (`no-independent-validator`).

Checks of the rule on this run: every passing reproduction was **re-derived** from its stored raw per-test results with the frozen
`derive()` and gave the stored outcome and code (3/3 equal, `reproduction.json` `rederivation`); and the tiers were recomputed offline
from the published files alone (`dossier.json`, `reproduction.json`, `reproduction-raw/` re-hashed) with the same counts.

## Results: run 3 against run 2

Run 2 had no tiers. Its column below is the same rule applied offline to run 2's published records (`dossier.json`, `reproduction.json`,
harnesses re-hashed from `reproduction-raw/`); it is a re-reading, not a record of run 2.

| | run 2 (re-read) | run 3 |
|---|---|---|
| investigations / hypotheses | 83 / 93 | 83 / 93 |
| **reproduced** | 1 (SecureAuction.withdraw) | **1** (SecureAuction.withdraw) |
| **supported** | 0 | **0** |
| **inconclusive** | 62 | **62** (5 of them carry same-family corroboration only) |
| **weakened** | 2 | **2** (CEOThrone.Stake, DosAuction.bid) |
| **hypothesis** | 18 | **18** (Slither classes no evaluator examines) |
| per hypothesis: reproduced / supported / inconclusive / weakened / hypothesis | 2 / 1 / 70 / 2 / 18 | 2 / 1 / 70 / 2 / 18 |
| template-reproduction claims attempted | 3 (chosen targets) | **36** (every hypothesis of an evidence-template class) |
| ... executed (harness written and run twice) | 3 | 3 |
| ... template author abstained | 0 | 33: constructor takes parameters 21 (unchecked-call 14, access-control 7), no creation bytecode (abstract / library) 8, `no_pragma` 4 |
| foundry-forge evaluations | 2 supports, 1 weakens | 2 supports, 1 weakens, 33 inconclusive (abstentions, nothing executed) |
| hypotheses with a cross-family evaluation (any outcome) | not computed | every Slither lead with a validator (40) + 36 template claims |
| run had a recorded human approval | no (no approval records existed) | **yes**, and a run without one was refused |

**What changed, honestly:** no tier moved. Challenging all 36 template-class hypotheses (instead of 3) executed no new harness: the
33 others are outside what the frozen templates can model (constructor parameters, abstract/library contracts, files without a pragma),
and each now says so in its record instead of being silently unchallenged. The capability gain of step 4 is the record itself: one
place per lead with every engine, every challenge (applied, abstained, not applicable, with the reason), every link, the tier and why,
and the hashes needed to re-check it.

### Per engine (investigations it generated, by tier; evaluations it made)

| engine | family | hypotheses | investigations by tier | evaluations by outcome |
|---|---|---|---|---|
| solidity-structural-specialists@1 | agentsmith-solidity-parser | 35 | reproduced 1, inconclusive 33, weakened 1 | — |
| slither@0.11.3 | slither-ir | 58 | reproduced 1, inconclusive 34, weakened 1, hypothesis 18 | — |
| execution validators (6 ids) | agentsmith-solidity-parser | — | — | supports 8, weakens 1, inconclusive 66 |
| foundry-forge (template reproduction) | evm-execution | — | — | supports 2, weakens 1, inconclusive 33 |
| no-independent-validator | none (abstention) | — | — | 18 abstentions |
| APEX shadow | apex (measurement only) | 0 stored | contributes to no record, by design | — |
| Weirdness v0 | — | not run | — | — |

### The investigations above inconclusive

| tier | investigation | engines | why (rule) | traceability |
|---|---|---|---|---|
| **reproduced** | SecureAuction.withdraw, unchecked-call (`denial_of_service/auction.sol:51`, Slither span 45-52) | structural + Slither (independent generation); parser validator; foundry-forge | R: T-UC-SEND@1 (O-SILENT@1) fired in two identical verified runs for BOTH hypotheses, effect tier loss, C-NOOP and C-HONEST passed | harness `72b5001a…` (re-hashed ok), raw outputs `57edda62…`, `113ce76d…` |
| **weakened** | CEOThrone.Stake, access-control (`honeypots/KOTH/KOTH.sol:22`) | structural; parser validator supports (same family, corroboration only); foundry-forge weakens | W: T-AC-ROLE@1 `consequence_not_demonstrated` (state change only; the shadowed owner) | harness `e501a51f…`, raw outputs `a13e6379…`, `19bda839…` |
| **weakened** | DosAuction.bid, reentrancy (`denial_of_service/auction.sol:9-21`) | Slither (`reentrancy-unlimited-gas`); reentrancy validator | W: the re-entrant transaction reverts (the repository documents DoS here, not reentrancy) | no reproducible test (no template for reentrancy) |

The one hypothesis-level **supported** is Slither's lead on `Reentrance.withdrawBalance`: the parser-family reentrancy validator is
cross-family to Slither, so that hypothesis is supported; but the structural specialists raised the same lead, so at the investigation
level the same validator is same-family and the investigation stays **inconclusive** (corroboration only). This is the conservative rule
working as stated: parser-family agreement is never counted as independent validation of a lead the parser also generated.

### Challenges and cross-engine links (`investigations.json`)

| challenger | kind | relation to the hypothesis's generator | applied | abstained | not applicable |
|---|---|---|---|---|---|
| execution validators | evaluation | cross-family (on Slither leads) | 40 | — | 18 (no validator for the class) |
| execution validators | evaluation | same-family (on structural leads) | 35 | — | — |
| template reproduction | evaluation | cross-family | 3 | 33 | 57 (no evidence template for the class) |
| Slither detections on the same anchor | cross-check (never counted) | cross-family | 26 | 9 (file not compiled) | — |
| structural leads on the same anchor | cross-check (never counted) | cross-family | 58 | — | — |

Links: 6 same-lead-key pairs (all cross-family: independent generation, not validation), 111 evaluation links (cross-family: 3
corroborated, 2 weakened, 71 left inconclusive; same-family: 7 corroborated, 28 left inconclusive), 10 related-lead and 12
possibly-same-lead links from the identity resolver, 81 detection cross-checks (40 a different lead on the same function, 32 no detection,
9 not checked). "No detection" is recorded as absence, never as evidence against a lead.

## APEX and the measurements (unchanged from run 2, still measurement only)

APEX's would-be hypotheses are never stored, so it appears in no investigation record, link, challenge or tier; the records are
identical with and without it (tested). As in run 2, the APEX `Overflow.add` lead was measured with T-OVF-WRAP@1 (O-WRAP fired), and the
APEX `CEOThrone.withdraw` path with O-PROFIT-NET (not fired, `mechanism_rejected_by_contract`): `reproduction.json`
`apex_measurements`. The dossier still has no place for shadow measurements.

## What the tiers do NOT say

- `reproduced` means a preregistered local oracle fired on the original bytecode under controls. It does not establish live
  exploitability, impact on any deployment, or eligibility for a bounty.
- `inconclusive` mixes "every evaluator abstained" with "only same-family corroboration"; the record keeps them apart
  (`tier_decision.corroboration_only`, each challenge's reason).
- `hypothesis` (18 Slither leads) means no engine that exists today evaluates those classes (strict-equality, missing-zero-check,
  divide-before-multiply, locked-ether, uninitialized-state); nothing was tried and failed.
- A tier is derived on read. It is never stored as a status and never written back to `hypothesis_status`.

## Files

`records.json`, `hypotheses.json`, `evidence.json`, `dossier.json`, `dossier.md`, `apex-shadow.json`, `reproduction.json`,
`reproduction-raw/` as in run 2, plus:
- `investigations.json`: `GET /v1/research/snapshots/:id/investigations` (summary with the rules, and the 83 records);
- `approval.json`: the run's approval record, every approval of the database, and the refused unapproved run;
- `screenshots/`: the hub on this run's records, including 14-16 (Investigations by tier) and 17 (Research proposals: installed, none
  proposed, since this database has no bounty programme). The proposals tab with proposals in it is shown on SYNTHETIC records in
  `../screenshots/step4-synthetic/`.

## Verification

See the step-4 report: unit and integration suites (owner and restricted role) on a disposable local Postgres; `npm run typecheck`.
