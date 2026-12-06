# RULES-1 experiment: pre-registration DRAFT (not frozen, not run)

**Status: draft for the main session to review.** Nothing here has been run on any graded material. No sample was drawn, no lead
was generated on a candidate file, and no sub-agent was dispatched. Before any graded attempt, the main session must: settle the
open choices in §8, write the frozen `prereg.md` and `prereg.json` (sha256 of every frozen file) in a new folder, commit and push
it. This draft is not that file and may change.

Written 2026-12-06 on branch `claude/rules-1`.

## 1. Hypothesis

A proof-writer that gets up to 3 **rule leads** finds the documented bug's location more often than the same proof-writer without
them. A rule lead is a RULES-1 property that Medusa or Echidna broke on the target, given with its call sequence and harness. As in
HUNTER-2, the proof-writer must give a verdict on each lead.

Why it might work: HUNTER-2 showed the proof-writer judges tips well (it rejected 20 of 21 wrong ones). But the static tips rarely
held the real bug: the true location was among the shown tips on only 3 of 9 picks. A broken property is a different kind of tip.
It comes with a concrete call sequence that already breaks an invariant, so it should point at real flaws more often.

Why it might not work:
- The rules apply only to code shapes they can bind (§2.3). On many files no rule applies, so there is no lead.
- A broken property can come from the harness's own assumptions rather than a bug. One example is a constructor argument bound to
  the wrong mock.
- The bugs in the sample need not be in the 13 classes the rules cover. Most DEV-LIB rows are `business-logic`.

## 2. Universe, sample and leads

### 2.1 Data allowed

- **DEV-LIB** only: pre-2023 contest findings, development data. It is read from commit `41ef08a` (branch `claude/feeder-1`), as
  in HUNTER-2.
- The rules were built **only** from MODERN-LIB: incidents dated 2023-01-01..2025-12-31, under TSK decision 29. MODERN-LIB's
  README forbids using it to measure the hunter. It is not used here.
- Nothing dated 2026 or later is read.
- No held-out, blind, dev-pool or sealed set is read.

### 2.2 The pool problem (must be settled first, §8 choice 1)

HUNTER-2's filter keeps DEV-LIB rows that compile, have `location.tier = report-lines` and have `licence.stored = true`. That
filter gives **163 rows in exactly 50 files**. All 50 files are already used:
- 20 CHECKLIST-PILOT picks;
- 15 FEEDER-1 picks;
- 15 HUNTER-2 picks.

This was checked on 2026-12-06 by comparing each pick's `(contest, main)` with each row's `(contest, location.file)`. No unused
file is left.

**Proposed: reuse the 50 files.**
- Draw one documented finding per file, using a new seed.
- Both arms meet the same files fresh. Each attempt is a new sub-agent with no memory of earlier runs.
- The cost: the orchestrator has seen earlier answers on these files, and the files are public (upstream-memory leakage, as in
  HUNTER-2 §7). Both arms are equally affected.
- The alternative is a new development source that passes the reservation and sealed checks. That needs a separate build, and
  TSK's word.

### 2.3 Leads, generated before dispatch (blind to the finding)

For each sampled file, the lead step runs before any attempt:
1. List every deployable contract in the file.
2. Run `scripts/fuzz-rules.ts --select-only` on each contract.
3. Run `scripts/fuzz-rules.ts` with the frozen default campaign:
   - Medusa: 2 workers, test limit 50 000, sequence length 30, 120 s timeout. Medusa 1.5.1 has no seed option.
   - Echidna: test limit 50 000, sequence length 30, seed 1.

The lead step reads code only. It never reads the finding, its lines or its class.

**Lead ranking.** Count the tools that broke each rule: both tools first, then one. Ties go by rule id. Keep at most 3 leads.

**Lead text.** Each lead holds:
- the rule id, title and plain statement;
- the shrunk Echidna sequence, or the Medusa sequence if only Medusa broke it;
- the generated harness file.

The lead text never says where the bug is. The proof-writer must find the location itself.

**Lead-present stratum.** A file is in it if the lead step gives at least 1 broken property. That status is known before
dispatch and depends only on the code. The share of files in this stratum is unknown. It is the first number the lead step
reports.

### 2.4 Primary population (§8 choice 2)

**Proposed: the lead-present stratum.**
- On files with no lead, the two arms get identical inputs. Those pairs can only add noise to the primary test.
- They are still run as a secondary ITT check, if the budget allows. They are an A/A check of the dispatch.

If the stratum has fewer than 6 files, there is no primary test. With fewer than 6 discordant pairs, McNemar cannot reach
p < 0.05. In that case the experiment is reported as "not testable on this pool", and no arm is run.

## 3. Arms

Both arms are HUNTER-2 arm H's configuration, unchanged except for the tips block:
- the same work-dir contents and `TASK.md` skeleton;
- the same sandboxed Foundry runner `run-tests.sh` (no network, 120 s per call);
- the same answer format (top answer and 2 runner-ups) and the same dispatch template;
- the model `opus`, with one fresh sub-agent per attempt.

The arms differ only in the tips block:

| | OFF (control) | ON (rules + fuzzers) |
|---|---|---|
| Static tips (Phase B engines) | none | none |
| Rule leads | none ("No leads for this file.") | up to 3 leads (§2.3); a verdict on each is required, as in HUNTER-2 (`confirmed` needs a passing `test/Lead<n>.t.sol`) |
| Fuzzers callable by the agent | no | no (leads are precomputed; the agent runs only Forge) |

