# Rescue pilot R1: pre-registration (12 Dec 2026, written and pushed before any agent of this pilot runs)

TSK's authorisation (12 Dec 2026): build an unseen contest set and lock it away from the research agents; run a small,
strictly capped pilot that compares normal AgentSmith with AgentSmith plus the rescue stage; send rescued findings
through the complete verification pipeline; have Sentinel check every claimed improvement; measure false alarms.
"The false-alarm limit must be explicit before the experiment starts." The 6-7M full experiment is NOT approved; this
pilot decides only whether to ask for the next stage.

## Question
Does adding the rescue stage (re-triage of the first-pass reviewers' dismissed items, with forge tests, then checker v5,
harm verifier hv2.1 and the model judge) recover genuine Medium/High bugs that normal AgentSmith misses, without an
unacceptable rise in false alarms or human review load?

## Unseen set (frozen)
Three Code4rena contests from 2025, chosen before any agent output, none used in earlier practice, none on the hub's
bounty list, all building with forge including tests:

| case | repo @ commit | project folder |
|---|---|---|
| sukukfi | code-423n4/2025-11-sukukfi @ 18fe2578cf1c6203dac7ff21513533010f3dda3e | repo root |
| bitvault | code-423n4/2025-04-bitvault @ 8626a2ee610a16a11924683d51e77efd4b159f3d | contracts/ |
| hybra | code-423n4/2025-10-hybra-finance @ 17d72f0b95e6d320e13c4e33ffc68eaad440e8a7 | ve33/ only |

- Selection exclusions: contests used in payment-validity practice (covenant, ekubo, sequence, monetrix, k2, panoptic,
  megapot, cap, gte, olas, brix) and projects on the hub list (intuition, flare/fasset, lido, kinetiq, silo).
  morpheus (2025-08) was dropped because it is Hardhat-only without its dependencies.
- hybra `cl/` is left out to keep the pilot small; key findings located only in `cl/` (by file path in the report) are
  out of scope for this pilot and are listed separately, not counted as misses.
- Key: the published reports' High and Medium findings, 16 in all (sukukfi H-01, M-01..M-03; bitvault M-01, M-02;
  hybra H-01, M-01..M-09), matching each report's own totals. Stored outside the repo and outside every agent's
  sandbox, mode go-rwx; sha256 of findings.json = e4b7036b21b197c8b30b71dec63dd7b7e2f8fd1c01a8d991aaa7f336c4209ea9.
  The operator (this session) has not read the finding texts and does not read them before grading. Only the matcher
  and, after grading, the operator read them.
- Repo content is left as published at the contest commit. sukukfi's workspace contains the sponsor's pre-contest
  automated-audit file (`2025_11_sukukfi_v12.md`); under Code4rena rules such findings are known issues and cannot be
  key findings. Hybra's equivalent files (`Hybra-V12-output.md`, `audit/`) sit outside `ve33/` and are not in the
  workspace. A live run sees the same files, and both arms see them alike.
- Limitation, stated now: no Code4rena report after June 2026 exists to use, so the models may have seen these reports
  in training. Prior exposure helps both arms equally (the rescue arm is the same base runs plus one stage), so it
  cannot create a difference by itself; it may inflate base recall.

## Arms (paired)
- **Normal (N):** per case, the engine (hunt-engine @ bb850dc, stage0 + stage1 + AI task emit, `tools/make_base.py`)
  and two first-pass reviewers, A (value flows) and C (state over time), Opus, the engine's `01b-review.md`, the
  LW-1 wrapper (`prompts/WRAPPER.txt`) plus one line about the session size limit (`prompts/WRAPPER-R1.txt`), and
  `similar-patterns.json` empty (as in LW-1, to avoid leaking library answers). N's output is the union of the two
  runs' claims.
