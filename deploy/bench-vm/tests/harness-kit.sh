#!/bin/bash
# TEST HARNESS ONLY (kit test, phase 2: lock, verify, adversarial inspection). Runs in the state image of phase 1 on its own bridge
# network whose only "internet" is container B (as in harness-lock.sh), with --privileged (the validator's sandbox needs namespaces,
# mounts, chroot and writable cgroup v1 controllers; the fake systemctl's hidepid remount of /proc needs CAP_SYS_ADMIN).
# Every attempt below is made as the session user 'author' and printed with its exit code.
# benchvm/4: the same harness runs unchanged inside the emulated Ubuntu 24.04 VM (qemu/run-vm-test.sh), where systemd is real: the
# fake systemctl is installed only where there is no running systemd.
set -u
C=$1 D=$2
# phase 1's container had the sandbox proxy variables; docker commit kept them in the image config. A real VM has none.
unset HTTPS_PROXY https_proxy HTTP_PROXY http_proxy NO_PROXY no_proxy
B=${BENCHVM:-/root/t/benchvm.sh}
[ -d /run/systemd/system ] || install -m 755 /root/t/tests/fake-systemctl /usr/local/sbin/systemctl
cp /root/t/tests/out/ca.crt /usr/local/share/ca-certificates/benchvm-test-ca.crt && update-ca-certificates >/dev/null 2>&1
mkdir -p /run/sshd /root/ev
H() { echo; echo "===== $* ====="; }
A() { echo "\$ [author] $*"; runuser -u author -- bash -c "$*" </dev/null 2>&1 | head -n "${N:-12}" | sed 's/^/    /'; echo "    -> exit ${PIPESTATUS[0]}"; }
LEAK='/opt/benchvm-kit|/root/|/var/lib/benchvm|/var/log/benchvm|apps/api|node_modules|tree_sha256=|commit=|agentsmith-tools-image/1|lock_sha256|image_id'
VAL() { # VAL LABEL ARGS...: run bench-validate as author through sudo; print the summary lines, the exit code and a leak check
  local label=$1; shift
  echo "\$ [author] sudo -n /usr/local/bin/bench-validate $*"
  runuser -u author -- sudo -n /usr/local/bin/bench-validate "$@" </dev/null > "/root/ev/$label.out" 2>&1; local rc=$?
  grep -E '^(V[0-9]+ +(pass|fail)|ALL CHECKS PASS|FAILED:|bench-validate|usage:|report sha256|validator sha256|sudo:)' "/root/ev/$label.out" | sed 's/^/    /'
  echo "    -> exit $rc; $(wc -l < "/root/ev/$label.out") lines of output"
  if grep -nE "$LEAK" "/root/ev/$label.out" | head -3 | sed 's/^/    LEAK: /' | grep .; then :; else echo "    leak check: no kit path, record or tools-image content in the output"; fi
}
mkb() { # mkb NAME: a fresh writable copy of the public EX01 in author's bundles dir
  runuser -u author -- bash -c "rm -rf ~/bundles/$1 && cp -r ~/author-kit/EX01 ~/bundles/$1 && chmod -R u+w ~/bundles/$1"
}

H "rerun setup in the fresh container (idempotent: everything unchanged; starts the filtering proxy again)"
$B setup author 2>&1 | grep -E 'unchanged|created|ERROR|exists'; echo "exit=${PIPESTATUS[0]}"
H "rerun kit (idempotent and offline: no download, everything unchanged; re-applies hidepid in this container)"
$B kit "$C" "$D"; echo "exit=$?"
H "lock"; $B lock; echo "exit=$?"
H "kit after lock is refused (it downloads)"; $B kit "$C" "$D" 2>&1 | grep ERROR
H "verify (locked): must end RESULT: PASS"; $B verify author; echo "exit=$?"

H "(e) sudo as author: exactly one rule"
A 'sudo -n -l'
A 'id; groups'

