# Q-018 wide: 17 more pinned solc builds, in a side-by-side image (development data)

TSK approved Q-018 on 2026-12-05. This adds 17 pinned solc builds to the f567d6ef lock. That lock is the one already adopted under TSK decision 14 (`c100185`, 23 solc). The new image is built **next to** the active one, so nothing that uses the active image changes.

| | lock (sha256) | image | solc |
|---|---|---|---|
| overnight run (the "241") | `8a11093329f64b4bf87bdc56557a75f8427428d307735f91c86e5727eec99c3a` | (replaced 06:00Z) | 6 |
| **active, unchanged** | `f567d6ef9c68e842126019afd3f372747599eea2f89005799406b2c5cee3f498` (`deploy/tools/tools.lock.json`) | `/root/.cache/agentsmith-tools/image` | 23 |
| **new** | `f0bb47807d03b37256843db86fb6725990e721ef28ab17429c71f860c19724a6` (`deploy/tools/tools.lock.q018-wide.json`) | `/root/.cache/agentsmith-tools/image-q018`, image_id `8a262392…c908` | 40 |

## Which versions, and why

The 241 overnight compile failures (242 not analysed in `before.json`) came from the 6-solc lock. The first Q-018 step (`README.md`, 23 solc, now active) left **29 recovered contracts at `no_pinned_solc`**.

I evaluated every `pragma solidity` in each of those files against every release in solc-bin `linux-amd64/list.json`. This is the same file the lock already cites (sha256 `a2e356d3…1609`). For each of the 29 files, exactly one release satisfies its pragmas, and that release is the compiler the contract was deployed with (the `compiler` field of the flat index). That gives 18 versions. **17 are added.**

One version is held back on purpose:

- **0.8.35** (2 files: `dfhl-20260617-lbp`, `dfhl-20260617-whale`; sha256 `fa8ac9a32d301ad023a36ee5a29f8e291fe3200c60244e43c142539e82a617f4`, checked) is not added. It is above the current highest pin, 0.8.33. Selection uses the highest allowed version, so adding it would switch every `^0.8.x` file (209 recovered contracts, and most 0.8 code) from 0.8.33 to 0.8.35.
- None of the 17 added versions is above 0.8.33. So no file that compiles today changes compiler (tested: `scripts/tools-image-lock.test.ts`; measured: 0 changes below).
- 0.8.35 can be pinned on request, as a separate decision.

SmartBugs `parity_wallet_bug_1` (pragma 0.4.9) still has no linux-amd64 build: list.json starts at 0.4.10.

## Versions added (all linux-amd64)

Each version is pinned by exact version and by the sha256 that solc-bin `linux-amd64/list.json` (file sha256 `a2e356d3e1c3ba31fa3a9c8ec6ee258be289fdf5e1df3379fa3ab4a48e311609`) publishes for that build. Each binary was downloaded only from `https://github.com/ethereum/solidity/releases/download/v<ver>/solc-static-linux`, and every release asset hashed to exactly the published value.

`binaries.soliditylang.org` was **refused by the network proxy** (HTTP 403). The checksums therefore come from the copy of the official list.json the lock already cites, and nothing came from any other mirror. During the build, `solc --version` matched every pin: each version reported its own `+commit` id.

