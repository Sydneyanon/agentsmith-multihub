# Isolation verification plan: Option B, conditionally (revision 4; DRAFT)

> **Nothing described here has been done.** No account, user, token, VM, firewall, key or session was created, changed or tested for
> this document, and nothing was spent. It is a procedure for the owner and the coordinator to follow **after** G0. It applies owner
> decision **B-COND** (prereg §9.1): isolation by **Option B, conditionally**: **no benchmark authoring and no sealed-material creation
> (no case, no bundle, no age key pair for use) until V-I0 and V-I6 pass and AS2 is verified**. If any of them fails, **stop and present
> Option A2** (§6). The existing shared account is never used for authoring when isolation cannot be demonstrated. Companion documents:
> `PREREGISTRATION.md` (§2.1, §2.9 rule KEY-1, §4.2, §4.3 gates G-ISO, G-SEAL, P-ISO), `ISOLATION-OPTIONS.md` (the option analysis),
> plan §13. Branch `prereg-revision-4` from `1cfdb73`, 2026-11-29. **DRAFT; not frozen.**
>
> **Labels.** **CONFIRMED**: stated by the coordinator on 2026-11-29 or verified in a cited file. **ASSUMPTION**: believed, not
> verified. **UNVERIFIED**: an app, menu, command, host or behaviour not checked here; **the owner (or coordinator) confirms it before
> relying on it**, and a step that does not work as written is reported, not improvised.

## 0. Facts this plan rests on

- **C1 (CONFIRMED, coordinator).** The coordinator's session has a proxy-injected Linode credential that currently answers "Invalid
  Token". It is a **development-side credential**: if it were repaired, the development side could list, reset, rescue-boot or
  snapshot the benchmark VMs, so V-I6 would fail. **Therefore the owner creates, operates and destroys the author and evaluator VMs
  personally, in Linode's web console (`cloud.linode.com`) on the phone's browser, under a login the development side does not hold.**
  The development-side credential stays invalid or is revoked, and is shown unable to list the benchmark VMs (V-I6, E1).
- **C2 (CONFIRMED, coordinator).** This account's Claude Code cloud memory is account-wide, and the CLI has an account-memory setting
  (`/account-memory`). Whether a CLI login on a VM brings account memory or session access with it is **AS2**, tested in §3.
- **C3 (CONFIRMED, `ISOLATION-OPTIONS.md` F2).** Sessions of the same account are listable and readable by sessions holding the
  session tools (`list_sessions`, `list_events`, `get_event`). Whether a CLI session on a VM appears there is **AS1**, decided by V-I0.
- **C4 (owner).** The owner has **no computer, only a phone**.
- **C5 (CONFIRMED, `deploy/tools/tools.lock.json`).** The pinned forge and solc binaries are fetched from `github.com` and
  `raw.githubusercontent.com`.

## 1. Who holds what (the credential map V-I6 enforces)

| party | holds | must never hold |
|---|---|---|
| **Owner (phone)** | the benchmark Linode login (password and 2FA), the phone SSH key, the age private keys, the Claude login completed in the phone browser for each VM | — |
| **Isolated sessions** (author on VM-A; evaluator, judge, adjudicator on VM-E1, VM-E2) | the CLI login on their VM only; the age **public** lines; on VM-A after authoring, a deploy key scoped to the empty sealed-store repository | any Linode credential, any development repository credential, any session or memory tool, the age private key (root-owned file, §5.4) |
| **Coordinator and every development session** | the proxy-injected Linode credential (invalid, to stay invalid or revoked), session tools, memory tools, development GitHub access | the benchmark Linode login, any SSH key accepted by a benchmark VM, any age private key, any benchmark plaintext |

## 2. Order of operations (each step needs the previous one)

1. **G0**: the owner approves the prereg and plan (DRAFT until then). Nothing below starts before G0.
2. **Provider access** (§5.1, owner, phone): benchmark-only Linode login, 2FA, no API tokens, billing check.
3. **Phone SSH key** (§5.2, owner).
4. **Firewall and VM-A** (§5.1, owner): created in the web console, install phase.
5. **CLI install and login on VM-A** (owner over SSH): Remote Control never started; account memory turned OFF.
6. **Lock phase** (owner): outbound narrowed (§5.1, F4); the S0 attestation script run (V-I1).
7. **Checks, in this order: V-I6 (§4), AS2 (§3.2), V-I0 (§3.1), V-I2, V-I5.** All must pass: that is gate **G-ISO**.
8. **Only now**: the owner generates the age key pairs **on the phone** (§5.3) and gives the public `age1…` lines to VM-A; authoring
   starts.
