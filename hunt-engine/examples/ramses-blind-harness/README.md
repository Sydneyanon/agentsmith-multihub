# Blind AI-step harness: 2024-10-ramses-exchange

Written for the blind A/B. Sources allowed: contest README ("Main invariants", "Attack ideas"), interface natspec,
hunt-library promises (AMM/DEX, staking/rewards/gauges) and the engine's money map. Not used: the contest findings/report,
SCOUT-5 harnesses, or examples/ramses-ai-harness properties.

Honesty note: the agent that wrote it had already seen SCOUT-5's summary of the two key bugs, so it is "blind" only in the
sense that no bug-specific hint, constant or sequence is encoded. Each property names its promise id.

| property | promise | source |
|---|---|---|
| property_period_rewards_le_funded | R05 reward conservation | library (staking/rewards/gauges) |
| property_claims_le_funding | A01/R05 accounting conservation | library |
| property_time_credit_le_elapsed | R04/S02 proportional accrual / emissions as specified | library + README "reward accounting ... not inflated" |
| property_pool_solvent | A01 + README "pool integrity and safety of user deposits" | library + README |
| property_fee_split_consistent | G08 + README "fee splits between LPers and voters" | library + README |
| property_claim_once | R01 claim-once | library |

Time: hunt_warp moves 1 s .. 7 days per call (same as Medusa/Echidna default max time delay).
