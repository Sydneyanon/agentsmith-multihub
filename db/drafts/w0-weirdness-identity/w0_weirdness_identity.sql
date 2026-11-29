-- DRAFT (Weirdness v0): register the Weirdness generator identity in the 0016 analysis_identities table. NOT a migration in
-- db/migrations; applied ONLY to disposable local databases by scripts/local-research-demo.ts --weirdness (disclosed in its output).
-- Expand-only: one appended row.
-- Family: weirdness-anomaly. Its SUBSTRATE is the AgentSmith Solidity parser (it reads the shared model and re-parses the sealed
-- sources): a parser-family evaluator agreeing with a Weirdness question is corroboration on one substrate, not independence. 0016 has
-- no substrate column; the scorecard applies the substrate rule itself (docs/research-runs/weirdness-v0/README.md).
INSERT INTO analysis_identities (actor_id, role, analysis_family, method) VALUES
  ('weirdness-rules', 'generator', 'weirdness-anomaly', 'comparative-anomaly-rules');
