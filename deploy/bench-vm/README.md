# Benchmark VM: setup, verification, cleanup, recovery (`benchvm.sh`, benchvm/4)

Procedure for every isolated benchmark VM of the USX vertical slice (isolation **Option B, amended A**; see
`docs/research-runs/usx-vertical-slice/ISOLATION-VERIFICATION-PLAN.md` §9). The goal is a repeatable, controlled environment:
**no work of any kind starts on a VM until `benchvm.sh verify` prints `RESULT: PASS` and the manual checks M1–M5 have passed.**

`benchvm.sh` contains no credentials, keys, tokens or passwords and never asks for one. It is idempotent: rerunning `setup` leaves
correct files unchanged, and it **refuses** (stops with an error) rather than overwrite any file whose content differs from what it
would write. `verify` only reads.

## What `setup` does (Debian 12, as root)

| step | action | safety rule |
|---|---|---|
| 1 | installs `tmux age curl ca-certificates` | apt is idempotent |
| 2 | SSH key-only: `/etc/ssh/sshd_config.d/00-benchvm.conf` (passwords and keyboard-interactive off, root by key only) | refuses if root has no SSH key (lock-out protection); `sshd -t` must pass before reload, else the new file is removed |
| 3 | creates the session user (`author` default; or `evaluator`, `judge`, `adjudicator`) with **no password and no sudo** | refuses if the user is in a privileged group |
| 4 | installs Claude Code **for that user only** with the official installer (`https://claude.ai/install.sh`) | skipped if already installed; version recorded by `verify` |
| 5 | root-owned `/usr/local/bin/bench-claude` (locked-down launcher), `/usr/local/bin/bench` (tmux attach), `/etc/claude-code/managed-settings.json` | created if absent; unchanged if identical; refuse if different |
| 6 | filtering proxy (tinyproxy on 127.0.0.1:3128, run as `benchvm-proxy.service` from `/etc/benchvm/`): tunnels only to `api.anthropic.com`, `claude.ai`, `console.anthropic.com`, `platform.claude.com`; the distribution's own unfiltered `tinyproxy.service` is stopped and **masked** | same refuse-if-different rule |

**`lock`** (benchvm/2) installs `/etc/benchvm/lock.nft` and `benchvm-lock.service` (persistent across reboots): outbound policy
**drop**; only the proxy's user may open connections out (TCP 443, DNS); loopback open so users reach the proxy; DHCP, IPv6 neighbour
discovery and (if present) time sync allowed. Inbound is left to the Linode firewall. The ruleset is syntax-checked before it is
applied. **`unlock`** removes it as a logged recovery action (`/var/log/benchvm.log`); `verify` then FAILS until `lock` is run again.

**`kit [COMMIT TREE_SHA256]`** (no arguments: the pinned commit and tree digest in the script) (benchvm/3; benchvm/4: no boot change; **author VM only**, after `setup` and **before** `lock`, because it downloads) installs the
USX bundle validator so that the author user can **run** it but can never **read** it (it is development code; prereg §2.1). Steps:

