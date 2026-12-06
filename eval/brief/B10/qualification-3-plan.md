# B10 qualification plan 3: T-RE-CALLBACK@2 (registry 3, constructor arguments) over the same 86 N-13 reentrancy cases

**Development data only. Descriptive qualification. NOT a recall rate, NOT a false-alarm rate, NOT evidence of improvement, not sealed.**
Written, committed and pushed before any run of registry 3. This file is not edited after the run; results go to the new files
`eval/brief/B10/qualification-3-result.json`, `eval/brief/B10/qualification-3-result.md` and `eval/brief/B10/qualification-3-raw/`.

TSK approved constructor-argument support. The registry-2 qualification (`qualification-plan.md` 8354594, `qualification-result.*`
201b983) is the comparison. Its files are not touched.

## What changes versus the registry-2 run

Only deployment. A constructor whose ABI input types the pre-registered constructor-argument policy covers is deployed with those
arguments, where `T-RE-CALLBACK@1` abstained. The policy is in `eval/brief/B10/README-3.md`: address = the deployer, uintN/intN = 1,
bool = true, bytesN = 0x01 repeated, string = "x", anything else abstains. The C-HONEST and C-SEQ controls, the credit strategy, the
attack, the observations, the oracle `O-REENTER@1` and the derivation are unchanged (`derive3` is `derive2` over `@1`). The case list,
the anchors, the tools image and the forge-twice runner are the same.

## What is run

| Item | Value |
|---|---|
| Branch / base commit | `claude/b10-registry2`; registry 3 and this plan are committed together, on top of 201b983 |
| Template / oracle | `T-RE-CALLBACK@2` / `O-REENTER@1` (registry 3) |
| `REGISTRY_3_SHA256` | `ac2a0163126ec3dda7205b35ade786ac4b0dee6806735b479f12b194c33a58d7` |
| `preregistrationDigest3()` | `2d16178b94ee2211d97045720b3d0235058bebdf3bb491d7256e9a6cc2b38c68` (registry-3, template-author-3, derive-3, registry-2, template-author-2, derive-2) |
| Registry 2 (unchanged, for the comparison) | `REGISTRY_2_SHA256` `feb04ede837c3d1af067b2acb70f4883ed39918d2480659d476248d0dc07f328`, `preregistrationDigest2()` `aa833d5c7709561bbf7c869e87a2c23213b1094f77bbd9fbf3592aad5e79bb8d` |
| Runner | `runTemplateReproduction3` (`apps/api/src/engine/reproduction/candidate-3.ts`, sha256 `bc74002d74d5f21f0a8e634b5e3f5dbb069e5429511e09617ff2e481ac5dfae8`). It is `runTemplateReproduction2` with registry 3's author and derivation, using the same frozen `compileTarget` and `runForgeTest`. |
| Driver | `eval/brief/B10/qualify-3.ts` (sha256 `e039bea680fb305bb0dc0a65e9150d5fcfcf40c3da028f29552a9f5fda96d2e0`). The case builder is copied from `qualify.ts`, and the case list is checked against the registry-2 result before anything runs: same ids, same order, same source sha256. |
| Comparison file | `eval/brief/B10/qualification-result.json` (sha256 `42cc98a5222b8d6c799062115fc7c83bd868cda10492e558c846ad2d1f7c6ad3`) |
| Tools image | `AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image` (the active image). It must verify against lock `f567d6ef9c68e842126019afd3f372747599eea2f89005799406b2c5cee3f498` before and after the run (`verifyToolsImage`). |
| Inputs | Unchanged from the registry-2 run: `eval/brief/N-13/controls.json` (`a2067a39…9575`), `eval/brief/N-11/labels.json` (`c6072c2a…c9da`), library store `/root/.cache/agentsmith-library/entries/<entry>/vulnerable.sol`, `scripts/calibration/mutate.ts` (`9aa2b71d…705f`) |

The driver only builds the cases and calls the runner. The runner does the following:

- compiles with the pinned solc;
- authors the harness from anchor + class + compiler ABI/bytecode only, with constructor arguments from the policy (types only);
- runs forge **twice** offline in the sandbox;
- derives. If the two runs differ, the outcome is `inconclusive non_deterministic`.

No binary is run outside this runner.

## Exact command

From the worktree root, as root:

```
AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image npx tsx eval/brief/B10/qualify-3.ts run
```

