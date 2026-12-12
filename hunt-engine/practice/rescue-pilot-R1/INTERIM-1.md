# Rescue pilot R1: interim 1 (12 Dec 2026). Stopped: per-run caps too small. No grading done; the key is unread.

## What happened
The first wave ran 7 agents: harness builders for all 3 cases, and reviewers A and C for sukukfi and bitvault. **All 7
were stopped by their per-run token cap**, after 3 to 10 minutes each.

| run | stage | case | tokens (cap basis) | processed | output |
|---|---|---|---|---|---|
| hb20a7b | harness | sukukfi | 105,951 | 1,083,143 | 4 harness files, no harness.json |
| ha99e41 | harness | bitvault | 106,509 | 1,350,444 | 4 harness files, no harness.json |
| hf1899b | harness | hybra | 105,769 | 1,399,155 | 4 harness files, no harness.json |
| b2ceb05 | reviewer A | sukukfi | 147,099 | 1,973,699 | 1 claim, 0 dismissed |
| bd52493 | reviewer C | sukukfi | 145,799 | 1,939,162 | 0 claims, 0 dismissed |
| ba708bb | reviewer A | bitvault | 145,226 | 3,559,498 | 1 claim, 0 dismissed |
| b484c29 | reviewer C | bitvault | 149,352 | 2,595,526 | 0 claims, 0 dismissed |

- Pilot spend: 905,705 tokens (cap basis) and 13.9M processed tokens.
- Ledger dollars: $64, counted at the dollar cap for each run. Runs stopped by the cap report no cost, so the real
  figure is unknown.
- Hybra's reviewers were not launched.

## Cause (operator planning error)
The runner's cap counts the largest single context plus output. The core contracts in these repos are large:
- TroveManager.sol 91 KB and BorrowerOperations.sol 65 KB (bitvault);
- ERC7575VaultUpgradeable.sol 103 KB (sukukfi).

Reading three or four of them fills about 145K of context before the reviewer has written anything. LW-1's records
already showed reviewer runs of up to about 230K per run on smaller codebases. Setting 160K was wrong.

## Consequence under the pre-registration
- The base runs produced 2 claims and 0 dismissed items in total.
- The rescue stage needs dismissed items, so it has nothing to work on.
- Completing the pilot with adequate caps does not fit in the remaining 1.59M of the 2.5M hard cap.
- Under PREREG's outcome rule this pilot is **INCOMPLETE**.
- No rescue, matcher or Sentinel run happened. Nothing was graded and the key was not opened.

## What it says (and does not say)
Nothing about whether rescue works. It does show:
- a real AgentSmith reviewer needs well over 150K of context on 2025-size contest code;
- any capped experiment must size its caps from these numbers, not from older, smaller cases.
