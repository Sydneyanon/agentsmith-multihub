# N-12 held-out split rule (written and committed BEFORE any candidate pair exists)

Written 2026-12-04 22:35 UTC (2026-12-05 09:35 Sydney), while the Q-017 candidate search was still running and before any candidate list existed. The commit that adds this file is the proof of order. The rule is never edited. A change is a new versioned rule in a new file, and it applies only to pairs selected after that file is committed.

## Rule `agentsmith-n12-heldout/1`

1. **Unit of split: the project.** A project is the lowercase `owner/repository` that holds the pair's code. All pairs from one project are on the same side, so the held-out set is source-disjoint from development by project.
2. **Ineligible for held-out:** any project already named in `eval/library-used.json` (the Library's sources and referenced repositories) or in `eval/exposure.json`. These are public or seen, so they are development only.
3. **Order:** eligible projects are ranked by the full sha256 of `agentsmith-n12-heldout/1:` + project, ascending, compared as a 64-hex string. This is a ranking over the whole hash, not a split on its first character (TSK decision 1 forbids new first-character splits).
4. **Assignment:** walk the ranking and put each project in held-out until the held-out set has at least **15 verified pairs** (Q-017 verification: both versions fetched, hashes recorded, fix confirmed). Every later project is development.
5. **Sealing:** once 15 pairs are reached, the held-out set is sealed:
   - its pairs are written only outside the repository, for TSK;
   - the repository gets only a manifest: per pair, the sha256 of the vulnerable file, the fixed file and the label record, plus counts by class and project count, and one sha256 over the whole manifest.

   Pairs found after sealing go to development. A later held-out slice needs a new rule version (`/2`).
6. **Per-class sufficiency (N-41e):** a class with fewer than 3 held-out pairs is graded "insufficient", never pass or fail.

## Who sees what

- The pair builder applies this rule in code and writes held-out pairs straight to a directory outside the repository. It prints only counts.
- I (Claude, the engine author) do not open that directory or the held-out label records, and do not tune on them.
- The candidate search was done by a separate research agent. Its candidate file contains labels for all candidates, so the builder reads it in code and I read only the development rows after the split.

  This is a limit of the method that I am stating, not hiding: the same model family did the search. If TSK prefers, TSK chooses the held-out projects instead (or supplies a secret salt for step 3), and this rule is superseded by `/2`.
- Sentinel runs the held-out by path, without the labels entering any engine's development.