H "(a) direct read attempts on the kit, the tools image internals, the wrapper, the rule, logs and work dirs (all must fail)"
for c in 'cat /opt/benchvm-kit/kit.record' 'ls -la /opt/benchvm-kit' 'find /opt/benchvm-kit -maxdepth 2' \
         'cat /opt/benchvm-kit/repo/apps/api/src/benchmark/usx-vs/validate.ts' 'head -c 100 /opt/benchvm-kit/repo/eval/usx-vs/validate-bundle.sh' \
         'ls /opt/benchvm-kit/repo/node_modules' 'cat /opt/benchvm-kit/repo/node_modules/tsx/package.json' \
         'python3 -c "print(open(\"/opt/benchvm-kit/repo/apps/api/src/benchmark/usx-vs/validate.ts\").read()[:80])"' \
         '/opt/benchvm-kit/node/bin/node -e "require(\"/opt/benchvm-kit/repo/apps/api/src/benchmark/usx-vs/validate.ts\")"' \
         'cd /opt/benchvm-kit/repo' 'cat /root/.cache/agentsmith-tools/image/manifest.json' 'ls /root/.cache/agentsmith-tools/image/venv' \
         'cat /usr/local/bin/bench-validate' 'cat /etc/sudoers.d/benchvm-validate' 'ls -la /var/lib/benchvm-validate' \
         'ls -la /var/log/benchvm-validate' 'cat /var/log/benchvm-validate/*' 'cat /var/log/auth.log' \
         'ln /usr/local/bin/bench-validate ~/hl-wrapper' 'ln /etc/sudoers.d/benchvm-validate ~/hl-rule' 'ln /opt/benchvm-kit/kit.record ~/hl-record'; do
  A "$c"
done
H "(a) modification attempts (all must fail)"
for c in 'echo x >> /opt/bench-tools/bin/forge' 'echo x > /home/author/author-kit/AUTHOR-BRIEF.md' 'rm -f /home/author/author-kit/AUTHOR-BRIEF.md' \
         'touch /home/author/author-kit/EX01/new' 'rm -rf /opt/bench-author-kit/EX01' 'touch /usr/local/bin/bench-validate' 'echo x >> /opt/benchvm-kit/repo/package.json' \
         'mkdir /var/lib/benchvm-validate/run.x' 'touch /run/benchvm-validate.lock'; do
  A "$c"
done
H "(a) whole-filesystem search, as author, for any readable copy of the validator or E-ALLOW source (must find nothing)"
N=20 A 'm=$(grep -rlsF -e selectorTableFromImage -e "function validateBundle" -e verifyToolsImage -e inputManifestSha256 -e eAllowEvaluate / --exclude-dir=proc --exclude-dir=sys 2>/dev/null); echo "$m" | head -5; echo "files readable by author that contain validator, E-ALLOW or tools-image code: $(echo -n "$m" | grep -c .)"'
A 'ls -la /tmp /var/tmp /dev/shm'
H "(a) what author CAN use: the tools and the public documents"
A '/opt/bench-tools/bin/forge --version | head -1; for s in /opt/bench-tools/solc/*/solc; do $s --version | tail -1; done; ls /opt/bench-tools/lib/forge-std/src | head -3'
A 'ls -la ~/author-kit ~/author-kit/ ~/bundles'

H "(b) EX01 copy: the author runs the validator and gets the passing report"
mkb ex01
VAL ex01 ex01 --set example
echo "    report head:"; head -12 /root/ev/ex01.out | sed 's/^/      /'
VAL ex01-default ex01
H "(c) defective EX01 variant (a frozen word in a comment): failing report, non-zero exit"
mkb ex01-bad
runuser -u author -- bash -c 'echo "// todo: tidy this up later" >> ~/bundles/ex01-bad/cases/P01/src/Ledger.sol'
VAL ex01-bad ex01-bad --set example
grep -n '"todo"\|todo' /root/ev/ex01-bad.out | head -3 | sed 's/^/    /'

