# G0 approval record (USX vertical slice)

**Owner approval, verbatim:** "Approve the G0 sheet as written."
**Received:** 2026-11-29 (recorded 09:57 UTC) in the coordinating session, as the owner's own message, after the owner reviewed the
sheet at the exact commit below.

## What was approved (content locked by hash)

Approved commit: `40b524d065285824421a930dc4f5c4e3d212078e` (branch `dev/research-readiness`).

| document (at the approved commit) | sha256 |
|---|---|
| `docs/research-runs/usx-vertical-slice/DECISION-SHEET-G0.md` | `03c902bc8b5fa4bc052e9f08a4874b1c439fed61615324b3f089746184dbf8e4` |
| `docs/research-runs/usx-vertical-slice/PREREGISTRATION.md` | `940fa8b74dad469e726a7d4dd56c66e8208da2444ea8b7e2d223641f9ad2df4e` |
| `docs/research-runs/usx-vertical-slice/ISOLATION-VERIFICATION-PLAN.md` | `7da09c88a74b60fed73c021cac61a507bc58432f681287caada2a47b9f50b24e` |
| `docs/architecture/usx-vertical-slice-plan.md` | `cb6c9811263d6b868409e8949399c4b7de68e3eed6f4f7953b94ccdeb0409f74` |

The decisions taken by this approval are exactly those of the sheet: O1 (K10 as in sheet section B, all added parts), O2–O10 at their
recommended defaults, O11 as already decided (option (b)), the counts and gates of sheet section C, and the boundaries of sheet
section H. From this commit on, the four documents above change only by a dated amendment (prereg §6); the only edits made in this
commit are status lines pointing here.

## When G0 takes effect, and what it does not authorise (sheet sections E, H; isolation plan §9.8)

- **G0 is approved but takes effect only when the author VM passes G-ISO** (V-I0, V-I6 E1–E5, AS2 as amended, benchvm `verify` PASS
  before and after login, M1–M5). Until then the preregistration's parameters are locked but no gate after G0 may start.
- **This approval authorises none of:** benchmark authoring; age key generation; sealing; decryption; any VM creation (author,
  evaluator, judge or adjudicator); any spend. **Each VM needs the owner's explicit approval at creation** within the **$30** cap.
- **Standing:** 4.94M-token ceiling; $0 additional AI API spend; KEY-1 (private keys never enter Claude or reach a development
  credential); no weakening of preregistered criteria to obtain a pass.
- **Still open, not affected by G0:** G-ENF (AT-ENF must pass completely; A7 and A9 pending until S4/S0); G-ISO.
