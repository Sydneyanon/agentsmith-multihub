# C4 tools image: pinned forge, solc and Slither for local development

**Scope.** A LOCAL DEVELOPMENT tools environment for the existing engine runner (`apps/api/src/engine/tools/`). It is never
deployed. No Fly config, Dockerfile or `deploy/release.json` refers to it, and the production build has no tool host (A39 unchanged).
It is built from `deploy/tools/tools.lock.json` by `scripts/tools-image.sh` and checked by `apps/api/src/engine/tools/tools-image.ts`.

**Order of work (disclosed).** The brief asked for this document before the build. The sections below were drafted as decisions
first, and then completed with what the build actually showed. The 0.4.x download source changed because of a refused checksum
(see "Download sources").

## Exact versions

| artifact | version | why |
|---|---|---|
| forge | **1.5.1** (commit b0a9dd9c, build 2025-12-19) | the version the code pins (`FOUNDRY_VERSION`); only `forge` is installed, not anvil, cast or chisel (no local chain) |
| solc | **0.8.28** | the eval corpus and the recorded Slither fixture use it; Foundry tests are 0.8.x |
| solc | **0.8.30** | added for usx-investigation-1 (owner-approved C4 scope: pinned solc versions): 19 of the 20 in-scope USX files pin `pragma solidity 0.8.30` exactly, which no other pinned compiler satisfies. Because selection takes the HIGHEST pinned solc a pragma allows, caret 0.8 pragmas (`^0.8.0`, `>=0.8.20`) now compile with 0.8.30 instead of 0.8.28 |
| solc | **0.4.26** | the last 0.4 release. Every caret pragma in crytic/not-so-smart-contracts (`^0.4.9` … `^0.4.23`) allows it |
| solc | **0.4.15** | the one exact pin in the target (`SpankChain.sol: pragma solidity 0.4.15`). It is also the fallback for caret pragmas that 0.4.26 rejects |
| Python | **3.12.13** (python-build-standalone 20260718, install_only_stripped) | a self-contained interpreter inside the image; the host Python is not used |
| Slither | **0.11.3** (`slither-analyzer==0.11.3`), with its 46 dependencies pinned with hashes in `deploy/tools/slither-requirements.lock` | `SLITHER_VERSION` |
| uv (build only) | 0.11.32 | creates the virtualenv. The build refuses any other uv, because the installed tree must be reproducible |

**What the solc set does not cover (decided, not hidden).** The set does not cover files without a pragma (4 in the target) or
files that need solc older than 0.4.15 (WalletLibrary.sol uses `invalidJumpLabel`, which was removed in 0.4.12). It also does not
cover code that no 0.4 compiler accepts (list_dos.sol: `require(x.transfer(..))`). Each such file is a recorded abstention. No
compiler is downloaded at runtime (no solc-select).

## Download sources and checksums

| artifact | URL | expected sha256 | source of the expected value |
|---|---|---|---|
| forge tarball | github.com/foundry-rs/foundry/releases/download/v1.5.1/foundry_v1.5.1_linux_amd64.tar.gz | `73640b01…dcfe88` (member `forge`: `a39fc191…435cce`) | **trust-on-first-use**. Foundry publishes no checksum file. It does publish a GitHub artifact attestation (`…attestation.txt` → attestations/15441851), but that could not be fetched here because api.github.com is blocked |
| solc 0.8.28 | github.com/ethereum/solidity/releases/download/v0.8.28/solc-static-linux | `9a0fb7e0…636f25` | **published**: ethereum/solc-bin `linux-amd64/list.json` (raw.githubusercontent.com; fetched file sha256 `a2e356d3…311609`) |
| solc 0.8.30 | raw.githubusercontent.com/ethereum/solc-bin/gh-pages/linux-amd64/solc-linux-amd64-v0.8.30+commit.73712a01 | `f3e987dc…c428f7` | published: `list.json` re-fetched 2026-11-29 (file sha256 `a2e356d3…311609`, the same file as above); its `sha256` for build `v0.8.30+commit.73712a01` matched the download, and `--version` reports `0.8.30+commit.73712a01` |
| solc 0.4.26 | raw.githubusercontent.com/ethereum/solc-bin/gh-pages/linux-amd64/solc-linux-amd64-v0.4.26+commit.4563c3fc | `5d577b3f…2fa4d0` | published (list.json, as above) |
| solc 0.4.15 | raw.githubusercontent.com/ethereum/solc-bin/gh-pages/linux-amd64/solc-linux-amd64-v0.4.15+commit.8b45bddb | `c71ac6c2…10c0cb` | published (list.json, as above) |
| Python | github.com/astral-sh/python-build-standalone/releases/download/20260718/cpython-3.12.13+20260718-x86_64-unknown-linux-gnu-install_only_stripped.tar.gz | `5854aa6e…cf0b79` | **published**: the release's `SHA256SUMS` (fetched file sha256 `d3634980…bcd64e`) |
| 47 wheels (Slither and its dependencies) | pypi.org (files.pythonhosted.org) | per wheel, in the requirements lock | **published**: PyPI's sha256 digests, recorded by `uv pip compile --generate-hashes`; installed with `--require-hashes --no-deps --only-binary :all:` |

