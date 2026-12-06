# RP-2 amendment: pinned files (DRAFT — awaiting Grok review)

**DRAFT — awaiting Grok review.** Not passed. Nothing is pinned by this file yet, and nothing runs or launches from it.

This is the amendment that `eval/brief/RP-2/prereg.md` (revision 3, sha256 `334dbf4b7fd088821392b66e415afe415859acb861f20ea0ba9fd1a56be2075a`; pending revision 4, which is being drafted) names in its pinned-file table. It holds only hashes and the B10 decision and changes no rule in the prereg. The hashes below marked "candidate" are the current files on branch `claude/rp2-sentinel`. Each candidate changes if review asks for an edit. A row becomes a pin only when Grok passes this file. Any change after launch is a new file and a new run.

## Pinned files

| file | role | sha256 | status |
|---|---|---|---|
| `eval/brief/RP-2/prereg.md` | preregistration | `334dbf4b7fd088821392b66e415afe415859acb861f20ea0ba9fd1a56be2075a` (revision 3) | pending revision 4 |
| `scripts/rp/sentinel-rp2.ts` | Sentinel (successor; composes the files below and reuses RP-1 unchanged) | `901996dcec42b571d4e01841b34f99a08cc8fca029902d8a68a3f18ce4074721` | candidate |
| `scripts/rp/sentinel-rp1.ts` | Sentinel base (imported, not edited; Grok PASS as candidate, d382711) | `741ea5ce66a6c657ee074d00bf1d3fafeba67fe677ff764a6c854a2f74834f5a` | candidate |
| `scripts/rp/rp2-scope.ts` | Sentinel helpers (scopes, blanking) | `96c1035198744eca7bad27a924573b87a2496377185d9f06c220ce32cb416381` | candidate |
| `scripts/rp/rp2-cheatcodes.ts` | Sentinel, review fix: cheatcode reach through a computed cheatcode address (C1–C6) | `2f0c30dd8e7e4506e64f76238f3442432400aac0cd8ee05cbb7edb394505f593` | candidate |
| `scripts/rp/rp2-vm.ts` | Sentinel data: Vm/VmSafe names and selectors, forge-std type names (generated from the Vm.sol below) | `087ac976da35fa41ff8b568601ff756908bb8027aae3b07dee581871379126ed` | candidate |
| forge-std `src/Vm.sol` (v1.9.7, tools image `lib/forge-std/src/Vm.sol`) | source of `rp2-vm.ts` (read as text) | `9068805b59ac1d0ea03a8fa1f15ae49c094e0c6c852a2500e0dd112f264b2cb1` | pinned by `deploy/tools/tools.lock.json` (tree_sha256); unchanged |
| `apps/api/src/engine/enforcement/abi.ts` | Keccak-256 that `rp2-cheatcodes.ts` uses for selectors (proposed addition to the table) | `ee5c8bc3b22e1614530586f9714b933562e678636fe0a5c14496585c7672ebe3` | unchanged; proposed |
| `scripts/rp/rp2-assembly.ts` | Sentinel, change 2 (storage-slot getter assembly) | `6386d16734edba14217e0c69f9c537e3fcbdd837225f98f1357a6080c719a021` | candidate |
| `scripts/rp/rp2-etch.ts` | Sentinel, change 5 (single `vm.etch` form) | `c045f2a02bd3dab534e8a9d650f44d7d2ccb54b3a8b47cad43c47238f26fb918` | candidate |
| `scripts/rp/rp2-build.ts` | build-profile wrapper (change 1) | `60a3e53cfb9390c5db83f71e70a6cfd5a2fae365065a3e846b1194948516ee4f` | candidate |
| `eval/brief/RP-2/exclusions.json` | case exclusions | pending | pending |
| `scripts/rp/rp2-exclusions.ts` | exclusion checker | pending | pending |
| attempt runner (rp1-try successor, with retry and feedback) | runner | pending | not written |
| `scripts/rp/rp2-harness3b.ts` | 3b static checker (spec + rules H1–H8, H5b) | `440fc9381d6e76dcca3f725eec7b2d71871914832e94b53b401364ef61393833` | candidate |
| 3b runner | old-pragma arm | not built | **3b does not run** unless a runner is built, specified and reviewed before launch |
| brief prompt (neutral wording, change 5) | prompt | pending | not written |
| `scripts/rp/rp2-feedback.ts` | retry feedback templates F1–F5 and their renderer | `4ed943bb94a6d3308be7ee515fde80aae4379f71d70b61ebc4e150e43ff84dd9` | candidate |
| Grok's review checklist | review | = the prereg's own sha256 once rev 3 copies items 1–6 into it (Grok #15 edit 4) | pending rev 3 |
| `apps/api/src/engine/tools/foundry.ts` | evaluator (frozen) | `86b9bab55ca262789b8ae1931b608e2eba6092de7063bd5a8d5a1a5042264b35` | frozen, unchanged |
| `apps/api/src/research-compile-profiles.ts` | profiles | `118f82365326a4cb512c44b18c4e977860ba01f2e2a90a25534afac1bbd9ed8b` | unchanged |
| `apps/api/src/engine/tools/solc-select.ts` | pragma parser the wrapper uses (proposed addition to the table) | `9562d0e7f904f4520d7b819aa52547056bb717a0e2ef87a2883567e6f7d4b9db` | unchanged; proposed |
| case manifest (hashes only) | case set | pending | committed before launch |

The tests that go with the candidates are `scripts/rp/sentinel-rp2.test.ts`, `rp2-cheatcodes.test.ts`, `rp2-build.test.ts`, `rp2-feedback.test.ts` and `rp2-harness3b.test.ts`. They are listed for review and are not pinned.

## B10 decision

B10 decision: pending. It is decided at Grok's PASS of the prereg and recorded here. If B10 has not passed by then, the reentrancy template is "not available" for the whole run.
