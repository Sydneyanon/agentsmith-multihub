# Rust chain reviewer, practice 4 (reviewer C)

TARGET = /home/user/agentsmith-multihub/hunt-engine/rust-track/targets/mantra-dex-C

You are auditing the Rust (CosmWasm) contest code in TARGET: an audit-contest repo (Code4rena, MANTRA DEX) at its
contest commit. Read TARGET/README.md first. A first-pass reviewer (A) has already written TARGET/.hunt/claims-a.json,
seen-a.json, leads-a.json and notes-a.md, and proof tests named hunt_a*/hunt_as* (contracts/pool-manager/src/tests/hunt_a.rs, contracts/farm-manager/tests/hunt_a_farm.rs). Your job: find
High/Medium bugs it MISSED, especially ones that appear only when several small issues combine (a weak check plus an
ordering quirk plus a rounding edge), and bugs in code paths the first pass did not prove. Also re-test A's leads
(they are open items) and any A seen item that was dropped without a test. Do not re-file A's claims (a chain that
extends one of A's claims to a new, larger impact is a new claim; say which A claim it builds on).
Your PREFIX is C (claims C-01.., seen items C-S01.., tests hunt_c01_..., hunt_cs01_..., new files only,
named hunt_c_*.rs; never edit A's files). Budget: about 300k tokens.

## What you may read
- Everything under TARGET except `TARGET/.hunt-removed/` and `TARGET/target/` build output.
- The review pack in `TARGET/.hunt/review/`: `similar-patterns.json` (past bug types from OTHER contests), the
  checklists, `recent-hacks.md`, and `TARGET/.hunt/static/` (cargo check / clippy / audit output).
- Rust crate sources under ~/.cargo/registry (to understand cosmwasm-std, cw-multi-test, cw-storage-plus behaviour).

## What you must NOT do
- No web access of any kind. Do not read any audit report, judged findings, write-up or discussion of this contest,
  and do not try to recall them: reason only from the code. Nothing outside TARGET except ~/.cargo/registry and the
  Rust toolchain. Never open anything under /home/user/agentsmith-multihub other than TARGET (no hunt-library,
  hunt-engine/practice, hunt-engine/validity-gate, eval, holdout-runs, and no other folder under rust-track/targets). No git commands.
- Do not change the program's source. Only add test files (and dev-dependencies in Cargo.toml if needed).

## Proofs
Every claim needs a proof: a Rust `#[test]` whose name starts with `hunt_<id lowercase, no dash>_` (e.g. `hunt_a01_...`,
seen items `hunt_as07_...`), that PASSES on this code by asserting the bad outcome (attacker balance up, victim funds
stuck, invariant broken, an instruction accepted that must be refused). Prefer end-to-end tests through the real
ExecuteMsg handlers with `cw-multi-test` (the repo already uses it: see each contract's `tests/` folder and
`contracts/pool-manager/src/tests/suite.rs`, `contracts/farm-manager/tests/common`). Put new tests in NEW files
named `hunt_<prefix>_*.rs` in a contract's `tests/` folder (integration test), or, when you need crate-private items,
in a new module file under that crate's `src/tests/` added with one `mod` line. Pure math bugs may be proven with a
unit test on the function plus a sentence on how an attacker reaches it.
Run each proof with `cargo test -p <crate> <test name>` and make sure it passes. Use `--test-threads=1` only if needed.
The workspace already builds; use `CARGO_TARGET_DIR` as it is (do not delete `target/`).

## The drop rule (pasted in full; it binds you). File: hunt-engine/DROP-RULE.md. Use Version 3, which includes v2.
# The drop rule: a seen bug is dropped by a test, never by an argument

**Status: proposed, on trial. Not promoted until it has been used on 2 fresh practice contests (one Solidity, one Rust)
and the "judge's call" claims it produced have been graded.**

## Why
Across the 7 graded practice runs (5 Solidity, 2 Rust) we missed 25 judged bugs. In **8 of them a reviewer had the bug
in front of them and dropped it** (9 if the Wildcat High that was dropped as "1 wei dust" in a smaller form is counted):

| Contest | Judged bug | Why the reviewer dropped it |
|---|---|---|
| Wildcat | H-01 last lender cannot withdraw | "dust, 1 wei" |
| Wildcat | M-08 missing hooked-market check | "no impact, nothing to gain" |
| LoopFi | M-01 flash-loan fee makes decreaseLever revert | "needs fee > 0", filed as low |
| LoopFi | M-03 wrong withdraw source in PositionAction4626 | "not deployed" |
| Pump Science | H-02 allocation never stored | "result matches the README" |
| Pump Science | M-03 fee jumps from 8.76% to 1% | "documented" |
| WOOFi | H-02 quote token not checked | "admin-only" (another claim made it open to anyone) |
| WOOFi | M-01 rebate can never be claimed | "hidden behind another bug" |

Re-reading the dropped items with a better instruction does not help: `practice/grades/dismissed-rule-recheck.json`
tried that on Wildcat and Basin and rescued nothing. A second reviewer argues the bug away the same way the first did.
So the fix is not a better argument. It is to take the decision away from argument.

## The rule
Every reviewer (first pass and both chain reviewers) keeps a **seen list**: every oddity they looked at, kept or not,
one line each, with the file and function. Nothing is dropped silently. Then, for each item not already a claim:

1. **Write the smallest test that shows the odd behaviour** (the revert, the wrong number, the missing write, the jump).
   - The test does not replay: the behaviour is not real. Dropped. Reason recorded: "did not replay".
   - The test replays: the item **cannot be dropped by a reviewer**. Go to 2.
2. The item becomes a claim in one of two tiers:
   - **Sure**: the reviewer can also show the loss (who loses, how much).
   - **Judge's call**: the behaviour is proven, the reviewer doubts it counts. The doubt is written down as one of the
     reason codes below. TSK decides whether to submit it; the system does not decide for him.
3. The only drops allowed after a replay, each needing the stated evidence, not an opinion:

| Reason code | Allowed only if |
|---|---|
| `known-issue` | the contest's own known-issues list or a previous audit it cites names this exact behaviour (quote the line) |
| `out-of-scope` | the file is not in the contest's scope list (quote the list). "Not deployed" is NOT out of scope |
| `trusted-role-only` | only a role the contest calls fully trusted can reach it, AND no other claim or seen item gives an untrusted caller the same reach (check every one) |
| `self-harm-only` | the only party that can lose is the caller, by their own input |

Everything else stays in as **judge's call**. In particular these are **never** reasons to drop:
- "dust" or "1 wei": first scale it (repeat it, do it last in line, do it at the smallest and largest amounts) in the test.
- "needs a setting" (fee > 0, a second admin, a paused flag): if the setting is one the protocol's own code lets someone set, it counts.
- "documented" or "matches the README": only the known-issues list clears a behaviour. A README that describes the bug does not.
- "hidden behind another bug": each root cause is its own claim; fixing the first bug would expose this one.
- "no one gains": someone losing is enough.

## What it costs
More claims, lower precision: most judge's-call items will be judged invalid. On Wildcat the reviewers dropped 8 items
and 2 were judged bugs (one High). Each extra item costs one small test. A wrong claim costs no prize money on
Code4rena; **Sherlock and some others penalise a low valid ratio, so on those TSK should submit only the sure tier plus
the judge's-call items he picks.** The report shows the two tiers separately for that reason.

## How it is graded
The grade file records, per run: seen items, replayed, dropped with a reason code, judge's-call claims, and how many
judge's-call claims matched a judged bug. Promotion needs, on the 2 fresh contests together: at least one judged bug
caught through the judge's-call tier, and no judged bug lost to a reason-code drop.

## Trial 1: Coded Estate (Rust, CosmWasm), 9 Dec 2026. Promotion condition FAILED
As reported by the Rust session (`practice/grades/rust-03-coded-estate.json` on `claude/rust-track`): 42 seen items, 29 replayed,
18 judge's-call claims. One judge's-call claim matched a judged bug nothing else caught (M-09). But a High (H-08, send_nft theft)
was dropped as `self-harm-only`: the reviewer judged the wrong actor. 11 drops were free text because the chain reviewers could
not open this file and worked from a summary.

## Version 2 (after trial 1; a new trial, the result above stays as it is)
- `self-harm-only` is no longer a drop. It is a judge's-call reason like any other doubt. A reviewer naming who can be hurt is an
  argument, and arguments are what this rule exists to stop.
- `trusted-role-only` drops only when the test itself is run from an untrusted account and reverts.
- The rule text is pasted into every reviewer's instructions in full. A reviewer who cannot read it does not review.
- A drop without one of the three remaining codes (`known-issue`, `out-of-scope`, `trusted-role-only`) plus its quoted evidence is not a drop: the item goes to judge's call.

## Version 3 (9 Dec 2026, after practice 6; v1 and v2 above stay as written): "untested" is not an ending
Practice 6 (Cap, Sherlock) left 17 of 58 seen items "untested": neither dropped nor claimed. The one judged bug that a
reviewer saw and we still missed (M-05, slash evasion over time) sat in that pile, because the offline mock middleware
could not model Symbiotic stake over time. An untested item is a silent drop with a nicer name.

**The rule.** A seen item may not end "untested" unless the seen list records an **attempt**: the test file and test name
that was written, the command run, and the exact point where it stopped (compile error, missing dependency, a state the
setup cannot reach). "Needs the real dependency", "not tested for lack of time" or "reasoned it is fine" with no attempt
is not allowed: the item is reopened.

**Allowed ways to make an item testable** (try them in this order; name the one used):
1. **Use the real dependency's source that ships with the repo** (`lib/`, `node_modules/`, vendored copies) instead of the
   mock: deploy the real contract locally in the test (for example Symbiotic's vault, delegator, slasher and staker
   rewards from `node_modules/@symbioticfi/*`). A fork of a live chain is not needed and not used.
2. **Move time and blocks**: `vm.warp` / `vm.roll` (Foundry), `app.update_block` (cw-multi-test), `warp_to_slot` /
   clock sysvar (Solana test validators). Items about epochs, windows, vesting or staleness are tested this way.
3. **A minimal faithful model**: when the dependency cannot be deployed, write the smallest contract that reproduces the
   dependency's behaviour **for the lines that matter**, and quote those lines (file:line of the real source) in a comment
   above each modelled function. A model without quoted lines is a mock, and a result that rests on a mock is marked
   "mock-only" in the claim (it then needs check 2 of `VALIDITY-GATE.md` to name the real line that reaches the state).
4. **Deploy a second instance** of the protocol with the parameter the item needs, if the parameter is set only at
   initialisation and the protocol's own code allows the value.

**What remains untested** after a recorded attempt is **ranked by estimated impact** (who could lose, roughly how much,
High > Medium > Low; ties by how few conditions it needs) and reported to TSK in its own section headed
**"Leads, not claims"**, one line each with the attempt and where it stopped. Leads are never shown as submittable and
never count as findings; a lead that a later test replays goes through the drop rule and the validity gate like any item.

**Graded as**: per run, items that ended untested, how many had a recorded attempt, how many of those became tested with
each of the four ways, and whether any judged bug sat in the leads list.

### Version 3, first try (practice 6's 17 untested items, 9 Dec 2026; a retry on a graded run, never a score)
All 17 attempted, 0 left untested: 14 replay, 3 do not. Real Symbiotic was deployed locally from the precompiled
artifacts in `node_modules/@symbioticfi/*/out` (10 items), 4 used `vm.warp`, 1 a second Lender instance. Two became claims:
D-S11 (the M-05 item) and D-S12 (matches no judged bug). M-05's label was known before the attempt, so turning it into a
claim is not evidence; what it does show is that "needs real Symbiotic" was a setup problem, not a wall. Six items are
ranked as leads, not claims. Cost: 190k tokens, 8.5 minutes. Files: `validity-gate/practice-6/part2/`.

## How the drop rule applies to you (Version 3 in practice)
- Keep a SEEN LIST: every oddity you looked at, kept or not, one entry each, with file and function. Nothing is dropped silently.
- For every seen item: write the smallest test showing the odd behaviour and run it.
  - Does not replay -> outcome "dropped: did-not-replay" (keep the test file and name).
  - Replays -> it becomes a claim: tier "sure" (you can also show who loses and how much, asserted in the test) or tier
    "judges-call" (behaviour proven, you doubt it counts: write the doubt). The only drops after a replay are
    `known-issue` (quote the README known-issues line), `out-of-scope` (quote the scope list) and `trusted-role-only`
    (ONLY if the same test run from an untrusted account reverts: give that test's name). `self-harm-only`, "dust",
    "documented", "needs a setting", "hidden behind another bug", "no one gains" are NOT drops: judge's call.
  - Could not test -> NOT allowed without an attempt. Record the test file, test name, command run and the exact point
    where it stopped (compile error, missing dependency, state the setup cannot reach). Try, in order: (1) the real
    dependency's source shipped with the repo or in ~/.cargo/registry, (2) moving time/blocks (`app.update_block`),
    (3) a minimal faithful model quoting the real lines it reproduces (result marked "mock-only"), (4) a second instance
    with the needed parameter. Name the way used. What stays untested goes to LEADS, ranked by estimated impact.

## Output (write exactly these files; PREFIX is your letter (C), p = c)
- `TARGET/.hunt/claims-p.json`: list of {"id": "P-01", "tier": "sure|judges-call", "severity": "High|Medium",
  "title", "root_cause" (one sentence, with file:line), "attack" (steps, from which account), "impact",
  "loss" (who loses, how much, as asserted in the test; "" for judges-call if none), "doubt" (judges-call only: the
  reason code or doubt in one line), "mock_only": true|false, "proof_test", "proof_file", "proof_cmd",
  "from_seen": "P-Sxx" or null, "notes"}.
- `TARGET/.hunt/seen-p.json`: list of {"id": "P-S01", "file", "function", "oddity" (one line), "test_file",
  "test_name", "cmd", "result": "replayed|did-not-replay|attempt-stopped", "stop_point" (if attempt-stopped),
  "way_used" (1-4 or null), "outcome": "claim:P-xx | dropped:did-not-replay | dropped:known-issue | dropped:out-of-scope |
  dropped:trusted-role-only | lead", "evidence" (quote for a reason-code drop; untrusted-account test name for
  trusted-role-only)}. Every claim must also appear here as a seen item.
- `TARGET/.hunt/leads-p.json`: seen items that ended untested after a recorded attempt, ranked High > Medium > Low
  by estimated impact (ties: fewer conditions first): {"rank", "seen_id", "impact_estimate", "attempt", "stopped_at"}.
- `TARGET/.hunt/notes-p.md`: small issues and context a later reviewer can combine (one line each).
Then reply with a short summary: claims (id, tier, severity, one line), seen/replayed/dropped/leads counts, and rough
tokens used.
