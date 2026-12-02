#!/bin/bash
# TEST HARNESS ONLY, root INSIDE the emulated VM. Phase 2: lock, verify and EVERY adversarial isolation test of the benchvm/3 kit test,
# by running tests/harness-kit.sh itself (unchanged except that its fake systemctl is not installed where systemd runs).
# Test environment for the lock's V24-V26 (as in the container tests): a fake "internet" on the HOST (qemu/fake-internet.py, reached
# as 10.0.2.2:443), named api.anthropic.com and example.com by /etc/hosts, with a throw-away test CA in the trust store.
set -u
C=$1 D=$2
H() { echo; echo "===== $* ====="; }
H "test environment: /etc/hosts names the host's fake internet; its throw-away CA is trusted (both test only)"
grep -q 'api.anthropic.com' /etc/hosts || echo '10.0.2.2 api.anthropic.com example.com   # benchvm qemu test only' >> /etc/hosts
grep api.anthropic.com /etc/hosts
cp /root/t/tests/out/ca.crt /usr/local/share/ca-certificates/benchvm-test-ca.crt && update-ca-certificates 2>&1 | tail -1
H "BEFORE lock: author reaches the fake internet directly (positive control: blocking it later means something)"
runuser -u author -- curl -sS -m 10 --noproxy '*' https://api.anthropic.com/; echo "exit=$?"
H "systemd state of benchvm's units (real systemd)"
systemctl --no-pager is-enabled benchvm-proxy.service benchvm-hidepid.service tinyproxy.service 2>&1 | paste -sd' '
systemctl --no-pager is-active benchvm-proxy.service benchvm-hidepid.service 2>&1 | paste -sd' '
/root/t/tests/harness-kit.sh "$C" "$D"
