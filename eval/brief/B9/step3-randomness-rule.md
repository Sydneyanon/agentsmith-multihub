# B9 step 3: a-priori rule for block-value randomness (PARKED, DRAFT)

**Status: PARKED, DRAFT, awaiting Grok's review (the lead).** Written 2026-12-05 from the detector definitions and the class maps
only, before anyone looks at which entries this rule would mark. No script that applies it has been written or run. No cell,
finding, per-entry output or library source was opened to write it. The style follows `step1a-rule.md` (`TM-GATE/1`).

## Why the rule is written now
- The incumbent counts one Slither detector for library class `bad-randomness`: `weak-prng` maps to engine class
  `weak-randomness` (`apps/api/src/engine/capabilities.ts`), which counts for `bad-randomness` (`ENGINE_CLASSES.slither` in
  `apps/api/src/library/classes.ts`). The structural engine counts nothing for the class.
- Slither's `weak-prng` (High) reports `block.timestamp`, `now` or `blockhash` reaching a modulo (`%`). Randomness that is
  drawn from a block value without a modulo (an equality test against a guess, an array index, a threshold, or a value returned
  to a caller) is outside it. Slither's `timestamp` (Low) covers only timestamp comparisons, and it is time-manipulation, not
  randomness (step 1(a)).
- Every library entry, matrix-0002, the mutation fixed controls and the 31 development pairs have been seen. A rule chosen by
  looking at which of them it marks would be fitted to them. This rule is chosen from what a block value can leak and how a
  contract turns it into a random choice. It is not chosen from which files it keeps.

## The mapping: rule `RB-SINK/1`
A file is marked by `RB-SINK/1` when at least one function F of the analysed version satisfies the definition below. A marked
file raises engine class `weak-randomness` for the structural engine. Engine class `weak-randomness` counts for library class
`bad-randomness` and for no other class. The candidate map is the incumbent plus this one addition: a file counts as detected
for `bad-randomness` when Slither's `weak-prng` fires (as today) or the rule marks it. No other detector or class changes.

**Rationale.** Every value in the block header is known to, or chosen by, the block producer, and is readable by any contract
called in the same block. A contract that draws a random choice from it can be predicted by a caller contract and steered by a
producer. The bug is the flow from a block value into the choice. It is not the mere presence of the block value, which also
appears in deadlines, epochs and logs.

**Definition.** All of it is decided from F's own source text. Calls into other functions, modifiers and inherited bodies are not
followed, as in `TM-GATE/1`.

1. **Sources.** `block.timestamp`, `now`, `block.number`, `blockhash(…)`, `block.blockhash(…)`, `block.difficulty` and
   `block.prevrandao`. Nothing else is a source: not `block.coinbase`, `block.gaslimit`, `block.basefee`, `msg.*`, `tx.*`,
   `gasleft()`, nor any state variable.
2. **Tainted expressions in F.** An expression is tainted when it contains a source, or contains a tainted local. A local
   variable (including a return variable) is tainted from the first assignment, in source order, whose right-hand side is
   tainted. Taint passes through arithmetic and bitwise operators, type conversions (`uint256(…)`, `uint8(…)`, `bytes32(…)`,
   …), `keccak256`, `sha3`, `sha256`, `ripemd160`, `abi.encode` and `abi.encodePacked`. It passes through no other call. A
   function parameter is never tainted. A state variable is never tainted, even when F writes a tainted value to it (that write
   is an effect, below, not a new source).
3. **Sinks: the random choice.** F has a sink when a tainted expression T is:
   - (s1) **modulo:** the left operand of `%` (or of `%=`);
   - (s2) **selection:** the index of an array access `a[T]`, where `a` is an array (state or local), not a mapping;
   - (s3) **guess:** an operand of `==` or `!=`;
   - (s4) **draw:** an operand of `<`, `<=`, `>` or `>=` whose source set contains something other than `block.timestamp` or
     `now` (a timestamp-only comparison is time-manipulation, left to `TM-GATE/1`).
