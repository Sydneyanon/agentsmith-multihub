# SCOUT-1 sample proposal

Made by `scripts/scout/sample.py`, which writes `sample.json`. It was written before any scout or engine output existed on these
projects. The rules are fixed in the script's docstring and copied into `sample.json` → `rules`. In short:

1. **Candidates.** The 19 DEV-LIB contests (branch `claude/feeder-1`, `41ef08a`, `eval/brief/DEV-LIB/`). All are public
   code4rena or Sherlock contests that ended in 2021-2022.
   - Out: the 7 contests that were the main sample of FEEDER-1 or HUNTER-2. `2022-02-foundation` is used as the tool-fit
     practice project instead.
   - Out: `2022-01-xdefi`, which has no DEV-LIB rows.
2. **Scope.** The contest README's in-scope list. The source of each list is recorded per project.
3. **Size.** In-scope `wc -l` between 450 and 5000.
   - READMEs count fewer lines than `wc -l`. Velodrome's README counts 3,443 lines; `wc -l` gives 4,543.
   - The top was widened from 4,500 to 5,000 so velodrome stays in. This was decided before any result existed.
   - `2021-10-tally` (373 lines) is out.
4. **Known bugs.** DEV-LIB High/Medium rows with a documented location (`report-lines` or `report-file`) in an in-scope file.
   - Rows located by identifier only are kept but not graded in the primary metric.
   - Findings that were picks of CHECKLIST-PILOT, FEEDER-1 or HUNTER-2 are excluded (13 in the sample, 8 in foundation). Their
     earlier results are known.
   - Findings at the same file and function set are merged into one graded location.
   - Excluded and identifier-only rows still count as real bugs for the false-suspect count.

## Proposed sample: 11 projects, 94 graded locations (121 findings), 27 locations with a High

| contest | platform | commit | in-scope files | lines | graded locations (High) | findings | identifier-only | excluded |
|---|---|---|---|---|---|---|---|---|
| 2021-04-marginswap | code4rena | 412d4ff61c | 19 | 4021 | 5 (1) | 7 | 5 | 0 |
| 2021-09-defiProtocol | code4rena | 52b74824c4 | 3 | 520 | 13 (1) | 21 | 2 | 0 |
| 2021-10-defiProtocol | code4rena | 7ca848f277 | 3 | 547 | 4 (1) | 5 | 4 | 0 |
| 2021-12-perennial | code4rena | fd7c388238 | 23 | 3500 | 2 (2) | 2 | 0 | 1 |
| 2022-03-prepo | code4rena | f63584133a | 18 | 2236 | 7 (3) | 8 | 0 | 0 |
| 2022-05-velodrome | code4rena | 7fda97c570 | 17 | 4543 | 20 (6) | 23 | 0 | 0 |
| 2022-08-fiatdao | code4rena | fece3bdb79 | 5 | 1058 | 5 (2) | 8 | 0 | 2 |
| 2022-08-rigor | code4rena | 5ab7ea84a1 | 9 | 3153 | 19 (4) | 22 | 0 | 4 |
| 2022-09-vtvl | code4rena | f68b7f3e61 | 4 | 557 | 8 (2) | 10 | 0 | 2 |
| 2022-10-blur | code4rena | 431d53c3fe | 10 | 1200 | 2 (1) | 2 | 0 | 0 |
| 2022-11-frankendao | sherlock | d27f79d360 | 6 | 1846 | 9 (4) | 13 | 0 | 1 |
| **total** | | | 117 | 23,181 | **94 (27)** | 121 | 11 | 10 |

There are two defiProtocol contests, Sep and Oct 2021. They cover the same protocol at different commits, with different code
and findings. Both are kept; the main session may drop one.

**Concentration.** Velodrome (20 locations) and rigor (19) hold 41% of the graded locations. The pre-registration therefore adds
a project-level sign test as a clustering check.

## Checks (hash-only, as DEV-LIB and MODERN-LIB did)

**Sealed sets.** The sha256 of every `.sol` file in each repository tree was compared against the allowed manifests,
`eval/brief/Q-017/heldout-manifest.json` and `eval/brief/N-12/heldout-2-manifest.json`. Only hashes were read.
- 943 files were hashed.
- Pairs rule: 70 sealed hashes. Wide rule (any 64-hex value in the raw files): 74 sealed hashes.
- **0 matches** under either rule.

**Reservations** (`eval/reserved-sources.json`):
- blind-half rule on the contest and findings repositories: **0 hits**;
- name tokens on repository names and in-scope paths: **0 hits**;
- reserved repositories: **0 hits**.

**Data line.** All contests ended in 2021-2022 and all reports are dated by 2022. Nothing dated 2026 or later is used.

## Gaps that cannot be checked here

- **`dev-pool-used` list.** It lives under `eval/dev-pool/`, a forbidden path, so it was not checked. The main session should
  run that check before the push.
- **DEV-LIB's project check.** It passed these contests when DEV-LIB was built. It was not re-run.
- **Model memory.** These are public 2021-22 contests whose reports are widely published. A scout model may remember
  findings, which favours the scout arms over E. This cannot be removed with a ≤2025 data line and is listed as a limit in the
  pre-registration.
- **Prior audit PDFs.** Velodrome's repository contains audit PDFs at the audited commit (`contracts/audits/`, plus third-party
  audits under `lib/`). Contestants had them too, so they are left in. The main session may strip them.
- **Third-party sources.** Downloads are kept under the scratchpad only (`scout-src/`, `scout-proj/`). Nothing third-party is
  committed: `sample.json` holds commit ids, paths, line numbers and hashes.

## How to rebuild

```
python3 -I scripts/scout/sample.py <repo root> <D>/eval/brief/DEV-LIB/manifest.json <D>/eval/brief/DEV-LIB/contests.json \
  <checkouts dir> <D>/eval/brief/CHECKLIST-PILOT/sample.json <D>/eval/brief/FEEDER-1/sample.json \
  <HUNTER-2 checkout>/eval/brief/HUNTER-2/sample.json eval/brief/SCOUT-1/sample.json
```

`<D>` is a checkout of `41ef08a`. `<checkouts dir>/<contest>` is each repository at its `commit`. Rebuilding gives the same
summary and checks.
