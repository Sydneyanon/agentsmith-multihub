#!/bin/bash
# TEST HARNESS ONLY, root INSIDE the emulated VM, after ONE ordinary reboot (resilience check, not a step of the procedure):
# the boot configuration is still the one the VM was created with, cgroup v2 is active, and the lock, hidepid and the kit survived:
# verify must PASS without running anything else first.
set -u
B=${BENCHVM:-/root/t/benchvm.sh}
H() { echo; echo "===== $* ====="; }
H "after the reboot: uptime, boot configuration, cgroup, persistent units"
uptime; echo "boot id: $(cat /proc/sys/kernel/random/boot_id)"
{ echo "cmdline: $(cat /proc/cmdline)"
  for f in /etc/default/grub /etc/default/grub.d/* /boot/grub/grub.cfg; do [ -e "$f" ] && echo "$(sha256sum "$f")"; done
  echo "grub.d drop-ins: $(ls /etc/default/grub.d/ 2>/dev/null | tr '\n' ' ')"
  echo "/boot: $(find /boot -maxdepth 1 -printf '%f %s %TY-%Tm-%TdT%TH:%TM\n' 2>/dev/null | LC_ALL=C sort | sha256sum | cut -c1-64) (listing digest)"; } > /root/bootstate.after-reboot
if cmp -s /root/bootstate.before /root/bootstate.after-reboot; then echo "boot configuration identical to the one before setup (cmdline, /etc/default/grub*, grub.cfg, /boot)"
else echo "BOOT CONFIGURATION DIFFERS:"; diff /root/bootstate.before /root/bootstate.after-reboot; fi
echo "/sys/fs/cgroup: $(stat -f -c %T /sys/fs/cgroup); controllers: $(cat /sys/fs/cgroup/cgroup.controllers); agentsmith-tools present: $([ -d /sys/fs/cgroup/agentsmith-tools ] && echo yes || echo 'no (created at the first run)')"
echo "proc mount: $(awk '$2 == "/proc" { print $4 }' /proc/self/mounts)"
systemctl --no-pager is-active benchvm-lock.service benchvm-proxy.service benchvm-hidepid.service 2>&1 | paste -sd' '
nft list table inet benchvm >/dev/null && echo "nft table inet benchvm present"
H "verify author after the reboot: must end RESULT: PASS"
$B verify author; echo "exit=$?"
