# N-11 location scoring (matrix-0002)

- `labels.json`: 143 SmartBugs-curated entries labelled from the dataset's own lines (explanation.md); 0 labelled lines outside a function.
- Build: `npx tsx scripts/loop/calibration-matrix.ts <run-0002>/cells.json library/records/entries.json eval/loop/calibration/matrix-0002.json --labels eval/brief/N-11/labels.json`

| Engine | Scored | File | Line (±5) | Function | Strict class | Broadened class |
|---|---|---|---|---|---|---|
| Structural | 143 | 91 | 90 | 88 | 86 | 5 |
| Slither | 135 | 87 | 87 | 87 | 84 | 3 |
| Union | 143 | 102 | 101 | 101 | 99 | 3 |

- Grok's figures were file 102 and line 97 for the union. File matches. Line differs by 4. The window is not the cause: I get 101 at ±0, ±2 and ±5. The only file hit without a line hit here is `sb-access-control-arbitrary-location-write-simple`. I do not have Grok's per-entry CSV. `location-by-entry.json` lists every entry's hits so the 4 can be found by diff.
- Slither scores 135 of 143: 8 entries did not compile (`compile_failed`).
- Status: graded on dev (SmartBugs is burned, `eval/README-burned.md`); not "improved".
