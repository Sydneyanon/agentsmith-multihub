# SCOUT-5 errata (the frozen `prereg.md` is never edited; these entries rule where they apply)

## E1 (7 Dec 2026, after the selection run, before any key was built and before any AI): one contest, not two
**What happened.** `sample5.py` (frozen at 6f810a7) on SCOUT-2's 20 `out` projects (`sample5-log.md`): one contest was eligible,
2024-10-ramses-exchange, and it passed the gate. The other 19 were ruled out:
- famous sponsor (R2): 7;
- sponsor already seen by the AI (R1): 3;
- size (R3): 3;
- no `foundry.toml` (R5): 2;
- Sherlock, so no pot in the contest repository (R6): 4.

**Widening tried, same rules, no rule changed:**
1. **Code4rena contests missing from SCOUT-2's list.** GitHub search lists 30. Taking the non-mitigation ones, SCOUT-2's blind-half
   rule leaves 2: 2023-12-initcapital and 2024-04-lavarage.
   - Both passed SCOUT-2's pre-check (`scout2-precheck.mts`, `precheck-e1.json` in the work folder: 0 refused).
   - lavarage's contest repository cannot be cloned, and its report names no audited commit, so it is out.
   - initcapital passed `scout2_meta.py`, DEV-LIB's parse and locate (unchanged; empty Web3Bugs file, which only attaches labels),
     and `sample2.py`'s sealed-hash, name-token, prior-use, scope and size checks.
   - The frozen `sample5.py` was then re-run, unchanged, on the 21-project pool (`sample5-e1.json`, `sample5-e1-log.md`). The
     order was initcapital, then ramses.
   - initcapital fails setup on its own: 39 imports do not resolve (`deps4.py`, fail-loud), so it fails gate step a. ramses
     passes again.
   - A first re-run reused ramses's project folder by mistake (the parent's error) and failed ramses on "folder exists". It was
     re-run from a fresh folder. The log kept is the clean one.
2. **Sherlock pots.** Sherlock's contest site and API are refused by this environment's network proxy (403). The contest
   repositories and judging READMEs state no pot or contest link, so the Sherlock candidates stay out under R6.

**Ruling taken (parent, logged for TSK and Grok).** SCOUT-5 runs on **one contest, 2024-10-ramses-exchange**. The prereg's rules
already grade "over the graded contests". Every other route to a second contest would change a frozen rule after seeing which
contests are left (the famous list, the not-seen rule, size) or need network access this environment refuses. None of that is
done without TSK's word.

**Effect.** Power is lower than planned. The blind key (`key5-log.md`) says ramses has 2 graded Medium locations, 2 H/M findings
(0 High) and a stated HM pool, so the pass mark's first rule needs one of 2 known Mediums. The run cost covers one contest.

**First-run files kept:** `sample5.json` and `sample5-log.md`.

## E2 (7 Dec 2026, building freeze 2, before any AI): how the tools read §4-§5
- **upstream/ (§4).** The rule "a GitHub URL on a README line containing 'fork'" finds nothing for ramses: its README says "forked
  intact from Univ2 and UniV3" on one line and links Uniswap/v3-core's audits on the next. The tool reads the rule as: **a GitHub
  repository linked within 2 lines of a line containing "fork"**, the contest's own organisation excluded. For ramses this gives
  Uniswap/v3-core at d8b1c63 (69 `.sol` files). No v2 or periphery repository is linked, so none is fetched.
- **KNOWN/ (§4).** The README's "Publicly Known Issues" section links a preliminary known-issues repository
  (`<contest>-known-issues`). The tool fetches it when linked. For ramses it cannot be cloned (private or removed), which is
  recorded. KNOWN/ holds the contest README and `4naly3er-report.md`; ramses has no bot report. The README also links a repository
  of invalidated submissions. That is judging output (contamination), so it is never fetched.
- **Report texts (§5).** As learned in SCOUT-4 T19, report texts for root cause come from the findings repository's `report.md`
  only (`rc5.py texts`, using `report_text4.section` unchanged).
- **ROOTCAUSE-ANY (§5).** Every hand-check PASS gets ROOTCAUSE-ANY, and a PASS AT a graded location also gets SCOUT-4's check
  there. A SAME from either counts. If one says SAME and the other DIFFERENT about the same finding, TSK rules (`grade5.py`).
- **Team base.** MAP also writes `test/scout4/ScoutBase.sol` (a deploy-and-initialize base), which later bundles start from,
  so each hunter does not rebuild the deployment.
- **Wrappers.** Echidna and Medusa compile through crytic-compile's Foundry platform with the harness config. Their corpora live
  outside the project tree, because Echidna's Foundry reproducers would otherwise be compiled into the next run. Medusa's
  compile target is the absolute project path. Each wrapper writes its full log to `project/<root>/.scout5/`, and the per-agent
  run counter sits outside the bundle (as SCOUT-4 E2).
- **Costs per agent** are read from each completion notice and written to `raw/usage5.tsv` as `<contest>-<STAGE or attempt id or
  HC-/RC- id>\t<tokens>`.

## E3 (7 Dec 2026, during MAP, before any hunter, triage or proof): the account's weekly usage limit stopped MAP
The ramses MAP agent (Opus 5.5, dispatched from the frozen `dispatch-hunt.txt` text) stopped early on an API error: the account's
weekly usage limit (HTTP 429), which resets 9 Dec 2026 03:00 UTC. This is an infrastructure stop, not a result (LESSONS §8). Its work
so far is kept in its bundle. **Ruling (parent):** after the reset the same agent is resumed with one message ("The usage limit has
reset. Continue the task from where you stopped; the instructions are unchanged."), not restarted, so nothing is re-sampled. Its
tokens are recorded as one MAP entry once the resumed agent ends. No design, prompt, tool or key changes. The key stays closed.

## E4 (7 Dec 2026, during the hunters, before triage): the same usage stop hit all four hunters
FUZZ, REVIEW-A, REVIEW-B and REVIEW-C all stopped early on the same weekly-limit error (HTTP 429). E3's ruling applies unchanged:
each agent is resumed with the same one message, not restarted, and its tokens are recorded once it ends. The MAP resume under E3
completed normally (279,612 tokens). No design, prompt, tool or key changes. The key stays closed.

## E5 (7 Dec 2026, proofs, before any hand check): usage stops, one out-of-bounds command, token overruns
- **Usage stops.** P01 and P02 stopped on the weekly-limit error and were resumed under E3's ruling, unchanged.
- **P02 ran one command other than `run-poc.sh`.** Its text at the stop says so and that it then used read-only tools only.
  The parent cannot see which command it was (transcripts are never read). `verify4.py` found no edited file, no new file
  outside `test/scout4` and a clean lint, and the clean re-run passes. The blind hand check judges the proof as it stands.
  Reported to TSK and Grok; not hidden, not re-run.
- **Token caps.** The prereg's caps are budgets given to the agent, not enforced cut-offs. Over cap: MAP 279,612 (250k),
  FUZZ 283,618 (500k, within), P01 170,394, P02 182,929, P03 131,752 (80k each). All tokens count in the cost.
