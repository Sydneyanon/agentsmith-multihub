# Winning-report study: method, sources, limits (9 Dec 2026)

Rules for writers: `../REPORT-STYLE.md`. Judges' reasons: `../JUDGE-REASONS.md`. Rubric: `../REPORT-RUBRIC.md`.
Writer prompt: `../prompts/07-write-report.md`. Templates: `../templates/reports/`.

## Sources (public GitHub and Code4rena's public report pages only)
- **Sherlock**: 29 contests picked by size and year from Sherlock's public contest API (metadata only). Judging repos
  cloned with `git clone --depth 1` (no API calls): 23 were public, 6 are private (2025's judging moved off GitHub); for
  two of those (Ammplify, Dango DEX) the published report text came from the contest API's `report` field.
  In a judging repo each folder is one bug family; the issue that the published README cites as `Source:` is the report
  chosen for that bug (the "winner"); the other files in a valid family are valid duplicates ("not selected"); families
  the README does not cite, and the `invalid/` / `false/` folders, are invalid submissions ("lost"). Each file starts
  with the severity the author claimed, so claimed-High-paid-Medium is visible (the "downgraded" group).
  The README's `## Discussion` blocks carry the judges', sponsors' and escalators' comments for every valid issue.
- **Code4rena 2023-2024**: 21 findings repos cloned (`report.md` = the published report, with judge and sponsor comments;
  `data/*.json` = every submission's handle, title, claimed risk and issue number). One (2024-12 SecondSwap) was private.
  The report's "Submitted by X, also found by Y" links tie every credited submission to its bug, so each H/M submission is
  classed selected / credited duplicate / not credited as H/M (invalid, QA, or downgraded to QA; these cannot be told
  apart without the issue labels).
- **Code4rena 2025**: 6 public report pages (code4rena.com/reports/<slug>); 3 more slugs returned 404. 2025 findings repos are private.
- **Not used, by rule**: Immunefi, Cantina, Solodit; hold-out, excluded and reserved contests (`hunt-library/holdout/HOLDOUT.json`,
  the loader's lists); and every contest our practice runs used (Cap, Mantra, Monetrix, Karak, Wildcat, Munchables,
  LoopFi, Basin, Pump Science, WOOFi, Coded Estate), so the sanity check's readers never see those contests' real reports.
- **Not reachable here**: GitHub issue pages and the issues API for repositories outside this session's scope (HTTP 403);
  issue labels (partial credit, "sufficient quality", "downgraded by judge") and comments on invalid submissions live there.

Raw texts stay outside the repository (session scratch). Committed: `MANIFEST.jsonl` (platform, contest, issue, URL, role,
final and claimed severity, length in characters, sha256 of the text), `features.jsonl` (the measured features per text),
`results.json`, `judge-results.json`, `judge-coded.json` (coded comments with quotes of at most 30 words and their URL),
`pairs.json`, and the scripts (`scripts/`; they read from the scratch paths written at the top of each file).

## Sample
| Group | n | Platform | Notes |
|---|---|---|---|
| Winners | 300 | 150 C4 + 150 Sherlock | 27 + 28 contests, at most 12 per contest; 2023: 136, 2024: 120, 2025: 44; 90 High, 210 Medium; 261 Solidity, 39 Rust or mixed |
| Same bug, not selected | 176 | Sherlock | 1-2 valid duplicates for each of 100 bugs whose winner is in the winners group; 16 contests |
| Lost: invalid | 100 | Sherlock | claimed Medium 69, High 31; at most 8 per contest |
| Lost: downgraded | 50 | Sherlock | claimed High, paid Medium |
| C4 titles | 14,345 | C4 | all H/M submissions in 21 contests |
| Full-corpus checks | 541 Sherlock winners, 1,168 duplicates, 3,124 invalid; 195 families with winner + duplicates | | |
Seeded random draws (seed 20261209), round-robin by contest.

## Features (all regex, `scripts/features.py`; transparent and re-runnable)
Title (words, function named, causal link, mechanism + effect, impact word, actor, hedge, vague start); sections and
their order; prose words (code excluded); code blocks and lines; GitHub links with line anchors; faulty-line markers;
proof type (coded test: test function / `vm.` cheatcodes / `#[test]` / asserts inside a code block; run command; >=3
numbered steps; arithmetic example `a * b = c`); numbers (amounts, %, token units) anywhere and in Impact; affected party
named in Impact; precondition words; severity argued; rules cited; mitigation diff; "consider ..." mitigations; hedges,
intensifiers, first person per 1000 words. A hand check of 4 random texts found the section and proof rules right;
the regexes are approximations and miss some cases (e.g. a coded PoC given only as a link).

## Tests
- Same bug: winner vs one random not-selected duplicate (100 pairs), exact sign/McNemar tests; checked on all 195
  families (winner vs the majority / median of its duplicates).
- Winners vs invalid (Sherlock, same 20 contests): Fisher exact for yes/no features, Mann-Whitney for counts.
- Holm correction across the 50 features of each table. Most within-sample tests do NOT survive it; only results that
  replicate on the 195 families are turned into rules, and REPORT-STYLE.md says which are weak.
- Selection luck: is the winner the earliest-numbered, the longest, or the one with a test, more often than chance (1/n)?

## Main numbers
See `../REPORT-STYLE.md` (rules R1-R10). Raw tables: `results.json` (`descriptive`, `paired_winner_vs_dup`,
`full_corpus_paired`, `SH_winner_vs_lost_invalid_same_contests`, `c4_titles`, `selection_luck_*`, `*_claimed_vs_final`).

## Limits, plainly
1. Code4rena duplicates' and invalid submissions' texts were not readable; Code4rena winners are the published (possibly
   edited) versions. Code4rena conclusions about writing rest on winners' descriptive numbers and on titles.
2. Judge comments exist only for issues that ended valid. The reasons real judges give for invalidating an issue are
   seen only where someone argued for invalidity on a finding that ended valid, or where a duplicate or severity was
   disputed. `JUDGE-REASONS.md` says this on its first line.
3. Winners differ from invalid reports mostly because the bug is real, not because of writing; winner-vs-invalid gaps
   (length, code shown, causal titles) measure effort and understanding as much as style. The fair writing comparison
   is the same-bug pair.
4. Sherlock issue numbers are assumed to follow filing order (not verified).
5. 2025 is under-represented (44 of 300 winners) because 2025 judging repos are mostly private.
6. Rust: 39 winners (Code4rena HydraDX, Acala, Phala, Axelar, Superposition, Succinct; Sherlock Dango, SEDA, Malda partly).
   Too few to give Rust its own rules; nothing seen suggests they differ (Rust tests are `#[test]` + `cargo test`).
