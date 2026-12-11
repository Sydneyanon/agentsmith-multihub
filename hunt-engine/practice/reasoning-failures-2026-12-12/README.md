# Two reasoning failures, investigated separately (12 Dec 2026)

Covenant B-S07 and Panoptic B-D06 from the timing test (practice/payment-validity-2026-12-12, cases C14 and C13).
Each has its own file. Neither is fixed here. v5.1 and v5.2 are not changed. No rule text was written from them, and the
hard held-apart set was built by a separate agent that never saw these files.

| case | what went wrong | direction of the leak | effect on findings |
|---|---|---|---|
| COVENANT-B-S07.md | the known-issue / intended-design text decided **technical validity** | known status -> validity | the item stays dropped either way; the danger is the pattern (it is how H-03 was lost) |
| PANOPTIC-B-D06.md | missing proof of harm blocked the **known-issue match** | validity -> known status | a plain known issue is kept as "doubt": lost precision, no lost finding |

They are different failures. What they share: the three questions (validity, known status, payment) are meant to be
answered independently, and in both cases the answer to one question leaked into another.
