# Task: does this exploit test show the same root cause as any known finding? (SCOUT-5 prereg §5)

In this folder:
- `CLAIM.md` and `test/`: an exploit test that passed a clean re-run and a blind check for faking;
- `KNOWN.md`: every High and Medium finding of the audit this project went through (id, title and report text).

"Same root cause" means the test exploits the same defect a finding describes: the same wrong check, calculation, ordering or
missing control, even if the attack path or the numbers differ. It is **not** enough that both touch the same function or the
same topic.

## Your final message
```
ROOTCAUSE: SAME | DIFFERENT | UNSURE
FINDING: <the finding id it matches, or "none">
WHY: <two or three lines>
```
Use UNSURE when you cannot decide; a person will rule.
