# Proposal tools-compilers-1: two more pinned solc versions

**Status: PROPOSED, needs the owner's approval. Nothing is installed and `deploy/tools/tools.lock.json` is unchanged.** Written
2026-12-03 (lesson L10: "Propose added compilers to the owner; the tools lock changes only with the owner's approval").

## What the image holds today

solc 0.4.15, 0.4.26, 0.8.28, 0.8.30 (lock `bbc15f20…`, image `ec2c4d52c5b335dc`). A file is compiled only when its pragma admits
one of them (`engine/tools/solc-select.ts`); the highest admitted version is tried first, then the lower ones.

## Evidence

| where | what failed | what would fix it |
|---|---|---|
| Development pool, 2026-12-03 (`eval/dev-pool/pool.json`, candidate 1) | `sherlock-audit/2026-07-tare`, the only contest repository in the development half whose contest ends after 2026-06-30. It passed S1 to S4 and S6. It failed **S5**: all 32 in-scope files pin `pragma solidity 0.8.33;` exactly. No repository was selected, so no development loop can run. | solc **0.8.33** |
| LOOP-1 on NSSC (`eval/dev/brain-h2-nssc-1/RESULT.md`, "Why the experiment abstained") | 3 abstentions, and 23 questions never run, all on `WalletLibrary.sol` (`pragma solidity ^0.4.9;`). The pragma admits 0.4.15 and 0.4.26, but neither compiles the file. Checked again for this proposal with the pinned binaries: both stop with `261:13: Error: Identifier not found.` (inline assembly `jumpi(invalidJumpLabel, …)`) and `411:14: Error: Unbalanced stack at the end of a block` (an unused `delegatecall` result inside `assembly`). | a solc older than both language changes. The author believes **0.4.11** is the newest that accepts both (from memory of the 0.4.x changelogs, **NOT VERIFIED**: it must be checked by compiling the file with 0.4.11 before the lock changes; if it fails, 0.4.10 is the next candidate). |

The tare result is a fresh observation of L10 on unseen code: of the ten development-half contest repositories listed, the one inside
the date window is blocked by the compiler alone.

## Exact lock change (for the owner to approve; not applied)

Two entries appended to `artifacts` in `deploy/tools/tools.lock.json`, in the shape of the existing solc entries. URLs and digests are
from `ethereum/solc-bin` `linux-amd64/list.json` (fetched 2026-12-03, file sha256
`a2e356d3e1c3ba31fa3a9c8ec6ee258be289fdf5e1df3379fa3ab4a48e311609`, the same file the lock already cites). Sizes are the
`content-length` of a HEAD request; nothing was downloaded.

```json
{
 "name": "solc", "version": "0.8.33", "kind": "file",
 "url": "https://raw.githubusercontent.com/ethereum/solc-bin/gh-pages/linux-amd64/solc-linux-amd64-v0.8.33%2Bcommit.64118f21",
 "sha256": "1274e5c4621ae478090c5a1f48466fd3c5f658ed9e14b15a0b213dc806215468",
 "checksum_source": "published: ethereum/solc-bin linux-amd64/list.json (as above), build solc-linux-amd64-v0.8.33+commit.64118f21. Added for the development pool: sherlock-audit/2026-07-tare pins 0.8.33 (eval/dev-pool/pool.json, S5)",
 "install": { "to": "solc/0.8.33/solc", "sha256": "1274e5c4621ae478090c5a1f48466fd3c5f658ed9e14b15a0b213dc806215468" }
},
{
 "name": "solc", "version": "0.4.11", "kind": "file",
 "url": "https://raw.githubusercontent.com/ethereum/solc-bin/gh-pages/linux-amd64/solc-linux-amd64-v0.4.11%2Bcommit.68ef5810",
 "sha256": "0a8d138ee245039e6f8312edc024ba3c4739cc3c013b47dc7fc9196a2e327fea",
 "checksum_source": "published: ethereum/solc-bin linux-amd64/list.json (as above), build solc-linux-amd64-v0.4.11+commit.68ef5810. Added for LOOP-1's WalletLibrary (lesson L10)",
 "install": { "to": "solc/0.4.11/solc", "sha256": "0a8d138ee245039e6f8312edc024ba3c4739cc3c013b47dc7fc9196a2e327fea" }
}
```

| version | binary size | what it unblocks |
|---|---|---|
| 0.8.33 | 16,845,064 bytes | every file pinned to 0.8.33, and every `^0.8.x` / `>=0.8.x` file (it becomes the highest admitted version for them) |
| 0.4.11 | 3,558,000 bytes | 0.4.x files that use syntax removed after 0.4.11 (here: `WalletLibrary.sol`) |

Then `scripts/tools-image.sh` rebuilds the image from the new lock, and `verifyToolsImage` must pass on it before any use.

## Risks and consequences

1. **Earlier measurements stop being reproducible as they were.** Selection takes the HIGHEST admitted version. With 0.8.33 pinned,
   every `^0.8.x` file that compiled with 0.8.30 compiles with 0.8.33 instead, so bytecode hashes, Slither output and experiment
   records of earlier runs would differ on a rerun. Mitigation options for the owner: (a) accept it and record the lock hash with
   every result (already done: the image's lock sha256 is in every tool record); (b) select an exact-pin version only when the pragma
   admits nothing else (a rule change in `solc-select.ts`, its own approval).
2. **The lock hash changes**, so the current image no longer verifies until rebuilt; every tool step refuses in the meantime
   (fail-closed, by design). Records that cite image `ec2c4d52c5b335dc` remain valid for what they measured.
3. **0.4.11 is a guess until checked** (above). It is older than every pinned compiler, so it is tried last for `^0.4.x` files
   (after 0.4.26 and 0.4.15 fail). A file that compiles under a newer one is unaffected.
4. **Size and supply chain:** about 20 MB more in the local image, both from the same published source and checked by sha256 as
   today. Nothing reaches production: the hub image has no tool host.
5. **Using the development pool candidate** after the change still needs S7 (structural model + Slither compile) to pass, then a
   preregistration. A rerun of the selection with the new image is a new examination recorded in `pool.json`; S1 to S6 do not
   depend on the compiler, S5 and S7 do.

## Not done

- No compiler was installed, downloaded or run other than the four already pinned (used once each on `WalletLibrary.sol` for the
  error text above).
- Whether 0.8.33 compiles tare's in-scope files, and whether 0.4.11 compiles `WalletLibrary.sol`: **NOT MEASURED**.
