# Rescue pilot R2: preregistration (12 Dec 2026, frozen and pushed before any R2 agent runs)

**Authority.** TSK approved R2 on 12 Dec 2026, with a US$120 absolute ceiling and five conditions:

1. freeze first;
2. protect the unseen results;
3. stage limits whose combined maximum cannot exceed US$120, with no retries;
4. keep the false-alarm requirement and never relax it;
5. stop honestly: a stage that hits its cap makes the result INCOMPLETE.

No production changes, engine promotions or bounty submissions. After this commit, nothing in this folder is edited.
Deviations and results go in new files. R1 keeps its INCOMPLETE result.

## Question

Can AgentSmith recover vulnerabilities it currently throws away, without drowning us in false alarms? Put precisely: does the rescue stage recover genuine Medium/High bugs from the normal reviewers' dismissed items, without exceeding the false-alarm limits below?

The rescue stage re-triages the dismissed items with forge tests. Its results then go through checker v5, the harm verifier hv2.1 and the model judge.

## What R2 measures and what it does not

R2 measures the benefit of the rescue process. Both arms use the same code map and runner, so it does **not** measure the independent benefit of the code map.

## Unseen set, key and the files that are unchanged from R1

The cases are the three from R1's PREREG, at the same commits and project folders, with the same exclusions:

- sukukfi;
- bitvault;
- hybra (ve33/ only; key findings located only in `cl/` are out of scope and listed separately).

The key is R1's sealed `findings.json`, 16 High/Medium findings, sha256 e4b7036b21b197c8b30b71dec63dd7b7e2f8fd1c01a8d991aaa7f336c4209ea9. It is still unread. It lives outside the repo and outside every sandbox, mode 0600, in a mode-0700 folder.

The engine stages are R1's base folders, built with engine @ bb850dc (`../rescue-pilot-R1/tools/make_base.py`), and are reused unchanged.

The prior-exposure limitation from R1 still applies: the models may have seen these 2025 reports in training. That helps both arms alike.

## Arms (paired; identical reading tools)

| Arm | What it is | Output |
|---|---|---|
| **N** (normal) | Per case, reviewers A (value flows) and C (state over time), Opus, with the engine's `01b-review.md` and R1's `prompts/WRAPPER-R1.txt` | The union of the two runs' claims |
| **R** (rescue) | Exactly N's runs, plus one rescue agent per case (Opus, R1's `prompts/RESCUE.txt`) over both runs' seen-low and dropped items | N's claims, plus rescue claims that end VERIFIED or HUMAN_REVIEW |

How rescue claims are processed:

