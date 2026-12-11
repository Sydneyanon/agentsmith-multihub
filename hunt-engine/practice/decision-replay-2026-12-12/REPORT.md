# Replay of two queued rule candidates on sealed practice runs (12 Dec 2026)

**HISTORICAL ONLY: these contests were seen by the models and were used to write both candidates; this decides nothing
and is not evidence of improvement.**

Candidates: `RC-20261212-precision-brake` and `RC-20261212-known-issue-decision`. Current arm = the frozen v4 lists sealed
with each run (08 Panoptic, 09 Ekubo, 10 Sequence, 11 Covenant, 12 GTE; K2 for known-issue items). Numbers in
`results.json` (brake) and `known-issue-verdicts-combined.json` (known-issue).

## 1. Precision brake (re-sort of the same verdicts, no new judging)
| | v4 | brake |
|---|---|---|
| CERTAIN+PROBABLE claims | 37 | 21 |
| matched / precision | 11 / 0.30 | 9 / 0.43 |
| wrong claims in the top lists | 26 | 12 |
| matched payout in the top lists | $25,013 | $16,724 |
| REVIEW (new list) | - | 14 claims, 2 matched |

No High left the top lists (Panoptic H-01, GTE H-02 stay, as PROBABLE). Two judged Mediums moved down to REVIEW because
only one judge ruled VALID: Ekubo M-03 ($8,236) and GTE M-03 ($53). Under the fixed adoption condition (payout must
rise) a brake can never pass: it only moves claims down. Per-run table and data fills: `results.json`, `*-brake-input.json`
(`_scope_note`, `_fills`).

**Script faults found (the queued candidate's script; to be fixed in a new version, not edited):**
1. Scope: the script matches full paths from `scope.json` against judges' code lines, which cite bare file names;
   as written almost every claim falls to REVIEW. The replay added bare file names (recorded in each input).
2. The rule text puts severity-floor claims with no VALID in REVIEW; the script sends them to LEADS (Ekubo E-S10,
   GTE D-S06, both wrong claims).
3. Duplicates (`c4.duplicate_of`) are ignored (Ekubo B-D01 sits in PROBABLE as a duplicate of A-S04).
4. Claims the strengthening round moved down to LEADS were overridden back to LEADS by hand (Ekubo A-S04, Sequence
   D-S02, D-S04).
Ekubo's harm step was skipped in the original run (safety stop), so its claims pass "impact" only on the judges' amounts.

## 2. Known-issue decision (fresh blind judges: one Opus, one Fable per batch of at most 10)
34 items: every known-issue drop by a reviewer and every known-issue ruling by a gate judge in runs 08, 09, 11, 12 and
K2. Judges saw only the item, the contest README and the item's own files; never a grade. An item stays dropped only if
both judges answer yes on all four of K1-K4. Graded afterwards from the grade files.

| | v4 | candidate |
|---|---|---|
| items taken out as known | 34 | 6 |
| items kept for the gate | 0 | 28 |
| kept items that match a judged High/Medium | - | 8 (GTE M-04 partial; K2 H-02, H-03, M-07, M-19 newly; K2 H-04, H-12, H-13 already caught elsewhere) |
| kept items that match nothing | - | 20 (they go to the gate; how many would reach the top lists is not measured) |
| dropped items that match a judged bug | GTE H-03 | GTE H-03 (both K-D02 and reviewer B's note) |
| previously caught judged bugs lost | - | 0 |

New money recovered in this history is small: the four K2 bugs pay $243 together (crowded and tool-reported), and GTE
M-04 was only a partial match (its judged angle was never tested), which pays nothing.

**GTE H-03, the largest "known-issue loss", is probably not a loss.** All four judges read the whole README entry,
including its exception ("Any submissions that were created prior to the dissemination of the code walkthrough will be
considered in-scope"), and ruled that a finding made after the walkthrough is out of scope. That is the correct reading
for a participant who starts after the walkthrough; only finders who submitted before it were paid. Our grade counted
H-03 as $8,711 we could have earned; for a hunt that begins after the walkthrough it is not. The finding-loss ledger
now carries this as disputed (`autopilot/loss-ledger-backfill.jsonl`).

Limits: the prior-audit reports several READMEs cite (Zellic, Riley and others) are not in the sealed folders, so items
resting on them were answered "unclear" or decided on the README alone. The judges disagreed on 11 of 34 items.

## 3. What this says
- The known-issue test works as written: it kept 28 of 34 reviewer and judge calls for a second look and recovered
  every K2 bug a known-issue call had cost, without losing anything caught. In money, on this history, the gain is small.
- The headline known-issue loss in the weakness report (GTE H-03, $8,711) was overstated.
- The brake halves the wrong claims in the top lists but, as written, cannot pass the fixed adoption condition.
