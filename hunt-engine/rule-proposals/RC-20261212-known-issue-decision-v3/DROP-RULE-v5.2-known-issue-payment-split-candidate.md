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

## Trial 2: Rust practice 4 (Code4rena 2024-11-mantra-dex, CosmWasm), 9 Dec 2026, Version 3: promotion condition HELD (memory risk high)
Full rule text pasted into all three reviewers (A opus, B opus, C fable). 40 seen items, 36 replayed, 33 claims (7 sure,
26 judge's call). Drops: 2 did-not-replay, 1 known-issue (quoted), 3 trusted-role-only (two of them, A-S18 and A-S19, were
re-opened by the chain reviewers as judge's call; none is a judged bug). **No judged bug lost to a reason-code drop.**
**10 judged bugs were caught only through the judge's-call tier** (H-02, H-03, H-04, H-08, H-10, H-11, M-07, M-09, M-13,
M-16). Version 3: A ended with one lead (A-S21, claim gas growth) after a recorded attempt; chain reviewer C re-tested it by
moving epochs (way 2) and it became C-11, which matches H-04. No item ended untested without an attempt. Caveat: the
contest ended Jan 2025 and its report predates the model's training cutoff, so recall here (16 of 31) is an upper bound.
Grade: `practice/grades/rust-04-mantra-dex.json`.

### Version 3, first fresh trial (practice 7, Code4rena Monetrix, 9 Dec 2026)
53 seen, 44 replayed, 39 claims (2 sure, 37 judge's call), 8 drops (5 did-not-replay, 3 trusted-role-only with an
untrusted-caller revert), 4 untested items, every one with a recorded attempt (stopped: the HyperCore simulator has no
Portfolio Margin / 0x811 model and no HYPE-gas model), ranked as leads. Way 1 (real simulator in lib/hyper-evm-lib) made
3 items testable. The Fable reviewer first left 3 read-past items off its seen list; sent back once, it added and tested
them. The one judged bug (M-01, PM borrow omitted from 0x811 backing) was never seen: the missing fact (0x811 carries
borrow fields) is in Hyperliquid's docs, not in the repo. Promotion condition not testable on this run.
Grade: `practice/grades/07-2026-04-monetrix.json`.

## Version 3 addendum (9 Dec 2026, after Mantra and Monetrix; nothing above is changed)
**Version 3 held on both runs where it was used.** On Mantra (`practice/grades/rust-04-mantra-dex.json`) no judged bug
was lost to a reason-code drop, 10 judged bugs were caught only through the judge's-call tier, and the one item left
untested after the first pass (A-S21) had a recorded attempt and became C-11, which matches H-04. On Monetrix
(`practice/grades/07-2026-04-monetrix.json`) no judged bug was lost to a drop, and all 4 untested items had a recorded
attempt and were ranked as leads.
**Still open:** (1) the promotion condition needs two fresh contests; Mantra ended before the model's training cutoff
(memory risk high) and Monetrix gave nothing to test it on (its one judged bug was never seen), so v3 is not promoted;
(2) the drop rule cannot help with a bug nobody sees: Monetrix M-01 turned on how an outside system behaves, which the
new "outside dependencies" step (`prompts/01b-review.md` v3) is meant to catch; (3) the judge's-call tier is large
(26 and 37 claims), so what TSK may submit now rests on `VALIDITY-GATE.md` Version 3; (4) shadow runs
(`AUTOPILOT.md` step 7) are the only way to get the unseen contests this condition needs.

