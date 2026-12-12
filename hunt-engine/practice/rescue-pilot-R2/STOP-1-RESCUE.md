# R2 stop 1: rescue stage ended without summaries — R2 is INCOMPLETE (12 Dec 2026)

**What happened.** The three rescue runs (r91e8b1 sukukfi, r2acefe bitvault, r3664a4 hybra) started together and all
ended 77–86 seconds later with no runner summary. The session's disk allowance was full (0 MB free, "No space left
on device"), so the agents, the runner and the driver could not write. The driver also failed to write its
INCOMPLETE marker; the operator wrote it by hand afterwards (`unseen1/ops2/INCOMPLETE`).
The cause was disk, not a cap: no run hit its token or dollar cap.

**PREREG rule applied.** "A missing summary in any stage" makes the pilot INCOMPLETE. All three rescue runs (the stage
maximum) are used. The driver now refuses every further launch. No checker, verifier, judge, matcher or Sentinel run
has happened. Nobody has opened the answer key. The partial rescue folders are kept as they are, unread.

**Spend (ledger).** Harness US$4.14 + base US$12.51 (both CLI-reported) + rescue US$21.00 booked = **US$37.65**.
The rescue figure is the nominal cap per run (US$7 x 3), booked because no cost was reported. The true cost of
~80 seconds each is far lower but unknown.

**What is intact.** The frozen cases (after deviation 3), all six base-run outputs and checkpoints 1–2. The base arm (N)
is complete and does not depend on rescue.

**Space recovered.** Regenerable Foundry build folders (`out/`, `cache/`) in non-sealed trees and the npm download
cache were deleted. Free space went from 0 to 1.6 GB. Sealed folders were not touched.

**Decision for TSK.** No further spend without TSK's word (no automatic retries). The options are:
- (a) accept R2 as INCOMPLETE;
- (b) authorise one fresh rescue stage, recorded as deviation 4, on the same frozen inputs. This means three new
  rescue runs at the same caps (max US$21), then the pipeline as preregistered. Worst case total:
  37.65 + 21 + 16 + 6 + 15 = US$95.65, under the US$120 ceiling. It would only start after free space is confirmed
  above a set floor, checked before launch.
