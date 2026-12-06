# DEV-LIB: a development practice library of documented audit-contest findings (2021–2022)

**Corpus building only.** No engine, analyser, grader, Slither, Structural, rule or AgentSmith detection tool was run on any file
here, and no engine output was read. The only tool run is `solc --bin`, through the project's pragma selection and sandbox
(`scripts/re-corpus/compile-check.ts`). This library is **unseen** and is meant for fair development experiments later.

Built 2026-12-06 on branch `claude/dev-library`, from `origin/claude/re-corpus` (0533ec2). It reuses the RE-CORPUS tools:
`fetch_closure.py`, `compile-check.ts` and `project-check.ts`.

## Result

| | count |
|---|---|
| findings (one manifest row each) | **309** (72 High, 237 Medium) |
| contests | 19: 17 Code4rena, 2 Sherlock. All are production code; none is teaching code |
| findings whose located file compiles | **211 of 309 (68%)**. 75 of the 110 distinct files compile |
| location from the report's own line anchors | 243. Another 35 name the file, and 31 name only the function (see "Location tiers") |
| findings with a fix reference in the report | 27 |
| fixed twins fetched | **15** (11 compile): FrankenDAO 10, fiatDAO 5 |
| stored in `src/` (licence allows it) | 244 rows. The other 65 are recorded by sha256, URL and commit only |
| sealed matches | **0** (125 files checked against 70 held-out hashes) |

### By class

The class vocabulary is `apps/api/src/library/classes.ts`. Each row keeps the original wording in `original_label`.

| class | findings | High | Medium | compile | located by report lines | fixed twin |
|---|---|---|---|---|---|---|
| business-logic | 103 | 33 | 70 | 71 | 82 | 9 |
| token-accounting | 53 | 12 | 41 | 35 | 39 | 0 |
| denial-of-service | 34 | 6 | 28 | 18 | 28 | 0 |
| input-validation | 33 | 3 | 30 | 22 | 21 | 1 |
| access-control | 29 | 3 | 26 | 21 | 24 | 1 |
| signature-replay | 14 | 3 | 11 | 13 | 14 | 0 |
| arithmetic | 11 | 3 | 8 | 9 | 9 | 1 |
| unchecked-call | 9 | 2 | 7 | 9 | 7 | 3 |
| front-running | 8 | 4 | 4 | 4 | 7 | 0 |
| price-manipulation | 5 | 2 | 3 | 2 | 3 | 0 |
| reentrancy | 5 | 0 | 5 | 3 | 4 | 0 |
| initializer | 3 | 0 | 3 | 2 | 3 | 0 |
| arbitrary-call | 1 | 1 | 0 | 1 | 1 | 0 |
| other | 1 | 0 | 1 | 1 | 1 | 0 |
| **total** | **309** | 72 | 237 | **211** | 243 | 15 |

**Weak classes.** Price manipulation and oracle findings (5), and reentrancy findings (5), are thin. Most of the oracle-heavy
2021–22 contests were refused by the project check (see "Skips").

### By contest

| contest | platform | report date | findings | compile | fixed twins | file licence (stored?) |
|---|---|---|---|---|---|---|
| 2021-04-marginswap | code4rena | 2021-05-03 | 12 | 1 | 0 | BUSL-1.1 (no) |
| 2021-09-defiProtocol | code4rena | 2022-01-26 | 23 | 10 | 0 | none (no) |
| 2021-10-defiProtocol | code4rena | 2022-01-26 | 9 | 3 | 0 | none (no) |
| 2021-10-mochi | code4rena | 2021-11-23 | 26 | 3 | 0 | "(c)" (no), AGPL-3.0 (yes), MIT (yes) |
| 2021-10-tally | code4rena | 2021-11-19 | 5 | 5 | 0 | none (no) |
| 2021-11-unlock | code4rena | 2022-04-20 | 16 | 11 | 0 | MIT (yes) |
| 2021-12-perennial | code4rena | 2022-01-24 | 3 | 3 | 0 | Apache-2.0 (yes), BUSL-1.1 (no) |
| 2022-02-concur | code4rena | 2022-05-24 | 42 | 42 | 0 | MIT (yes) |
| 2022-02-foundation | code4rena | 2022-05-19 | 20 | 20 | 0 | MIT (yes) |
| 2022-03-prepo | code4rena | 2022-05-09 | 8 | 8 | 0 | UNLICENSED (no) |
| 2022-05-factorydao | code4rena | 2022-08-02 | 23 | 10 | 0 | GPL-3.0-only (yes) |
| 2022-05-velodrome | code4rena | 2022-08-08 | 23 | 0 | 0 | GPL-3.0-or-later (yes), MIT (yes) |
| 2022-05-vetoken | code4rena | 2022-10-25 | 25 | 25 | 0 | MIT (yes) |
| 2022-08-fiatdao | code4rena | 2022-10-03 | 10 | 10 | 5 | AGPL-3.0-or-later (yes), Apache-2.0 (yes) |
| 2022-08-rigor | code4rena | 2022-09-12 | 26 | 26 | 0 | MIT (yes) |
| 2022-09-vtvl | code4rena | 2022-11-01 | 12 | 12 | 0 | Unlicense (yes) |
| 2022-10-blur | code4rena | 2022-12-08 | 2 | 0 | 0 | MIT (yes) |
| 2022-10-nftport | sherlock | 2022-11-07 | 10 | 10 | 0 | MIT (yes) |
| 2022-11-frankendao | sherlock | 2022-11-23 | 14 | 12 | 10 | MIT (yes) |

