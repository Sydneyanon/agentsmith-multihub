# Task: does this exploit test show the same root cause as a known finding? (SCOUT-4 prereg §5)

In this folder:
- `CLAIM.md` and `test/`: an exploit test that passed a clean re-run and a blind check for faking;
- `KNOWN.md`: the known finding(s) recorded at the same code location (title and report text).

"Same root cause" means the test exploits the same defect the finding describes (the same wrong check, calculation, ordering or
missing control), even if the attack path or the numbers differ. It is **not** enough that both are in the same function.

## Your final message
```
ROOTCAUSE: SAME | DIFFERENT | UNSURE
FINDING: <the finding id it matches, or "none">
WHY: <two or three lines>
```
Use UNSURE when you cannot decide; a person will rule.
