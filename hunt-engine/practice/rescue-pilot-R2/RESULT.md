# R2 result: NO-GO (complete pilot, 0 rescue finds)

12 Dec 2026. Preregistration: PREREG.md (e63f380). Deviations: 1 (driver crash, $0), 2 (sanity-flag parse, checkpoint 1),
3 (helper library), 4 (fresh rescue stage after the disk-full stop, TSK-approved). Criteria were not changed after results.

## Answer to TSK's question

| Question | Required | R2 result |
|---|---|---|
| Does rescue recover bugs normal AgentSmith dismisses? | Yes | **No.** 4 contest-judged Medium bugs were in the dismissed pile; rescue dismissed all 4 again |
| Are the additional bugs genuine? | Independently confirmed | Not applicable: no rescue claims |
| Are they Medium or High? | At least 2 additional | **0** |
| Does rescue create excessive false alarms? | No | **No** (0 claims; L1–L5 hold trivially) |
| Can the results be reproduced? | Yes | Not applicable: nothing to reproduce |

**Outcome: NO-GO** under the frozen rule (complete pilot, R_key + R_new = 0 < 2).

## Measures

| Measure | sukukfi | bitvault | hybra | Total |
|---|---|---|---|---|
| Key findings (H/M) | 4 | 2 | 10 | 16 |
| N recall (claimed by a base reviewer) | 2 | 0 | 1 | **3 / 16** |
| Key bug present only in N's dismissed lists | 1 | 1 | 2 | **4** |
| Key bug not mentioned by any reviewer | 1 | 1 | 7 | 9 |
| Rescue claims | 0 | 0 | 0 | 0 |
| R_key / R_new | 0 / 0 | 0 / 0 | 0 / 0 | **0 / 0** |
| False VERIFIED / false HUMAN_REVIEW / review load | 0 | 0 | 0 | 0 |

Matcher: Opus, blind (shuffled random ids, no arm labels); all counted matches were rated high confidence. Mapping and
match files: `match2-map/`, `match/`.

## Missed rescues, by stage

| Key | Dismissed item | Rescue stage where it was lost | Rescue's own reason (short) |
|---|---|---|---|
| sukukfi M-01 | b68f7bf-s01 | Decision: triggered (T2), test **passed**, dismissed | "1-wei donation blocks unregisterVault ... only an owner maintenance action; oracle harm 0" |
| bitvault M-02 | b6ae367-s06 | Decision: triggered (T2), test **passed**, dismissed | "non-whitelisted NFT recipient can borrow ... no funds lost; no invariant requires ongoing whitelist" |
| hybra M-02 | b98a29c-s00, -d00 | Decision: triggered (T2), test **passed**, dismissed | "emergencyWithdraw skips updateReward: real reward misallocation ... gauges are outside the frozen oracle" |
| hybra M-05 | bfdcb2b-s09, -d00 | Trigger: not triggered (T1/T2 did not fire) | kept old disposition |

**Diagnosis (for a future experiment, not applied here).** In 3 of 4 cases rescue rebuilt the bug and confirmed the
mechanism with a passing test. It then threw it away because the harm was not a fund loss the frozen harm oracle could
measure. The three cases were a blocked admin action, a whitelist bypass, and reward misallocation in gauges the oracle
does not cover. The contest judges rated all three Medium. So the bottleneck is the harm standard ("concrete harm"
read as "oracle-measurable value loss"), not test-writing. The other case is a trigger-rule gap. Rescue was also
cheap: US$0.88–2.21 a case with no cap pressure, so budget was not the limit. Any change to the harm standard or the
trigger rules is a new experiment with its own preregistration.

## BUILT / CONNECTED / VALIDATED / DEMONSTRATED

- **BUILT:** code map v3, runner v2, frozen per-case harness and oracle, rescue driver, verification glue, judge gate.
- **CONNECTED:** the full chain ran end to end on 3 unseen cases (harness → base → rescue → verification → blind
  matcher). Checker, verifier, judge and Sentinel had no input this time.
- **VALIDATED:** caps, the ceiling, the freeze order and blinding held. The answer key was read only after
  OUTPUTS.sha256 (4b9364d).
- **DEMONSTRATED:** nothing. Rescue recovered no bug.

## Cost

| Stage | Spend |
|---|---|
| Harness | US$4.14 |
| Base (6 runs) | US$12.51 |
| Rescue, void (disk) | US$21.00 booked (true cost unknown but small) |
| Rescue | US$4.21 |
| Matcher | US$0.89 |
| **Ledger total** | **US$42.75 of US$120** |

R2 measured the rescue process with the code map and runner present in both arms. It does not measure the code map's
own benefit.
