# FUZZ-TOOLS: Medusa and Echidna in a side-by-side tools image (proposal, tested locally; synthetic data)

**This is a proposal only.** The active `deploy/tools/tools.lock.json` (sha256 `f0bb4780…`, image `/root/.cache/agentsmith-tools/image-q018`)
is unchanged. So are `/root/.cache/agentsmith-tools/image` and `image-q018`. Switching is a separate decision for TSK.

The new lock is `deploy/tools/tools.lock.fuzz.json` (sha256 `c2cc35596b688304b13f637caf0b2c45da463cae7e43cb880e3158cf32269bac`).
Its image is `/root/.cache/agentsmith-tools/image-fuzz`, with image_id `2f1ba1446182e0961c5a9669120aaecbe0ba49154619b7acb8ec1e3a238ea541`.
The lock is the active lock plus two artifacts, Medusa and Echidna. It is built the same way Q-018 added its compilers.

| | lock (sha256) | image | adds |
|---|---|---|---|
| **active, unchanged** | `f0bb47807d03b37256843db86fb6725990e721ef28ab17429c71f860c19724a6` (`tools.lock.json`) | `image-q018` | |
| **proposed** | `c2cc35596b688304b13f637caf0b2c45da463cae7e43cb880e3158cf32269bac` (`tools.lock.fuzz.json`) | `image-fuzz` | medusa 1.5.1, echidna 2.4.0 |

## Versions, hashes and sources

Each fuzzer is pinned by its exact version and by the sha256 of its official linux x86_64 release archive. The archive was downloaded only
from the GitHub release of `crytic/medusa` or `crytic/echidna`. The lock also pins the sha256 of the binary installed from that archive.

| tool | version | release asset | archive sha256 | installed binary (`install.sha256`) | asset uploaded |
|---|---|---|---|---|---|
| Medusa | 1.5.1 (latest tag) | `medusa-linux-x64.tar.gz` | `ddfe1517ae9028ef9fc331b00f5a6a9d5406f3fcd11a715d60c6b6fb3e4546d3` | `bin/medusa` `86e54c586e49e6bf9676f448218e10475afacb0a8bd5ca1aea234f66db7169d6` | 2026-03-11 (~9 months old) |
| Echidna | 2.4.0 (latest tag) | `echidna-2.4.0-x86_64-linux.tar.gz` | `a77a90501dd6269e12807156e9d409b160ce0c87fbb36fe323a896a4fb7a2d1d` | `bin/echidna` `a3f1ff5116839965524af797702c1fa4e57793ece8d9cd5365c0381fea1a6da4` | 2026-11-04 (32 days old) |

**Checksum source: published.** Neither release ships a checksum file (`SHA256SUMS`, `checksums.txt` and `<asset>.sha256` all return 404).
Each release does publish a Sigstore bundle next to the asset (`<asset>.sigstore.json`). That bundle signs the asset's sha256
(`messageSignature.messageDigest`). For both assets, this session checked:

- the digest in the bundle equals the sha256 of the downloaded archive;
- the signature verifies with the public key of the bundle's Fulcio certificate (`openssl dgst -sha256 -verify`: `Verified OK`);
- the certificate identity is the project's own release workflow, with OIDC issuer `https://token.actions.githubusercontent.com`:
  - Medusa: `https://github.com/crytic/medusa/.github/workflows/ci.yml@refs/tags/v1.5.1` (run 22954649223). Rekor logIndex 1081514476, integrated 2026-03-11T13:22:47Z.
  - Echidna: `https://github.com/crytic/echidna/.github/workflows/release.yml@refs/tags/v2.4.0` (run 41879607851). Rekor logIndex 3691529781, integrated 2026-11-04T17:59:54Z.

**Not checked:** the certificate chain to the Sigstore root, and the Rekor inclusion proof. There is no sigstore client in this
environment. `api.github.com` (release metadata) and the github.com release pages are refused by this session (HTTP 403), so the release
dates come from two sources: the asset's `Last-Modified` header and the Rekor integration time. Both agree.

**Age rule (at least 2 weeks old):** met by both. Echidna 2.4.0 is 32 days old; Medusa 1.5.1 is about 9 months old.

**Runtime dependencies**

- Echidna is a static binary.
- Medusa is a Go binary linked against glibc. It needs `GLIBC_2.34`, which is higher than the lock's stated platform floor of 2.28.
  This machine has 2.39. The requirement is recorded in the artifact's `note`.
