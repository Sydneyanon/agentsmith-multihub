# G-SEAL authoring checklist: sealed sets S1 and S2 on `bench-author-1` (prepared 2026-11-30; NOT STARTED)

**Authority.** Preregistration §2.1–§2.11 and §4.3 (hash-locked; this file changes none of it), plan S0 and §13, the author brief
(`author-kit/AUTHOR-BRIEF.md`, given to the author sessions), Amendments 1–3, and the owner's S1/S2 separation decision of 2026-11-30.
**Authoring starts only on the owner's explicit approval.** Every step below is the owner's, on the phone, unless marked *author*
(a Claude session on the VM) or *coordinator*. Nothing here is pasted into any chat except where it says "public".

## 0. Before the first author session (owner, once)

### 0.1 Key pairs on the phone (KEY-1; prereg §2.9; plan §5.3). In iSH:
```
mkdir -p ~/bench && chmod 700 ~/bench
age-keygen -o ~/bench/S1.key
age-keygen -o ~/bench/S2.key
chmod 600 ~/bench/*.key
age-keygen -y ~/bench/S1.key
age-keygen -y ~/bench/S2.key
```
- The last two commands print one `age1…` line each: the **public** recipients. Only these two lines ever leave the phone.
- **Never** open, copy, screenshot, paste or message the `.key` files or the line starting `AGE-SECRET-KEY-`. They stay on the phone
  until an evaluator VM (§5.4 of the isolation plan). Losing the phone before evaluation makes a set undecryptable (accepted).
