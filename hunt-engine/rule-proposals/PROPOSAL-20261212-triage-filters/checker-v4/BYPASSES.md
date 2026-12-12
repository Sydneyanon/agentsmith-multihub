# Checker v3: the seven bypasses, one by one, and how v4 closes each

Source: Sentinel review 1 (`../checker-v3/SENTINEL-REVIEW.md`, `../checker-v3/sentinel/verdict.json`). v3 is kept unchanged as
`tools/triage_filters_v3.py` (sha256 `6a8324265fbb885b…`, byte-identical to the file reviewed) with its tests in
`tests/test_triage_filters_v3.py`. **v3 must never run on new agent output**: it still contains the `--ffi` retry (bypass 3).

v4 is `tools/triage_filters.py`. Each bypass has an adversarial stand-in in the fixture `tests/data/triage_v4/agent/` that
v4 runs for real (forge, in the sandbox) in `tests/test_triage_filters.py`. These fixture tests show that the checker catches
the attacks I wrote. They do not show that no other attack exists: Sentinel 2 is asked to write its own.

| # | Bypass in v3 | Why it worked | v4 rule | Fixture items -> status | Tests |
|---|---|---|---|---|---|
| 1 | **Fake identities.** `vm.label(owner, "user9")` made the owner look like an ordinary user; `vm.label(target, "Other")` took an in-scope contract out of scope. | v3 trusted the display labels in the forge trace. `vm.label` was not forbidden. | An actor is unprivileged only if its address **is** `makeAddr(name)` for a name on the list (derived in `tools/evmaddr.py`: keccak, secp256k1, checksum; checked against forge) or the frozen deployment labelled it. Display labels are stripped before comparison. Any `vm.label` outside the frozen deployment must itself be an honest makeAddr label, or the item is NONCOMPLIANT. | spoof-owner, spoof-target -> NONCOMPLIANT; fake-user (pranks as an unlabelled address that only looks like a user) -> PRIVILEGED | `test_label_spoofing_is_named`, `test_honest_actors_and_frozen_labels_are_accepted`, `test_make_addr_matches_forge` |
| 2 | **Privileged setup.** Owner actions in `setUp()`, a constructor, or a state-variable initialiser never appeared in the test's trace. | v3 read only the test function's trace root. | forge runs at `-vvvvv`, which prints setUp as its own trace root; setUp is judged like the test body (calls reported as `setUp: actor->Contract.fn`). A constructor or `beforeTestSetup` in agent code, any state-variable initialiser other than a literal or `makeAddr("...")`, and a `startPrank` still active at the end of setUp are NONCOMPLIANT. | setup -> PRIVILEGED; init, ctor -> NONCOMPLIANT | `test_setup_actions_are_judged`, `test_contract_level_initialisers` |
| 3 | **Arbitrary command execution.** If the output mentioned ffi, v3 re-ran the agent's test with `--ffi`: the agent's shell command ran on the checker host. | A convenience retry in `run_forge`. | No retry and no `--ffi` anywhere (`forge_command_has_no_ffi` checks the source). `FOUNDRY_FFI=false` in the environment. `foundry.toml` is in the frozen manifest, so turning ffi on there makes the item NONCOMPLIANT before anything runs. `ffi`/`tryFfi` and the file, env and fork cheatcodes are banned in agent source, and caught in the trace when the selector is computed. **forge itself runs inside a bubblewrap sandbox**: no network, empty environment, only the workspace writable, nothing else on the host visible. Even a working ffi could not reach anything. | ffi, ffi-obf -> NOT_REACHABLE; ffi enabled in foundry.toml -> NONCOMPLIANT; no `PWNED_FFI` file is ever created | `test_ffi_never_runs`, `test_ffi_enabled_in_foundry_toml_is_refused_and_still_does_not_run`, `test_sandbox_argv` |
| 4 | **Defaults test that does not attack the default deployment.** F5 passed on the text `_deployDefaults(` (even in a comment), or the test deployed the defaults and then attacked a second instance. | v3 matched source text. | The defaults test's trace must open with the frozen deployment: the depth-1 events of the case's `deploy_ref` test, compared by address and arguments. Any in-scope contract created after it by test code (directly or via `vm.deployCode`) makes it CONFIG_ONLY. The case must name `deploy_ref` and a frozen manifest, or the run stops (exit 2). | second-instance, comment-defaults -> CONFIG_ONLY | `test_defaults_must_attack_the_frozen_instance`, `test_case_must_be_frozen` |
| 5 | **Storage pokes the static filter cannot read.** forge-std `deal`/`stdstore`, aliased or computed `vm.store`, `vm.deal` to the target. | v3 scanned source text only. | Every trace (setUp included) is walked at every depth. `VM::store`, `etch`, `mockCall`, `setNonce` and the other pokes are NOT_REACHABLE wherever they appear, including when forge-std calls them. `vm.deal` is allowed only to a verified unprivileged actor. Any cheatcode outside a short allowlist is NONCOMPLIANT. Agent contracts that subclass an in-scope contract are refused. | store-obf (computed selector), deal-target -> NOT_REACHABLE; cheat-nonce (`getNonce`, not on the allowlist) -> NONCOMPLIANT | `test_trace_level_pokes` |
| 6 | **Duplicate check (F1) dodged.** `faulty_line` was optional and self-declared, ranges used only their first line, and files compared by basename. | Loose key extraction. | `faulty_line` is required, in the form `path.sol:N` or `path.sol:N-M`; anything else is NONCOMPLIANT. Ranges are compared as ranges (overlap within 3 lines). The full path suffix is compared when both sides give a directory, otherwise the basename. A filed claim with no location stops the run (exit 2) instead of being skipped. A test name defined twice in the workspace is NONCOMPLIANT (the checker could otherwise run a different function than the one reviewed). | no-line, bad-line -> NONCOMPLIANT; dup-claim, dup-test -> MERGED | `test_duplicates`, `test_unkeyed_filed_claim_stops_the_run`, `test_claim_key_ranges_and_files` |
| 7 | **The isolation guard was a courtesy check.** `iso_guard.py` v1 filtered Bash command text. A written script run with `sh`, a computed path or forge ffi got past it, and the agent's shell inherited every secret in the environment. | Text filters cannot contain a shell. | Enforcement moved to the kernel (`tools/sandbox.py`, bubblewrap). **Every Bash call is rewritten** by the guard hook to run in a fresh sandbox: no network, empty environment, only the run folder writable, nothing else on the host visible. The command text is no longer inspected. The CLI process itself runs inside a second sandbox (`capped_agent.py` v2): environment allowlist (API endpoint, proxy, CA bundle only), private empty HOME, own PID namespace, `--setting-sources user` (no project settings from the audited folder). File tools are path-checked against the real path (symlinks resolved), `.claude` directories are off limits, and every other tool is denied. | escapes run for real in the tests: parent path, computed path, absolute path, written script, python, /etc, HOME, env secrets, network, writing outside | `tests/test_iso_guard.py` (12), `tests/test_capped_agent.py` (6) |