`npx tsx eval/brief/B10/qualify-3.ts cases` prints the case list below with no tools. It produced this table and matches
`qualify.ts cases` line for line.

## Case list (the same 86 as the registry-2 qualification)

| # | case id | side | kind | anchor | N-13 included | source sha256 |
|---|---|---|---|---|---|---|
| 1 | `vuln:sb-reentrancy-0x01f8c4e3fa3edeb29e514cba738d87ce8c091d3f` | vulnerable | - | `PERSONAL_BANK.Collect` | yes | `88a8b4b6d8bca44f…` |
| 2 | `mut-re-guard-reentrancy-0x01f8c4e3fa3edeb29e514cba738d87ce8c091d3f` | fixed | RE-GUARD | `PERSONAL_BANK.Collect` | yes | `7e98cd41226cf8ec…` |
| 3 | `mut-re-transfer-reentrancy-0x01f8c4e3fa3edeb29e514cba738d87ce8c091d3f` | fixed | RE-TRANSFER | `PERSONAL_BANK.Collect` | yes | `ef6e4db065147b21…` |
| 4 | `vuln:sb-reentrancy-0x23a91059fdc9579a9fbd0edc5f2ea0bfdb70deb4` | vulnerable | - | `PrivateBank.CashOut` | yes | `9d81f3c561207a8f…` |
| 5 | `mut-re-guard-reentrancy-0x23a91059fdc9579a9fbd0edc5f2ea0bfdb70deb4` | fixed | RE-GUARD | `PrivateBank.CashOut` | yes | `66152b7c2d4494ac…` |
| 6 | `mut-re-transfer-reentrancy-0x23a91059fdc9579a9fbd0edc5f2ea0bfdb70deb4` | fixed | RE-TRANSFER | `PrivateBank.CashOut` | yes | `e91c6209d9bcd5ec…` |
| 7 | `vuln:sb-reentrancy-0x4320e6f8c05b27ab4707cd1f6d5ce6f3e4b3a5a1` | vulnerable | - | `ACCURAL_DEPOSIT.Collect` | yes | `d02c3976875a8d31…` |
| 8 | `mut-re-guard-reentrancy-0x4320e6f8c05b27ab4707cd1f6d5ce6f3e4b3a5a1` | fixed | RE-GUARD | `ACCURAL_DEPOSIT.Collect` | yes | `4e4ccf96f0aae978…` |
| 9 | `mut-re-transfer-reentrancy-0x4320e6f8c05b27ab4707cd1f6d5ce6f3e4b3a5a1` | fixed | RE-TRANSFER | `ACCURAL_DEPOSIT.Collect` | yes | `4845cd0c70f66ad1…` |
| 10 | `vuln:sb-reentrancy-0x4e73b32ed6c35f570686b89848e5f39f20ecc106` | vulnerable | - | `PRIVATE_ETH_CELL.Collect` | yes | `116a84ec2d159073…` |
| 11 | `mut-re-guard-reentrancy-0x4e73b32ed6c35f570686b89848e5f39f20ecc106` | fixed | RE-GUARD | `PRIVATE_ETH_CELL.Collect` | yes | `60ee9641fbace21d…` |
| 12 | `mut-re-transfer-reentrancy-0x4e73b32ed6c35f570686b89848e5f39f20ecc106` | fixed | RE-TRANSFER | `PRIVATE_ETH_CELL.Collect` | yes | `e148e79178d4fac5…` |
| 13 | `vuln:sb-reentrancy-0x561eac93c92360949ab1f1403323e6db345cbf31` | vulnerable | - | `BANK_SAFE.Collect` | yes | `738503d439cc3064…` |
| 14 | `mut-re-guard-reentrancy-0x561eac93c92360949ab1f1403323e6db345cbf31` | fixed | RE-GUARD | `BANK_SAFE.Collect` | yes | `ad588948041ca2df…` |
| 15 | `mut-re-transfer-reentrancy-0x561eac93c92360949ab1f1403323e6db345cbf31` | fixed | RE-TRANSFER | `BANK_SAFE.Collect` | yes | `e752e31b5b197895…` |
| 16 | `vuln:sb-reentrancy-0x627fa62ccbb1c1b04ffaecd72a53e37fc0e17839` | vulnerable | - | `TokenBank.WithdrawToHolder` | yes | `1897492241c3def4…` |
| 17 | `mut-re-guard-reentrancy-0x627fa62ccbb1c1b04ffaecd72a53e37fc0e17839` | fixed | RE-GUARD | `TokenBank.WithdrawToHolder` | yes | `b4c0741677636271…` |
| 18 | `mut-re-transfer-reentrancy-0x627fa62ccbb1c1b04ffaecd72a53e37fc0e17839` | fixed | RE-TRANSFER | `TokenBank.WithdrawToHolder` | yes | `ed92132a050132db…` |
| 19 | `vuln:sb-reentrancy-0x7541b76cb60f4c60af330c208b0623b7f54bf615` | vulnerable | - | `U_BANK.Collect` | yes | `7dbc04d0234d8f37…` |
| 20 | `mut-re-guard-reentrancy-0x7541b76cb60f4c60af330c208b0623b7f54bf615` | fixed | RE-GUARD | `U_BANK.Collect` | yes | `d0452179d9a47d96…` |
| 21 | `mut-re-transfer-reentrancy-0x7541b76cb60f4c60af330c208b0623b7f54bf615` | fixed | RE-TRANSFER | `U_BANK.Collect` | yes | `57ebf4f739216479…` |
| 22 | `vuln:sb-reentrancy-0x7a8721a9d64c74da899424c1b52acbf58ddc9782` | vulnerable | - | `PrivateDeposit.CashOut` | yes | `4fee7cec2eb4c814…` |
| 23 | `mut-re-guard-reentrancy-0x7a8721a9d64c74da899424c1b52acbf58ddc9782` | fixed | RE-GUARD | `PrivateDeposit.CashOut` | yes | `1483e4d9e2c51b18…` |
| 24 | `mut-re-transfer-reentrancy-0x7a8721a9d64c74da899424c1b52acbf58ddc9782` | fixed | RE-TRANSFER | `PrivateDeposit.CashOut` | yes | `faf4b09269be561f…` |
| 25 | `vuln:sb-reentrancy-0x7b368c4e805c3870b6c49a3f1f49f69af8662cf3` | vulnerable | - | `W_WALLET.Collect` | yes | `e271e57a88916f72…` |
| 26 | `mut-re-guard-reentrancy-0x7b368c4e805c3870b6c49a3f1f49f69af8662cf3` | fixed | RE-GUARD | `W_WALLET.Collect` | yes | `285b942644289f2e…` |
| 27 | `mut-re-transfer-reentrancy-0x7b368c4e805c3870b6c49a3f1f49f69af8662cf3` | fixed | RE-TRANSFER | `W_WALLET.Collect` | yes | `3691c4d520c5de40…` |
| 28 | `vuln:sb-reentrancy-0x8c7777c45481dba411450c228cb692ac3d550344` | vulnerable | - | `ETH_VAULT.CashOut` | yes | `2c21b953b5372442…` |
| 29 | `mut-re-guard-reentrancy-0x8c7777c45481dba411450c228cb692ac3d550344` | fixed | RE-GUARD | `ETH_VAULT.CashOut` | yes | `7354e19b944ea404…` |
| 30 | `mut-re-transfer-reentrancy-0x8c7777c45481dba411450c228cb692ac3d550344` | fixed | RE-TRANSFER | `ETH_VAULT.CashOut` | yes | `d3c9c98ea6819b5c…` |
| 31 | `vuln:sb-reentrancy-0x93c32845fae42c83a70e5f06214c8433665c2ab5` | vulnerable | - | `X_WALLET.Collect` | yes | `e921f8098dd83a03…` |
| 32 | `mut-re-guard-reentrancy-0x93c32845fae42c83a70e5f06214c8433665c2ab5` | fixed | RE-GUARD | `X_WALLET.Collect` | yes | `22e8c1cd3155f94b…` |
| 33 | `mut-re-transfer-reentrancy-0x93c32845fae42c83a70e5f06214c8433665c2ab5` | fixed | RE-TRANSFER | `X_WALLET.Collect` | yes | `436c197ad697ecdf…` |
| 34 | `vuln:sb-reentrancy-0x941d225236464a25eb18076df7da6a91d0f95e9e` | vulnerable | - | `ETH_FUND.CashOut` | yes | `19c44607b1435c04…` |
| 35 | `mut-re-guard-reentrancy-0x941d225236464a25eb18076df7da6a91d0f95e9e` | fixed | RE-GUARD | `ETH_FUND.CashOut` | yes | `8d469bfc74c661fc…` |
| 36 | `mut-re-transfer-reentrancy-0x941d225236464a25eb18076df7da6a91d0f95e9e` | fixed | RE-TRANSFER | `ETH_FUND.CashOut` | yes | `2939db2305101d05…` |
| 37 | `vuln:sb-reentrancy-0x96edbe868531bd23a6c05e9d0c424ea64fb1b78b` | vulnerable | - | `PENNY_BY_PENNY.Collect` | yes | `06956927b7f1894b…` |
| 38 | `mut-re-guard-reentrancy-0x96edbe868531bd23a6c05e9d0c424ea64fb1b78b` | fixed | RE-GUARD | `PENNY_BY_PENNY.Collect` | yes | `9b16d3467479eac9…` |
| 39 | `mut-re-transfer-reentrancy-0x96edbe868531bd23a6c05e9d0c424ea64fb1b78b` | fixed | RE-TRANSFER | `PENNY_BY_PENNY.Collect` | yes | `23b6e0ac95d2492c…` |
| 40 | `vuln:sb-reentrancy-0xaae1f51cf3339f18b6d3f3bdc75a5facd744b0b8` | vulnerable | - | `DEP_BANK.Collect` | yes | `d4d56ddfc4c3fac1…` |
| 41 | `mut-re-guard-reentrancy-0xaae1f51cf3339f18b6d3f3bdc75a5facd744b0b8` | fixed | RE-GUARD | `DEP_BANK.Collect` | yes | `e33b65bd8db1dc32…` |
| 42 | `mut-re-transfer-reentrancy-0xaae1f51cf3339f18b6d3f3bdc75a5facd744b0b8` | fixed | RE-TRANSFER | `DEP_BANK.Collect` | yes | `93abe8fa5f59b0a6…` |
| 43 | `vuln:sb-reentrancy-0xb5e1b1ee15c6fa0e48fce100125569d430f1bd12` | vulnerable | - | `Private_Bank.CashOut` | yes | `1479ae2c0f683f8f…` |
| 44 | `mut-re-guard-reentrancy-0xb5e1b1ee15c6fa0e48fce100125569d430f1bd12` | fixed | RE-GUARD | `Private_Bank.CashOut` | yes | `91ef9a540255ffc3…` |
| 45 | `mut-re-transfer-reentrancy-0xb5e1b1ee15c6fa0e48fce100125569d430f1bd12` | fixed | RE-TRANSFER | `Private_Bank.CashOut` | yes | `c1a13574de87e2a9…` |
| 46 | `vuln:sb-reentrancy-0xb93430ce38ac4a6bb47fb1fc085ea669353fd89e` | vulnerable | - | `PrivateBank.CashOut` | yes | `97cddcc2e1d7b112…` |
| 47 | `mut-re-guard-reentrancy-0xb93430ce38ac4a6bb47fb1fc085ea669353fd89e` | fixed | RE-GUARD | `PrivateBank.CashOut` | yes | `fa6ad2d151ac6237…` |
| 48 | `mut-re-transfer-reentrancy-0xb93430ce38ac4a6bb47fb1fc085ea669353fd89e` | fixed | RE-TRANSFER | `PrivateBank.CashOut` | yes | `3d3e424c3dfd2c3f…` |
| 49 | `vuln:sb-reentrancy-0xbaf51e761510c1a11bf48dd87c0307ac8a8c8a4f` | vulnerable | - | `ETH_VAULT.CashOut` | yes | `f710ce5ee07657ab…` |
| 50 | `mut-re-guard-reentrancy-0xbaf51e761510c1a11bf48dd87c0307ac8a8c8a4f` | fixed | RE-GUARD | `ETH_VAULT.CashOut` | yes | `994e1bb76f21451a…` |
| 51 | `mut-re-transfer-reentrancy-0xbaf51e761510c1a11bf48dd87c0307ac8a8c8a4f` | fixed | RE-TRANSFER | `ETH_VAULT.CashOut` | yes | `4ff2b3c9117ac890…` |
| 52 | `vuln:sb-reentrancy-0xbe4041d55db380c5ae9d4a9b9703f1ed4e7e3888` | vulnerable | - | `MONEY_BOX.Collect` | yes | `5778a30ff4b13539…` |
| 53 | `mut-re-guard-reentrancy-0xbe4041d55db380c5ae9d4a9b9703f1ed4e7e3888` | fixed | RE-GUARD | `MONEY_BOX.Collect` | yes | `1f09fd184e931a37…` |
| 54 | `mut-re-transfer-reentrancy-0xbe4041d55db380c5ae9d4a9b9703f1ed4e7e3888` | fixed | RE-TRANSFER | `MONEY_BOX.Collect` | yes | `b6da2f721f2670db…` |
| 55 | `vuln:sb-reentrancy-0xcead721ef5b11f1a7b530171aab69b16c5e66b6e` | vulnerable | - | `WALLET.Collect` | yes | `0c9f6dbcf315adb7…` |
| 56 | `mut-re-guard-reentrancy-0xcead721ef5b11f1a7b530171aab69b16c5e66b6e` | fixed | RE-GUARD | `WALLET.Collect` | yes | `908628530ee5eca2…` |
| 57 | `mut-re-transfer-reentrancy-0xcead721ef5b11f1a7b530171aab69b16c5e66b6e` | fixed | RE-TRANSFER | `WALLET.Collect` | yes | `1a063aafb1c74aea…` |
| 58 | `vuln:sb-reentrancy-0xf015c35649c82f5467c9c74b7f28ee67665aad68` | vulnerable | - | `MY_BANK.Collect` | yes | `a2030f1a1426c068…` |
| 59 | `mut-re-guard-reentrancy-0xf015c35649c82f5467c9c74b7f28ee67665aad68` | fixed | RE-GUARD | `MY_BANK.Collect` | yes | `2ecf96ec2a2a302a…` |
| 60 | `mut-re-transfer-reentrancy-0xf015c35649c82f5467c9c74b7f28ee67665aad68` | fixed | RE-TRANSFER | `MY_BANK.Collect` | yes | `ab9d86579b841732…` |
| 61 | `vuln:sb-reentrancy-etherbank` | vulnerable | - | `EtherBank.withdrawBalance` | yes | `adef0f06310057dc…` |
| 62 | `mut-re-guard-reentrancy-etherbank` | fixed | RE-GUARD | `EtherBank.withdrawBalance` | yes | `3d6f4705a1ab28a1…` |
| 63 | `mut-re-transfer-reentrancy-etherbank` | fixed | RE-TRANSFER | `EtherBank.withdrawBalance` | yes | `d7ad22b9f3a5f700…` |
| 64 | `vuln:sb-reentrancy-etherstore` | vulnerable | - | `EtherStore.withdrawFunds` | yes | `33b3dbde3e8bdcd9…` |
| 65 | `mut-re-guard-reentrancy-etherstore` | fixed | RE-GUARD | `EtherStore.withdrawFunds` | yes | `92a5797af9eef3f6…` |
| 66 | `mut-re-transfer-reentrancy-etherstore` | fixed | RE-TRANSFER | `EtherStore.withdrawFunds` | yes | `e14056bb6c3e28a8…` |
| 67 | `vuln:sb-reentrancy-modifier-reentrancy` | vulnerable | - | `ModifierEntrancy.airDrop` | yes | `82202bcac8347bc5…` |
| 68 | `mut-re-guard-reentrancy-modifier-reentrancy` | fixed | RE-GUARD | `ModifierEntrancy.airDrop` | yes | `c28d06a73acb6a08…` |
| 69 | `vuln:sb-reentrancy-reentrance` | vulnerable | - | `Reentrance.withdraw` | yes | `aed23218107fb102…` |
| 70 | `mut-re-guard-reentrancy-reentrance` | fixed | RE-GUARD | `Reentrance.withdraw` | yes | `ef3aa048040b3306…` |
| 71 | `mut-re-transfer-reentrancy-reentrance` | fixed | RE-TRANSFER | `Reentrance.withdraw` | yes | `25339d3b17b5861e…` |
| 72 | `vuln:sb-reentrancy-reentrancy-bonus` | vulnerable | - | `Reentrancy_bonus.getFirstWithdrawalBonus` | yes | `6cb5e09611e3660f…` |
| 73 | `mut-re-guard-reentrancy-reentrancy-bonus` | fixed | RE-GUARD | `Reentrancy_bonus.getFirstWithdrawalBonus` | yes | `562d131a04f2afcd…` |
| 74 | `vuln:sb-reentrancy-reentrancy-cross-function` | vulnerable | - | `Reentrancy_cross_function.withdrawBalance` | yes | `3211763ba76e7039…` |
| 75 | `mut-re-guard-reentrancy-reentrancy-cross-function` | fixed | RE-GUARD | `Reentrancy_cross_function.withdrawBalance` | yes | `3c917707895b48a6…` |
| 76 | `vuln:sb-reentrancy-reentrancy-dao` | vulnerable | - | `ReentrancyDAO.withdrawAll` | yes | `137e586c4d83f313…` |
| 77 | `mut-re-guard-reentrancy-reentrancy-dao` | fixed | RE-GUARD | `ReentrancyDAO.withdrawAll` | yes | `c607c87b22d5dcd1…` |
| 78 | `vuln:sb-reentrancy-reentrancy-insecure` | vulnerable | - | `Reentrancy_insecure.withdrawBalance` | **no** | `6b1d01d1df6b9ebb…` |
| 79 | `mut-re-guard-reentrancy-reentrancy-insecure` | fixed | RE-GUARD | `Reentrancy_insecure.withdrawBalance` | **no** | `da84ddecb4375b93…` |
| 80 | `vuln:sb-reentrancy-reentrancy-simple` | vulnerable | - | `Reentrance.withdrawBalance` | yes | `22023adaa99bfa1d…` |
| 81 | `mut-re-guard-reentrancy-reentrancy-simple` | fixed | RE-GUARD | `Reentrance.withdrawBalance` | yes | `2bd55df2eeb8fbfc…` |
| 82 | `mut-re-transfer-reentrancy-reentrancy-simple` | fixed | RE-TRANSFER | `Reentrance.withdrawBalance` | yes | `6206c2d5c860b6c7…` |
| 83 | `vuln:sb-reentrancy-simple-dao` | vulnerable | - | `SimpleDAO.withdraw` | yes | `d9657a043ec53933…` |
| 84 | `mut-re-guard-reentrancy-simple-dao` | fixed | RE-GUARD | `SimpleDAO.withdraw` | yes | `60f294eefa701332…` |
| 85 | `vuln:sb-reentrancy-spank-chain-payment` | vulnerable | - | `LedgerChannel.LCOpenTimeout` | yes | `b9b2f5a5cab6cede…` |
| 86 | `mut-re-guard-reentrancy-spank-chain-payment` | fixed | RE-GUARD | `LedgerChannel.LCOpenTimeout` | yes | `227a733d8af51b9c…` |

