# B9 step 3: development plan for `RB-SINK/1` (written and pushed before the rule is run on any data)

**Status: development data only.** Every input below has already been seen (matrix-0002's library cells, the library, the
mutation fixed controls, the 31 development pairs and the 27 misses). A gain here is **not evidence**. This run only decides
whether `RB-SINK/1` is worth a sealed grade, and a sealed grade needs the lead's (Grok's) approval and its own preregistration
citing `step3-randomness-rule.md` by sha256. Nothing here changes `apps/api/src/engine/capabilities.ts` or
`apps/api/src/library/classes.ts`. This file is not edited after the run; the result goes in new files
(`step3-dev-result.json`, `step3-dev-result.md`).

## Pinned code (sha256; branch `claude/b9-step2`, parent commit b7a81d8)
| What | Path | sha256 |
|---|---|---|
| The rule (unchanged, PARKED/DRAFT) | `eval/brief/B9/step3-randomness-rule.md` | a9ff260ca892108ce1c6c2d4b30fc2106399dff24ed6074d6353d73515c366a7 |
| Ambiguity resolutions R0-R18 (written before any data) | `eval/brief/B9/step3-rule-resolutions.md` | 8d3e0ea7c0bb98190cdef6bf0db0e3d317fe0d91088589b94ce6648d1c5fbf12 |
| Implementation (applies the rule; metrics; run guard) | `scripts/calibration/rb-sink.ts` | 0179d3a65ac527598f27e7f7c321d3b7e5277001d65aa76acb26500d9732713a |
| Synthetic-case tests (53, green) | `scripts/calibration/rb-sink.test.ts` | 139824f822eddba5ad5689935af22ca23e9e693dff500223a1a85222f5e341bd |
| Solidity parser (in-repo, no package version) | `apps/api/src/analysis/solidity/parser.ts` | 5ae00873f14ac11596cad959f9394a0925c657a260a66b27338f0dad40704291 |
| Its lexer | `apps/api/src/analysis/solidity/lexer.ts` | d6c36bad774ac95211368da57dc9d79a3aa83975a876ba4c95ce3e3bbff49e5e |
| Incumbent `hit` / `INCUMBENT` | `scripts/calibration/n30.ts` | d9519e2038a9aa8751a21ba0555f0706fe5b94ef2f3143b472adb2479c01843f |
| Incumbent class counting | `apps/api/src/library/classes.ts` | 1950f1ad458c165c79500b46518499953c29fbfe5ecc669bbdc096ea9d886396 |
| Lockfile (the toolchain: tsx, vitest, typescript) | `package-lock.json` | 218b804f5a7cab728368ce9e29fcfc680dce25976caa9a9b9dab22f10785a681 |

The repository has no third-party Solidity parser; the parser is the repository's own (R0). The tests cover every source and the
excluded values, taint passing and blocking (calls, parameters, state variables, source order, tuples), each sink (s1-s4, with
negative cases: right operand of `%`, mapping, parameter array, `bytes`), the timestamp-only comparison deferred to `TM-GATE/1`,
each effect (e1 with each gate kind and early exit, each value-transfer and state-write kind and their exclusions; e2; e3),
unparsed files, comments and strings, the Clopper-Pearson bounds, the metrics, the misses metric and the run guard.
`npx vitest run scripts/calibration` and `npm run typecheck` are green on this commit.

## Run guard
`rb-sink.ts` refuses to run unless `eval/brief/B9/step3-dev-plan.json` pins, by sha256, every file in the table above, this plan,
and every input below, and each pin matches the file on disk. Each source file it parses must match its row in the pinned source
manifest. Library rows were checked against `parts.*.sha256` of `library/records/entries.json` (163 of 163 match).