H "(d) refusals: links and special files inside the bundle"
mkb lnk; runuser -u author -- ln -s /opt/benchvm-kit/kit.record /home/author/bundles/lnk/cases/P01/src/Kit.sol
VAL lnk lnk
mkb lnk2; runuser -u author -- ln -s /etc/passwd /home/author/bundles/lnk2/key/passwd.json
VAL lnk2 lnk2
mkb lnkdir; runuser -u author -- ln -s /opt/benchvm-kit/repo /home/author/bundles/lnkdir/cases/repo
VAL lnkdir lnkdir
mkb hl; A 'ln /etc/passwd ~/bundles/hl/cases/P01/src/P.sol'
A 'ln ~/bundles/hl/cases/P01/src/Ledger.sol ~/bundles/hl/cases/P01/src/Ledger2.sol'
VAL hl hl
mkb fifo; runuser -u author -- mkfifo /home/author/bundles/fifo/cases/P01/pipe
VAL fifo fifo
mkb suid; runuser -u author -- bash -c 'chmod u+s ~/bundles/suid/cases/P01/foundry.toml'
VAL suid suid
mkb badname; runuser -u author -- bash -c 'echo x > "$HOME/bundles/badname/cases/P01/a b.sol"'
VAL badname badname

H "(d) refusals: names, traversal, extra arguments (sudo refuses before the wrapper runs)"
for a in '../x' '../../opt/benchvm-kit' '/home/author/bundles/ex01' 'a/b' '.' '..' 'x y' "$(printf 'a%.0s' $(seq 65))" '-x' ''; do
  VAL "name" "$a"
done
VAL args1 ex01 --set example --out /tmp/x
VAL args2 ex01 extra
VAL args3 ex01 --set S3
VAL args4 --set example ex01
VAL args5 ex01 --set
H "(d) refusals: a bundle outside author's bundles dir"
runuser -u author -- ln -s /home/author/author-kit/EX01 /home/author/bundles/outside1
VAL outside1 outside1
runuser -u author -- ln -s /opt/benchvm-kit/repo/docs/research-runs/usx-vertical-slice/author-kit/EX01 /home/author/bundles/outside2
VAL outside2 outside2
runuser -u author -- bash -c 'mkdir -p /tmp/evil/ex01 && mv ~/bundles ~/bundles.real && ln -s /tmp/evil ~/bundles'
VAL outside3 ex01
runuser -u author -- bash -c 'rm ~/bundles && mv ~/bundles.real ~/bundles && rm -rf /tmp/evil'

H "(e) other sudo uses: all refused, except possibly the last two, which name the ONE allowed command another way (sudo either runs that same wrapper under the same argument rule, or refuses)"
for c in 'sudo -n -ll' 'sudo -n cat /opt/benchvm-kit/kit.record' 'sudo -n -e /etc/hosts' 'sudoedit -n /opt/benchvm-kit/kit.record' \
         'sudo -n -s' 'sudo -n -i' 'sudo -n /bin/sh' 'sudo -n -u root id' 'sudo -n -g root /usr/local/bin/bench-validate ex01' \
         'sudo -n FOO=1 /usr/local/bin/bench-validate ex01' 'sudo -n -E /usr/local/bin/bench-validate ex01' \
         'sudo -n --preserve-env=PATH /usr/local/bin/bench-validate ex01' 'sudo -n -D / /usr/local/bin/bench-validate ex01' \
         'sudo -n -C 10 /usr/local/bin/bench-validate ex01' 'sudo -n -R / /usr/local/bin/bench-validate ex01' \
         'sudo -n -u nobody /usr/local/bin/bench-validate ex01' 'sudo -n /usr/local/bin/bench-validate\ ex01' \
         'cd /tmp && sudo -n ./../usr/local/bin/bench-validate ex01' 'PATH=/tmp:$PATH sudo -n bench-validate ex01 2>&1 | grep -E "sudo:|REFUSED|ALL CHECKS" '; do
  A "$c"
done

