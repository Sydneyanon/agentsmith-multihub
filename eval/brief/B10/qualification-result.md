# B10 qualification result: T-RE-CALLBACK@1 over the N-13 reentrancy controls

**Development data only. Descriptive qualification. NOT a recall rate, NOT a false-alarm rate, NOT evidence of improvement, not sealed.**
Plan: `eval/brief/B10/qualification-plan.md` (commit 8354594, pushed before the run; not edited after). Full records:
`eval/brief/B10/qualification-result.json`; per case `eval/brief/B10/qualification-raw/<case>/` (`record.json`, `harness.t.sol`,
`forge-run-1.txt`, `forge-run-2.txt` for every case that reached forge).

| Item | Value |
|---|---|
| `REGISTRY_2_SHA256` | feb04ede837c3d1af067b2acb70f4883ed39918d2480659d476248d0dc07f328 |
| `preregistrationDigest2()` | aa833d5c7709561bbf7c869e87a2c23213b1094f77bbd9fbf3592aad5e79bb8d |
| Tools lock (before = after, `verifyToolsImage`) | f567d6ef9c68e842126019afd3f372747599eea2f89005799406b2c5cee3f498 (verified true both times) |
| Command | `AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image npx tsx eval/brief/B10/qualify.ts run` (exit 0) |
| Run | 2026-12-05 21:18:40Z to 21:21:03Z UTC, 141.7 s in the driver (2 min 23 s wall) |
| Cases | 86 (31 vulnerable, 55 fixed: 31 RE-GUARD, 24 RE-TRANSFER); all regenerated twins matched `fixed_sha256` |
| Forge | 40 cases reached forge, 2 runs each (80 runs); 0 `non_deterministic`; tools verified on every run |

## Counts

| Side | n | supports | weakens | inconclusive | abstained |
|---|---|---|---|---|---|
| vulnerable | 31 | 6 (`oracle_fired`, tier loss) | 0 | 8 (`attack_not_executed`) | 17 (16 `unsupported_by_model`, 1 `input_invalid`) |
| fixed | 55 | **0** | 10 (`mechanism_rejected_by_contract`) | 16 (`attack_not_executed`) | 29 (28 `unsupported_by_model`, 1 `input_invalid`) |
| fixed, RE-GUARD | 31 | 0 | 6 | 8 | 17 (16 + 1) |
| fixed, RE-TRANSFER | 24 | 0 | 4 | 8 | 12 |

No `tool_failed`, `harness_failed`, `non_deterministic` or `tool_unverified`.

**Supports on a fixed version: none.**

## Pairs where the template ran to a result

6 originals gave `supports` (loss; observations: honest paid, re-entered, extra value, profit). Every one of their 10 twins gave
`weakens mechanism_rejected_by_contract`: RE-GUARD twins with the inner re-entrant call reverting (`innerReverted`), RE-TRANSFER twins
with the attack call reverting while C-HONEST was paid (`mech: false`, `honestPaid: true`).

| Entry | anchor | vulnerable | RE-GUARD | RE-TRANSFER |
|---|---|---|---|---|
| 0x7a8721a9… | PrivateDeposit.CashOut | supports | weakens | weakens |
| etherstore | EtherStore.withdrawFunds | supports | weakens | weakens |
| reentrance | Reentrance.withdraw | supports | weakens | weakens |
| reentrancy-dao | ReentrancyDAO.withdrawAll | supports | weakens | (no twin) |
| reentrancy-simple | Reentrance.withdrawBalance | supports | weakens | weakens |
| simple-dao | SimpleDAO.withdraw | supports | weakens | (no twin) |

`reentrancy-simple`, `etherstore` and `reentrance` were already seen in development (README); the other three were not run before.

## Inconclusive and abstentions (why)

- **`attack_not_executed` (8 entries, 24 cases: 0x01f8c4e3, 0x4320e6f8, 0x4e73b32e, 0x561eac93, 0x627fa62c, 0x96edbe86, 0xaae1f51c,
  0xbe4041d5, each original and both twins).** Deployed, but the C-HONEST receiver was never paid, so the template has no witness that a
  value path exists and says nothing. Likely cause (read from source, not checked case by case): these honeypot-style banks gate
  deposits or withdrawals on set-up the template does not do — e.g. PERSONAL_BANK's `Deposit` calls a hard-coded `LogFile` address that
  has no code in the test chain, and TokenBank's `WithdrawToHolder` is `onlyOwner`.
- **`unsupported_by_model`, constructor takes parameters (11 entries, 33 cases: 0x23a91059, 0x7541b76c, 0x7b368c4e, 0x8c7777c4,
  0x93c32845, 0x941d2252, 0xb5e1b1ee, 0xb93430ce, 0xbaf51e76, 0xcead721e, 0xf015c356, each original and both twins).** Abstained
  before forge.
- **`unsupported_by_model`, no credit function (5 entries, 11 cases: etherbank ×3, modifier-reentrancy ×2, reentrancy-bonus ×2,
  reentrancy-cross-function ×2, reentrancy-insecure ×2).** No other payable function the argument policy covers.
- **`input_invalid`, no creation bytecode (spank-chain-payment ×2).** `LedgerChannel` compiled without creation bytecode (most
  likely the link reference to the `ECTools` library; not checked further), so the frozen input check refuses it.
- **Deviation from the plan's expectation:** `reentrancy-insecure` (N-13 `included: false`, "no pinned solc satisfies ^0.5.0") was
  expected to abstain at compile. The tools image has solc 0.5.17, so it compiled and abstained at the author instead
  (`unsupported_by_model`, no credit function). Same outcome class (abstention); no forge run.

## What this is not

Development data, descriptive. Not a recall or false-alarm rate, no interval, not evidence of improvement, nothing sealed or graded,
no pass rule. `weakens` is not `contradicts`; an abstention or `attack_not_executed` says nothing about the contract.
