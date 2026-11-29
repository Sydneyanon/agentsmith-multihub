# Isolation options for the author and evaluator sessions (revision 3; feasibility analysis only)

> **Nothing was set up, created, bought or tested for this document.** No account, VM, environment or credential was created or
> changed; nothing was spent. It answers owner decision K2 ("separate environment, but the owner cannot host a VM on their own
> computer: they have no computer, only a phone") for the plan (`docs/architecture/usx-vertical-slice-plan.md` §13) and the prereg
> (`PREREGISTRATION.md` §2.1, §2.9, §4.3 gate G-ISO). Branch `prereg-revision-3` from `b2884be`, 2026-11-29.
>
> **Revision 4 note (owner decision B-COND, prereg §9.1).** The owner chose **Option B, conditionally** on V-I0, V-I6 and AS2
> (`ISOLATION-VERIFICATION-PLAN.md`); on any failure, Option A2 is presented. The route in §B "Who creates it" in which the coordinator
> creates the VMs with a provider token that is later revoked is **withdrawn**: the development-side Linode credential is a
> development-side credential (V-I6 would fail if it worked), so the owner creates, operates and destroys the VMs in the web console
> under a benchmark-only login. The analysis below is otherwise unchanged.
>
> **Labels.** **CONFIRMED**: a fact gathered by the coordinator on 2026-11-29 and passed to this revision, or verified in a cited file
> or in this session. **ASSUMPTION**: believed, not verified. **UNKNOWN**: not known; must be checked before relying on it.

## 0. What isolation must achieve (unchanged requirement)

The sessions that hold benchmark plaintext or a decryption key (the authors of S1 and S2, then each set's evaluator, judge and
adjudicator) must be unreachable by every development-side session, file and memory, and their own outbound reach must be limited to
what they need. "Unreachable" means a technical barrier that can be verified, not an instruction. The benchmark is **not** weakened to
fit what is available; if the barrier cannot be built, that is stated and the owner decides.

**Facts gathered by the coordinator (CONFIRMED, 2026-11-29).**
- F1. The owner's account runs Claude Code cloud sessions in "environments". An environment's network can be "limited", with an
  explicit host allowlist and toggles for package managers and MCP servers; the owner approves a new environment on a card.
- F2. Cloud sessions in the **same account** can be listed, and their transcripts read, by any session that has the account's session
  tools (`list_sessions`, `list_events`, `get_event`). The coordinator has them; subagents may have them.
- F3. Claude Code cloud memory is **account-wide** (shared by the account's cloud sessions).
- F4. The connected Linode credential returns "Invalid Token" on every authenticated call: Linode is **not usable** until the owner
  fixes or replaces it.
- F5. Linode public prices: `g6-nanode-1` $0.0075/h ($5/month; 1 vCPU, 1 GB); `g6-standard-1` $0.018/h ($12/month; 2 GB);
  `g6-standard-2` $0.036/h ($24/month; 2 vCPU, 4 GB).
- F6. The owner has no computer, only a phone.
- F7. `age` is available in this (development) environment.
- F8 (this session). The session's agent proxy refuses hosts outside the environment's network rules (a configured MCP server failed
  with "no rule or network setting allows this host"), and the session tool list includes `list_computer_folders`, so Remote Control
  attachments exist as a feature.

**Assumptions to verify (flagged by the coordinator).**
- AS1. Claude Code CLI sessions on a VM are invisible to the account's cloud session listing unless Remote Control is enabled.
- AS2. Whether a CLI login (OAuth flow completed on the phone) brings the account memory with it.
- AS3. Whether a second Anthropic account or seat costs money.
- Also: AS4, environment creation costs nothing; AS5, the owner can operate an SSH client and `age` on the phone (Termux on Android, or
  an iOS SSH app); AS6, the provider firewall and the Claude Code CLI's required hosts behave as described in §B.

## A. Existing approved cloud infrastructure (same account: separate environments, network allowlists, per-session containers)

**Set-up.** A dedicated environment ("usx-isolated") with limited network (no package managers, no MCP servers; hosts only for the
pinned binaries, which are checked against `deploy/tools/tools.lock.json`), no repository attached, a setup script that installs and
verifies forge and solc; the owner starts the author sessions in it from the phone.

| # | question | answer | label |
|---|---|---|---|
| 1 | author and evaluator sessions genuinely isolated? | **No.** Environments separate containers and network, not transcripts: every session in the account is listable and readable by any session with session tools (F2) | CONFIRMED |
| 2 | can development agents access author sessions or plaintext? | **Yes**: the coordinator has `list_sessions`, `list_events` and `get_event` (F2); subagents may. Account-wide memory (F3) is a second path, both ways | CONFIRMED (subagents: ASSUMPTION) |
| 3 | can outbound tools be disabled? | the network allowlist and the MCP toggle exist (F1). Whether the built-in web tools of a cloud session can be removed is not known; a server-side web search would not be stopped by the container's network rules | network: CONFIRMED; web tools: UNKNOWN |
| 4 | can firewall restrictions be verified? | yes: `get_environment` reports the allowlist, and probes from inside the session are refused by the proxy (F8) | CONFIRMED |
| 5 | can tool versions be pinned? | yes: setup script, sha256 against `tools.lock.json` (present, CONFIRMED) | CONFIRMED (feature), ASSUMPTION (the pinned hosts are reachable) |
| 6 | can encrypted bundles be transferred securely? | ciphertext: yes (it is not secret; integrity by sha256). **The key: no**: the owner would have to upload or paste it into a session of the same account, where any session with session tools can read it | CONFIRMED (follows from F2) |
| 7 | can canary checks run across development-side files and sessions? | yes in principle: `git grep` over all objects (mechanical) and `list_events` over sessions; the transcript part costs tokens roughly proportional to the transcripts' size | tools: CONFIRMED; cost: ASSUMPTION |
| 8 | can isolation attestations and audit records be produced? | the environment configuration and session listings can be recorded; the **absence** of reads can only be inferred from an audit of every session that has session tools | CONFIRMED (records); ASSUMPTION (event logs complete) |

**Verdict A: does not isolate.** It fails questions 1, 2 and 6 on CONFIRMED facts. It is usable only inside Option C.

### A2. Variant: a separate Anthropic account (owner-provided)

The same set-up in a **second account** that has no development repositories, no connectors, its own memory and no GitHub connection
(or one restricted to an empty sealed-store repository). The phone can drive it as the owner drives the current account.

| # | answer | label |
|---|---|---|
| 1 | yes, by account boundary, if V-I0/V-I2 from the development account show nothing | ASSUMPTION (verifiable) |
| 2 | no, provided no credential or GitHub installation links the accounts | ASSUMPTION (verifiable by the owner's statement and V-I6) |
| 3 | as A: network yes, built-in web tools UNKNOWN | CONFIRMED / UNKNOWN |
| 4 | as A | CONFIRMED |
| 5 | as A | CONFIRMED (feature) |
| 6 | ciphertext through a sealed-store repository or the owner; the key is uploaded by the owner from the phone into the evaluator session of the separate account only | ASSUMPTION |
| 7 | development-side checks as for B; the separate account's memory is separate (F3 applies per account) | ASSUMPTION |
| 8 | owner statement, environment record of the separate account, listing audit from the development account | ASSUMPTION |

**Cost: UNKNOWN** (AS3: a second paid plan or seat with Claude Code cloud access may be needed; its price and whether the provider's
terms allow it were not checked). **Verdict A2: isolates, if the second account exists and V-I0 confirms it.**

## B. A temporary isolated cloud VM (Linode once the credential works, or another provider)

**Shape.** Three short-lived VMs, each destroyed (not powered off) after use: **VM-A** for authoring both sets (S0), **VM-E1** for the
S1 evaluation (S6) and **VM-E2** for the S2 evaluation (S7). `g6-standard-2` (2 vCPU, 4 GB), the size plan §3.3 assumes for campaigns.
Claude Code CLI on each VM, signed in to the owner's existing account through the OAuth flow completed on the phone; Remote Control off;
no MCP servers; `permissions.deny` for `WebFetch`, `WebSearch`, `mcp__*` and network commands. Judge and adjudicator run as separate
Unix users without read access to the evaluator's directory, so they cannot see the key or `pairs.json`.

**Who creates it.** The owner, in the provider's web console on the phone, **or** the coordinator with a provider token that the owner
then **revokes before any authoring** (the coordinator shows the revocation by one failing authenticated call). A provider token with
access to the VM's account lets its holder reset passwords, boot a rescue image or snapshot the disk; it must therefore never be
usable from the development side between authoring and destruction (check V-I6).

**Network.** Provider firewall: inbound TCP 22 only, key-only SSH with the owner's phone key; outbound drop by default except DNS and
HTTPS to the hosts the CLI needs. Binaries are fetched and sha256-checked against `tools.lock.json` **before** the outbound rules are
closed; nothing else is fetched afterwards. Provider firewalls usually filter by IP range, not host name (ASSUMPTION), so the CLI's
hosts may need an on-VM egress proxy owned by root that the non-root session user cannot reconfigure (ASSUMPTION; the exact hosts the
CLI needs, including login refresh, are UNKNOWN until tested, AS6). A server-side web search would pass through the API host, so it is
stopped only by the `deny` setting, which is tested by a refused attempt.

**Transfers.** Ciphertext leaves VM-A after every Claude session on it has ended, pushed by the owner's own shell command to a private,
otherwise empty **sealed-store** repository through a deploy key scoped to that repository, or copied to the phone (bundle size
UNKNOWN; vendored dependencies may make it hundreds of MB). F and `88031fc` reach VM-E as a `git bundle` through the sealed store. The
commitment's sha256 values are short text the owner relays. The age **private key** is copied as a file from the phone over SSH
(`scp`, mode 0600) and read by the evaluator harness by path: it never enters a Claude prompt or transcript (AS5).

**Visibility probe V-I0 (new; decides question 1).** On the VM, start a session whose first prompt holds a fresh random probe string
(not a canary) and keep it alive ≥ 10 minutes. A fresh audit session in the development account then lists every session scope (tags
included) and `list_computer_folders`, and searches titles, summaries and the first user event of every session created in that window
for the string. Zero hits: AS1 holds for that VM at that time. Repeated with a new string at G-SEAL and before each decryption. It
detects listing visibility, not server-side retention.

| # | question | answer | label |
|---|---|---|---|
| 1 | genuinely isolated? | yes if AS1 holds (V-I0); local CLI transcripts stay on the VM's disk and are destroyed with it | ASSUMPTION, verifiable by V-I0 |
| 2 | development access to author sessions or plaintext? | none if V-I0 passes and V-I6 holds (no development-side provider token, SSH key or write credential reaches the VM). Today no development-side Linode access exists (F4) | ASSUMPTION; F4 CONFIRMED |
| 3 | outbound tools disabled? | local web tools and every other outbound connection: blocked by the provider firewall, which the VM cannot change; server-side web search: by `deny`, tested | firewall: ASSUMPTION (provider feature); `deny`: ASSUMPTION, testable |
| 4 | firewall verifiable? | yes: the attestation's probes (a development host and a public host must fail; the API host must work), the provider's firewall view and event log seen by the owner | ASSUMPTION (provider features), CONFIRMED-able by probes |
| 5 | tool versions pinned? | yes: sha256 of forge and solc against `tools.lock.json` before the firewall closes | CONFIRMED (lock file), ASSUMPTION (download hosts) |
| 6 | bundles transferred securely? | ciphertext: through the sealed store or the phone; key: as a file over SSH from the phone, never in a transcript | ASSUMPTION (AS5) |
| 7 | canary checks across development files and sessions? | repository and database greps: yes, mechanical; development transcripts: possible through `list_events`, cost UNKNOWN; under B this is a backstop for a path V-I0 shows to be closed | CONFIRMED (repository); UNKNOWN (transcript cost) |
| 8 | attestations and audit records? | the attestation script's output (tool list, environment names, network probes, binary hashes) in the commitment and results; the provider's event log (create, firewall, destroy) extracted by the owner; V-I0 and V-I2 results in `FREEZE.json` | ASSUMPTION (event-log export from a phone) |

**Remaining assumptions under B.** AS1 (tested by V-I0); AS2 (the CLI on the VM shows no memory tool in the attestation's tool list;
ASSUMPTION that account memory is not attached to CLI sessions); AS5 and AS6 (tested during set-up, before any plaintext exists).
**Verdict B: isolates, if V-I0 and V-I6 pass**, and it is the only option whose cost is known and bounded.

## C. An alternative benchmark design if neither B nor A2 is available: "freeze before authoring"

**Design.** The order of the plan changes: development, the D set, EX01 and the packaging contract are completed and **F is frozen and
committed (G5) before any sealed case is written**. Authors then work in a dedicated same-account environment (Option A), without a
repository, and every author, evaluator, judge and adjudicator session is audited afterwards through the account's own session records
(possible because they are in the same account). Nothing else in the prereg changes: counts, gates, matching, E-ALLOW and thresholds
stay as they are.

**Kept, technically:** (R1) no benchmark content can influence F, because F's commit hash and `FREEZE.json` precede the benchmark;
(R2) every result is reproducible from the ciphertext, the key and F (prereg §5).

**Lost (exactly):**
- L1. **Technical isolation of author and evaluator transcripts and keys** from the development side and the coordinator: procedural
  only (F2, F3). "Only the owner and the evaluator decrypt" becomes a procedure.
- L2. The original claim "**the benchmark was fixed before the system was built**" is replaced by "the system was fixed before the
  benchmark was written". Authors could, in principle, tailor seeds to F (towards easy or hard cases); this is controlled only by
  restricted tools and an after-the-fact audit of the author sessions, not by a barrier.
- L3. **S2's held-out status after an S1 failure** (prereg §3.10, last paragraph: a later re-evaluation with F′) is lost: S2's
  plaintext and key have existed in the account while F′ would be developed.
- L4. **Blinding of per-case results from development** becomes procedural.
- L5. Packaging or recipe problems found while authoring can no longer be fixed in F; they are recorded outcomes, so INCONCLUSIVE
  verdicts become more likely.
- L6. Canary checks then detect a leak path known to exist, rather than confirm that none exists.

**Claims allowed under C:** "evaluated on sealed sets authored after the system was frozen, by sessions in the same account, with
procedural isolation". Never "held out with technical isolation". The deletion alternative of revision 2 (authoring before
development, sessions deleted at sealing) is strictly weaker than C, because its leak path is open during development; it is not
recommended.

## Costs

**Money (ASSUMPTION unless marked).**

| item | basis | expected | cap to approve |
|---|---|---|---|
| B: VM-A, authoring both sets | `g6-standard-2` $0.036/h (F5), 3–7 days elapsed including the owner's response time | $2.59–$6.05 | — |
| B: VM-E1, S1 evaluation | 13–21 machine hours (plan §3.3) plus sessions and waiting: 1–3 days | $0.86–$2.59 | — |
| B: VM-E2, S2 evaluation | 15–24 machine hours plus waiting: 1–3 days | $0.86–$2.59 | — |
| B: total | destroyed, not powered off, after each use (powered-off instances may still bill: ASSUMPTION) | **$4.31–$11.23** | **$30** (restarts, one failed set-up, a re-run) |
| B: sealed store | a private repository on the owner's existing GitHub plan | $0 | — |
| A, C: environments | environment creation | $0 (AS4) | — |
| A2: second account | a paid plan or seat | **UNKNOWN** (AS3) | owner checks |
| Claude usage on the VM | the owner's existing subscription through the CLI login; no API key; the AI-budget ledger stays at $0 | $0 (ASSUMPTION) | — |

**Tokens for isolation set-up and operation** (agent tokens; replaces revision 2's 20–40k "isolation checks and audits").

| activity | B | A2 | C |
|---|---|---|---|
| scripts: VM or environment set-up, attestation, firewall rules, V-I0 procedure, phone instructions | 30–60k | 20–40k | 15–30k |
| V-I1 attestation, ≈ 12 isolated sessions × 2–4k | 24–48k | 24–48k | 24–48k |
| V-I0 and V-I2, 5 rounds × 4–8k | 20–40k | 20–40k | — |
| V-I3 canary grep of repository, databases, session titles; 3 rounds × 3–6k | 9–18k | 9–18k | 9–18k |
| V-I4 audit (development sessions' session-id and provider calls; under C also the author and evaluator sessions' tool calls) | 30–90k | 30–90k | 100–300k (UNKNOWN; transcripts are long) |
| **total** | **113–256k** | **103–236k** | **148–396k** |

A full canary grep of every development transcript is **not** included in any column: through `list_events` its cost scales with the
transcripts and is UNKNOWN; under B and A2 it is a backstop, under C it would be needed and is the main cost uncertainty.

**Owner effort (phone).** B: create three VMs and one firewall (or fix the token once and revoke it), install an SSH key and `age` on
the phone, sign the CLI in three times, start and resume sessions over SSH, copy the key file twice, destroy three VMs: roughly 6–10
short phone sessions (ASSUMPTION). A2: create the account and environment, start sessions from the phone. C: start sessions.

## Recommendation

1. **With what the owner has today, the required isolation cannot be achieved.** Option A fails on CONFIRMED facts (F2, F3); Option B
   is blocked by the invalid Linode credential (F4) and needs spending the plan does not yet allow; A2 needs an account that does not
   exist. The benchmark is not weakened to fit.
2. **Recommended: Option B**, because its cost is known, small and bounded and it needs no new Anthropic account. The owner would need
   to: (a) restore provider access, either by signing in to the provider's web console on the phone and creating the VMs and the
   firewall there, or by replacing the API token for one-time use by the coordinator and revoking it before authoring; (b) approve
   about **$15 expected, capped at $30**, of VM time as an explicit exception to "no paid services"; (c) install an SSH client with an
   ed25519 key and `age` on the phone; (d) accept that **V-I0 is a hard precondition**: if a VM's CLI session is visible from the
   development account, Option B fails and the next step is A2.
3. **Alternative of equal strength: A2**, if the owner prefers to work only through the claude.ai app or V-I0 fails; its cost is
   UNKNOWN until the owner checks it.
4. **Only if neither is approved: Option C**, as an explicit, dated, labelled downgrade with losses L1–L6 stated in the prereg and in
   every report; or postpone the sealed evaluation. It must never be described as equivalent to B or A2.
5. Gate **G-ISO** (prereg §4.3) passes only when the chosen option's checks pass: V-I0, V-I1, V-I2, V-I5 and V-I6 for B and A2.