| version | build | sha256 |
|---|---|---|
| 0.5.7 | solc-linux-amd64-v0.5.7+commit.6da8b019 | `810c52cff29511f95c44f9a1ae2b11c04598d413d6ffa37bdb19415926fb5b37` |
| 0.5.12 | solc-linux-amd64-v0.5.12+commit.7709ece9 | `70b6f0a355385c5aea26c761b2e58b3216aa564f41e4e156813be3c47a66ae9c` |
| 0.6.2 | solc-linux-amd64-v0.6.2+commit.bacdbe57 | `109ca8c6b92f4548e78c72a64c47c614617d7b2b5e4b6f8b9e7d654fc5186365` |
| 0.6.4 | solc-linux-amd64-v0.6.4+commit.1dca32f3 | `96ddd81ea7d94d6e7f1135f7b11ab1d0635ad5585ed94147f1fe39b1ab7266fb` |
| 0.6.6 | solc-linux-amd64-v0.6.6+commit.6c089d02 | `5d8cd4e0cc02e9946497db68c06d56326a78ff95a21c9265cfedb819a10a539d` |
| 0.6.7 | solc-linux-amd64-v0.6.7+commit.b8d736ae | `20263aa17c2e7ca8c10ecd3d4242df61db9d549bc1ddb72b9a387c0c1136c1cf` |
| 0.6.8 | solc-linux-amd64-v0.6.8+commit.0bbfe453 | `9f76167c78635cd048ca30e75d9dade57ea6f0d03b83384d640d5da38e8c580d` |
| 0.6.10 | solc-linux-amd64-v0.6.10+commit.00c0fcaf | `68c414ba78325570a34817a829b1f3c62a18985708a2509729b50f79829a374b` |
| 0.8.0 | solc-linux-amd64-v0.8.0+commit.c7dfd78e | `64016310a57caf1af76a3610f1f94c8848c04c9673e7fa268492e608918a4bdc` |
| 0.8.6 | solc-linux-amd64-v0.8.6+commit.11564f7e | `abd5c4f3f262bc3ed7951b968c63f98e83f66d9a5c3568ab306eac49250aec3e` |
| 0.8.7 | solc-linux-amd64-v0.8.7+commit.e28d00a7 | `003d75383e45212f9812d0b6add90329fd3b239e6c378d2882f61f9345896d99` |
| 0.8.12 | solc-linux-amd64-v0.8.12+commit.f00d7308 | `556c3ec44faf8ff6b67933fa8a8a403abe82c978d6e581dbfec4bd07360bfbf3` |
| 0.8.14 | solc-linux-amd64-v0.8.14+commit.80d49f37 | `d5b027c86c0f8fecc024d5d4f95d8ea48d8a942d79970310e342370532b502f0` |
| 0.8.16 | solc-linux-amd64-v0.8.16+commit.07a7930e | `1632786c6c1f856a4a899232ec975a12f305118f43cce90e724ed0b2eebfeee1` |
| 0.8.21 | solc-linux-amd64-v0.8.21+commit.d9974bed | `f2857a898be15c69e8de5598dcd3f3e169e94964a0ce9a0bbb1b111f145a81df` |
| 0.8.24 | solc-linux-amd64-v0.8.24+commit.e11b9ed9 | `fb03a29a517452b9f12bcf459ef37d0a543765bb3bbc911e70a87d6a37c30d5f` |
| 0.8.29 | solc-linux-amd64-v0.8.29+commit.ab55807c | `18d418a40dc04d17656b1b5c8a7b35cfbab8942b51f38d005d5b59e8aa6637e0` |

## The new lock and image

The new lock is the f567d6ef lock plus these 17 artifacts, with three other changes:

1. `image_root` is `/root/.cache/agentsmith-tools/image-q018`, with a sentence added to `image_root_note`.
2. The virtualenv tree digest is new: `234d15db…ff75`. The venv records its absolute path, so it is only reproducible at its own root.
3. Every other artifact is byte-identical, and so are the python and forge-std tree digests.

`scripts/tools-image.ts` now takes `--lock <path>` (pure helpers in `scripts/tools-image-lock.ts`):

- It refuses a side-by-side lock whose `image_root` is the active lock's root.
- `destroy` of a side-by-side image leaves the shared sandbox cgroups alone.

The build:

- `build --lock deploy/tools/tools.lock.q018-wide.json --record-trees` recorded the venv digest.
- `destroy` and `build` again **reproduced every tree digest**.
- `verify`: every byte matches the lock; secret scan: 9251 files, 0 hits; size 693 MB.

The active image was never touched. Its manifest still reads lock f567d6ef, built 06:00:00Z.

Slither picks compilers only from the verified lock's solc artifacts: `slitherSolcPlan` and `selectSolc` take `image.solc`, which `verifyToolsImage` builds from the lock. There is no other version list, so the frozen files are unchanged (`solc-select.ts`, `slither.ts`, `foundry.ts` 86b9bab5…, and the files LX-0004 hashes).

## Compile coverage (compile only: no Slither, no engine, no grading)

