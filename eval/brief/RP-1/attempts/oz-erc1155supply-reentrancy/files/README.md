# oz-erc1155supply-reentrancy

Tests in `test/SupplyCallback.t.sol` (contract `SupplyCallbackTest`):

- `test_mintCallbackSeesStaleTotalSupply` (proof): mints 10 of id 7 to a receiver contract; inside `onERC1155Received` the receiver reads `totalSupply(7)` = 0 while its own `balanceOf` = 10. Asserts supply < balance; on the fixed version supply is updated before the callback, so the assertion fails.
- `test_batchMintCallbackSupply`: batch mint to the receiver; checks the balances seen in the batch callback and the final supplies (passes on both versions).
- `test_supplyConsistentAfterMintAndBurn`: mint then burn to an EOA; totalSupply/exists/balance are consistent after the calls (passes on both versions).

Stub: `contracts/token/ERC1155/ERC1155.sol`, a minimal OpenZeppelin 4.x-style ERC1155 (mint/burn with `_beforeTokenTransfer`/`_afterTokenTransfer` hooks and receiver acceptance checks; since `.code` is not allowed, contracts opt in as receivers via `registerAsReceiver()`).
