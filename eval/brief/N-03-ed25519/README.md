# N-03 follow-up: Ed25519 guard test (TSK decision 9, `eval/brief/TSK-DECISIONS.md`)

**Change** (`signed.test.diff`): the single F4 test is split into three.

1. **Refusals, unconditional.** Every refusal check, unchanged, runs on every Node version: the 14 weak or non-canonical keys (now asserted to be exactly 14), the identity key's `small-order` message, the policy refusal, and 20 ordinary keys accepted. No key was removed.
2. **Platform premise, visible.** Whether this Node accepts the identity-key forgery (R = identity, s = 0) is printed on every run and checked against a recorded table: Node 22 accepts, Node 24 refuses.
   - A Node major not in the table fails with a message asking for its behaviour to be recorded.
   - The test is never skipped.
3. **End to end (new).** A forged approval under the identity key is refused:
   - the worker policy refuses that key as configuration;
   - a run reporting the forged signature with the identity key is refused (`approval_unknown_key`);
   - the same signature reported with the owner's key is refused (`approval_signature_invalid`);
   - `signatureMatches` returns false.

**Commands:**

- `npx vitest run apps/api/src/approvals/signed.test.ts` (Node 22)
- `PATH=<node-24>/bin:$PATH npx vitest run apps/api/src/approvals/signed.test.ts` (Node 24)

**Raw outputs:**

| Run | Node 22 | Node 24 | Logs |
|---|---|---|---|
| Current code | 15 passed | 15 passed | `fixed-node22.log`, `fixed-node24.log` |
| `weakPublicKeyReason` disabled | 2 failed (tests 1 and 3) | 2 failed (tests 1 and 3) | `mutated-node22.log`, `mutated-node24.log` |

The disabled-check mutation is in `mutation-weak-check-disabled.diff`; it was reverted afterwards. The premise test passes in the mutated runs because it measures the platform, not our code.
