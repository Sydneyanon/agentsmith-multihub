# Blind AI-step harness: 2025-11-brix-money (written 2026-12-08, Sydney UTC+11)

Sources used: contest README ("Publicly known issues", "Areas of concern", "Main invariants", roles table), source code
of the in-scope contracts (normal hunting), hunt-library promises selected by stage 1 (vault + staking types; 54 promises),
and the engine money map. NOT used: the C4 report, findings repo, issues, the post-contest discord export (the repo was
pinned to commit 79e36ae, before that export was added), or any write-up.

Build prep (targets/2025-11-brix-money-hunt): original tests/scripts moved to .hunt-removed/ and via_ir=false
(src compiles without via_ir in ~2 s; the repo's tests need via_ir and took >5 min single-threaded).
LayerZero contracts (OFT/adapters/composer/UnstakeMessenger) are not deployed (no endpoint offline). StakediTryCrosschain's
composer-role functions are driven by a plain COMPOSER address.

NAV only rises in this harness ("iTRY backing can fall below 1:1 on NAV drop" is a known issue).

| property | promise | source |
|---|---|---|
| property_issued_le_backing | README main invariant #1, L01/A05 | README |
| property_custody_matches_assets | A01 | library |
| property_supply_le_issued | A01 | library |
| property_blacklist_frozen | README "Blacklisted users cannot send/receive/mint/burn iTry tokens in any case" | README |
| property_whitelist_mode_respected | README "Only whitelisted user can send/receive/burn iTry tokens in WHITELIST_ENABLED" | README |
| property_disabled_mode_frozen | README "No addresses can send/receive tokens in FULLY_DISABLED" | README |
| property_staking_solvent | G-SOLVENT | library |
| property_staking_no_free_profit | G-NOFREEPROFIT | library |
| property_share_price_monotonic | A05 / V-SHARE-PRICE | library |
| property_claim_once | R01 / R-NO-DOUBLE-CLAIM | library |
| property_fast_redeem_split | G08 | library |
| property_matured_cooldown_withdrawable | G05 / V-WITHDRAW-ALL | library |
| shadow: property_shadow_total_assets_match / property_shadow_paid_le_owed | shadow_ledger docs-level model (linear vesting, cooldown escrow, fast-redeem fee) | README/natspec |

Honesty note: the author read the in-scope source while writing wrappers (as any hunter would) and noticed a few
oddities; no property or wrapper encodes a specific suspected bug sequence. Every property is a README line or a library promise.
