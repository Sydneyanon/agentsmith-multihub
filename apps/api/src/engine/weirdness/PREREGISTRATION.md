# PREREGISTRATION: Weirdness Engine v0

Committed BEFORE any target run. No rule in `rules.ts` has been executed on any file of P, N or H. The only executions so far
are the synthetic fixtures in `rules.test.ts`, written for the rules. The source files read while writing the rules are listed under
"Development exposure". A rule or threshold change after this commit is a **post-hoc change**. It is reported with before and after
results, and any held-out result produced after it is no longer held-out.

- Rule code: `apps/api/src/engine/weirdness/rules.ts` at this commit.
- `RULES_SHA256` (schema, identity, thresholds) = `c26889a1b8c2bde98e63098a76419627346589e137010a75de11912a492fafea`.
- Identity: `weirdness-rules@0`, role generator, family **`weirdness-anomaly`**, method `comparative-anomaly-rules`,
  **substrate `agentsmith-solidity-parser`**. Draft row: `db/drafts/w0-weirdness-identity/`. It is applied only to disposable databases.

## Purpose

Weirdness v0 discovers inconsistency and anomaly QUESTIONS that known-pattern engines do not ask: "why is X different from Y?".
A question is not a finding. It is tier 1 (a vulnerability hypothesis), stored as a hypothesis with class `anomaly/<rule>`.

## Inputs

Weirdness reads three inputs, by hash:
- the shared protocol model (`agentsmith-shared-protocol-model/1`);
- the P1-P3 base model it names;
- the sealed sources, re-parsed with the same parser.

It uses no AI, executes nothing, and makes no network call.

## The rules and thresholds (exactly as coded)

Every rule considers only **entry points**: public or external, non-view, non-pure functions declared in the component (not
inherited, not constructors). They are compared inside one component unless stated otherwise.

| rule | question | comparison set | emitted when | strength | challenged as |
|---|---|---|---|---|---|
| **W1** guard gap | why does F lack guard x? | entry points that share a written **non-mapping** state variable with F, or the same leading verb (length ≥ 3) | x is on ≥ 1 comparable function, on ≥ 66% of them, and F lacks it. Modifiers carried only by caller-guarded functions fold into "caller-restricted" | high: ≥ 2 write-sharing supporters; medium: 1; low: name-only support | access-control (only for caller-restricted); else none |
| **W2** co-write gap | why does F update a without b? | the writers of a | ≥ 2 functions write a and b together, and they are ≥ 66% of a's writers; F writes a but not b | medium: ≥ 3 co-writers; else low | none (open) |
| **W3** bound gap | why is this add/sub/mul on v unbounded? | the arithmetic sites (`+=`, `v = v op x`, `++/--`, SafeMath `v.add`) on v with the same op | ≥ 1 site in another function is bounded (SafeMath, or a require/assert/if mentioning v before it); this site is not, and its function has no bounded site | low if the file's pragma is ≥ 0.8 and not inside `unchecked`; else high with ≥ 2 bounded sites, medium otherwise | integer-overflow (add/mul, unchecked arithmetic only; T-OVF-WRAP is measurement-only) |
| **W4** return outlier | why is this send/call result ignored? | the other sites of the same kind (send, or call): the same contract; if none there, the same file; else the snapshot | the result is discarded (an expression statement), ≥ 1 site in the set uses it, and ignored sites are ≤ 50% of the set plus this one | contract scope: high with ≥ 2 checked sites, else medium; file or snapshot scope: low | unchecked-call |
| **W5a** name contradiction | why does a payout-named function move value without a state change? | — | the name matches `^(withdraw\|claim\|redeem\|cashout\|collect\|refund\|payout)` (case-insensitive), the trace has a send, transfer or low-level call, and the trace writes no state | medium | none (open) |
| **W5b** twin divergence | why does F differ from its safe/secure/fixed twin in aspect k? | the twin: a function whose name is F plus suffix `(_?(safe\|secure\|fixed\|checked\|protected)(_?\d+)?)$` or prefix `^(safe\|secure)_?` | the twins differ in guard set, bounded state variables (excluding guards on value calls), "all value-call results checked", or "state written before the external call". The last two compare only when both twins make a value call | the twin has k and F lacks it: medium, on F (the base); the "safe" variant lacks k: high, on the variant; both have k but they differ: low | access-control, integer-overflow, unchecked-call or reentrancy, by aspect |

