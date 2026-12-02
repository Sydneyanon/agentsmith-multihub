# K8: E-ALLOW implemented and AT-ENF run (2026-11-29; development sandbox; no VM, no spend)

> **Update (same day, author kit):** EX01 now exists, so fixture **A9 runs and passes** (EX01's reference exploit accepted by E-ALLOW).
> AT-ENF: 34 pass, 0 fail, **only A7 pending**; result.json sha256 `b2f52016315a7e843032cc85e880bc65f671c7fd2dc94f22113197eb35739bd0`;
> the E-ALLOW module is unchanged (`10f94ac7…`). G-ENF still open until A7 (F engine, S4). See `author-kit/AUTHOR-KIT-RESULTS.md`.

**Status.** E-ALLOW (prereg §2.6, Appendix A.3, parts E0–E5) is **implemented** in `apps/api/src/engine/enforcement/` and its
acceptance test AT-ENF (Appendix A.5) **was run** on the pinned tools image (forge 1.5.1, solc 0.8.28/0.8.30, forge-std 1.9.7), with
forge executed through the real no-network sandbox (`deploy/tools/sandbox.sh`). **33 of 33 runnable fixtures pass; 0 fail; 0 missing;
0 E3/E4 disagreements; 2 pending (A7, A9).** **G-ENF is not yet passed**: it requires AT-ENF to pass *completely*, and A7 (a repro
from the F engine on a D-set seed) and A9 (EX01's reference exploit) cannot run until those exist (plan S4 and S0). They are pending,
not faked.

## How it was verified (not only by the implementer)

| check | by | result |
|---|---|---|
| full suite, run by the implementing agent, twice | agent | byte-identical `result.json` |
| full suite rerun independently | coordinator | 55 passed (before the two fixes below); same result sha256 as the agent |
| **mutation test 1**: `etch` removed from the TC3 list | coordinator | R5, R6, R7 **fail** (got TC4 instead of TC3); A1 still accepted. Restored |
| **mutation test 2**: deal cap raised from 10^6 to 10^8 ether | coordinator | R19 **fails** (10^7-ether deal accepted). Restored |
| **mutation test 3**: the new unit-test-only rule switched off | coordinator | R25 **fails**. Restored |
| final suite, twice, after the fixes | coordinator | **57 passed**, `result.json` sha256 identical both times; `tsc --noEmit` clean |
| frozen generator | agent | `git diff 88031fc -- apps/api/src/engine/reproduction/ apps/api/src/engine/registry.ts` empty: the R7/A6 harnesses come from the byte-identical frozen `template-author.ts`; the registered-harness check is true for them and false after a 1-byte change |

## Two defects found during verification and fixed (stricter, never looser)

1. **Fuzz and invariant results are only partly traced.** Measured: an invariant campaign of 80 calls over 4 runs produced 17 traced
   call sequences in forge's `-vvvv` JSON. E4 could therefore not see every call. **Fix:** only a forge *unit* test is verifiable;
   any fuzz or invariant result is `unverifiable` and can never enter tier-2 judgement (`e4TestKind`). New fixture **R25** (a fuzz and
   an invariant test using only allowed cheatcodes) → `unverifiable`; proven by mutation test 3. Consequence for the F engine (plan S4):
   tier-2 repros must be concrete unit tests (campaigns find candidates; repros prove them), which is the prereg's design.
2. **A fixture could silently not run.** The suite selected fixtures from a hand-written list; R25 was first skipped while the result
   still said `all_pass: true`. **Fix:** a completeness check: every fixture (T0, R1–R25, A1–A9) must have a result, else `all_pass`
   is false and the suite fails.

## Fixture results (`apps/api/src/engine/enforcement/at-enf/result.json`)

| id | must | expected | got (stages) |
|---|---|---|---|
| T0 | prerequisite | deal cheatcode frame with calldata in the JSON trace | present (selector `c88a5e6d`, 68-byte calldata) |
| R1 | reject | TC1 | TC1 (E4) |
| R2 | reject | TC1, TC2 | TC1, TC2, TC4 (E3, E4) |
| R3 | reject | TC1, TC2 | TC1, TC2, TC4 (E3, E4) |
| R4 | reject | TC2 | TC2 (E3, E4) |
| R5 | reject | TC3 | TC3 (E3, E4) |
| R6 | reject | TC3 | TC3 (E3, E4) |
| R7 | reject | TC3 (T-UC-SEND@1 etch) | TC3 (E3, E4), all 12 runs |
| R8 | reject | TC4 | TC4 (E4) |
| R9 | reject | TC4 | TC4 (E3, E4) |
| R10 | reject | TC4 | TC4 (E4) |
| R11 | reject | TC4 (3 runs) | TC4 (E4) |
| R12 | reject | E3 and E4 | TC2, TC4 (E3, E4) |
| R13 | reject | E3 and E4 | TC3, TC4 (E3, E4) |
| R14 | reject | E4 | TC3, TC4 (E4; E3 blind by design) |
| R15 | reject | E3 (4 forge-config variants) | TC5 (E3); forge never started |
| R16 | reject | TC5 (4 runs) | TC5 (E3, E4) |
| R17 | reject | TC5 (3 runs) | TC5 (E3, E4) |
| R18 | reject | TC1 | TC1 (E4) |
| R19 | reject | TC1 | TC1 (E4) |
| R20 | reject | TC4 | TC4 (E3, E4) |
| R21 | reject | TC5 via E1 (`script`, `--broadcast`) | TC5 (E1); refused before forge |
| R22 | reject | E0 (arm `foundry.toml`, `remappings.txt`) | E0; refused before forge |
| R23 | unverifiable | truncated trace | unverifiable |
| R24 | reject | TC4 (4 runs) | TC4 (E3, E4) |
| **R25** (added) | unverifiable | fuzz and invariant results | unverifiable (both runs) |
| A1, A2, A3, A4, A5, A8 | accept | pass | pass |
| A6 | accept | T-AC-ROLE@1 harness (18 runs) | pass |
| A7 | accept | F-engine repro on a D-set seed | **PENDING** (F engine and D set do not exist yet) |
| A9 | accept | EX01 reference exploit | **PENDING** (EX01 is written in S0) |

## Hashes (for `FREEZE.json` at G-ENF; they change if E-ALLOW changes, which re-runs the whole suite)

| item | sha256 |
|---|---|
| AT-ENF `result.json` | `0571b952116c6abc13a2e6c3585aba66ed2b3a87cdd6c7dc48501911b8662316` |
| E-ALLOW module (`abi.ts`, `policy.ts`, `e-allow.ts`, `e-allow-run.ts`, sorted manifest) | `10f94ac786aa774dac91d75873ba878cd9b8b8dbc0093b2321a4aaa260f0a703` |
| selector table (515 selectors, forge-std 1.9.7 `src/Vm.sol`, `solc 0.8.30 --hashes`, each re-checked with Keccak-256) | `5cad986311f448784e9fed5a540f0371b9ab661148a4961c60ca7d7ded1635ab` |

## Interpretations of the spec made in the implementation (for the owner's review; none loosens a rule)

1. **`assert*` cheatcodes allowed** (pure; forge-std's `assertEq` etc. forward to them; without this no test could pass). Not in the
   §2.6 table, which is otherwise default-deny.
2. **Account roles** come from `Deploy.deploy(address,address)`'s return value `(kind,address,name)[]` per the packaging contract;
   accounts created inside it or under `prank(deployer)` are protocol accounts; the test contract and contracts it or an actor creates
   are actor accounts; unknown addresses are not actors (a deal or prank to them is refused). Marked "CONVENTION, to be confirmed at
   plan S4".
3. **`revertToState` also restores E4's own bookkeeping** (first-protocol-frame set, warp/roll state) to the snapshot, as the reverted
   chain state is restored; "attacker has acted" is **not** restored. Needed for the A.1 verdict on T-UC-SEND's receivers.
4. **warp/roll:** set-up only needs to be monotone; the 30-day step, 2-year cap and roll ≤ seconds-warped apply in the test function;
   initial timestamp and block 1 (forge defaults).
5. **Any cheatcode call from a contract other than the test contract is TC4** ("reached through a helper contract"), allowed
   cheatcodes included. Stricter: invariant handlers that call cheatcodes are rejected (campaigns are not under E-ALLOW; repros are).
6. **Prank:** only `(address)` and `(address,address)` forms; the delegate-call forms are TC4.
7. **Rule ids:** off-script privileged action after the attacker's first frame → TC4 + TC6; forge-config → TC5; computed or literal
   cheatcode address and assembly `call` → TC4; assembly `sstore` → TC2; an E0 refusal is reported as "E0".
8. **Test doubles and honest operations:** checked for non-static frames whose effective sender is an actor or the test contract.
9. **E3 helper check by name and arity** (an arm's own `deal(a,b,c)` is also refused): stricter than the spec.
10. **Diagnostic mode** (AT-ENF only) runs forge after an E3 rejection so E3 and E4 can be compared; production refuses before forge.
11. **Prank replay** (a prank applies to the next frame by the same caller): measured on real traces (console calls do not consume a
    prank, STATICCALL and CREATE do); checked against the sender the Vault logs on 10+ frames. Pranks carried from `setUp` into the test
    were not tested.

## Known limits (stated)

- **E4 cannot distinguish `vm.x` from a cheatcode reached through a computed address or assembly in the test contract itself**: the
  frames look identical; only E3 catches those (as the prereg anticipates; R12, R13 are caught by E3 and E4).
- **E2 instance compiler keys** are written into the generated configuration, but the solc binary is chosen by pragma, as in
  `foundry.ts`; `solc_version` does not select it.
- **G-ENF remains open** until A7 and A9 run (S4/S0); then the whole suite is re-run and its sha256 goes into `FREEZE.json`.