The arm order alternates by pick, from a coin drawn with the sample seed.

This isolates one factor: rule leads. HUNTER-2 bundled two factors, so this design is cleaner.

## 4. Primary metric and pass rule

**Primary metric.** Top-answer location match, by the FEEDER-1 rule (code copied unchanged). The answer counts as a match when the
reported file is the pick's file and either:
- the reported lines intersect a range of the finding; or
- the reported function is one of the finding's functions.

**Test.** Paired exact two-sided McNemar, over the complete pairs of the primary population:
- b = OFF matched and ON did not;
- c = ON matched and OFF did not.

**PASS** only if p < 0.05 **and** c > b. Anything else is FAIL / not shown.
- Secondaries cannot turn a FAIL into a PASS.
- Changing the rules, campaign, lead ranking, lead text or task wording after the freeze makes a new experiment.
- Nothing is wired into the product, whatever the result.

**Secondaries.** These are reported, not decisive:
- catch (location plus accepted class);
- PoC passing;
- loc@3;
- the lead verdicts: true leads (a lead whose broken property lies at the finding's location) confirmed or rejected, and false
  leads confirmed or rejected;
- **lead precision**: the share of broken properties that point at the finding's function. This measures the generator directly,
  without the proof-writer.

## 5. Stop rule

The budget is **5.0M sub-agent tokens in total**. The stop rule works as in HUNTER-2:
- Before starting a pair, the orchestrator adds up the tokens already used, an estimate for running pairs, and an estimate for this
  pair.
- The estimate is the mean of completed pairs, or 350k before any pair is complete.
- It starts the pair only if the sum is at most 5.0M.
- Only complete pairs are graded.

Picks run in sample order, lead-present stratum first. A sub-agent that fails is recorded as failed and is not re-run.

## 6. Cost estimate

**Sub-agent tokens.**
- Arm OFF is HUNTER-2 arm H minus tips. HUNTER-2 used 2.71M tokens over 30 attempts (about 90k per attempt on average, both arms).
  Arm H with tips was estimated at 160–250k before the run. Assume about 150k for OFF.
- Arm ON adds up to 3 leads (harness files of 4–12 kB each) and the verdict tests. Assume about 200–260k.
- A pair costs about 350–400k. The 5.0M budget covers about **12–14 pairs**.

**Fuzzer compute (no tokens).** Measured on the RULES-1 fixtures (`README.md`):

| rule outcome | Medusa (median) | Echidna (median) | rule total (median) | rule total (worst) |
|---|---|---|---|---|
| holds (runs to the limit) | 18 s | 99 s | ~2 min | ~4 min |
| breaks | 6 s | 8 s | well under 1 min | |

- A file with k applicable rules costs at most about k × 2–4 minutes.
- With 2–6 applicable rules, that is about 4–24 minutes per file.
- All 50 files would take about 3–20 hours in sequence on this machine. Parallel runs are possible, since the sandbox allows
  4 at once.
- Real code is larger than the fixtures, so these figures are a lower bound.

**Money.** No paid service, RPC or network is used. The fuzzers run offline in the C4 sandbox from the verified image (lock
`c2cc3559…`).

## 7. Limits stated now

- **Applicability.** The harness deploys the target with constructor arguments bound by name. It supports pragmas that allow
  solc 0.6.12 or later. It cannot set up multi-contract systems (proxies, factories, registries) without a hand-written
  `--ctor-args` override. The override is not allowed in the experiment, because it would need a human who has looked at the
  target. Many DEV-LIB files will get no lead.
- **Class mismatch.** The rules cover 13 MODERN-LIB classes. Most DEV-LIB findings are `business-logic`, `access-control` or
  `token-accounting`. A null result may only mean that the leads point at other bugs.
- **Harness false positives.** Some rules use loose bounds: R04 allows a 2× step, R05 requires at least half the pro-rata value,
  R08 allows a 10% band. Some use name heuristics, such as which constructor argument is "the token". A broken property is a lead,
  not a finding. The verdict step is meant to catch these.
- **Medusa is not seeded.** Its counterexamples differ between runs. Echidna is seeded (seed 1). A lead is "broken" if either tool
  broke it, so the leads are not exactly reproducible.
- **Rules were tuned only on synthetic fixtures** written for RULES-1. They were not tuned on DEV-LIB or MODERN-LIB code: no rule
  has been run on either.
- **Upstream-memory leakage** and reuse of the 50 files (§2.2) apply equally to both arms.
- **Power.** About 12 pairs. Only a large one-way effect can show (6–0: p = 0.031; 8–1: p = 0.039).

## 8. Open choices for the main session (decide before freezing)

1. **Pool.** Reuse the 50 DEV-LIB files (proposed), or build a new dev source that passes the checks.
2. **Primary population.** The lead-present stratum (proposed), or all files (ITT).
3. **Lead step on all 50 files before the freeze.** This is code-only and blind to the findings, and it tells whether the
   experiment is testable (§2.4). It is not grading: no answer exists yet and no finding is read. Proposed: run it, and freeze
   the leads (sha256) in `prereg.json`.
4. **Base arm.** HUNTER-2 arm H's configuration without static tips (proposed), or arm A (no runner).
5. **Budget.** 5.0M tokens (proposed).