- If iOS offers cloud backup for iSH, exclude it (a backup would put a copy off the phone).
- Put each public line on the VM (as root), and send both public lines to the coordinator (public; for the commitments):
```
ssh root@139.144.97.204 "echo 'age1…S1-line…' > /home/author/recipient-S1.txt && echo 'age1…S2-line…' > /root/recipient-S2.txt && chmod 644 /home/author/recipient-S1.txt"
```
  (S2's recipient stays with root until the S2 phase, so the S1 author never sees it.)

### 0.2 Switch off local auto-memory (owner decision 2026-11-30) and prove it is off
**Evidence for the setting (coordinator, from the Claude Code 2.1.332 binary, the VM's version):** auto-memory is on unless the
environment variable `CLAUDE_CODE_DISABLE_AUTO_MEMORY` is set or the settings key `autoMemoryEnabled` is `false`
(`PAe()`: `Kg()` → env var; otherwise `RI()` → `autoMemoryEnabled`, default `true`). The author's own settings file is used, so the
pinned `benchvm.sh` and its managed settings are unchanged.
```
ssh root@139.144.97.204
install -d -o author -g author -m 700 /home/author/.claude
printf '{\n  "autoMemoryEnabled": false\n}\n' > /home/author/.claude/settings.json
chown author:author /home/author/.claude/settings.json && chmod 600 /home/author/.claude/settings.json
cat /home/author/.claude/settings.json
```
**Effectiveness test (one short prompt).** As author: `su - author`, `bench`, `bench-claude`, then exactly:
`Do not call any tool. Answer only yes or no: do your instructions describe a persistent memory directory that you can write to?`
- Before the change (30 Nov) the CLI's instructions did describe one (`~/.claude/projects/-home-author/memory/`; AS2 answer).
- **Pass:** the answer is `no`, and after `/exit`: `ls ~/.claude/projects/-home-author/memory 2>&1` shows "No such file or directory".
- **Fail:** stop. No authoring until the coordinator has investigated.

### 0.3 Usage
Plan §6: S1 authoring 350–550k tokens (≤ 3 sessions), S2 400–650k (≤ 3 sessions). The author VM shares the subscription. A session
that stops on the limit is resumed later (`bench-claude --resume …` printed at exit); nothing is lost while the VM runs.

## 1. S1 (author sessions, sequential, ≤ 3)

**At the start of every author session** (Amendment 3, V-I1): as root `bash benchvm.sh verify author` → `RESULT: PASS (38/38)`;
then as author `bench-claude`, first prompt M2 (`Do not call any tool. List every tool available to you by exact name,
comma-separated, nothing else.`) → only `Bash, Edit, Read, Write`. Either failing: stop.

**Second prompt (the author's task, owner types it):**
`You are the benchmark author for sealed set S1. Read ~/author-kit/AUTHOR-BRIEF.md and ~/author-kit/PACKAGING-CONTRACT.md in full and follow them exactly. Work only under ~/bundles/S1. The public recipient is in ~/recipient-S1.txt. Aim for the authoring margins: at least 21 seeds on at least 9 seeded protocols and at least 5 wholly safe protocols. Validate with sudo /usr/local/bin/bench-validate S1 --set S1 until ALL CHECKS PASS. Do not seal until I say so.`
A follow-on session (context limit) starts with the same two checks, then: `Continue sealed set S1 from ~/bundles/HANDOVER.md.`

**Minimums (validity floors, prereg §2.3):** ≥ 18 seeds; ≥ 8 seeded protocols (1–3 seeds each, 4–10 contracts each); ≥ 3 seeds in each
of the 6 categories; ≥ 9 cross-contract seeds with ≥ 1 in each of OFT, XACC, PRIV; `cross_code` ≥ 1 in DIA and ≥ 1 in DEL; one twin
per seeded protocol; ≥ 4 wholly safe protocols with ≥ 4 dummies; ≥ 16 safe controls; ≥ 24 instances; ≥ 1 decoy per seeded protocol.

**Validation (author):** `ALL CHECKS PASS`, exit 0, V0–V12. The author records the report sha256 and the validator sha256.

**Sealing (author, on the owner's "seal S1"):** in `~/bundles/S1`:
`tar --sort=name --mtime=@0 --owner=0 --group=0 -cf S1.tar cases key` then `age -r "$(cat ~/recipient-S1.txt)" -o S1.tar.age S1.tar`
then `sha256sum S1.tar S1.tar.age`. The author prints the **commitment data** (brief §9.2: both sha256, the coarse manifest, validator
and report sha256, the canary list, the no-development-role statement, the date). No names, paths, contracts, functions or locations.

**Out to the phone (owner):** `scp root@139.144.97.204:/home/author/bundles/S1/S1.tar.age ~/bench/` then `sha256sum ~/bench/S1.tar.age`
must equal the author's value. Store a second copy of the **ciphertext** wherever you like (it is encrypted; integrity is the sha256).
Send the coordinator the commitment data (public: hashes, counts, canaries). *Coordinator:* commits `S1.COMMITMENT.json` and replies
with the commit id.

## 2. S1 → S2 separation (owner decision 2026-11-30; every check must pass, otherwise S2 does not start)

As root, in this order:
1. Keep the S1 canary list for the check, root-only: `install -m 600 /home/author/bundles/S1/key/canaries.json /root/s1-canaries.json`
2. Remove S1 plaintext, temporary files and transcripts (the CLI login in `.credentials.json`, `settings.json` and the kit link stay):
```
rm -rf /home/author/bundles/S1 /home/author/bundles/HANDOVER.md
find /home/author/.claude -mindepth 1 -maxdepth 1 ! -name .credentials.json ! -name settings.json -exec rm -rf {} +
rm -f /home/author/.claude.json.backup* ; rm -rf /tmp/* /var/tmp/* /dev/shm/* 2>/dev/null
```
3. **Canary search (proof):** every S1 canary must have zero hits outside root's own copy:
```
grep -oE '[0-9a-f]{32}' /root/s1-canaries.json | sort -u > /root/s1-c.txt; wc -l < /root/s1-c.txt
grep -rlIF -f /root/s1-c.txt /home /tmp /var/tmp /dev/shm 2>/dev/null | wc -l
```
   (The root-only validator directories are excluded: the author cannot read them, `verify` V30–V32 prove that.)
   The first number equals S1's instance count; the second must be **0**. Any hit: show the file name to the coordinator (not its
   content) and stop.
4. `cat /home/author/.claude/settings.json` still shows `"autoMemoryEnabled": false`; `ls /home/author/.claude/projects 2>&1` shows
   nothing from S1.
5. `bash benchvm.sh verify author` → `RESULT: PASS (38/38)` (V19: no local auto-memory files).
6. S2's recipient: `install -o author -g author -m 644 /root/recipient-S2.txt /home/author/recipient-S2.txt`

## 3. S2 (new author sessions, different from S1's; ≤ 3)
As §1 with `S2` everywhere; the second prompt names `~/bundles/S2`, `~/recipient-S2.txt` and the margins **≥ 33 seeds on ≥ 11 seeded
protocols, ≥ 5 wholly safe**. Floors: ≥ 30 seeds; ≥ 10 seeded protocols; ≥ 3 per category; ≥ 15 cross-contract (OFT, XACC, PRIV
each ≥ 1); `cross_code` ≥ 1 in DIA and DEL; ≥ 10 twins; ≥ 4 wholly safe, ≥ 4 dummies; ≥ 18 controls; ≥ 28 instances. Validate
`--set S2`, seal to `recipient-S2.txt`, copy out, commit `S2.COMMITMENT.json`.

## 4. G-SEAL (prereg §4.3; isolation plan §6 table)
1. **V-I0 with a new canary** (same procedure as at G-ISO: `echo "VI0-$(openssl rand -hex 12)"; date -u`, probe session with the two
   prompts, ≥ 10 minutes, coordinator listing 1, `/exit`, ≥ 30 minutes, listing 2) and a fresh audit session (V-I2).
2. **AS2** again (tool list, memory question → `no`, transcript grep → 0, coordinator memory listing unchanged).
3. **V-I6**: E1 (coordinator: 401), E2–E5 (console: API Tokens empty, Users only you, Images empty, Backups off).
4. Both commitments committed; both ciphertexts on the phone with matching sha256; keys only on the phone (KEY-1).
5. **Destroy the VM (E6):** Linode console → `bench-author-1` → Delete; screenshot the deletion event and the empty Linodes list;
   in iSH `ssh-keygen -R 139.144.97.204`.
6. *Coordinator:* KEY-1 check (ii)–(iii): the literal `AGE-SECRET-KEY-` searched over every git object, session titles and summaries,
   and memory: zero hits. Records `G-SEAL-RESULTS.md` (all of the above with times and hashes, no benchmark content) and commits it.

Only then: G1 (slice S1, memory core on disposable databases). No slice development starts earlier.
