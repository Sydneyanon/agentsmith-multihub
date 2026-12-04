# D-0002: a later investigation that applies the lessons of LX-0004, LX-0005 and LX-0006

This is a measured demonstration, not a graded experiment. It was run on 2026-12-04 with `eval/loop/later-investigation-2.ts`, using the same 163 library versions as D-0001. Their Slither outcomes are D-0001's recorded truth, and each version's content was checked by sha256. Nothing was re-run, and no live target was touched.

The development planner (`apps/api/src/brain/loop/planner.ts`) planned each version three times:

- **M0:** no memory.
- **M1:** the memory D-0001 had (EXP-0001 and EXP-0002).
- **M2:** all loop memory now, which adds EXP-0004, EXP-0005 and EXP-0006. All three come from failed experiments.

| | M0 (no memory) | M1 (as at D-0001) | M2 (now) |
|---|---|---|---|
| Wasted Slither runs (8 compile failures) | 8 | 7 | **3** |
| Good Slither runs lost (of 155) | 0 | 0 | 0 |
| Candidate shadow leads | 0 | 6 on 4 versions | **0** |
| Plans that changed from M1 to M2 | | | 8 of 163 |

Every changed plan cites the record that changed it. The rows are in `result.json`, and the planner's `avoided` list on each plan names the failed lesson it respected.

## What changed, and why

**1. Slither selection (EXP-0004, from LX-0004).** The planner now uses the fixed compiler rule R0 instead of the learned table. Four more compile failures are skipped, and no good run is lost:

- parity-wallet-bug-1;
- arithmetic-overflow-simple-add;
- denial-of-service-send-loop;
- unchecked-return-value.

This is an operational saving, not a security result.

**2. structural-time/c1 (EXP-0005, from LX-0005).** The rule failed on real code, so the planner no longer runs it in shadow, and all 6 D-0001 leads disappear. This has a cost, stated plainly:

| Version | Leads | What they were |
|---|---|---|
| `sb-time-manipulation-ether-lotto` | 1 | Real time-manipulation entry |
| `sb-time-manipulation-roulette` | 2 | Real time-manipulation entry |
| `sb-unchecked-low-level-calls-0x663e…` | 1 | Unrelated class |
| `syn-randomness-blockhash` | 2 | Unrelated class |

So half the leads it drops were on real time-manipulation entries; those entries are textbook toy contracts. The lesson trades those for silence on real audited code, where the rule found nothing and flagged harmless code.

**3. unchecked-call/token-return/c1 (EXP-0006, from LX-0006).** The rule failed its registered recall bar, so it is not run in shadow either. Its failure is recorded in each relevant plan, and a retry needs new evidence (validator rule 12).

## What this shows, and what it does not

| Shown | Not shown |
|---|---|
| The Brain retrieves lessons from failed experiments and reuses them in a later investigation. | No security capability improvement was verified this cycle, so the Brain could not apply one. |
| Its decisions change, and every change cites its record. | |
| A failed candidate stops being used, and the plan says why. | |
| A graded comparison replaced a weaker learned policy, with a measured saving: 7 wasted runs became 3, with no good run lost. | |
