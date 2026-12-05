# B11: the one-command loop (DRAFT design note, first increment)

Status: **draft, for the lead's review**. Development data only. The sealed step is gated and never runs in this increment.
Nothing promotes. Promotion of any candidate or engine to live is TSK's decision.

## The command

```
npx tsx scripts/loop/run-candidate.ts <candidate-id> [--dry-run] [--append]
```

- `<candidate-id>` resolves through `scripts/loop/loop-candidates.ts`. It checks the adapters first (today only `N-30`). Then it checks the
  improvements in `eval/loop/ledger.json` (`LX-*`). For an `LX-*` candidate, the dev record is its recorded `dev-run.json`, and the sealed
  command is its `prereg.json` `grader`.
- `--dry-run` never writes `eval/loop/ledger.json`, even with `--append`.
- `--append` appends the proposed ledger events, and only when they validate. Then run `npm run loop:ledger` to recompile.

Each stage writes `eval/loop/runs/<id>/<NN-stage>.json`, which holds:
- `inputs`: the sha256 of each input file, and the output sha256 of each upstream stage;
- `input_sha256`: covering those inputs, the loop version and the loop's own code;
- `output` and `output_sha256`.

A rerun with the same `input_sha256` resumes the stage from its record. A changed input recomputes the stage, which changes its output
sha256 and invalidates every later stage. A record whose output no longer matches its `output_sha256` is recomputed, not trusted.

## Stages

| # | Stage | What it does | Writes |
|---|---|---|---|
| 01 | resolve | the candidate: its prereg files, frozen files with their current sha256, the sealed command, and its state in the ledger | `01-resolve.json` |
| 02 | dev-cells | development cells from committed records only. No engine runs | `02-dev-cells.json` |
| 03 | claim | what the candidate claims from the dev numbers: `label: DEV`, `maturity: tested_on_development_data`, `validated: false`, with the checks it meets or misses | `03-claim.json` |
| 04 | sealed-gate | refuses unless all of the gate conditions below hold | `04-sealed-gate.json` |
| 05 | sentinel | the packet a fresh reviewer would get. The author's claim is withheld. No agent is spawned | `05-sentinel.json`, `sentinel-packet.json` |
| 06 | ledger | proposed events (an `improve` completed and a `test` waiting), validated with `validate.ts` against the ledger plus the proposal in memory | `06-ledger.json`, `ledger-proposal.json` |
| 07 | memory | a proposed lesson record, with no verdict | `07-memory.json`, `memory-proposal.json` |

The sentinel packet holds the frozen files with their sha256, the raw dev output and its inputs, the gate record, and the fixed Sentinel
checks (`scripts/brain-cycle/sentinel.ts`).

## The sealed gate

The gate refuses unless all of these hold:
1. `prereg.json` exists.
2. Every file it pins still has its pinned sha256.
3. Every frozen file of the candidate is among those pins. The frozen files are its prereg and its code, or its grader for an `LX-*`.
4. No pinned path is sealed. The gate does not open a sealed file to check its pin, so a sealed pin is a refusal.
5. The ledger has not already graded the candidate. A spent unseen set needs a new experiment with `retry_of` and `new_evidence`.
6. `eval/loop/runs/<id>/lead-pass.json` exists. It names the current `prereg.json` sha256 as `prereg_sha256` and the approver as `by`.
7. A sealed grader command is registered.

When all of these hold, the gate records and prints the command and goes no further. Grading is not run.

Every read goes through `readRepo`, which refuses these paths before opening anything: `eval/heldout*`, `eval/benchmark-b`,
`eval/adjudications`, `eval/blind*` (including `eval/blind-exclusions.json`), `eval/dev-pool` and `eval/usx-vs`.

## The first dry run: N-30 (n30-class-map/1, Slither `timestamp` -> time-manipulation)

Output is in `eval/loop/runs/N-30/`. The dev cells are recomputed from `eval/loop/calibration/matrix-0002.json`, which was built from the same
library cells N-30 used (`f1375320…`), and from the committed P1 dev pairs (`scripts/calibration/n30.ts` `measure`). The run reproduces the
N-30 numbers:

| Measure | Value | 95% interval |
|---|---|---|
| Library time-manipulation recall, incumbent | 0/5 | |
| Library time-manipulation recall, candidate | 5/5 | CP 0.478–1 |
| Class precision | 5/24 | CP 0.071–0.422 |

The class-precision bound (≥ 0.5, `README.md` Preregistration rules) is **not met**. The fixed false-alarm check is **not measurable**: there
is no fixed time-manipulation control. This agrees with Grok's recorded decision (`eval/brief/N-30/decision.md`).

The sealed gate refused for two reasons:
- `scripts/calibration/n30.ts` is not pinned by `eval/brief/N-30/prereg.json`, which pins only `prereg.md`;
- there is no `lead-pass.json`.

The ledger proposal validates with 0 problems and was **not appended**.

## Engine standing (`scripts/loop/engine-standing.ts`)

This script does pure promote/demote scoring on engines graded on the same cases. It refuses engines whose case counts differ. The
primary metric is recall, and the guard is the false-alarm rate. Both use exact two-sided 95% Clopper–Pearson bounds.

**When B beats A:**
- B's recall lower bound is above A's recall upper bound; and
- B's false-alarm lower bound is at most A's false-alarm upper bound.

**What follows:**
- An active engine that any engine beats is a `candidate-for-demotion`.
- A candidate engine that beats at least one active engine is a `candidate-for-promotion`.
- Every other engine stays `keep`.
- With fewer than 5 cases, every engine stays `keep` as insufficient.

The output always states that the decision is TSK's.

**Dev illustration (crude).** `eval/loop/runs/engine-standing-matrix-0002.json` is from `--from-matrix matrix-0002 --engines
structural,slither,weirdness,apex`. It covers 135 shared cases and 9 fixed versions. In it, Weirdness and APEX are demotion candidates
against Structural and Slither.

This uses "hit = any signal", which is not class-correct, and the library material is burned. It illustrates the rule only. It is not a
standing.

## Not done in this increment

- **Running any sealed grading.** The gate only prints the command.
- **Spawning a Sentinel reviewer.** The packet is written. No agent is started.
- **Memory to the Brain.** The record is a proposal file only. `planner.ts` reads a lesson **without a verdict as a pass**, so a proposal
  must never be copied into `eval/loop/memory/` before a graded verdict. Writing loop memory is B12, after a verified B9 gain.
- **Recomputing dev numbers for `LX-*` candidates.** Their recorded `dev-run.json` is hashed and summarised only.
- **The N-30 mutation set.** Its cells (`380bc66c…`) are not committed, so the mutation false-alarm rate is listed as not available.
- **Appending to the ledger.** No `--append` was run, and the ledger is unchanged.

## Open questions for the lead

1. **Who owns `lead-pass.json`?** It is a file in a run folder. Should it carry a signature (the approvals signer) or a thread reference,
   so that a hand-written file cannot pass the gate?
2. **What counts as "frozen".** Today it is the prereg plus the adapter's code list, or the grader for an `LX-*`. Should every imported
   module (the transitive closure) be pinned? N-30's own prereg pins only `prereg.md`, so N-30 can never pass the gate as registered.
3. **Pins on mutable shared files.** `eval/exposure.json` is pinned by the LX-0006 prereg. It has changed since registration, so the gate
   refuses on drift: a trial run showed it at `650d9ee6…` pinned and `689e72a1…` now. Should append-only logs be pinned by a prefix hash
   instead?
4. **The engine-standing metric per engine role.** Structural and Slither name a class, while Weirdness and APEX raise class-less signals.
   Should demotion compare only engines of the same role, and should recall be class-correct and line-level (B5) rather than any signal?
5. **Ledger shape.** Should a loop run also propose an `improvements[]` entry (state `proposed`, maturity `tested_on_development_data`), or
   should it stay events-only as now?
