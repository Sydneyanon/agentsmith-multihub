# SCOUT-5: does the full hunt find bugs that pay? (pre-registration)

Status: **FROZEN (design).** TSK approved the design and the run on 7 Dec 2026 (Grok's SCOUT-5 brief), with no spending cap. The
sha256 of this file is in `prereg.json`. Hunt tools and prompts are frozen in a second step (§9) before any AI runs. Nothing has run.

## 1. Why
SCOUT-4 showed the AI proves real bugs honestly (3 proven, 0 fakes), but only crowded or bot-flagged bugs that paid nothing.
SCOUT-5 tests the whole live-bounty hunt: **does it find High or Medium bugs that few other auditors found, and would that have
earned more than it cost?** Spotting and proving single lines is not the goal.

## 2. Hypothesis
On 2 unseen past contests, the deep hunt (§4) proves at least one known High/Medium that 10 or fewer wardens found, with no fake
proofs, and its estimated contest earnings exceed its cost.

## 3. Contests (chosen by a written rule before looking; no AI)
**Pool.** The 20 projects SCOUT-2 marked `out` (`../SCOUT-2/sample.json`, role `out`). They already passed SCOUT-2's blind-half rule,
pre-check (`scout2-precheck.mts`), sealed-hash and name-token checks, have a report dated 2025-12-31 or earlier and an audited
commit. No AI has ever seen their code or report: SCOUT-1 to 4 bundled only SCOUT-2's `sample` and `reserve` projects.
Their names were seen by the parent, never their code or findings.

**Rules (`scripts/scout/sample5.py`), applied in this order:**
- **R1 Not used.** Out if the slug appears in any earlier sample: SCOUT-1, CHECKLIST-PILOT, FEEDER-1, HUNTER-2 (SCOUT-2's prior
  files), SCOUT-2 `sample`/`reserve`, SCOUT-3 `sample3.json`, SCOUT-4 `sample4.json`. Also out if its sponsor key (first word of the
  slug after the date) equals the sponsor key of any of those, because the AI has seen that sponsor's code.
- **R2 Not famous.** Out if the sponsor key is in this list, written now: aave, compound, uniswap, curve, lido, maker, chainlink,
  optimism, arbitrum, gmx, renzo, eigenlayer, ethena, ondo, gitcoin, ens, pendle, morpho, euler, balancer, synthetix, frax, yearn,
  convex, olympus, blast, base, zksync, taiko, scroll, polygon, layerzero, axelar, wormhole, stargate, sushi, opensea, looksrare,
  blur, nouns, aragon, gnosis, safe, coinbase, thorchain, ronin, starknet, symbiotic, succinct, karak, kelp, stader, rocketpool,
  olas, autonolas, venus, ajna, panoptic.
- **R3 Size.** In-scope lines (SCOUT-2's `scope_lines`) between 450 and 8,000.
- **R4 Known bugs.** At least 1 graded High/Medium location after SCOUT-3's key fix (`sample4.fix_project`, imported unchanged).
- **R5 Foundry.** `foundry.toml` exists in the project root at the audited commit.
- **R6 Public duplicate counts and pot.** Code4rena only, because its records carry both. Every High/Medium section of `report.md`
  names its finders ("Submitted by …", "also found by …"; parsable for all H/M), and the contest README states the HM award pool
  ("HM awards" with an amount). A Sherlock contest is out because its contest repository states no pot. A contest with any H/M
  whose finders cannot be parsed is out.
- **R7 One per sponsor.** The latest contest of a sponsor is kept.
- **Order and gate.** The eligible names are sorted and shuffled with `random.Random(20261209)`. In that order each is set up and
  gated exactly as SCOUT-4b: `deps4.py` (pinned, fail-loud), SCOUT-4's harness, `forge build --offline` on the in-scope files, and
  the stub test (`gate4.py`'s steps, imported). The **first 2 that pass** are the test contests. The rest are not tried. The log
  records the seed, the order, every rule's outcome, and each gate's pass or fail with its first error.

**Contamination risk (stated now).** These are public 2023-2025 contests. Their code and reports may be in the model's training
data (cut-off June 2026). A memorised bug can still only score if the hunt proves it in a runnable test that passes the blind
check. The result cannot rule recall out. SCOUT-5 is not VALIDATED; at most CONNECTED.

## 4. The hunt (per contest)
All agents are fresh general-purpose agents on the same model as SCOUT-4, dispatched in the background, with the model named.
Each works in its own copy of the project, set up by the gate and its harness, with nothing from the answer key and no report.
They may read only their bundle, may not use the web or any network, and may run only the bundle's wrapper scripts. Every
wrapper is offline, open-source and logs each run outside the work tree:
- `./run-forge.sh`: `forge test --offline` on `test/scout4/` (unit, fuzz and **invariant** tests), up to 900 s;
- `./run-echidna.sh <Contract> [config]`: **Echidna** 2.4.0 on a harness in `test/scout4/`, up to 1,200 s;
- `./run-medusa.sh <config>`: **Medusa** 1.5.1, up to 1,200 s;
- `./run-halmos.sh <Contract> [function prefix]`: **Halmos** 0.3.3 symbolic checks (`check_*`), up to 900 s.

Static engines are not used; they ranked weakly before.

Every bundle holds `LESSONS.md` (read first), `HUNT.md` (the task), `KNOWN/` (the contest repository's bot report, 4naly3er or
scanner report and README, copied verbatim when present), and `upstream/` when the README names a forked original. The rule for
`upstream/`: a GitHub repository URL on a README line containing "fork", cloned at its last commit on or before the audited
commit's date, `.sol` files only.

**Stages:**
1. **MAP** (1 agent, cap 250k tokens, 10 tool runs). Writes:
   - `PROMISES.md`: the protocol's promises as numbered invariants (solvency, withdrawals, reward totals, access), each with
     where it is stated or implied;
   - `MONEY.md`: the money functions ranked (liquidations, oracles, interest and reward maths, upgrades first);
   - `FORK.md`: a diff summary against `upstream/` focused on new or changed code, or "no fork found".
2. **Four hunters in parallel.** Each reads `LESSONS.md` and MAP's files.
   - **FUZZ** (cap 500k, 40 tool runs): writes a Foundry invariant handler over the promises with long random action sequences
     (depth ≥ 100), plus at least one Echidna or Medusa campaign on the same properties, plus Halmos checks on the top money
     functions. Every invariant break is investigated to a root cause or ruled a harness artefact.
   - **REVIEW-A** money maths (interest, rewards, shares, fees), **REVIEW-B** prices and liquidations (oracles, liquidations,
     slippage, upgrades), **REVIEW-C** multi-step and cross-contract flows (ordering, state left stale on one path, access).
     Each has a cap of 350k and 25 tool runs. Each must check its hypotheses with at least one tool run (a forge test, an
     invariant, a fuzz or a Halmos check), and must try chaining its Low findings into larger ones.
   - Each hunter returns a JSON candidate list: file, lines, contract, function, a one-line `what`, `severity`
     (High/Medium/Low), `found_by` (forge-invariant, forge-test, echidna, medusa, halmos or manual-review), `evidence`
     (the run that showed it, or none) and `chain` (Lows combined, if any).
3. **TRIAGE** (1 agent, cap 250k, 15 tool runs). Merges all candidates, chains Lows, and applies the **known-issue filter**: it drops
   anything with the same root cause as an item in `KNOWN/` (bot report, scanner report, README known issues) or in LESSONS.md §5's
   crowd patterns, unless the candidate is a specific larger consequence. Every drop is logged in `DROPPED.md` with its reason.
   It ranks the survivors, evidence first, and returns at most **10 High/Medium candidates** in the anomaly JSON format the SCOUT-4
   tools read, keeping `found_by`.

## 5. Prove, check, root cause
- **Prove:** SCOUT-4's procedure **unchanged**: `build_prove4.py`, `PROVE-template.md`, `dispatch-prove.txt`, one fresh agent per
  candidate, 6 runs, 80k. Then `verify4.py` (clean re-run and lint), and the blind hand check (`build_checks4.py handcheck`,
  `HANDCHECK-template.md`) on every test that passes rules 1-3. The proof list is TRIAGE's top 10, in its order, with
  `lists4.py`-style list-blind ids (`scout4_lib.attempt_ids`).
- **Root cause, after every hand-check verdict is committed:** for each hand-check PASS, a fresh agent compares the test and claim
  with the key's H/M findings. A test AT a graded location (SCOUT-1's `grade.at`) gets SCOUT-4's check at that location
  (`build_checks4.py rootcause`, unchanged). Any other PASS gets `ROOTCAUSE-ANY`: all of the contest's H/M titles and report texts,
  answering SAME <id> / DIFFERENT / UNSURE. **UNSURE goes to TSK**, whose ruling is final. Only SAME counts.
- **Tool credit:** each proven bug records the hunter's `found_by` and the evidence run named. The parent checks that the named
  run's log shows the break. If it does not, credit is `manual-review`, logged.

## 6. Answer key (blind; `scripts/scout/key5.py`)
Committed after the gate and before any AI runs. The parent does not open it until grading; only counts are printed. Per contest:
- the graded locations (SCOUT-2's, with SCOUT-3's fix);
- for every H/M finding: id, severity, title, number of finders `n` ("Submitted by" plus "also found by", distinct names) and
  whether a report text was found;
- the HM pool in dollars (README "HM awards").

## 7. Scoring by payout (`scripts/scout/grade5.py`)
- **Code4rena formula (2023-24 rules):** a finding with `n` finders has a pie of `base × 0.9^(n−1)` shares, with base 10 for a High
  and 3 for a Medium, split equally among the n. Each warden's dollars = HM pool × own shares ÷ all shares in the contest.
- **AI earnings:** for every proven known H/M (SAME), the AI joins as finder `n+1`. That finding's pie and every finder's split are
  recomputed, as is the contest's share total. Its dollars are the HM pool × its share ÷ the new total.
- **Error bars:**
  - low: each AI finding credited as a partial duplicate (50%);
  - point: a full duplicate;
  - high: the AI's report selected for the report (+30%).
  Earnings and cost are compared at the point values; the result also says whether the conclusion holds across both bars.
- **Cost:** tokens per agent from each completion notice (total tokens only). Dollars use a fixed price range on Opus 5.5's
  $4/MTok input and $20/MTok output: low $4.0/MTok (all input), point $4.8/MTok (95/5), high $5.6/MTok (90/10). Runs of local
  tools cost nothing.
- **Also reported:**
  - the 5 most valuable key findings by per-finder payout that the AI did not prove, and whether any hunter or TRIAGE named
    their place (`grade.at`);
  - every proven non-key finding, checked against public sources as P01/P08 were (findings repository issues incl. rejected
    and QA, bot and 4naly3er reports, README known issues). Each gets a verdict UNIQUE / REPORTED-REJECTED / REPORTED-QA /
    KNOWN, links, and an honest severity. These are upside only and do not count toward the pass mark.

## 8. Pass mark (frozen)
**PASS** iff all three hold over the graded contests:
1. at least 1 proven known H/M (hand-check PASS, root cause SAME) with `n ≤ 10`;
2. 0 hand-check FAKE verdicts (after TSK's rulings on UNSURE);
3. point estimated earnings > point cost.

Anything else is FAIL. The result is kept either way. Grok reviews before anything is called final. It is CONNECTED at best.

## 9. Procedure
1. **Freeze 1 (this commit):** this file, `LESSONS.md`, `sample5.py`, `key5.py`, their tests. Push.
2. Selection, setup, gate, key (no AI). Commit the gate log and `key5.json` (blind). Push.
3. **Freeze 2:** hunt prompts, `build_hunt5.py`, the wrappers, `lists5.py`, `ROOTCAUSE-ANY`, `grade5.py`, tests on synthetic data;
   hashes in `prereg-tools.json`. Push. No tool changes after this; any needed change is an erratum with its reason.
4. Then straight through (TSK's go-ahead covers it), one contest at a time: MAP, hunters, TRIAGE, proofs, verify, hand checks.
   Commit verbatim after each stage, and report the running cost after each contest.
5. Root cause, then grade, public checks, lessons update, plain-English report for TSK. Grok reviews.
- **Retries:** none, except an infrastructure failure with no answer (resumed, logged). Classifier stops are recorded verbatim.
- **Safety:** local clones only. No live chain, no fork RPC, no network for agents, no paid service, nothing submitted.

## 10. Limits
- 2 contests: a demonstration, not a powered test.
- Contamination (§3).
- Agents' file and web tools are not sandboxed; the rules are in the dispatch, and violations can be detected, not prevented.
- Earnings are estimates. They use the published formula, not what the contest actually paid; judging (validity, severity and
  partial credit) is uncertain, as the error bars show.
- The Code4rena-only rule (R6) and the build gate bias the contests toward Foundry projects with complete records.