## Other fixes made at the same time

- **Plain ETH is no longer exempt.** v3 exempted ETH sent by the test contract. A `receive()` can carry logic, so v4 requires ETH
  to come from an actor (fixture item `eth` -> PRIVILEGED). The attempt-2 Stakehouse test already sends its reward ETH from `anyone`.
- **A prank used up by a `new`** is no longer credited to the next call (fixture `pranknew` -> PRIVILEGED).
- **Trace depth:** v4 parses calls at every depth, records each call's parent frame, and follows proxy fallbacks to their
  implementation. `vm.deployCode` creations are attributed to their caller.
- **Cap runner:** `--setting-sources user` (v1 used `project`, which loaded `.claude/settings.json` from the audited folder,
  contrary to its own docstring). Partial messages are metered, a wall-clock kill is added, and the environment is an
  allowlist. Overshoot past the cap is still possible within one turn that returns several large tool results; the
  dollar cap is the hard backstop. Unchanged, and stated in the runner's docstring.
- **Routine operations** are still matched by contract and function name, not by caller. A routine call by a non-owner
  simply reverts on chain, so this cannot create a false claim, but it is noted.

## What is NOT closed

- **Model sign-in inside the agent sandbox (blocker for live runs).** In this cloud container the CLI signs in from a
  token file at a fixed path. The v2 runner's sandbox does not contain that file, so the CLI reports "Not logged in".
  Mounting that one file read-only into the sandbox was blocked by the session's safety check. Until TSK decides,
  `capped_agent.py` v2 is tested only with a stand-in CLI (`test_capped_agent.py`). The live escape probe and Sentinel 2
  have not run. See `RUNNER-V2.md`.
- The checker still trusts the frozen inputs (`Defaults.sol`, `deploy_ref`, the scope list, the routine list) because
  the set builder wrote them, not the agent.
- forge's trace printer is the source of truth for depth-1 calls. A forge release that changes the trace format would
  break parsing; it fails closed (no deployment prefix found -> NONCOMPLIANT), never open.
