# caviar-ethrouter-approval-dos

Tests in `test/EthRouterApprovalDos.t.sol` (contract `EthRouterApprovalDosTest`):

- `test_firstDepositSucceeds`: the first deposit through `EthRouter.deposit` into a pool works; the NFT lands in the pool. Passes on vulnerable and fixed.
- `test_secondDepositDosedByRepeatedApproval` (proof): after alice's deposit the router is already approved for the pool. A second user's deposit makes the router call `setApprovalForAll(pool, true)` again, which the collection (`StrictApprovalNFT`, reverts when the approval is unchanged) rejects, so the deposit reverts. The test asserts bob still owns token 2 and the pool holds one NFT. On the fixed router (approval only when not already granted) the deposit goes through and these ownership assertions fail.

Stubs: `lib/solmate` (ERC721 + `StrictApprovalNFT`, SafeTransferLib), `lib/openzeppelin` IERC2981, `lib/caviar` Pair/ReservoirOracle, `lib/royalty-registry-solidity`, `src/PrivatePool.sol`, `src/interfaces/IStolenNftOracle.sol`.
