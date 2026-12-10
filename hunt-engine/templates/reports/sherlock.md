<!-- Sherlock report template. Evidence for each part: hunt-engine/REPORT-STYLE.md (rule numbers in brackets).
     Fill every <...>. Delete a section only where the note says it may go. Prose target: 250-450 words, code excluded [R8].
     Box markers (added 10 Dec 2026): each "box: Name" comment line starts one box of the submission form, so the hub
     can show and copy the report box by box. Keep every marker line exactly as written; delete the other comments.
     unverified: confirm against the live form that it has a title box, a severity choice and one markdown body box
     (Summary to Mitigation below). -->

<!-- box: Title -->

# <Function or contract> <does what wrong>, <so who loses what>
<!-- [R1] Mechanism + effect in one line, 8-16 words. Name the function in backticks. No "may/might/potential".
     Example shape: "`withdraw()` rounds shares down twice, so the last depositor cannot exit" (shape only; never reuse wording). -->

<!-- box: Severity -->
Severity: <High | Medium>

<!-- box: Report body -->
### Summary
<One or two sentences: the root cause, where it is, who is hurt and how. Same facts as the title, a little more detail.>

### Root Cause
In [`<File.sol>:<line>`](<github link to the contest commit, with #L anchor>) <what the line does and why it is wrong>:

```solidity
<3-12 lines quoted verbatim from the contest code; mark the faulty line with a trailing // <- comment>
```
<!-- [R2] Every winner links file:line; winners quote ~2x more code than invalid reports. Quote only what the test exercises. -->

### Internal Pre-conditions
1. <protocol state that must hold, with the value used in the test, e.g. "reserve X is paused (test sets it with the admin call the README allows)">
<!-- Write "None" if there are none. Never invent a condition the test does not set up. -->

### External Pre-conditions
1. <state outside the protocol: oracle, dependency, chain behaviour; or "None">

### Attack Path
1. <actor> calls `<function>(<args used in the test>)`
2. <...>
3. <result, as the test asserts it>
<!-- [R4] Numbered steps that mirror the test, one call per step. Actor = an untrusted account unless the README says otherwise. -->

### Impact
<Who> <loses / cannot do> <what>, <how much: the number the test asserts, in token units and % where possible>.
<Preconditions in one clause. If the loss is bounded or needs a rare state, say so here, plainly.>
<!-- [R5] Name the affected party (58% of winners vs 38% of invalid do). Use only numbers the test prints or asserts. -->

### PoC
<One sentence: where to put the test and what it shows.>

```solidity
<the replayed test, trimmed to the setup and the attack; keep the assertions that show the impact>
```

Run: `<exact command, e.g. forge test --match-test test_X -vv>`

Output (from our replay):
```
<the lines of the replay log that show the asserted values>
```
<!-- [R3] A runnable test is the single most measurable advantage over duplicates of the same bug. -->

### Mitigation
```diff
<smallest change that fixes the root cause; only if we tested it, say so; otherwise say "untested">
```
<!-- [R7] A concrete diff beats "consider adding a check". -->
