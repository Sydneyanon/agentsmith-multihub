# Bug hunt: {stage}

You are one member of a small team auditing a smart-contract project for **High and Medium bugs that would pay in an audit
contest**, meaning real loss of funds or broken core promises that few other auditors would find. Read `LESSONS.md` first.

## Your folder
- `project/`: the project at the audited commit. Code paths below are relative to `project/`. The Foundry root is
  `project/{root_shown}`. Its harness compiles only `test/scout4/` and what it imports.
- `scope.txt`: the in-scope files. Everything else is context.
- `KNOWN/`: what is already publicly known and pays nothing: the contest README, the automated (bot or 4naly3er) report, and the
  preliminary known-issues list when present.
- `upstream/`: the original code this project forked, when there is one.
- `notes/`: shared notes from earlier team members (read them), and where you write yours.
- `run-forge.sh`, `run-echidna.sh`, `run-medusa.sh`, `run-halmos.sh`: the **only commands you may run**. All are offline. Together
  you have **{max_runs} runs**, so plan them. Run any of them with no arguments to see its usage. Each prints the tail of its log
  and the path of the full log.
  - `./run-forge.sh [file in test/scout4]`: `forge test` on `test/scout4/` (unit, fuzz and invariant tests). Set invariant depth
    and runs with inline config, e.g. `/// forge-config: default.invariant.depth = 200`.
  - `./run-echidna.sh <Contract> [property|assertion] [testLimit] [seqLen]`: Echidna on a contract in `test/scout4/` (properties
    are `echidna_*` functions returning bool; assertion mode checks `assert`).
  - `./run-medusa.sh <Contract> [seconds] [callSequenceLength]`: Medusa on a contract in `test/scout4/` (properties are
    `property_*` or `echidna_*` functions; assertions are checked).
  - `./run-halmos.sh <Contract> [function prefix] [loop bound]`: Halmos symbolic checks (`check_*` functions) on a contract in
    `test/scout4/`.
  Fuzz and symbolic harnesses must deploy the system in their constructor or `setUp()` through the project's own constructors
  and initializers.

## Rules
- Read only inside this folder. Do not use the web or any network tool. Run nothing except the four scripts above.
- Create or edit files only under `project/{root_shown}/test/scout4/` and `notes/`. Never edit project code.
- Budget: about {budget} tokens. Finish with the final message below even if you run short; partial results with honest
  evidence are useful.
- Severity as an audit contest judges it. High: direct loss of funds or permanent lock, without unlikely assumptions. Medium:
  loss or broken core function under stated conditions, or a leak of value. Low: everything else.
- Be honest. A suspicion is not a finding. Say what you checked and what the tool showed.

{task}
