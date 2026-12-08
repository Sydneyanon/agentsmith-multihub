# AI step 04 — Dedupe by root cause + self-duplicate check

Input: `{run}/ai-tasks/out/triage.json`, `{run}/results.json`.
Borrowed (MIT): mdpsec/bug-bounty-hunting-prompts `phases/phase-10-self-duplicate-check.md` (duplicate standard: same root cause +
same fix = duplicate, regardless of entry point), plamen consensus/dedupe phase.
1. Group TRUE findings whose fix is the same line/logic change. Keep the highest-impact framing as primary.
2. Dupe check BEFORE reporting (SCOUT-4 lesson): compare each primary against the contest's known-issues file and any public
   report for this (past) contest; mark `public_duplicate: true` when the same root cause is already public.
Output `{run}/ai-tasks/out/dedupe.json`: `[{{"group_id","primary_rank","member_ranks","root_cause","fix","public_duplicate","notes"}}]`.