**A refusal during the build.** The first build downloaded 0.4.26 from the GitHub release asset (`v0.4.26/solc-static-linux`).
It hashed `9f9da5a1…`, which is not the solc-bin build listed in `list.json`, and the build stopped with nothing installed. For old
versions the GitHub release asset and the solc-bin build are different binaries. The lock now names the solc-bin files, which match
their published hashes. binaries.soliditylang.org (which serves the same files) is blocked here.

**Installed-tree digests (reproducibility).** The Python install and the virtualenv are verified as whole trees. The digest covers
every file's path, mode and sha256, and every symlink target, in sorted order. Owners and mtimes are not covered. The lock records
python `a8e0ba16…746e51a` and venv `2c545bfd…e318cf44`. They were recorded by the first build (`--record-trees`). A second, clean
build (`destroy` then `build`) reproduced both digests exactly. Every later build refuses with `NOT REPRODUCIBLE` on any difference.

**usx-investigation-1 rebuild (2026-11-29).** After adding solc 0.8.30 the image was destroyed and rebuilt. The FIRST rebuild refused
with `NOT REPRODUCIBLE: virtualenv tree dc5c805d…` (lock `cf7bfa80…`) and left no manifest, so nothing could use it. The cause was not
found: the destroyed image could not be compared file by file. A second clean build from the same lock reproduced `cf7bfa80…` exactly
and verifies. The refusal worked as designed; that one build was not reproducible is recorded here, not hidden.

## Build and verification

```
scripts/tools-image.sh build      # downloads, refuses on any sha256 mismatch (exit 3), installs, checks the tree digests
scripts/tools-image.sh verify     # re-hashes every installed byte against the lock, then runs the credential scan
scripts/tools-image.sh path       # the image directory, for AGENTSMITH_TOOLS_ROOT
scripts/tools-image.sh run [--src DIR] -- CMD ...   # one command in the sandbox
scripts/tools-image.sh destroy    # removes the image and any leftover sandbox cgroup
```

**Stage 4 update.**
- The image directory is FIXED by the lock: `image_root = /root/.cache/agentsmith-tools/image`. `AGENTSMITH_TOOLS_HOME` is refused.
  The reason: a rebuild at another path gave a different virtualenv digest, because pyvenv.cfg and the script shebangs hold absolute
  paths. The digests were re-recorded at the fixed path (venv `cf7bfa80…`) and reproduced by a clean rebuild. Earlier, the stage-3
  image lived at `image-e79b621d72840b66`.
- **forge-std 1.9.7** is in the lock:
  - git tag v1.9.7 must resolve to commit `77041d2ce690e692d6e03cc812b57d1ddaa4d505`, and its `src/` to git tree
    `c72f8808a5d9acc872d1161ae74ca4e0408a84da`;
  - the installed `lib/forge-std` tree (src and the two licences) is pinned by sha256 `821f2285…`;
  - the checksum source is the published git tag and git object ids (via `git ls-remote` and a shallow clone; github.com archive
    URLs are blocked here);
  - forge reaches it only by a remapping and `allow_paths`, read-only in the sandbox.
- Image size: 261,004,548 bytes.

The image is made read-only (`a-w`) after the build. **Gap A is closed in the runner.** `verifyToolsImage` re-hashes every
installed byte against the lock before each Slither or forge use: about 0.4 s for the whole image. It never trusts the image's own
manifest for a hash. A version string is still read, but only as a consistency check.

## Network permissions

- **Build time only.** `curl` fetches the lock's URLs, and `uv` fetches PyPI. Both run with a scrubbed environment: PATH, a
  temporary HOME, LANG, and the proxy and CA variables only. The build uses https only (`--proto =https`) and refuses redirects to
  anything else.
- **Runtime: none.** Every tool process runs in a fresh network namespace that has only a loopback interface, which is down. The
  evidence: TCP to 1.1.1.1:443, to the session proxy and to 127.0.0.1 all fail with ENETUNREACH (101), and DNS fails.

## Credential exposure

- **Nothing in the image.** It contains only the lock's artifacts and the virtualenv. The CA bundle, netrc, npm, pip and Docker
  configuration and the registry credentials are not copied. The hub image's credentials (FLY_API_TOKEN, crane config) are never read.