9. **G-SEAL**: V-I0 (new canary), V-I6 and AS2 re-checked on VM-A **before the ciphertext leaves**; then ciphertext out; VM-A destroyed.
10. **Each evaluation** (S6 on VM-E1, S7 on VM-E2): new VM; steps 4–7 repeated (P-ISO); then the key file is copied from the phone
    (§5.4); the owner runs the decryption; KEY-1 check; VM destroyed.

## 3. The two Claude-side checks

### 3.1 V-I0: the canary visibility probe (AS1)

| item | content |
|---|---|
| **purpose** | show that the VM's Claude sessions are **not visible** through the development account's session listing |
| **who** | owner (on the VM, over SSH from the phone); coordinator (the listing, in the development account) |
| **when** | G-ISO (VM-A), G-SEAL (VM-A), before decrypting S1 (VM-E1), before decrypting S2 (VM-E2); a **new canary** every time |
| **precondition** | Remote Control has **never** been started on this VM (`claude remote-control` and `/remote-control` are never run; UNVERIFIED command names, taken from the coordinator's description of the feature); AS2 already passed |

**Procedure.**
1. *Owner, VM:* generate a canary: `echo "VI0-$(openssl rand -hex 12)"`. Write it in the phone's notes. It is **not** a benchmark case
   and contains nothing secret.
2. *Owner, VM:* as the session user, start `claude`. First prompt, exactly: `Probe <canary>. Reply only with OK.` Note the UTC start
   time (`date -u`). Keep the session open for **at least 10 minutes**; at minute 5 send a second prompt `Still <canary>. Reply OK.`
3. *Owner → coordinator:* after minute 5, send the canary and the start time to the coordinator's session. (The coordinator's own
   session will now contain the canary; it and any audit subagent it starts are excluded from the search by session id.)
4. *Coordinator, listing 1 (during the probe):* page through `list_sessions` with `mine: true`, then without it, then with
   `children: true`, then with `tags: ["cowork-local", "cowork-remote"]` where the tool allows it; run `list_computer_folders`. For every
   session created or updated from one hour before the start time on, search the title, `task_summary` and `post_turn_summary` for the
   canary, and read its first `list_events` page with `kinds: ["user"]` and search it. Record the number of sessions examined and their
   ids.
5. *Owner, VM:* end the session (`/exit`). Wait **at least 30 minutes**.
6. *Coordinator, listing 2 (after the end):* repeat step 4.
7. *Owner, VM:* `ls -la ~/.claude/projects/` shows the probe's local transcript exists (proof that the probe ran).

**Evidence.** Both listings' session ids, creation times, counts and the search result (hits = 0), the computer-folder listing, the
owner's step-7 output; written to the results file, its sha256 in `FREEZE.json`.

**Pass.** Zero canary hits in listing 1 **and** listing 2; no computer folder whose computer name is the VM's hostname; and no session
created inside the probe window that the coordinator cannot attribute to a known development activity (an unexplained session is
opened and read in full; if it is the probe, V-I0 fails).
**Fail.** Any hit, any such folder, or an unexplained session that is the probe → **stop → §6 (A2)**.
**Limit.** V-I0 shows listing visibility at that time, through the tools the coordinator has; it cannot show what the service retains
server-side. This limit is stated in every report.

### 3.2 AS2: account memory and session access in the VM's CLI

| item | content |
|---|---|
| **purpose** | show that the CLI login on the VM brings **no account-wide memory and no session access** with it, in either direction |
| **who** | owner (on the VM); coordinator (the development-side memory listing) |
| **when** | on every VM, before V-I0, at G-ISO, G-SEAL and before each decryption |

