# Change log: revision 4 of the USX vertical-slice plan and preregistration

> **No implementation, benchmark authoring, sealed-material creation or access, evaluation, migration, deployment, push or freeze
> occurred.** Revision 4 edits documents only: `PREREGISTRATION.md` ("prereg"), `docs/architecture/usx-vertical-slice-plan.md`
> ("plan"), a revision note in `ISOLATION-OPTIONS.md`, the new `ISOLATION-VERIFICATION-PLAN.md` and this file. No code, sealed case,
> bundle, key, account, user, token, VM, firewall, environment, database or production system was created, read or changed; no
> provider API was called; nothing was spent. `eval/heldout*`, benchmark-b and heldout5 were not read.
> `docs/architecture/system-understanding-plan.md`, `security-knowledge-library-design.md` and `apex-weirdness-improvement-plan.md` were
> not edited. **Every document stays DRAFT; the prereg is NOT FROZEN.**
>
> Branch `prereg-revision-4`, from `1cfdb73`, 2026-11-29. Inputs: the prereg, `ISOLATION-OPTIONS.md` and `CHANGELOG-revision-3.md`
> (B11, K10, AS1–AS6, §9), the plan, `CHANGELOG-revision-2.md` (owner decisions D1–D7, K1–K9), the commit message of `6844a7c`
> (revision 1 owner amendments), `deploy/tools/tools.lock.json` (download hosts, read only); the owner's decisions and the coordinator's
> analysis of 2026-11-29.

## 1. Owner decisions applied

| # | decision | applied as | where |
|---|---|---|---|
| 1 (**B-COND**) | Isolation: **Option B, conditionally**; no authoring or sealed-material creation until V-I0 and V-I6 pass; AS2 verified; never the shared account; any failure → stop, present A2 | G-ISO, G-SEAL and P-ISO now require V-I0, V-I6 and AS2 (re-checked at sealing and before each decryption); the owner creates, operates and destroys the VMs in the web console under a benchmark-only login; the coordinator-token route is withdrawn; the development-side Linode credential is shown failing or blind (V-I6 E1); AS2 needs `/account-memory` shown OFF, else failed; V-I0 is a canary probe listed during and after the session; phone instructions (a)–(d); stop → A2 rule | prereg §2.1, §2.9, §4.0, §4.2, §4.3, §9; `ISOLATION-VERIFICATION-PLAN.md`; plan S0, §10, §13; `ISOLATION-OPTIONS.md` header |
| 1 (**KEY-1**) | the private age key is never pasted into a Claude session or exposed to development credentials, as a rule with a check | rule KEY-1 with checks (i) VM grep, (ii) canary grep of the prefix `AGE-SECRET-KEY-`, (iii) memory previews; PROPOSED: the owner runs `age -d` as root and the key file is root-only and deleted after use | prereg §2.9, §4.2 step 2; `ISOLATION-VERIFICATION-PLAN.md` §5.4 |
| 2 (**COST-4**) | 4.94M tokens as the maximum ceiling; per-step ceilings; stop and report projected overruns; no new paid AI services; $25/month API budget preserved; VMs capped at $30 with owner approval before any spend | cost section rewritten: tokens by step (2.76–4.94M) and by arm; isolation breakdown 117–256k; money by VM, hours and transfer ($4.31–$11.23 expected, ≤ $12.96 with contingency, cap $30) | plan §6, RK29; prereg §9 |
| 3 (**K10**) | principle accepted, threshold pending | PROPOSED threshold: EX1–EX6 (compiled; deployed from the derived recipe; honest smoke check; X = 3 of 3 broad campaigns; Y = 80% of handler selectors with a non-reverting call; twins: the fixed code executed) and ES1–ES3 for code-reading arms; every F arm needs `max(floor, ⌈0.9·|V|⌉)` exercised controls and ≥ 12 / 14 clusters; 100% on the D set; otherwise INCONCLUSIVE, never passed; an observed alarm still fails; justification with 95% bounds | prereg §3.6, §3.6.1, §3.9, §3.10 rows 4b, 9b; plan RK28 |
| 4 (**K3**) | confirmed | exact wording P1–P4: any baseline record identifying a class in `K(s)` at a function of `F_ess(s)` counts as pointed at, whatever its later outcome; no later event erases it; the baseline must have compiled the instance, else the seed is in neither `PA_B` nor `NP_B` | prereg §3.3 |
| — | the final decision table | every owner decision of revisions 1–4 with its section reference, plus the items still open before G0 | prereg §9.1, §9.2 |