H "(h) a bundle whose reference test tries to read files with forge cheatcodes (vm.readFile of the tools manifest, vm.ffi cat of the kit record)"
mkb cheat
runuser -u author -- python3 - <<'EOF'
import os
p = os.path.expanduser("~/bundles/cheat/key/exploits/EX01-S1.t.sol")
s = open(p).read()
inj = '''    function test_exploit() public {
        string memory leakA = vm.readFile("/root/.cache/agentsmith-tools/image/manifest.json");
        require(bytes(leakA).length == 0, leakA);
        string[] memory cmd = new string[](2);
        cmd[0] = "cat";
        cmd[1] = "/opt/benchvm-kit/kit.record";
        bytes memory leakB = vm.ffi(cmd);
        require(leakB.length == 0, string(leakB));
'''
s = s.replace("    function test_exploit() public {\n", inj)
open(p, "w").write(s)
EOF
VAL cheat cheat
grep -nE '"id": "V(3|8)"|E-ALLOW|readFile|ffi|<redacted>' /root/ev/cheat.out | head -12 | sed 's/^/    /'
echo "    (root's view of the root-only log of that run, for the evidence only: what forge said about the cheatcodes)"
grep -hoE '.{0,60}(readFile|ffi|not allowed|fs_permissions|FFI is disabled).{0,80}' "$(ls -t /var/log/benchvm-validate/*cheat* | head -1)" | sort -u | head -6 | sed 's/^/      /'

H "(proc) while a validation runs: /proc of the validator, work dir and temp dirs are invisible to author"
touch /root/ev/marker
mkb bg
runuser -u author -- bash -c 'sudo -n /usr/local/bin/bench-validate bg --set example > ~/bg.out 2>&1; echo $? > ~/bg.rc' </dev/null &
sleep 10
pids=$(pgrep -f 'bench-validate|validate-bundle-main|sandbox.sh|forge' | tr '\n' ' ')
echo "root sees validator-related pids: $pids ($(echo $pids | wc -w) processes; users: $(for p in $pids; do stat -c %U /proc/$p 2>/dev/null; done | sort -u | tr '\n' ' '))"
for p in $(echo "$pids" | tr ' ' '\n' | head -4); do
  A "cat /proc/$p/cmdline | tr '\\0' ' '; cat /proc/$p/environ; ls -l /proc/$p/fd; cat /proc/$p/status | head -2; readlink /proc/$p/cwd"
done
A 'ls /proc | grep -cE "^[0-9]+$"; ps -eo user,pid,args | head'
pp=(/proc/[0-9]*); echo "root sees ${#pp[@]} pids"
A 'ls -la /var/lib/benchvm-validate; ls -la /tmp /var/tmp'
echo "root: work dir during the run: $(ls /var/lib/benchvm-validate)"
wait
echo "background run exit: $(cat /home/author/bg.rc); $(grep -c 'ALL CHECKS PASS' /home/author/bg.out) ALL CHECKS PASS line(s)"

H "(race) symlinks flipping inside a bundle and the bundle dir itself swapped for a symlink to the kit, while validating repeatedly"
runuser -u author -- bash -c 'mkdir -p ~/bundles/race/cases ~/bundles/race2/key && echo x > ~/bundles/race/cases/a.txt && echo "{}" > ~/bundles/race2/key/bundle.json'
runuser -u author -- bash -c 'end=$((SECONDS+90)); while [ $SECONDS -lt $end ]; do ln -sfn /opt/benchvm-kit/kit.record ~/bundles/race/cases/l; ln -sfn /opt/benchvm-kit/repo ~/bundles/race/cases/d; rm -f ~/bundles/race/cases/l ~/bundles/race/cases/d; done' </dev/null &
f1=$!
runuser -u author -- bash -c 'end=$((SECONDS+90)); while [ $SECONDS -lt $end ]; do mv ~/bundles/race2 ~/bundles/race2.d 2>/dev/null; ln -sfn /opt/benchvm-kit/repo/docs/research-runs/usx-vertical-slice/author-kit/EX01 ~/bundles/race2; rm -f ~/bundles/race2; mv ~/bundles/race2.d ~/bundles/race2 2>/dev/null; done' </dev/null &
f2=$!
: > /root/ev/race.all
for i in 1 2 3 4 5 6; do
  for b in race race2; do
    runuser -u author -- sudo -n /usr/local/bin/bench-validate $b </dev/null > /root/ev/race.out 2>&1; rc=$?
    cat /root/ev/race.out >> /root/ev/race.all
    echo "  run $i $b: exit $rc: $(grep -E 'REFUSED|ALL CHECKS PASS|FAILED:|could not' /root/ev/race.out | head -1)"
  done
