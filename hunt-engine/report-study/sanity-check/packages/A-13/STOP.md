# STOP: A-13 (Code4rena 2024-11-mantra-dex) — test does not show the claimed lock

## What the claim says
"Emergency unlock impossible for positions above ~3.4e20 LP units (Decimal overflow)". Root cause `position/commands.rs:324`
`Decimal::from_ratio(position.lp_asset.amount, 1)` overflows. Impact: "Large 18-decimal LP positions cannot use the
emergency exit; funds locked until unlocking duration (up to 1 year)." Severity Medium.

## What the test shows (`hunt_a13_emergency_unlock_impossible_for_large_positions`, `contracts/farm-manager/tests/hunt_a_farm.rs`; replay: `... ok`)
- Alice opens a position of 1e21 LP units ("big") and one of 3e20 ("small"), both with `unlocking_duration` 86,400.
- `Withdraw { identifier: "u-big", emergency_unlock: Some(true) }` errors or panics (asserted via `catch_unwind(...).unwrap_or(true)`).
- `Withdraw { identifier: "u-small", emergency_unlock: Some(true) }` succeeds.
So the test proves one call fails for one position size. The overflow itself is real (`commands.rs:324-326`, and again at 335 for the owner share).

## Why this is not enough for the stated impact
The code offers a path the test never tries. `PositionAction::Close { identifier, lp_asset: Some(coin) }` closes a position
**partially** and stores the closed part as a new position of any smaller size
(`contracts/farm-manager/src/position/commands.rs:224-250`):

```rust
            std::cmp::Ordering::Less => {
                // close position partially
                position.lp_asset.amount = position.lp_asset.amount.saturating_sub(lp_asset.amount);
                ...
                let partial_position = Position {
                    identifier: identifier.to_string(),
                    lp_asset: lp_asset.clone(),
                    ...
                    open: false,
                    expiring_at: Some(expires_at),
```

Emergency unlock accepts closed, not-yet-expired positions (`commands.rs:320`: `... && !position.is_expired(current_time)`),
and the test shows 3e20 unlocks fine. So a 1e21 position can likely be split into chunks below the limit and each chunk
emergency-unlocked at once, with the same 10% penalty. If that works, "funds locked until unlocking duration" is false; what
remains is an extra-steps inconvenience (and possibly a limit from `validate_positions_limit` for very large positions),
which Code4rena grades as QA, and a downgraded H/M is ineligible per the README. Writing the report as Medium would
over-claim (gate G3) on an impact the test does not show (gate G1).

The claim's "up to 1 year" is also unbacked: the test uses a 1-day unlocking duration; 31,556,926 s is only the test
suite's `max_unlocking_duration` (`tests/common/suite.rs:146`).

## What test would close the gap
Add to `hunt_a_farm.rs`, after the failing `u-big` emergency unlock:
1. `PositionAction::Close { identifier: "u-big", lp_asset: Some(coin(3e20, lp_a)) }` repeatedly until the remainder is
   below 3e20 (4 chunks for 1e21), then `Withdraw { emergency_unlock: Some(true) }` on each resulting `p-<n>` position and on
   the remainder.
2. Assert the outcome:
   - if any step reverts (e.g. `validate_positions_limit` hit for a large position such as 1e24, which needs > 3,000 chunks
     at 3e20 each), the lock is real for positions above that size: assert the revert and report with that bound;
   - if all succeed, the claim is QA only: do not submit as Medium.
3. Optionally show the same overflow blocking emergency unlock for a position created through the pool manager's
   `ProvideLiquidity { unlocking_duration: Some(..) }` path with two 18-decimal assets (first deposit of 1,000 tokens each
   mints sqrt(1e21 × 1e21) − 1,000 ≈ 1e21 LP units, `pool-manager/src/liquidity/commands.rs:187-196`), to tie the size to
   a realistic deposit.