## 2. Changes by section (old → new)

| section | old (revision 3) | new (revision 4) |
|---|---|---|
| prereg §3.3 | "Pointed at … (a), (b), (c)"; NP excludes uncompiled instances | P1 compile condition; P2 record condition with "relevant functions" = `F_ess(s)` and "matching class" = `K(s)`; P3 outcome-independence listing every later outcome; P4 records only |
| prereg §3.6 | exercised = "recipe deployed and at least one campaign completed" (X, C, P) / "acquisition and compile" (B, E_e); minimum only for arm C | exercised per §3.6.1; the minimum applies to every F arm |
| prereg §3.10 | rows 1b and 6b (`|Ctrl_ex(C, S)|` below the floor) placed before the failure rows | rows **4b** and **9b**, placed after every row that can give FAIL, applying to every F arm; rows 2 and 8 state that an observed alarm fails regardless of exercise |
| prereg §3.9 | A2 minimum n "`|Ctrl_ex(C, S1)|` ≥ 16 / 18"; A2-D "D set" | every F arm, `max(16 or 18, ⌈0.9·|V|⌉)` and 12 / 14 clusters; A2-D needs 100% exercise |
| prereg §4.3 | G-ISO: V-I0, V-I1, V-I2, V-I5, V-I6 for "the option chosen" | G-ISO before any authoring **and sealed-material creation**: V-I0, V-I6, AS2 plus V-I1, V-I2, V-I5; failure → stop, A2; G-SEAL re-checks V-I0, V-I6, AS2 before the ciphertext leaves; P-ISO adds them before each decryption |
| prereg §9 | B1–B11 "decisions the owner must make" | §9.1 the decisions taken (R1-a–d, D1–D7, K1–K9, FP, B-COND, KEY-1, COST-4, K10 principle); §9.2 still open (O1–O10) |
| prereg §10 | 8 items | items 8–10 added or extended (AS2 setting, CLI hosts and phone apps, forge per-selector metrics and engine records for K10) |
| plan §6 | 2.75–4.94M against a 4.60M ceiling; isolation 113–256k; money $4.31–$11.23 | 2.76–4.94M against the 4.94M ceiling (4k headroom); isolation 117–256k by check; money table by VM, elapsed and machine hours, transfer and other items |
| plan §13 | B "recommended"; V-I0 "fresh random probe string"; V-I6 "created by the owner, or revoked before authoring" | B chosen conditionally; V-I0 canary procedure; V-I6 evidence E1–E6, coordinator never creates VMs; new AS2 row |

## 3. Consistency checks

| check | result |
|---|---|
| token total, upper bounds | 180 + 256 + 550 + 650 + 120 + 120 + 350 + 450 + 500 + 450 + 470 + 200 + 150 + 240 + 250 = **4,936k ≤ 4,940k**. Consistent |
| token total, lower bounds | 100 + 117 + 350 + 400 + 60 + 60 + 200 + 250 + 300 + 250 + 260 + 100 + 80 + 110 + 120 = **2,757k** |
| isolation breakdown | 20 + 24 + 24 + 4 + 6 + 9 + 30 = 117k; 40 + 48 + 40 + 8 + 12 + 18 + 90 = 256k. Consistent with plan §6.1 |
| VM money | 72–168 h, 24–72 h, 24–72 h at $0.036/h = $2.59–$6.05, $0.86–$2.59, $0.86–$2.59; sum $4.31–$11.23; contingency 48 h = $1.73; ≤ $12.96 < $30 (≈ 833 VM-hours). Consistent |
| K10 minimum versus §2.3 | at the floors (16 / 18 valid) the minimum equals the floor (all controls); at the authoring margins (S1: 9 + 5 + 5 = 19 valid; S2: 11 + 5 + 5 = 21) it is 18 / 19; never below the floors. Consistent |
| K10 bounds | `1 − 0.05^(1/k)`: 5 → 45.1%, 8 → 31.2%, 16 → 17.1%, 18 → 15.3%, 34 → 8.4%; clusters 12 → 22.1%, 14 → 19.3%, 26 → 10.9%; `(0.9)^k`: 0.59 (k = 5), 0.19 (16), 0.15 (18). Recomputed; consistent with §3.6 and §3.11 |
| decision-table order | a shortfall can only turn a would-be pass into INCONCLUSIVE: rows 2–4 (S1) and 6–9 (S2) come first; row 5 now reads "rows 1–4b do not apply". G6 still applies rows P and 1–5 (4b included) |
| K3 versus Appendix A.2 | E-ALLOW rejections never remove a record from `PA_B` (A.2); P3 lists `allowlist_violation` explicitly. Consistent |

