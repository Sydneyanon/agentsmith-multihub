# Olas governance BLIND run: pre-run notes (2026-12-08 07:20 UTC, before any run, report sealed unread)
- Contest code-423n4/2026-01-olas @ f8ad8df (all commits during the contest). Report published: 11 H / 12 M across
  3 repos (count line only). Blind target pre-registered: autonolas-governance only (15 in-scope files). Grading key =
  H/M findings whose root cause is in those 15 files; findings in registries/tokenomics are "outside target" and not graded.
- Harness written by an Opus 5.5 subagent, blind (no web, no sealed report, no findings repo, no library findings.jsonl;
  read V12 known issues + docs/ + one deploy script). It states it has no memory of this contest's findings.
- Model-memory caveat: the contest ended 2026-02-09, before the model's training cutoff (June 2026); no contests after
  June 2026 were findable from this box. Treat as blind-by-procedure, not provably unseen by the model.
- AI-STEP HYPOTHESES (recorded now so the grader can separate harness reasoning from fuzzer discovery):
  H1 property_guard_liveness_wormhole_wrt: WormholeRelayerTimelock.sendPayloadToEvm is 6 args; the Wormhole verifier only
     accepts the 5/7-arg relayer selectors -> CM cannot reach the Wormhole chain via WRT (and direct relayer calls are refused on L2).
  H2 property_guard_liveness_wormhole_5arg: min Wormhole payload length (324) fits the 7-arg layout, so 5-arg messages are refused.
  A fuzz break of these two counts for the AI harness step, not for the fuzzer.
