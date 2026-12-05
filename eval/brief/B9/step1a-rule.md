# B9 step 1(a): a-priori rule for Slither `timestamp` (PARKED)

**Status: PARKED.** Written 2026-12-05, before anyone looks at which entries this rule would move. No script that applies it has
been written or run. Grok (grok15 section E) dropped step 1 and asked for this rule to be written down now, so that a later
retry cannot be fitted to data that has already been seen.

## Why the rule is written now
- N-30 (`eval/brief/N-30`) mapped every `timestamp` finding to `time-manipulation`. Recall went from 0/5 to 5/5, but class
  precision was 5/24, so the map was rejected (`decision.md`). The 50% class-precision bound is now a preregistration rule
  (`eval/loop/README.md`, Preregistration rules).
- Slither's `timestamp` detector already fires only where `block.timestamp` (or `now`) reaches a comparison, through data
  dependency. So the N-30 retry wording ("count it only when `block.timestamp` feeds a comparison") narrows nothing.
- Every library entry and matrix-0002 have been seen. Any narrower rule chosen by looking at the 24 marked library files would be
  fitted to them. This rule is chosen from what Slither reports and what timestamp manipulation can gain. It is not chosen from
  which files it keeps.

## The mapping: rule `TM-GATE/1`
A Slither `timestamp` finding maps to engine class `time-manipulation` only when the rule below holds. Engine class
`time-manipulation` counts for library class `time-manipulation` and for no other class. A `timestamp` finding that fails the
rule maps to no class, as in the incumbent map. No other detector changes.

**Rationale (Slither semantics).** Slither reports a function F and the comparison nodes in F that depend on the block timestamp.
A block producer can move the timestamp by a few seconds. That skew is only worth something when it decides an effect of the
same transaction: Ether leaving the contract, or contract state changing. A comparison that only shapes a return value, an event
or a view result has no such effect. So the rule keeps a finding only when one of its comparisons is the condition of a gate,
and that gate controls a value transfer or a state write in the same function.

**Definition.** Let F be the finding's `function`, and let L be any of the finding's source `lines` that holds one of the
timestamp-dependent comparisons Slither reports. The finding passes `TM-GATE/1` when, for at least one such L:

1. **L is the condition of a gate in F's own body.** The gates are:
   - `require(…)` or `assert(…)`. The gated region is every statement of F after L.
   - `if (…)` or `else if (…)`. The gated region is that statement's branches. If a branch ends in `return`, `revert`, `throw`
     or a `require(false…)`, the region also includes every statement of F after the whole `if` statement.
   - `while (…)`, `for (…; cond; …)` or `do … while (…)`. The gated region is the loop body.
   - A conditional expression `c ? a : b`. The gated region is the statement that contains it.

   A comparison that is only stored (for example `bool ok = now > t;`), returned or emitted is not a gate. A modifier's
   condition counts only when Slither reports the line inside the modifier and F is that modifier. Modifiers are not expanded
   into the function they guard.
2. **The gated region contains at least one of these, written directly in F's body.** Calls into other functions are not
   followed.
   - **Value transfer:** `<addr>.transfer(…)`, `<addr>.send(…)`, `<addr>.call.value(…)`, `<addr>.call{value: …}(…)`, or
     `selfdestruct(…)` / `suicide(…)`. Token `transfer` / `transferFrom` calls do not count. They are external calls, and the
     rule does not follow calls.
   - **State write:** an assignment (`=`, `+=`, `-=`, `*=`, `/=`, `%=`, `|=`, `&=`, `^=`, `<<=`, `>>=`), `++`, `--`,
     `delete`, `.push(…)` or `.pop()`. Its target must be a state variable of F's contract (inherited ones included), or a
     mapping or array element, or a struct member, reached from one. A write through a local `storage` pointer counts. A write
     to a `memory` or local value variable does not.

The rule is decided from the source text of the analysed version and the finding's `function` and `lines`. Stored cells do not
hold Slither's IR. So an implementation needs the source file (the library store), plus a Solidity parse of F. If F or L cannot
be resolved in the source, the finding fails the rule and is counted as `unresolved` in the report.

The grading preregistration must pin the Solidity-parse implementation before it runs on any data: the parser and its exact
version (by package name, version and lockfile sha256), the code that applies `TM-GATE/1` to the parse, and its tests on
hand-written synthetic cases (each gate kind, each effect kind, the non-gates above, an unresolved F or L). These are pinned by
sha256 and run green first. No library, matrix or sealed file is parsed before that.

## Adoption criterion (all must hold on the grading set)
1. **Class precision ≥ 50%** (`eval/loop/README.md`). This is the share of vulnerable files with library class
   `time-manipulation` among all vulnerable files of the grading set where at least one `timestamp` finding passes `TM-GATE/1`
   (Slither ran).
2. **Recall rule.** Time-manipulation recall must be strictly above the incumbent's (the incumbent counts nothing, so at least
   one detection is needed). It must also be at least half of the recall that the unfiltered `n30-class-map/1` reaches on the same
   set. This stops the filter from buying precision by deleting the signal.
3. **Enough data.** The set needs at least 3 vulnerable files labelled `time-manipulation` and at least 4 files marked by the
   rule. Below that, the verdict is INSUFFICIENT and the rule is not adopted. This is a point-estimate rule: with 4 marked
   files, even 4/4 has a two-sided 95% Clopper-Pearson lower bound of 0.398, so a pass does not show the 50% bound with
   confidence. That needs at least 6/6 (lower bound 0.541), 8/9 or 9/10. The grading report states the Clopper-Pearson interval
   beside the point estimate.
4. **False alarms.** Fixed versions are scored per set, as in N-30 metric 2. If the rate rises by more than 10 percentage points
   over the incumbent on any fixed set, the result is marked "noisy". A noisy result is not adopted without Grok's explicit call.

## Evidence rule
- The rule is decided only on data that was not used to choose it. matrix-0002, the library (all 1072 entries, including the
  24 files where `timestamp` fires), the mutation fixed controls and the 31 development pairs have all been seen. A gain on any
  of them is development information, not evidence. It is not a reason to adopt.
- Grading is one run on a sealed set chosen by Grok, after Grok passes a preregistration that cites this file by its sha256.
  The rule, the adoption criterion and the thresholds above cannot change after this file is committed. A changed rule is a new
  rule (`TM-GATE/2`) with its own file, written before it is applied.
- Until then, nothing here changes `apps/api/src/engine/capabilities.ts` or `apps/api/src/library/classes.ts`.
