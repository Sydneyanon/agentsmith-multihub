# Hunt engine status (status only)

`hunt-status.json` is what the hub's Live page shows about the hunt engine on the research box (GET /v1/hunt/status).
It is written by:

    npm run hunt:status -- --runs /home/box/hunt-engine/runs --library /home/box/hunt-library

and compiled into `apps/api/src/hunt/status.generated.ts` (like the loop ledger), so the API never reads the box.

What it holds: run names, contest names, times, stage and tool states, durations, and raw counts (flags, breaks, leads),
plus library counts (promises, past findings, detectors, proposals, X-hack inbox lines). What it never holds: finding titles,
code locations, property names, box paths, or anything sealed. `buildRun()` in `apps/api/src/hunt/status.ts` is an
allow-list, and `validateHuntStatus()` refuses a record with a box path or a finding field.

It is a snapshot: the Live page treats a "running" in it as running only for 15 minutes after `exported_at`. A live feed
(the box pushing this record to the hub every minute) is not connected yet; it needs a write token and is TSK's call.
