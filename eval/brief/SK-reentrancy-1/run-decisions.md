# SK-reentrancy-1: decisions fixed before run 1 (Grok 0bd36050 #34)

Written before any F/P/A number exists. The frozen prereg is not edited; these notes go into the run record.

1. **Reader rule.** The other entry point that reads V must be state-changing: not `view`/`pure`, and its trace holds a write or an
   external call (`changesState` in `reentrancy-hook.ts`). It is **not** required to write state that depends on V. Reason: a reader
   that pays out, transfers or calls on the stale V is the harm, and requiring a V-dependent write would need data-flow the tracer
   does not have. This is the rule as committed in 73b542a; it is not changed after the run.
2. **ERC1155 `_mint` is excluded** from `HOOK_OP`. ERC1155 `_mint` calls `onERC1155Received`, but `_mint` in ERC20 and ERC721 calls no
   hook, and the name alone cannot tell them apart. A hook reached through an ERC1155 `_mint` whose base is not in the sources is
   missed.
3. **`HOOK_OP` is effectively dead for internal calls.** The tracer emits no call event for an unresolved internal call, so `_safeMint`
   with the base missing is never seen (test `HOOK_OP: an unresolved internal _safeMint ...`). Only member calls on an attacker-chosen
   target reach the branch. It is not widened before the run, and never on control data.
