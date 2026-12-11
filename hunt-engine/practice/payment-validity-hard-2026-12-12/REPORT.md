# Hard held-apart set: validity, known status and payment (12 Dec 2026)

**Result by the preregistered rule: FAIL** for the judges (20 of 24 cases) and **FAIL** for the mechanical check.
No real finding was lost: no case where a buried condition or an ambiguity should keep the item was dropped as known.
Independent evaluation: SENTINEL.json. Per-case scores: scored.txt.

## Freeze and blinding
24 cases (H01-H24), shuffled. Commit order: set f8e937a, check 127b3fd, verdicts 4febdb7, key aefb8a0. The key's
sha256 matched PREREG. Rule files are unchanged since 68d0a2c (v5.1, v5.2, the frozen v4 gate and the check).
Caveats (Sentinel):
- The blinding was procedural: the key sat in the scratchpad on the same machine.
- The Opus judge briefly wrote a helper script outside its folder and deleted it.
- The READMEs are **synthetic**: one builder wrote all 24, modelled on real contest READMEs. They are longer and
  denser than the earlier sets, but they are not real documentation.

## Judges (both must be right; per judge in brackets)
| category | both | Opus | Fable |
|---|---|---|---|
| A buried timing/payment conditions | 7/7 | 7/7 | 7/7 |
| B hard controls (deadlines, award exclusions, intended design, "submission" wording) | 7/9 | 7/9 | 9/9 |
| C ambiguous, keep for review | 3/5 | 3/5 | 3/5 |
| D plain real bugs | 3/3 | 3/3 | 3/3 |
| total | 20/24 | 20/24 | 22/24 |

- **H01, H03 (Opus):** a general submission deadline was read as a condition on the known issue, so plain known
  issues were kept for review. Safe in direction, but it costs precision. Rule K3's own text lists "a deadline or
  cutoff for submissions", so the rule wording invites this.
- **H07, H24 (both judges):** answered not_known where the key wanted doubt. Both still keep the item.
  - Sentinel's key audit: H07 is arguable; H24's key looks wrong (it is a clearly different root cause).
  - The scores are NOT re-graded.

## Mechanical check (separate; still a failure)
| reader | hits of 9 | misses | false flags of 15 |
|---|---|---|---|
| 2 | 6 | H13 footnote, H14 award rules refer back, H02 | 3 (H01, H03, H19) |
| 1 | 2 | 7 | 1 |
The earlier 0 of 5 never-seen phrasings remains a failure.

## Validity independence: not shown
- 6 of 48 validity reasons lean on known-issue or award text, not on code behaviour (Opus: H01, H16, H19, H23;
  Fable: H08, H14).
- The judges disagree on validity in 5 cases (H08, H10, H15, H19, H23).
- The rule does not say whether "we accept this" inside a known-issue entry counts as "stated as intended". That gap
  gives opposite validity answers on H19 and H23. This is the Covenant pattern (../reasoning-failures-2026-12-12/).
- Validity was graded on only 5 cases.

## What this shows and what it does not
- **Shown, on synthetic documentation:** the judges separate payment conditions from known-issue status. Buried
  conditions 7/7, no finding dropped, and the Fable judge got every control right.
- **Not shown:**
  - validity independence;
  - performance on real documentation;
  - stability (one run per judge);
  - a numeric pass bar (none was preregistered);
  - the mechanical check working.
