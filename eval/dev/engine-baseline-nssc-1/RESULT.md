# Per-engine development baseline 1: result

Scored once on 2026-12-03 by `npm run engine:dev-baseline` under [RULES.md](RULES.md) (committed first, at `c892717`). Numbers are in
[result.json](result.json); `npm run engine:dev-baseline -- --check` re-scores the stored records and compares.

**DEVELOPMENT EVIDENCE.** One public teaching repository, eight documented bugs, the structural analyzer tuned on it, nothing
adjudicated by a person. These are observations about this run, not reliability figures.

## Producers, each alone (8 documented in-scope bugs)

| Producer | Leads | Documented bugs flagged at the function, in an accepted class | Missed | Flagged by this producer only | Leads on no documented bug (not adjudicated) |
|---|---|---|---|---|---|
| Structural analyzer @1 (tuned) | 35 | 7: K1 K2 K4 K5 K6 K7 K8 | K3 | K5 K6 K7 K8 | 28 |
| Slither 0.11.3 (seen) | 58 | 3: K1 K2 K4 | K3 K5 K6 K7 K8 | none | 50 |
| Both together | 93 | 7 | K3 | | |

- Slither flagged none of the four access-control and initializer bugs (unprotected `changeOwner`, Parity `initWallet`, the two
  wrong-constructor names). The structural analyzer flagged all four.
- Slither added no documented bug the structural analyzer lacked; on this run the union equals the structural analyzer alone.
- Both missed K3 (The DAO `splitDAO`, a multi-step cross-function path). Neither had a lead on a neighbouring function either.
- Precision is NOT MEASURED: 78 leads sit on no documented bug and none was adjudicated. 28 of Slither's 58 leads are
  reentrancy-family detectors.

## Executors, on the leads they were given

| Executor | Attempts | Supports | Weakens | Abstained | Documented bugs with a supporting result |
|---|---|---|---|---|---|
| Execution validators (same parser family as the structural analyzer) | 93 | 8 | 1 | 84 (66 abstained, 18 no validator for the class) | K1 K5 K7 K8 |
| Foundry templates (forge 1.5.1) | 36 | 2 | 1 | 33 (21 unsupported by model, 8 input invalid, 4 old Solidity not compiled) | none |

- The Foundry templates attempted four documented bugs (K4 K5 K7 K8) and abstained on all four. Their two supporting results were
  on unchecked-send leads outside the key.
- No documented bug on this run has support from an executor of a different family than its producer. K1, K5, K7 and K8 have
  same-family support only, which is not independent corroboration.

## Time

Structural analysis 0.5 s, Slither 28.7 s, validators 0.3 s, template authoring 3.5 s, template runs 7.4 s. No AI call.

## What this tells the Brain (hypotheses for routing, not conclusions)

1. On pre-0.5 access-control and initializer bugs, the structural analyzer is the only producer with a record of flagging them.
2. On this run Slither's distinct contribution was zero documented bugs for 57 times the structural analyzer's run time; whether
   that holds on unseen code is NOT MEASURED.
3. The reproduction templates are the weakest link: 33 of 36 attempts abstained, 21 because the template model does not cover the
   case. This is the first measured candidate for a targeted engine improvement.
4. Multi-step, cross-function reentrancy is a blind spot shared by both producers.
