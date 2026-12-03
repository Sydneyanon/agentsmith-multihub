# Proposal: engine requests written by the Brain, and a record of who decided what

**Status: PROPOSAL for the owner's review. Nothing here is built.** Nothing changes the evidence rules, the promotion gate,
budgets, permissions or any frozen material. The daily cycle keeps doing what it does today until the owner approves this.

## Why

Today Claude decides what to build. The Forge computes weaknesses (W1 to W4) and fixed proposals (PR1 to PR4), but Claude chooses
the candidate, its design and its qualification suite, and the pass rule sits in Claude's own preregistration. That makes Claude
the Brain's permanent brain. This proposal moves three decisions, by fixed rules, to the Brain: **which weakness, which approach,
and which pass rule**. Claude stays the builder.

**Honest limit, stated first.** The Brain will pick its approach from a fixed catalogue written by people. Choosing from a
catalogue is not invention: the Brain cannot propose a method that is not in it. Adding to the catalogue stays a human decision,
reviewed like any rule change. What this gives is accountability: every candidate states, verifiably, which parts the Brain
decided and which a person did.

## 1. The engine request

A file `eval/forge/requests/<id>/request.json` (schema `agentsmith-engine-request/1`), **produced only by a pure Forge function
over committed records**: no AI call, no hand edits. Re-running the function at the same commit gives the same bytes; a test
checks that.

| part | content | rule |
|---|---|---|
| weakness | a weakness id (W1 to W4, or a new W5 below) and the **specific missed examples** it rests on: record path, item id, sha256 of the record | at least 3 examples from at least 2 sources; a single anecdote cannot open a request |
| diagnosis | **why** each example was missed, one fixed cause per example (below), computed from the record | an example whose cause cannot be computed is listed as `unexplained` and does not count towards the minimum |
| approach | one entry of the catalogue, chosen by the table below from the dominant cause | the table is fixed; ties go to the lower catalogue number |
| evaluation | examples, baselines, pass rule (below) | all fixed in the request; nothing is left for the builder |

**Miss causes** (computed per example, the first that holds): `M1 compile` (a producer abstained or failed to compile it);
`M2 policy` (a producer had a lead but a filter removed it); `M3 reach` (an experiment abstained, with its code); `M4 model` (the
model lacks the fact the mechanism depends on, by a fixed check per class); `M5 no-producer` (no producer has a detector or rule
for the item's class); `unexplained`.

**New weakness W5 (missed real pair).** For a vulnerable/fixed pair in the Knowledge Library whose vulnerable side no producer
located. This is how real pairs, the next milestone, turn into requests.

### The catalogue (v1, fixed by the owner's approval of this proposal)

| # | approach | answers cause | what the builder may produce |
|---|---|---|---|
| A1 | compiler and dependency reach (versions, remappings, settings) | M1 | tool and compile-context changes |
| A2 | experiment reach extension (linking, arguments, call kinds, deployment) | M3 | a new experiment version |
| A3 | model fact extension (a new fact in schema 2 or a new schema) | M4 | a new model-builder version, old one pinned |
| A4 | hypothesis rule over the model | M4, M5 | a new rule version |
| A5 | structural detector for one mechanism class | M5 | one detector |
| A6 | executor template (property or invariant test for one class) | M5 | one template |
| A7 | filter correction | M2 | a filter change with its own exposure check |

Selection table: M1 → A1; M2 → A7; M3 → A2; M4 → A3 when the missing fact is named by the check, else A4; M5 → A5, unless the
class is in the executor list → A6.

### The evaluation, fixed in the request

- **Examples:** the cited misses, split by a hash of each example id into a **development half** (the builder may read) and a
  **grading half** (named by id and sha256 only). Each positive needs its negative: the fixed side of a real pair, or a safe twin.
- **Baselines:** every current producer and the incumbent of the thing being replaced, run on the same examples.
- **Pass rule (template; only the numbers come from the request):** on the grading half, the candidate locates at least
  `k = ceil(half the positives)`, raises nothing on the negatives, locates more positives than every baseline, and breaks no
  committed qualification suite. Then the usual path: a real-code measurement on an unseen pool repository, independent review,
  blind measurement, owner approval. The request cannot shorten that path.

### Locking (the owner's safeguard)

1. The request is committed and pushed **before** any build commit. Its sha256 goes into `eval/forge/requests/LOCKS.json`, and an
   integrity test pins it (as `pool-integrity.test.ts` pins the amendment).
2. The Forge refuses to grade a candidate unless the request's lock commit is an ancestor of the first commit of every file the
   candidate lists as built (git ancestry, checked by a test).
3. After locking, the examples, baselines and pass rule are never edited. A change is a **new request** with a new id; the old
   one keeps whatever result it gets, including a failure. A grading run is written once and refuses to overwrite.
4. Limit: in this single-agent setup, "the builder does not read the grading half" is a procedure, recorded in the audit trail,
   not a technical barrier. The stronger form, grading in a separate session that never saw the build, is a later option.

## 2. The Forge grades by the request's rule

`gradeAgainstRequest(candidate, request)`: pure, applies only the request's pass rule to the recorded runs, and writes
`eval/forge/requests/<id>/grade.json` once. A pass makes the candidate `qualified-for-real-code-measurement`, never more. The
Forge still cannot promote: `promotionValid` is unchanged.

## 3. The decision record

Every candidate gets `decision`: for each of **weakness, approach, pass rule**, who decided: `brain`, `claude` or `owner`.
`brain` is recorded only when the candidate's field is **byte-equal to the Forge function's output at the lock commit**, which any
reviewer can recompute. Anything else is `claude` or `owner`, with the commit that set it.

Today, honestly: **0 of 3 for every existing candidate** (C-H2-STATE-2, C-X-STATE-SEQUENCE-2, C-FUNCTION-ID-1, C-SELECTION-1).
Their weaknesses came from lessons Claude wrote, and their designs and pass rules from Claude's preregistrations. They keep that
record; nothing is relabelled.

The Forge view shows the record per candidate and a running total, so progress towards "Claude is the builder, not the brain" is
a number anyone can check rather than a claim.

## What stays the same

Evidence rules; sealed material; the promotion gate; the AI budget (this uses no AI); production; the daily cycle, which may
*write* a request but never build, merge, deploy or promote. A request is a commit to a `brain-cycle/` branch for the owner to see.

## Build plan (after approval; each step tested before the next)

1. Schemas and the pure request function, with tests on synthetic records (fixed outputs, determinism, minimum-example rule).
2. W5 and the miss-cause computation, tested on synthetic Library pairs.
3. Lock checks and the ancestry test.
4. `gradeAgainstRequest` and the decision record, with tests; the Forge view.
5. Only then: let the daily cycle write requests, on its own branch.

## Questions for the owner

- **Q1** Approve the catalogue v1 and its selection table as written, or change them now (later changes are new versions)?
- **Q2** Minimum evidence to open a request: 3 examples from 2 sources?
- **Q3** Pass rule template: at least half the grading positives, zero on negatives, beat every baseline. Too strict or too loose?
- **Q4** Should the grading half be run in a separate session from the build, from the start (stronger, slower)?
