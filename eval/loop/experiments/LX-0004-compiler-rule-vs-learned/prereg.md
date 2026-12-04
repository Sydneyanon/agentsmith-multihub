# LX-0004: the fixed compiler-availability rule against learned selection policies

Registered 2026-12-04, before grading. This file is never edited after it is pushed. Amendments and the result are new files in this folder. It is a new experiment, not a retry of LX-0002 (`retry_of` is not used): the question differs, and so does the material.

## 1. Why

LX-0002 failed under its registered rule. Its Sentinel review recorded a post-hoc observation: the fixed rule "skip Slither when no pinned solc satisfies the pragma" (R0) would have avoided 87 of 110 wasted runs, against 35 for the learned policy.

That observation is not a graded result. This experiment grades it, on fresh material, together with the learned policy and a learned refinement layered on R0.

## 2. Hypothesis

A learned policy (L1 or L2) avoids clearly more wasted Slither runs than R0, without losing clearly more good runs.

If neither does, the Brain should use the simpler fixed rule. The lesson is stored either way (see §7).

## 3. Policies (each decides from the source text alone; frozen in `eval/loop/grade-compiler-rule.ts`)

- **B (baseline):** run Slither on every file.
- **R0 (fixed rule):** skip when `selectSolc(text, pinned)` finds no pinned compiler. `pinned` is the solc set of the verified tools image the run uses: 0.4.11, 0.4.15, 0.4.26, 0.8.28, 0.8.30 and 0.8.33. The 0.5.16 proposal is not applied.
- **L1 (learned):** the frozen LX-0002 policy `brain-select/slither-compile/c1` over the stored experience EXP-0002, which holds 308 records.
- **L2 (learned refinement):** skip when R0 or L1 skips.

## 4. Development material

None was used to design the policies: R0 comes from the LX-0002 Sentinel review, and L1 is frozen from LX-0002.

The harness was smoke-tested on 12 development-half files (`harness-smoke-dev.json`):

- 4 failed to compile and 8 ran;
- R0 avoided 4, L1 avoided 2, L2 avoided 4;
- 0 good runs were lost.

Those files are not graded.

## 5. Unseen evaluation material

The DAppSCAN unseen half (reservation in `eval/exposure.json`):

- the source file named by each label file;
- kept once per distinct content;
- only when it is **self-contained** (no `import` line), so that a compile failure reflects the compiler and not a missing dependency.

The files are ordered by sha256 of their content, and the first 200 are graded. Truth is the real outcome of the sandboxed Slither runner on the verified tools image: `ran`, `compile_failed` or other.

## 6. Metric and pass rule (frozen in `grade`)

- **Wasted run:** truth `compile_failed`.
- **Good run:** truth `ran`.
- For each policy:
  - **avoided:** wasted runs it skips;
  - **lost:** good runs it skips.

| Outcome | Condition |
|---|---|
| Insufficient | Fewer than 20 wasted runs or fewer than 20 good runs |
| Pass | L1 or L2 beats R0 |
| Fail | Neither does |

A learned policy X "beats R0" when both hold:
- `avoided(X) - avoided(R0) >= max(3, ceil(0.10 * wasted))`;
- `lost(X) - lost(R0) <= max(1, floor(0.02 * good))`.

Command, run once (resumable cache): `npx tsx eval/loop/grade-compiler-rule.ts <dappscan> <cache.json> > result.json`

## 7. Cost, review, and what is learned

- **Cost:** the run is offline. Each Slither run takes about 5–20 s, so up to 200 runs is under an hour of local compute, with no API spend.
- **Sentinel:** as for LX-0006.
- **Lesson:** written to loop memory as a `policy-lesson` naming the policy to use:
  - on **pass**, the learned policy that beat R0 (L2 if both did);
  - on **fail**, R0, because the learned table did not earn its complexity;
  - on **insufficient**, nothing changes.

  The planner applies this lesson to Slither selection in development runs only; production selection is unchanged. The result is operational efficiency, not a security improvement, and the Loop tab counts it that way.
