# SCOUT-3 answer-key fix log (scripts/scout/sample3.py)

Source: SCOUT-2 `sample.json` (read only). Universe: the 11 SCOUT-2 sample projects except 2023-06-lybra; reserve 2023-09-asymmetry.

## 2023-01-numoen (sample): graded locations 5 -> 4
- REFUSED 2023-01-numoen#L05 (2023-01-numoen:M-04): `src/periphery/UniswapV2/libraries/UniswapV2Library.sol` has no lines and no functions

## 2023-04-ens (sample): graded locations 4 -> 4
- no change

## 2023-09-asymmetry (reserve): graded locations 12 -> 13
- ADDED 2023-09-asymmetry:M-05 -> 2023-09-asymmetry#L13: `contracts/strategies/votium/VotiumStrategy.sol` lines [[10, 196]]; rule: title contract, declaration span; title: "Reward sandwiching in VotiumStrategy"

## 2023-10-party (sample): graded locations 7 -> 7
- no change

## 2023-10-real-wagmi (sample): graded locations 11 -> 11
- no change

## 2023-12-ubiquity (sample): graded locations 4 -> 4
- no change

## 2024-02-thruster (sample): graded locations 4 -> 5
- ADDED 2024-02-thruster:M-04 -> 2024-02-thruster#L05: `thruster-protocol/thruster-clmm/contracts/ThrusterPoolDeployer.sol` functions ['claimGas']; rule: title contract, body functions declared in its file; title: "Incorrect gas claiming logic in `ThrusterPoolDeployer`"

## 2024-03-amphor (sample): graded locations 5 -> 5
- no change

## 2024-03-pooltogether (sample): graded locations 7 -> 7
- no change

## 2024-04-teller-finance (sample): graded locations 25 -> 25
- no change

## 2024-11-oku (sample): graded locations 15 -> 15
- no change

## 2025-07-cap (sample): graded locations 9 -> 9
- no change

**Total (sample, 11 projects): graded locations 96 -> 96 (28 with a High); in-scope lines 27807.**
