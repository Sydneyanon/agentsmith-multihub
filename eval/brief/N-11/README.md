# N-11 location scoring (matrix-0002)

- `labels.json`: 143 SmartBugs-curated entries labelled from the dataset's own lines (explanation.md); 0 labelled lines outside a function.
- Build: `npx tsx scripts/loop/calibration-matrix.ts <run-0002>/cells.json library/records/entries.json eval/loop/calibration/matrix-0002.json --labels eval/brief/N-11/labels.json`

| Engine | Scored | File | Line or function (`hit_line`) | Line ±5 strict (`hit_line_strict`) | Function | Strict class | Broadened class |
|---|---|---|---|---|---|---|---|
| Structural | 143 | 91 | 90 | 87 | 88 | 86 | 5 |
| Slither | 135 | 87 | 87 | 87 | 87 | 84 | 3 |
| Union | 143 | 102 | 101 | 99 | 101 | 99 | 3 |

- `hit_line` is line-OR-function (a matching finding within 5 lines of a labelled line, or anywhere in a labelled function). Grok's Phase 1 verification: report a strict line score too. `hit_line_strict` needs a matching finding within 5 lines of a labelled line, no function fallback. Union: 99 strict, which matches Grok's corrected figure (Grok's earlier 97 came from a Slither extraction bug on Grok's side). The two union entries that hit by function but not by line: `sb-access-control-parity-wallet-bug-1`, `sb-reentrancy-reentrancy-bonus`.
- Rebuilt from the same inputs as before (cells sha256 f1375320…, entries sha256 be614517…, the library file before N-10's added fields): apart from the rule text and the two new fields, the matrix is identical. Log: `n11-strict.log`.
- Slither scores 135 of 143: 8 entries did not compile (`compile_failed`).
- Status: graded on dev (SmartBugs is burned, `eval/README-burned.md`); not "improved".