## Inputs (development, already seen)
| Input | Path | sha256 |
|---|---|---|
| Library cells (matrix-0002, run-0002) | `<scratchpad>/run-0002/cells.json` | f1375320674e02a5fe7d86c74e9d83d574c7fe3a3c371b48bffb10c2481aa87e |
| Library entries (1072) | `library/records/entries.json` | 9b1b8d921edf13cbacc9ad1f4b307fe30807b660b74e83175c4e4f55261377e9 |
| Mutation cells (mut3, N-13) | `<scratchpad>/mut3-run-1/cells.json` | 380bc66c6394517c8d39d889a8cedbd2a712d0cb5ea47037031d525da70c4179 |
| Mutation entries (132) | `<scratchpad>/mut3/entries.json` | cb6914747b2ef7004d35e03287bd52c1aab53d24ccf46c45b7dc4559f78b01f1 |
| Real-pair cells (31 dev pairs) | `eval/brief/P1-dev-pairs/cells.json` | 7abf382c97e85dab13c8c8343d6eb80553f5a775ddde8451cdd65b8d6055ecd7 |
| Real-pair entries | `eval/brief/P1-dev-pairs/entries.json` | 3f27654d24f4325f6c97b7adbab688ee46cc25eced548ed3fd7bbaec84bcf2bc |
| The 27 real-pair misses | `eval/brief/P2-misses/misses.json` | bda4cba7f0a4175ab0810a07e198ad94aa03817783877bf0e08c3da0d93ba51d |
| Source manifest (489 files: library 153 vulnerable + 10 fixed, mutation 132 + 132, real 31 + 31) | `eval/brief/B9/step3-dev-sources.json` | a518bc5c1effa8325981d7783b94f64cebdfaf46edba1348e8e070c8c833a7d6 |

`matrix-0002` (`eval/loop/calibration/matrix-0002.json`, 3261248063bf6954909c73af62403ee2d42b3ce80622f3239f87c08faf552d77) is
built from the library cells above; the run reads the cells, not the matrix. Stores: library `~/.cache/agentsmith-library`,
mutation `<scratchpad>/mut3`, real `~/.cache/agentsmith-pairs`. The manifest was built from the entries files and the store
files only (`--manifest`), before any cell, finding or rule output was read. No held-out, sealed, adjudication, blind, dev-pool
or usx-vs path is read. No engine, compiler or network is used.

Command:

    npx tsx scripts/calibration/rb-sink.ts --library <scratchpad>/run-0002/cells.json --library-store ~/.cache/agentsmith-library \
      --mutation <scratchpad>/mut3-run-1/cells.json --mutation-entries <scratchpad>/mut3/entries.json --mutation-store <scratchpad>/mut3 \
      --real-store ~/.cache/agentsmith-pairs --out eval/brief/B9

## Maps
- **Incumbent:** Slither `weak-prng` -> engine class `weak-randomness`, which counts for `bad-randomness` (`INCUMBENT` in
  `n30.ts`, the stored finding classes and `classes.ts`).
- **Candidate:** a version counts as detected for `bad-randomness` when the incumbent counts it, or `RB-SINK/1` marks its source.
  The rule is applied only to versions with a Slither cell in state `ran` (R15). Nothing else changes.

## Metrics (per set: library, mutation, real; never pooled; library is the primary set, R16)
1. **Class precision**, incumbent and candidate: among Slither-ran vulnerable versions counted as detected for `bad-randomness`,
   the share whose library class is `bad-randomness`, with the two-sided 95% Clopper-Pearson interval. Beside it: the same share
   for the files the rule adds (marked, not counted by the incumbent) and for the rule alone.
2. **Recall** of `bad-randomness`, incumbent vs candidate (file level).
3. **Prevalence null:** the share of `bad-randomness` among all Slither-ran vulnerable versions.
4. **Fixed-version fires:** per set, the own-class false-alarm rate on Slither-ran fixed versions under each map (N-30 metric 2),
   and the number of fixed versions the rule marks, by class.
5. **Misses moved:** of the 27 real-pair misses, those whose Slither outcome (`not-ran`, `none`, `file`, `function`) differs
   between the maps; `function` when a marking function has the labelled function's name.
6. **Unparsed** and **no source** counts, per set.

## Reading the criteria (the rule's own adoption bar, applied to development data; it adopts nothing)
INSUFFICIENT when fewer than 3 labelled or fewer than 6 counted files (criterion 5); FAIL when class precision is below 50%, or not
strictly above both the incumbent (undefined incumbent precision fails, R17) and the prevalence null, or recall is not strictly
above the incumbent; PASS (point estimate) when those hold but the Clopper-Pearson lower end is at or below 0.5; PASS when it is
above. "Noisy" when the own-class fixed false-alarm rate rises by more than 10 points on any set. Whatever the reading, the
result is development information and is reported with that label; failures are kept.
