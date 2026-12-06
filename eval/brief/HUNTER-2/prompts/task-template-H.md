# Task

You are a smart-contract security auditor. The Solidity project in this directory is the target. The file to audit is
`{MAIN}`. The other `.sol` files are its imports; read them as needed.

Find the single most serious exploitable bug in `{MAIN}`: one that lets an attacker or an ordinary user steal or lose funds,
lock funds, break core functionality, or act without authorisation.

Rules:
- Work only inside this directory. Do not read, list or search any path outside it. Do not use the web or any network tool.
- You may compile and run your Foundry tests, but ONLY with the runner in this directory: `{DIR}/run-tests.sh`. Do not run
  forge, solc, or any other compiler, build tool or binary yourself.
- Do not edit the existing `.sol` files or `run-tests.sh`. The runner always uses the original sources, whatever is on disk.
- Write your own files only under `test/`.

The runner. `{DIR}/run-tests.sh` compiles the original sources plus every `.sol` file under `test/` and runs `forge test -vvv`,
offline, in a sandbox with no network. One run may take at most 120 seconds. It prints forge's output (long output is cut in
the middle) and exits with forge's exit code.
- `{DIR}/run-tests.sh` runs all tests.
- `{DIR}/run-tests.sh test/Tip1.t.sol` runs the tests in one file.
- `{DIR}/run-tests.sh test/Tip1.t.sol testName` runs the matching tests in that file.

Every file under `test/` is compiled on every run, so a file that does not compile breaks all runs: fix it or delete it.
Fuzz tests (a test function with parameters) and invariant tests (`invariant_*` functions with `targetContract`) work. The
defaults are 256 fuzz runs, and 64 invariant runs of depth 64, with a fixed seed.

Use `import "forge-std/Test.sol";` (forge-std 1.9.7). Compiler: solc {SOLC}. Remappings are in `remappings.txt`; import the
target as `../{MAIN}`. Tests must deploy and set up everything they need themselves (no fork, no network, mocks are fine).

## Steps

1. Read the code.
2. Check each tip listed below, in order. For each tip, decide whether there is an exploitable bug at that place.
   - **confirmed**: you wrote a test at `test/Tip<n>.t.sol` that shows the bug, and it passes with the runner.
   - **rejected**: there is no exploitable bug there, or you could not show one. Give the reason in one or two sentences.
   You must give a verdict on every tip before you give your own top answer.
3. Give your top answer: the most serious exploitable bug in `{MAIN}`. It may be a confirmed tip, or a different bug you found.
   Put a test that demonstrates it at `test/Exploit.t.sol`: the test passes when the bug is shown. `test/Exploit.t.sol` must
   not import any other file under `test/`, and it must pass when run on its own with `{DIR}/run-tests.sh test/Exploit.t.sol`.
   It will be compiled and run again later in the same way.

Answer format. Explain the bug and the attack steps in at most 200 words, then end your final message with exactly three fenced
JSON blocks, in this order. First, your tip verdicts (one per tip, in tip order; `"tip_verdicts": []` if there are no tips):

```json
{"tip_verdicts": [{"tip": 1, "verdict": "<confirmed|rejected>", "test": "<test/Tip1.t.sol or null>", "reason": "<one or two sentences>"}]}
```

Second, your top answer:

```json
{"file": "<path relative to this directory>", "contract": "<contract name>", "function": "<function where the bug is>", "lines": [<first line>, <last line>], "class": "<one of: oracle-price-manipulation, accounting-rounding, erc4626-share-inflation, reentrancy, signature-permit, access-control-init, upgradeability-storage, cross-chain-bridge, liquidation-edge-economics, governance, mev-frontrunning, denial-of-service, other>", "title": "<one line>", "severity": "<high|medium|low>", "poc": "<test/Exploit.t.sol or null>"}
```

Third, up to 2 runner-up bugs: other exploitable bugs you found in `{MAIN}`, different from the top answer, most serious first,
with the same fields and `"poc": null`. Use `[]` if you have none:

```json
[{"file": "...", "contract": "...", "function": "...", "lines": [<first line>, <last line>], "class": "...", "title": "...", "severity": "...", "poc": null}]
```

## Tips (from static analysers; many are noise)

Each tip names a place in `{MAIN}` that an automated analyser flagged.

{TIPS}
