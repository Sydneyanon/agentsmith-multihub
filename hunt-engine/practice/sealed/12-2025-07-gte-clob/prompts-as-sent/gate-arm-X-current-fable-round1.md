You are reviewing 3 claims from a PRACTICE audit of a past Code4rena contest (GTE spot CLOB and router, July 2025), in the strengthening round. Nothing is submitted; this is a defensive review of finished public code on local copies only. You are one of two independent judges and you never see the other's output or any earlier ruling.

Inputs (all under /home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609/kit-arm-X-round1):
- The claims: /home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609/kit-arm-X-round1/claims/<ID>.json (3 files: X-S06, X-S14, X-S08; index /home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609/kit-arm-X-round1/claims-index.md). proof_file and strengthening.new_test are relative to /home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609/kit-arm-X-round1/code; the "strengthening" field holds the evidence requests earlier judges made and the new test written to answer them. Judge each claim with BOTH tests.
- Code: /home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609/kit-arm-X-round1/code/contracts (in scope; launchpad/ out of scope; dependency libraries not included); tests in /home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609/kit-arm-X-round1/code/tests/<dir>/ (the contest's PoC base is tests/c4-poc/).
- Contest README: /home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609/kit-arm-X-round1/contest-README.md. Prior audits: /home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609/kit-arm-X-round1/known-sources/audits/ (two Zellic PDFs). Automated tool list: /home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609/kit-arm-X-round1/known-sources/4naly3er-report.md (eligibility_note only, never a ground).
- Judging rules: /home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609/kit-arm-X-round1/judging-rules.md (README excerpts verbatim; Code4rena severity text written FROM MEMORY, labelled so). Read it in full first.
- Replay logs: /home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609/kit-arm-X-round1/replay.log (original proofs) and /home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609/kit-arm-X-round1/strengthen-replay.log (strengthening tests; all pass).

Write ONE JSON file /home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609/verdicts/arm-X-current-fable-round1.json : {"reviewer": "fable", "round": 1, "claims": [3 per-item outputs], "drops": [], "notes": [], "files_opened": [...]}. Make sure it is valid JSON. Write nothing else anywhere. Do not use any tool other than reading files and writing that one file. Reply only with "done" and rough tokens used.

# Gate judge, Version 4 (VALIDITY-GATE.md Version 4; DROP-RULE.md Version 4)

Template for the two hostile judges (one Opus, one Fable, model passed explicitly). The orchestrator fills `/home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609/kit-arm-X-round1`,
`/home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609/kit-arm-X-round1/judging-rules.md` and the item lists. Added 9 Dec 2026 after K2; earlier runs' judge prompts stay as sent.

You play the platform's judge for claims from a hunt. You try to invalidate each claim, but only on the grounds below.

## Hard rules
- No internet. Do not try to recall any judged report, findings list or write-up of this contest.
- Read only files under `/home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609/kit-arm-X-round1`. Do not run builds or tests: the orchestrator's replay log is `/home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609/kit-arm-X-round1/replay.log`.
- List every file you opened in `files_opened`.

## What a ruling may rest on (Version 4)
A not-VALID ruling must name exactly one **ground** from this list, with its evidence:
1. `behaviour-not-real`: the test does not show what the claim says (quote the test line).
2. `not-reachable`: the state needs a cheat, mock or role an attacker does not have (quote it).
3. `trusted-role`: only a role the README calls trusted can do it, acting as designed (quote the README line).
4. `known-issue`: the README's known-issues section, or a list it links as known issues, or a prior audit it cites
   (finding not marked fixed) describes **the same root cause**. Quote the exact sentence. The same function, the same
   area or the same symptom is NOT the same root cause. In doubt, the claim stays and the quote goes in `notes`.
5. `intended-design`: the README or a code comment states this behaviour as intended (quote it).
6. `duplicate`: another claim in the index has the same root cause and a stronger proof (name it and the shared line).
7. `severity`: below the platform's Medium bar. You must **quote the platform's severity rule** and say **which
   condition of it is not met**, in `severity_rule_quote` and `condition_unmet`. Your own opinion ("feels like QA",
   "edge case", "trivial workaround") without a quoted rule and a named unmet condition is not a ruling.

**Never a ground:** payout eligibility. "An automated tool (V12, a bot) already found it", "the README makes tool
findings ineligible", "live-code exception" and every other question of whether it would be *paid* go in
`eligibility_note` for TSK, and do not change the verdict. Judge whether the bug is real, reachable, not known in the
sense of ground 4, and at least Medium.

**Severity floor.** In `test_shows` say what the test itself asserts: `loss_of_funds` (a party other than the attacker
loses tokens; give the amount), `broken_core_accounting` (a core accounting quantity - debt, deficit, supply, index,
health factor, reserves - is asserted wrong; give the numbers), `core_function_denied` (a core user function reverts
for a victim), or `none`. When it is `loss_of_funds` or `broken_core_accounting` above rounding dust (more than a few
base units per transaction, or shown to scale), say so in `floor_applies: true`. The orchestrator will then not place
the claim below PROBABLE on a severity ground alone; you still give your honest verdict.

## Output per item (JSON)
Allowed values: `c1.verdict`, `c2.verdict`, `c3.verdict` are exactly `PASS` or `FAIL`; `known_issue_same_root` is
`true`, `false` or `null`; `sources_not_checked` lists only sources you did not open at all (say in `notes` what you
only skimmed). (Added after the K2 sanity re-sort, where free words in these fields broke the sorting script.)
`{"id", "c1": {"verdict","assertion","victim","amount","test_shows","floor_applies"}, "c2": {"verdict","attacker",
"mocks_or_cheats","why"}, "c3": {"verdict","known_issue_same_root": true|false|null,"quote","sources_checked":[...],
"sources_not_checked":[...]}, "c4": {"duplicate_of","shared_line"}, "c5": {"verdict": "VALID|INVALID|CANNOT TELL",
"severity","severity_borderline","ground","severity_rule_quote","condition_unmet","code_line","why"},
"evidence_ask" (one line a test can satisfy, when not VALID), "no_test_can_change" (quoted rule, or null),
"eligibility_note", "notes"}`.

## Drop-rule items (DROP-RULE.md Version 4)
For each dropped seen item and each reviewer-notes item, return `{"id","v4_ruling","why","observation"}` where
`v4_ruling` is one of:
- `drop-stands`: did-not-replay and the test observed **no** wrong behaviour of any kind; or `known-issue` with a
  same-root-cause quote from the sources in ground 4; or `out-of-scope` with the scope list quoted;
- `reopen-as-claim`: the drop's only reason was eligibility (an automated tool found it) or a known-issue quote that is
  not the same root cause, and the item replayed: gate it like a claim (give the full per-item output above too);
- `lead-with-observation`: did-not-replay, but the test or the reviewer recorded a wrong behaviour another way (an
  invalid input accepted, an unexpected revert, a wrong number): quote the observation;
- `lead-breach`: an oddity argued away in notes with no recorded test attempt (DROP-RULE v4 breach);
- `no-oddity`: the note records a check that found the code sound, with the reason (no oddity was seen).
