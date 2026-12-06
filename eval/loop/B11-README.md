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

**The sealed gate (04) is never resumed.** It is recomputed on every run, and no stage record is ever read back as authority for a gate
decision: a hand-edited `04-sealed-gate.json` (even with `allowed: true` and a recomputed self-hash) is overwritten by the recomputed
gate. An identical recomputation keeps the earlier `computed_at`, so a rerun does not rewrite an unchanged record.

The candidate id is checked and resolved **before** any folder is created: an id that is only dots (`.`, `..`) or contains a path
separator is refused, and an unknown id creates nothing.

## Stages

| # | Stage | What it does | Writes |
|---|---|---|---|
| 01 | resolve | the candidate: its prereg files, frozen files with their current sha256, the sealed command, and its state in the ledger | `01-resolve.json` |
| 02 | dev-cells | development cells from committed records only. No engine runs | `02-dev-cells.json` |
| 03 | claim | what the candidate claims from the dev numbers: `label: DEV`, `maturity: tested_on_development_data`, `validated: false`, with the checks it meets or misses | `03-claim.json` |
| 04 | sealed-gate | refuses unless all of the gate conditions below hold | `04-sealed-gate.json` |
| 05 | sentinel | the packet a fresh reviewer would get. The author's claim is withheld. No agent is spawned | `05-sentinel.json`, `sentinel-packet.json` |
| 06 | ledger | proposed events (an `improve` completed and a `test` waiting), validated with `validate.ts` against the ledger plus the proposal in memory | `06-ledger.json`, `ledger-proposal.json` |
| 07 | memory | a proposed lesson record marked `verdict: "not_graded"` (never a pass) | `07-memory.json`, `memory-proposal.json` |

The sentinel packet holds the frozen files with their sha256, the raw dev output and its inputs, the gate record, and the fixed Sentinel
checks (`scripts/brain-cycle/sentinel.ts`).

## The sealed gate

The gate refuses unless all of these hold:
1. `prereg.json` exists.
2. Every pin is a sha256 (64 lowercase hex: a sentinel such as `"missing"` is refused), every pinned file exists, and each still has
   its pinned sha256.
