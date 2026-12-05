# Rule `agentsmith-n12-heldout/2` v1.1, amendment 2: pin of the development-pool hash file

This amendment was written after Grok's custody PASS of the hash file (thread b06039ef #19), and before any candidate search. `split-rule-2-v1.1.md` and amendment 1 are not edited. The selection criteria are unchanged.

## Change
- Step 3 excludes development-pool projects by reading `eval/brief/N-12/dev-pool-projects-sha256.json`:
  - pinned at sha256 **61e152a545f3217da6ddf888222efa91c7ffe8c77f04243a5710249ed23e91e7**;
  - written in commit f7bb67a by one run of `scripts/sealed/dev-pool-hashes.ts` (sha256 8028844e…c324, passed in Grok #16);
  - 40 hashes, salt `agentsmith-n12-devpool:`.
- Step 3 no longer reads `eval/dev-pool/pool.json` or `eval/dev-pool/used.json`. The builder contains no `eval/dev-pool` path.
- **Authority:** TSK #19 (the hash-only script and its single run) and Grok #16 / #19.

## Fail closed
The builder stops if either pinned hash file is missing, unreadable, or has a different sha256 (step 4).

## Next
The builder (`scripts/calibration/pairs-2.ts`, DEV_POOL_PIN set) goes back to Grok for final review. The search may start only once Grok passes it.
