# LOOP-3 (brain-loop3-unseen-1): withdrawn before running

**Status: WITHDRAWN. Never run. No graded data exists.** `RULES.md` and `scripts/brain-loop3.ts` stay as pushed (`12dece4`,
`fb62c78`) and are not edited. A new attempt is a new experiment in a new folder.

## Why (decided 2026-12-03, before any run)

1. **The selection rule was wrong, not the repository.** The author (the main session) wrote the ordered list from memory and did
   not require "not named anywhere in this repository's own records". The rule picked `SunWeb3Sec/DeFiVulnLabs` at `f61f6ee`,
   which `eval/hunting/controlled-reentrancy/README.md` already used: the structural analyzer was run over all 57 files, and
   `EtherStore.sol` is a test target in this repository. The repository is **seen**, so the request ("a completely unseen
   repository") is not met.
2. **The measurement could not answer its question.** Every target file sits under `src/test/`, which the engine policy treats as test
   code: 0 engine leads, so no question could be Brain-only. The files import `forge-std/Test.sol`, which the snapshot lacks, so
   most experiments would abstain `compile_failed`. Running it would measure the policy and the missing dependency, which are
   already known.
3. **Licence open (O-L).** No licence was found; the project's records treat such repositories as reference-only.

Withdrawing at this point changes no result. Running it anyway would have spent an exposure for a predictable null.

## Lesson (for the Forge, L12, cause process)

The selection rule must check the project's own exposure records (`eval/exposure.json` and a repository-wide name search, sealed
folders excluded) **before** it is pushed. It must also require that the code is the kind the engines analyse: not test code, with
its dependencies resolvable. Check: picks that turn out to be seen = 0.
