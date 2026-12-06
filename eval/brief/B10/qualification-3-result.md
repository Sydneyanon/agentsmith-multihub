# B10 qualification 3 result: T-RE-CALLBACK@2 (constructor arguments) over the same 86 N-13 reentrancy cases

**Development data only. Descriptive qualification. NOT a recall rate, NOT a false-alarm rate, NOT evidence of improvement, not sealed.**

- Plan: `eval/brief/B10/qualification-3-plan.md`. It was committed and pushed in 0a196cc before the run and was not edited after.
- Full records: `eval/brief/B10/qualification-3-result.json`, including `diff_vs_registry_2`.
- Per case: `eval/brief/B10/qualification-3-raw/<case>/`, holding `record.json`, `harness.t.sol`, `forge-run-1.txt` and
  `forge-run-2.txt` for every case that reached forge.
- Comparison: `qualification-result.json` (registry 2, 201b983).

| Item | Value |
|---|---|
| `REGISTRY_3_SHA256` | ac2a0163126ec3dda7205b35ade786ac4b0dee6806735b479f12b194c33a58d7 |
| `preregistrationDigest3()` | 2d16178b94ee2211d97045720b3d0235058bebdf3bb491d7256e9a6cc2b38c68 |
| Tools lock (before = after, `verifyToolsImage` on `/root/.cache/agentsmith-tools/image`) | f567d6ef9c68e842126019afd3f372747599eea2f89005799406b2c5cee3f498 (verified true both times) |
| Command | `AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image npx tsx eval/brief/B10/qualify-3.ts run` (exit 0) |
| Run | started 2026-12-05T23:00:56.973Z, 217.9 s in the driver |
| Cases | 86 (31 vulnerable, 55 fixed: 31 RE-GUARD, 24 RE-TRANSFER). The case list was checked equal to the registry-2 run's (ids, order, source sha256) and all regenerated twins matched `fixed_sha256`. |
| Forge | 73 cases reached forge (registry 2: 40), 2 runs each (146 runs); 0 `non_deterministic`; tools verified on every run |

## Counts

| Side | n | supports | weakens | inconclusive | abstained |
|---|---|---|---|---|---|
| vulnerable | 31 | 6 (`oracle_fired`, tier loss) | 0 | 19 (`attack_not_executed`) | 6 (5 `unsupported_by_model`, 1 `input_invalid`) |
| fixed | 55 | **0** | 10 (`mechanism_rejected_by_contract`) | 38 (`attack_not_executed`) | 7 (6 `unsupported_by_model`, 1 `input_invalid`) |
| fixed, RE-GUARD | 31 | 0 | 6 | 19 | 6 (5 + 1) |
| fixed, RE-TRANSFER | 24 | 0 | 4 | 19 | 1 |

Registry 2, for comparison: vulnerable 6 / 0 / 8 / 17; fixed 0 / 10 / 16 / 29. No `tool_failed`, `harness_failed`, `non_deterministic`
or `tool_unverified`.

**Supports on a fixed version: none.** No false proof.

## The 11 constructor-blocked entries

| Result | entries (cases) |
|---|---|
| supports | 0 |
| weakens | 0 |
| inconclusive `attack_not_executed` | **11 (33: every original and both twins)** |
| still abstain | 0 |

- **Arguments.** All 11 constructors take exactly one `address` parameter. By the policy it got the deployer (`0xD0D0`), recorded in
  each `constructor_args`. All 33 now deploy.
- **Observations.** Every case has the same observations: `deployed: true`, `mech: true`, and `honestPaid`, `reentered`,
  `innerReverted`, `extra` and `profit` all false. The C-HONEST receiver is never paid, so the template has no witness of a value path
  and says nothing.
- **Cause.** This was read from the sources after the run and is an explanation, not part of the template. In all 11, that address is
  the `Log`/`LogFile` the bank calls in `Deposit` and `CashOut` (`TransferLog.AddMessage(...)`; 2 calls per file). The deployer is an EOA
  with no code, so in solc 0.4 the external call reverts and every deposit fails. There is no credit, and `CashOut`/`Collect` pays
  nothing.
- **What would be needed.** These honeypot banks need a working log contract at that address. That is protocol-specific set-up, which
  the types-only policy cannot give and was designed not to give.

## Unchanged cases

The other 53 cases have the same status, outcome, code, tier and observations as under registry 2. Their harnesses differ only in the
header and the contract name, so the harness sha256 differs.

- **The 6 prior supports** (0x7a8721a9, etherstore, reentrance, reentrancy-dao, reentrancy-simple, simple-dao) are unchanged: supports,
  `oracle_fired`, tier loss, identical observations.
- **The 26 prior fixed outcomes that reached forge** are unchanged: 10 `weakens mechanism_rejected_by_contract` and 16
  `attack_not_executed`, with identical observations.