4. **Effect: the choice decides something.** The sink S counts only when one of these holds in F:
   - (e1) S is in the condition of a gate (the gates of `TM-GATE/1`: `require`, `assert`, `if` / `else if` with the same
     early-exit rule, loops, the conditional expression), and the gated region contains a value transfer or a state write, as
     `TM-GATE/1` defines them;
   - (e2) S, or a local tainted from S, is the recipient or the amount of a value transfer, or the right-hand side or an index
     of a state write;
   - (e3) S, or a local tainted from S, is in a `return` statement of F, or assigned to F's named return variable (a randomness
     helper whose caller makes the choice).

A function whose sinks all fail step 4 does not mark the file. If the file cannot be parsed, it is not marked and is counted as
`unparsed` in the report. The rule is evaluated only on versions where Slither ran, so that it shares the incumbent's
denominator.

**Known limits, stated now.** (e3) can mark a pure helper whose result is never used for a choice. `block.number % N` epoch
logic matches (s1) and is not randomness. Taint through state variables and through calls is not followed, so a seed stored in
one transaction and used in another is missed. These limits are not repaired after the rule meets data; a repair is `RB-SINK/2`.

## Adoption criterion (all must hold on the grading set)
1. **Class precision ≥ 50%** (`eval/loop/README.md`). This is the share of vulnerable files with library class `bad-randomness`
   among all vulnerable files of the grading set that the candidate map counts as detected for `bad-randomness` (Slither ran).
   The same share for the files the rule adds (marked by `RB-SINK/1`, not by `weak-prng`) is reported beside it.
2. **Confidence.** The two-sided 95% Clopper-Pearson interval of the class precision is reported. The 50% bound counts as shown
   only when its lower end is above 0.5. With every marked file of the class, that needs at least 6 files (lower bound 0.541;
   5/5 gives 0.478, 3/3 gives 0.292); otherwise 8/9, 9/10, 10/12 or better. A point estimate ≥ 50% with a lower end at or below
   0.5 is "PASS (point estimate)": it is not adopted without Grok's explicit call.
3. **Nulls.** Class precision must be strictly above both the incumbent's class precision on the same set and the prevalence
   null: the share of `bad-randomness` among all Slither-ran vulnerable files of the set.
4. **Recall rule.** `bad-randomness` recall under the candidate map must be strictly above the incumbent's (at least one
   detection the incumbent misses).
5. **Enough data.** The set needs at least 3 vulnerable files labelled `bad-randomness` and at least 6 files counted as detected
   for the class by the candidate map. Below that, the verdict is INSUFFICIENT and the rule is not adopted.
6. **False alarms.** Fixed versions are scored per set, as in N-30 metric 2. If the rate rises by more than 10 percentage points
   over the incumbent on any fixed set, the result is marked "noisy". A noisy result does not fail, but it is not adopted without
   Grok's explicit call.

## Evidence rule
- The rule is decided only on data that was not used to choose it. Seen, and so development information only, never a reason to
  adopt: matrix-0002, the library (all 1072 entries), the mutation fixed controls and the 31 development pairs (with the 27
  misses of `eval/brief/P2-misses`).
- Grading is one run on a sealed set chosen by Grok, after Grok passes a preregistration that cites this file by its sha256. That
  preregistration also pins, before it runs on any data, the Solidity-parse implementation (parser package, exact version and
  lockfile sha256), the code that applies `RB-SINK/1`, and its tests on hand-written synthetic cases (each source, each sink,
  each effect, the excluded values, a timestamp-only comparison, an unparsed file), all green first.
- Modern code still compiles `block.prevrandao`, `block.difficulty`, `block.number`, `blockhash` and `block.timestamp`, so a
  sealed modern set can hold firings. Whether one holds 6 marked files is Grok's judgement when choosing it; if none can, this
  step is sealed-ungradeable like step 2.
- The rule, the criterion and the thresholds above cannot change after this file is committed. A changed rule is a new rule
  (`RB-SINK/2`) with its own file, written before it is applied.
- Until then, nothing here changes `apps/api/src/engine/capabilities.ts` or `apps/api/src/library/classes.ts`.
