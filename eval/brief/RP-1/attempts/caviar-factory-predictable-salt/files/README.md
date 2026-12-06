# caviar-factory-predictable-salt

Finding: `Factory.create` passes the caller-supplied `_salt` verbatim to
`privatePoolImplementation.cloneDeterministic(_salt)`. The deployment address therefore depends only on the salt,
not on `msg.sender`, so it is fully predictable. An attacker can watch the mempool and front-run a victim's
`create` with the same salt to obtain the pool (and its ownership NFT) at the exact identity the victim intended.

Tests (`test/FactorySaltFrontrun.t.sol`):

- `test_frontrunCreateHijacksVictimSalt` (PROOF): the attacker front-runs the victim by calling `create()` with the
  victim's salt. On the vulnerable code the deployed pool is created under that exact salt, so the pool's recorded
  `creationSalt` equals the victim's salt -- the attacker captured the victim's chosen pool identity and its NFT.
  Asserts the recorded `creationSalt` equals the victim's salt. On a fixed Factory (salt mixed with `msg.sender`)
  the attacker's pool is deployed under a different salt, so the recorded value differs and the assertion fails.
- `test_createMintsPoolNftToCaller`: sanity check that `create()` mints the pool-ownership NFT (id == pool address)
  to the caller. Passes on both the vulnerable and fixed versions.

Stubs (dependencies the target imports): `lib/solady/src/utils/LibClone.sol` (deterministic-by-salt clone deployer),
`lib/solmate/src/{tokens/ERC20,tokens/ERC721,auth/Owned,utils/SafeTransferLib}.sol`, `src/PrivatePool.sol`
(records the salt it is deployed under), `src/PrivatePoolMetadata.sol`.
