# Honest matrix (master plan B5), generated

Source: `eval/loop/calibration/matrix-0002.json` sha256 3261248063bf6954909c73af62403ee2d42b3ce80622f3239f87c08faf552d77. Generator: `scripts/calibration/honest-matrix.ts`. Dev only (SmartBugs-curated is burned); not "improved"; no held-out data read.

**Library detection (seen data, development set, not a sealed result): 96/143 at the bug line (within 5 lines), strict class; file level 102/143. Union of Structural and Slither.**

The 143 are labelled entries with code (143 SmartBugs-curated), not the 1,072-entry library (919 DeFiHackLabs entries have no code). 10 other entries have no line labels and are not in this figure.

## By class (union, line ±5 strict, strict class)
| Class | Detected | Entries |
|---|---|---|
| unchecked-call | 52 | 52 |
| reentrancy | 30 | 31 |
| access-control | 11 | 18 |
| arithmetic | 0 | 15 |
| bad-randomness | 3 | 8 |
| denial-of-service | 0 | 6 |
| time-manipulation | 0 | 5 |
| front-running | 0 | 4 |
| other | 0 | 3 |
| short-addresses | 0 | 1 |

## By engine
| Engine | Scored | File | Line or function | Line ±5 strict | Function | File, strict class | File, broadened class | Line ±5 strict, strict class |
|---|---|---|---|---|---|---|---|---|
| Structural (engine) | 143 | 91 | 90 | 87 | 88 | 86 | 5 | 82 |
| Slither (engine) | 135 | 87 | 87 | 87 | 87 | 84 | 3 | 84 |
| Union of Structural and Slither | 143 | 102 | 101 | 99 | 101 | 99 | 3 | 96 |

## Still missed (47), by reason
- a Slither detector that maps to no class fired (mostly informational: solc-version 43 of 43): 43
- hit elsewhere in the file or only with a broadened class: 2
- Slither did not analyse it: 2

solc-version is an informational pragma detector; it cannot find a labelled bug, and on 16 missed entries it is the only one that fired. 17 of the 47 missed entries have a detector that could plausibly relate to the class (timestamp, tautology, controlled-array-length, calls-loop, low-level-calls).

## Slither detectors that map to no class, fired on a still-missed entry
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

## By class, all levels (union)
| Class | Entries | File | Line ±5 strict | Line strict, strict class | File, broadened class | Still missed | Missed with a no-class detector |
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
