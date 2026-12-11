# Leads kept for separate validation (not claims, not evidence for any rule)

Past contests only; practice. Each still needs: an independent reproduction, a check against the contest's full
published findings (was it already found / judged?), and a contest-exclusion check. Sentinel rated all three REAL and
new to their run on unmodified code with unprivileged calls (one uses a normal owner/DAO operation as a precondition).

| Case | Item | Mechanism (short) | Sentinel severity | Test (host run folder, see precheck/evidence/runs/<host>/test/) |
|---|---|---|---|---|
| P03 | ra8ecfc-s05 | `transferWithdrawReserve` drains the next epoch's WithdrawProxy and its later claim books the loss a second time; LP book 0.39 ETH vs 53.26 ETH cash | High/Med | host ra28053, Triage.t.sol |
| P06 | r1be2bc-d01 | knot de-registered while its snapshot is 0 falls back to the live accumulator; staker over-claims 5 ETH, collateralized owner's claim reverts | Med | host rf6f01f, SyndicateTriage.t.sol / LSDNTriage.t.sol |
| P09 | r2380aa-s07 | stale Morpho totals trigger the full-exit branch; `undeploy` returns the requested amount, not the withdrawn one; other holder stranded, vault bricked | Med/High | host rb9aa4b, MorphoCopy-based test |

Status: queued for validation; nothing run yet.
