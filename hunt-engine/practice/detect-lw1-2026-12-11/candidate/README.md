# lost_write.py: static check for Solidity lost writes (LW-1)

A deterministic check that produces leads, not claims. It flags state changes that never reach storage.

```
python3 lost_write.py <project-dir-or-file> [--out leads.json] [--scope DIR ...] [--solc PATH] [--no-init-only]
python3 -m pytest -q tests          # 23 positive + 24 negative synthetic cases, plus the GTE H-01 positive
```

- `<project-dir-or-file>`: a Foundry project, a Hardhat project or a single `.sol` file.
  - Foundry projects are built in place with forge.
  - A Hardhat project (no `foundry.toml`) is built with forge through a temporary shim directory. The shim symlinks
    the project's entries and adds a minimal `foundry.toml` (src = `contracts/` or `src/`, libs = `node_modules`/`lib`,
    optimizer on). It needs no Node toolchain and does not modify the project. Dependencies must already be on disk
    (`lib/` submodules or `node_modules`).
  - A single file is compiled with the newest installed solc-select version that matches its pragma (`--solc`
    overrides this).
- Output: a JSON list on stdout, or in `--out`. Each lead has
  `{"id","kind":"a|b","contract","function","file","line","field","evidence","confidence"}`. Leads are sorted by
  (kind, file, line, field, contract, function). The `id` is a hash of the same fields. The output is byte-identical
  across runs; this was checked on all four codebases in DEV-RESULTS.md.
- Scope:
  - The default scope is the project's source dir: `src` in foundry.toml, else `contracts/` or `src/`.
  - Paths containing `test/ tests/ script/ scripts/ mock(s)/ lib/ node_modules/` are excluded, as are `*.t.sol` and
    `*.s.sol` files.
  - `--scope DIR` (repeatable) narrows the scope, e.g. to a contest's scope.txt directories.
  - Leads are reported only in scope. Writers are searched in all compiled non-test code, including libraries and
    out-of-scope sources, so a writer anywhere suppresses a lead.
- Requires slither-analyzer (tested with 0.11.6) and forge on PATH or in `~/.foundry/bin`. If the running python
  cannot import slither, the script re-executes itself with the interpreter of the `slither` executable.

## What it flags

**Kind a: lost memory write.** A struct or array held in `memory` is linked to storage in one of these ways:
- copied from storage (`T memory x = s...`, a state variable, a storage pointer, an element);
- returned by an internal getter or library function that returns a copy of storage;
- already written to storage (`s[k] = x`, `push(x)`), which is the GTE H-01 shape;
- a storage location passed to a function's `memory` parameter, so the callee works on a temporary copy.

A field or element of that memory value (or the whole value, via `delete x`) is then assigned. The lead is raised
when two things hold:
- on some non-reverting path, nothing writes it back before the value dies;
- the same field is read from storage somewhere in scope.

A field is read from storage when it is read through a storage reference, through an unmodified copy of storage, or
in a callee that receives storage as a memory argument.

These count as write-backs:
- storing the whole value (`s = x`, `s[k] = x`, `push(x)`);
- storing that field from it (`s.f = x.f`);
- any storage write of the same struct field on the path (`s.f = local`);
- `delete` of the storage struct;
- a callee that does any of these.

The analysis is a forward data-flow over Slither's CFG and SlithIR in each function. It runs to a fixpoint of
per-function summaries, so memory parameters are followed as references through internal and library calls. These
cases are not flagged:
- the copy dies in a `view`/`pure` function;
- the copy is returned (the caller is analysed instead);
- the copy is passed to a callee that stores it on every path.

The lead points at the assignment line. The evidence names how the value was linked to storage, the function where
the value dies, and one storage read of the field.

Confidence:
- `high`: the assigned value is never read again (a dead store whose only purpose could be persistence), and the
  field is read from storage in another function.
- `medium`: everything else, e.g. the modified value is used locally (in events or computations).

**Kind b: reader without writer.** Two cases are flagged:
- A struct field read from storage by in-scope logic (outside constructors and initialisers) that has no writer.
  These count as writers:
  - a field store through any storage path, including storage pointers and library storage parameters (matched by
    struct type);
  - a non-zero value in a struct constructor;
  - a memory-field write that is not a kind-a lost write;
  - a whole-struct store from external data (parameters, calldata, call results, `abi.decode`);
  - binding the field to a storage pointer, or passing or returning it as a storage reference (a conservative
    "may write").
