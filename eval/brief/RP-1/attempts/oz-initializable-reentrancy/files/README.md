# oz-initializable-reentrancy

Tests in `test/InitializerReentrancy.t.sol` (`HookedVault` inherits the target `Initializable`; its `initialize` calls an external hook):

- `test_reentrantDoubleInitialization` (proof): the admin initializes the vault with a malicious hook; the hook re-enters `initialize` during the first call. On the vulnerable `initializer` the nested call passes because `_initializing` is true, so the initializer body runs twice (`initCount == 2`) and the hook ends up as `owner`. On the fixed version the nested call reverts (swallowed by the hook call), leaving `initCount == 1` and `owner == admin`, so the assertions fail.
- `test_secondTopLevelInitializeBlocked`: a second, non-reentrant `initialize` reverts with "Initializable: contract is already initialized" and state is unchanged (passes on both versions).

`contracts/utils/Address.sol` is a minimal stub in case the fixed `Initializable` imports `Address`; static rules forbid `.code`, so `isContract` returns true for any non-zero address, which is exact here because no initializer runs inside a constructor.
