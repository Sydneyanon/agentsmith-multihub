# G0 decision sheet: every open benchmark parameter, with the recommended default (2026-11-29)

**Purpose.** The owner asked to stop approving one question at a time, and to see the **complete list of recommended defaults
together** before treating every benchmark parameter as approved. This sheet is that list. **Nothing here is approved until the owner
says so**; approving it is G0 (prereg §4.3), which freezes `PREREGISTRATION.md` and the plan. Every row cites where the exact rule is
written. Nothing is newly proposed here: each default is the prereg's existing recommendation, unchanged, except where a row says
otherwise. No row weakens a preregistered criterion.

**Standing, not open (restated so the sheet is complete):** 4.94M-token ceiling (COST-4); $30 VM cap; $0 additional AI API spend;
private keys never enter Claude (KEY-1); no authoring before isolation passes (B-COND, amended by ISOLATION-VERIFICATION-PLAN §9);
no weakening of preregistered criteria to obtain a pass; K1–K9, FP, K3 wording, K10 principle as already decided (prereg §9.1).

## A. Decisions the owner still has to take (prereg §9.2, O1–O10)

| # | decision | recommended default | where | what changes if declined |
|---|---|---|---|---|
| **O1** | **K10 control-exercise threshold** | see section B: it matches the owner's recorded requirement (≥ 90% of valid controls, floors 16 / 18, else INCONCLUSIVE) and adds four stricter conditions | prereg §3.6.1, §3.9 A2 rows, §3.10 rows 4b/9b | G0 cannot happen without a K10 threshold |
| **O2** | key decryption under Option B is run **by the owner as root** on the evaluator VM (the key file copied from the phone, root-only, `shred` after use) | approve | prereg §2.9, §4.2 step 2; isolation plan §5.4 | someone else would need the key; not compatible with KEY-1 as written |
| **O3** | ciphertext storage | the owner's own storage, plus the push-only sealed store of plan §13.1 | plan §13.1 | a single copy; losing it makes a set INCONCLUSIVE |
| **O4** | author model | **Opus 5.5** | plan §6 | Fable 5.2 would cost more of the 4.94M ceiling |
| **O5** | optional Fable 5.2 reviews | **none** (the owner said: do not raise the ceiling for optional Fable reviews). Each would need its own yes and fits only by lowering other ceilings | plan §6 | — |
| **O6** | tier-1 noise | reported only (no gate) | prereg §3.6 | a gate would add a pass condition not yet defined |
| **O7** | the counts of §2.3 and the gates of §3.9 | **as written** (summary in section C) | prereg §2.3, §3.9, §3.10 | each changed number would need a dated amendment before G0 |
| **O8** | G-D4: run USX's and the sealed sets' Solidity in the no-network sandbox (`forge test` only) | approve, limited to USX, the D set, EX01, S1 and S2 | prereg §4.3 | no evaluation can run |
| **O9** | provider login | **separate Linode account** (already created and used for bench-test-1) | isolation plan §5.1 | — |
| **O10** | approval of each VM and its spend within the $30 cap | **the owner approves each VM at creation** (unchanged; the next VM is the author VM, per the owner's Move 3) | isolation plan §5.1 step 4 | — |

## B. K10 in full (O1): what the owner recorded vs. what the prereg adds

The owner's recorded requirement: **at least 90% of valid controls; at least 16 / 18 controls per set; otherwise inconclusive.** The
prereg's formula is exactly that, plus four stricter conditions. Nothing in it can turn a failure into a pass.

| part | rule | in the owner's recorded requirement? |
|---|---|---|
| minimum per F arm and set | `|Ctrl_ex(a,S)| ≥ max(16 or 18, ⌈0.9·|V(S)|⌉)` | **yes** (this is the requirement, stated as a formula) |
| otherwise | A2 is **INCONCLUSIVE, never passed**; an observed alarm still **fails** first | **yes** |
| cluster floor | ≥ 12 (S1) / ≥ 14 (S2) exercised clusters per F arm, so 16 controls cannot all come from a few near-identical protocols | **added by the prereg**: approve or strike |
| what "exercised" means (execution arms) | EX1 compiled; EX2 deployed from the code-derived recipe; EX3 honest smoke check passed; EX4 **3 of 3** broad campaigns completed; EX5 **≥ 80%** of handler selectors received a non-reverting call; EX6 (twins) the fixed code was executed | **added by the prereg**: approve or strike. EX5 is now **measurable**: forge 1.5.1 reports per-selector calls and reverts in its JSON, deterministic under a fixed seed (tested 2026-11-29; section D) |
| what "exercised" means (code-reading arms) | ES1 compiled; ES2 run completed and every protocol contract listed as analysed; ES3 every scheduled reproduction reached an outcome | **added by the prereg**: approve or strike |
| D set | every F arm exercises **100%** of D-set controls before G5 (the D set is open and never counted) | **added by the prereg**: approve or strike |
| no re-runs | nothing is re-run to reach the minimum (only the crash restart) | **added by the prereg**: approve or strike |

**Recommendation:** approve all of it. Every added part makes a zero-alarm result harder to obtain, not easier. Striking a part
removes protection; it never lowers a pass bar.

## C. The counts and gates being frozen (O7, summary; the prereg text is authoritative)

| | S1 | S2 |
|---|---|---|
| seeds | ≥ 18 (authoring target ≥ 21) | ≥ 30 (target ≥ 33) |
| seeded protocols | ≥ 8 (target ≥ 9) | ≥ 10 (target ≥ 11) |
| cross-contract seeds | ≥ ⌈0.5 n⌉, ≥ 1 in each of OFT, XACC, PRIV | same |
| wholly safe protocols / safe-control instances | ≥ 4 / ≥ 16 | ≥ 4 / ≥ 18 |
| recall gate (arm C) | strict matches ≥ 50% (and ≥ 50% of cross-contract) | ≥ 50% (primary endpoint), +30 points over the baseline, ≥ 4 beyond the baseline's reach, McNemar p < 0.05 |
| false positives | zero alarms on exercised controls in every F arm, and FDP ≤ 10% for arm C | same |
| other | A1-R re-run; A3 pooled ≥ 2; A4 = exact-key reuse verified (never a learning claim) | |

## D. What is now technically ready (evidence from 2026-11-29, sandbox, no VM, no spend)

| prerequisite | status | evidence |
|---|---|---|
| AT-ENF **T0**: forge 1.5.1 `--json -vvvv` traces contain cheatcode frames with full calldata | **PASS** | `deal` frame `0xc88a5e6d` + target + amount; `prank` `0xca669fa7` + address. Note: under `prank`, the trace's `caller` is the real caller, so E-ALLOW reconstructs `msg.sender` from the prank frames |
| EX5 measurement: per-selector calls and reverts | **PASS** | `kind.Invariant.metrics` per `Contract.selector`: calls, reverts, discards; identical across 3 runs with `[fuzz] seed` set |
| E-ALLOW module and AT-ENF suite (K8, G-ENF) | in progress | results reported separately when the run completes |
| network lock for the VM script (benchvm/2) | **PASS (container test)** | 26/26 checks locked; direct egress blocked for the session user and root; allowed host via proxy OK, `example.com` refused (403); unlock and tampering detected (`deploy/bench-vm/tests/RESULT-lock-test-2026-11-29.log`). First real run on the author VM |

## E. The author VM plan (Move 3; ready, not started)

1. Owner creates **one** VM (`bench-author-1`, Nanode or 2 GB as the authoring load needs; the cost question first, O10) in the
   separate Linode account; Backups off.
2. On the VM: download the pinned `benchvm.sh` (benchvm/2; commit + sha256 in ISOLATION-VERIFICATION-PLAN §9.4), `setup author`, `lock`,
   `verify author` → `RESULT: PASS`; log in through `bench-claude` (under the lock); `verify` again → PASS.
3. Manual checks M1–M5; V-I0 canary probe; coordinator runs E1 and the AS2 memory comparison.
4. **All pass → G-ISO passes.** Only then: the owner generates the S1/S2 age key pairs on the phone; authoring may begin, after G0.
   **Any failed or unverifiable check → the VM and anything on it are destroyed, then A2** (owner's Move 3 rule; no further test VMs).
5. Expected owner time: about 20–30 minutes (one download, four commands, one login, the probe).

## F. How to answer

Reply with one of:
- **"Approve the G0 sheet as written"**: every row of A at its default, K10 as in B with all added parts, counts and gates as in C.
  Takes effect as G0 only when the author VM passes isolation (E step 4); until then the prereg stays DRAFT.
- Or name the rows you change or strike (for example "O1 without the cluster floor"). A change that would weaken a preregistered
  criterion is shown back to you with its consequence before it is recorded.
