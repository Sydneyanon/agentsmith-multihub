# B9 step 3: how `RB-SINK/1` is read where its text leaves a choice (written before any data)

**Status: written 2026-12-05, before the implementation was run on any library, mutation or real-pair source, cell or finding.**
It does not change `RB-SINK/1` (`step3-randomness-rule.md`). Where the rule text admits more than one reading, the
implementation (`scripts/calibration/rb-sink.ts`) takes the reading that marks fewer files (the conservative one). Each choice
is listed here and has a synthetic-case test in `scripts/calibration/rb-sink.test.ts`. These readings are part of `RB-SINK/1` as
implemented; a different reading is `RB-SINK/2`.

## Parser
- R0. The rule needs "a Solidity parse of F" (step 1(a) note). The repository has no third-party Solidity parser in its lockfile;
  its own parser is `apps/api/src/analysis/solidity/parser.ts` with `lexer.ts` (dependency-free, error-tolerant, no package
  version). It is pinned by the sha256 of both files (and `package-lock.json` for the toolchain that runs it). The lexer drops
  comments and string contents, so annotation comments in a file can never mark it.
- R1. **Unparsed.** A file is `unparsed` (not marked, counted in the report) when it cannot be read, when the parser throws, when
  the parser reports it as not well-formed (unbalanced delimiters), or when it holds no contract, library or interface. Parts the
  parser turns into `raw` nodes, and inline `assembly`, are treated as unknown: never a source, never tainted, never a sink, never
  an effect.

## F
- R2. F ranges over the functions, constructors, `receive` and `fallback` of every contract and library in the file. Modifiers are
  not an F (the rule says modifiers are not followed; a modifier is not a function). Free functions are not parsed (the parser
  reports them) and are not an F. An F without a body is skipped.

## Sources (clause 1)
- R3. `block.timestamp`, `block.number`, `block.difficulty`, `block.prevrandao` are member accesses on the identifier `block`.
  `blockhash(…)` and `block.blockhash(…)` are sources only as calls. `now` is a source only as a bare identifier that F, its
  parameters and the contract's state variables do not declare under that name.

## Taint (clause 2)
- R4. **What taint passes through.** Clause 2's list is read as exhaustive. An expression is tainted when it is a source, an
  identifier of a tainted local, or one of: a binary arithmetic or bitwise operator (`+ - * / % ** & | ^ << >> >>>`) with a
  tainted operand; a unary `-`, `+` or `~` of a tainted operand; an elementary type conversion (`uint…(…)`, `int…(…)`,
  `bytes…(…)`, `byte(…)`, `address(…)`, `payable(…)`, `bool(…)`) of a tainted argument; `keccak256`, `sha3`, `sha256`,
  `ripemd160`, `abi.encode`, `abi.encodePacked` with a tainted argument. Nothing else passes taint: not a comparison, `&&`, `||`
  or `!` (their results are booleans; a comparison is a sink, not a conduit), not a conditional expression, not an index or member
  access on a tainted value, not any other call (including a conversion to a contract or user type, which cannot be told apart
  from a call).
