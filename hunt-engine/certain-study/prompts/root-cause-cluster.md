# Root-cause grouping (certain-study, blind)
Read `/tmp/claude-0/s/525999355846/scratchpad/blind/cluster-input.json`: for four contests, every claim an automated
hunt made (id, title, root cause, functions). The first letter of the id is the reviewer (A, B, C, D) who wrote it.
Read nothing else (never open /home/user/agentsmith-multihub; no web).

Within each contest, group the claims that have **the same root cause** (the same faulty line or missing check, so one
fix would remove both), even when they describe different symptoms. Same function or same area with different causes
are NOT the same group. Every claim belongs to exactly one group (most groups have one member).

Write `/tmp/claude-0/s/525999355846/scratchpad/blind-out/clusters.{MODEL}.json` =
{"reader": "{MODEL}", "contests": {"<contest>": [{"members": ["A-01", "C-03"], "root": "<one line>"}, ...]}}
Validate it parses. Reply with one line: groups per contest.
