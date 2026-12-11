# Replay of two queued rule candidates on sealed practice runs (12 Dec 2026)

**Corrected 12 Dec 2026** (section 2, GTE H-03; and two counts after the Sentinel check, `SENTINEL.json`). The
withdrawn text is quoted where it stood.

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
   as written 12 of the 21 top-list claims fall to REVIEW (Ekubo's 8 are unaffected; corrected after the Sentinel check). The replay added bare file names (recorded in each input).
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

**GTE H-03 is a real loss of a valid finding (corrected 12 Dec 2026, TSK: "Rubbish", then "Approved").** Both judges (two routes each)
ruled it known because the README exception ("Any submissions that were created prior to the dissemination of
the code walkthrough will be considered in-scope") was "not met" by a finding made on our replay date. That judged the
date of our run, not the bug: a participant hunting from the contest's first day could have found and submitted it
before the walkthrough and been paid. Whether it would be paid is a payment question, and payment never decides validity
(JUDGING-PRINCIPLES.md P1). Under the v5 test H-03's fate is unstable (lost in this replay, kept as "doubt" by both judges in a rerun with a neutral
packet); under v5.1 (`rule-proposals/
RC-20261212-known-issue-decision-v2`) it is kept with a payment-review note. The before and after decisions are in
`practice/payment-validity-2026-12-12`.

Withdrawn text, kept for the record (written earlier on 12 Dec 2026; wrong because it let a timing exception decide
validity):
> **GTE H-03, the largest "known-issue loss", is probably not a loss.** All four judges read the whole README entry,
> including its exception ("Any submissions that were created prior to the dissemination of the code walkthrough will be
> considered in-scope"), and ruled that a finding made after the walkthrough is out of scope. That is the correct reading
> for a participant who starts after the walkthrough; only finders who submitted before it were paid. Our grade counted
> H-03 as $8,711 we could have earned; for a hunt that begins after the walkthrough it is not. The finding-loss ledger
> now carries this as disputed (`autopilot/loss-ledger-backfill.jsonl`).

Limits: the prior-audit reports several READMEs cite (Zellic, Riley and others) are not in the sealed folders, so items
resting on them were answered "unclear" or decided on the README alone. The judges disagreed on 13 of 34 items, 3 of them known against not-known (corrected from 11 after the Sentinel check, `SENTINEL.json`).

## 3. What this says
- The known-issue test works as written: it kept 28 of 34 reviewer and judge calls for a second look and recovered
  every K2 bug a known-issue call had cost, without losing anything caught. In money, on this history, the gain is small.
- GTE H-03 ($8,711) stays a real known-issue loss. The v5 test recovers it only sometimes, because it leaves the timing
  exception to the judge's guess about dates; v5.1 fixes that (see the correction in section 2).
- The brake halves the wrong claims in the top lists but, as written, cannot pass the fixed adoption condition.

## 4. Sentinel check (independent Fable agent, `SENTINEL.json`, 24 checks, 2 not matching)
Every headline number in sections 1 and 2 recomputes from the raw files. Corrected above: the disagreement count (13,
not 11) and the scope-fault wording. Also noted and not changed in the numbers: the `*-brake-lists.json` files do not
carry the three manual LEADS overrides (they show 17 in REVIEW against the reported 14; the overrides are in
`results.json`); payouts are per-bug sums, a little below the grade files' own totals for Ekubo and GTE; "11 matched"
counts claims (10 distinct bugs in v4, 8 under the brake); `known-issue-verdicts-combined.json` gives B-S14 a payout of
4214 although the partial M-04 match pays nothing; the N-B-47 packet used the reviewer's own note, which already stated
the old conclusion (the re-judging in `practice/payment-validity-2026-12-12` uses a neutral description). The Sentinel
checked this report before the H-03 correction.
