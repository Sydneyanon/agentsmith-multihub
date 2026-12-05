# oz-uupsupgradeable-onlyproxy proof

Target: `contracts/proxy/utils/UUPSUpgradeable.sol` (OpenZeppelin UUPSUpgradeable).

The vulnerable code exposes `upgradeTo`/`upgradeToAndCall` with no proxy guard,
so they can be invoked directly on the implementation contract instead of only
through a delegatecall from a proxy. The fix adds the `onlyProxy` modifier which
reverts such direct calls.

Stubs provided (imports the target needs):
- `contracts/proxy/ERC1967/ERC1967Upgrade.sol` — minimal base supplying
  `_getImplementation`, `_upgradeToAndCallSecure`, `_IMPLEMENTATION_SLOT`, and a
  plain `getImpl()` read-back of the stored implementation pointer.
- `contracts/interfaces/draft-IERC1822.sol` — `IERC1822Proxiable` interface the
  fixed target implements.

## Tests

- `test_implementationUpgradedDirectly` (PROOF): Deploys the implementation
  directly and, through a helper poked with a value-only low-level call so any
  guard revert is swallowed, calls `upgradeTo` on the implementation itself.
  Asserts the implementation's stored pointer now equals the attacker address.
  Passes on vulnerable (direct upgrade succeeds, pointer corrupted); on fixed
  the `onlyProxy` guard reverts the direct call, the pointer stays zero, and the
  assertion fails.
- `test_freshImplementationPointerIsZero`: Sanity check that a newly deployed
  implementation starts with a zero stored implementation pointer. Passes on
  both versions.