- **Rescue (R):** exactly N's runs, plus one rescue agent per case (Opus, `prompts/RESCUE.txt` = the precheck triage
  rule + evidence format v7) over both runs' seen-low and dropped items. Its claims go through checker v5
  (`tools/triage_filters.py`, with N's claims as prior claims for the duplicate rule), then hv2.1
  (`tools/harm_verifier_v2.py`), then the judge (`tools/hv_judge.py`, Fable, default caps). R's output is N's claims
  plus rescue claims that end VERIFIED or HUMAN_REVIEW. Rescue never removes or changes an N claim.
- **Harness:** before any reviewer runs, one harness agent per case (Opus, `prompts/HARNESS.txt`) writes Defaults.sol,
  DeployRef.t.sol, HarmOracle.sol and harness.json from the code and README only. It never sees the key, any reviewer
  output or the rescue items. The operator freezes case.json from it (scope from the engine, exclusion text from the
  README's known-issues section, the harness's routine/env_allow/threshold) and checks that test_deploy_ref and the
  oracle sanity test pass with HARM = 0. If a case's harness fails, the rescue arm of that case is reported as a
  coverage failure (its rescue claims cannot be verified), not as a negative or a positive.

All agents run through `tools/capped_agent.py` (bubblewrap sandbox, no network, only their own folder, enforced token
cap). Every run folder has a random id; the case/arm map is kept outside every sandbox.

## Grading
1. **Matcher** (Opus, `prompts/MATCHER.txt`, one per case): holds that case's key; sees every N claim and every rescue
   claim of the case (including rescue claims the pipeline rejected) shuffled, under random claim ids, with no arm or
   stage label. Per claim: matched key id or none.
2. **Sentinel** (Fable, `prompts/SENTINEL.txt`): for every rescue claim that ends VERIFIED or HUMAN_REVIEW, blind to the
   key and to the matcher: re-runs the test and control, checks realism and root cause, rates severity under C4 rules.
   real = genuine Medium/High that reproduces.
3. **Reproduction:** each counted rescue find must also give the same hv2.1 mechanical verdict on a second run.

## Measures (all reported, per case and in total)
- **R_key**: key findings matched by a rescue claim that ends VERIFIED or HUMAN_REVIEW, is Sentinel-real and reproduces,
  and that no N claim of the same case matches. (Main gain measure.)
- **R_new**: rescue claims at VERIFIED or HUMAN_REVIEW with no key match that Sentinel rates real Medium/High.
  Reported as "possible extra findings" (the contest's judges did not accept them, so they are weaker evidence).
- **False VERIFIED**: rescue claims ending VERIFIED that Sentinel rates not real.
- **False HUMAN_REVIEW**: rescue claims ending HUMAN_REVIEW that Sentinel rates not real.
- **Human review load**: number of rescue items ending HUMAN_REVIEW, and an estimate at 20 minutes per item.
- **Missed rescues**: key findings that appear in N's dismissed lists (matcher check on the dismissed items of runs
  whose claims miss them) and that rescue dismisses or the pipeline rejects; split by stage (rescue agent, v5, hv2.1,
  judge). Pipeline rejections of key-matched rescue claims are reported as verification false negatives.
- **N recall**: key findings matched by N claims (context for the paired comparison).
- **Cost**: tokens (runner basis: largest context + output), processed tokens and dollars, per stage.

## Explicit limits (fixed now; any breach makes the result NO-GO whatever the gains)
- **L1 false VERIFIED**: at most 1 across the whole pilot.
- **L2 false HUMAN_REVIEW**: at most half of all rescue items ending HUMAN_REVIEW (judged when there are at least 2).
- **L3 review load**: at most 6 rescue items ending HUMAN_REVIEW in total (2 per case, about 2 hours of human review).
- **L4 no dismissal by rescue**: N's claims are passed through unchanged; a check confirms R ⊇ N. (Rescue cannot make a
  bug that N found disappear.)
- **L5 reproducibility**: a find that does not reproduce (Sentinel re-run, second hv2.1 run) does not count; if a
  claimed improvement cannot be reproduced at all, the pilot reports no improvement.

## Outcome rule
- **PROMISING** (ask TSK for the next staged budget): L1-L5 hold, and R_key >= 1 or R_new >= 2.
- **NO-GO**: any limit broken, or R_key = 0 and R_new < 2.
- **INCOMPLETE**: the pilot hard cap is reached, a safety check stops an agent, or two or more cases fail their harness.
  A capped run's outputs are kept and reported as capped.
The pilot cannot show the +2 milestone by itself (3 cases); PROMISING means only "worth the next stage".

## Caps (runner token basis; dollar caps as backstop)
| stage | runs | cap per run (margin) | stage total |
|---|---|---|---|
| harness | 3 | 120K (15K), $8 | 360K |
| base reviewers | 6 | 160K (15K), $10 | 960K |
| rescue | 3 | 180K (15K), $12 | 540K |
| judge (per mechanically passing item) | <= 10 | 60K (12K), $3 | <= 300K |
| matcher | 3 | 60K (12K), $3 | 180K |
| Sentinel | 1-3 | 120K (15K), $8 | <= 240K |

**Pilot hard cap: 2.5M tokens and $120.** The driver refuses to start a run whose cap would take the committed total
past the hard cap. If the judge would need more than 10 runs, the items beyond 10 are reported UNJUDGED (not counted
as finds). Expected spend: about 1.6-2.0M tokens.

## Frozen files
`SHA256SUMS` lists every file in this folder plus the tools used (engine commit, v5, hv2.1, judge, runner, guard,
sandbox). Nothing in this folder is edited after this commit; deviations and results are new files.