W5b is **name-driven**. In teaching repositories the `_fixed` / `safe_` names are effectively labels, so W5b is reported separately,
and a W5b hit on P or N is not evidence of discovery.

## Pipeline integration (planned in this commit, implemented next)

- Weirdness runs as a stage of the local research demo (`scripts/local-research-demo.ts --weirdness`), after the run has finished.
- It reads the shared model **by hash** (`readSharedModelOfRun`, re-hashed on read) and writes through the research store.
- Each question becomes a hypothesis:
  - generator `{deterministic_rule, weirdness-rules, 0}`;
  - family `weirdness-<rule>`;
  - one primary evidence span (hash-verified);
  - a lead key (`lead-identity.ts`, scheme 2) with class `anomaly/<rule>`.
- Because the class is part of the key, a Weirdness key never equals another engine's key. The question is therefore attached to an
  investigation by **function** (same contract and function) and by **mechanism** (shared mechanism tokens), with the relationship
  recorded (`same_statement`, `same_function`, `none`). Nothing is merged.
- Weirdness never evaluates its own questions. A separate evaluator step challenges them:
  - the existing execution validators, through `computeChallenge` with `challenge_as` as the class (same substrate);
  - `no-independent-validator` where no validator exists. The question then stays open;
  - the Foundry template reproducer (`runTemplateReproduction`, family evm-execution), where a preregistered template fits
    (T-AC-ROLE, T-UC-SEND, T-OVF-WRAP measurement). Foundry results are recorded as reproduction records in the step output, never as
    `contradicts` (evidence policies P1/P2 are not implemented).
- Every question is kept, including the weakened, the unchallenged and those on negative controls.

## Target sets (frozen here)

**(P) Positives, development, KNOWN answers.** `crytic/not-so-smart-contracts` @ `020dbdbde3e0c2e8de5f3944e7455e438b0995d5`:
`SecureAuction.withdraw` (denial_of_service/auction.sol, an unchecked send) and `Overflow.add` (integer_overflow/integer_overflow_1.sol).
**These show the mechanism only.** Their answers were known, and their files were read while writing the rules.

**(N) Negative controls.** Every question on one of these functions counts as a false positive.
- N1 (crytic @ 020dbdb, safe twins, fixed versions and legitimate differences): `Overflow.safe_add`, `Reentrance.withdrawBalance_fixed`,
  `Reentrance.withdrawBalance_fixed_2`, `Reentrance.addToBalance`, `SecureAuction.bid`.
- N2 (eval/dev, development data): every function labelled `vulnerable: false` in `eval/dev/labels.json` (14 functions).
- N3 (ordinary code where differences are legitimate): `forge-std` 1.9.7 @ `77041d2ce690e692d6e03cc812b57d1ddaa4d505` (the pinned copy
  in the verified tools image, `lib/forge-std/src/**/*.sol`). It is test tooling, not vulnerable by design. Every question there is
  counted as noise; a reviewer may still judge one to be a legitimate quirk.

N1 and N2 run through the same rule function. N1 also runs inside the real pipeline, because the crytic run contains it. N2 and N3
are not git repositories, so they run in pure mode: `buildProtocolModel` and `buildSharedModel`, then `weirdnessQuestions`.

**(H) HELD-OUT.** The rules were not developed against these. eval/heldout* and benchmark-b are NOT used and NOT read.
- **H2 (primary, clean): `smartbugs/smartbugs-curated` @ `230e649123477eff332742a59a1c7cc6dc286cab`.** This is a public, curated
  academic dataset of vulnerable teaching contracts with documented, line-annotated vulnerabilities. It is not a bounty target.
  - Selection rule (mechanical): every `.sol` file under `dataset/`. Results are grouped by category directory.
  - The ground truth is `vulnerabilities.json`, which has NOT been read. It is opened only after this commit, for scoring.
  - Only the directory names and file counts were listed: access_control 19, arithmetic 16, bad_randomness 9, denial_of_service 7,
    front_running 5, other 3, reentrancy 32, short_addresses 2, time_manipulation 6, unchecked_low_level_calls 53.
