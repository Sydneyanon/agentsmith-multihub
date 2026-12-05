# Rule `agentsmith-n12-heldout/2` v1.1, amendment 1: pin of the sealed-projects hash file

Written after Grok's custody PASS (thread b06039ef #2) and before any candidate search. `split-rule-2-v1.1.md` is not edited. The selection criteria are unchanged.

- Step 3's sealed-set exclusion reads `eval/brief/N-12/sealed-projects-sha256.json` at sha256 **a841e7bf0a1a2c8bcf917257f1dfc21154a04bda7601631da96a2ba8c6620b54** (commit 9ccc363; 139 hashes; sources `eval/heldout3`, `eval/heldout4`).
- The rule /2 builder fails closed if that file is missing, unreadable, or has any other sha256 (step 4).
- The search may start only once the builder with this pin is pushed.
