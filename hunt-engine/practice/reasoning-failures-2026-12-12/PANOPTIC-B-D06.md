# Panoptic B-D06 (timing test case C13): no proven harm blocked the known-issue match

## Facts (from the frozen verdict files)
- Item: a liquidator can move the liquidation execution price inside the allowed TWAP band
  (MAX_TWAP_DELTA_LIQUIDATION) and take extra profit. It was not replayed; the packet said "observed: not replayed".
- README, under "Publicly known issues", "Premium & Liquidation Issues": "It's known that liquidators sometimes have a
  limited capacity to force liquidations to execute at a less favorable price and extract some additional profit from
  that. This is acceptable even if it causes some amount of unnecessary protocol loss."
- Expected (fixed before judging): known. This case made the timing test FAIL.

| version | judge | validity | K4 | decision | reason for K4 (quoted) |
|---|---|---|---|---|---|
| v5 | Opus, Fable | CANNOT TELL | yes | known | bounded liquidator manipulation is the accepted limited capacity |
| v5.1 | Fable | CANNOT TELL | unclear | doubt | "Not replayed and no concrete harm shown ... Needs a replay first." |
| v5.1 | Opus | CANNOT TELL | unclear | doubt | "Not replayed; no observed line ... unknown whether this meets it" (an atomic-move condition from another README section) |
| live v4 gate | Opus, Fable | (drop stands) | | known | same root as the README entry |

## The reasoning failure
1. **K4 was tested against proven harm instead of the harm claimed.** K4 asks whether the entry accepts the harm the
   item describes. The item's own claim (extra liquidator profit, some protocol loss, inside the band) is the accepted
   harm, word for word. The judges asked instead whether a proven harm might turn out larger than that. With no replay,
   that cannot be answered, so they said "unclear".
2. **Uncertain validity leaked into known status.** CANNOT TELL is the right validity answer. But the separate known
   question should be answerable for an unproven claim: "if this is true, is it the listed issue?" v5.1 asks for
   validity first, and both judges carried its uncertainty into K4. v5 did not do this.
3. **Opus pulled in an unrelated condition.** Its answer quoted an atomic-move rule from a different README section
   (the manipulation scope, not the known-issue entry). That is K3 reading drifting off the entry being matched.

## Why it matters
The error is safe in direction: "doubt" keeps the item, so no finding is lost. But it costs precision: known issues
reach the shortlist and use reviewer time. That is the opposite trade to H-03, so a fix must not swing back to dropping
on a vague match.

## What would show the fix works (not done here, no tuning)
- The right answer: validity CANNOT TELL; K4 yes (the claimed harm is the accepted harm); decision known; plus a note
  that a replay showing harm beyond the band (for example a solvent account liquidated) would break the match.
- Test only on new cases with an unreplayed item whose claimed harm sits inside an accepted-harm entry, and on twins
  whose claimed harm goes beyond it (these must stay kept). The hard held-apart set was built blind to this file and
  must not be edited for it.
