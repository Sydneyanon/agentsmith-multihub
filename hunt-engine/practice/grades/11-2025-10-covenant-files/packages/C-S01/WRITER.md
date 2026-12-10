# Writer brief for C-S01 (PRACTICE: never sent)

Run one writer agent (Opus, model passed explicitly) with the prompt `hunt-engine/prompts/08-write-report.md` pasted in full, then the
inputs below. It writes into this folder: REPORT.md, RUN.md, COVER.md (or STOP.md alone if the test does not show the
impact the claim states: hard rule 6). Nothing is sent from here.

Inputs: `claim.json`, `PROOF.md` (replay output, verbatim), `test/`, the contest README (or its trust / known-issue /
scope excerpts) and the platform rules file under `validity-gate/rules/` where one exists, `hunt-engine/templates/reports/bounty-generic.md`, `hunt-engine/REPORT-STYLE.md`,
`hunt-engine/REPORT-RUBRIC.md`, `hunt-engine/JUDGE-REASONS.md`.

Hard rules in force (prompt rules 1-12): every statement backed by the claim's own test or a code quote with
file:line; no invented numbers; stop if the test does not show the claimed impact; plus the pre-send checks:
1. paste the real test output from PROOF.md, verbatim;
2. rename internal test names (`C-S01`) and claim ids out of REPORT.md;
3. say plainly, in the report, when a mock stands in for a real dependency, and where the real behaviour is.
4. lay REPORT.md out box by box as `hunt-engine/templates/reports/bounty-generic.md` does (bounty-generic): keep every `<!-- box: Name -->` line exactly as
   the template has it, one per box, in the template's order (Title, Asset / component, Severity claimed, Impact category, Summary, Vulnerability details, Impact, Proof of concept, Recommended fix, References); put nothing but that box's
   content under each, and delete the template's other comments. TSK pastes each box into the form by hand.
5. the programme's severity list is not in the engine's data (PROGRAMME.json): use the programme's own level name; TSK confirms it by eye.
Score the draft on REPORT-RUBRIC.md (gates G1-G4, score /10) in COVER.md. COVER.md starts with `PRACTICE: never sent.`

Then: `python3 hunt-engine/tools/live_package.py check hunt-engine/runs/2025-10-covenant-20261210-155007/packages/C-S01` must exit 0.
