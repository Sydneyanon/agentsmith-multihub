#!/bin/bash
# TEST ONLY. Boot the verified Ubuntu 24.04 cloud image (fetch-image.sh) as an emulated VM with qemu (TCG when there is no KVM):
# a copy-on-write overlay (the downloaded image is never written), a NoCloud seed (cloud-init) holding ONLY a throw-away SSH key
# generated for this test (root login by that key; no default user, no password), user-mode networking (the guest reaches the host as
# 10.0.2.2; host port SSH_PORT is forwarded to the guest's 22). The guest boots through its own GRUB and kernel, like a Linode with
# the "GRUB 2" kernel setting. Test-only guest configuration made by the seed (listed in the log): the apt-daily /
# unattended-upgrades timers are masked (no package upgrade starts in the middle of the test). apt reaches the Ubuntu mirrors over
# plain HTTP directly (the development host allows outbound HTTP; its HTTPS egress proxy refuses plain-HTTP requests with 405).
#   boot.sh WORK_DIR IMAGE PROXY_PORT [SSH_PORT=2222] [CPUS=4] [MEM_MB=8192]   (PROXY_PORT: unused here, kept for the interface)
# Leaves qemu running (pid in WORK_DIR/qemu.pid, serial console in WORK_DIR/console.log) and returns once SSH answers.
set -euo pipefail
w=${1:?work dir}; img=${2:?image}; : "${3:?proxy port}"; sport=${4:-2222}; cpus=${5:-4}; mem=${6:-8192}
mkdir -p "$w"; cd "$w"
[ -f id_test ] || ssh-keygen -q -t ed25519 -N '' -C benchvm-qemu-test -f id_test
qemu-img create -q -f qcow2 -F qcow2 -b "$img" disk.qcow2 40G
cat > meta-data <<EOF
instance-id: benchvm-qemu-test
local-hostname: benchvm-test
public-keys:
  - $(cat id_test.pub)
EOF
cat > user-data <<EOF
#cloud-config
users: []
disable_root: false
ssh_pwauth: false
package_update: false
package_upgrade: false
bootcmd:
  - [systemctl, mask, --now, apt-daily.timer, apt-daily-upgrade.timer, unattended-upgrades.service]
EOF
cloud-localds seed.iso user-data meta-data
accel=tcg; [ -w /dev/kvm ] && accel=kvm
qemu-system-x86_64 -name benchvm-test -machine q35,accel=$accel -cpu max -smp "$cpus" -m "$mem" \
  -drive file=disk.qcow2,if=virtio,format=qcow2 -drive file=seed.iso,if=virtio,format=raw,readonly=on \
  -netdev "user,id=n0,hostfwd=tcp:127.0.0.1:$sport-:22" -device virtio-net-pci,netdev=n0 \
  -display none -serial "file:$w/console.log" -daemonize -pidfile "$w/qemu.pid"
echo "boot: qemu pid $(cat qemu.pid), accel $accel, $cpus CPUs, $mem MB; waiting for SSH on 127.0.0.1:$sport" >&2
for _ in $(seq 1 360); do
  if ssh -q -o BatchMode=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o ConnectTimeout=5 -i id_test -p "$sport" \
       root@127.0.0.1 'cloud-init status --wait >/dev/null 2>&1; true' 2>/dev/null; then echo "boot: SSH up" >&2; exit 0; fi
  sleep 5
done
echo "boot: no SSH after 30 minutes (see $w/console.log)" >&2; exit 1
