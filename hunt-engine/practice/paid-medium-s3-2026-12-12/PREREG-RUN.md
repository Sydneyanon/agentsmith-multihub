# Run freeze (12 Dec 2026), before any judge sees the fourth set

- S3 was frozen and pushed first (commit 279bd08, PREREG-PLAN.json), before payment-validity-real4-2026-12-12 existed.
- Test set: payment-validity-real4-2026-12-12 (46 cases W01..W46: P 19, N 18, K 9 = 5 paid + 4 unpaid; 14 contests;
  seed 4141), built by a separate agent that never saw S2 or S3 text. Verified by the orchestrator: all 93 file
  hashes match, the file list equals the disk, the key hash matches PREREG.json (a07f6fe0…), the packet differs from
  real3's only at L5-L6 (Znn -> Wnn) before the Items section, and the pushed v5.2 known-issue section is contained
  byte-identical.
- Leak grep: 59 hits, none ruling text: 54 are the Sherlock README template question "Please list any known
  issues/acceptable risks ...", 3 are "invalid price" error strings in finding code, 2 are "rewarded" in a finding's
  description of a mechanism.
- Builder shortfalls (no case invented): blocklist 5 (target 6; 1 paid, 4 unpaid); decimals18 4 (target 5; all
  unpaid, no paid ruling found); mechanism 7 (target 8; 4 paid, 3 unpaid, both minimums met); K 9 (about 10);
  known_hard 7. Contests from mid-2024 on were not usable (rulings not on GitHub).
- Builder slips (its report): it displayed the head of real3's leak-check file (fragments of real3 case text, no
  answers; real3 is not the test set); first README extraction for two contests used wrong commits, fixed before
  the build. It reported that real3 used four contests whose projects appear on hub-bounty-list.json (Flat Money,
  Napier, Smilee, Optimism); real4 uses none, and its unused screening clones of bounty-listed projects were deleted.
- What the orchestrator saw of the set: hashes, counts per group, tag and contest, the leak-grep hit lines quoted
  above, lines 1-17 of the packet diff. No case was read; the key is untouched outside the hash.
- Packets: baseline = the set's packets/judge.md; S2 = candidate/judge-real4-s2.md (the pushed S2 section); S3 =
  candidate/judge-real4-s3.md; hard set S3 = candidate/judge-hard-s3.md. Each is the baseline with one section
  inserted before "## Version 5.2 candidate" (the same construction as the real3 packets, checked).
- Judges: 24 isolated agents (pm4-<run>), folders under scratchpad/pm4-run/<run>, each holding only the set's cases/
  and its one packet as packets/judge.md; guard.py identical to isolation/guard.py of the S2 experiment; the same
  wrapper prompt as the S2 run; model passed explicitly at launch.
