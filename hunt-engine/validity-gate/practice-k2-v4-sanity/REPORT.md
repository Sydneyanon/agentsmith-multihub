# K2 sanity re-sort under Version 4: NOT A TEST

**Version 4 was written after K2's answers were opened.** Everything here is a sanity check that the new rules do what
they say on the run that inspired them. It is never a score, never evidence for promotion, and the blind scorecard
stays 1 of 15. The hunt was not rerun; no strengthening round was run (the judges saw the final tests, which include
the K2 round's added tests).

## How it was done
- Two fresh blind judges, Opus and Fable (models passed explicitly), prompts `prompt-opus.md` / `prompt-fable.md`
  (from `prompts/07-gate-judge-v4.md`), committed before any verdict (dbde8ca). Each saw only a kit: claims, tests,
  code at the contest commit, the contest README, the two prior audits as text, the V12 files (for eligibility notes
  only), Code4rena's severity text (written from memory, labelled so) and the replay log. Never the grades, the report,
  the old verdicts or each other. `files_opened` lists confirm it.
- Sorting script `lists_v4.py` committed before the verdicts (bec6271). Verdicts sealed before comparison.
- **Prompt flaw found after the verdicts:** the judge prompt did not give allowed values for check 1 and 2, so Opus wrote
  "shows claim" / "reachable" instead of PASS, and both judges listed the prior audits' full text as "not checked" (they
  read the index and status lines). `lists_v4_formatfix.py` (post hoc) corrects both; **the lists come out identical**.
  Fixed for future runs in `prompts/07-gate-judge-v4.md`.

## The 20 sealed claims
| List | v3 after round: claims / matched / Highs / payout | **v4: claims / matched / Highs / payout** |
|---|---|---|
| CERTAIN | 0 / 0 / - / $0 | **0 / 0 / - / $0** |
| PROBABLE | 1 (B-01) / 0 / - / $0 | **8 / 5 / H-04, H-05, H-12 / $557** |
| LEADS | 19 / 10 / 5 Highs / $5,417 | **12 / 5 / H-13, H-15 / $4,838** |

PROBABLE (v4): A-01 (H-05), A-02 (H-04), A-04 (H-12), A-05 (M-35), B-02 (M-39), plus unmatched A-09 (severity floor),
B-01 and B-04 (both judges VALID, borderline). CERTAIN stays empty because every both-VALID claim carries an eligibility
note (V12) or a borderline severity: exactly as Rule 2 intends, and it means v4 cannot put a K2 bug in CERTAIN.
Still in LEADS: A-12 (H-15, $4,665 of the $5,417) - both judges: "not reachable" (the fee-on-transfer token is a
hand-written mock the admin would have to list); A-06 (H-13) - Fable ruled the README's self-liquidation bullet the
same root cause; A-03 (M-23), A-07 (M-02), B-03 (M-32) - severity, now with the quoted rule and the unmet condition.
Payout: C4 formula over all 60 judged bugs (`k2-finders.json`); the same tool gives $5,417 for all 10 caught bugs (the
grade file says $5,730 with its own counts).
**Against the v4 promotion bar:** CERTAIN + PROBABLE keep $557 of $5,417 (10%) with 2 Highs in LEADS: it would fail.
PROBABLE precision 5 of 8 (0.63).

## The 11 drops and the notes, under DROP-RULE Version 4
- **5 known-issue drops (all quoting V12): both judges reopened all 5.** Gated: A-S01 (H-04, already caught by A-02)
  PROBABLE; A-S02 (M-07), A-S12 (M-19), B-S05 (H-02), C-S09 (H-03) LEADS (severity / duplicate). So under v4 H-02, H-03,
  M-07, M-19 are visible leads instead of silent drops, but none is submittable.
- **6 did-not-replay drops:** both judges turned B-S03 and C-S01 into leads with the observation ("prepare accepts
  collateral == debt, execute always reverts") - that is H-17. On the four fuzz items (C-S05..C-S08) Opus said lead,
  Fable said the drop stands; "in doubt it stays", so they are leads. No judged bug among them.
- **35 notes bullets:** 21 became leads (by at least one judge), 11 by both as plain breaches (argued away, no test).
  The two the grade named: H-14 (N-A11) lead by both; H-18 (N-B06, N-C09) lead by at least one judge on each.
- **Outside dependencies:** the 3 "cannot check" DEX entries become leads automatically (`tools/breach_check.py`).

With reopened drops added: CERTAIN 0; PROBABLE 9 (6 matched, same 5 bugs, $557); LEADS 16 (9 matched; adds H-02, H-03).

## What files disagree on (K2 record vs its own summary)
1. B-03 was QA for Opus but **V12 out of scope** for Fable; B-02 was CANNOT TELL / "trusted role and design", so "4 ruled
   QA" is 3 plus a split.
2. `run.json` puts strengthening at ~05:20 and round-2 verdicts at ~05:25, after the 05:13 seal commit that contains them;
   the commit times are right and the run.json times are wrong.
3. The grade counts 2 items argued away in notes; the notes hold 23 bullets without a seen id (breach_check) and the
   judges found 21 leads among them. Several read like judged bugs the grade calls "never seen" (notes-c fuzz: "2 of 9
   successful liquidations lowered the borrower's HF" vs H-01; notes-a oracle config cache vs H-09/M-16; notes-a
   hard-coded HF threshold vs M-03; notes-a protocol fee on debt_to_cover vs M-36). That is a reading by title, not a
   re-grade.
4. The v3 outside-dependencies step already said "cannot check" is a lead; all three K2 reviewers skipped it.

Cost: judges 223k (Opus) + 220k (Fable) tokens, report finder counts 93k, orchestrator about 170k: about 710k in all,
over the 600k budget. About 20 minutes of wall time.
