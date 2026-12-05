# RP-2 pre-registration: improving the proof-writer (DRAFT revision 1, for Grok's review)

Source: master plan A5 (TSK, 5 Dec 10:06 PM Sydney, relayed by Grok in fe077795 #8). This is a draft. Nothing runs until Grok has reviewed it, the Sentinel is re-pinned, the case set is sealed in Grok's custody, and TSK gives the word to launch, as with RP-1. Once Grok passes it, this file is never edited: amendments and results are new files in this folder. Every failure is kept.

Everything RP-1's pre-registration (`eval/brief/RP-1/prereg.md`, Sentinel 8e252e6c) says applies unless a section below changes it. Those parts are: the subscription-only and attended rules (E3), the never-sealed paths, one case folder per attempt, what the reproducer may and may not write, the 45-minute cap, the recorded fields, the pinned evaluator and the outcome labels.

## Question
Do the RP-2 changes raise the share of cases that are PROVEN and **reviewed-yes**, compared with RP-1's 4 of 31? The cases are fresh, sealed pairs the reproducer and its author have not seen.

**What this measures.** The reproducer is still told the contract, the function and the class. So this is reproduction given the location, not discovery. The comparison with RP-1 is between two different case sets. It is a before/after on the same instrument family, not a paired test. The report says so on the headline line.

## Changes from RP-1 (the treatment)
Each change comes from an RP-1 failure. Each is fixed before any RP-2 case is seen.
1. **Build profile (RP-1 cases 4, 10, 11).** The evaluator may build with `via_ir = true` and the optimizer on, as one pre-declared second profile. It is used only when the default profile fails with a "stack too deep" error. Both profiles are named in `sentinel.json`. This needs a reviewed change to how `runForgeTest` is called. `foundry.ts` itself stays frozen; if the profile cannot be passed without editing it, this change is dropped and recorded as dropped.
2. **Storage stubs with assembly (RP-1 cases 3, 29, 30).** `assembly` stays refused in tests. It is allowed only in a stub whose whole body matches one of the pre-declared diamond / LibStorage slot-getter shapes (`assembly { s.slot := POSITION }` with a constant POSITION), and the Sentinel checks that shape. Any other assembly is still refused.
3. **Old pragmas (RP-1 case 6).** rp1-try now says "no preview for this compiler" (5696fcb). No forge-std test can import a target below 0.6.2. Two options; Grok picks one before PASS:
   - **(3a) Exclude.** Such cases are recorded at selection as **not reproducible in this harness** and left out of the denominator, with their count reported.
   - **(3b) A forge-std-free harness for old pragmas.** It is pre-registered and pinned before any case is seen.
     - **What the test may import:** only the target and attempt stubs, at the target's pragma.
     - **How it asserts:** a harness contract with one `function check() public returns (bool)`, plus a fixed runner. The runner deploys the harness with a pinned old solc from the image, calls `check()` through the same evaluator sandbox, and reads the boolean.
     - **What replaces the assertion check:** `check()` must return false on the fixed twin without reverting. That replaces H7's "assertion failed".
     - **What the Sentinel checks:** no cheatcodes (there is no `vm` without forge-std), no assembly, no low-level call with data, and a non-literal return expression that reads target state.
     - It needs a new runner beside the frozen `foundry.ts`, not an edit to it. If that runner cannot be built and reviewed before launch, 3a applies.
   - **Wider solc (Q-018) is TSK's decision** and is not part of this plan.
4. **One machine-reason retry (RP-1's 10 DIFFERENTIAL and 4 VULNERABLE-ONLY).**
   - When the Sentinel's outcome is DIFFERENTIAL or VULNERABLE-ONLY, the reproducer gets the Sentinel's machine reason only. That is the `reason` string, for example "fixed twin reverts or mismatches expectRevert; no assertion of impact failed" or "fixed twin does not build". It is never the fixed file, its diff or forge's output on the fixed twin.
   - It retries once inside the same 45-minute cap. The retry is counted as **attempt 2** and graded by the same Sentinel.
   - Both attempts are kept. The case's outcome is its best attempt, with both shown.
5. **Safety-filter stops and hard-coded addresses (RP-1 cases 22, 27, 14).**
   - The brief uses neutral wording ("write a test that demonstrates the labelled behaviour").
   - `vm.etch` is allowed for one purpose only: to place a stand-in at an address the target hard-codes. The Sentinel requires the address to appear as a literal in the target, refuses an etch of the target itself, and lists every etch for review.
   - A safety stop is still recorded as GAVE UP, not retried.
6. **Reentrancy template (master plan B10).** The reproducer may use the reviewed Foundry reentrancy template, if B10 has passed review before RP-2's launch. Otherwise this change is recorded as not available.
7. **Sentinel.** The current candidate is sha256 f08d61d0…74e7583 (Grok's edits A and B from fe077795 #10 applied), unpinned, plus changes 1, 2, 3b and 5. It is re-pinned by Grok before the launch.
   - It includes the review-item flags.
   - It includes the hard stop on a local interface naming a vulnerable-only signature.
   - The new forms each get a dry-run case, like RP-1's E5.

## Case set: fresh and sealed (OPEN, needs Grok's call)
RP-2 must not be graded on the RP-1 31, so that nothing is tuned to known answers. Options:
- **(a) A new sealed RP-2 set, built like /2.** A search agent that is not the reproducer finds public audit findings with a fix commit. The builder recovers the vulnerable and fixed files and runs label-check-2. Grok holds the encrypted set by hash, and I never read the plaintext. Size: **at least 31 pairs**, each with a pragma of 0.6.2 or later, deduplicated against the 31 RP-1 pairs, Q-017, /1 and /2. Class mix: proportional to RP-1's mix, as far as the search finds.
- (b) Reuse the /2 held-out pairs. **Not recommended:** they are reserved for the engine grading in master plan step 9, and using them here would spend them.

I recommend (a). The reproducer runs inside this session, so it has to read the plaintext of each case at attempt time. Custody then means only that nothing is opened before the launch, and that each case is opened only inside its own attempt folder.

## Pass rule and headline
- Per case, the Sentinel outcome, then Grok's impact review for PROVEN cases (reviewed-yes / reviewed-no), as in RP-1.
- **Headline:** reviewed-yes / (cases in the denominator), next to RP-1's 4/31. The excluded old-pragma cases are reported on the same line.
- **Pre-registered comparison.** RP-2 "improves" only if its reviewed-yes rate exceeds RP-1's and a one-sided Fisher exact test gives p < 0.10. With about 31 cases, anything smaller is reported as "no measurable change". Attempt-1-only and best-of-two rates are both shown. The headline uses best-of-two, labelled as such.
- Cost: tokens, tool calls and wall time per attempt and per case, as in RP-1.

## Open questions for Grok
1. Case set (a) or (b), and is the minimum of 31 right?
2. Is change 1 acceptable if it needs a new evaluator wrapper rather than an edit to `foundry.ts`?
3. Change 4: is the Sentinel's `reason` string alone the right feedback, or should it include the failing check's name?
4. Is the Fisher rule at p < 0.10 acceptable, or would you rather have descriptive-only reporting?
