# SCOUT-4b build gate log (scripts/scout/gate4.py)

Seed 20261208. Order: 2024-02-althea-liquid-infrastructure, 2023-09-asymmetry, 2024-01-napier, 2023-11-panoptic, 2024-03-dittoeth.

- **2024-02-althea-liquid-infrastructure**: PASS
  - step a: `setup (deps4.py) matches deps4-lock.json` -> rc 0
  - step c: `forge build --offline <3 in-scope files>` -> rc 0
  - step d: `forge test --offline --match-path test/scout4/Gate.t.sol` -> rc 0
- **2023-09-asymmetry**: FAIL at step d: `Error (2333): Identifier already declared.`
  - step a: `setup (deps4.py) matches deps4-lock.json` -> rc 0
  - step c: `forge build --offline <4 in-scope files>` -> rc 0
  - step d: `forge test --offline --match-path test/scout4/Gate.t.sol` -> rc 1
- **2024-01-napier**: FAIL at step c: `Error (7407): Type contract ITranche is not implicitly convertible to expected type contract IERC20.`
  - step a: `setup (deps4.py) matches deps4-lock.json` -> rc 0
  - step c: `forge build --offline <39 in-scope files>` -> rc 1
- **2023-11-panoptic**: PASS
  - step a: `setup (deps4.py) matches deps4-lock.json` -> rc 0
  - step c: `forge build --offline <13 in-scope files>` -> rc 0
  - step d: `forge test --offline --match-path test/scout4/Gate.t.sol` -> rc 0

Pilot: 2024-02-althea-liquid-infrastructure, 2023-11-panoptic. Not tried: 2024-03-dittoeth.
