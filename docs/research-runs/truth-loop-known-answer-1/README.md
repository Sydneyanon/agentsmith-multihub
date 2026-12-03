# Truth loop on known-answer cases, run 1 (2026-12-03)

One investigation followed from lead to experience under a single investigation id, on a disposable local database carrying the
**production migrations only** (no draft table: `research_effort`, `research_decisions` and `hypothesis_outcomes` are absent, as in
production). Reproduce with:

    TRUTH_LOOP_OUT=docs/research-runs/truth-loop-known-answer-1 TEST_DATABASE_URL=… npx vitest run truth-loop-known-answer

Source: `apps/api/src/integration/truth-loop-known-answer.integration.test.ts`. Record: `truth-loop.json` (ids differ on every run).

## Cases

Self-authored qualification fixtures (`apps/api/src/engine/reproduction/testing/qualification`), not sealed and never evaluation
material: `AcVuln` and `UcVuln` (stated answer: vulnerable), `AcSafe` and `UcSafe` (stated answer: safe).

## What ran

| Stage | What ran | Result |
|---|---|---|
| Lead | production structural analysis on a sealed, commit-pinned snapshot | 2 leads: `AcVuln.Stake` (access-control), `UcVuln.withdraw` (unchecked-call); none on the two safe contracts |
| Challenge | production independent challenge stage | both leads supported |
| Reproduction | preregistered template author, then forge 1.5.1 from the verified local tools image, offline, sandboxed, each harness twice | both fired (`T-AC-ROLE@1`, `T-UC-SEND@1`), controls passed |
| Adjudication | the owner's route `POST /v1/brain/leads/:id/adjudication`, applying the fixture's stated answer | 2 confirmed |
| Experience | nothing: no experience store exists | 0 stored, 0 improvements measured |

## What this shows, and what it does not

- BUILT and CONNECTED locally: the five stages link by one investigation id, and reproduction needs no draft table.
- It is **not** a measurement of detection quality: four self-authored contracts, two classes, known to the template author's design.
  No false-positive or missed-vulnerability case occurred, so those two outcomes are not exercised by real records here.
- The verdict was applied by the test from the fixture's stated answer, not by a person.
- Reproduction ran in this session's local tool host. Production has no tool host and no tools image: there the same round records
  `tool_unverified` and executes nothing.