`scripts/calibration/solc-compile-coverage.ts` runs on the new image (verified against f0bb4780…). Input: the **238 recovered DeFiHackLabs contracts** that `before.json` (lock 8a110933, the 241-count image) left unanalysed for a compiler reason, either `no_pinned_solc` (201) or `compiler_error` (37).

For each file, the script applies pragma selection and then the lower-version fallback, the same way the Slither runner does, and runs `solc --bin` in the sandbox. It measures three solc sets on the same verified binaries: the 8a11 versions, the f567 versions and the new set. Output: `compile-coverage-wide.json` (238 rows per set). The other 4 unanalysed files are not compiler cases: 3 have no pragma, and 1 failed on Slither's output size limit.

| solc set | compile, of 238 | earlier `no_pinned_solc` (201) | earlier `compiler_error` (37) |
|---|---|---|---|
| 8a110933 (6 solc) | **0** | 0 compile; 201 no_pinned_solc | 0 compile; 37 compiler_error |
| f567d6ef (23 solc, active) | **156** | 152 compile; 29 no_pinned_solc; 20 compiler_error | 4 compile; 33 compiler_error |
| f0bb4780 (40 solc, new) | **179** | 175 compile; **2** no_pinned_solc (0.8.35); 24 compiler_error | 4 compile; 33 compiler_error |

How these figures line up with the earlier runs:

- The f567 compile-only figure (156) matches the Slither coverage run on the active image (224 → 380 analysed, +156). The 8a11 figure matches `before.json`. So the compile step reproduces the Slither path.
- The new pins compile **23 of the 27** files they target.
- The other 4 fail with their own deployed compiler, for flattening reasons, not version reasons:
  - multiple SPDX lines: hegicoptions, one cookfinanceissuance file;
  - stack too deep: abccapp, tokenholder. The project's via-ir or optimizer settings are unknown for a flattened file.
- **0** files that compiled under f567 changed outcome or compiler.

Recovered "not compiled for a compiler reason", out of 466: 8a11 238 (51.1%), f567 82 (17.6%), new **59 (12.7%)**. The 59 are:

- 57 compiler errors: stack too deep and flattening artefacts. Pinning cannot fix these.
- 2 that need 0.8.35.

## Switching the active image (needs TSK's word; not done)

Run these in the checkout the runners use, once the job on the active image has finished:

    cp deploy/tools/tools.lock.q018-wide.json deploy/tools/tools.lock.json        # active lock := f0bb4780…
    sha256sum deploy/tools/tools.lock.json                                         # expect f0bb47807d03b37256843db86fb6725990e721ef28ab17429c71f860c19724a6
    scripts/tools-image.sh verify                                                  # expect: verified /root/.cache/agentsmith-tools/image-q018 against lock f0bb47807d03…
    export AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image-q018          # every runner and script reads the image from here

In the same commit, update the pinned-version list in `apps/api/src/engine/tools/tools-c4.test.ts`: the test at line 42 asserts the active lock's 23 versions. It becomes 40 versions.

Scripts that fall back to `~/.cache/agentsmith-tools/image` when `AGENTSMITH_TOOLS_ROOT` is unset refuse to run: that image was "built from another lock". They do not silently use the old image.

A new lock sha also changes the lock-keyed caches and every run record's `tools_lock_sha256`, as with decision 14.

## Rollback

The old image stays in place, untouched, so rollback is immediate:

    git checkout c100185 -- deploy/tools/tools.lock.json                           # back to f567d6ef… (or copy any saved f567 lock)
    sha256sum deploy/tools/tools.lock.json                                         # expect f567d6ef9c68e842126019afd3f372747599eea2f89005799406b2c5cee3f498
    export AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image
    scripts/tools-image.sh verify                                                  # expect: verified /root/.cache/agentsmith-tools/image against lock f567d6ef9c68…

To remove the new image, use one of these, but only while it is **not** the active lock:

- `scripts/tools-image.sh destroy --lock deploy/tools/tools.lock.q018-wide.json`. Once f0bb4780 is the active lock, this is refused, because its root is then the active root.
- `chmod -R u+w /root/.cache/agentsmith-tools/image-q018 && rm -rf /root/.cache/agentsmith-tools/image-q018`.