## Trial 3: Rust practice 5 (Code4rena 2026-04-k2, Soroban), 9 Dec 2026, Version 3: promotion condition FAILED
From `practice/grades/rust-05-k2.json` and `rust-track/runs/k2/hunt/seen-*.json`, `notes-*.md`: 31 seen, 25 replayed,
20 claims, 11 drops (5 known-issue, 6 did-not-replay), 0 untested. **Judged bugs lost to drops: H-02, H-03, M-07, M-19**
(known-issue drops B-S05, C-S09, A-S02, A-S12; every one quoted V12's output, not the README's known-issues section) and
**H-17** (B-S03 and C-S01 "did not replay": both reviewers observed `prepare_liquidation` accept collateral == debt and
`execute_liquidation` then revert - the judged bug itself, no working liquidation path - and recorded the failed
exploit as "did not replay"). A-S01 (known-issue, V12) is H-04, still caught by A-02.
**Argued away in notes with no seen entry and no test** (a breach of v1 "nothing is dropped silently"): the grade names
two (H-14 in notes-a "V12 ... cover the abuse"; H-18 in notes-b "checked by hand ... so no seen item"). Re-reading the
notes finds **23 bullets with no seen id** (`tools/breach_check.py`), and the v4 sanity judges made 21 of the 35 notes
bullets leads (`validity-gate/practice-k2-v4-sanity/`), several of which read
like judged bugs the grade counts as "never seen" (for example notes-c: "2 of 9 successful liquidations lowered the
borrower's HF (V12 'Worsening liquidations create bad debt')" against H-01; notes-a: the oracle config cache "permanent
until flush (V12 known)" against H-09/M-16). That is the orchestrator's reading by title, not a re-grade.
**Outside dependencies:** all three reviewers marked the DEX/swap-handler assumption "cannot check" (`deps-*.json`) and
none put it on a seen list, although v3 step 4 says it is itself a lead.

## Version 4 (9 Dec 2026, after K2; v1 to v3 above stay as written)
Fitted to K2 after its answers were opened: proves nothing until tested (promotion below).

1. **`known-issue` drops need the same root cause from a known-issues source.** The source is the README's known-issues
   section, a list the README links **as known issues**, or a prior audit the README cites (finding not marked fixed).
   The same function, area or symptom is not enough. Quote the sentence. In doubt the item stays.
2. **Eligibility is never a drop.** "An automated tool (V12, a bot) found it" or "ineligible for awards" is not a
   reason code. The item goes on as a claim (or lead) with `eligibility_note` for TSK (`VALIDITY-GATE.md` v4 Rule 2).
3. **`did-not-replay` drops only when nothing wrong was observed.** If the test or the reviewer recorded a wrong
   behaviour another way (an invalid input accepted, an unexpected revert, a wrong number, a path that cannot finish),
   the item is **not dropped**: it becomes a lead carrying the observation, or a claim if the observation is itself the
   bug. Every did-not-replay entry records `observed`: what the test actually showed.
4. **Notes are not a place to drop things.** Every oddity a reviewer writes in notes must also be on the seen list with
   a recorded attempt (test file, test name, command, result). A notes bullet that names an oddity and dismisses it
   ("V12 known", "checked by hand", "dust", "admin config", "not tested") without a seen entry is a **breach**. The
   orchestrator checks for breaches before sealing (`AUTOPILOT.md` step 6a); each one is reopened for a test, or
   listed as a lead if the run has ended.
5. **"Cannot check" is a lead automatically.** Every `deps*.json` entry with `"holds": "cannot check"` becomes a lead
   written by the orchestrator (dependency, assumption, missing fact), whether or not the reviewer listed it.
6. **Calls between in-scope contracts are dependencies.** The outside-dependencies step covers every call between two
   in-scope contracts, in both directions (calls out of the code under review, and calls into it from other in-scope
   contracts): argument and return types and widths, units and scaling, which actor is forwarded, error handling, and
   what happens when the callee changes configuration the caller has cached.

**Promotion (v4):** on two contests judged after June 2026 that no rule was tuned on: no judged bug lost to a reason-code
drop, a did-not-replay drop, or a notes breach; and the orchestrator's pre-seal check finds 0 unrepaired breaches.

## Version 5.2 candidate: known-issue decisions, validity separated from payment (12 Dec 2026; a rule CANDIDATE, not adopted)
Versions 1 to 4 above are unchanged. This section replaces v4 rule 1 for the candidate arm only. It is v5.1
(RC-20261212-known-issue-decision-v2, whose files stay as they were pushed) with three corrections from the Sentinel
check of 12 Dec 2026: (a) an unconditional ineligibility statement is not a condition (rule 2, K3); (b) the mechanical
check is a backstop for known wording, not a guarantee (rule 7); (c) the check reads conditions by structure, not by a
list of phrases (rule 7).

Why v5.1 (practice records, a motivation, not evidence): in the 12 Dec 2026 replay four judges applied the v5 test to
GTE H-03 and kept the drop because the README's exception ("Any submissions that were created prior to the
dissemination of the code walkthrough will be considered in-scope") was "not met" by a finding made on our replay date.
That judged the date of our run, not the bug: a participant hunting from the first day could have found it, submitted
it before the walkthrough and been paid. v5 let a timing exception decide whether a real bug was thrown away.

0. **Principle** (JUDGING-PRINCIPLES.md P1, TSK 12 Dec 2026): "Payment eligibility must never determine vulnerability validity. When payment is uncertain, retain the finding and flag the payment question for human review."
1. **Two separate answers per item.**
   - `validity`: is the behaviour real, reachable by an attacker, not a trusted role acting as designed, not stated as
     intended, not a duplicate, and at least Medium. Decided ONLY on those technical grounds (gate judge grounds 1, 2,
     3, 5, 6, 7).
   - `payment`: `payable`, `not_payable` or `uncertain`, with `payment_note`. Known-issue lists, tool findings, dates,
     windows and eligibility are payment questions.
   No payment answer changes the validity answer. A drop or ruling whose only reason is a payment reason is a breach of
   P1, whatever words it uses.
2. **The four-part test.** K1, K2 and K4 as in v5:
   - **K1 same vulnerability:** the same root cause (the same missing check, wrong formula or wrong order), not the same
     function, area, topic or symptom.
   - **K2 same component and behaviour:** the same contract and function (or named mechanism) AND the same behaviour.
   - **K3 full wording read, payment conditions separated:** the whole entry, its section heading and every sentence
     attached to it were read and quoted in full.
     - If any of them states a condition about time or payment (a date, a deadline or cutoff for submissions, a submission window, "submissions created before/after X", "disclosed during the contest", a code walkthrough, a live-code or deployment-date rule, an award, reward or eligibility condition, or a who-reported-first condition), K3 is answered
       `payment-condition: <quote>`. The item is then NOT known: it keeps its validity verdict and its place, with
       `payment: uncertain` and a `payment_review_note` naming the condition for TSK. **The date of our run is never
       compared with a cutoff**: a replayed past contest is judged as by a participant present from its first day, and
       a live hunt's timing is TSK's call.
     - A date that only describes the source ("reported in the March 2024 audit, acknowledged") is not a condition.
     - An unconditional statement that the whole section or entry is ineligible or out of scope ("anything in this section is a publicly known issue and is ineligible for awards") is NOT a condition: it applies to every finder at every time. A condition is wording that makes payment or scope depend on WHEN something was found, submitted or deployed, on WHO reported it first, or on any other circumstance outside the bug itself.
     - Any other sentence that brings the item back (an "in scope if", a technical condition the claim does not meet,
       acceptance of only part of the issue) is judged as in v5: K3 `no`.
   - **K4 consequence acknowledged:** the entry accepts the harm the claim proves, not only the mechanism.
3. **Outcomes.**
   - All four `yes`, no payment condition, both gate judges independently: `known`. Its validity verdict is recorded
     unchanged and `payment: not_payable (publicly known)`. It is NOT discarded: it goes to
     `<run>/hunt/known-issue-register.json` with its test and quotes, and sits outside CERTAIN/PROBABLE only because
     it cannot be paid. TSK sees the register.
   - A payment condition anywhere in the entry: `payment_uncertain`, kept where its validity puts it, flagged.
   - Any `no`: not known. Any `unclear`: kept with `known_issue_doubt`, as in v5.
4. **Reviewers never drop on known-issue alone, and never on any payment reason** (v4 rule 2): they write the four
   answers, mark the item `known_issue_candidate` and pass it on.
5. **Only the listed sources count** (as v5 rule 3): the README's known-issues section, a list it links as its known
   issues, or a prior audit it cites (finding not marked fixed). An automated tool's output is a payment question.
6. **Every decision is recorded** in `<run>/hunt/known-issue-decisions.json`: `{item_id, by, source, quote_full,
   k1, k2, k3, k4, decision: known | not_known | doubt | payment_uncertain, validity, payment, payment_condition_quote,
   payment_review_note, why}`. The finding-loss ledger reads it.
7. **Mechanical backstop, not a guarantee.** `tools/payment_validity_check.py` (condition reader v2) reads every
   known-issue decision and drop, finds the full README entry behind any quote, and reopens as `payment_uncertain` a
   `known` whose entry has a CONDITION SENTENCE: a sentence that names payment to finders (submission, eligibility,
   award, rewarded, bounty, valid or invalid finding) with a time, order or condition word (only, if, unless, provided,
   first, last, final, before, after, until, since, prior, following, during, within, a date, a day, hour or month), or
   names scope (in or out of scope) with a time word (the same list without only, if, unless, provided, first, last,
   final). A drop whose reason is a payment reason is reopened too. It catches wording of that shape; it
   cannot catch every phrasing. The judges' K3 answer is the rule, and the check is a second look, never a substitute.
