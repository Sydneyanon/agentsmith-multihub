# Amendment 2 (2026-11-29): benchvm/4 for the author VM (cgroup v2 sandbox, no reboot)

**Why an amendment.** `ISOLATION-VERIFICATION-PLAN.md` is hash-locked by the G0 approval, so it changes only by a dated amendment.
This one implements the owner's decision of 2026-11-29 ("Choose Option 1": a cgroup v2 validator sandbox, removing the reboot that
Amendment 1 introduced). **No criterion, threshold, gate, safeguard or approval boundary changes;** O11, the preregistration, the
enforcer and the benchmark material are untouched. Every change is equal or stricter, or adds verification.

## 1. The author VM uses benchvm/4 (supersedes the benchvm/3 row of Amendment 1 §1)

| version | commit | sha256 of `benchvm.sh` | use |
|---|---|---|---|
| benchvm/3 | `2cd3254124309fedc020e1493eb708d9f4b13ecb` | `1055cc6b588b00d6f04af32304f20ce88c94aab7fae24731e47abf4269e27382` | superseded |
| **benchvm/4** | `1434ddf34d4a0654afc09643a64d0f642f033186` | `2c514d8c723f4042da4a2e9dcd267a584d3b25eed3212a7c717c82e58f30c6ca` | **current** (checked: the raw GitHub file at that commit has this sha256) |

Download line on the VM:
`curl -fsSLO https://raw.githubusercontent.com/Sydneyanon/agentsmith-multihub/1434ddf34d4a0654afc09643a64d0f642f033186/deploy/bench-vm/benchvm.sh`
then `sha256sum benchvm.sh` must print the sha256 above.

**Order on the author VM (no reboot):** `setup author` → `kit` → `lock` → `verify author` (RESULT: PASS, 38/38) → log in (`bench`,
`bench-claude`) → `verify author` again → M1–M5 → V-I0. Amendment 1's reboot step is removed; nothing touches the boot configuration.

## 2. The pinned validator kit

- Repository commit **`e041a46950164d302907430b90000a11f76f3818`**, tree digest
  **`27ba20c0963f585fc9342e856cd8b20ac3634999bb0752643bc292ad725041af`** (`benchvm.sh tree-digest`). Constants in benchvm/4; `kit` refuses
  any other tree. Supersedes `7e3d879…` / `0ef13532…`.
- Access restrictions as in Amendment 1 §2 (unchanged; re-tested).

## 3. What changed

- The validator sandbox runs on cgroup v2 as well as v1 (`apps/api/src/engine/tools/tool-host/cgroup.ts`, `deploy/tools/sandbox.sh`):
  memory (`memory.max`, swap 0), pids, CPU bandwidth; each limit written and read back; the process's membership checked; no usable
  cgroup → the run is refused (`SANDBOX_UNAVAILABLE`, fail closed).
- `kit` step 2 and the new check **V36** prove on the actual boot that the limits bite (a 256 MiB write under 64 MiB is OOM-killed, a busy
  loop under a 10 % quota is throttled, a fork past `pids.max` is refused). If they do not, `kit` stops before installing anything:
  a pre-login script failure under O11 (b), as before.
- Compile and validation outputs are unchanged: AT-ENF result `b2f52016…`, EX01 report `7d0464d2…`, `EX01-BASELINE-PROOF.json`
  byte-identical, E-ALLOW module untouched. `git diff 88031fc -- apps/api/src/engine/tools deploy/tools` is cgroup plumbing only.

## 4. Evidence

- `deploy/bench-vm/tests/RESULT-qemu-vm-test-2026-11-29.log`: emulated **Ubuntu 24.04** VM (qemu TCG, official signed cloud image,
  kernel 6.8, systemd 255, cgroup v2 only), `/etc/os-release` shimmed as Debian 12. Kit of a scratch commit with byte-identical code
  (`cbe1bf1`, digest `81444d60…`): setup, real kit, lock, **verify 38/38 PASS**, the 92 adversarial attempts refused with benchvm/3's
  exit codes (twice, before and after a reboot), the four report sha256s unchanged, limits sampled during a live run, fail-closed
  with the cgroup hidden, verify 38/38 after an ordinary reboot with the boot configuration byte-identical.
- `deploy/bench-vm/tests/RESULT-cgroupv2-host-regression-2026-11-29.log`: the cgroup v1 host, every regression unchanged.
- **Final run against the pinned commit `e041a46` itself: PASS** (2026-11-29 22:36 → 2026-11-30 03:46 UTC):
  `deploy/bench-vm/tests/RESULT-qemu-vm-test-pinned-e041a46-2026-11-29.log`. `kit` fetched `e041a46` and matched the tree digest
  `27ba20c0…`; `kit` with no arguments now installs from the pins (benchvm/3's placeholder refusal no longer applies). Verify
  **38/38 PASS** six times: after the lock, after the restores, after an ordinary reboot. The complete adversarial harness was run
  twice, before and after the reboot (the scratch run had lost part of phase 2's output to a logging bug, fixed). Every attempt was
  refused; the race attempts ended refused (exit 2) or failed (exit 1), never with a leak. The same single public file (`PACKAGING-CONTRACT.md`) is readable.
  The report sha256s match (`7d0464d2…`, `db08f67d…`, `70c3d321…`). Each tamper test failed the
  expected checks, and the boot configuration was unchanged after setup, kit and the reboot. The limits were enforced during a live
  run, nothing was left behind afterwards, and the sandbox failed closed when the cgroup was hidden.

## 5. Remaining risks (Ubuntu test vs the Debian 12 Linode)

Kernel 6.1 vs 6.8 (every interface used exists from 5.19); systemd 252 vs 255 (the code enables a missing controller itself; V36
proves the result); a swap disk on the Linode (swap is set to 0, which is stricter); sudo 1.9.13p3 (regex arguments need ≥ 1.9.10);
Debian apt sources and the real Claude installer untested here. Each of these is checked on the VM by `kit` step 2 and `verify`
before any login; a failure is handled under O11 (b). Not tested anywhere: a real Linode, the real internet for V26.

## 6. What does not change

As Amendment 1 §4: all prereg criteria, K10, counts and gates; G-ISO; O11 (b); the approval boundaries (no authoring, key generation,
sealing, VM creation or spend without the owner's explicit approval); $30 VM cap; $0 additional AI spend; 4.94M-token ceiling; KEY-1.
