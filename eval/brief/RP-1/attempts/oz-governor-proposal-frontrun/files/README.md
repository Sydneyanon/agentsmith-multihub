# oz-governor-proposal-frontrun

Tests (test/GovernorFrontrun.t.sol):

- `test_frontrunHijacksAndKillsProposal` (proof): the victim's proposal description ends in `#proposer=<victim>`. The attacker submits the same proposal first and then cancels it; the victim's own propose() then fails. Asserts that `proposalProposer(id)` is the attacker and `state(id)` is Canceled. With the fix, the attacker cannot create a proposal bound to the victim, so the victim stays the proposer and the assertion fails.
- `test_victimProposesWhenUncontested`: control; with no front-runner the victim creates the proposal, is its recorded proposer and it is Pending.

Stubs under contracts/ (IGovernor, IERC6372, ERC165, EIP712, ECDSA, SafeCast, DoubleEndedQueue, Address, Context, receiver interfaces) are minimal versions of the OpenZeppelin imports.
