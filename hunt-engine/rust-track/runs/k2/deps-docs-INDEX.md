# Outside dependencies: sources fetched before the review (9 Dec 2026). Reviewers have no internet.

| Dependency | Called from (examples) | Source here |
|---|---|---|
| Stellar Asset Contract (SAC) and SEP-41 tokens: transfer, balance, burn, approve, decimals, auth | kinetic-router operations.rs, flash_loan.rs, liquidation.rs, swap.rs; a-token contract.rs | `sep/sep-0041.md` (token interface); SAC implementation: `~/.cargo/registry/src/*/soroban-env-host-23.0.1/src/builtin_contracts/stellar_asset_contract/` |
| Soroban host: require_auth / auth trees, storage (instance/persistent/temporary), TTL and state archival, events, resource limits (CPU, memory, read/write entries, tx size), try_invoke_contract error semantics | everywhere | `~/.cargo/registry/src/*/soroban-env-host-23.0.1/` and `soroban-sdk-23.5.3/`; docs: `stellar-docs/learn/fundamentals/` (contract-data, state-archival, fees-resource-limits-metering, authorization), `stellar-docs/build/smart-contracts/`; CAP-46 series in `sep/cap-0046-*.md` |
| Reflector oracle (SEP-40 style: lastprice, prices, decimals, resolution, base) | contracts/price-oracle (outside the sub-scope; read via kinetic-router price.rs) | `reflector-contract/` (github.com/reflector-network/reflector-contract @ b006d29) |
| Soroswap router/pair/factory | contracts/shared/src/dex.rs, soroswap-swap-adapter, kinetic-router swap.rs / liquidation paths | `soroswap-core/contracts/` (github.com/soroswap/core @ 6eade00) |
| Aquarius AMM (swap, estimate_swap, get_tokens) | aquarius-swap-adapter | Pool contract source NOT reachable (github.com/AquaToken/soroban-amm: 403; docs.aqua.network blocked by the network policy). Only the client SDK: `aquarius-sdk/` (github.com/AquariusDeFi/aquarius-sdk @ c509e8b), which shows call arguments. Assumptions about the pool's internals are "cannot check". |
| RedStone | contracts/price-oracle (redstone-adapter is out of scope and excluded from the workspace) | not fetched; out of the sub-scope's call path except via price-oracle |
| In-repo contracts outside the sub-scope (price-oracle, pool-configurator, liquidation-engine, interest-rate-strategy, incentives, treasury, flash-liquidation-helper, token, swap adapters, shared) | kinetic-router, a-token, debt-token | in the repo under `contracts/`: readable as context, treated as outside dependencies |
| Mock WASMs used by the contest tests | tests | `external/*.wasm` (Reflector, Soroswap mocks) |

Other sources: stellar-docs @ 15673cc (docs/learn/fundamentals, docs/build/smart-contracts, docs/tokens), stellar-protocol @ 8b1533d.
