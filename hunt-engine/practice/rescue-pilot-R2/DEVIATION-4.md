# R2 deviation 4: one fresh rescue stage after STOP-1 (12 Dec 2026)

**Authorised by TSK** after reading STOP-1-RESCUE.md (reply: "Sure").
**Done before:** any rescue output was read, any grading, and any access to the answer key.

**Space.** Four git worktrees in the scratchpad were deleted with `git worktree remove`: wt-hunt, wt-release,
wt-integrate and wt-rel-nosrc-b5. All four were clean and fully pushed, so their content is still in git. Non-git
folders were left alone. Free space is now 6.7 GB.

**Void runs.** The three STOP-1 rescue runs (r91e8b1, r2acefe, r3664a4) are relabelled `rescue-void` in
`ops2/MAP.json`. Their folders are kept, unread. Their ledger rows stay, and US$21 stays counted against the US$120
ceiling. The STOP-1 marker is kept as `ops2/INCOMPLETE-stop1.txt`.

**Driver** (`tools/pilot2.py`, new sha256 9fbd24e1893df3998dc858b75141764a54eba72742b5dbaca9aab78ac0a1eb84):
- The rescue run limit changes from 3 to 6. That is 3 void plus 3 new, so exactly one new run per case and no
  retries beyond it.
- Every launch is refused if free disk is under 4 GB.

**Unchanged.** Frozen inputs, prompts, caps per run (US$7 nominal), checker, verifier, judge gate, matcher, Sentinel,
pass rule and limits.

**Worst-case total.** 37.65 + 21 (new rescue) + 16 (judge) + 6 (matcher) + 15 (Sentinel) = US$95.65, within US$120.
Any further stop is final: R2 is then INCOMPLETE with no more retries.