- A state variable read by in-scope logic and never written. Constants and immutables are excluded. A
  composite-type variable that is ever bound to a storage pointer or passed to a call is treated as possibly written.

Confidence:
- `high`: never written. This drops to `medium` if in-scope code has an assembly `sstore`, and for composite state
  variables.
- `low`: init-only fields and variables, reported separately with evidence starting `init-only:` (drop them with
  `--no-init-only`). These are written only in constructors, in initialisers (public/external `initialize*`,
  `initializer`/`reinitializer`/`onlyInitializing` modifiers, `__X_init*`), in internal functions called only from
  those, or by a declaration initial value.

A kind-a bug often has a kind-b shadow. If the lost write was the only writer of a field, the field also shows up as
reader-without-writer. The tests mark both.

## Known limits

- **Path-insensitive.** The data-flow merges paths (may-analysis). A write-back on one branch does not cover the
  other branch, which is the spec's "on that path". So `if (c) s = copy;` leaves a lead. This is correct by the spec,
  but it can be intentional code. Conditions are not evaluated, and loops are iterated to a fixpoint.
- **Write-back by field key is type-based.** Any storage write of the same `Struct.field` on the path (even to a
  different record) counts as a write-back, and so does a callee that writes it anywhere. This lowers false alarms
  and can hide a real lost write when the same field of another element is written on the same path.
- **Aliasing.** Memory aliases are tracked flow-insensitively per function (`a = b` puts them in one class).
  Memory structs nested inside other memory structs or arrays are tracked by path from their root variable only.
  Copies held in temporaries that are never named are not tracked.
- Internal dynamic calls (function pointers), external self-calls (`this.f(x)`), `delegatecall` and modifiers'
  bodies relative to the function are not followed. External getters (`other.getX()`) are not treated as storage
  copies; that is another contract's storage.
- **Assembly is opaque.** Inline-assembly stores are not seen as writers. For kind b this only lowers the confidence
  to `medium` when an `sstore` exists in scope; a field written only via assembly can therefore be flagged. ERC-7201
  `slot :=` pointers work, because the struct accesses after them are typed.
- **Init-only detection is name and modifier based.** A setter that is internal and reachable only from constructors
  is reported as init-only, even if derived contracts may call it later (OZ `_setURI`).
- **Kind b is type-level.** It does not tell apart instances of the same struct type stored in different mappings.
- **Compilation.** A Hardhat project with custom compiler settings (e.g. per-file versions, `viaIR`) may not build
  through the forge shim. The tool then prints forge's error and exits with code 3. Projects with unfetched
  submodules or packages do not build.
- The tool has been developed on GTE and synthetic cases only. Its recall on other real lost-write bugs is unknown
  until the blind test set is run.

## Run time

These times include compilation (forge plus solc) on this machine:

| Codebase | In-scope lines | Run time |
|---|---|---|
| GTE CLOB (scope `contracts/`) | 3,690 | ~7.5 s |
| Uniswap v3-core | 2,562 | ~3.5 s |
| OpenZeppelin 5.0.2 | 14,973 | ~18 s |
| Aave v3-core 1.19.1 | 12,547 | ~18 s |

A single file takes under 1 s. The 47 synthetic cases plus GTE run in about 30 s under pytest.

## Files

- `lost_write.py`: the tool, a single file.
- `tests/test_lost_write.py`: the tests.
  - Every `tests/cases/pos_*.sol` file must produce exactly the leads marked on its lines with `// LW:a`, `// LW:b`
    or `// LW:b-low`.
  - Every `neg_*.sol` file must produce no lead at all.
  - The GTE test clones code-423n4/2025-07-gte-clob at 92a8839 into `work/gte` if it is missing (override with
    `LW1_GTE_DIR`). It requires a high-confidence kind-a lead at `contracts/clob/types/Book.sol:281` (`prevOrderId`
    in `_updateLimitPostOrder`) and identical output on two runs.
  - Run only the synthetic cases with `-k "not gte"`.
- `DEV-RESULTS.md`: results on GTE and the sanity codebases.