- **The 7 prior fixed abstentions on non-constructor grounds** are unchanged: 6 no credit function, 1 `input_invalid`.
- **The only fixed-side change** is the 22 constructor-blocked twins, which went from abstained to `attack_not_executed` (below).

## Per-case diff vs registry 2 (every changed case; `status/outcome/code/tier`)

| case id | side | registry 2 | registry 3 |
|---|---|---|---|
| `vuln:sb-reentrancy-0x23a91059fdc9579a9fbd0edc5f2ea0bfdb70deb4` | vulnerable | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-guard-reentrancy-0x23a91059fdc9579a9fbd0edc5f2ea0bfdb70deb4` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-transfer-reentrancy-0x23a91059fdc9579a9fbd0edc5f2ea0bfdb70deb4` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `vuln:sb-reentrancy-0x7541b76cb60f4c60af330c208b0623b7f54bf615` | vulnerable | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-guard-reentrancy-0x7541b76cb60f4c60af330c208b0623b7f54bf615` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-transfer-reentrancy-0x7541b76cb60f4c60af330c208b0623b7f54bf615` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `vuln:sb-reentrancy-0x7b368c4e805c3870b6c49a3f1f49f69af8662cf3` | vulnerable | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-guard-reentrancy-0x7b368c4e805c3870b6c49a3f1f49f69af8662cf3` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-transfer-reentrancy-0x7b368c4e805c3870b6c49a3f1f49f69af8662cf3` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `vuln:sb-reentrancy-0x8c7777c45481dba411450c228cb692ac3d550344` | vulnerable | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-guard-reentrancy-0x8c7777c45481dba411450c228cb692ac3d550344` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-transfer-reentrancy-0x8c7777c45481dba411450c228cb692ac3d550344` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `vuln:sb-reentrancy-0x93c32845fae42c83a70e5f06214c8433665c2ab5` | vulnerable | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-guard-reentrancy-0x93c32845fae42c83a70e5f06214c8433665c2ab5` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-transfer-reentrancy-0x93c32845fae42c83a70e5f06214c8433665c2ab5` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `vuln:sb-reentrancy-0x941d225236464a25eb18076df7da6a91d0f95e9e` | vulnerable | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-guard-reentrancy-0x941d225236464a25eb18076df7da6a91d0f95e9e` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-transfer-reentrancy-0x941d225236464a25eb18076df7da6a91d0f95e9e` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `vuln:sb-reentrancy-0xb5e1b1ee15c6fa0e48fce100125569d430f1bd12` | vulnerable | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-guard-reentrancy-0xb5e1b1ee15c6fa0e48fce100125569d430f1bd12` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-transfer-reentrancy-0xb5e1b1ee15c6fa0e48fce100125569d430f1bd12` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `vuln:sb-reentrancy-0xb93430ce38ac4a6bb47fb1fc085ea669353fd89e` | vulnerable | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-guard-reentrancy-0xb93430ce38ac4a6bb47fb1fc085ea669353fd89e` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-transfer-reentrancy-0xb93430ce38ac4a6bb47fb1fc085ea669353fd89e` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `vuln:sb-reentrancy-0xbaf51e761510c1a11bf48dd87c0307ac8a8c8a4f` | vulnerable | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-guard-reentrancy-0xbaf51e761510c1a11bf48dd87c0307ac8a8c8a4f` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-transfer-reentrancy-0xbaf51e761510c1a11bf48dd87c0307ac8a8c8a4f` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `vuln:sb-reentrancy-0xcead721ef5b11f1a7b530171aab69b16c5e66b6e` | vulnerable | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-guard-reentrancy-0xcead721ef5b11f1a7b530171aab69b16c5e66b6e` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-transfer-reentrancy-0xcead721ef5b11f1a7b530171aab69b16c5e66b6e` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `vuln:sb-reentrancy-0xf015c35649c82f5467c9c74b7f28ee67665aad68` | vulnerable | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-guard-reentrancy-0xf015c35649c82f5467c9c74b7f28ee67665aad68` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |
| `mut-re-transfer-reentrancy-0xf015c35649c82f5467c9c74b7f28ee67665aad68` | fixed | abstained/-/unsupported_by_model/- | derived/inconclusive/attack_not_executed/- |

## What this is not

- Development data, descriptive. Not a recall or false-alarm rate. No interval. Not evidence of improvement. Nothing sealed or graded.
  No pass rule.
- `attack_not_executed` and abstentions say nothing about the contract.
- A result on a deployment with policy arguments is about that deployment.
- Here, the constructor-argument policy turned 33 abstentions into 33 `attack_not_executed`. It produced no new supports or weakens, and
  no false proofs.
