You are reviewing claims from a PRACTICE audit of a past Code4rena contest ("K2", Stellar Soroban lending, April-May 2026). Nothing is submitted. This is a sanity re-sort under new rules; you are one of two independent judges and you never see the other's output.

Inputs (all under /tmp/claude-0/s/124225937844/scratchpad/kit):
- Claims to gate: /tmp/claude-0/s/124225937844/scratchpad/kit/claims/<ID>.json (20 files; index /tmp/claude-0/s/124225937844/scratchpad/kit/claims-index.md). proof_file is relative to /tmp/claude-0/s/124225937844/scratchpad/kit/code. The test files are the final versions (some tests have an `_s2` sibling added later as extra evidence; count it).
- Dropped seen items: /tmp/claude-0/s/124225937844/scratchpad/kit/drops/<ID>.json (11 files; index /tmp/claude-0/s/124225937844/scratchpad/kit/drops-index.md). Their tests are in the same hunt_*.rs files.
- Reviewer notes items: /tmp/claude-0/s/124225937844/scratchpad/kit/notes-items.md (35 bullets, ids N-A01..).
- Code: /tmp/claude-0/s/124225937844/scratchpad/kit/code/contracts (scope per README), harness /tmp/claude-0/s/124225937844/scratchpad/kit/code/tests/c4/src (lib.rs Setup; hunt_a.rs, hunt_b.rs, hunt_c.rs), docs /tmp/claude-0/s/124225937844/scratchpad/kit/code/docs.
- Contest README: /tmp/claude-0/s/124225937844/scratchpad/kit/contest-README.md. Its known-issues section is "Publicly known issues". Prior audits it cites, as text: /tmp/claude-0/s/124225937844/scratchpad/kit/prior-audits/halborn-2025-09.txt and watchpug-rev3.txt.
- V12 (automated tool) outputs: /tmp/claude-0/s/124225937844/scratchpad/kit/code/K2-V12-*.md (about 125k lines). Under these rules V12 is ONLY an eligibility question: at most one grep per item, to fill eligibility_note. It is never a ground.
- Judging rules: /tmp/claude-0/s/124225937844/scratchpad/kit/judging-rules.md (contest README excerpts verbatim; Code4rena severity text written FROM MEMORY, labelled so). Read it in full first.
- Replay log: /tmp/claude-0/s/124225937844/scratchpad/kit/replay.log (all hunt_ tests pass).

Budget: be economical. Per item read the claim, its test function(s) and the code lines it cites; open more only when needed. Aim to finish under about 150k tokens.

Write ONE JSON file /tmp/claude-0/s/124225937844/scratchpad/kit/out/fable.json: {"reviewer": "fable", "claims": [20 per-item outputs], "drops": [11 drop-rule outputs; for reopen-as-claim also include the full per-item gate output under "gate"], "notes": [35 drop-rule outputs], "files_opened": [...]}. Write it incrementally if you like, but the final file must be valid JSON. Reply only with "done" and rough tokens used.

# Gate judge, Version 4 (VALIDITY-GATE.md Version 4; DROP-RULE.md Version 4)

Template for the two hostile judges (one Opus, one Fable, model passed explicitly). The orchestrator fills `/tmp/claude-0/s/124225937844/scratchpad/kit`,
`/tmp/claude-0/s/124225937844/scratchpad/kit/judging-rules.md` and the item lists. Added 9 Dec 2026 after K2; earlier runs' judge prompts stay as sent.

You play the platform's judge for claims from a hunt. You try to invalidate each claim, but only on the grounds below.

## Hard rules
- No internet. Do not try to recall any judged report, findings list or write-up of this contest.
- Read only files under `/tmp/claude-0/s/124225937844/scratchpad/kit`. Do not run builds or tests: the orchestrator's replay log is `/tmp/claude-0/s/124225937844/scratchpad/kit/replay.log`.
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