## What is reported (`qualification-3-result.md` / `.json`)

1. **Per case**, the same fields as the registry-2 result:
   - case id, side, kind, anchor;
   - runner status, outcome, code, effect tier, observations;
   - solc, harness sha256, both raw forge outputs' sha256 and paths (`qualification-3-raw/<case>/forge-run-{1,2}.txt`), wall time.

   Added: `constructor_args`, each argument's index, type, value and rule.
2. **Counts**: the same table as `qualification-result.md`. Per side (vulnerable / fixed, and fixed split into RE-GUARD and
   RE-TRANSFER): supports, weakens, inconclusive, abstained, tool_failed, each broken down by code.
3. **Per-case diff against registry 2** (`diff_vs_registry_2` in the JSON). For every case, the registry-2 and registry-3
   `status/outcome/code/tier` and whether the observations changed. The report shows a table of every changed case. It also answers
   these questions:
   - Of the 11 constructor-blocked vulnerable entries, how many now give supports, weakens, inconclusive (by code), or still abstain
     (by reason)?
   - Is every **fixed** version unchanged? Every `supports` on a fixed version is a false proof of this template on that case. Each one
     is listed by case id with its observations and constructor arguments.
   - Are the 6 prior vulnerable supports, and every prior fixed outcome, unchanged? Expected yes for every case whose constructor has no
     inputs, because the harness there is `@1`'s apart from the header and name. Any change is listed and explained, not hidden.
4. Total wall time, and the tools image verification before and after.

## What this is not

- Development data only: the same SmartBugs-curated entries and N-13 twins as the registry-2 run, already seen in development.
- Descriptive. The counts are not a recall rate or a false-alarm rate, carry no confidence interval, and are not evidence that the
  template or the policy improves anything. Nothing is sealed, held out or graded. No pass rule is attached.
- `weakens` is not `contradicts`. An abstention or `attack_not_executed` says nothing about the contract. A result on a deployment
  with policy arguments is about that deployment, not about the contract as actually deployed.
