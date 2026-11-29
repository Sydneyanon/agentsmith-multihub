# Benchmark VM: setup, verification, cleanup, recovery (`benchvm.sh`, benchvm/1)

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
5. `bash benchvm.sh verify author` → must end `RESULT: PASS`. Screenshot it. V05's fingerprint must equal the phone's
   (`ssh-keygen -lf .ssh/id_ed25519.pub` in iSH).
6. **Log in to Claude once:** `su - author`, then `bench` (opens tmux), then `bench-claude`. Choose the subscription login, open the link
   in Safari, paste the code **only into iSH** (never into a chat). Trust the folder. In Claude, `/mcp`: every listed server must be
   disabled (select it → Disable). Then `/exit`.
7. **Re-verify after login** (as root: `exit` from author, or a second SSH window): `bash benchvm.sh verify author` → `RESULT: PASS`.
8. **Manual checks M1–M5** (below). Only after all pass may work begin.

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
  sandbox cannot reach deb.debian.org or the installer's download host); its first real run is on the next VM. See
  `docs/research-runs/usx-vertical-slice/BENCH-TEST-1-RESULTS.md`.
- Host-level egress filtering (the lock-phase host allowlist) is **not** in benchvm/1; it remains the S0 attestation kit item.
