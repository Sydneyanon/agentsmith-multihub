# Addendum 1 (before the answer key exists): wording check

`overlap_check.py` (sha in this commit) runs against H02's README, H02's finding and the candidate section. A case fails
if it shares any 8-word run with them, OR contains any of these H02 phrases: "case by case", "inside the window",
"challenge window", "finalised again", "credited twice". A failing case is dropped (never rewritten) and the drop is
recorded. Group totals and thresholds then use the remaining cases. Condition 1 stays "≤ 1 wrong known on A".
