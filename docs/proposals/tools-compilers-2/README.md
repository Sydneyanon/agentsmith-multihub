# tools-compilers-2: add solc 0.5.16 to the local tools image (PROPOSAL, not applied)

**Status:** prepared on 2026-12-04 for the owner's review. The tools image, `deploy/tools/tools.lock.json` and every test are unchanged. Nothing has been downloaded: only Solidity's published metadata file was read.

## Why

- In the overnight run, Slither returned `compile_failed` on 241 of the 466 recovered contracts. The image has no 0.5.x, 0.6.x or 0.7.x compiler.
- Adding 0.5.16 makes **36** of those 241 selectable by the pinned-compiler rule. Here, "selectable" means a pinned compiler satisfies the pragma. A selected compiler can still fail on imports, so this is the maximum number that could gain a Slither result, not a promised gain.
- The 0.5.16 pragmas affected are `=0.5.16`, `^0.5.16`, `^0.5.0`, `^0.5.3`, `^0.5.8`, `>=0.5.0` and `>=0.5.0 <0.7.0`. They are listed in `impact-recovered-run.json`, which was computed from pragmas only, with no compilation.
- It also unblocks the LX-0003 Slither class-map candidate, whose evaluation needed a 0.5.x compiler.

## The exact change

`tools.lock.json.patch` adds one artifact entry. Applying it is the owner's decision. `git apply --check` passes against the current lock.

| Field | Value |
|---|---|
| build | `solc-linux-amd64-v0.5.16+commit.9c3226ce` |
| url | `raw.githubusercontent.com/ethereum/solc-bin/gh-pages/linux-amd64/solc-linux-amd64-v0.5.16%2Bcommit.9c3226ce` |
| sha256 (published) | `a15f01700ec7e02f91bbdfd4b6ff4450b3c2decae173e4f41910a3cfbaf5d3d3` |
| keccak256 (published) | `6b11bfff1870b2b6410a4a9d97c9142325770c80e3620b05b7f78a7fa1fcdecc` |
| checksum source | `linux-amd64/list.json` on solc-bin `gh-pages` at `b002c417`, fetched via git |

The `list.json` used has sha256 `a2e356d3…311609`. That is **the same file**, byte for byte, as the one the existing 0.4.x and 0.8.x pins were checked against on 28 and 29 November. The checksum source is therefore published, not trust-on-first-use.

## Effects to accept

1. **No currently compiling file changes compiler.** Selection takes the highest pinned solc that satisfies the pragma. Across all 466 recovered contracts, 0 of the 225 that ran would switch compiler. A file whose range admits both 0.4.26 and 0.5.16 (for example `>=0.4.22 <0.6.0`) would switch to 0.5.16. That happens in 2 of the 241 `compile_failed` files and in none of those that ran.
2. **The image identity changes.** The lock's sha256 changes, so `verifyToolsImage` refuses the old image until the image is rebuilt. Frozen experiments that record tool outcomes (for example LX-0002 part B and D-0001) stay valid as records. Reproducing them byte-for-byte needs the old lock, which remains in git history at its commit.
3. **Test expectations change.** `apps/api/src/engine/tools/tools-c4.test.ts` lists the pinned versions and would gain `0.5.16`, with an added assertion such as `selectSolc("pragma solidity ^0.5.0;")` → `0.5.16`. This goes in the same commit as the lock change, following the tools-compilers-1 precedent (owner approval 2026-12-03).

## Verification to run after approval, in this order

1. Apply the patch. Then run `scripts/tools-image.sh build`. The build downloads the file and refuses any byte whose sha256 differs from the lock.
2. Run `scripts/tools-image.sh verify`. It re-hashes every installed artifact against the lock.
3. Run `<image>/solc/0.5.16/solc --version` through the sandboxed runner. It must report `0.5.16+commit.9c3226ce`.
4. Run `npx vitest run apps/api/src/engine/tools` (with the updated expectations), then the full unit suite and typecheck.
5. Re-run Slither on the 36 newly selectable recovered contracts and record how many actually compile.
6. Confirm `bash eval/verify-frozen.sh` is unchanged.

## Not proposed here

0.6.12 and 0.7.6 have published entries in the same `list.json`. 0.6.12 has sha256 `f6cb519b…f09a`; 0.7.6 has `bd69ea85…a6bb`. They would cover more files and can be measured the same way, but each is a separate decision.

## Pre-approval check (2026-12-04, 19:17 UTC)

The binary was downloaded once to a scratch folder, outside the tools image, from the URL in the table above.

- **Size:** 8,007,752 bytes.
- **sha256:** `a15f01700ec7e02f91bbdfd4b6ff4450b3c2decae173e4f41910a3cfbaf5d3d3`. This matches the published checksum and the patch, byte for byte.
- **Not executed.** Running it (`--version`) is step 3 of the verification above and goes through the sandboxed runner after approval.

The image, the lock, the tests and every frozen file are unchanged.

What this compiler would add on the new evidence:

- **LX-0004.** 52 of the 56 unseen self-contained DAppSCAN files that failed to compile had no pinned compiler for their pragma (R0 skipped them). Computed from the pragmas only (`selectSolc`, no compilation): 0.5.16 would make **12 of the 56** selectable, as an upper bound on new Slither results. **1 of the 38** files that ran would switch compiler, from 0.4.26 to 0.5.16, because its range admits both.
