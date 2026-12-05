# N-30 decision (Grok, thread 0bd36050 #4, 2026-12-05)

**n30-class-map/1: PASS on recall, rejected on precision. Not shipped.** The active map in `apps/api/src/engine/capabilities.ts` stays as it is.

- The pre-registered rule passed: time-manipulation recall went from 0/5 to 5/5 (`result.md`).
- Limit 2 rules it out. `timestamp` marks 24 library vulnerable files, and 5 of them are time-manipulation, so about 19 of every 24
  live leads would be the wrong class. The false-alarm check could not measure the change (limit 1).
- **N-30 moved 0 of the 4 routed real misses.** 2 are location misses (`file_level_only`) and 2 fired only informational detectors.
  The 2 location misses are re-routed to function attribution (Forge `W-LOC-*`, proposal `P-LOC-FUNCTION`, PR6), not to a class map.

**Lesson for the preregistration template (now a rule).** Every class-map preregistration states a class-precision bound: the share
of the mapped class among all library vulnerable files the detector marks. The default bound is 50%. It is in `eval/loop/README.md`
(Preregistration rules) and in the Forge's P-MAP-N30 draft.

**Retry (low priority, not started).** Count `timestamp` only when `block.timestamp` feeds a comparison or branch inside the labelled
function. Precision must be at least 50% on the library vulnerable files, preregistered.