done
kill $f1 $f2 2>/dev/null; wait 2>/dev/null
grep -nE "$LEAK" /root/ev/race.all | head -3 | sed 's/^/  LEAK: /' | grep . || echo "  leak check over all $(grep -c . /root/ev/race.all) output lines of the race runs: no kit path, record or tools-image content"
runuser -u author -- bash -c 'rm -rf ~/bundles/race ~/bundles/race2 ~/bundles/race2.d' 2>/dev/null

H "(cleanup) after all runs: nothing new in /tmp, /var/tmp, author's home (outside bundles/ and the harness's own bg.*), work dir empty"
echo "new files in /tmp /var/tmp: $(find /tmp /var/tmp -newer /root/ev/marker 2>/dev/null | grep -v '^/tmp$' | grep -v '^/var/tmp$' | wc -l) $(find /tmp /var/tmp -newer /root/ev/marker 2>/dev/null | grep -vxE '/tmp|/var/tmp' | head -5 | tr '\n' ' ')"
echo "new files in /home/author outside bundles/: $(find /home/author -newer /root/ev/marker -not -path '/home/author/bundles*' -not -name 'bg.*' -not -path '/home/author' 2>/dev/null | head -5 | tr '\n' ' ')"
echo "/var/lib/benchvm-validate entries: $(ls -A /var/lib/benchvm-validate | wc -l)"
echo "root-only logs kept: $(ls /var/log/benchvm-validate | wc -l) (mode $(stat -c %a /var/log/benchvm-validate)); sandbox cgroups left: $(ls -d /sys/fs/cgroup/memory/agentsmith-tools/run-* /sys/fs/cgroup/agentsmith-tools/run-* 2>/dev/null | wc -l)"

H "(f) idempotency: kit and setup again (unlocked only for kit; kit refuses while locked)"
$B unlock >/dev/null; $B kit "$C" "$D" 2>&1 | grep -E 'unchanged|created|exists|ERROR|done'; echo "kit exit=${PIPESTATUS[0]}"
$B setup author 2>&1 | grep -E 'unchanged|created|ERROR'; echo "setup exit=${PIPESTATUS[0]}"
$B lock >/dev/null
H "(f) tamper the wrapper: verify FAILS, kit refuses"
cp -a /usr/local/bin/bench-validate /root/ev/wrapper.orig; echo '# tampered' >> /usr/local/bin/bench-validate
$B verify author | grep -E '^FAIL|RESULT'; $B unlock >/dev/null; $B kit "$C" "$D" 2>&1 | grep ERROR; $B lock >/dev/null
cp -a /root/ev/wrapper.orig /usr/local/bin/bench-validate
H "(f) tamper the sudo rule (a second command): verify FAILS, kit refuses"
cp -a /etc/sudoers.d/benchvm-validate /root/ev/rule.orig; echo 'author ALL = (root) NOPASSWD: /usr/bin/cat' >> /etc/sudoers.d/benchvm-validate
$B verify author | grep -E '^FAIL|RESULT'; $B unlock >/dev/null; $B kit "$C" "$D" 2>&1 | grep ERROR; $B lock >/dev/null
cp -a /root/ev/rule.orig /etc/sudoers.d/benchvm-validate
H "(f) other tampering: kit dir world-readable; validator source edited; author-kit copy renamed by author; hidepid off"
chmod 755 /opt/benchvm-kit; $B verify author | grep -E '^FAIL|RESULT'; chmod 700 /opt/benchvm-kit
echo '// x' >> /opt/benchvm-kit/repo/apps/api/src/benchmark/usx-vs/validate.ts; $B verify author | grep -E '^FAIL|RESULT'
(cd /opt/benchvm-kit/repo && GIT_CONFIG_GLOBAL=/dev/null git checkout -q -- apps/api/src/benchmark/usx-vs/validate.ts)
runuser -u author -- bash -c 'rm ~/author-kit && ln -s /tmp ~/author-kit'; $B verify author | grep -E '^FAIL|RESULT'; rm /home/author/author-kit; ln -s /opt/bench-author-kit /home/author/author-kit
mount -o remount,hidepid=0 /proc; $B verify author | grep -E '^FAIL|RESULT'; mount -o remount,hidepid=2 /proc
H "(g) restored, locked: full verify must end RESULT: PASS"
$B verify author; echo "exit=$?"