## Sources

| source | what was used | licence |
|---|---|---|
| Code4rena contest repositories `code-423n4/<contest>` | the audited code at the audited commit | per file (SPDX) |
| Code4rena findings repositories `code-423n4/<contest>-findings` | `report.md`: the published report (severity, title, links, sponsor and judge comments) | report text |
| Code4rena contest list | `_data/contests/contests.csv` in `code-423n4/code423n4.com` (history, last version 2023-01-25): contest dates and repositories | – |
| Web3Bugs `ZhangZhuoSJTU/Web3Bugs` @ `fd8544e8` | `results/bugs.csv`: the expert bug label, attached as a second label where the dataset has the finding (54 rows) | MIT |
| Sherlock contest and judging repositories `sherlock-audit/<contest>`, `<contest>-judging` | code at the contest HEAD; `README.md` of the judging repository: the published report | per file (SPDX) |
| sponsor fix repositories `Solidity-Guild/FrankenDAO`, `fiatdao/veFDT` | the files at the fix pull requests' head commits (fixed twins) | per file |

**Time window.** Only reports published before 2023-01-01 are used, by the report front matter's `date`. 2023 onwards is RP-2's
sealed search window.

## Method

Each step writes its own file, and labels and locations were fixed before any hash, dedupe or compile step.

1. **Contest metadata** (`scripts/contest_meta.py`). For each contest:
   - the audited commit: the last first-parent commit of the contest repository at or before the contest end, or the commit the
     report's links name (`commit_rule` per row);
   - the repositories to check: the contest repository, its findings or judging repository, and every repository the report or
     contest README names whose owner or name carries a token of the sponsor or contest name ("sponsor-like").
   - Common libraries and tools are left out of the check: OpenZeppelin, solmate, Chainlink, Foundry, Hardhat, Truffle, crytic and
     trailofbits. Other code-423n4 contests that a report only cites are left out too.
2. **Project check** (`scripts/re-corpus/project-check.ts`, approved by TSK). It runs on every such repository and prints yes or no
   only. A contest is used only if none of its checked repositories is refused. Only counts are reported here.
3. **Labels and locations from report text only** (`scripts/parse_reports.py`, `scripts/locate.py`, `scripts/classify.py`).
   These steps write `candidates.json`. Per High or Medium finding:
   - id, severity and the title (original wording);
   - the report's code links (file, ref, line anchors, anchor text);
   - the identifiers and `.sol` files the finding text names;
   - the fix links in the finding section (sponsor comments included).
4. **Hashes, sealed check, dedupe, licence and closures** (`scripts/build_devlib.py`). Import closures come from
   `scripts/re-corpus/fetch_closure.py`, unchanged:
   - remappings, submodules and npm lock files;
   - otherwise the highest version in the package.json range published before the contest start.
   - No source text was changed.
5. **Fixed twins** (`scripts/twins.py`). A fix pull request is used only when it is in a sponsor repository that passed the check.
   The counterpart file at the PR head is kept only if it differs from the vulnerable file. The PRs are merged, so a head can also
   carry earlier merged fixes.
6. **Compile check** (`scripts/re-corpus/compile-check.ts`, unchanged) on the verified image:
   - `AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image-q018`;
   - `scripts/tools-image.sh verify` against lock `f0bb47807d03…` passed before and after (`raw/tools-image-verify-*.txt`);
   - after a "Stack too deep" failure only, the optimizer settings the repository's own `foundry.toml` or `hardhat.config` declares
     were tried, and recorded in `solc_flags`.
7. **Manifest** (`scripts/finalize_devlib.py`).

