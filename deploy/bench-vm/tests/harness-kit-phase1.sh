#!/bin/bash
# TEST HARNESS ONLY (kit test, phase 1: install). Runs in a container on the HOST network, so the REAL kit downloads go through the
# development sandbox's egress proxy (its CA is added to the trust store; HTTPS_PROXY/NO_PROXY/CA variables are passed to kit, which
# forwards only those). Shims as in harness-lock.sh: Debian-12 os-release on Ubuntu 24.04, fake systemctl, pre-placed Claude binary,
# apt-get neutralised (git sudo xz-utils tinyproxy nftables ... are pre-installed in the image). Nothing is locked here (host network).
# SHIM: the tools image is PRE-STAGED (run-kit-test.sh copies the development sandbox's lock-verified image to its fixed path before
# this runs), so 'scripts/tools-image.sh build' inside kit finds it "already built and verified"; a fresh build does not reproduce the
# lock (RESULT-kit-tools-build-2026-11-29.log). Every other kit step is real.
# The worktree is mounted at /root/t (inside root's 0700 home), so the session user can never reach it through the mount.
set -u
C=$1 D=$2
B=${BENCHVM:-/root/t/benchvm.sh}
printf 'ID=debian\nVERSION_ID="12"\nPRETTY_NAME="Debian 12 (test shim on Ubuntu)"\n' > /etc/os-release
install -m 755 /root/t/tests/fake-systemctl /usr/local/sbin/systemctl
cp /root/proxy-ca.crt /usr/local/share/ca-certificates/sandbox-egress-proxy-ca.crt && update-ca-certificates >/dev/null 2>&1
mkdir -p /run/sshd /root/.ssh && ssh-keygen -q -t ed25519 -N '' -f /tmp/k && cp /tmp/k.pub /root/.ssh/authorized_keys && rm -f /tmp/k /tmp/k.pub
chmod 700 /root
useradd -m -s /bin/bash author; passwd -l author >/dev/null; install -d -o author -g author /home/author/.local/bin
cp /root/cc/claude /home/author/.local/bin/claude; chown author:author /home/author/.local/bin/claude
printf '#!/bin/sh\nexit 0\n' > /usr/local/bin/apt-get; chmod +x /usr/local/bin/apt-get
H() { echo; echo "===== $* ====="; }
H "setup"; $B setup author; echo "exit=$?"
H "kit $C $D (REAL: git fetch from github.com, Node from nodejs.org, uv from github.com, npm ci from registry.npmjs.org; tools image pre-staged)"
export SSL_CERT_FILE=/etc/ssl/certs/ca-certificates.crt NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-certificates.crt
start=$(date +%s); $B kit "$C" "$D"; echo "exit=$? ($(( $(date +%s) - start ))s)"
H "kit with a WRONG tree digest is refused (the repo is already present, so this is offline)"
$B kit "$C" 0000000000000000000000000000000000000000000000000000000000000000; echo "exit=$?"
H "installed layout"; ls -ld /opt/benchvm-kit /opt/benchvm-kit/* /opt/bench-tools /root /root/.cache/agentsmith-tools/image \
  /usr/local/bin/bench-validate /etc/sudoers.d/benchvm-validate /var/lib/benchvm-validate /var/log/benchvm-validate /home/author/author-kit /opt/bench-author-kit /home/author/bundles
find /opt/bench-tools -maxdepth 3 | sort; ls -la /home/author/author-kit/ /opt/bench-author-kit
sed -e 's/=\(.\{12\}\).*/=\1.../' /opt/benchvm-kit/kit.record