- **How this is verified.**
  1. `verify` scans every file of the image for credential-store file names, and for the literal value of every
     credential-looking variable of the current environment (TOKEN, SECRET, PASSWORD, KEY, AUTH, …). Last run: 9,218 files and 7
     values, with 0 hits.
  2. At runtime the tool gets `env -i` with PATH, HOME=/agentsmith-work/home and LANG. The sandbox test checks that no host
     secret-like value appears in its output.
  3. The sandbox root does not contain the host's /root, /home or /etc. The image path's parent directories are empty except for
     the next path component (also tested).

## Isolation and limits (enforced, with evidence)

A tool run goes through `tool-host/exec.ts` and then `deploy/tools/sandbox.sh`:

| control | how | evidence (`apps/api/src/engine/tools/sandbox.test.ts`; output in `docs/research-runs/local-real-run-2/sandbox-evidence.txt`) |
|---|---|---|
| no network | `unshare --net` (also mount, pid, ipc, uts) | interfaces `["lo"]`; connects fail (101); DNS `gaierror` |
| minimal root | tmpfs root holding /usr (ro bind), the image (ro, same path), the snapshot (ro, noexec, `/agentsmith-snapshot`), /agentsmith-work and /tmp (private), /proc of the namespace, four /dev nodes, a generated /etc/passwd and /etc/group | root listing; /etc holds only `group` and `passwd` |
| non-root | a random uid/gid in 200000–1200000 per run, `setpriv --clear-groups --no-new-privs --inh-caps=-all --bounding-set=-all` | uid ≥ 200000, CapEff 0, NoNewPrivs 1 |
| read-only sources | ro bind mount; the host copy is owned by the run uid only for the run (directory 0700) | write gives `EROFS` |
| fresh workspace per run | a new tmpfs root per run; per-run uid | the second run sees neither the first run's file nor its /tmp; uids differ |
| memory | cgroup v1 `memory.limit_in_bytes` (+memsw when present), default 4 GiB | 512 MiB allocation under a 128 MiB limit: killed, `oomKilled: true` |
| processes | cgroup `pids.max` (default 256) + `RLIMIT_NPROC` | the 31st process fails with EAGAIN under `pids: 32` |
| CPU | cgroup `cpu.cfs_quota_us` (default 2 CPUs) + `RLIMIT_CPU` (1,200 s) | configured; not separately probed |
| disk | tmpfs root `size=` (default 2 GiB) + `RLIMIT_FSIZE` (1 GiB) | writing 200 MiB under 32 MiB gives `ENOSPC` |
| open files | `RLIMIT_NOFILE` 1024 | configured |
| wall time | every process starts in its own process group; on timeout the host kills the GROUP (SIGKILL), the pid namespace dies with its init (`--kill-child`), and the cgroup is emptied (every task killed) and removed | a 2 s timeout with five sleeping descendants: `timedOut`, no process of the run uid remains, cgroup directories removed. The same group kill outside the sandbox: a backgrounded grandchild is killed (tools-c4.test.ts) |

**Foundry specifics.** The generated `foundry.toml` sets `ffi = false`, `fs_permissions = []`, `offline = true`,
`auto_detect_solc = false`, an explicit solc path, and out/cache/broadcast in `/agentsmith-work`. Real-forge test: `vm.ffi` and
`vm.readFile` both revert, and a plain test passes.

## Storage and lifecycle

- **Size:** 260,171,171 bytes (about 248 MiB) on disk. Per-run tmpfs: up to the disk limit, freed with the namespace.
- **Destroy or reset:** `scripts/tools-image.sh destroy` (chmod u+w, rm -rf, remove leftover `agentsmith-tools/run-*` cgroups),
  then `build`. Each run's workspace is a tmpfs that disappears with its mount namespace. The host run directory and the cgroup are
  removed by the host after the run.

## Not done (honest)

- The forge binary is trust-on-first-use until the GitHub attestation can be checked (it needs api.github.com, or
  `gh attestation verify` with network access).
- This is not an OCI image. It is a content-verified directory. The `crane` approach of the hub image was not used: there is no
  base image to append to, and a directory verified byte for byte gives the same guarantee for local use. Docker was not used.
- The sandbox needs root, cgroup v1 and namespaces. Where it cannot run, a run is refused (`SANDBOX_UNAVAILABLE`), never run
  unsandboxed.
- `TOOLS_LOCK_PATH` is resolved relative to the source tree. A compiled `dist/` build looks for `dist/deploy/tools/` and finds no
  lock, so tools there are unverified and unavailable. Tools are meant to run from source (tsx), as the local demo does.
