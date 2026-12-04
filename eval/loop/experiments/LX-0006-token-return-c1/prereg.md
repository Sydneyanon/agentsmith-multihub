# LX-0006: unchecked-call/token-return/c1, discarded ERC-20 return values

Registered 2026-12-04, before grading. This file is never edited after it is pushed. Amendments and the result are new files in this folder.

## 1. Problem (documented weakness)

The active structural analyzer models `unchecked-call`, but only for low-level calls (`.call`, `.send`, `.delegatecall`). On the DAppSCAN development half (real audited contracts, see §4) it finds **1 of 52** functions that auditors labelled SWC-104 (recall 0.02).

Most of those labels mark an ERC-20 `transfer`, `transferFrom` or `approve` whose returned boolean is thrown away. A token that returns `false` on failure then lets the contract carry on as if the tokens had moved.

## 2. Hypothesis

A structural rule that flags a statement consisting only of a token call with ERC-20 arity, with its result discarded, adds that missing case to the `unchecked-call` class. On unseen real audited contracts it raises recall well above the active rule, at a precision clearly above a text search, and above a matched random choice.

## 3. Systems

| | What | Where |
|---|---|---|
| **Under test** | The active unchecked-call findings plus the candidate's findings: what the analyzer would report if the candidate were promoted | `apps/api/src/engine/candidates/unchecked-token-return-c1.ts`, combined in `eval/loop/grade-dappscan.ts` (`SYSTEMS["SWC-104"]`) |
| **Frozen baseline** | The active structural analyzer (`analyzeSources`, class `unchecked-call`), counted from its real output | `apps/api/src/analysis/solidity/specialists.ts` at this commit |
| **Text null** | A function whose lines contain `.transfer`, `.transferFrom`, `.approve`, `.send`, `.call` or `.delegatecall` (comments stripped) | grader |
| **Random null** | 20,000 seeded draws of as many functions as the system flagged, taken from the text null's flags | grader |

The candidate is a separate module. The active analyzer never calls it, and nothing promotes it.

## 4. Development material (already used, never graded)

DAppSCAN (`InPlusLab/DAppSCAN` @ `66a56619c44770e05c2db600fa6468115ff0dcd5`) development half: 283 DApp folders whose sha256(raw UTF-8 folder name) starts with 0-7, as reserved in `eval/exposure.json`. That gives 447 label files and 443 evaluable source files. The result is in `dev-run.json`:

| Dev half | System | Active | Text null |
|---|---|---|---|
| Recall (52 positives, 29 DApps) | 0.69 | 0.02 | 0.75 |
| Precision | 0.156 | 0.167 (6 flags) | 0.062 |
| Bootstrap 95% CI of precision difference vs text | [0.051, 0.147] | | |
| Random null p | < 0.0001 | | |
| Harmless / vulnerable controls flagged | 0 of 13 / 7 of 7 | 0 / 2 | 10 / 7 |

The rule was written once, from SWC-104 and the ERC-20 standard, after the author had seen the dev-half SWC-104 label lines (that is how the gap was found). It was **not changed** after its first dev run.

## 5. Unseen evaluation material

The DAppSCAN **unseen half**: 323 DApp folders with first hex digit 8-f. No label file or source file of it has been opened or checked out. It is checked out only after this registration is pushed, and only the label files and the source files they name.

- **Part A / part B (replication):** the unseen DApps split by the second hex digit of the same hash (0-7 is A, 8-f is B). Each part must hold on its own.
- **Contamination, declared:**
  - DAppSCAN is a published dataset. Its existence and labelling style were known.
  - ERC-20 unchecked-return is a well-known audit finding. The rule encodes general knowledge, not knowledge of these contracts.
  - Labels are incomplete: an unlabelled function is counted as a negative, so all three systems' precision is understated in the same way.

## 6. Metric and pass rule (frozen in `eval/loop/grade-dappscan.ts`, `verdict`)

The unit is a function with a body in an evaluable file. It is positive when an SWC-104 label line falls inside it; a system flags it when it reports a line inside it. Byte-identical source files are kept once.

| Outcome | Condition |
|---|---|
| Insufficient | Fewer than 20 positive functions overall, or fewer than 8 in either part |
| Pass | P1–P5 all hold |
| Fail | Any check fails |

- **P1.** Recall ≥ 0.5 overall and ≥ 0.4 in each part.
- **P2.** Recall at least 0.30 above the active rule overall, and more true positives than the active rule in each part.
- **P3.** Precision above the text null overall, with a DApp-cluster bootstrap 95% lower bound of the difference > 0, and precision above the text null in each part.
- **P4.** Random-null p < 0.01 overall and < 0.05 in each part.
- **P5.** Controls (`eval/loop/controls/swc-104/ReturnControls.sol`, authored before the SWC-104 dev run): at most 1 harmless function flagged, and at least 6 of 7 vulnerable functions flagged.

Command, run once: `npx tsx eval/loop/grade-dappscan.ts <dappscan> unseen SWC-104 eval/loop/controls/swc-104 > result.json`

## 7. Cost model

The run is offline, with no API spend. The candidate is one parse and one walk per file, and the active analyzer already parses every file.

The execution cost that matters is the reviewer's: each flag is a function a person must read. That cost is measured by precision (P3) against the text search a reviewer would otherwise use, and by flags per true positive, which the result reports.

## 8. Review and promotion

- **Sentinel.** A fresh, independent reviewer gets the frozen files, this registration and the raw result, but not the author's reasoning. It re-runs the frozen grader from the pinned hashes and checks the verdict against the raw rows.
- **Promotion.** None automatic. A pass makes the candidate `awaiting the owner's approval`, and the active analyzer stays unchanged.
- **Later use.** A later investigation (D-0002) may run it in shadow only, with its leads labelled candidate.
- **Records.** A fail or insufficient result is recorded and kept.
