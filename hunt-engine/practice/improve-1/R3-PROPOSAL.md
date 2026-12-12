# R3 proposal (DRAFT for TSK approval): partition sweeps + rescue v2 on fresh cases

Status: **proposal only.** Nothing is frozen or run until TSK approves. When approved, it is frozen as PREREG.md before
any case is selected.

## Question
Do partition sweeps find more of the bugs judges paid for than the current two-reviewer method, on fresh past
contests, without drowning us in false alarms? Rescue v2 runs on the base arm's dismissed items as a secondary measure.

## Design
- **Cases:** 6 past contests never used anywhere (not in any sealed, practice, eval or pilot set). Size 1,500–9,000
  in-scope lines. Code4rena or a platform with a public judged report. Picked by a script from a public list before
  anyone reads their reports. Each case must pass `completeness.py`; a PARTIAL case is replaced by the next on the
  list (recorded).
- **Arm N (current):** reviewers A + C on the whole scope (as R2).
- **Arm S (new):** partitions of about 600–1,300 lines of related contracts (a frozen script groups them by directory
  and call links), one sweep reviewer each, frozen SWEEP.txt. The checklist is frozen as written now. It came from
  R2's misses, which is why it must be tested on new cases.
- **Rescue v2** on arm N's dismissed items (frozen RESCUE-v2.txt).
- **Grading:**
  - Outputs are frozen (sha256 committed) before the key is read.
  - The blind Opus matcher scores all claims of both arms, shuffled, with no arm labels.
  - Sentinel (Fable) re-runs every claim's test and rates severity by Code4rena's rules.

## Measures and pass rule (fixed before any case is chosen)
- **Primary:** paid High/Medium bugs claimed (matcher, high confidence), summed over the 6 cases, arm S vs arm N.
- **PASS:** all of the following.
  - Arm S ≥ 2× arm N.
  - Arm S ≥ N + 4.
  - Arm S's false-alarm share ≤ 40%. A false alarm is a claim that matches no paid bug AND whose test fails or that
    Sentinel rates not genuine.
  - Every arm-S count holds when only claims with a passing test are counted.
- **NO-GO:** otherwise. **INCOMPLETE:** any cap stop, missing output, or more than 1 case replaced after selection.
- **Secondary (reported, not part of the pass rule):**
  - rescue v2 recoveries;
  - Sentinel vs judge agreement (the calibration gap);
  - cost per paid bug per arm.

## Budget (hard caps through the capped runner; no automatic retries)
- Per case, nominal maximums: arm N 2 × US$7.5; arm S up to 8 × US$3; rescue v2 US$3; matcher US$2; Sentinel US$6.
- Expected actual cost about US$14 per case, so about US$85 for 6 cases.
- **Proposed ceiling: US$120.** Stage limits will be set in the prereg so that their sum stays under it.

## Not in scope
- No live targets, submissions or production changes.
- The Sentinel calibration fix (above) is a separate piece of work.
