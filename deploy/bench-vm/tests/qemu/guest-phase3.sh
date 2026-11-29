#!/bin/bash
# TEST HARNESS ONLY, root INSIDE the emulated VM (locked, after phase 2). Phase 3: cgroup v2 evidence and the limits of the sandbox.
#   (1) cgroup v2 is the only hierarchy; no boot option was changed;
#   (2) a live 'sudo bench-validate' run as author: its per-run cgroup is sampled while it runs (limits as configured) and is gone after;
#   (3) sandbox.test.ts and cgroup.test.ts of the installed kit commit, run on cgroup v2 from a root-only COPY of the kit's repository
#       (the kit itself stays untouched; V27/V28 must still pass afterwards): network, identity, memory OOM, peak memory, CPU
#       bandwidth, CPU seconds, timeout kills the group, fork bomb vs pids.max (pids.events), process limit, disk, workspaces;
#   (4) fail closed: with the sandbox's cgroup parent made unusable, the validator refuses to run and verify's V36 fails;
#   (5) verify again: RESULT: PASS.
set -u
B=${BENCHVM:-/root/t/benchvm.sh}
H() { echo; echo "===== $* ====="; }
H "(1) cgroup v2 only; no boot-option change since the VM was booted"
echo "/sys/fs/cgroup: $(stat -f -c %T /sys/fs/cgroup); v1 hierarchies mounted: $(awk '$3 == "cgroup"' /proc/self/mounts | wc -l)"
echo "controllers: $(cat /sys/fs/cgroup/cgroup.controllers)"; echo "root subtree_control: $(cat /sys/fs/cgroup/cgroup.subtree_control)"
echo "agentsmith-tools: procs=$(wc -l < /sys/fs/cgroup/agentsmith-tools/cgroup.procs) subtree_control=$(cat /sys/fs/cgroup/agentsmith-tools/cgroup.subtree_control) children=$(find /sys/fs/cgroup/agentsmith-tools -mindepth 1 -maxdepth 1 -type d | wc -l)"
grep -o 'systemd.unified_cgroup_hierarchy=[^ ]*\|cgroup_no_v1=[^ ]*' /proc/cmdline || echo "kernel command line has no cgroup option: $(cat /proc/cmdline)"
ls /etc/default/grub.d/; [ -e /etc/default/grub.d/benchvm-cgroup-v1.cfg ] && echo "GRUB DROP-IN PRESENT" || echo "no benchvm GRUB drop-in"

H "(2) a live validation as author; its per-run cgroup sampled while it runs"
runuser -u author -- bash -c 'rm -rf ~/bundles/cg && cp -r ~/author-kit/EX01 ~/bundles/cg && chmod -R u+w ~/bundles/cg'
runuser -u author -- bash -c 'sudo -n /usr/local/bin/bench-validate cg > ~/cg.out 2>&1; echo $? > ~/cg.rc' </dev/null &
seen=0
for _ in $(seq 1 600); do
  for d in /sys/fs/cgroup/agentsmith-tools/run-*; do
    [ -d "$d" ] || continue; seen=$((seen + 1))
    [ "$seen" -le 3 ] && echo "  $(basename "$d"): memory.max=$(cat "$d/memory.max") memory.swap.max=$(cat "$d/memory.swap.max" 2>/dev/null || echo n/a) pids.max=$(cat "$d/pids.max") cpu.max='$(cat "$d/cpu.max")' procs=$(wc -l < "$d/cgroup.procs") memory.current=$(cat "$d/memory.current") pids.current=$(cat "$d/pids.current")"
  done
  jobs %1 >/dev/null 2>&1 || break
  sleep 1
done
wait
echo "validation exit $(cat /home/author/cg.rc); $(grep -c 'ALL CHECKS PASS' /home/author/cg.out) ALL CHECKS PASS line(s); per-run cgroup samples: $seen"
echo "per-run cgroups left after the run: $(find /sys/fs/cgroup/agentsmith-tools -mindepth 1 -maxdepth 1 -type d | wc -l); processes of sandbox uids (>= 200000) left: $(ps -eo uid= | awk '$1 >= 200000' | wc -l)"
runuser -u author -- bash -c 'rm -rf ~/bundles/cg ~/cg.out ~/cg.rc'

H "(3) sandbox.test.ts + cgroup.test.ts of the kit commit on cgroup v2 (root-only copy of the kit repository; the kit is not touched)"
install -d -m 0700 /root/sbx /root/sbx/tmp /root/sbx/home
cp -a /opt/benchvm-kit/repo /root/sbx/repo
( cd /root/sbx/repo && env -i PATH=/opt/benchvm-kit/node/bin:/usr/sbin:/usr/bin:/sbin:/bin HOME=/root/sbx/home TMPDIR=/root/sbx/tmp LANG=C.UTF-8 \
    AGENTSMITH_TOOLS_ROOT=/root/.cache/agentsmith-tools/image timeout 3000 node_modules/.bin/vitest run apps/api/src/engine/tools/cgroup.test.ts apps/api/src/engine/tools/sandbox.test.ts 2>&1 ) \
  | grep -vE '^\s*$' | grep -E 'probe|hierarchy|✓|✗|×|FAIL|Test Files|Tests |Error|expected|skipped' | head -60
echo "per-run cgroups left: $(find /sys/fs/cgroup/agentsmith-tools -mindepth 1 -maxdepth 1 -type d | wc -l); processes of sandbox uids (>= 200000) left: $(ps -eo uid= | awk '$1 >= 200000' | wc -l)"
rm -rf --one-file-system /root/sbx

H "(4) fail closed: the sandbox's cgroup parent replaced by a plain directory (tmpfs mounted over it): no limits can be enforced"
mount -t tmpfs -o size=1m benchvm-test-not-a-cgroup /sys/fs/cgroup/agentsmith-tools
runuser -u author -- bash -c 'rm -rf ~/bundles/fc && cp -r ~/author-kit/EX01 ~/bundles/fc && chmod -R u+w ~/bundles/fc'
runuser -u author -- sudo -n /usr/local/bin/bench-validate fc </dev/null > /root/fc.out 2>&1; echo "bench-validate exit $? : $(grep -E 'bench-validate|ALL CHECKS|FAILED' /root/fc.out | head -2 | tr '\n' ' ')"
echo "root-only log of that run: $(grep -ohE 'SANDBOX_UNAVAILABLE|no writable cgroup[^"]{0,160}' "$(ls -t /var/log/benchvm-validate/*-fc-* | head -1)" | sort -u | head -3 | tr '\n' ' ')"
$B verify author | grep -E 'V36|V37|RESULT'
umount /sys/fs/cgroup/agentsmith-tools
runuser -u author -- bash -c 'rm -rf ~/bundles/fc'; rm -f /root/fc.out

H "(5) verify after the limit tests (locked): must end RESULT: PASS"
$B verify author; echo "exit=$?"