### Class normalisation (order of precedence)

1. **A manual reading (178 rows; `manual-classes.json`).** It applies where no rule matched the title, or where the title rule
   picked a word that is not the root cause. Two examples: "Malfunction due to extra `nonReentrant` modifier" is a
   denial-of-service, not reentrancy; "`updatePool()` fails if `block.number >= endBlock`" is business logic, not time manipulation.
   - Most of these readings are of the **title only**. They are labels, not root-cause analyses.
2. **The Web3Bugs expert label**, mapped onto the vocabulary (`classify.py: W3B`), when the finding is in scope (not `O*`).
3. **The first matching keyword rule over the title.**

`class_from` on each row says which of the three applied.

### Location tiers (`location.tier`)

| tier | rows | meaning |
|---|---|---|
| `report-lines` | 243 | the report links the file with line anchors (the lines are the report's own; `functions` are those whose definitions overlap them, computed from the file) |
| `report-file` | 35 | the report names the file (a link without an anchor, or `X.sol` in the text) and the functions; lines are those functions' definitions, computed from the file |
| `report-identifier` | 31 | the report names only the function; the file is the unique non-test file of the contest code that defines it |

- `location_documented` is true for the first two tiers.
- A location-checked metric should leave out `report-identifier` rows, or treat them separately.
- `report_links` keeps every link to the contest code, so secondary files are not lost.

## Checks (counts only)

- **Sealed.** The 70 `*sha256` values in the pairs of `eval/brief/Q-017/heldout-manifest.json` and
  `eval/brief/N-12/heldout-2-manifest.json` were read in code (hash fields only). 125 files were checked (110 located files and 15
  twins): **0 matches**. No sealed path was opened.
- **Dedupe by sha256:**

  | set | size | matches |
  |---|---|---|
  | RE-CORPUS (manifest files, twins, closure files) | 248 | 12 |
  | RE-PRECISION v1 universe | 623 | 0 |
  | RE-PRECISION v2 fresh universe | 159 | 0 |
  | Library store (`.sol`) | 5187 | 0 |
  | recovered flat index | 426 | 0 |

  - The 12 RE-CORPUS matches are Marginswap and Kuiper (defiProtocol) files that RE-CORPUS stored for its reentrancy rows.
  - The 3 findings RE-CORPUS already holds were dropped: 2021-09-defiProtocol H-01 and H-03, and 2021-10-defiProtocol M-05.
  - Other findings in the same files are kept, with `also_in_re_corpus_file: true`. A v3 of RE-PRECISION should count those files
    as seen.

## Skips, with reasons

| what | count | reason |
|---|---|---|
| Code4rena contests listed 2021-02 to 2022-11 (eth league, not hidden) | 177 | starting set |
| contests whose report was published in 2023 or later | 17 | RP-2 window: 2021-12-amun, 2022-07-golom, 2022-08-frax, 2022-09-canto, 2022-09-quickswap, 2022-09-y2k-finance, 2022-10-juicebox, 2022-10-paladin, 2022-10-zksync, 2022-11-canto, 2022-11-debtdao, 2022-11-ens, 2022-11-looksrare, 2022-11-paraspace, 2022-11-redactedcartel, 2022-11-size, 2022-11-stakehouse |
| contest repository not public | 2 | 2021-05-fairside, 2021-11-fairside |
| no published report in the findings repository, or findings repository not public | 6 | 2021-06-gro, 2021-10-pooltogether, 2022-02-ooki, 2022-05-enso, 2022-10-3xcalibur, 2022-11-chainlink |
| **refused by the project check** | **134 of the 152 remaining Code4rena contests** (18 pass) | 444 repositories checked, 275 refused (summed over sources: 237 blind half, 69 Library DeFiHackLabs title tokens, 2 RP-2 exclusions, 2 reserved name tokens, 2 Q-017 rejected, 1 Q-017 dev). Which contest a refusal came from is not written down |
| Sherlock contests tried (contest and judging repositories exist) | 15 | |
| refused by the project check | 13 | 10 at the contest or judging repository, 3 at a sponsor repository |
| findings with no location in the report text | 26 | no code link, no unique file or function named |
| findings already in RE-CORPUS | 3 | dedupe |
| Low, QA and gas findings | all | only High and Medium are labelled findings |
| Vyper files | 0 | none located |
| fix references not fetched | 12 rows | 9 NFTPort rows: the fix repository is no longer public, so these have no twin. 1 Mochi row: the fix repository was not checked. 2 FrankenDAO rows: no unique counterpart file at the PR head |

**Most contests are refused (blind half and sealed lists).** A contest passes only if the contest repository, the findings
repository and every sponsor-like repository all pass. Reports often name the sponsor's repositories too, so only about one
contest in eight survives.

**Not used:**
- the 14 remaining Web3Bugs contests' code copies, or any other mirror of a refused contest;
- the Code4rena website report pages for refused contests.

Getting the same text from another URL would be a way around the check.

**Read before the check (disclosed):**
- The `report.md` of all 171 findings repositories that had one was fetched before the check, to read publication dates and named
  repositories. No label or location was taken from a refused contest, and their copies were deleted from the scratch area.
- To choose which Sherlock contests to check, the file names of `sherlock-protocol/sherlock-reports` were listed (report titles and
  dates; no report was opened). The check then refused that repository. Its listing was used only to pick candidates, and the clone
  was deleted. The two Sherlock contests used take their report date from their own judging repository (README added 2022-11-07
  and 2022-11-23).

## Compile failures (98 findings in 35 files; nothing was patched)

| contest | files failing | why |
|---|---|---|
| 2022-05-velodrome, 2022-10-blur, 2022-05-factorydao (1 file) | 11 | `no_pinned_solc`: pragma `0.8.13` or `0.8.12` exactly; the image pins neither |
| 2021-10-mochi | 11 | the monorepo imports its own workspace package (`@mochifi/library`) and an `@uniswap/v2-periphery` path that the npm version picked does not hold |
| 2021-04-marginswap | 7 | `../interfaces/IWETH.sol` and `../libraries/` are in no public copy (as RE-CORPUS found) |
| 2021-09 and 2021-10 defiProtocol | 4 | the circular `import "x"` between `IBasket`, `IAuction` and `IFactory` (as RE-CORPUS found) |
| 2021-11-unlock (`Unlock.sol`) | 1 | the OpenZeppelin version in the npm range lacks `proxy/transparent/TransparentUpgradeableProxy.sol` |
| 2022-11-frankendao (`Governance.sol`) and 2 of its twins | 1 + 2 | "Stack too deep"; the repository's `foundry.toml` declares no optimizer |
| FrankenDAO twins of `Staking.sol` | 2 | the PR head is mid-refactor: an undeclared identifier, or an interface member missing at that commit |

`compile` on each row holds every solc version tried, the flags and the first error. `closures/<id>.json` lists every file of
each compile input, with its origin and sha256.

## Files

- `manifest.json` (schema `agentsmith-dev-lib/1`): one row per finding.
  - id, platform, contest, sponsor, contest dates, report date;
  - severity, class, `class_from`, `original_label` (the title and the Web3Bugs label);
  - report and issue URLs;
  - origin (repository, commit, commit rule, path, URL), sha256, licence, stored path;
  - location (tier, file, lines, functions, the report's links, identifiers named);
  - compile result, fix references, fixed twin (origin, sha256, compile);
  - sealed and dedupe results.
- `candidates.json`: the labels and locations from report text, written before hashing or compiling.
- `contests.json`: the 19 contests used, with audited commit and dates.
- `manual-classes.json`: the hand classifications.
- `closures/`: every compile input's file list, with origins and hashes.
- `raw/compile.json` and `raw/compile-log.txt`: the compile check.
- `raw/tools-image-verify-before.txt` and `raw/tools-image-verify-after.txt`.
- `src/<contest>/<commit10>/<path>`: located files whose SPDX licence allows redistribution (MIT, Apache-2.0, GPL, AGPL, Unlicense).
  - BUSL-1.1, UNLICENSED, "(c)" and files with no SPDX line are recorded by hash, URL and commit only.
  - Twins are not stored: hash and URL only.
- `scripts/`: the pipeline above. Reproduce in this order:
  1. `contest_meta.py`
  2. `project-check.ts`
  3. `parse_reports.py`
  4. `locate.py`
  5. `classify.py`
  6. `twins.py`
  7. `build_devlib.py`
  8. `compile-check.ts`
  9. `finalize_devlib.py`

  Each script's docstring gives its arguments.

## Caveats

- All of this is public since 2021–22 and is likely in model training data.
- Four contests give 116 of the 309 rows: Concur 42, Mochi 26, Rigor 26 and veToken 25. Split by contest, not by row, when you
  build development folds.
- Code4rena reports of that era include judge-downgraded and sponsor-disputed Mediums, and some centralisation findings. They are
  kept as the report graded them; the comments are in the linked report.
- Line anchors point at the commit the report links. Where a link names a branch (`main`), the audited commit is the last commit
  before the contest end. The file is matched by path, or by unique file name when the tree moved.
