# Reviewer A notes (lens A: value flows; areas S08-S13, S15-S18)

- A-01: tree-size cap uses `==`; one eviction from a multi-order worst level leaves size max+1 and the cap never fires again; joining an existing level when full evicts a victim needlessly. Tested with the real 1000-level cap.
- A-02: min order size is checked only at placement and on the incoming remainder; owner self-fills its own fresh best ask to 1 wei. 5 dust levels cost 5 wei of locked base. Severity doubt: partial-fill remainders may be judged by design.
- A-03: `base & quote == 0` bitwise check reverts valid crossing limit orders (e.g. 0.025 base at 1.5214). Fill-order control with the same numbers succeeds.
- A-04: same-price amend ignores cancelTimestamp but emits it; order filled 1h after the expiry the maker set.
- A-S05: uint8 transient counter wraps at 256 (exempt caller), non-exempt caller then passes in the same tx; needs a trusted whitelisted account, so low.
- A-S16: forge 1.10 here clears transient storage between top-level test calls; the contest's own max-limits test fails in this toolchain. In-tx counter tests must go through a helper contract (PlacerA/BatchA in my test file).
- A-S03: bid floor rounding leaves 1 wei per fill in AccountManager; strict README balance equality breaks only by protocol-favourable dust.
- sound: TransientMakerData credits are always flushed by _settleIncomingOrder in the same call (fill and limit paths) or rolled back by revert; amend/cancel never add credits (post-only amend never enters the match loop).
- sound: OperatorHelperLib precedence `(roles & (1<<role)) == 0` is correct; router bypass is safe because every GTERouter entry passes msg.sender as account.
- sound: Book OI accounting: sum of per-fill floors plus remainder floor never exceeds the posted floor, so quote OI cannot underflow (A-D04).
- sound: order ids: counter ids carry address(0) prefix, client ids the account prefix (A-D05); assertUnusedOrderId only blocks live ids, reuse after fill is intended.
- sound: Roles.sol bits are distinct and match the README role table; EventNonce is per-contract storage.
- sound: similar-patterns.json reviewed; the DoS/min-order-size pattern (dango) maps to A-02 and A-01; share-inflation, oracle, bridge and signature patterns do not apply (no shares, no oracles, no signatures besides permit2 passthrough).
- sound: I did not look up or use any judged report or findings list for this contest; I have no recollection used here. Known-issue sources read: README section, 4naly3er headings, both Zellic PDFs (3.7 fee tier, 3.9 noncompetitive replacement are different root causes from my claims).
- sound: the shared scratchpad directory holds files from other runs; I did not open them (only wrote my PDF text extracts there).
