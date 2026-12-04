# D-0001: a later investigation that retrieves loop memory

This is a measured demonstration, not a graded experiment. It was run on 2026-12-04 at 17:29 UTC with `eval/loop/later-investigation.ts`.

The planner (`apps/api/src/brain/loop/planner.ts`) planned each of the 163 library versions twice: once with the loop memory (EXP-0001 and EXP-0002) and once without it, as today's Brain does. Slither was then run in the sandbox on every version, only to measure what each plan would have wasted or lost. No library version appears in the LX-0002 material, which was checked by sha256.

| | Without memory | With memory |
|---|---|---|
| Plans that retrieved a stored lesson | 0 | 163 |
| Plans the memory changed | n/a | 5 |
| Wasted Slither runs (8 compile failures) | 8 | 7 |
| Good Slither runs lost (of 155) | n/a | 0 |
| Time-manipulation leads (labelled candidate, not counted) | 0 | 6, on 4 versions |

The shadow leads came from the candidate `structural-time/c1`, added because EXP-0001 was retrieved.

- **Time-manipulation entries:** 2 versions.
  - sb-time-manipulation-ether-lotto was already in the LX-0001 development run.
  - sb-time-manipulation-roulette was not.
- **Other classes:** 2 versions, a blockhash-randomness entry and an unchecked-call entry. These are unverified leads, not findings.

## What this shows

Stored lessons were retrieved by a later investigation and changed 5 of its 163 decisions, and every changed decision cites the record it used. This is the evidence for the Loop tab's feedback connection.

The measured benefit is small: 1 wasted run avoided and 0 good runs lost. Per the LX-0002 Sentinel review, a fixed compiler-availability rule would likely do better; that comparison is not graded here. The 6 leads are not evidence of anything until the owner approves the candidate and the leads are checked.