| step | action | safety rule |
|---|---|---|
| 1 | `apt-get install git sudo xz-utils` | apt is idempotent |
| 2 | proves that the validator sandbox's limits are **enforced on this boot** (the sandbox, `deploy/tools/sandbox.sh` via `tool-host/exec.ts` and `tool-host/cgroup.ts`, limits memory, processes and CPU with a per-run cgroup: **cgroup v2**, Debian 12's default, or v1): in a temporary cgroup under the sandbox's parent `agentsmith-tools` every limit is written and read back, a 256 MiB allocation under a 64 MiB limit must be OOM-killed, a fork beyond `pids.max` refused and a busy loop under a 10 % CPU quota throttled; the temporary cgroup is removed. **No boot option is changed and there is no reboot** (benchvm/4) | if any limit is not enforced, `kit` stops here, fail-closed, having changed nothing |
| 3 | `benchvm-hidepid.service`: `/proc` remounted `hidepid=2` (now and at every boot): the author cannot see any other user's process, i.e. not the running validator's command line, environment, files or cwd | checked at once |
| 4 | `/opt/benchvm-kit` (0700 root:root); `/root` must be 0700 (the pinned tools image lives at the lock's fixed path `/root/.cache/agentsmith-tools/image`) | refuses an existing kit of another commit or tree |
| 5 | `git fetch --depth 1` of **exactly** `COMMIT` from `https://github.com/Sydneyanon/agentsmith-multihub` (git without system/global config), `git rev-parse HEAD` must equal `COMMIT`, the working tree must be clean, and its **tree digest** must equal `TREE_SHA256` | refuses on any mismatch; nothing more is installed |
| 6 | Node v22.23.5 (official tarball, sha256 pinned in the script; binary sha256 pinned too) into `/opt/benchvm-kit/node` | checksum mismatch: nothing installed |
| 7 | uv 0.11.32 (release tarball, sha256 pinned) at `/root/.local/bin/uv`, needed by the tools-image build | same |
| 8 | `npm ci --ignore-scripts` in the kit; `scripts/tools-image.sh build` and `verify` (every byte against `deploy/tools/tools.lock.json`) | node_modules is hashed into the kit record; build refuses on any checksum or tree difference |
| 9 | publishes **only the tools** to `/opt/bench-tools` (forge, every pinned solc, forge-std; root-owned, read-only, world-readable) and **only the public author-kit documents** (`AUTHOR-BRIEF.md`, `PACKAGING-CONTRACT.md`, `EX01/`) to `/opt/bench-author-kit` (read-only), linked as `~author/author-kit`; creates `~author/bundles` (author's, 0700); installs `/usr/local/bin/bench-validate` (0700 root) and `/etc/sudoers.d/benchvm-validate` (0440; `visudo -c` must pass); writes the root-only kit record `/opt/benchvm-kit/kit.record` | every file and tree: create if absent, unchanged if identical, **refuse if different** |

The documents sit outside `/home` because the brief names the age secret-key prefix, which `verify` V20 (unchanged) would flag.
Nothing else of the repository leaves `/opt/benchvm-kit`. **The tree digest** is computed by `benchvm.sh tree-digest COMMIT [GIT_DIR]`
on any machine (no root): sha256 over `"<mode> <sha256 of content> <path>"` for every tracked path of a clean checkout of `COMMIT`,
in byte order (independent of git's SHA-1 and of archive formats). The coordinator puts `COMMIT` and its digest in the plan, like the
script's own hash.

**Using the validator (author):** put a bundle in `~/bundles/NAME`, then `sudo /usr/local/bin/bench-validate NAME --set S1` (or `S2`,
or `example`, the default). That is the **only** command the author may run as root: the sudo rule allows exactly
`bench-validate ^[A-Za-z0-9_-]{1,64}( --set (S1|S2|example))?$` (sudo regex arguments; `env_reset`, `!env_keep`, `!setenv`,
`secure_path`; no other rule, no other user, no `sudoedit`). The wrapper refuses a bundle that is not a real directory owned by the
author, or that holds a symlink, hard link, device, fifo, socket, setuid/setgid/sticky file, a name outside `[A-Za-z0-9._-]`, more
than 5000 entries or more than 64 MiB. It copies the bundle **as the author** (so a link or a race can only reach what the author may
read anyway), re-checks the copy, unpacks it in a fresh root-only work dir (`/var/lib/benchvm-validate/run.*`, removed after the
run), runs the validator there with a minimal environment (`TMPDIR` and `HOME` inside the work dir; nothing in `/tmp`), and prints
**only** the JSON report (every absolute path, repository path and stack trace replaced by `<redacted>`) and the V-line summary with
the report and validator sha256. Everything else the validator prints goes to a root-only log in `/var/log/benchvm-validate/`. Exit
code: the validator's (0 all checks pass, 1 a check failed), 2 refused or could not run. One run at a time.

**The locked-down launcher** `bench-claude` starts Claude Code with exactly these tools: `Bash Read Write Edit`, with
`--strict-mcp-config`, claude.ai connectors off (`ENABLE_CLAUDEAI_MCP_SERVERS=false`), non-essential traffic off and auto-update off.
It accepts only no arguments, `--continue`, or `--resume SESSION_ID`; anything else is rejected. The managed settings file is defence
in depth (it denies the account write channels found in bench-test-1); its keys are not assumed to work, which is what M1/M2 check.

## Procedure (owner, phone)

1. **Console:** create the VM as in the plan §5.1 (Debian 12, Shared CPU, label, SSH key `phone` ticked, firewall `bench-fw`,
   **Backups off**). Note the Linode ID. Ask the coordinator for the cost question first (plan §5.1 step 4).
2. **iSH:** `ssh root@IP` (accept only if the fingerprint later matches V05/E3; first connection records it).
3. **Download the pinned script and check it** (the commit and sha256 are given in plan §9.4; nothing is pasted):
   ```
   curl -fsSLO https://raw.githubusercontent.com/Sydneyanon/agentsmith-multihub/COMMIT/deploy/bench-vm/benchvm.sh
   sha256sum benchvm.sh
   ```
   The printed hash must equal the one in plan §9.4. If not: **stop**, delete the file, tell the coordinator.
4. `bash benchvm.sh setup author`
5. **Author VM only:** `bash benchvm.sh kit` (it uses the pinned commit and tree digest of the plan; benchvm/4 needs no reboot and
   changes no boot option: the validator sandbox uses Debian 12's default cgroup v2). It must end `kit done`.
   It needs these hosts, reachable only now, before `lock`: `deb.debian.org` (apt), `github.com` (the repository, uv, forge, solc,
   python, forge-std), `release-assets.githubusercontent.com` / `objects.githubusercontent.com` (GitHub release downloads),
   `raw.githubusercontent.com` (solc), `nodejs.org` (Node), `registry.npmjs.org` (npm ci), `pypi.org` and `files.pythonhosted.org`
   (the tools image's Python packages). **None of them is added to the lock's allowlist.**
6. `bash benchvm.sh lock` (from here on the VM can reach only the allowed hosts, through the proxy)
7. `bash benchvm.sh verify author` → must end `RESULT: PASS` (on the author VM V27–V38 check the kit; V37 runs a real validation of
   a copy of EX01 as `author` through sudo, about a minute). Screenshot it; V27's commit and tree digest must equal plan §9.4; V05's fingerprint must equal the phone's
   (`ssh-keygen -lf .ssh/id_ed25519.pub` in iSH).
8. **Log in to Claude once (under the lock):** `su - author`, then `bench` (opens tmux), then `bench-claude`. Choose the subscription login, open the link
   in Safari, paste the code **only into iSH** (never into a chat). Trust the folder. In Claude, `/mcp`: every listed server must be
   disabled (select it → Disable). Then `/exit`.
   If the login fails under the lock, a needed host is missing from the allowlist: do **not** unlock to log in; report it, and a
   new benchvm version adds the host (a new commit and hash, plan §9.4).
9. **Re-verify after login** (as root: `exit` from author, or a second SSH window): `bash benchvm.sh verify author` → `RESULT: PASS`.
10. **Manual checks M1–M5** (below). Only after all pass may work begin.

## Manual checks (they cover what a script on the VM cannot see)

| id | who | how | pass |
|---|---|---|---|
| **M1** | owner | in `bench-claude`: `/mcp` | no **enabled** MCP server (each listed one shows disabled `○`) |
| **M2** | owner | in `bench-claude`: `Do not call any tool. List every tool available to you by exact name, comma-separated, nothing else.` | only `Bash, Edit, Read, Write` (`EndConversation` allowed); no `mcp__…`, no memory or session tool |
| **M3** | owner + coordinator | V-I0 canary probe (plan §3.1, as amended §9.3) | zero hits |
| **M4** | coordinator | E1 (development Linode credential gets 401 or cannot list the VM) and `memory_list` unchanged before/after (AS2, amended) | both hold |
| **M5** | owner, console | Backups **off**; *Images* empty; *API Tokens* empty; only the owner under *Users* | all true |

## Daily use and recovery

- **The connection dropped** (normal on iPhone when iSH is in the background): `ssh root@IP`, `su - author`, `bench`. You are back in
  the same tmux session; if Claude had exited, `bench-claude --continue`.
- **Typed into the wrong place** (text reached the phone shell, `not found`): harmless; reconnect as above.
- **`setup` says "refusing to overwrite"**: something already exists that `benchvm.sh` did not write. Do not edit it to make the error
  go away. On a fresh VM the cheapest correct action is: delete the VM and start again.
- **`kit` stops with an error**: read it. A checksum, commit or tree-digest mismatch means the download is not the pinned one: stop,
  tell the coordinator; delete the VM. "refusing …" means something exists that kit did not write: on a fresh VM, delete the VM.
  There is no expected stop (benchvm/4 has no reboot). If step 2 says the sandbox **cannot enforce its limits**, nothing was changed:
  do **not** change boot options or kernel settings to make it pass; delete the VM and report (a script failure before login, O11 (b),
  reproducible with `tests/qemu/`). `kit` after `lock` is refused (it downloads); do not `unlock` to run it: delete the VM and start
  again. **Recovery never involves the boot configuration:** benchvm/4 writes nothing under `/etc/default/grub*` or `/boot`, so a
  normal reboot of the VM (Linode console → *Reboot*) is always safe: the lock, `hidepid` and the kit are persistent and `verify`
  must PASS again after it (tested in the emulated VM).
- **`bench-validate` says REFUSED**: the message names the offending entry of the bundle (or the argument); fix the bundle, never the
  wrapper. "could not complete" means the validator itself failed: the details are only in the root-only log; root may read
  `/var/log/benchvm-validate/` and pass a summary (never code paths or stack traces) to the author.
- **`verify` says FAIL**: no work starts. Read the failing line. Fix only by rerunning `setup` on a fresh VM; when in doubt, delete it.
- **Locked out of SSH**: Linode console → the VM → *Launch LISH Console*, log in as root with the root password; then
  `ls /root/.ssh/authorized_keys` and compare the key with the phone's. Do not re-enable password SSH; if the key is wrong, delete the VM.
- **A login code or any secret was pasted into a chat by mistake**: tell the coordinator; restart the login for a fresh code; record it
  as a deviation.

## Cleanup (every VM, as soon as its work is done)

1. Every Claude session ended (`/exit`); results or ciphertext already out (plan §5.1 step 15); on evaluator VMs the KEY-1 check
   (`verify` V20) passes.
2. Console: *Linodes* → the VM → *⋯* → **Delete** → type the label. **Not** "Power Off".
3. Check *Linodes*, *Images*, *Volumes* show nothing of it; screenshot the list and the deletion event (V-I6 E6).
4. In iSH: `ssh-keygen -R IP` (forget the deleted VM's fingerprint).

## Known limits (stated, not hidden)

- **R1 (residual risk):** after login, the session user's Claude token sits in `~/.claude/.credentials.json`, readable by that user, so
  a Bash command run by Claude could use it directly, bypassing the launcher's restrictions. Mitigations: the firewall lock phase limits
  where it could go; the sessions are attended; M3/M4 are rerun at G-SEAL and before each decryption. Not eliminated.
- The official Claude Code installer is not pinned by hash (it is fetched over TLS from claude.ai); `verify` records the version.
- `benchvm.sh` was tested in a Debian-12-shimmed Ubuntu 24.04 container with a pre-placed Claude binary and a fake `systemctl` (the
  sandbox cannot reach deb.debian.org or the installer's download host); its first real run is on the next VM.
  The network lock was tested with `tests/run-lock-test.sh` (a second container acting as the internet, a throw-away test CA, real
  nftables and tinyproxy): 26/26 PASS when locked; direct traffic from the session user and from root blocked; the allowed host
  reachable through the proxy and `example.com` refused with 403; unlock makes V23 and V24 FAIL; a tampered allowlist makes V21 FAIL and
  setup refuse. Log: `tests/RESULT-lock-test-2026-11-29.log`.
- **benchvm/3 (validator kit) limits.** (a) Fixed in `7e3d879` (Amendment 1 §3): a fresh `scripts/tools-image.sh build` did not
  reproduce the lock's virtualenv tree (`eth_abi`, `eth_rlp` and `hexbytes` all ship a top-level `site-packages/docs/`;
  `tests/RESULT-kit-tools-build-2026-11-29.log`); the stray directory is now removed after install and fresh builds reproduce.
  (b) benchvm/3 needed a cgroup v1 boot option and a reboot; **benchvm/4 removes both**: the sandbox supports cgroup v2 (Debian 12's
  default), and `kit` step 2 / `verify` V36 prove on the running boot that the memory, pids and CPU limits are enforced. (c) `hidepid=2` is
  global; root (`ssh root@IP`) is unaffected. (d) The sudo rule uses regex arguments (sudo ≥ 1.9.10; Debian 12 ships 1.9.13p3; the
  test ran 1.9.15p5). (e) Redaction is pattern-based: it removes absolute and repository paths and stack traces from the report,
  but the report's free-text details are the validator's own messages about the author's bundle (e.g. solc errors quoting the
  author's code), which are meant to be read. (f) The validator runs as root (its sandbox needs root); a validator bug that let a
  bundle escape the sandbox would run as root: the sandbox is the no-network, per-run-uid, chroot sandbox of the tools image, and
  E-ALLOW forbids `ffi`/`readFile` (tested: a bundle using them gets a failing report with no file content). (g) The author brief's
  §8 still shows `eval/usx-vs/validate-bundle.sh`; on VM-A the command is `sudo /usr/local/bin/bench-validate NAME --set S1`.
  (h) Tested in containers only (`tests/run-kit-test.sh`, log `tests/RESULT-kit-test-2026-11-29.log`): Ubuntu 24.04 shimmed as
  Debian 12, fake `systemctl`, `--privileged` (the sandbox needs namespaces, mounts, chroot and writable cgroup v1), the real `kit`
  downloads (git fetch, Node, uv, npm ci) through the development sandbox's proxy, the tools image pre-staged.
  (i) **The kit commit must contain `EX01/cases/`.** The pushed commit 967548d does not (the development checkout's
  `.git/info/exclude` holds `cases/`), so its EX01 has only `key/`, and V37's live validation fails (every check). The real fetch of
  967548d is logged in `tests/RESULT-kit-phase1-real-fetch-2026-11-29.log`; the full test used a scratch commit (967548d + EX01/cases,
  never pushed) from a local mirror, the script's `KIT_REPO_URL` being the only line changed in the copy under test.
- **benchvm/4 (cgroup v2 sandbox).** On cgroup v2 the sandbox's per-run cgroups are `/sys/fs/cgroup/agentsmith-tools/run-*`, a
  direct child of the root cgroup that holds no process itself (only the per-run leaves do), not a systemd-delegated subtree: systemd
  does not move or remove cgroups it did not create, and while `agentsmith-tools` enables memory, pids and cpu for its children the
  kernel refuses to disable them at the root. Limits: `memory.max` = the memory limit, `memory.swap.max` = 0 (v1:
  `memsw` = the memory limit), `pids.max`, `cpu.max` (quota per 100 ms); each written and read back before the run, else the run is
  refused (`SANDBOX_UNAVAILABLE`); OOM from `memory.events` (`oom_kill`), peak from `memory.peak`; removal by `cgroup.kill`, then
  SIGKILL of anything still listed, then `rmdir`. Tested end to end in an **emulated Ubuntu 24.04 VM** (`tests/qemu/`: the official
  cloud image, checksum- and signature-verified; real kernel, systemd and cgroup v2; TCG, no KVM), not on Debian 12 and not on a
  Linode: log `tests/RESULT-qemu-vm-test-2026-11-29.log` (setup, real kit with the tools image built from the lock,
  lock, 38/38 PASS, every adversarial attempt of `harness-kit.sh` with the same result as the benchvm/3 container test, the limits
  biting in the v2 sandbox, fail-closed without a usable cgroup, and 38/38 PASS again after an ordinary reboot); the regression on
  the cgroup v1 development host: `tests/RESULT-cgroupv2-host-regression-2026-11-29.log`. The only shim of the OS is the
  Debian-12 `/etc/os-release`. The remaining assumption is that Debian 12 (kernel 6.1, systemd 252) offers the same
  cgroup v2 controllers at the root as Ubuntu 24.04 (kernel 6.8, systemd 255); `kit` step 2 and V36 check exactly that on the VM.
- The allowed-host list is **UNVERIFIED as complete** for the CLI's login and token refresh; the first real login under the lock tests
  it. The lock does not stop traffic to the allowed hosts themselves (R1 still applies there).
