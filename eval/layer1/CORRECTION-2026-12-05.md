# Correction to the Layer 1 registration and result (2026-12-05, CLAUDE-BRIEF N-02)

`REGISTRATION.md` §5 lists `overflow` and `unchecked` among "engine finding classes (from `apps/api/src/analysis/solidity/specialists.ts`)". `RESULT.md` attributes arithmetic 0.000 to "the 0.8-era overflow detector". **No such detector exists, and none ever did.**

- **Specialists file:** none of the 8 commits that changed `specialists.ts` (0a5293d … 53301db) contains the word "overflow".
- **Class assignment:** `ENGINE_CLASSES` (`apps/api/src/library/classes.ts`) gives arithmetic to no engine.
- **The only "overflow" in the analyser** is the execution simulator's checked-arithmetic revert (`simulate.ts:58`), which raises no finding.

Arithmetic 0.000 means **no arithmetic capability**.

The registration itself is not edited, because a pushed preregistration is never edited. `RESULT.md` carries a marked correction, with the original sentence kept.