## 4. What did not change

Categories, counts and every threshold of §3.9 other than the K10 minimum; strict matching; FDP and FPR_ctrl definitions and the
10% cap; K1 strictness; E-ALLOW and AT-ENF; Option A key custody (one owner-held key pair per set); the sandbox; the out-of-scope
list; the analysis in `ISOLATION-OPTIONS.md` (only a header note added).

## 5. Coordinator inputs adopted

The development-side Linode credential is treated as a development-side credential (V-I6 E1); the owner operates the VMs in the web
console (prefer a separate Linode account); V-I0 as a canary probe with `list_sessions` (`mine`) searched for the canary, Remote
Control off, re-checked at sealing; AS2 through `/account-memory` OFF, verified, else failed.

## 6. What remains unresolved

1. **G0 has not happened.** Everything is DRAFT; nothing may start, and no benchmark material may be created, before G0 and G-ISO.
2. **K10 threshold** (prereg §3.6.1; O1): X = 3 of 3, Y = 80%, `max(floor, ⌈0.9·|V|⌉)`, cluster floors, 100% on the D set are
   PROPOSED and need the owner's approval before G0.
3. **The owner-run decryption step** under Option B (prereg §2.9, §4.2 step 2; O2): PROPOSED.
4. **Provider login** (O9): a separate Linode account (recommended) or a restricted user (then every unrestricted token of that account
   must be revoked); the owner creates it; whether the console offers billing alerts or a spending limit is UNVERIFIED.
5. **AS1** is decided only by V-I0 on a real VM; **AS2** depends on `/account-memory` existing and displaying its state (UNVERIFIED);
   either failing means A2, whose cost (AS3) is UNKNOWN.
6. **AS5**: every phone app and command in `ISOLATION-VERIFICATION-PLAN.md` §5 is UNVERIFIED (Termux and `pkg install age`; Termius,
   Blink, JuiceSSH; a-Shell or iSH for `age` on iOS). If no `age-keygen` runs on the owner's phone, the work stops for the owner.
7. **AS6**: the CLI's exact login, refresh, API and telemetry hosts, and whether the CLI works with telemetry blocked; the on-VM egress
   filter does not exist yet (S0 script).
8. **K10 measurement prerequisites**: whether forge 1.5.1 reports per-selector calls and reverts (else handler counters at G3), and
   whether every engine records its analysed contracts (ES2); both checked on the D set before G3.
9. **Headroom**: 4k tokens under 4.94M at the upper bounds; the optional Fable reviews fit only by lowering other ceilings; the
   measured tokens of revisions 1–4 against the first S0 row (100–180k) are held by the coordinator, not known here.
10. Carried over from revision 3: AT-ENF T0 (forge trace frames); E-ALLOW designed, not built; the cost of a full transcript canary
    grep; ciphertext size and transfer path (push with a deploy key or phone pull); USX parameters, the LayerZero endpoint mock, forge
    behaviour items, per-session token records, campaign throughput (prereg §10; plan §11).
11. Open owner choices O3–O8 (ciphertext storage, author model, optional reviews, tier-1 noise, counts and gates, G-D4) and O10 (each
    VM's approval).

## 7. Owner decisions after revision 4 (2026-11-29)

1. **Isolation:** Option B conditionally supported, including a separate Linode account, but **not created yet**. The owner uses an
   **iPhone**. Order, binding:
   1. phone setup proven first, with no spending: SSH app works; an iPhone app generates and protects an `age` key; encryption and
      decryption tested on **dummy files only**; the private key never enters Claude;
   2. only then: consider the separate account and the first VM (owner approval, within the $30 cap);
   3. V-I0 session-visibility probe; 4. V-I6 credential separation; 5. AS2 account memory off;
   6. destroy the test VM if any check fails (then Option A2);
   7. only after all pass: seek approval for the remaining infrastructure and the freeze.
2. **K10 accepted** as proposed (§3.6.1). Insufficient control exercise is INCONCLUSIVE, never a pass; zero alarms is reported only as
   "below the 95% bound", never as a zero false-positive rate.
3. **Budget:** 4.94M tokens maximum, unchanged; the optional Fable reviews are **not** funded by raising it; $30 maximum infrastructure
   spend; $0 additional AI API spend for this slice. About 1.1M tokens have already been spent on planning this slice; further planning
   is to be kept to a minimum before an actual result.
4. **No benchmark material** until all isolation checks pass and the owner approves the freeze.
