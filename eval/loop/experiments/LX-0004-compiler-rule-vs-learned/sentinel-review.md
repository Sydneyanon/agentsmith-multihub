Verdict: confirmed-with-limits. The recorded FAIL is correct and every policy decision reproduces. But the design left the learned policies almost no room to win, and most "wasted runs" are an artefact of the tools image's compiler coverage.

# Sentinel review: LX-0004 (compiler rule R0 against learned L1 and L2)

Reviewed 2026-12-04 by Sentinel, an independent reviewer. I did not read `result.md`. Slither was not re-run.

## 1. Hashes and order

- All 11 files in `prereg.json` match their recorded sha256 at the registration commit `8cb6798`, at HEAD `36007fb` and in the working tree.
- The order is correct. Registration was committed at 19:05:20 and pushed at 19:05:23. The result commit `36007fb` came at 19:13:07.
- The checkout agrees with that order. The unseen source files first appear in `/var/tmp/dappscan` at 19:07:19. The run cache (`scratchpad/lx4-cache.json`) was last written at 19:12:05. It holds exactly the 94 graded hashes, and every `ok` and `code` in it matches the rows.
- No unseen outcome could have been cached before registration, because the unseen source files did not yet exist locally.
- `EXP-0002` (308 records) holds ids from other datasets, not DAppSCAN. Its records cannot leak unseen material.

## 2. Verdict, recomputed from the raw rows

There are 94 rows, all with truth `compile_failed` (56, "wasted") or `ran` (38, "good"). Both counts are at least 20, so the result is sufficient.

The bars a learned policy must clear to beat R0:
- **avoided:** at least `max(3, ceil(5.6))` = 6 more than R0;
- **lost:** at most `max(1, floor(0.76))` = 1 more than R0.

| Policy | Avoided | Lost | Avoided minus R0 | Beats R0? |
|---|---|---|---|---|
| R0 | 52 | 0 | | |
| L1 | 37 | 0 | −15 | no |
| L2 | 53 | 0 | +1 | no (needs ≥ 6) |

The verdict is **fail**, as recorded.

## 3. Material and decisions, re-derived

- **Material.** I ran the grader's `material()` again and got 94 files. Their paths and sha256 match the rows one for one, in the same sha-ordered sequence.
- **Independent count.** A separate Python count over the unseen half gives:
  - 496 distinct existing files;
  - 402 of them with an `import` line;
  - 94 self-contained, the same set.

  Only 94 qualified, so the "first 200" cap never applied.
- **Decisions.** I re-ran `decide()` over the 94 files with the recorded pinned set and EXP-0002. All 94 × 4 decisions are identical to the rows. `grade()` over the re-derived decisions gives exactly the recorded `result`.

## 4. Is the "compile_failed" truth an artefact?

Mostly, yes.

**52 of the 56 are not compile attempts.**
- `runSlither` (`apps/api/src/engine/tools/slither.ts`, `slitherSolcPlan`) calls the same `selectSolc(text, pinned)` that R0 uses.
- When no pinned solc fits the pragma, it returns `compile_failed` ("no file could be compiled with the pinned solc set") without invoking any compiler. The only process it starts is `slither --version`.
- I re-ran `selectSolc` on all 56 failures. 52 give `no_pinned_solc`, and those are exactly R0's 52 skips.

Their pragmas are ordinary and compilable with a real compiler of the right version:
- 0.5.x and 0.6.x (most);
- 0.7.6;
- 0.8.0–0.8.12;
- exact `0.4.24` and `0.4.18`.

The image only holds 0.4.11, 0.4.15, 0.4.26, 0.8.28, 0.8.30 and 0.8.33. These 52 "failures" measure what the image covers, not what the source can compile.

Three consequences follow:
- **R0 is circular here.** It cannot lose a good run: any file it skips is `compile_failed` by construction.
- **R0 gets all 52 by definition.** The same check produces both the truth and R0's decision.
- **The saving is small.** Skipping one of these 52 saves one `slither --version` start, not a compile.

**Only 4 files were real compile attempts that failed.**

| File | Pragma | Compiler tried | Reason | Policies |
|---|---|---|---|---|
| Plexus `tier2Farm.sol` | `>=0.4.22 <0.8.0` | 0.4.26 | Uses `virtual` (0.6+ syntax). A wide pragma meets a missing 0.6/0.7 compiler: another coverage artefact. | L1 runs |
| Plexus `tier2Aave.sol` | `>=0.4.22 <0.8.0` | 0.4.26 | Same as tier2Farm. | L1 runs |
| Moonship `moonship.sol` | `>=0.6.8` | 0.8.x | 0.6-era syntax (`now`, `constructor () internal`, a `payable` `_msgSender`). Also a coverage artefact. | L1 skips. This is the one extra file L2 avoids. |
| FutiraCoin `token_audit.sol` | `^0.8.0` | 0.8.x | `contract XXXToken is ERC20` with no import and no ERC20 defined. A genuine error, but a missing dependency. | — |

FutiraCoin shows that the "no `import` line" filter does not guarantee a self-contained file.

I did not compile these 4 through the sandboxed runner. The table above is reasoned from the pragmas and the syntax.

**Pass was impossible on this material.**
- L2 skips everything R0 skips, so it can only add avoided runs among the 4 real failures. It needed 6 more.
- L1 needed at least 58 avoided, but there were only 56 wasted runs.

Neither bar was knowable before grading, because it depends on the wasted count. Still, the design let R0 collect every image-coverage failure for free, and left the learned policies only genuine compile failures to compete on.

## 5. Limits

- **The fail does not show a learned table is worse at predicting real compile errors.** It shows R0 equals the runner's own precheck. On the 4 real failures, L1 skipped 1 and R0 skipped 0.
- **"Avoided 52 of 56" overstates the saving.** Those 52 are cheap early exits. The lesson "use R0" is sound because R0 is simpler and costs nothing. It is not sound because R0 saves much compute.
- **The material is a narrow slice.** Self-contained files are 19% of the unseen half: older, flattened or single-file contracts. The result may not carry over to multi-file projects.
- **Two graded unseen files were also in the dev smoke test.**
  - They are byte-identical across the halves: HaggleToken.sol (`compile_failed`, skipped by all three policies) and Bolide Migrations.sol (`ran`).
  - Their outcomes were seen before registration. They did not shape any policy, so this is harmless.
- **Truth depends on the pinned image.** Adding solc 0.5.16 (the unapplied proposal) or 0.6/0.7 compilers would turn many "wasted" rows into runs and change every count.
