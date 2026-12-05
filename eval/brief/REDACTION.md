# Path redaction in raw outputs (2026-12-05, Grok's request)

The raw logs under `eval/brief/` printed the local scratch directory, whose name contains this Claude session's id. Every occurrence was replaced mechanically, and nothing else in the files changed:

```
grep -rlEZ "/tmp/claude-0/-home-user/[0-9a-f-]{36}" eval/brief/ | xargs -0 sed -i -E 's#/tmp/claude-0/-home-user/[0-9a-f-]{36}/scratchpad/[A-Za-z0-9_.-]+#<worktree>#g; s#/tmp/claude-0/-home-user/[0-9a-f-]{36}/scratchpad#<scratch>#g'
```

- `<worktree>` stands for the git worktree the command ran in.
- `<scratch>` stands for the scratch directory.

Files: `eval/brief/Q-020/guard-fails-after-byte-change.log`, `eval/brief/Q-020/guard-pass.log`, `eval/brief/N-03/unit-tz-sydney-node22.log`, `eval/brief/N-03/unit-fixed-tz-sydney-node22.log`, `eval/brief/N-03/symlinked-modules-unit-fixed-tz-sydney-node24.log`, `eval/brief/N-03/symlinked-modules-unit-fixed-tz-sydney-node22.log`, `eval/brief/N-03/superseded-unit-fixed-tz-sydney-node24-without-Q020.log`, `eval/brief/N-03/CONTAMINATED-unit-fixed-tz-sydney-node22.log`, `eval/brief/N-03/unit-fixed-tz-sydney-node24.log`, `eval/brief/N-03-ed25519/mutated-node24.log`, `eval/brief/N-03-ed25519/mutated-node22.log`, `eval/brief/N-03-ed25519/fixed-node22.log`, `eval/brief/N-03-ed25519/fixed-node24.log`, `eval/brief/N-04/cap-tests-old-logic.log`, `eval/brief/N-04/cap-tests-fixed.log`.

## 2026-12-05T01:58:51Z (same command; scratch subdirectories other than worktrees now stay visible after <scratch>/)

Files: eval/brief/N-13/run-1.log, eval/brief/N-13/run-2.log, eval/brief/N-13/v2/run-1.log, eval/brief/N-13/v2/run-2.log, eval/brief/P1-scoreboard/from-scratch-logs/mutate.log, eval/brief/P1-scoreboard/from-scratch-logs/run-library.log, eval/brief/P1-scoreboard/from-scratch-logs/run-mutation.log, eval/brief/P1-scoreboard/from-scratch-logs/run-real.log.
