# Honest matrix (master plan B5), generated

Source: `eval/loop/calibration/matrix-0002.json` sha256 3261248063bf6954909c73af62403ee2d42b3ce80622f3239f87c08faf552d77. Generator: `scripts/calibration/honest-matrix.ts`. Dev only (SmartBugs-curated is burned); not "improved"; no held-out data read.

**Headline:** 96 of 143 labelled entries detected by Structural ∪ Slither **within 5 lines of a labelled line, with the strict class**. 10 entries have no line labels and are not in this figure.

| Engine | Scored | File | Line or function | Line ±5 strict | Function | File, strict class | File, broadened class | Line ±5 strict, strict class |
|---|---|---|---|---|---|---|---|---|
| Structural | 143 | 91 | 90 | 87 | 88 | 86 | 5 | 82 |
| Slither | 135 | 87 | 87 | 87 | 87 | 84 | 3 | 84 |
| Union | 143 | 102 | 101 | 99 | 101 | 99 | 3 | 96 |

## Still missed (47), by reason
- unmapped detector fired: 43
- hit elsewhere or broadened: 2
- slither not analysed: 2

## Slither detectors that fired on a still-missed entry but map to no class
| Detector | Missed entries |
|---|---|
| solc-version | 43 |
| naming-convention | 13 |
| timestamp | 10 |
| deprecated-standards | 9 |
| constable-states | 8 |
| controlled-array-length | 6 |
| cache-array-length | 3 |
| costly-loop | 3 |
| external-function | 3 |
| tautology | 3 |
| erc20-interface | 2 |
| events-maths | 2 |
| too-many-digits | 2 |
| boolean-equal | 1 |
| calls-loop | 1 |
| events-access | 1 |
| low-level-calls | 1 |
| shadowing-local | 1 |
| unused-state | 1 |

## By class (union)
| Class | Entries | File | Line ±5 strict | Line strict, strict class | File, broadened class | Still missed | Missed with an unmapped detector |
|---|---|---|---|---|---|---|---|
| access-control | 18 | 16 | 14 | 11 | 3 | 7 | 6 |
| arithmetic | 15 | 0 | 0 | 0 | 0 | 15 | 14 |
| bad-randomness | 8 | 3 | 3 | 3 | 0 | 5 | 5 |
| denial-of-service | 6 | 0 | 0 | 0 | 0 | 6 | 5 |
| front-running | 4 | 0 | 0 | 0 | 0 | 4 | 4 |
| other | 3 | 0 | 0 | 0 | 0 | 3 | 3 |
| reentrancy | 31 | 31 | 30 | 30 | 0 | 1 | 0 |
| short-addresses | 1 | 0 | 0 | 0 | 0 | 1 | 1 |
| time-manipulation | 5 | 0 | 0 | 0 | 0 | 5 | 5 |
| unchecked-call | 52 | 52 | 52 | 52 | 0 | 0 | 0 |
