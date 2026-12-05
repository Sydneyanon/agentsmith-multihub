# RP-2 amendment: pinned files (DRAFT — awaiting Grok review)

**DRAFT — awaiting Grok review.** Not passed. Nothing is pinned by this file yet, and nothing runs or launches from it.

This is the amendment that `eval/brief/RP-2/prereg.md` (revision 2, sha256 `491ef3ac5cf9cf8ec2b2005e4a7f440456cbeff32c921dd364188e768e4d9523`) names in its pinned-file table. It holds only hashes and the B10 decision and changes no rule in the prereg. The hashes below marked "candidate" are the current files on branch `claude/rp2-sentinel`. Each candidate changes if review asks for an edit. A row becomes a pin only when Grok passes this file. Any change after launch is a new file and a new run.

## Pinned files

| file | role | sha256 | status |
|---|---|---|---|
| `scripts/rp/sentinel-rp2.ts` | Sentinel (successor; composes the files below and reuses RP-1 unchanged) | `d68966e51c81b393f12306f04876d2bdc5b66216b4344d9947a95e680dd8c9a9` | candidate |
| `scripts/rp/sentinel-rp1.ts` | Sentinel base (imported, not edited; Grok PASS as candidate, d382711) | `741ea5ce66a6c657ee074d00bf1d3fafeba67fe677ff764a6c854a2f74834f5a` | candidate |
| `scripts/rp/rp2-scope.ts` | Sentinel helpers (scopes, blanking) | `96c1035198744eca7bad27a924573b87a2496377185d9f06c220ce32cb416381` | candidate |
| `scripts/rp/rp2-assembly.ts` | Sentinel, change 2 (storage-slot getter assembly) | `63e4d60562d090ee55fef2bfaa9b8ef3bd868f3cbf9370901937c773ec9b026d` | candidate |
| `scripts/rp/rp2-etch.ts` | Sentinel, change 5 (single `vm.etch` form) | `65f9c5925b4bb97373808380c366fc9b3251b80f14974d185d9fbcb19706514e` | candidate |
| `scripts/rp/rp2-build.ts` | build-profile wrapper (change 1) | `0c12fdc7e855c3e4c467b0caebbf0993774f156cc413ee26e6a76539e7bf38e8` | candidate |
| attempt runner (rp1-try successor, with retry and feedback) | runner | pending | not written |
| `scripts/rp/rp2-harness3b.ts` | 3b static checker (spec + rules H1–H8) | `4f87465507e636da8cac914aae61fe5f9e4da27bb69d78cd4d5da726ad9873a0` | candidate |
| 3b runner | old-pragma arm | not built | **3b does not run** unless a runner is built, specified and reviewed before launch |
| brief prompt (neutral wording, change 5) | prompt | pending | not written |
| `scripts/rp/rp2-feedback.ts` | retry feedback templates F1–F5 and their renderer | `4ed943bb94a6d3308be7ee515fde80aae4379f71d70b61ebc4e150e43ff84dd9` | candidate |
| Grok's review checklist | review | = the prereg's own sha256 once rev 3 copies items 1–6 into it (Grok #15 edit 4) | pending rev 3 |
| `apps/api/src/engine/tools/foundry.ts` | evaluator (frozen) | `86b9bab55ca262789b8ae1931b608e2eba6092de7063bd5a8d5a1a5042264b35` | frozen, unchanged |
| `apps/api/src/research-compile-profiles.ts` | profiles | `118f82365326a4cb512c44b18c4e977860ba01f2e2a90a25534afac1bbd9ed8b` | unchanged |
| `apps/api/src/engine/tools/solc-select.ts` | pragma parser the wrapper uses (proposed addition to the table) | `9562d0e7f904f4520d7b819aa52547056bb717a0e2ef87a2883567e6f7d4b9db` | unchanged; proposed |
| case manifest (hashes only) | case set | pending | committed before launch |

The tests that go with the candidates are `scripts/rp/sentinel-rp2.test.ts`, `rp2-build.test.ts`, `rp2-feedback.test.ts` and `rp2-harness3b.test.ts`. They are listed for review and are not pinned.

## B10 decision

B10 decision: pending. It is decided at Grok's PASS of the prereg and recorded here. If B10 has not passed by then, the reentrancy template is "not available" for the whole run.
