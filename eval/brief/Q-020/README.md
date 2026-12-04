# Q-020: path + sha256 exemption (TSK approved 2026-12-05, decision 1)

- **Change:** `apps/api/src/brain/forge/selection.test.ts` now has one `GRANDFATHERED` entry: `scripts/brain-cycle/experiments.ts` with its full sha256, `d0ddce832ab561ffc5c9ec2c7b96866305a09cc937d0c4fb423eb09b777765c0`. That is the same hash the stage 3, 4 and 5 frozen preregistrations pin.
  - The regexes are unchanged, there is no other exception, and the frozen file is not edited.
  - Diff: `selection.test.diff`.
- **Run with the exemption:** `npx vitest run apps/api/src/brain/forge/selection.test.ts` gives 34 passed (`guard-pass.log`).
- **Run after a one-byte change:** appending one line to `experiments.ts` makes the guard fail again (`guard-fails-after-byte-change.log`, 1 failed). The file was restored afterwards; `git status` is clean.
