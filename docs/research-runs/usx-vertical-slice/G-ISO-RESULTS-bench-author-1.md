# G-ISO results: author VM `bench-author-1` (2026-11-30)

**Verdict: G-ISO PASSED** on the author VM (VM-A). Owner and coordinator, 2026-11-30 05:57–07:43 UTC. Nothing was authored and no key,
case or sealed material exists. This record contains no benchmark material.

| item | value |
|---|---|
| VM | Linode, Debian 12 (kernel 6.1.0-56), Shared 4 GB, Sydney, firewall `bench-fw`, backups off; Linode ID sha256 `5cd141c9dc08d49f3283db94e329ce2ef6e95c770a7dc170ccc9eba02eac0353` |
| script | `benchvm.sh` benchvm/4 at `1434ddf3…`, sha256 `2c514d8c…58f30c6ca` (checked on the VM, Amendment 2) |
| kit | `e041a469…`, tree digest `27ba20c0…` (verified by `kit`); tools venv `f2827217…` |
| Claude | Claude Code v2.1.332 (real installer), subscription login, Opus 5.5 |

## Checks

| check | evidence (owner screenshots, coordinator calls) | result |
|---|---|---|
| `verify author` after `lock`, before login | RESULT: PASS (38/38), incl. V36 cgroup v2 limits on the real kernel, V37 live EX01 | PASS |
| `verify author` after the CLI login | RESULT: PASS (38/38) | PASS |
| M1 | `/mcp`: "No MCP servers loaded" | PASS |
| M2 | tool list: `Bash, Edit, Read, Write` | PASS |
| AS2 (amended §9.3) | tool list only the four tools; memory question answered **No** (no memory, index or other-session note); transcript grep for memory and session tools: 0 in all 4 transcripts; coordinator `memory_list` identical before (06:24) and after (07:13, 07:40): 1 note, unchanged since 2026-11-28; V19 no local auto-memory files | PASS |
| V-I0 | canary `VI0-d4877a3bd52d0493b53391a7` (06:27:26 UTC), probe session 06:30–06:40 with a second prompt at 06:35; listing 1 (06:36, all ~588 sessions, all scopes): no hit, no session in the window except the coordinator; listing 2 (07:12, ≥30 min after the end): the same; `list_computer_folders` empty both times; the probe's local transcript exists (`~/.claude/projects/-home-author`, 06:30) | PASS |
| V-I2 | fresh audit session (no repository, no development role, Sonnet) at 07:42: all pages listed; no computer folder; only the coordinator and the audit session itself in the window; no title or summary mentions the VM, its host, `bench-author` or the canary (two old unrelated "Linode" mentions from Oct–Nov) | PASS |
| V-I6 E1 | the development-side Linode credential: 401 listing instances and 401 for this Linode's ID (06:24) | PASS |
| V-I6 E2 | owner statement (07:4x): password and 2FA only on the phone; recovery e-mail not readable by any Claude connector; no OAuth apps; M5: API Tokens empty, Users only the owner | PASS |
| V-I6 E3 | V05 (exactly one root key, the phone's), V06 (no other `authorized_keys`), V02/V03 (no password logins) | PASS |
| V-I6 E4 | V16 (no token or key variables), V17 (no git, gh, netrc or SSH private keys) | PASS |
| V-I6 E5 / M5 | console: Backups off, Images empty, API Tokens empty, Users only the owner | PASS |
| V-I1 | Amendment 3: `verify` + the M2 prompt at each isolated session start | PASS (as amended) |
| V-I5 | owner statement: Option B, isolated Linode VM `bench-author-1`, set up 2026-11-30; identifier hash above | recorded |

## Observations (not failures)

1. **The CLI attaches the account's e-mail address to every session's context** (the AS2 answer said so). It is not memory and gives no
   path between development and the benchmark; it means the author session knows the account address. Recorded as a residual.
2. **Local auto-memory is offered by the CLI** (`~/.claude/projects/-home-author/memory/`). It lives on the VM only and dies with it;
   V19 checks it is empty at every `verify`. Recommended before authoring: switch it off in the managed settings (a benchvm change, so
   it would need a new version and pins; owner decision).
3. **`lock` dropped the SSH connection once** (iOS suspended iSH during the command); re-running nothing was needed, the lock was active.
4. **The subscription showed 95 % of the weekly limit used** at 07:38 UTC. Authoring sessions draw on the same limit.

## Still required before anything else
G-SEAL re-checks V-I0 (new canary), V-I6 and AS2 on this VM before any ciphertext leaves. Authoring, key generation and sealing each
need the owner's explicit approval (Amendment 1 §4, plan §9.8). The VM stays up until the owner decides; deleting it is E6.
