# Author VM: the reboot in `benchvm.sh kit`, failure modes and recovery (review, 2026-11-29)

**Why there is a reboot.** The validator's sandbox enforces its memory, process and CPU limits with **cgroup v1** controllers. Debian 12
boots with cgroup v2 only. benchvm/3's `kit` therefore writes `/etc/default/grub.d/benchvm-cgroup-v1.cfg` (adds the kernel option
`systemd.unified_cgroup_hierarchy=0`), runs `update-grub` and stops; the owner reboots and runs `kit` again.

## What was verified, and what could not be

| claim | status | evidence |
|---|---|---|
| Debian-family `grub-mkconfig` reads `/etc/default/grub.d/*.cfg` | **verified** | Debian-derived `grub2-common` in a container: `grub-mkconfig` line 164 sources the folder |
| the drop-in appends the option without dropping Linode's own options | **verified** | the same sourcing logic gives `console=ttyS0,19200n8 net.ifnames=0 systemd.unified_cgroup_hierarchy=0` |
| `10_linux` puts `GRUB_CMDLINE_LINUX` on the kernel line | **verified** | lines 500 and 513 of `/etc/grub.d/10_linux` |
| Debian 12's systemd (252) honours the option | **not tested here** (known behaviour: supported until systemd 256, with a deprecation warning) | no Debian 12 boot is possible in this sandbox (no KVM; the Debian image servers are blocked) |
| a Linode actually boots through the distribution's GRUB | **not verified** (UNVERIFIED): Linode's configuration profile has a **Kernel** setting; only **"GRUB 2"** uses the distribution's GRUB. A Linode kernel ignores the drop-in | — |
| the whole sequence on a real Linode | **not tested** | — |

## Failure modes

At the moment of the reboot, **no benchmark material, no age key and no Claude login exist on the VM** (`kit` runs after `setup`
and before `lock`, login, G-ISO and any key generation). So no failure below can expose benchmark material. Each one is bounded in
cost by the owner deleting the VM (billing stops at deletion; a 4 GB VM costs $0.036/hour).

| # | what happens | how the owner sees it | recovery | what is lost |
|---|---|---|---|---|
| F1 | the profile's Kernel is not "GRUB 2": the VM boots, but the option is ignored | `kit` stops again: "no cgroup v1 controllers" | set Kernel to **GRUB 2** (Linode → the VM → Configurations → Edit → Kernel), reboot, run `kit` again | nothing |
| F2 | the VM does not come back (boot loop or kernel panic) | SSH times out for more than 5 minutes; the Linode's **LISH console** shows the boot | delete the VM (Linodes → ⋯ → Delete) | about $0.04; no material exists |
| F3 | it boots but cgroup v1 is still missing | `kit` stops again | delete the VM | about $0.04 |
| F4 | it boots; the `/proc` hiding service fails | `verify` fails V31 | delete the VM | about $0.04 |

**Pre-check that removes F1:** before running `kit`, the owner opens Linode → the VM → **Configurations** → Edit, and confirms that
**Kernel = "GRUB 2"**.

## The problem this review found: O11 as decided would turn F2 to F4 into A2

O11 (b) allows a replacement VM only for a pre-login script failure that is **independently reproduced in the committed test
kit**. A real-Linode boot problem **cannot be reproduced in the container kit**, and O11 says any unverifiable result means A2. So,
under the rules as approved, **a boot failure on the author VM would end Option B**, although no isolation check failed and no
material existed. That outcome should be decided **before** the VM is created, not after.

## Options for the owner

| option | what it means | risk | cost |
|---|---|---|---|
| **1. Remove the reboot (recommended).** Make the validator sandbox work with **cgroup v2**, which Debian 12 uses by default. No GRUB change, no reboot | a development change to the sandbox (tool-host, sandbox.sh), then AT-ENF, the validator and the kit tests re-run, new pins (Amendment 2). **Testing caveat:** this development sandbox itself runs cgroup v1, so the v2 path must be tested inside an emulated VM booted here from an Ubuntu 24.04 cloud image (reachable; cgroup v2 by default; a real kernel and systemd, but not Debian and not Linode) | low: the remaining untested part is "Debian 12 behaves like Ubuntu for cgroup v2", which is its default mode | about 2–3 hours of development and testing; no spend |
| 2. Keep the reboot, with the Kernel pre-check, and accept that F2 to F4 mean A2 | strict, as O11 stands | a boot problem ends Option B | none now |
| 3. Keep the reboot, and add a narrow O11 rule for **infrastructure boot failures before any login with no material** | changes O11; needs the owner's explicit amendment | weaker than option 2 | none now |

**Recommendation: option 1.** It removes the only step of the author-VM procedure that changes how the VM boots, keeps the VM in
Debian's default configuration, and leaves O11 unchanged. Its remaining untested assumption (cgroup v2 behaves on Debian 12 as on
Ubuntu 24.04) is far smaller than option 2's (a boot-option change on a Linode). With option 1, failure modes F1–F3 disappear; F4
(the `/proc` hiding) needs no reboot and fails `verify` before any login.

**Correction (same day).** An earlier draft of this section said option 1 could be "tested completely here". That was wrong: this
sandbox runs cgroup v1, so the v2 test needs the emulated VM described above.