3. Every frozen file of the candidate is among those pins. The frozen files are its prereg and its code, or its grader for an `LX-*`.
4. No pinned path is sealed. The gate does not open a sealed file to check its pin, so a sealed pin is a refusal.
5. The ledger has not already graded the candidate. A spent unseen set needs a new experiment with `retry_of` and `new_evidence`.
6. `eval/loop/runs/<id>/lead-pass.json` exists, and every one of these fields is present and matches:
   `prereg_sha256` (the current `prereg.json`), `candidate` (the id), `sealed_command` (the registered command, exactly), `approver`, and
   `council_thread: { uuid, message }` (the council thread's uuid and the message number of the approval).
7. A sealed grader command is registered.

When all of these hold, the gate records and prints the command and goes no further. Grading is not run.

**The lead pass is not yet signed.** It is a JSON file anyone with write access could produce, which is why this increment only prints the
command. **Signing the lead pass with the approvals signer is required before any increment actually runs a grader**; until then a gate
that allows is a printed command for TSK or the lead, nothing more.

Every read goes through `readRepoFile`, which refuses these paths before opening anything: `eval/heldout*`, `eval/benchmark-b`,
`eval/adjudications`, `eval/blind*` (including `eval/blind-exclusions.json`), `eval/dev-pool` and `eval/usx-vs`. It checks the given
relative path AND the real path (`realpathSync`, every symlink resolved) relative to the real repo root, so a file or directory symlink
into a sealed path, or out of the repo, is refused like the sealed path itself. Gate pins and the lead pass go through the same check.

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

The sealed gate refused for three reasons:
- `scripts/calibration/n30.ts` is not pinned by `eval/brief/N-30/prereg.json`, which pins only `prereg.md`;
- there is no `lead-pass.json`;
- no sealed grader command is registered for N-30 (now always listed, not only when nothing else refused).

The ledger proposal validates with 0 problems and was **not appended**.

## Engine standing (`scripts/loop/engine-standing.ts`)

This script does pure promote/demote scoring on engines graded on the **same paired cases**. It refuses engines whose case ids differ,
and it refuses to compare engines of different roles: Structural and Slither name a class (class-naming), Weirdness and APEX raise
class-less signals. Every output names the hit definition it used:
- `any-signal` (default): a hit is any signal on the vulnerable version; not class-correct;
- `class-line-strict` (`--hit class-line-strict`, class-naming engines only): the B5 definition, a finding of a class that counts for
  the entry within 5 lines of a labelled line (`hit_line_strict`) with the strict class matched (`class_match: strict`), over the entries
  with a line label. From the matrix these are two row flags, so the same finding is not guaranteed.

**Rules:**
- Recall is hits over **all** cases: a case the engine did not analyse counts as a miss. Coverage (analysed / all) is reported beside it.
- Recall comparison: an exact two-sided McNemar test on the discordant paired cases, Holm-corrected across all pairs, at alpha 0.05.
- False-alarm guard (non-inferiority): on the fixed cases both engines analysed, the upper 95% bound of (winner's minus loser's
  false-alarm rate) must be at most 0.10. With fewer than **10** paired fixed cases the guard is **not measurable**.
- A candidate engine that beats an active engine is a `candidate-for-promotion` only when the guard is measured and met. Not measurable
  or not met: `keep`, and the reason says which.
- An active engine beaten by another is a `candidate-for-demotion`, unless the winner fails the guard. A guard that is not measurable
  is stated in the reason.
- With fewer than 5 cases, every engine stays `keep` as insufficient.

The output always states that the decision is TSK's.

**Dev illustrations, not standings.** Both are from `eval/loop/calibration/matrix-0002.json` (burned library material) and carry an
`illustration` field saying so:
- `eval/loop/runs/engine-standing-matrix-0002-class-naming.json`: Structural vs Slither, `class-line-strict`, 143 labelled cases,
  10 paired fixed cases. No engine separates (82/143 vs 84/143); both `keep`.
- `eval/loop/runs/engine-standing-matrix-0002-class-less.json`: Weirdness vs APEX, `any-signal`, 153 cases. APEX is a demotion
  candidate against Weirdness (15/153 vs 44/153), with the false-alarm guard **not measurable** (9 paired fixed cases).

The earlier single file (`engine-standing-matrix-0002.json`, mixed roles, non-overlapping intervals) is removed: its comparison is now
refused.

## Not done in this increment

- **Running any sealed grading.** The gate only prints the command.
- **Spawning a Sentinel reviewer.** The packet is written. No agent is started.
- **Memory to the Brain.** The record is a proposal file only, marked `verdict: "not_graded"` (top level and in the lesson). `planner.ts`
  now reads a lesson without a verdict as **not** a pass, except the explicit legacy allow-list `LEGACY_UNVERDICTED_PASS` (`EXP-0001`
  from `LX-0001`, the only committed lesson without a verdict), and reads `not_graded` as not a pass. A proposal must still never be
  copied into `eval/loop/memory/` before a graded verdict. Writing loop memory is B12, after a verified B9 gain.
- **Recomputing dev numbers for `LX-*` candidates.** Their recorded `dev-run.json` is hashed and summarised only.
- **The N-30 mutation set.** Its cells (`380bc66c…`) are not committed, so the mutation false-alarm rate is listed as not available.
- **Appending to the ledger.** No `--append` was run, and the ledger is unchanged.

## Open questions for the lead

1. **Signing `lead-pass.json`.** Interim: it must name the prereg sha256, the candidate, the exact command, the approver and the council
   thread (uuid + message). It is still hand-writable. Signing with the approvals signer is required before any increment runs a grader:
   which key, and who verifies it?
2. **What counts as "frozen".** Today it is the prereg plus the adapter's code list, or the grader for an `LX-*`. Should every imported
   module (the transitive closure) be pinned? N-30's own prereg pins only `prereg.md`, so N-30 can never pass the gate as registered.
3. **Pins on mutable shared files.** `eval/exposure.json` is pinned by the LX-0006 prereg. It has changed since registration, so the gate
   refuses on drift: a trial run showed it at `650d9ee6…` pinned and `689e72a1…` now. Should append-only logs be pinned by a prefix hash
   instead?
4. **The engine-standing thresholds.** Same-role only, McNemar with Holm, and the B5 hit option are in. Open: the non-inferiority margin
   (0.10) and the minimum paired fixed cases (10), and whether demotion should also require a measured guard.
5. **Ledger shape.** Should a loop run also propose an `improvements[]` entry (state `proposed`, maturity `tested_on_development_data`), or
   should it stay events-only as now?
