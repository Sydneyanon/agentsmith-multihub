# Six autopilot runs against a daily cap of five: evidence and status (2026-12-04)

Status: NOT EXPLAINED. A hypothesis is consistent with the evidence, but it is unconfirmed. Confirming it needs one read-only
database query, which has not been authorised and was not run.

## Evidence used

All of it was authorised: production logs plus code in this branch. The production database was not read.

1. Autopilot machine log buffer (`fly logs --no-tail`, machine 48ed1eeb944028), saved as `autopilot-log-buffer.txt`.
   - 06:27 cycle:
     - 5 `autopilot_run_started` lines: 1inch/delegating, 1inch/limit-order-protocol, dromos-labs/metadex-public,
       dromos-labs/metadex-slipstream-public, nadohq/nado-contracts;
     - 6 `autopilot_run_finished` lines, all succeeded;
     - 2 `autopilot_refused` lines: the 1inch solana repositories, on deployable_contract_source.
   - The sixth run, `4f9360f4-5c33-4088-8f3d-7a06727aafc2` (1inch/token-plugins, per the hub verdicts), has a finish line at
     06:27:26 but no start line, no `autopilot_run_resumed` line and no `resumed: true` field.
   - 07:27, 08:27 and 09:27: `autopilot_cap_reached` with `startedLast24h: 5`.
   - 10:27: `autopilot_off`; `autopilot_finished` with status off, `evaluated: []`, and control
     `{enabled: false, dailyCap: 5, startedLast24h: 5}`.
2. Code at db77887. This is the code in this branch; the deployed build was not compared byte for byte.
   - `apps/api/src/autopilot/autopilot.ts`:
     - `readControl` counts `research_target_decisions` rows with `decided_by_kind = 'policy'` and `decided_at` within the
       last 24 hours.
     - The run loop re-reads the control after each run and breaks at the cap.
     - A resumed run logs `autopilot_run_resumed` and `resumed: true`.
   - `apps/api/src/approvals/store.ts` `approveByPolicy` is idempotent: if a decision already exists for the proposal (the
     same repository and commit), it returns that PRIOR decision and does not insert a new one.

## What this rules in and out

- If all six starts had inserted fresh policy decisions, the loop would have stopped after the fifth (break at
  `startedLast24h >= dailyCap`). It did not stop, so when the loop checked, at most four of the five earlier starts were
  counted.
- **Hypothesis H1 (unconfirmed):** one approval reused an earlier policy decision (`idempotent: true`) whose `decided_at` was
  more than 24 hours old.
  - That run would not be counted, which explains 6 runs against a counter of 5.
  - H1 does NOT explain the missing start line, because the start line is logged on the reuse path too. The missing line
    could be a gap in the platform log buffer, or a difference between the deployed build and db77887.
- **Hypothesis H2 (unconfirmed):** a run started through a path outside `runAutopilot`, for example a manual or hub-approved
  run.
  - Its finish line falls between the 06:27:20 refusal and the 06:27:28 start, inside the autopilot loop. That makes H2 less
    likely, but the logs do not rule it out.

## Authorised next step (not taken)

The following read-only query, run by someone authorised to read production, settles it:

    SELECT id, repository, commit_binding, decided_by_kind, decided_at FROM research_target_decisions
    WHERE decided_by_kind = 'policy' ORDER BY decided_at DESC LIMIT 12;

Add the `workflow_runs` row for 4f9360f4, with `created_at` and the decision it references.

- If token-plugins' decision predates 2026-12-03 06:27 UTC, H1 holds.
- In either case the autopilot is OFF, and the 10:27 pass evaluated nothing. There is no live exposure while it stays off.

If H1 holds, the cap counts DECISIONS rather than RUNS STARTED. That would be a real policy bug to fix before the autopilot is
ever re-enabled, for example by counting `workflow_runs` started by policy in 24 hours. This is a design observation only; no
change has been made.
