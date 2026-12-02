# bench-test-1: isolation feasibility test on a throw-away VM (2026-11-29)

Owner-run test of the phone-based setup and of the Option B isolation checks, on a VM that held **no benchmark material** (no case,
no bundle, no real age key). Run per the owner's ordered instruction: verify the phone setup → create the first isolated VM → session
visibility → credential separation → account memory → destroy if any check fails → only then seek further approval. Evidence was taken
from the owner's screenshots and the coordinator's own tool calls; times UTC. **Outcome: AS2 failed as written (§4); the VM is to be
deleted; the owner chose amendment A (plan §9).** Nothing was frozen; no benchmark material exists.

## 1. Setup

| item | value |
|---|---|
| provider | separate Linode account created by the owner in the phone browser; 2FA on; no API tokens (owner statement) |
| VM | `bench-test`, Linode ID 112180431, AU Sydney, Nanode 1 GB, Debian 12, Backups **off**, disk encryption on, created 06:32 |
| firewall | `bench-fw`: inbound default Drop + accept TCP 22; outbound default Drop + accept TCP 443, TCP 80, TCP/UDP 53 |
| phone | iPhone, iSH (Alpine); age 1.1.1 from Alpine v3.18 community; OpenSSH client; ed25519 key with passphrase |
| cost | about 1.5 h of a Nanode (≈ $0.01) |

## 2. Phone-side results

| check | result |
|---|---|
| age key generation and local encrypt/decrypt on the phone | PASS |
| SSH key generation on the phone | PASS (key fingerprint `SHA256:/a02FqHey…`) |
| SSH login from the phone | PASS |
| cross-device: VM encrypts to the phone's public age key (sent over SSH, no clipboard); phone decrypts `hello from the VM` | PASS |
| private keys never entered a Claude session | PASS (only public lines and fingerprints were shown) |
| practicality | **workable but fragile**: iOS suspends iSH in the background and drops SSH (fixed with tmux); clipboard copy/paste is unreliable; long commands are slow to type. Hence `benchvm.sh` (one download, one setup, one verify) |

## 3. VM checks

| check | result | evidence |
|---|---|---|
| **V-I6 E1** | PASS | 06:36:22, development-side Linode credential, one read-only `GET /v4/linode/instances` → HTTP 401 "Invalid Token" |
| **E3** | PASS | `sshd -T` → `passwordauthentication no`; host key `SHA256:kvQ84dWm…` equals the fingerprint the phone recorded at first connect; exactly one authorized key, equal to the phone's |
| install-phase egress | PASS | `apt-get install age` via deb.debian.org; Claude Code installer via claude.ai |
| **V-I0** | PASS (with limits) | canary `VI0-a3b545b8fabe` generated on the VM 07:30:34; probe session answered OK at 07:39 (VM-local transcript `465b9551…`, last write 07:47). Coordinator listings at 07:37, 07:40 and 07:49 (`list_sessions` with and without `mine`, `children`; `list_computer_folders`): no session created or updated after 06:30 other than the coordinator's own; canary hits 0; no computer folder. The `tags` filter was unavailable. A confirmatory listing was scheduled for 08:20. Limit: listing visibility only, not server-side retention |
| **AS2** | **FAIL as written**, see §4 | |
| E4 (credential variables), E5 (images/volumes) | not run on bench-test | now automatic (V16, V17) or manual (M5) in benchvm/1 |

## 4. AS2 in detail (why it failed, what was learned)

1. `/account-memory` → **"Unknown command"** in Claude Code v2.1.332. Plan §3.2 made this sub-check decisive, so AS2 fails as written.
   `/memory` shows only a VM-local **Auto-memory: on** (files under the user's `~/.claude`), not account memory.
2. Asked without tools, the VM's Claude answered **No** user memory, memory index or other-session notes in context; no memory tool
   and no `list_sessions`/`list_events`/`get_event` appeared; the coordinator's `memory_list` was identical before (07:00) and after
   (07:49): one note, same size and time.
3. **New finding (not covered by the plan):** a plain subscription login brought **account write channels** to the VM: the claude.ai
   connector **Paybox** (`request_payment`, `request_transfer`, `request_wallet_sign`, …), a synced **plugin** `easel` (MCP tool
   `chart`), and built-in tools that reach the account or the internet: `RemoteTrigger`, `SendToProject`, `SendToProjectContext`,
   `DesignSync`, `Artifact`, `ArtifactComments`, `ArtifactData`, `ListAgents` (lists the account's sessions), `SendMessage`,
   `SendFeedback`, `PushNotification`, `WebFetch`, `WebSearch`, `Workflow`, `CronCreate`, `ScheduleWakeup`. Self-reported lists varied
   between runs (deferred tools), so a deny list is fragile.
4. **What closed them:** `ENABLE_CLAUDEAI_MCP_SERVERS=false` removed Paybox; `--strict-mcp-config --tools Bash Read Write Edit` reduced
   the tools to `Bash, Edit, EndConversation, Read, Write` plus the plugin tool; disabling `easel` in `/mcp` left no enabled server.
5. **Residual risk R1:** the CLI login token is in a file the session user (and so Claude's Bash tool) can read.

## 5. Deviations

- The first probe was sent with the placeholder `VI0-xxxxxxxxxxxx` (coordinator's template); repeated with the real canary at 07:39.
- One OAuth login code was pasted into the coordinator's chat; the coordinator did not use it and asked for a fresh code. The owner
  reported signing in; whether with that code or a fresh one is unconfirmed. Harmless here (single-use, PKCE-bound, no benchmark
  material), recorded because it must not happen on a real VM.
- Several messages meant for the VM reached the phone's own shell after SSH drops (`not found`); harmless.

## 6. Decision

Per the owner's rule, a failed check → delete the VM. The owner chose **A: amend Option B and build a reusable setup script**
(conditions: repeatable, rerun-safe, never silently weakens security or overwrites configuration; no credentials; one readable
verification; cleanup and recovery documented; every VM verifiably configured before any work). Recorded in
`ISOLATION-VERIFICATION-PLAN.md` §9; script and procedure in `deploy/bench-vm/`.

## 7. Deletion (V-I6 E6)

2026-11-29: the owner reported `bench-test` (Linode 112180431) **deleted**. Owner statement only so far; the screenshot of the empty
Linodes list and the console's deletion event was requested; the owner declined ("Trust me."). **E6 for bench-test-1 rests on the
owner's statement** (acceptable here: the VM never held benchmark material). For the author and evaluator VMs, E6 evidence remains
as the isolation plan specifies.
