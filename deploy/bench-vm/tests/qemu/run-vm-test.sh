#!/bin/bash
# The benchvm/4 test in an EMULATED Ubuntu 24.04 VM (qemu; TCG when there is no KVM). TEST ONLY; run as root on a development host.
#   run-vm-test.sh CLAUDE_BINARY_DIR COMMIT TREE_SHA256 MIRROR_GIT_DIR [WORK_DIR=/root/qemu-vm/run]
# Needs: qemu-system-x86 qemu-utils cloud-image-utils openssh-client ubuntu-keyring openssl python3, and $HTTPS_PROXY (the development
# sandbox's egress proxy; the VM reaches it as 10.0.2.2) with its CA at /root/.ccr/ca-bundle.crt.
#   1. fetch-image.sh: the official cloud image of a fixed release, signature- and checksum-verified;
#   2. a throw-away test CA and certificate; the fake internet (fake-internet.py) on the host's 127.0.0.1:443;
#   3. the script under test: benchvm.sh with ONLY KIT_REPO_URL changed to file:///root/mirror.git (diff printed); MIRROR_GIT_DIR (a
#      bare repository holding COMMIT, e.g. from make-scratch-mirror.sh) is copied into the VM;
#   4. boot.sh; guest-phase1.sh (setup + kit, real), guest-phase2.sh (lock, verify, every adversarial test: harness-kit.sh),
#      guest-phase3.sh (cgroup v2 evidence, limits, fail-closed), one reboot, guest-postreboot.sh (verify again), harness-kit.sh
#      again after the reboot; power off.
# Under TCG (no KVM, 4 host CPUs) it takes about 5-6 hours (kit about 10 min, each 'verify' about 10 min): start it detached
# (setsid nohup ... > log &), not under a supervisor that stops long jobs.
set -euo pipefail
here=$(cd "$(dirname "$0")" && pwd); bv=$(cd "$here/../.." && pwd)
cc=${1:?claude binary dir}; C=${2:?commit}; D=${3:?tree digest}; mirror=${4:?mirror git dir}; w=${5:-/root/qemu-vm/run}
pport=${HTTPS_PROXY##*:}; pport=${pport%%/*}; [[ $pport =~ ^[0-9]+$ ]] || { echo "HTTPS_PROXY has no port" >&2; exit 2; }
H() { echo; echo "######## $* ########"; date -u +%FT%TZ; }
mkdir -p "$w"
H "1. the Ubuntu 24.04 cloud image (verified)"
img=$("$here/fetch-image.sh" "$w/dl")
H "2. test CA, certificate and the fake internet on the host (127.0.0.1:443)"
mkdir -p "$bv/tests/out"; cd "$bv/tests/out"
openssl req -x509 -newkey rsa:2048 -nodes -keyout ca.key -out ca.crt -days 2 -subj "/CN=benchvm-test-CA" 2>/dev/null
openssl req -newkey rsa:2048 -nodes -keyout srv.key -out srv.csr -subj "/CN=api.anthropic.com" 2>/dev/null
printf 'subjectAltName=DNS:api.anthropic.com,DNS:example.com\n' > san.ext
openssl x509 -req -in srv.csr -CA ca.crt -CAkey ca.key -CAcreateserial -out srv.crt -days 2 -extfile san.ext 2>/dev/null
python3 -I "$here/fake-internet.py" "$bv/tests/out/srv.crt" "$bv/tests/out/srv.key" 443 & fpid=$!
trap 'kill $fpid 2>/dev/null || true' EXIT
sleep 1; curl -sS --cacert ca.crt --resolve api.anthropic.com:443:127.0.0.1 https://api.anthropic.com/
H "3. the script under test"
sed 's|^KIT_REPO_URL=.*|KIT_REPO_URL=file:///root/mirror.git|' "$bv/benchvm.sh" > "$bv/tests/out/benchvm-mirror.sh"; chmod +x "$bv/tests/out/benchvm-mirror.sh"
diff "$bv/benchvm.sh" "$bv/tests/out/benchvm-mirror.sh" || true
echo "sha256 of benchvm.sh under test (before the one-line change): $(sha256sum < "$bv/benchvm.sh" | cut -c1-64)"
H "4. boot the VM"
"$here/boot.sh" "$w/vm" "$img" "$pport" 2222
echo "test-only guest configuration from the seed:"; sed 's/^/    /' "$w/vm/user-data"
S=(ssh -o BatchMode=yes -o StrictHostKeyChecking=no -o UserKnownHostsFile=/dev/null -o ServerAliveInterval=30 -i "$w/vm/id_test" -p 2222 root@127.0.0.1)
up() { for _ in $(seq 1 360); do "${S[@]}" -o ConnectTimeout=5 true 2>/dev/null && return 0; sleep 5; done; return 1; }
"${S[@]}" 'rm -rf /root/t /root/mirror.git /root/cc; mkdir -p /root/t /root/mirror.git /root/cc'
tar -C "$bv" --exclude='./tests/out/*.key' -cf - . | "${S[@]}" 'tar -C /root/t -xf -'
tar -C "$mirror" -cf - . | "${S[@]}" 'tar -C /root/mirror.git -xf -'
"${S[@]}" 'cat > /root/cc/claude && chmod 0755 /root/cc/claude' < "$cc/claude"
"${S[@]}" 'cat > /root/proxy-ca.crt' < /root/.ccr/ca-bundle.crt
G=(env BENCHVM=/root/t/tests/out/benchvm-mirror.sh)
H "5. PHASE 1 in the VM: setup + kit (real)"
"${S[@]}" "${G[*]} /root/t/tests/qemu/guest-phase1.sh $C $D $pport" 2>&1 || { echo "phase 1 failed (exit $?): stopping; the VM is left running for inspection"; exit 1; }
H "6. PHASE 2 in the VM: lock, verify, adversarial tests (tests/harness-kit.sh)"
"${S[@]}" "${G[*]} /root/t/tests/qemu/guest-phase2.sh $C $D" 2>&1 | grep -a -vE '^(download|clone) ' || echo "phase 2 ssh exit $?"
H "7. PHASE 3 in the VM: cgroup v2 evidence, limits, fail-closed"
"${S[@]}" "${G[*]} /root/t/tests/qemu/guest-phase3.sh" 2>&1 || echo "phase 3 ssh exit $?"
H "8. one ordinary reboot (resilience check), then verify"
"${S[@]}" 'cat /proc/sys/kernel/random/boot_id; systemctl reboot' || true
sleep 20; up || { echo "VM did not come back"; exit 1; }
"${S[@]}" "${G[*]} /root/t/tests/qemu/guest-postreboot.sh" 2>&1 || echo "post-reboot ssh exit $?"
H "8b. after the reboot: every adversarial test again (tests/harness-kit.sh; unlocked first, so it starts exactly as in phase 2)"
"${S[@]}" "${G[*]} sh -c '\$BENCHVM unlock >/dev/null; /root/t/tests/harness-kit.sh $C $D'" 2>&1 | grep -a -vE '^(download|clone) ' || echo "8b ssh exit $?"
H "9. power off"
"${S[@]}" 'systemctl poweroff' || true
for _ in $(seq 1 60); do kill -0 "$(cat "$w/vm/qemu.pid")" 2>/dev/null || break; sleep 2; done
echo "done"
