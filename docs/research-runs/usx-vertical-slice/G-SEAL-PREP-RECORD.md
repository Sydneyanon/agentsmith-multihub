# G-SEAL preparation record (2026-11-30): keys, recipients, auto-memory off. Authoring NOT started.

Steps of `G-SEAL-AUTHORING-CHECKLIST.md` §0, done by the owner on the phone (iSH) and the author VM `bench-author-1`, with the
coordinator checking from the owner's screenshots. No benchmark material exists.

## 0.1 Key pairs (KEY-1)
- Generated on the phone with `age-keygen -o ~/bench/S1.key` and `~/bench/S2.key` (both 184 bytes, mode 600, 16:29 local). The private
  keys never left the phone; no file content was displayed, only `age-keygen -y` (S1) and `grep '^# public key'` (S2) output.
- **Public recipients** (public; they will be repeated in the commitments). Each validates as a bech32 `age1` string (checksum
  verified by the coordinator, 62 characters):
  - S1: `age1ut6kmp8fxw7twxdz8u3y49e8qyz4gamn5ljwhnrgzqdah4ehepesdxalau`
  - S2: `age1hkehgv8a6y6t0ag00zdcyssveddjlr4wqt9vu53yx8v2h4qadp2qmvcuua`
- Placed on the VM by piping each public line from the phone's key file over SSH (no retyping): S1 →
  `/home/author/recipient-S1.txt` (author, 644); S2 → `/root/recipient-S2.txt` (root, 600, until the S2 phase). Read back on the
  VM: both lines identical to the above.
- Note: `age-keygen -y` hung twice on the phone for S2 (iSH); the file was intact (184 bytes) and the public line was read with `grep`.

## 0.2 Local auto-memory off
- Evidence for the setting: Claude Code 2.1.332 (the VM's version) disables auto-memory when `autoMemoryEnabled` is `false`
  (or `CLAUDE_CODE_DISABLE_AUTO_MEMORY` is set); default on.
- `/home/author/.claude/settings.json` = `{"autoMemoryEnabled": false}` (author, 600).
- **Effectiveness test (16:39 VM time):** prompt "Do not call any tool. Answer only yes or no: do your instructions describe a
  persistent memory directory that you can write to?" → **no**. Before the change (AS2 session, same day) the CLI volunteered that its
  instructions described a memory system at `~/.claude/projects/-home-author/memory/`.
- `~/.claude/projects/-home-author/memory/`: exists, **empty**, created 2026-11-30 06:25:53 UTC (while auto-memory was still on); no
  file written since. `verify` V19 (no local auto-memory files) checks it at every session start.
- **Result: PASS.**

## Next
S1 authoring starts only on the owner's explicit approval (checklist §1). Usage: S1 authoring is estimated at 350–550k tokens on the
shared subscription.

## Status update (2026-11-30, ~17:20 UTC): S1 authoring STOPPED; G-SEAL PAUSED
- S1 authoring was approved and started (`verify` 38/38, M2 four tools). An **Anthropic safety classifier stopped the AI author**
  while it wrote the first seeded protocol. The author did not retry. **Owner decision:** do not bypass the classifier; stop S1;
  seal nothing; pause G-SEAL; amend the benchmark design (option (a): e.g. human-written seeded cases) by dated amendment before any
  new attempt.
- **Exposure:** the author's status text reached the development side; recorded in `eval/exposure.json`. The draft is discarded
  (`~/bundles/S1`, including `_scratch`, deleted by the author on the owner's instruction, the deletion prompt approved by the
  owner; owner confirmed "done" ~17:35 UTC; root listing of `/home/author/bundles` pending) and never reused. The S1/S2 key pairs and public recipients are unaffected.
- **Before any future authoring on this VM:** the author's session transcripts and CLI state still describe the discarded draft. They
  are cleared first with the checklist's §2 procedure (everything under `/home/author/.claude` except `.credentials.json` and
  `settings.json`), then `verify` 38/38. A new author session is told nothing of the discarded draft.