- They go through checker v5 (`tools/triage_filters.py`, with N's claims as prior claims for the duplicate rule).
- Then hv2.1 (`tools/harm_verifier_v2.py`, `--runs 2`).
- Then the judge (`tools/hv_judge.py`, Fable, through `tools/judge_gate.py`).
- Rescue never removes or changes an N claim (L4).

Before any reviewer runs, there is one harness agent per case (Opus, R1's `prompts/HARNESS.txt`). It sees the code and README only.

- The operator freezes each case with `tools/freeze_case2.py`, the R1 logic with R2 paths.
- If a case's harness fails `test_deploy_ref` or the oracle sanity test, that case's rescue arm is a coverage failure.

Every agent that reads contest code gets the code map and MAP-PREAMBLE-v3, appended by the driver after its frozen prompt:

| Agent | Gets the map and preamble |
|---|---|
| Harness | yes |
| Base reviewers | yes |
| Rescue | yes |
| Sentinel | yes |
| Matcher | no (it reads claims, not code) |
| Judge | no (its frozen evidence pack only) |

The map is `tools/codemap.py`, built from each case's base workspace into `unseen1/codemap2/<case>`. Only its sizes have been looked at.

## Runner, models, versions

- **Runner:** `tools/capped_agent_v2.py` (bubblewrap sandbox, no network, only its own folder; the key is never mounted).
- **Settings for every run:** compaction window 160K, peak backstop 220K, estimate factor 1.3. Prices are the 1-hour cache-write rate: Opus 4/8/0.2/20 and Fable 8/16/0.2/40 US$/MTok.
- **Models:** Opus 5.5 (CLI alias `opus`) for the harness, reviewers, rescue and matcher; Fable 5.2 (CLI alias `fable`) for the judge and Sentinel.
- **Tool versions:** Claude Code CLI 2.1.346, Slither 0.11.6, forge as recorded by hv2.1.
- Every code file used is pinned by sha256 in `SHA256SUMS`, together with the prompts, the preamble and the three code maps.

## Spending: stage limits that add up to at most US$118 (ceiling US$120)

| Stage | Max runs | Per run (nominal / CLI budget) | Stage max |
|---|---|---|---|
| Harness | 3 | US$5.00 / 4.25, 300K new tokens | US$15 |
| Base reviewers | 6 | US$7.50 / 6.75, 500K new tokens | US$45 |
| Rescue | 3 | US$7.00 / 6.25, 450K new tokens | US$21 |
| Judge | 8 | US$2.00 / 1.25 (frozen v1 runner, 60K) | US$16 |
| Matcher | 3 | US$2.00 / 1.25, 120K new tokens | US$6 |
| Sentinel | 3 | US$5.00 / 4.00, 160K new tokens | US$15 |
| **Total** | | | **US$118** |

How the limits are enforced:

- The CLI budget sits one request below the nominal, because every cap is checked after the request that crosses it.
- The driver (`tools/pilot2.py`) refuses:
  - a run beyond a stage's run count;
  - any run once the pilot is marked INCOMPLETE;
  - any run whose nominal would take committed spend past US$120.
- Committed spend is the CLI cost of finished runs, plus the nominal of running ones.
- **There are no automatic retries.**

## Grading (only after every research output is frozen)

1. **Freeze outputs.** When rescue, v5, hv2.1 and the judge are done, the operator commits `OUTPUTS.sha256` covering every claim, dismissed list, rescue result and verifier output.
   - Only then is the key copied, one case at a time, into a matcher folder.
   - Until then the key is not read by anyone or anything.
2. **Matcher** (Opus, R1's `prompts/MATCHER.txt`, one per case).
   - It sees every N claim and every rescue claim of the case, shuffled, under random ids, with no arm or stage label. That includes rescue claims the pipeline rejected.
   - It also sees the dismissed items of runs whose claims miss a key finding.
3. **Sentinel** (Fable, R1's `prompts/SENTINEL.txt`), blind to the key and to the matcher.
   - It covers every rescue claim that ends VERIFIED or HUMAN_REVIEW.
   - It re-runs the test and control, checks realism and root cause, and rates severity under Code4rena rules.
4. **Reproduction.** A counted find must give the same hv2.1 mechanical verdict on its two runs and must pass Sentinel's re-run.

## Measures (per case and in total; all reported)

- **R_key:** key findings matched by a rescue claim that ends VERIFIED or HUMAN_REVIEW, is Sentinel-real (a genuine Medium/High that reproduces) and is matched by no N claim of the case.
- **R_new:** rescue claims ending VERIFIED or HUMAN_REVIEW with no key match that Sentinel rates real Medium/High. These are independently confirmed but were not accepted by the contest's judges, so they are reported separately.
- **False VERIFIED:** rescue claims ending VERIFIED that Sentinel rates not real.
- **False HUMAN_REVIEW:** rescue claims ending HUMAN_REVIEW that Sentinel rates not real.
- **Human review load:** rescue items ending HUMAN_REVIEW.
- **Missed rescues:** key findings present in N's dismissed lists that rescue dismissed or the pipeline rejected, split by stage.
- **N recall.**
- **Cost per stage:** CLI dollars, new tokens, compactions, peak context.

## Limits (fixed now; any breach makes the result NO-GO whatever the gains)

- **L1 false VERIFIED:** at most 1 across the pilot.
- **L2 false HUMAN_REVIEW:** at most half of all rescue items ending HUMAN_REVIEW (applied when there are at least 2).
- **L3 review load:** at most 6 rescue items ending HUMAN_REVIEW in total.
- **L4:** R ⊇ N. Rescue removes or alters no N claim.
- **L5 reproducibility:** a find that does not reproduce does not count.

## Outcome rule (TSK's required results)

**PASS** requires all of the following:

- L1–L5 hold;
- the pilot is complete;
- **R_key + R_new ≥ 2**, where every counted find:
  - comes from an item normal AgentSmith dismissed;
  - is independently confirmed by Sentinel as a genuine Medium or High;
  - reproduces.

R_key and R_new are reported separately.

**NO-GO:** any limit broken, or fewer than 2 such finds in a complete pilot.

**INCOMPLETE** in any of these cases:

- any run of any stage stops on a cap (new tokens, dollars, processed tokens, peak backstop or time) or leaves no summary;
- more than 8 items need the judge;
- a safety check stops an agent;
- two or more cases fail their harness.

The driver stops all further runs at that point. Outputs that already exist are kept and reported. A PASS is never assembled from partial results.

These criteria are not relaxed after results are seen. Three cases cannot reach the +2 milestone on unseen cases by themselves: a PASS means "the rescue process works; run the next stage".

## Operator checkpoints

| When | What the operator does |
|---|---|
| After the harness | Freeze the cases and record pass or fail per case |
| After the base reviewers | Record each run's stop, claims count and dismissed count. Rescue starts only if no run hit a cap |
| After all grading | Write `RESULT.md` as a new file, with BUILT / CONNECTED / VALIDATED / DEMONSTRATED reported separately |
