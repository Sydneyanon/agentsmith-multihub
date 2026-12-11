# Run freeze (12 Dec 2026), before any judge sees the third set

- Test set: payment-validity-real3-2026-12-12 (43 cases: P 19, N 16, K 8 = 4 paid + 4 unpaid; 13 contests). Verified by
  the orchestrator: all 87 file hashes match, the file list equals the disk, the key hash matches PREREG.json
  (8c492ddf…), the leak grep finds two harmless hits (a code comment "rewarded to the keeper" in Z08, a link to another
  contest's judging analysis in Z15), and the v5.2 known-issue section of its packet is byte-identical.
- What the orchestrator saw of the set: hashes, counts per group, tag and contest (from the builder's report and
  PREREG.json), the two grep hits. No case was read; the key is untouched outside the hash.
- Packets: baseline = the set's packets/judge.md; S1 = candidate/judge-real3-s1.md; S2 = candidate/judge-real3-s2.md;
  hard set S2 = candidate/judge-hard-s2.md. Each is the baseline with one section inserted before "## Version 5.2
  candidate"; removing it gives the baseline byte for byte (asserted). S1's section is byte-identical to the pushed S1.
- Builder slips (its report): it read the first 80 lines of real2's case notes (real2 is not the test set) and saw the
  name of real2's committed EXPECTED.json without opening it. HOLDOUT.json was read at hunt-library/holdout/.
- Judges: 24 isolated agents (isolation/), folders under scratchpad/pm3-run/<run>, each holding only the set's cases/
  and its one packet as packets/judge.md.
