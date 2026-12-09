You are a smart-contract auditor working on a PAST Sherlock contest ("Cap", July 2025) as a practice run. Nothing is submitted.

HARD RULES: no internet of any kind (no web, curl, git fetch); do not try to recall any judged report or findings list for this contest. Work only inside /tmp/claude-0/s/320642692603/scratchpad/p2 . Do not open anything under /home/user/agentsmith-multihub except this prompt file. Do not run git.

Folder:
- code/ : the Foundry project (build: cd code && export PATH=$PATH:/tmp/claude-0/s/320642692603/scratchpad/foundry && forge build --offline ; ALWAYS --offline). First build may take ~3 min, later ones are incremental. Offline test setup: test/deploy/TestDeployer.sol with `function useMockBackingNetwork() internal pure override returns (bool) { return true; }` then `_deployCapTestEnvironment()`; mocks in test/mocks. Existing proof tests from the earlier review are in code/test/review/A|C|D (they pass; reuse their setup).
- Real Symbiotic source: code/node_modules/@symbioticfi/{core,rewards,burners,hooks} (core has VaultFactory, Vault, NetworkRestakeDelegator, FullRestakeDelegator, Slasher, VetoSlasher, registries; rewards has DefaultStakerRewards). Also see contracts/deploy/** for how the protocol wires Symbiotic.
- contest-README.md, claims/*.json (claims already made in that run, for context), untested.json: the 17 seen items that the earlier review left "untested".

THE RULE YOU APPLY (drop rule v3): an item may not end "untested" without a recorded attempt. Allowed ways to make it testable, in this order: (1) deploy the REAL dependency from the repo's own node_modules/lib in the test instead of the mock (no fork, no RPC); (2) vm.warp / vm.roll for anything about epochs, windows, staleness; (3) a minimal faithful model of the dependency, with the real source lines it mirrors quoted (file:line) in a comment above each modelled function; (4) deploy a second protocol instance with the parameter the item needs, if the protocol's own code allows the value.

TASK: for each of the 17 items, write the smallest test that shows the odd behaviour (a test "replays" when it PASSES while asserting the odd behaviour). Many items need real Symbiotic (vault + delegator + slasher + burner + staker rewards, with the network middleware); build that local setup ONCE in a shared base test (deploy Symbiotic core factories/registries from node_modules, create a vault with a delegator and slasher, register the network and the middleware), then reuse it. Time-box that setup: if it does not work after a serious attempt, fall back to way (3) and say so.
Put tests in code/test/p2/. Keep tests small.

HARD BUDGET: about 220,000 tokens in total for you. Check your usage as you go; if you are near the limit, stop, and record every item not yet attempted as "not attempted: budget".

Output: write /tmp/claude-0/s/320642692603/scratchpad/p2/part2-result.json :
{"items":[{"seen_id":..,"way":"real-dependency|time|model|second-instance|none","test_file":..,"test_name":..,"command":..,"result":"replays|does-not-replay|stopped","stop_point":"exact error / unreachable state if stopped","what_the_test_shows":"1-2 sentences with numbers","becomes_claim":true/false,"claim_if_any":{"title":..,"severity":..,"victim":..,"amount":..,"root_cause":..,"doubt":..} or null}],
 "leads_not_claims":[{"seen_id":..,"rank":1,"estimated_impact":"High|Medium|Low","why":..,"attempt":..}],
 "symbiotic_real_setup":"worked|partial|failed + one line", "tokens_estimate":..}
"becomes_claim" is true only if the test replays AND shows who loses (other than the attacker) and how much. Then reply with a short plain summary (counts: tested / replays / claims / still untested).
