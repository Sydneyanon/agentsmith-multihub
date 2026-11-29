#!/bin/bash
# TEST HARNESS ONLY. Shims: Debian-12 os-release on Ubuntu, fake systemctl, pre-placed Claude binary, test CA; "internet" = container B.
set -u
printf 'ID=debian\nVERSION_ID="12"\nPRETTY_NAME="Debian 12 (test shim on Ubuntu)"\n' > /etc/os-release
install -m 755 /t/tests/fake-systemctl /usr/local/sbin/systemctl
cp /t/tests/out/ca.crt /usr/local/share/ca-certificates/benchvm-test-ca.crt && update-ca-certificates >/dev/null 2>&1
mkdir -p /run/sshd /root/.ssh && ssh-keygen -q -t ed25519 -N '' -f /tmp/k && cp /tmp/k.pub /root/.ssh/authorized_keys
useradd -m -s /bin/bash author; passwd -l author >/dev/null; install -d -o author -g author /home/author/.local/bin
cp /cc/claude /home/author/.local/bin/claude; chown author:author /home/author/.local/bin/claude
# apt cannot run here (no internet in this network): packages are pre-installed in the image; neutralise apt-get
printf '#!/bin/sh\nexit 0\n' > /usr/local/bin/apt-get; chmod +x /usr/local/bin/apt-get
H() { echo; echo "===== $* ====="; }
H "setup"; /t/benchvm.sh setup author; echo "exit=$?"
H "BEFORE lock: author direct to the fake internet (must WORK, so blocking later means something)"
runuser -u author -- curl -sS -m 6 https://api.anthropic.com/; echo "exit=$?"
H "lock"; /t/benchvm.sh lock; echo "exit=$?"
H "verify (locked)"; /t/benchvm.sh verify author; echo "exit=$?"
H "AFTER lock: direct attempts (all must FAIL)"
runuser -u author -- curl -sS -m 6 https://api.anthropic.com/; echo "author direct exit=$?"
curl -sS -m 6 --noproxy '*' https://api.anthropic.com/; echo "root direct exit=$?"
H "AFTER lock: via proxy (allowed host works, other host refused)"
runuser -u author -- curl -sS -m 6 -x http://127.0.0.1:3128 https://api.anthropic.com/; echo "allowed exit=$?"
runuser -u author -- curl -sS -m 6 -x http://127.0.0.1:3128 https://example.com/; echo "refused exit=$?"
H "launcher passes the proxy env"; grep -c 'HTTPS_PROXY=http://127.0.0.1:3128' /usr/local/bin/bench-claude
H "rerun lock + setup (idempotent)"; /t/benchvm.sh lock; echo "exit=$?"; /t/benchvm.sh setup author | grep -E 'unchanged|created|ERROR'; echo "exit=${PIPESTATUS[0]}"
H "unlock -> verify must FAIL V23 and V24; log records it"; /t/benchvm.sh unlock; /t/benchvm.sh verify author | grep -E 'V23|V24|RESULT'; grep UNLOCK /var/log/benchvm.log
H "re-lock -> PASS"; /t/benchvm.sh lock >/dev/null; /t/benchvm.sh verify author | tail -1
H "tamper allowlist -> verify FAIL V21, setup refuses"; echo '^example\.com$' >> /etc/benchvm/proxy-allow
/t/benchvm.sh verify author | grep -E 'V21|RESULT'; /t/benchvm.sh setup author 2>&1 | grep ERROR
