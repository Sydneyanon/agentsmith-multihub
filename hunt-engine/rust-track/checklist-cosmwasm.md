# CosmWasm checklist for the first-pass reviewer

From the library's CosmWasm findings (anchor, andromeda, mantra-dex, axelar, dango-dex, seda), with the practice
contest coded-estate left out.

1. State/lifecycle: can an action run after the object it needs is cancelled, unlisted, expired or already settled?
   Are approvals, bids, deposits cleared when the state changes? (mantra-dex, andromeda)
2. Funds sent with a message (`info.funds`): exact denom and amount checked; extra coins refunded or rejected; several
   coins handled? (mantra-dex H-02)
3. Who may call each ExecuteMsg; is `info.sender` checked against the stored owner/admin/approved operator, including
   on update and cancel paths? (andromeda H-01)
4. Refunds and payouts go to the right address, in the right denom, and are recorded once (no double refund)?
5. Integer width and math: `Uint128`/`u64` overflow panics locking funds, prices with 18 decimals, rounding direction,
   division by zero. (dango-dex H-01, M-03)
6. Sub-messages and replies: is every reply handled, reply id unique, failure path rolls back state? (anchor M-09)
7. Unbounded loops over maps (pagination, queries, cleanup) that grow with user input -> DoS. (anchor, mantra-dex)
8. Token-factory or CW20 tokens supplied by the user: malicious denom/contract that blocks or fakes transfers. (mantra-dex H-09)
9. Time: `env.block.time` units (seconds vs nanos), inclusive/exclusive deadlines, overlapping periods.
10. Storage keys: two objects can share a key (collision), or a key is reused after deletion with stale data.
11. NFT (cw721) specifics: transfer or approval while listed/rented; burn while it has open obligations; owner change
    not propagated to listings.
12. Migration / instantiate: config that cannot be updated later or is never validated.