- **H1 (secondary, PARTIALLY CONTAMINATED): crytic @ 020dbdb, every `.sol` file except the three development files**
  (denial_of_service/auction.sol, integer_overflow/integer_overflow_1.sol, reentrancy/Reentrancy.sol).
  - Their sources were not read while writing the rules.
  - However, `docs/research-runs/local-real-run-2/README.md` was read first. It names other engines' results on several of these files
    (KotET, Rubixi, KOTH, SpankChain, DAO, Private_Bank).
  - H1 has no line-level ground truth. It is scored by challenge outcome and by overlap with the other engines, never by precision.

## Metrics (per set, per rule)

- **questions**: the count, by rule and strength.
- **unique**: questions whose (contract, function) has no hypothesis from structural or Slither in the same run, and no APEX
  would-be lead. Also reported: questions that share a mechanism statement with another engine's lead.
- **validated**: questions supported by another family. Two kinds are reported separately:
  - (a) Foundry `supports` (cross-family, evm-execution);
  - (b) execution-validator `supports`. This is the **same substrate** (parser): corroboration, not independent confirmation;
  - also listed, separately again: another family's generator raised the same function or statement. This is independent
    generation, not validation.
- **false positives**: questions on N functions, plus questions weakened by any evaluator.
- **reproduction rate**: Foundry `supports` (or a measurement in which the oracle fired) divided by the questions for which Foundry ran.
- **noise ratio**: (questions on N, plus weakened questions, plus H2 questions on functions containing no documented vulnerable line)
  divided by the questions in the set.
- **H2 on-target**: a question is on target when its function's line range contains a line that `vulnerabilities.json` lists for that
  file (any category). Smartbugs annotations are incomplete (about one category per file), so off-target is an upper bound on noise.

## Comparison baseline

Structural, Slither 0.11.3 and the APEX shadow on the same crytic run. The run is re-executed with the same flags as local-real-run-2;
the earlier numbers are 35 structural, 58 Slither, 3 APEX would-be leads, and the reproduction of SecureAuction.withdraw. On H2 the
baseline is structural and Slither only: APEX is approved for the crytic local-development target only, so it is not run on H2.

## Predictions (committed in advance)

1. P: **SecureAuction.withdraw raises W4**, strength low, at file scope (DosAuction.bid checks its send). The unchecked-call validator
   and T-UC-SEND both support it. It is NOT unique: structural and Slither both raised it in run 2.
2. P: **Overflow.add raises W3** (medium) **and W5b** (bound twin `safe_add`, medium). W3 is unique against structural and Slither
   (neither has an overflow class), but APEX raised Overflow.add, so it is not unique against APEX. T-OVF-WRAP runs as a measurement
   (oracle fired).
3. N1: **0 questions** on the five N1 functions. `Reentrance.withdrawBalance` (a dev positive, not N) gets W5b (effects_first, twin
   `withdrawBalance_fixed`).
4. N2: **at most 2** questions on the 14 negative functions, both from W1 or W2.
5. N3: **at least 1** question in forge-std, all counted as noise. Few in total, because forge-std is mostly internal library code.
6. H2: most questions are W4 in unchecked_low_level_calls and W1 in access_control. On target: **W4 ≥ 50%**, **W2 < 30%**.
   W4 is mostly NOT unique (Slither's unchecked-lowlevel and unchecked-send overlap). Unique on-target questions come mainly from W1 and W3.
7. Overall noise ratio on H2: **> 50%**.
8. Verdict thresholds, decided now:
   - "**contributes genuinely different intelligence**": on H2, ≥ 3 unique on-target questions, AND an H2 noise ratio ≤ 0.6, AND
     ≤ 2 false positives over N1 and N2;
   - "**mostly noise**": an H2 noise ratio > 0.8, OR no unique on-target question on H2;
   - otherwise "**inconclusive**".

   The prediction is **inconclusive**.

## Development exposure (what was read before this commit)

- crytic: denial_of_service/auction.sol, integer_overflow/integer_overflow_1.sol, reentrancy/Reentrancy.sol (full text);
  `docs/research-runs/local-real-run-2/README.md`, up to the APEX coverage table.
- eval/dev: `labels.json` (function names and labels), not the contract sources.
- smartbugs-curated: directory names and counts only.
- forge-std: the file names in src/.
