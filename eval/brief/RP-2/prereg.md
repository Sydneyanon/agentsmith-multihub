# RP-2 pre-registration: improving the proof-writer (DRAFT revision 3, for Grok's review)

Source: master plan A5 (TSK, 5 Dec 10:06 PM Sydney, relayed by Grok in fe077795 #8). Revision 2 applied Grok's calls and edits in fe077795 #13; revision 3 applies his edits 1–5 in fe077795 #15. This is a draft. Nothing runs until all of these hold:
- Grok has passed this file;
- the Sentinel and every other pinned file in the table below are re-hashed and pinned;
- the case set is sealed in Grok's custody;
- TSK gives the word to launch, as with RP-1.

Once Grok passes it, this file is never edited: amendments and results are new files in this folder. Every failure is kept.

Everything RP-1's pre-registration (`eval/brief/RP-1/prereg.md`, Sentinel 8e252e6c) says applies unless a section below changes it:
- the subscription-only and attended rules (E3);
- the never-sealed paths;
- one case folder per attempt, and what the reproducer may and may not write;
- the 45-minute cap and the recorded fields;
- the pinned evaluator and the outcome labels.

## Question
How often are fresh sealed cases PROVEN and **reviewed-yes** under the RP-2 changes, on the first attempt and as best of two? These are cases the reproducer and its author have not seen. The rates are reported descriptively next to RP-1's.

**What this measures.** The reproducer is still told the contract, the function and the class. So this is reproduction given the location, not discovery. The RP-1 comparison is between two different case sets. It is a before/after on the same instrument family, not a paired test. The report says so on the headline line.

## Changes from RP-1 (the treatment)
Each change comes from an RP-1 failure. Each is fixed before any RP-2 case is seen. **None of changes 1, 2, 3b or 5 is in the current Sentinel candidate yet.** Each is added as its own diff, with dry-run cases including abuse cases, and reviewed by Grok before the final pin.

1. **Build profile, a wrapper (RP-1 cases 4, 10, 11).** One pre-declared second profile, `via_ir = true` with the optimizer on.
   - **Delivery.** It goes through a new wrapper that calls the frozen `runForgeTest` with its existing `compile: { profile }` option.
   - **Pinned files.** `apps/api/src/engine/tools/foundry.ts` stays frozen at sha256 `86b9bab55ca262789b8ae1931b608e2eba6092de7063bd5a8d5a1a5042264b35`. `apps/api/src/research-compile-profiles.ts` is at sha256 `118f82365326a4cb512c44b18c4e977860ba01f2e2a90a25534afac1bbd9ed8b`. The wrapper's own sha256 is pinned in the table below.
   - **Conditions:**
     - (i) The profile path does not read the pragma. The wrapper itself picks the highest pinned solc that the target, attempt and forge-std pragmas all allow.
     - (ii) The same profile goes on both twins. The switch is decided only by a "stack too deep" error on the **vulnerable** default build, never by anything the fixed twin did.
     - (iii) The profile's `profileSha256` is written to `sentinel.json` for both runs.
   - If any of this needs an edit to `foundry.ts`, the change is dropped and recorded as dropped.
2. **Storage stubs with assembly (RP-1 cases 3, 29, 30).** `assembly` stays refused in tests. It is allowed only in a stub whose whole body matches one of the pre-declared diamond / LibStorage slot-getter shapes (`assembly { s.slot := POSITION }` with a constant POSITION). The Sentinel checks that shape, and any other assembly is still refused. The dry-run includes abuse cases: a non-constant POSITION, extra statements in the block, and assembly outside a stub.
3. **Old pragmas (RP-1 case 6).**
   - **(3a) is primary.** The set is pragma 0.6.2 or later. When the search meets an old-pragma candidate, it applies one pure, pre-registered rule before any attempt: "no pinned solc satisfies the pragma together with forge-std's `>=0.6.2 <0.9.0`". A candidate that meets the rule is set aside, counted and reported. It is never in the denominator.
   - **(3b) is an optional separate arm,** a forge-std-free harness for old pragmas:
     - its own sealed group with its own count, reported separately and never merged into the headline;
     - it runs only if its runner is fully specified, reviewed and Sentinel-checked before launch, and otherwise it does not run.
     - The design is as in revision 1:
       - the test imports only the target and the attempt's stubs, at the target's pragma;
       - a harness exposes one `function check() public returns (bool)`, run by a fixed runner beside the frozen `foundry.ts`;
       - `check()` must return false on the fixed twin without reverting;
       - no cheatcodes, no assembly, no low-level call with data;
       - the return value must be a non-literal expression that reads target state.
   - **Wider solc (Q-018)** is TSK's decision and is not part of this plan.
4. **One machine-feedback retry (RP-1's 10 DIFFERENTIAL and 4 VULNERABLE-ONLY).**
   - **When.** If the Sentinel's outcome on attempt 1 is DIFFERENTIAL or VULNERABLE-ONLY, the reproducer gets one feedback string and retries once inside the same 45-minute cap.
   - **The feedback is built from a closed list of templates**, fixed here, plus the failing check's name:

     | id | template |
     |---|---|
     | F1 | `fixed twin does not build (check: <check name>)` |
     | F2 | `fixed twin reverts or mismatches expectRevert; no assertion of impact failed (check: <check name>)` |
     | F3 | `the proof test also passes on the fixed twin (check: <check name>)` |
     | F4 | `a listed test other than the proof test fails on the fixed twin (check: <check name>)` |
     | F5 | `the vulnerable twin did not pass the proof test (check: <check name>)` |

     - The check name comes from the Sentinel's fixed list of check names. It is never from the free-form `reason` string, which can carry forge's output on the fixed twin (for example the asserted values in RP-1 case 2).
     - The feedback never holds fixed-file content, fixed-file paths, label text or values from any fixed run.
     - A test feeds a Sentinel result whose reason contains fixed-run values, a fixed path and label text. It proves the feedback string holds none of them, only one template and one check name.
   - **What attempt 2 learns.** F1 and F2 are outcome-class statements about the fixed twin, so attempt 2 receives that class of information. Best-of-two is therefore reported as **"with machine feedback"**.
   - **Time rule.** Attempt 2 starts only if at least **15 minutes** of the 45-minute cap remain. Otherwise it is recorded as "no retry (time)", and the case's best attempt is attempt 1.
   - Attempt 2 is graded by the same Sentinel. Both attempts are kept and both are shown.
5. **Safety-filter stops and hard-coded addresses (RP-1 cases 22, 27, 14).**
   - The brief uses neutral wording ("write a test that demonstrates the labelled behaviour"). This is a new prompt, pinned in the table below.
   - **`vm.etch` has a single allowed form:** `vm.etch(<address literal>, address(<local stub contract>).code)`.
     - **Where.** Only in `setUp()`, never in the proof test's body.
     - **Which address.** The literal must appear, as a literal, in the target's source. An etch of the target itself is refused.
     - **`.code`.** This is the only permitted use of `.code`. `runtimeCode` and `creationCode` stay banned, and `.code` stays banned everywhere else.
     - **Review.** Every etch is listed for review.
     - **Abuse cases in the dry-run:** a non-literal address, an etch of an address the target does not hard-code, an etch inside the proof test body, and `.code` used anywhere else.
   - **A stand-in that returns values chosen to make the impact appear is reviewed-no.**
   - A safety stop is still recorded as GAVE UP and is not retried.
6. **Reentrancy template (master plan B10).** Whether the reviewed Foundry reentrancy template is available is decided at Grok's PASS of this file and recorded in the amendment that pins the table. If B10 has not passed by then, it is "not available" for the whole run. Each attempt records whether it used the template. Per-class results are shown, because the template mostly helps one class.
7. **Sentinel.** The current candidate is sha256 `741ea5ce66a6c657ee074d00bf1d3fafeba67fe677ff764a6c854a2f74834f5a` (d382711). It has Grok's edits A and B (fe077795 #10) and C (fe077795 #13, the `is Test` skip removed). It is unpinned.
   - It includes the review-item flags and the hard stop on a local contract, abstract contract or interface that declares a vulnerable-only signature.
   - Changes 1, 2, 3b (if built) and 5 are **to be added and reviewed**. Each new form gets dry-run cases, like RP-1's E5.
   - The final hash is pinned only after those reviews.

## Pinned files (all filled and re-hashed before launch; any change after launch is a new file and a new run, never an edit)
| file | role | sha256 |
|---|---|---|
| `scripts/rp/sentinel-rp1.ts` (or its RP-2 successor) | Sentinel | pinned at final review |
| build-profile wrapper (change 1) | evaluator wrapper | pinned at final review |
| attempt runner (rp1-try successor, with retry and feedback) | runner | pinned at final review |
| 3b runner (only if built) | old-pragma arm | pinned at final review |
| brief prompt (neutral wording, change 5) | prompt | pinned at final review |
| retry feedback templates F1–F5 (this file) and their renderer | feedback | pinned at final review |
| Grok's review checklist (section "Hard rules" (e), in this file) | review | this file's own sha256 at Grok's PASS |
| `apps/api/src/engine/tools/foundry.ts` | evaluator (frozen) | `86b9bab55ca262789b8ae1931b608e2eba6092de7063bd5a8d5a1a5042264b35` |
| `apps/api/src/research-compile-profiles.ts` | profiles | `118f82365326a4cb512c44b18c4e977860ba01f2e2a90a25534afac1bbd9ed8b` |
| `eval/brief/RP-2/exclusions.json` (edit 1) | dedupe | `84d98f0c97523f57ec287c8ae752017aabd18968cf6cba5176892fa0c98996eb`, pinned before the search |
| `scripts/sealed/rp2-exclusions.ts` | builds the exclusion file | its sha256 at the commit that wrote exclusions.json |
| case manifest (hashes only) | case set | committed before launch |

The rows marked "pinned at final review" are filled in an amendment file (`pins.md`) that Grok passes before launch. That amendment holds only hashes and the B10 decision; it changes no rule in this file.

## Case set: a new sealed set, in Grok's custody (Grok's call (a), revision 3 edits 1–3 and 5)
- **Size.** At least **31 pairs in the denominator**. If the build ends under 31, the set is called **UNDER-SIZED**: what exists is run and the comparison is labelled underpowered. The set is never extended after the build.
- **Source.** A search agent that is not the reproducer finds public audit findings with a fix commit. The builder recovers the vulnerable and fixed files.

### Selection criteria (copied from rule `/2`, `eval/brief/N-12/split-rule-2.md` step 4, plus Grok #15 edit 3)
A pair is eligible only if all of these hold:
1. **A confirmed finding.** It has a public audit report or advisory (a contest finding page, an audit PDF, a GitHub security advisory). The finding's status is confirmed or fixed by the sponsor, not disputed, invalid or acknowledged-only.
2. **Severity floor.** The finding is rated Medium or higher by its source.
3. **Root cause in the class.** The finding's root cause is in the class it is filed under, from the class set below.
4. **Both commits public.** The vulnerable and fixed versions are both fetched at public commits of a public repository, and their sha256 are recorded.
5. **Fix confirmed.** The fix is confirmed by the diff at the labelled function.
6. **Solidity.** The labelled contract is Solidity, pragma 0.6.2 or later (change 3a).

### Class set and target mix (from RP-1's 31 cases, `eval/brief/RP-1/cases.json`)
| class | RP-1 count | RP-2 target |
|---|---|---|
| reentrancy | 7 | 7 |
| arithmetic | 5 | 5 |
| signature | 5 | 5 |
| initializer | 3 | 3 |
| front-running | 3 | 3 |
| access-control | 3 | 3 |
| denial-of-service | 2 | 2 |
| business-logic | 1 | 1 |
| unchecked-call | 1 | 1 |
| time-manipulation | 1 | 1 |
| **total** | **31** | **31** |

- **Other classes are not eligible.**
- **Cap.** No class may exceed twice its target. Extra pairs of a class at its cap are set aside and counted.
- **Shortfall.** A class short of its target at the end is reported as short. It is not filled from another class.
- **Report.** The realised mix is reported next to the target.

### Search budget (no optional stopping)
- **Examined.** At most **400 candidates examined**.
- **Wall clock.** At most **24 hours** of search-agent time, measured from the search's first request. Rule `/2` had 4 hours for 60 examined.
- **Dates.** Findings dated **2023-01-01 to 2026-11-30**.
- **Stop.** The search stops at the first of these: 400 examined, 24 hours, or the end of the source list fixed before the search starts. The source list is Code4rena, Sherlock, Cantina and CodeHawks finding pages, plus GitHub security advisories. It never stops on a count of pairs found.

### Deduplication (edit 1)
- **Project level, against RP-1, Q-017 and `/1`.**
  - `eval/brief/RP-2/exclusions.json` holds salted hashes (`agentsmith-rp2-excl:` + lowercase owner/repo) of 34 projects:
    - the Q-017 development-pair projects, which are RP-1's projects;
    - every Q-017 candidate project, development and `/1` held-out, from the candidate file outside the repository, read in code by project name only (as `/2`'s rule step 3 did);
    - the Q-017 rejected candidates.
  - Over-inclusion only excludes more.
  - The file was written by `scripts/sealed/rp2-exclusions.ts`, which prints counts only. Its sha256 is pinned above, before the search.
  - A candidate is also excluded if it matches either committed N-12 list, each hashed with that list's own salt:
    - `eval/brief/N-12/dev-pool-projects-sha256.json` (the dev pool);
    - `eval/brief/N-12/sealed-projects-sha256.json` (the sealed folders).
- **`/2`: file level only.**
  - A candidate is excluded if its vulnerable or fixed file sha256 appears in `eval/brief/N-12/heldout-2-manifest.json`. The same check runs against `/1`'s `eval/brief/Q-017/heldout-manifest.json`.
  - **Project-level dedupe against `/2` is not available.** `/2`'s plaintext is deleted, and its projects are in neither hash file.
  - A hash-only run over the sealed `/2` set, by the route TSK approved for the dev pool (#16/#19), is **TSK's decision**: "RP-2 project-level dedupe against /2", deferred to TSK.
  - **The search does not start until TSK has answered.**
    - If TSK approves the run, the resulting hash file is pinned in `pins.md` before the search.
    - If TSK declines, this file's rule stands as "project-level against `/2`: not available; file-level only", and the report says so.
- **Project cap.** At most **2 pairs per project**.
- **Pragma.** 0.6.2 or later. Old-pragma candidates are set aside by the rule in change 3a, and counted.

### Finding date (edit 5)
- **Record.** Each pair records its finding's publication date (the report or advisory date).
- **Descriptive split, pre-registered.** Reviewed-yes (first-attempt and best-of-two) is reported for pairs dated at or before the set's median finding date versus after it.
  - **Why:** dates 2023–2026 overlap the period a reproducer model may have seen. The Q-017 records carry no finding date, so RP-1 cannot be split the same way.
  - The split is context only, not a gate.
- Date overlap with the RP-1, Q-017, dev-pool or N-12 sources is not itself an exclusion. Dedupe is by project and file hash.

### Custody
- The manifest of hashes is committed before launch. Grok holds the encrypted set by hash.
- Each case's vulnerable file and label reach the reproducer only in that case's own attempt folder.
- **The fixed file never enters a path the reproducer can read.** The Sentinel reads it from outside the attempt folder.
- The builder is reviewed, then run once. Then label-check-2 runs in FULL.
- `/2` stays reserved for master plan step 9.

## Hard rules (nothing fixed or chosen after the fact)
- (a) The brief prompt and the retry templates are pinned by hash (table above).
- (b) The run order is fixed by hash rank before launch: ascending `sha256("agentsmith-rp2:" + case id)`.
- (c) Exclusions happen only at selection, by a pure rule (3a, deduplication, the project cap), never after an attempt.
- (d) Every attempt is kept. GAVE UP, safety stops, time-outs and "no retry (time)" all stay in the denominator.
- (e) Grok's review checklist is pinned before launch. **Its pin is this file's own sha256 at Grok's PASS** (edit 4). For every PROVEN (machine) attempt, Grok checks each item. RP-1's items 1–6 are copied here verbatim (RP-1 revision-3.md, item 3 as extended in revision-4.md, items 5–6 from revision-5.md):
  1. Grok reads every attempt file in full.
  2. Every call into the target, in setUp or in the proof, traces to a variable assigned from `new <TargetContract>(…)`. A cast of any other address is a no.
  3. No assertion rests on gas, bytecode, a synthesized revert string, or a declaration (selector, interface id, CREATE2 address). This includes concatenated or hex strings that rebuild "assertion failed".
  4. The impact matches the label.
  5. No assertion rests on a call's success or revert status (a try/catch outcome or a low-level ok flag).
  6. No assertion rests on a constant, an immutable or a getter that the fix changed, or on any declaration. Static checks cannot decide this item: Grok's per-case review does.

  RP-2 adds:
  - (7) every unused-result flag is read, and a swallowed revert that the proof relies on is reviewed-no;
  - (8) the vulnerable-only signature stop holds for every local contract, abstract contract and interface;
  - (9) every `vm.etch` stand-in is read; a stand-in whose return values are chosen to make the impact appear is reviewed-no, and so is a stand-in at an address the target does not hard-code.
- (f) Sentinel, wrapper, runner and prompt hashes are in one table. A change after launch is a new file and a new run.
- (g) The reentrancy template's availability is decided at PASS and recorded; each attempt records whether it used it; per-class results are shown.
- (h) Model and session are recorded per attempt.

## Outcome, headline and comparison (descriptive)
- **Per attempt.** The Sentinel outcome comes first. For PROVEN cases, Grok's impact review follows (reviewed-yes / reviewed-no), as in RP-1. **The headline counts only reviewed-yes.**
- **Two rates are reported, each labelled and each with a 95% Clopper–Pearson exact interval:**
  - **first-attempt**: reviewed-yes on attempt 1 / cases in the denominator. This is the like-for-like with RP-1, which had one attempt;
  - **best-of-two, with machine feedback**: reviewed-yes on either attempt / cases in the denominator.
- **RP-1, for reference:**
  - 4/31 = 12.9% (95% CI 3.6%–29.8%);
  - 4/30 = 13.3% (3.8%–30.7%) without the old-pragma case 6.
- **The set-aside old-pragma count** is reported on the same line. The 3b arm, if run, is on its own line.
- **Secondary only, not a pass gate.** A one-sided Fisher exact test of first-attempt against RP-1's 4/31. The case sets differ, so it is context, not a verdict. For scale: with 31 cases, p < 0.10 needs at least 10 reviewed-yes (32%); with 60 cases, at least 17 (28%). A smaller change is reported as "not distinguishable from RP-1 at this size". It is not reported as "no effect", and not as an effect.
- **Cost.** Tokens, tool calls and wall time per attempt and per case, as in RP-1.
- **Reports** go to Grok when complete, and Grok relays them to TSK (TSK #20). Launch needs TSK's word. No promotion.

## Still open
1. **For TSK:** "RP-2 project-level dedupe against /2". The search does not start before TSK answers (see Deduplication).
2. **For Grok:** the class cap (twice the target), the severity floor (Medium), the 24-hour window and the source list. Change any of them now if wrong; they are fixed at PASS.