- Both fuzzers compile through `crytic-compile`, and both run `slither` for constant extraction. The image already has both in the
  Slither virtualenv (crytic-compile 0.3.11, slither 0.11.3), so **no Python package is added** and `slither-requirements.lock` is unchanged.
- The virtualenv also holds a `solc-select` `solc` shim, which would try the network. The runner therefore puts the pinned solc first on
  `PATH` and also passes `--solc <pinned path>` to crytic-compile.

**Halmos: not added.** The image has one Python requirements set, the Slither virtualenv. Adding Halmos (and z3-solver) with
`--require-hashes` would change that requirements file and the Slither virtualenv, so it would no longer be a pure addition to the
active lock. Doing it cleanly needs either a second `python_packages` entry, which `scripts/tools-image.ts` does not support, or a
separate lock decision.

## How the lock was made, built and verified

The lock was made by copying `tools.lock.json`, then making four changes:

1. `image_root` is `/root/.cache/agentsmith-tools/image-fuzz`.
2. One sentence is added to `image_root_note`.
3. The two artifacts are appended.
4. The virtualenv `tree_sha256` was reset to null, then recorded on the first build.

Every other artifact is byte-identical, including the python and forge-std tree digests. `scripts/tools-image-fuzz-lock.test.ts` checks this.

    scripts/tools-image.sh build   --lock deploy/tools/tools.lock.fuzz.json --record-trees   # first build: records the venv tree digest
    scripts/tools-image.sh destroy --lock deploy/tools/tools.lock.fuzz.json
    scripts/tools-image.sh build   --lock deploy/tools/tools.lock.fuzz.json                  # second build: REPRODUCES every tree digest
    AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image-fuzz scripts/tools-image.sh verify --lock deploy/tools/tools.lock.fuzz.json

The second build reproduced every tree digest:

- python `a8e0ba16…`
- forge-std `821f2285…`
- venv `49dd27fc27928181a542573ed54943a02d9bcb91f162c5bcf8fae9c490a51279`

The venv digest is new because the virtualenv records its own absolute path. The build recorded `medusa version 1.5.1` and `Echidna 2.4.0`
(`--version`, now also written into the image manifest). All 40 solc reported their pinned `+commit` builds.

Verify output (full: `verify.txt`):

    verified /root/.cache/agentsmith-tools/image-fuzz against lock c2cc35596b68… in 1077 ms
      ... forge 1.5.1, 40 solc, python 3.12.13, forge-std 1.9.7 as in the active lock ...
      medusa   1.5.1    file 86e54c586e49e6bf9676f448218e10475afacb0a8bd5ca1aea234f66db7169d6  (published)
      echidna  2.4.0    file a3f1ff5116839965524af797702c1fa4e57793ece8d9cd5365c0381fea1a6da4  (published)
      slither  0.11.3   tree 49dd27fc27928181a542573ed54943a02d9bcb91f162c5bcf8fae9c490a51279  (published (PyPI sha256, --require-hashes))
    secret scan: 9253 files, 8 credential-looking environment values checked, 0 hits
    size: 753328027 bytes

Code changes, both additive (a lock without the fuzzers behaves exactly as before):

- `apps/api/src/engine/tools/tools-image.ts`: `verifyToolsImage` returns `fuzzers: { medusa, echidna }`, the verified paths, when the lock has them.
- `scripts/tools-image.ts`: `build` records `medusa --version` and `echidna --version` in the manifest when the lock has them.

## Smoke test (synthetic fixtures only)

`scripts/calibration/fuzz-smoke.ts` runs both fuzzers through the project runner (`runFixed`) and C4 sandbox. That means no network, a
read-only image and snapshot, a per-run uid, and a cgroup. The binaries are the verified paths from `verifyToolsImage`. The fixtures were
written for this test, in `scripts/calibration/fuzz-fixtures/`. They use pragma `0.8.28`, chosen by the same pragma selection the Slither
runner uses. No external, eval or library data is used.

- `CapBroken.sol`: `add(uint8 by)` adds without a check. The invariant `count <= CAP (10)` must break.
- `CapHolds.sol`: the same counter, but an over-cap `add` is ignored. The invariant must hold.

Campaigns:

- Medusa: 2 workers, test limit 20 000, sequence length 20, 90 s timeout, property testing only.
- Echidna: test limit 20 000, sequence length 20, seed 1. Echidna refuses `--seed` together with `--timeout`, so the test limit alone bounds
  it.

The run passes only when the output line for the property and the exit code agree (Medusa: 7 = failed, 0 = passed; Echidna: 1 = failed,
0 = passed).

    npx tsx scripts/calibration/fuzz-smoke.ts --out eval/brief/FUZZ-TOOLS/smoke-2.json

| run | tool | fixture | expected | verdict | exit | ms | counterexample |
|---|---|---|---|---|---|---|---|
| smoke-1 | medusa 1.5.1 | CapBroken | failed | **failed** | 7 | 2977 | `add(255)` |
| smoke-1 | echidna 2.4.0 | CapBroken | failed | **failed** | 1 | 3164 | shrunk to `add(11)` |
| smoke-1 | medusa 1.5.1 | CapHolds | passed | **passed** | 0 | 5674 | (none) |
| smoke-1 | echidna 2.4.0 | CapHolds | passed | **passed** | 0 | 5042 | (none) |
| smoke-2 | medusa 1.5.1 | CapBroken | failed | **failed** | 7 | 2475 | `add(117)` |
| smoke-2 | echidna 2.4.0 | CapBroken | failed | **failed** | 1 | 2779 | shrunk to `add(11)` |
| smoke-2 | medusa 1.5.1 | CapHolds | passed | **passed** | 0 | 5629 | (none) |
| smoke-2 | echidna 2.4.0 | CapHolds | passed | **passed** | 0 | 5382 | (none) |

All 8 runs gave the expected verdict, with `network: none` and no OOM kill. Both runs report the same tools_image_id `2f1ba144…`. Medusa
does not take a fixed seed, so its counterexample changes between runs.

**Found while testing:** with `coverageEnabled: false`, Medusa 1.5.1 crashes. It panics with a nil pointer in `CoverageTracer.SetInitialContractsSet`.
The runner therefore leaves coverage on. Its reports go to the sandbox workspace, which is deleted after each run. Any future Medusa runner
must do the same.

Statuses:

- **BUILT:** yes.
- **CONNECTED:** the smoke runner only. No engine or brain step calls a fuzzer yet.
- **VALIDATED / DEMONSTRATED:** no. Two synthetic fixtures only.

## How to switch (TSK's decision)

1. `cp deploy/tools/tools.lock.fuzz.json deploy/tools/tools.lock.json`. Keep the current active lock as
   `deploy/tools/tools.lock.f0bb-previous.json`, the way Q-018 kept `f567-previous`.
2. Point `AGENTSMITH_TOOLS_ROOT` at `/root/.cache/agentsmith-tools/image-fuzz` wherever the image is selected.
   `scripts/tools-image.sh verify` then verifies it with no `--lock`.
3. Update the tests that pin the active lock's hash:
   - `scripts/tools-image-lock.test.ts` checks that the active lock equals `q018-wide`.
   - `scripts/tools-image-fuzz-lock.test.ts` checks that the active lock is `f0bb4780…`.

   After a switch, these tests must say which lock is the previous one.

Nothing that uses Slither, forge or solc changes. Their artifacts and selection are identical, and only the venv digest differs (it depends
on the path).

## How to roll back

- **Before a switch:** `scripts/tools-image.sh destroy --lock deploy/tools/tools.lock.fuzz.json` removes only `image-fuzz`. The sandbox
  cgroups, which are shared, are left alone. Then delete the lock, or keep it.
- **After a switch:** copy `deploy/tools/tools.lock.f0bb-previous.json` back to `deploy/tools/tools.lock.json`, and point
  `AGENTSMITH_TOOLS_ROOT` at `/root/.cache/agentsmith-tools/image-q018` again. That image is never touched by this work, and it verifies
  against `f0bb4780…` as before.

## Files

- `deploy/tools/tools.lock.fuzz.json`: the proposed lock.
- `scripts/tools-image-fuzz-lock.test.ts`: tests for the lock and for the pure parts of the runner.
- `scripts/calibration/fuzz-smoke.ts` and `scripts/calibration/fuzz-fixtures/`: the smoke runner and its fixtures.
- `eval/brief/FUZZ-TOOLS/smoke-1.json`, `smoke-2.json`: the two smoke runs.
- `eval/brief/FUZZ-TOOLS/verify.txt`: the image verify output.
