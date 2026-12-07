# SCOUT-5 selection and gate log (scripts/scout/sample5.py)

Seed 20261209.

## Rules (pool: SCOUT-2 `out`)
- 2023-02-bond: R6 not Code4rena (no pot in the contest repository)
- 2023-02-ethos: R5 no foundry.toml in the project root
- 2023-04-gmx: R2 famous sponsor 'gmx'
- 2023-05-party: R1 sponsor 'party' seen by the AI before
- 2023-05-perennial: R1 sponsor 'perennial' seen by the AI before
- 2023-06-stader: R2 famous sponsor 'stader'
- 2023-06-unstoppable: R3 size 79 lines
- 2023-09-ondo: R2 famous sponsor 'ondo'
- 2023-12-autonolas: R2 famous sponsor 'autonolas'
- 2023-12-initcapital: eligible
- 2024-02-rubicon-finance: R6 not Code4rena (no pot in the contest repository)
- 2024-03-gitcoin: R2 famous sponsor 'gitcoin'
- 2024-04-renzo: R2 famous sponsor 'renzo'
- 2024-05-olas: R2 famous sponsor 'olas'
- 2024-08-velar-artha: R3 size 18 lines
- 2024-10-ethos-network: R5 no foundry.toml in the project root
- 2024-10-ramses-exchange: eligible
- 2024-11-teller-finance-update: R1 sponsor 'teller' seen by the AI before
- 2024-12-numa-audit: R3 size 11441 lines
- 2025-04-burve: R6 not Code4rena (no pot in the contest repository)
- 2025-07-malda: R6 not Code4rena (no pot in the contest repository)

## Gate order: 2023-12-initcapital, 2024-10-ramses-exchange

- **2023-12-initcapital**: setup FAILED: [deps4] FAIL: 39 imports do not resolve, e.g. '@openzeppelin-contracts-upgradeable/proxy/utils/Initializable.sol' from contracts/risk_manager/RiskManager.sol (0 libraries); gate FAIL at step a: `setup failed: [deps4] FAIL: 39 imports do not resolve, e.g. '@openzeppelin-contracts-upgradeable/proxy/utils/Initializable.sol' from contracts/risk_manager/RiskManager.sol`
  - step a: `setup (deps4.py) matches deps4-lock.json` -> rc 1
- **2024-10-ramses-exchange**: setup ok (2 libraries); gate PASS
  - step a: `setup (deps4.py) matches deps4-lock.json` -> rc 0
  - step c: `forge build --offline <10 in-scope files>` -> rc 0
  - step d: `forge test --offline --match-path test/scout4/Gate.t.sol` -> rc 0

Chosen: 2024-10-ramses-exchange. Not tried: none.
