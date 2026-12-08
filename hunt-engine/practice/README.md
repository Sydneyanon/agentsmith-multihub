# Practice runs on old contests (never scores)

Purpose (TSK, 8 Dec 2026): run the engine with the findings library and the AI review step on old contests (TSK cut the first batch to 5)
that are inside the library's time range and not on the hold-out list, autopsy every miss, and turn it into a pattern
or rule. `trend.jsonl` logs recall and precision per contest in the order they were run.

Per contest:
1. Clone at the contest commit; move tests and scripts out of the way; `./hunt run <target> --budget-minutes 12 --new-stages none`.
2. `scripts/similar.py <workspace/src> 12 <contest>`: the contest's own findings are left out of the lookup.
3. One reviewer and harness writer (Opus 5.5), which may not read the library, reports or any answer key.
4. `./hunt resume <run> --from-stage 2 --budget-minutes 14 --new-stages none (short confirm only, TSK 8 Dec)`.
5. Only then: `tools/practice_key.py`, grade by hand (a claim matches a finding only on the same root cause), autopsy.

Limits to keep in mind: these contests are old enough for the model to have seen their reports, so practice recall
is an upper bound; it shows where the pipeline breaks, not how good it is.
