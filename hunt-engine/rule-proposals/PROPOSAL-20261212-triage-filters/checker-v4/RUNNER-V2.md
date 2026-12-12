# Agent runner v2: real isolation, and what is still open

## Design (tools/sandbox.py, tools/iso_guard.py v2, tools/capped_agent.py v2)

Two walls, both enforced by the kernel through bubblewrap 0.9 (installed in the container with apt), not by text filters.

1. **The CLI process** (`sandbox.agent_argv`) sees only:
   - the run folder (read-write) and the guard-log folder;
   - read-only: /usr, the forge toolchain and compilers, the CLI binary, the CA bundle, and the DNS / passwd files;
   - a private empty HOME and its own PID namespace.

   Its environment is an allowlist: model API endpoint, proxy, CA bundle and a few switches. None of the container's
   tokens or keys reach it (v1 passed the whole environment). Settings load only from the empty private HOME
   (`--setting-sources user`) plus the guard hook.
2. **Every Bash call.** The PreToolUse hook does not judge the command text. It rewrites the command to run in a fresh
   `sandbox.exec_argv`:
   - only the run folder exists (writable), plus /usr and the toolchain read-only;
   - no network, an empty environment and a private /tmp.

   A written script, a computed path, python and forge ffi all run inside these walls.
3. **File tools** (Read / Glob / Grep / Write / Edit run inside the CLI process) are checked on the real path (symlinks
   resolved): they must be inside the run folder and not in a `.claude` directory. Every other tool is denied.

The cap logic is unchanged in kind: a running token count, a kill at cap minus margin, a dollar backstop, and now a
wall-clock kill too.

## Verified

- `tests/test_iso_guard.py` (12 tests) runs the rewritten commands for real. Each of these fails inside the sandbox:
  - reading a file next to the folder (directly, by a computed path, by an absolute path, by a written script, by python);
  - reading /etc/passwd or HOME;
  - seeing a secret in the environment;
  - opening a network connection;
  - writing outside.

  Ordinary work in the folder, and forge, run.
- `tests/test_capped_agent.py` (6 tests) uses a stand-in CLI inside the real outer sandbox. It checks:
  - the stand-in sees no secrets, nothing outside the folder, and an empty HOME;
  - the run is killed at the cap and at the wall-clock limit;
  - the command carries `--setting-sources user`.
- Nesting works: the v4 checker and its tests run inside the Bash sandbox (31/31 pass), so a reviewer can run the
  checker itself.

## Not verified: a live run (blocked)

In this cloud container the `claude` CLI signs in from a token file at a fixed path under /home/claude. The CLI wall
does not contain it, so a live run inside the v2 runner ends at once with "Not logged in" (tried with Haiku; 0 tokens
used). Mounting that single file read-only into the CLI wall was refused by the session's safety check, and I have not
worked around it.

Consequences:
- The live escape probe (a capped Haiku run trying each escape, to prove the CLI honours the hook's rewritten command)
  has not run.
- Sentinel 2 cannot run under the v2 runner until TSK decides.

Options for TSK:
1. **Allow the read-only mount of that one token file into the CLI wall** (recommended). The agent's own tools still
   cannot reach it: the file tools are limited to the run folder, and Bash runs in the inner sandbox where the file
   does not exist. The v1 runner, used for attempt 2 and Sentinel 1, gave the CLI the whole filesystem and every
   secret, so this is strictly narrower.
2. Run the CLI outside the CLI wall, as v1 did, but keep the environment allowlist and the Bash rewrite. Weaker: the
   agent's file tools are then limited only by the hook's path check.
3. Do not run live agents in this container.
