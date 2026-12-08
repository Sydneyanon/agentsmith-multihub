# miss autopsy: M-01 - Arbitrum Retryable-Ticket Refund/Value Not Verified Enables Timelock ETH Exfiltration

run: `/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/wt-hunt/hunt-engine/runs/blind-olas-gov-pass2-20261208-094500`  ·  generated 2026-12-08 10:22 UTC (UTC+0000)

functions: checkTransaction, _verifySchedule, _verifyBridgedData, processBridgeData (GuardCM)

| signal | flagged? | detail |
|---|---|---|
| money_map | yes | GuardCM.checkTransaction flows=1 |
| static | no |  |
| fork_diff | no |  |
| untested_money | no |  |
| time_adversary | no |  |
| order_swap | no |  |
| shadow_ledger | no |  |
| fuzz | yes | foundry-invariant/long: property_cm_no_value_leak (grader-confirmed); foundry-invariant/short: property_cm_no_value_leak (grader-confirmed); medusa/long: property_cm_no_value_leak (grader-confirmed); medusa/short: property_cm_no_value_leak (grader-confirmed) |

**cheapest signal that flagged it:** fuzz

candidate detector appended to `/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/olas-autopsy-detectors.jsonl`:

```json
{
 "id": "DET-M-01-202612081022",
 "created": "2026-12-08T10:22:20+00:00",
 "from_finding": "M-01",
 "title": "Arbitrum Retryable-Ticket Refund/Value Not Verified Enables Timelock ETH Exfiltration",
 "status": "candidate",
 "cheapest_signal": "fuzz",
 "signals_that_hit": [
  "money_map",
  "fuzz"
 ],
 "rule": "signal from fuzz already pointed here; raise its rank weight for findings tagged ['guard bypass', 'eth value', 'refund address', 'bridge', 'arbitrum', 'timelock']"
}
```
