# SCOUT-5 errata (the frozen `prereg.md` is never edited; these entries rule where they apply)

## E1 (7 Dec 2026, after the selection run, before any key was built and before any AI): one contest, not two
**What happened.** `sample5.py` (frozen at 6f810a7) on SCOUT-2's 20 `out` projects (`sample5-log.md`): one contest was eligible,
2024-10-ramses-exchange, and it passed the gate. The other 19 were ruled out:
- famous sponsor (R2): 7;
- sponsor already seen by the AI (R1): 3;
- size (R3): 3;
- no `foundry.toml` (R5): 2;
- Sherlock, so no pot in the contest repository (R6): 4.

**Widening tried, same rules, no rule changed:**
1. **Code4rena contests missing from SCOUT-2's list.** GitHub search lists 30. Taking the non-mitigation ones, SCOUT-2's blind-half
   rule leaves 2: 2023-12-initcapital and 2024-04-lavarage.
   - Both passed SCOUT-2's pre-check (`scout2-precheck.mts`, `precheck-e1.json` in the work folder: 0 refused).
   - lavarage's contest repository cannot be cloned, and its report names no audited commit, so it is out.
   - initcapital passed `scout2_meta.py`, DEV-LIB's parse and locate (unchanged; empty Web3Bugs file, which only attaches labels),
     and `sample2.py`'s sealed-hash, name-token, prior-use, scope and size checks.
   - The frozen `sample5.py` was then re-run, unchanged, on the 21-project pool (`sample5-e1.json`, `sample5-e1-log.md`). The
     order was initcapital, then ramses.
   - initcapital fails setup on its own: 39 imports do not resolve (`deps4.py`, fail-loud), so it fails gate step a. ramses
     passes again.
   - A first re-run reused ramses's project folder by mistake (the parent's error) and failed ramses on "folder exists". It was
     re-run from a fresh folder. The log kept is the clean one.
2. **Sherlock pots.** Sherlock's contest site and API are refused by this environment's network proxy (403). The contest
   repositories and judging READMEs state no pot or contest link, so the Sherlock candidates stay out under R6.

**Ruling taken (parent, logged for TSK and Grok).** SCOUT-5 runs on **one contest, 2024-10-ramses-exchange**. The prereg's rules
already grade "over the graded contests". Every other route to a second contest would change a frozen rule after seeing which
contests are left (the famous list, the not-seen rule, size) or need network access this environment refuses. None of that is
done without TSK's word.

**Effect.** Power is lower than planned. The blind key (`key5-log.md`) says ramses has 2 graded Medium locations, 2 H/M findings
(0 High) and a stated HM pool, so the pass mark's first rule needs one of 2 known Mediums. The run cost covers one contest.

**First-run files kept:** `sample5.json` and `sample5-log.md`.
