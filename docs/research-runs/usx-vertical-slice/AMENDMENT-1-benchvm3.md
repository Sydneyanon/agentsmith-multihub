# Amendment 1 (2026-11-29): benchvm/3 for the author VM, the pinned validator kit, and the reproducible tools image

**Why an amendment.** `ISOLATION-VERIFICATION-PLAN.md` is hash-locked by the G0 approval (`G0-APPROVAL.md`), so it changes only by a
dated amendment. This file records what changed after G0 and why. **No criterion, threshold, gate, safeguard or approval boundary
changes.** Every change below is stricter or adds verification. It implements owner decisions of 2026-11-29 (author-kit issue 1:
relative imports only; issue 2: validator access approved with restrictions).

## 1. The author VM uses benchvm/3 (supersedes the benchvm/2 row of plan §9.4 for the author VM)

| version | commit | sha256 of `benchvm.sh` | use |
|---|---|---|---|
| benchvm/2 | `38d9f6a43b2ac70b412d2229ab5b3f3533d3f7d6` | `d2fa21297d893e1af4f5482e6d9e43226bc61d644abeed2b8b3ba7aafe578cb8` | superseded for the author VM |
| **benchvm/3** | `2cd3254124309fedc020e1493eb708d9f4b13ecb` | `1055cc6b588b00d6f04af32304f20ce88c94aab7fae24731e47abf4269e27382` | **current** (checked: the raw GitHub file at that commit has this sha256) |

Download line on the VM:
`curl -fsSLO https://raw.githubusercontent.com/Sydneyanon/agentsmith-multihub/2cd3254124309fedc020e1493eb708d9f4b13ecb/deploy/bench-vm/benchvm.sh`
then `sha256sum benchvm.sh` must print the sha256 above.

**Order on the author VM:** `setup author` → `kit` (it installs a cgroup-v1 boot option and stops: **reboot**, then run `kit`
again) → `lock` → `verify author` (RESULT: PASS, 38/38) → log in (`bench`, `bench-claude`) → `verify author` again → M1–M5 → V-I0.
Evaluator VMs keep the benchvm/2 procedure until their own kit is defined (not part of this amendment).

## 2. The pinned validator kit (what `kit` installs, root-only)

- Repository commit **`7e3d879d35443e37c0985cef753ecb2217c6d36f`**, tree digest **`0ef13532c3627d7769d4902e39e6b428fd5db88a68e00b99d31f5314b5dfb124`**
  (sha256 over mode, content sha256 and path of all 1436 tracked files; computed by `benchvm.sh tree-digest` and independently from
  git's objects by a separate implementation, identical). Both are constants in benchvm/3; `kit` refuses any other tree.
- The author can run only `sudo /usr/local/bin/bench-validate <name> [--set S1|S2|example]`; cannot read or modify the repository,
  the validator, node_modules, Node, the tools image, the wrapper, the sudo rule, work directories or logs (verify V27–V38).
- The author receives only the tools (`/opt/bench-tools`: forge, solc, forge-std) and the public author-kit documents
  (`AUTHOR-BRIEF.md`, `PACKAGING-CONTRACT.md`, `EX01/`), read-only.
- **New owner step:** one reboot during `kit` (Debian 12 boots cgroup v2 only; the validator sandbox needs cgroup v1). Untested on a
  real Linode: if `kit` still reports no cgroup v1 after the reboot, that is a pre-login script failure under O11 (b).
- Evidence: `deploy/bench-vm/tests/RESULT-kit-test-pinned-7e3d879-2026-11-29.log` (real GitHub fetch of the pinned commit, digest
  match, a wrong digest refused, 38/38 PASS, every adversarial attempt refused; container with Ubuntu shimmed as Debian 12, fake
  systemctl, `--privileged` for namespaces and cgroups, the tools image pre-staged from a lock-verified build).

## 3. Defects found and fixed on the way (all stricter)

| defect | fix | commit |
|---|---|---|
| EX01's `cases/` were silently missing from the pushed author kit (a local exclude rule `cases/`, which protects sealed cases, dropped them) | added explicitly by path; the committed EX01 validated from the commit itself (same report sha256 `7d0464d2…`) | `86c03df` |
| the benchmark validator was in the production build and tripped its import check | excluded from the production build, like the reproduction module | `2d26153` |
| the tools image did not rebuild reproducibly (three Python packages ship a clashing `site-packages/docs/`) | the stray directory is removed after install; venv tree digest re-recorded `f2827217…` (was `cf7bfa80…`); four independent fresh builds identical; AT-ENF result (`b2f52016…`) and EX01 report unchanged | `7e3d879` |
| the brief told authors they receive and run the validator code | brief and packaging contract now describe `bench-validate` and "relative imports only, no `remappings.txt`" | `fc406e4` |

## 4. What does not change

All prereg criteria, K10, counts and gates; G-ISO (V-I0, V-I6 E1–E5, AS2 as amended in §9.3, `verify` PASS before and after login,
M1–M5); O11 (b); approval boundaries (§9.8): no authoring, key generation, sealing, VM creation or spend without the owner's explicit
approval; $30 VM cap; $0 additional AI spend; 4.94M-token ceiling; KEY-1.
