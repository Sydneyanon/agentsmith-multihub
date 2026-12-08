# miss autopsy: M-01 - Arbitrum Retryable-Ticket Refund/Value Not Verified Enables Timelock ETH Exfiltration

run: `/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/wt-hunt/hunt-engine/runs/blind-olas-gov-20261208-082052`  ·  generated 2026-12-08 10:22 UTC (UTC+0000)

functions: checkTransaction, _verifySchedule, _verifyBridgedData, processBridgeData (GuardCM)

| signal | flagged? | detail |
|---|---|---|
| money_map | no |  |
| static | no |  |
| fork_diff | no |  |
| untested_money | no |  |
| time_adversary | no |  |
| order_swap | no |  |
| shadow_ledger | no |  |
| fuzz | no |  |

**cheapest signal that flagged it:** none

candidate detector appended to `/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/olas-autopsy-detectors.jsonl`:

```json
{
 "id": "DET-M-01-202612081022",
 "created": "2026-12-08T10:22:20+00:00",
 "from_finding": "M-01",
 "title": "Arbitrum Retryable-Ticket Refund/Value Not Verified Enables Timelock ETH Exfiltration",
 "status": "candidate",
 "cheapest_signal": null,
 "signals_that_hit": [],
 "rule": "no cheap signal fired; candidate: add a promise covering: GuardCM allows a CM schedule by (target, selector, chainId) only. It ignores the ETH value of the schedule and ProcessBridgedDataArbitrum ignores the retryable-ticket refund addresses, so a compromise"
}
```
