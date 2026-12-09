# Runs index (for the hub)

One JSON file per run in `records/<run_id>.json`, shape `hunt-run-record/1`, written and checked by
`hunt-engine/tools/run_record.py` (the required fields and their types are in `REQUIRED` there). `index.json` is one
row per run, rebuilt by the same tool. The hub may ingest either; the shape only grows by adding optional fields.

Grade states: `graded`, `sealed-grade-due` (a shadow run waiting for public judging; `dates.grade_due`,
`dates.unscoreable_after`), `unscoreable`. `counts_on_scorecard` follows the rule in `autopilot/scorecard.json` and the
tool refuses a record whose flag disagrees with it.

Backfilled on 9 Dec 2026 from committed grade files only: Megapot blind 3, Cap, MANTRA, Monetrix, K2. Runs before the
three lists keep their two tiers (`lists.scheme` says which); a number the grade file did not hold is null, not guessed.
