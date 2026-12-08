# Olas governance blind #4, pass 3: SCOUT-style code reviewers (TSK, 8 Dec 2026: "Do the 3rd run")

Written before any reviewer started and before the sealed report was opened.

- Three reviewers (Opus 5.5), each in its own folder, offline, read-only except `project/test/scout/` and `notes/`,
  one allowed command (`./run-forge.sh`). Adapted from SCOUT-5 (`eval/brief/SCOUT-5/prompts/`, frozen, not edited).
  - A: value flows (ETH/token movement, refunds, fees, the relayer timelock, burner).
  - B: bridges (message encode/decode, sender/chain authentication, replay, the GuardCM bridge verifiers).
  - C: governance state machine (Governor, Timelock, GuardCM pause/whitelist, voting power, timing, admin changes
    while things are in flight).
- Inputs: project at the pinned commit, scope.txt, KNOWN/ (contest README + V12 known issues: pay nothing),
  LESSONS.md (SCOUT-5 lessons), notes/library-promises.json (hunt-library v1.1 selection), notes/MONEY.md (money map),
  a deployment base (v1 Setup + mocks, no properties, no hypotheses).
- NOT given: v1/v2 harness properties, PRE-RUN-NOTES (H1-H9), any run output, the sealed report.
- Output: `notes/FINDINGS.md`, each candidate with severity, root cause, and a forge test that passes while the bug
  exists. I re-run every proof myself before the reveal. A candidate counts for pass 3 only with a replayed proof.
- Grading: pass 3 = findings matched by a proven candidate. Reported separately from pass 1 (engine alone) and pass 2
  (engine + Megapot lessons). Credit is to "AI review", never to a fuzzer.
