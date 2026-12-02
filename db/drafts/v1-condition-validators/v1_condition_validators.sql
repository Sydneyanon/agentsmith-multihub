-- DRAFT (condition validators v1): register the six condition validators in the 0016 analysis_identities table. NOT a migration in
-- db/migrations; applied ONLY to disposable local databases (scripts/local-research-demo.ts, disclosed in its output). Expand-only:
-- six appended rows. Mirrors apps/api/src/analysis-identity.ts (CONDITION_VALIDATOR_IDENTITIES) row for row; a unit test keeps them equal.
-- Family: agentsmith-solidity-parser (they read the code through the AgentSmith parser and the shared protocol model), so they are
-- cross-family to Slither and SAME-family (corroboration only) to the structural specialists. Method: model-condition-rules.
INSERT INTO analysis_identities (actor_id, role, analysis_family, method) VALUES
  ('condition-validator-strict-equality', 'evaluator', 'agentsmith-solidity-parser', 'model-condition-rules'),
  ('condition-validator-missing-zero-check', 'evaluator', 'agentsmith-solidity-parser', 'model-condition-rules'),
  ('condition-validator-divide-before-multiply', 'evaluator', 'agentsmith-solidity-parser', 'model-condition-rules'),
  ('condition-validator-locked-ether', 'evaluator', 'agentsmith-solidity-parser', 'model-condition-rules'),
  ('condition-validator-uninitialized-state', 'evaluator', 'agentsmith-solidity-parser', 'model-condition-rules'),
  ('condition-validator-reentrancy-gas-stipend', 'evaluator', 'agentsmith-solidity-parser', 'model-condition-rules');
