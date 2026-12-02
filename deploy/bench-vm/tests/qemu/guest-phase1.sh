#!/bin/bash
# TEST HARNESS ONLY, runs as root INSIDE the emulated Ubuntu 24.04 VM (run-vm-test.sh copies deploy/bench-vm to /root/t, the mirror
# to /root/mirror.git, a Claude binary to /root/cc/claude and the sandbox's egress-proxy CA to /root/proxy-ca.crt).
# Phase 1: record the boot configuration, then 'setup author' and 'kit' FOR REAL (real systemd, real apt, real kernel, cgroup v2).
#   THE ONLY SHIM OF THE OS: /etc/os-release says Debian 12 (benchvm.sh refuses any other system). Test environment, not shims of the
#   OS: the egress proxy (HTTPS_PROXY=http://10.0.2.2:PORT and its CA in the trust store, for kit's HTTPS downloads; apt uses plain
#   HTTP directly), the Claude binary pre-placed in ~author/.local/bin (the installer's download host is blocked by the
#   development sandbox's proxy; setup then skips the install), and the repository fetched from a local mirror (KIT_REPO_URL of the
#   copy under test is file:///root/mirror.git, the only changed line; run-kit-test.sh's mechanism).
set -u
C=$1 D=$2 PPORT=$3
B=${BENCHVM:-/root/t/benchvm.sh}
H() { echo; echo "===== $* ====="; }
bootstate() { # everything a boot-option change would touch
  echo "cmdline: $(cat /proc/cmdline)"
  for f in /etc/default/grub /etc/default/grub.d/* /boot/grub/grub.cfg; do [ -e "$f" ] && echo "$(sha256sum "$f")"; done
  echo "grub.d drop-ins: $(ls /etc/default/grub.d/ 2>/dev/null | tr '\n' ' ')"
  echo "/boot: $(find /boot -maxdepth 1 -printf '%f %s %TY-%Tm-%TdT%TH:%TM\n' 2>/dev/null | LC_ALL=C sort | sha256sum | cut -c1-64) (listing digest)"
}
H "the VM as booted (stock Ubuntu 24.04 cloud image)"
. /usr/lib/os-release; echo "os: $PRETTY_NAME"; uname -a; systemctl --version | head -1; sudo -V | head -1
echo "/sys/fs/cgroup: $(stat -f -c %T /sys/fs/cgroup)  controllers: $(cat /sys/fs/cgroup/cgroup.controllers)  root subtree_control: $(cat /sys/fs/cgroup/cgroup.subtree_control)"
echo "proc mount: $(awk '$2 == "/proc" { print $4 }' /proc/self/mounts)"; echo "swap: $(swapon --show --noheadings | wc -l) device(s)"
bootstate | tee /root/bootstate.before
H "SHIM (the only one of the OS): /etc/os-release replaced (the original is kept as /root/os-release.orig)"
cp -L /etc/os-release /root/os-release.orig; rm -f /etc/os-release
printf 'ID=debian\nVERSION_ID="12"\nPRETTY_NAME="Debian 12 (test shim on Ubuntu 24.04)"\n' > /etc/os-release; cat /etc/os-release
H "test environment: the egress proxy's CA in the trust store; the Claude binary pre-placed for author (setup skips the installer)"
cp /root/proxy-ca.crt /usr/local/share/ca-certificates/sandbox-egress-proxy-ca.crt && update-ca-certificates 2>&1 | tail -1
H "setup author (real)"
start=$(date +%s)
id author >/dev/null 2>&1 || { adduser --disabled-password --comment '' author >/dev/null 2>&1 || adduser --disabled-password --gecos '' author >/dev/null; }
install -d -o author -g author /home/author/.local /home/author/.local/bin
install -o author -g author -m 0755 /root/cc/claude /home/author/.local/bin/claude
$B setup author; rc=$?; echo "exit=$rc ($(( $(date +%s) - start ))s)"; [ "$rc" = 0 ] || { echo "PHASE 1 ABORTED: setup failed"; exit 1; }
H "kit $C $D (REAL: apt, Node from nodejs.org, uv from github.com, npm ci from registry.npmjs.org, the tools image BUILT from the lock; repository from the local mirror)"
# HTTPS only: the proxy refuses plain-HTTP requests (405), and apt (plain HTTP) goes direct
export HTTPS_PROXY=http://10.0.2.2:$PPORT https_proxy=http://10.0.2.2:$PPORT
export SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt
start=$(date +%s); $B kit "$C" "$D"; rc=$?; echo "exit=$rc ($(( $(date +%s) - start ))s)"; [ "$rc" = 0 ] || { echo "PHASE 1 ABORTED: kit failed"; exit 1; }
H "kit with a WRONG tree digest is refused (the repo is already present, so this is offline)"
$B kit "$C" 0000000000000000000000000000000000000000000000000000000000000000; echo "exit=$?"
H "kit with no arguments: the pins of this benchvm.sh are placeholders, so it refuses"
$B kit; echo "exit=$?"
unset HTTPS_PROXY https_proxy SSL_CERT_FILE NODE_EXTRA_CA_CERTS
H "installed layout"
ls -ld /opt/benchvm-kit /opt/benchvm-kit/* /opt/bench-tools /root /root/.cache/agentsmith-tools/image \
  /usr/local/bin/bench-validate /etc/sudoers.d/benchvm-validate /var/lib/benchvm-validate /var/log/benchvm-validate /home/author/author-kit /opt/bench-author-kit /home/author/bundles
find /opt/bench-tools -maxdepth 3 | sort; ls -la /home/author/author-kit/ /opt/bench-author-kit
sed -e 's/=\(.\{12\}\).*/=\1.../' /opt/benchvm-kit/kit.record
H "after kit: cgroup v2 still the only hierarchy, and NO boot-option change"
echo "/sys/fs/cgroup: $(stat -f -c %T /sys/fs/cgroup); v1 hierarchies mounted: $(awk '$3 == "cgroup"' /proc/self/mounts | wc -l)"
echo "root subtree_control: $(cat /sys/fs/cgroup/cgroup.subtree_control); agentsmith-tools: $(cat /sys/fs/cgroup/agentsmith-tools/cgroup.subtree_control 2>/dev/null) (children: $(ls -d /sys/fs/cgroup/agentsmith-tools/*/ 2>/dev/null | wc -l))"
bootstate > /root/bootstate.after-kit
if cmp -s /root/bootstate.before /root/bootstate.after-kit; then echo "boot configuration UNCHANGED by setup and kit (cmdline, /etc/default/grub*, grub.cfg, /boot)"; else echo "BOOT CONFIGURATION CHANGED:"; diff /root/bootstate.before /root/bootstate.after-kit; fi
grep -E 'grub|unified_cgroup' /var/log/benchvm.log || echo "benchvm.log mentions no grub or cgroup boot option"
cat /var/log/benchvm.log