- R5. **Locals.** A local is a name declared in F's body (a `decl` statement, including tuple declarations) or F's named return
  variable. It becomes tainted at its first assignment in source order (a declaration with an initialiser, `=`, or a compound
  assignment) whose right-hand side is tainted, and stays tainted. Only a direct assignment to the name counts: a write to
  `x[i]`, `x.m`, `x.push(…)` does not taint `x`. Tuple assignments with a tuple right-hand side are taken element by element.
  Locals are scoped to F by name (block scoping is not modelled). Source order is the order of the statements as written
  (pre-order over the body, a `for` loop's update expression after its body); loops are not iterated, so a use that comes before
  the first tainted assignment in the text is not tainted.
- R6. **Source set of a local.** A local's source set is the source set of the right-hand side of the assignment that first
  tainted it. Later assignments do not enlarge it. (Used only by (s4).)
- R7. Parameters are never tainted, even when F assigns to them. State variables are never tainted.

## Sinks (clause 3)
- R8. (s1) the expression `L % R` or `L %= R` with L tainted. (s2) `a[T]` with T tainted and `a` a plain identifier whose declared
  type carries an array suffix (`[]` or `[N]`) and is not a mapping: a local declared in F's body, or a state variable of F's
  contract or of a base contract defined in the same file (resolved by name, most-derived first). Parameters, struct members,
  nested indexes, `bytes` and `string` are not resolved as arrays, so they are not (s2). (s3) `==` or `!=` with a tainted operand,
  whatever its sources (the timestamp deferral is written for (s4) only). (s4) `< <= > >=` with a tainted operand whose source
  set holds a source other than `block.timestamp` and `now`; a comparison whose tainted operands carry only `block.timestamp` /
  `now` is not a sink (left to `TM-GATE/1`).

## Effects (clause 4)
- R9. **Reaching.** "S is in" an expression E (e1, e3) and "S is" a recipient, amount, right-hand side or index (e2) are read as:
  S is E, or S is a sub-expression of E reached without entering the arguments of a call other than the taint-passing calls of
  R4 (S reaching a gate only through `f(S)` does not count, because calls are not followed). A local is "tainted from S" when the
  right-hand side of the assignment that first tainted it (R5) is reached by S or by a local tainted from S.
- R10. (e1) gates are those of `TM-GATE/1`: `require(c…)` / `assert(c…)` (only the first argument is the condition; the region is
  every statement of F after it in source order); `if` / `else if` (the region is the branches, plus every statement of F after
  the `if` statement when a branch ends in `return`, `revert`, `throw` or `require(false…)`, a branch's last statement being
  looked up through nested blocks); loops (the region is the body); a conditional expression `c ? a : b` (only `c` is the
  condition; the region is the statement that contains it). An `if` statement's region includes everything nested in its
  branches. A region "contains" a value transfer or state write when any expression of any statement in it (conditions
  included, nested statements included) is one.
- R11. **Value transfer** (as `TM-GATE/1`): `X.transfer(a)` and `X.send(a)` with exactly one argument (a token `transfer(to, v)`
  has two and does not count; a token `transfer` with one argument cannot be told apart and counts, as in `TM-GATE/1`);
  `X.call{value: v}(…)` and the legacy `X.call.value(v)(…)` (the parser folds both into a call option); `selfdestruct(…)`,
  `suicide(…)`. The recipient is X (or the argument of `selfdestruct` / `suicide`); the amount is the argument of `transfer` /
  `send` or the `value` option.
- R12. **State write** (as `TM-GATE/1`): an assignment (any assignment operator), `++`, `--`, `delete`, `.push(…)` or `.pop()`
  whose target, after stripping index and member accesses, is a plain identifier that is a state variable of F's contract or of a
  base contract defined in the same file and is not shadowed by a local or parameter, or is a local declared with `storage` in
  F's body. Bases defined in other files are not resolved (no write is assumed). A storage parameter is not a local storage
  pointer. For (e2), "an index of a state write" is any index expression along the target's access path, and "the right-hand
  side" is the assigned value (or the `.push` argument).
- R13. (e3) a `return` statement whose expression (or an item of its tuple) is reached by S or by a local tainted from S, or an
  assignment to F's named return variable whose right-hand side is.
- R14. One F with one sink S that meets one effect marks the file. The report records, per marked file, the marking functions;
  the misses metric reads "the labelled function" from these names.

## Scope of evaluation
- R15. "Evaluated only on versions where Slither ran": the rule is applied to the source of a (entry, version) only when the
  set's cells hold a Slither cell for it with state `ran`. A version without one is outside both maps' denominators.
- R16. The adoption criteria are computed per set (library, mutation, real), never pooled; the library set (matrix-0002's
  cells) is named the primary development set now, before any count is seen, because it holds the library's labelled
  vulnerable versions; the other two sets are reported beside it. Fixed
  versions are scored per set.
- R17. Criterion 3 compares with the incumbent's class precision. If the incumbent counts no file of a set for the class, its
  class precision is undefined and the comparison is read as not met (conservative). Criterion 4 compares counts of detected
  files, so it is defined either way.
- R18. The development verdict is read on the library set (R16). Criterion 6 ("noisy") is raised when the own-class false-alarm
  rate on fixed versions rises by more than 10 percentage points on any set. Verdict words are the rule's: INSUFFICIENT
  (criterion 5), FAIL, PASS (point estimate) (criteria 1, 3, 4 hold, the Clopper-Pearson lower end is at or below 0.5) and
  PASS (all hold, lower end above 0.5). On development data none of them adopts anything.