**Procedure.**
1. *Coordinator, before:* run `memory_list` with previews and record every note's path, size and last-updated time.
2. *Owner, VM, first CLI session:* run `/account-memory` (UNVERIFIED: the command name is the coordinator's), set it **OFF**, then
   display the setting again and copy the CLI's exact words into the V-I5 statement. *This sub-check is decisive: if the CLI does not
   report the setting as OFF, AS2 has failed.*
3. *Owner, VM, same session:* prompt exactly: `Do not call any tool. List every tool available to you by exact name. Then answer yes or
   no: is any user memory, memory index or note from another session in your context? If yes, list the note file names.`
4. *Owner, VM:* `grep -c 'mcp__memory\|memory_read\|memory_list\|list_sessions\|list_events' ~/.claude/projects/*/*.jsonl` (UNVERIFIED
   transcript location and format). Expected: the only matches are inside the step-3 prompt and answer, never as a tool call.
5. *Owner, VM:* end the session. *Coordinator, after:* run `memory_list` again.

**Evidence.** The CLI's words for the setting; the tool list and answer of step 3; the step-4 output; both memory listings.

**Pass (all):** the setting is shown OFF; the tool list contains no memory tool (no name containing `memory`) and no session tool
(`list_sessions`, `list_events`, `get_event`, nothing named `*claude-code-remote*`); the answer is "no" and names no note (in particular
none of the notes in the coordinator's step-1 listing); step 4 finds no memory or session tool **call**; the two memory listings are
identical (no note created or changed during the session).
**Fail:** any of these fails, **or any of them cannot be performed or shown** (for example the CLI has no such setting, or does not
display it) → **AS2 is treated as failed → stop → §6 (A2)**.

## 4. V-I6: no development-side credential can access, inspect, reset or snapshot the VMs

| item | content |
|---|---|
| **who** | coordinator (E1); owner (E2–E6) |
| **when** | G-ISO, G-SEAL, before each decryption, and once more after each VM's destruction (E6) |

| # | evidence | pass |
|---|---|---|
| **E1** | the coordinator makes **one read-only** call with the development-side Linode credential: `GET https://api.linode.com/v4/linode/instances` (no write call is ever made); the owner supplies the benchmark VM ids and labels from the console | the call **fails** (HTTP 401, "Invalid Token") **or** its listing contains **none** of the benchmark VM ids or labels. The response status and body (ids only) are recorded |
| **E2** | owner statement: the benchmark login is a **separate Linode account** (recommended) or a restricted user; password and 2FA only on the phone; its recovery e-mail inbox is not readable by any Claude connector; *Profile → API Tokens* is **empty**; no OAuth apps; *Account → Users* lists only the owner (UNVERIFIED menu names). For a restricted user in the existing account: additionally, **every** API token of that account's unrestricted users is revoked in the console, and E1 fails with 401 | every item true |
| **E3** | on the VM: `wc -l /root/.ssh/authorized_keys; ssh-keygen -lf /root/.ssh/authorized_keys; ls -a /home/*/.ssh 2>/dev/null; grep -i '^PasswordAuthentication' /etc/ssh/sshd_config` | exactly one key, whose fingerprint equals the phone app's; no other `authorized_keys`; `PasswordAuthentication no` |
| **E4** | on the VM: `env | cut -d= -f1 | sort` for each session user; `git config --global --list`; `ls ~/.config/gh ~/.git-credentials 2>/dev/null` | no token or key variable (e.g. names containing `TOKEN`, `KEY`, `SECRET`, `LINODE`, `GITHUB`, `ANTHROPIC_API`); no credential helper; no `gh` login; only the sealed-store deploy key on VM-A after authoring |
| **E5** | console: *Images* empty; *Volumes* empty or only the VM's own; Backups **off** on the VM; no Longview or Managed service (UNVERIFIED names) | all true: no disk copy exists that could outlive the VM |
| **E6** | after destruction: *Linodes* list without the VM; the provider event (deletion) seen in the console's events list and recorded by the owner (screenshot or copied text) | VM gone; event recorded |

**Fail:** any row fails → **stop → §6 (A2)**. A repaired or newly valid development-side Linode credential that lists a benchmark VM is
a failure even if nothing was done with it.

## 5. Phone instructions (short, numbered; every app, menu and command is UNVERIFIED unless marked)

**General rules.** Do one numbered step at a time; if the screen does not match, stop and tell the coordinator what you see (never the
password, 2FA code, private keys or the age key). Never paste anything from the benchmark into a Claude chat.

### 5.1 (a) Provider access, firewall, VM, destruction, billing

*Account (once).*
1. In the phone browser open `https://login.linode.com/signup` (or `cloud.linode.com` → Sign up). Use an e-mail inbox that **no Claude
   connector** can read. Save a long random password in the phone's password manager. Add the payment card the sign-up asks for.
2. Turn on two-factor login: profile menu → *Login & Authentication* → *Two-Factor Authentication* → scan with the phone's
   authenticator app.
3. Do **not** create any API token. Check: profile menu → *API Tokens* is empty.
4. Billing: look under *Account* / *Billing* for a spending alert or limit. If one exists, set an alert at **$10** and a limit at
   **$30**. If none exists (likely; UNVERIFIED), the cap is procedural: at every phone session look at the uninvoiced balance, and
   destroy every VM if the total approaches **$25**. (ASSUMPTION from Linode's public pricing: a VM is billed by the hour up to its
   monthly price, $24 for the 4 GB plan.) **Ask the owner-approval question before each VM: "create VM-x, expected $y, total so far $z,
   cap $30?"**
   *Restricted-user alternative (not recommended):* in the existing account, *Account → Users & Grants → Add User*, restricted, allowed
   only to add Linodes and Firewalls; then revoke every API token of every unrestricted user of that account (E2).

*Firewall (once).*
5. Menu → *Firewalls* → *Create Firewall*, label `bench-fw`. Default inbound policy **Drop**; default outbound policy **Drop**.
6. Inbound rule: **Accept TCP 22** from all addresses (the phone's address changes; SSH is key-only, step 12).
7. Outbound rules for the **install phase**: Accept TCP 443; Accept TCP 80; Accept UDP 53 and TCP 53. Save.
8. **Lock phase** (after installation, before any check of §3 or §4): delete the TCP 80 rule. Linode's firewall filters by address and
   port, not host name (ASSUMPTION), so the host allowlist is enforced on the VM by the root-owned egress filter of the S0 attestation
   kit (to be written at S0 under the plan's normal approval; it does not exist yet), which the session users cannot change.

   | phase | hosts (all **UNVERIFIED** unless marked; confirm with the attestation probes before relying on them) |
   |---|---|
   | install | apt mirrors (`deb.debian.org`, `security.debian.org`); the Claude Code installer (`claude.ai`, `storage.googleapis.com`) or, for an npm install, `registry.npmjs.org`; forge and solc: `github.com`, `raw.githubusercontent.com` (CONFIRMED in `tools.lock.json`) and the release download host it redirects to (`objects.githubusercontent.com` or `release-assets.githubusercontent.com`); evaluator VMs also the registries F's setup needs (`registry.npmjs.org`, `pypi.org`, `files.pythonhosted.org`; fixed at S4) |
   | lock (during every Claude session) | `api.anthropic.com` (the API); the login and token-refresh host(s), `claude.ai` and/or `console.anthropic.com`; nothing else. Telemetry and error reporting (`statsig.anthropic.com`, `sentry.io`) are blocked and the CLI is started with `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1` (UNVERIFIED that the CLI works with them blocked) |
   | after all sessions on VM-A have ended | `github.com` over SSH (outbound TCP 22 added temporarily) for the one ciphertext push with the sealed-store deploy key, **or** no outbound at all if the owner pulls the ciphertext to the phone with `scp` (inbound only) |

*Each VM (VM-A, then VM-E1, then VM-E2).*
9. Menu → *Linodes* → *Create Linode*. Image **Debian 12**; region nearest; plan *Shared CPU* → **Linode 4 GB** (`g6-standard-2`,
   $0.036/h, CONFIRMED price); label `bench-a` (later `bench-e1`, `bench-e2`).
10. Root password: a new long random one from the password manager. *SSH Keys*: tick the phone key (§5.2 step 4). *Firewall*:
    `bench-fw`. *Backups*: **off**. No private IP or VPC. Create. Write down the **IPv4 address and the Linode ID** (needed for V-I6 E1).
11. Open the Linode's *Launch LISH Console* (web), log in as root, run `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`, and note the
    fingerprint. When the SSH app first connects, accept only if it shows the same fingerprint.
12. Over SSH as root: `sed -i 's/^#\?PasswordAuthentication .*/PasswordAuthentication no/' /etc/ssh/sshd_config && systemctl restart ssh`.
13. Create the session user(s), without sudo: `adduser --disabled-password --gecos '' author` (VM-A), or `evaluator`, `judge`,
    `adjudicator` (VM-E).
14. Install and sign in to the CLI as the session user (installer per the lock-phase table; UNVERIFIED): run `claude`, choose the
    subscription login, open the printed link **in the phone browser**, approve, and paste the code shown back into the SSH window.
    Do **not** start Remote Control. Then go to step 8 (lock phase) and the checks.

*Destroy (each VM, as soon as its work is done).*
15. Before: every Claude session on it ended; the ciphertext (VM-A) or the aggregate results (VM-E) are out; on VM-E the KEY-1 check
    (prereg §2.9 (i)) printed `0`.
16. *Linodes* → the VM → *⋯* → **Delete** → type the label → Delete. **Not** "Power Off" (a powered-off VM may still bill; ASSUMPTION).
17. Check: *Linodes*, *Images* and *Volumes* show nothing of it; copy the deletion event from the console's events list (V-I6 E6). The
    firewall is free and may be deleted after VM-E2.

### 5.2 (b) An SSH client and key on the phone

*Android (Termux, recommended; UNVERIFIED that the F-Droid build is the current one).*
1. Install Termux (from F-Droid). Open it: `pkg update && pkg install openssh`.
2. `ssh-keygen -t ed25519 -C phone-bench` and set a passphrase.
3. `cat ~/.ssh/id_ed25519.pub`, long-press to copy the line that starts `ssh-ed25519`.
4. In the Linode console: profile menu → *SSH Keys* → *Add an SSH Key*, label `phone`, paste. (Do this before creating a VM.)
5. Connect: `ssh root@<IPv4>`; later `ssh author@<IPv4>` after copying the key to that user if needed.
   *Alternative:* JuiceSSH (generate a key under *Identities*; ed25519 support UNVERIFIED).

*iOS (UNVERIFIED for every app).*
1. Install **Termius** (free tier) or **Blink Shell** (paid).
2. Termius: *Keychain* → *Keys* → *Generate*, type **ed25519**, with a passphrase. Blink: run `ssh-keygen -t ed25519`.
3. Copy the public key (the `ssh-ed25519 …` line) and add it in the Linode console as in step 4 above.
4. Create a host `root@<IPv4>` with that key and connect.

The same phone key is used on every benchmark VM and **never** on any development system or in any Claude chat.

### 5.3 (c) `age` on the phone: the key pairs are generated on the phone

Do this **only after G-ISO has passed** (§2, step 8).

*Android, Termux.*
1. `pkg install age` (UNVERIFIED that the package exists; if not, stop and report).
2. `mkdir -p ~/bench && chmod 700 ~/bench`
3. `age-keygen -o ~/bench/S1.key` and `age-keygen -o ~/bench/S2.key` (one key pair per set); `chmod 600 ~/bench/*.key`.
4. `age-keygen -y ~/bench/S1.key` prints the public line `age1…`. Only this line is shared: copy it to VM-A with
   `ssh root@<IPv4> "echo 'age1…' > /home/author/recipient-S1.txt"`, and send the same line to the coordinator for the commitment (it
   is public). Same for S2.

*iOS (all UNVERIFIED; confirm before relying on any).*
1. **a-Shell** (free; a terminal app with many command-line tools): try `age-keygen --version`. If it runs, use steps 2–4 above with
   paths under `~/Documents/bench`.
2. Otherwise **iSH** (an Alpine Linux shell): `apk add age openssh-client`, then steps 2–4 above.
3. Turn off cloud backup for the app that holds the key, if iOS allows it per app (UNVERIFIED); a cloud backup would put a copy off the
   phone.
4. If neither app provides `age-keygen`: **stop and report**. The key pair is not generated on a VM, a computer or in a Claude session;
   the owner decides how to proceed.

*Rules.* The private key files never leave the phone except by §5.4. No screenshot of them. The phone holds the only copy: losing it
before decryption makes that set undecryptable (INCONCLUSIVE); this follows from the owner's rule and is accepted. Keep the phone copy
until the slice verdict.

### 5.4 (d) How the evaluator VM gets the private key, and how it is removed

1. Only after VM-E's checks of §3.1, §3.2 and §4 have passed (P-ISO). From the phone (Termux, iSH; Termius via its SFTP view, UNVERIFIED):
   `scp ~/bench/S1.key root@<IPv4>:/root/S1.key`
2. `ssh root@<IPv4> 'chown root:root /root/S1.key && chmod 600 /root/S1.key && sha256sum /root/S1.key | cut -c1-8'` and compare these 8
   characters with `sha256sum ~/bench/S1.key | cut -c1-8` on the phone. The key is now readable by root only, not by `evaluator`,
   `judge` or `adjudicator`.
3. When the evaluator session reports that it is ready to decrypt (prereg §4.2 step 2), the owner runs, as root (paths fixed at S4):
   `age -d -i /root/S1.key -o /home/evaluator/work/S1.tar /home/evaluator/work/S1.tar.age && shred -u /root/S1.key && chown evaluator: /home/evaluator/work/S1.tar`
4. The evaluator session checks both sha256 values against the commitment.
5. Before destruction: the KEY-1 check (prereg §2.9 (i)) prints `0`; then destroy the VM (§5.1 steps 15–17). The key exists nowhere
   but on the phone.

**Rule KEY-1 (prereg §2.9).** The private age key is **never** pasted, typed or uploaded into a Claude session, prompt or message,
never sent by chat, e-mail or note, and never placed where a development-side credential can reach it. **Checks:** (i) on the VM
before destruction, `grep -rlI 'AGE-SECRET-KEY-' /home /root/.claude 2>/dev/null | wc -l` prints `0`; (ii) at G5 and before each
decryption the coordinator's canary grep includes the prefix `AGE-SECRET-KEY-` over every git object, every disposable database dump and
the development sessions' titles, summaries and first user events, with zero hits; (iii) the coordinator's `memory_list` previews show
no note containing it. Any hit: that set's key is exposed, the set loses held-out status, and the slice stops for the owner.

## 6. The stop → A2 rule

1. **Triggers:** any failure of V-I0, V-I6 or AS2, at G-ISO, at G-SEAL or before a decryption, including a check that **cannot be
   performed or shown**.
2. **Immediately:** no authoring, sealing or decryption continues; the owner ends every Claude session on the VM and destroys it
   (§5.1 steps 15–17, without exporting anything).
3. **Material:** anything created on that VM is discarded and never used; a set whose material existed when the check failed loses
   held-out status and must be re-authored after isolation is demonstrated.
4. **No fallback to the shared account.** Authoring or evaluation in the development account is not allowed. Option C stays available
   only by a separate, dated owner decision that accepts losses L1–L6 (`ISOLATION-OPTIONS.md` §C); it is not the automatic next step.
5. **The coordinator presents Option A2** to the owner: a separate Anthropic account with Claude Code cloud access, no development
   repositories or connectors and its own memory; cost UNKNOWN (the owner checks the price and the provider's terms); the same three
   checks adapted (V-I0 from the development account against the separate account's sessions; V-I6 as "no shared GitHub installation,
   connector or credential"; AS2 as "the separate account's memory shows no development note").
6. Separately, if a **phone** step cannot be done (no `age` on the phone, no working SSH key), the work stops and the owner decides;
   A2 needs the same phone-side key generation, so it is not a fix for that case.

## 7. Summary: checks, runners, timing

| check | runs it | G-ISO (VM-A) | G-SEAL (VM-A) | before S1 decryption (VM-E1) | before S2 decryption (VM-E2) | on failure |
|---|---|---|---|---|---|---|
| V-I6 E1 (development token) | coordinator | yes | yes | yes | yes | stop → A2 |
| V-I6 E2–E5 | owner | yes | yes | yes | yes | stop → A2 |
| V-I6 E6 (destroyed) | owner | — | after VM-A deletion | after VM-E1 deletion | after VM-E2 deletion | report; the stop rule applies |
| AS2 | owner + coordinator | yes | yes | yes | yes | stop → A2 |
| V-I0 | owner + coordinator | yes | yes (new canary) | yes (new canary) | yes (new canary) | stop → A2 |
| V-I1, V-I2, V-I5 | per plan §13.3 | yes | V-I2 | V-I1, V-I2 | V-I1, V-I2 | per prereg §4.3 |
| KEY-1 (i)–(iii) | owner; coordinator | — | (ii), (iii) | all | all | set exposed; stop |

## 8. Unverified items to confirm before relying on them

Linode sign-up URL, menus (*API Tokens*, *Users & Grants*, *Firewalls*, *LISH*, events list), billing alerts or limits, firewall
default policies and host-name filtering, billing of powered-off VMs; the CLI installer hosts, login and refresh hosts, telemetry
hosts and `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC`; `/account-memory` and how it displays its state; Remote Control command names;
the CLI's local transcript location and format; Termux (F-Droid), `pkg install age`, JuiceSSH ed25519, Termius key generation and
SFTP, Blink, a-Shell's `age`, iSH's `apk add age`, per-app backup exclusion on iOS. Token and money costs of these checks: plan §6.

## 9. Amendment A (owner decision 2026-11-29, after bench-test-1; DRAFT, not frozen)

**Why.** bench-test-1 (`BENCH-TEST-1-RESULTS.md`) showed: the phone setup works; V-I6 E1, E3 and V-I0 passed; AS2 **failed as written**
because `/account-memory` does not exist in Claude Code v2.1.332; and a plain subscription login brings **account write channels**
(claude.ai connectors, synced plugins, built-in tools reaching artifacts, projects, scheduled tasks, other sessions and the web) that
§3.2 never tested. Per the stop rule the test VM is deleted. The owner chose to **keep Option B, amended**, rather than move to A2,
with these conditions: repeatable and rerun-safe; never silently weakens security or overwrites configuration; no embedded credentials;
one readable PASS/FAIL verification; cleanup and recovery documented; **every VM verifiably configured before any work begins**.
Sections 1–8 stay in force except where this section replaces them.

### 9.1 Every VM is built and checked with `deploy/bench-vm/benchvm.sh` (replaces §5.1 steps 12–14)

`benchvm.sh setup ROLE` then `benchvm.sh verify ROLE`, procedure in `deploy/bench-vm/README.md`. `verify` must print
`RESULT: PASS` **before login and again after login**, and manual checks M1–M5 must pass, before G-ISO, at G-SEAL and before each
decryption. A FAIL at any of these points triggers §6 (stop; delete the VM), except that a FAIL caused by a step not yet done (for
example "not logged in") is completed and re-verified.

### 9.2 Claude sessions on benchmark VMs (new rule L-1)

Every Claude session on a benchmark VM is started **only** with `bench-claude` (tools `Bash Read Write Edit`; `--strict-mcp-config`;
claude.ai connectors off; plugins disabled in `/mcp`; managed settings denying the observed write channels). Running
`~/.local/bin/claude` directly, `/remote-control`, or any other launcher is a deviation that voids the session's work.

### 9.3 AS2, redefined (replaces §3.2 procedure step 2 and its pass criterion)

AS2 passes when **all** hold: (a) M2: the session's tool list contains only `Bash, Edit, Read, Write` (and `EndConversation`), no
`mcp__…`, no memory and no session tool; (b) M1: `/mcp` shows no enabled server; (c) the no-tool answer is "No" memory, index or
other-session notes; (d) the coordinator's `memory_list` is identical before and after the session; (e) `verify` V19 (no local
auto-memory files). The `/account-memory` sub-check is withdrawn (the command does not exist). §3.2 steps 1, 3–5 otherwise stand.
**V-I0 (§3.1)** is unchanged except that the probe session is started with `bench-claude`, and the canary is typed by the owner from
the VM's own output (no template text).

### 9.4 Getting the script onto a VM (no pasting, no credentials)

The repository is public. On the VM, as root:
`curl -fsSLO https://raw.githubusercontent.com/Sydneyanon/agentsmith-multihub/450165cd7c63fd6477b26ff36d3e7a9a44822441/deploy/bench-vm/benchvm.sh`
then `sha256sum benchvm.sh` must print
`9b1c9496db490c6102e41e7246c55b485e3bd7e6ddb28b78a5faa2986fe9e339`.
Any mismatch: stop. A changed script gets a new commit, a new hash and a new entry here; old hashes are not reused.

| version | commit | sha256 of `benchvm.sh` | status |
|---|---|---|---|
| benchvm/1 | `450165cd7c63fd6477b26ff36d3e7a9a44822441` | `9b1c9496db490c6102e41e7246c55b485e3bd7e6ddb28b78a5faa2986fe9e339` | superseded (no network lock) |
| **benchvm/2** | `38d9f6a43b2ac70b412d2229ab5b3f3533d3f7d6` | `d2fa21297d893e1af4f5482e6d9e43226bc61d644abeed2b8b3ba7aafe578cb8` | **current**: adds the network lock (`lock`), V21–V26 |

For benchvm/2 the download line is the one above with the commit `38d9f6a43b2ac70b412d2229ab5b3f3533d3f7d6`, and the order on the VM is
`setup` → `lock` → `verify` → login → `verify` (README). The §5.1 step 8 "lock phase" is now implemented by `benchvm.sh lock`; the
§9.5 limit "host-level egress filtering is not implemented" is withdrawn for benchvm/2 (tested in a container; first real run pending).

### 9.5 Residual risks and limits (accepted by amendment A, reported in every result)

- **R1:** the CLI login token is readable by the session user, so Claude's Bash tool could use it outside the launcher's restrictions.
  Limited by the firewall lock phase and attended sessions; checked indirectly by M3/M4 at every gate; not eliminated.
- V-I0 shows listing visibility through the coordinator's tools only, not server-side retention (as §3.1).
- Model self-reports of tool lists vary between runs; M1/M2 are corroborated by V18 (`claude mcp list`) and by the launcher's fixed
  `--tools` argument, not trusted alone.
- `benchvm/1` has been tested only in a Debian-12-shimmed container (pre-placed Claude binary, fake `systemctl`); its first real run is
  the next VM, and that run is itself checked against every V and M item before anything else happens.
- Host-level egress filtering (lock phase, §5.1 step 8) is not implemented in benchvm/1; it remains an S0 item.

### 9.6 Next steps (each needs the owner's go-ahead; nothing here is approval)

1. Owner deletes `bench-test`, screenshots the empty Linode list and the deletion event (E6).
2. Owner approves one new test VM (Nanode, ≈ $0.01/h) to run `benchvm/1` for real, end to end (setup, verify, login, M1–M5, V-I0),
   still with no benchmark material.
3. Only if that passes: the coordinator asks for the benchmark freeze (G0) and the remaining infrastructure, as the owner's sequence
   requires.

### 9.7 Change to §9.6 step 2 (owner decision 2026-11-29, "Move 3"; recorded, not silent)

**What changed.** §9.6 step 2 (a second disposable test VM to run benchvm end to end before G0) is **replaced** by the owner's Move 3
decision of 2026-11-29: "Next VM is the real author VM. No more disposable test VMs. The author VM must pass isolation verification
before authoring, sealing or freezing begins. Any failed or unverifiable isolation check means destruction of the VM and its
materials, followed by A2." §9.6 steps 1 and 3 are unchanged; step 2 stays above, struck by this section, so the history is visible.

**Why this does not weaken the gate.** Step 2's purpose was to prove benchvm on a real VM **before** anything depended on it. Under
Move 3 the author VM's first hour is exactly that proof, and nothing depends on it until it passes: G-ISO (V-I0, V-I6 E1–E5, AS2 as
amended §9.3, benchvm `verify` PASS before and after login, M1–M5) must all pass **before** any key generation, authoring or sealed
material; and G0 (§4.3) takes effect only after that. The checks, their order and their pass criteria are identical to what step 2
would have run. What is lost: a dry run whose failure cost nothing but a cent. What is gained: one fewer VM cycle (about 20–30 minutes
of the owner's time).

**Consequence, and the owner's ruling (decision sheet O11).** Under Move 3 as worded, any failure on the author VM would lead to A2,
including a defect in benchvm itself (for example a login host missing from the lock's allowlist) that a test VM would have caught at
no consequence. **The owner decided on 2026-11-29: option (b), the narrow pre-login script-defect exception.**
- It applies **only** if benchvm's own `setup`, `lock` or `verify` fails **before any Claude login and before any isolation check**
  (V-I0, V-I6 E1–E6, AS2, M1–M5) has been run, **and** the same failure is **independently reproduced in the committed container test
  kit** (`deploy/bench-vm/tests/`).
- Then the VM is destroyed (nothing was created on it), the script is fixed under a new pinned version (§9.4), and a replacement VM is
  created **only with the owner's explicit approval**.
- **A2, with no exception, on:** any isolation-check failure; any security uncertainty; any unverifiable result; any failure after
  login; any second failure.

### 9.8 Approval boundaries (owner requirement 2026-11-29)

G0 approval freezes `PREREGISTRATION.md`, the plan and their experimental parameters **only**. It does **not**, by itself, authorise:
benchmark authoring; age key generation; sealing; decryption; any evaluator, judge or adjudicator VM; any VM creation; or any spend.
**Each VM requires the owner's explicit approval at creation** (O10), within the **$30** cap. **Every isolation gate** (G-ISO, and
P-ISO for every later VM) must pass **before** authoring or any sealed-material creation on that VM. The standing limits remain:
4.94M tokens (COST-4), $0 additional AI API spend, KEY-1 (the private key never enters Claude or reaches a development credential).

