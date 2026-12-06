# PHASE-B amendment 1: scorer bug in the "lead" tables (found after the first scoring)

The preregistered rule (prereg.md, section 3) is unchanged. This amendment fixes an **implementation** error in
`scripts/phase-b/score.py`. It was found by reading the first output.

## The bug

`table(sel, key="detected")` takes the per-row key to count. Seven calls that build the **lead** tables omitted the key, so every
"lead" table repeated the "detected" one. The first output showed lead = detected for every engine: Structural 4/186 under both,
Weirdness 0/186 under both. That is impossible: a class-matched hit is also a lead, and Weirdness never detects.

Unaffected:
- the per-row flags (`raw/per-row.json`);
- the twin tables, the file-level tables and the ±5-line tables, which already passed their keys.

## The fix

A one-argument change in 7 calls: `"lead": table(X)` becomes `"lead": table(X, "lead")`. Nothing else changed.

| file | sha256 |
|---|---|
| frozen scorer (commit d09ef82, pinned in prereg.json) | `3ebc7d887d61853c8c8898e89268e03374918b7118f21c97650c7a7eb287606f` |
| fixed scorer | `f3752c0f1776566982b6d525ae15c868907079cb134e6b7e2d9e6acfc95e5c02` |

## What is kept

- **The frozen scorer's output is kept unchanged** in `raw/frozen-scorer-output/` (`result.json` sha256 `0f7cc876…`, and
  `per-row.json`).
- `result.json` in this folder is from the fixed scorer. It runs on the same engine output (`raw/engines-raw.json`, sha256
  `011bc23c…`).
- Every "detected" number is identical in both outputs. Only the "lead" tables differ.
