#!/bin/sh
# LOCAL DEVELOPMENT tool sandbox (C4). Runs ONE command of the pinned tools image with:
#   - no network        a fresh network namespace (only a down loopback; no interface reaches anything)
#   - its own pid, mount, ipc and uts namespaces; the command is the namespace's only process tree, killed with it
#   - a minimal root    a tmpfs root (size = the disk limit) holding only /usr (read-only), the tools image (read-only, same path),
#                       the snapshot (read-only, /agentsmith-snapshot), a private writable /agentsmith-work and /tmp, /proc of the
#                       namespace, /dev/null|zero|random|urandom, and a generated /etc/passwd|group; no /root, /home, /etc of the host
#   - a non-root user   a per-run uid/gid (no supplementary groups, no capabilities, no_new_privs)
#   - a minimal env     PATH, HOME=/agentsmith-work/home, LANG only
#   - limits            memory, pids and CPU bandwidth by the per-run cgroup the caller created (cgroup v1 or v2, with every limit
#                       already written and read back); CPU seconds, file size, open files, processes by rlimits
# The caller (tool-host/exec.ts, tool-host/cgroup.ts) creates the cgroup, starts this script in its own process group, kills the group
# on timeout and removes the cgroup afterwards. Requires root (namespaces, mounts, chroot). Never used in production (the hub image has
# no tool host).
#
#   sandbox.sh <run-dir> <src-dir> <image-dir> <uid> <v1:NAME|v2:NAME|-> <disk-bytes> <cpu-seconds> <fsize-bytes> <nofile> <nproc> -- <cmd> [args...]
# <src-dir> is the materialised snapshot (bound read-only); <run-dir>/root is created and used as the mount point of the tmpfs root.
# v1:NAME joins /sys/fs/cgroup/{memory,pids,cpu}/NAME; v2:NAME joins /sys/fs/cgroup/NAME (unified hierarchy). The script refuses
# (exit 125) if the cgroup is missing, if joining fails, or if /proc/self/cgroup does not show the process in it afterwards (the path
# may carry a prefix where /sys/fs/cgroup is a container's sub-tree).
set -eu
PATH=/usr/sbin:/usr/bin:/sbin:/bin; export PATH
if [ "${1:-}" != "--inner" ]; then
  [ "$(id -u)" = "0" ] || { echo "sandbox.sh: needs root (namespaces, mounts, chroot)" >&2; exit 125; }
  CG="$5"
  # the snapshot becomes readable by the run uid only (its directory stays 0700); it is mounted read-only inside
  chown -R "$4:$4" "$2"
  case "$CG" in
    -) ;;
    v1:?*)
      CG=${CG#v1:}
      for c in memory pids cpu; do
        [ -d "/sys/fs/cgroup/$c/$CG" ] || { echo "sandbox.sh: cgroup $c/$CG missing" >&2; exit 125; }
        echo $$ > "/sys/fs/cgroup/$c/$CG/cgroup.procs"
        grep -Eq "^[0-9]+:([^:]*,)?$c(,[^:]*)?:(/.*)?/$CG\$" /proc/$$/cgroup || { echo "sandbox.sh: not in cgroup $c/$CG after joining" >&2; exit 125; }
      done ;;
    v2:?*)
      CG=${CG#v2:}
      [ -f /sys/fs/cgroup/cgroup.controllers ] && [ -f "/sys/fs/cgroup/$CG/memory.max" ] && [ -f "/sys/fs/cgroup/$CG/pids.max" ] \
        && [ -f "/sys/fs/cgroup/$CG/cpu.max" ] || { echo "sandbox.sh: cgroup v2 $CG missing or without memory, pids, cpu" >&2; exit 125; }
      echo $$ > "/sys/fs/cgroup/$CG/cgroup.procs"
      grep -Eq "^0::(/.*)?/$CG\$" /proc/$$/cgroup || { echo "sandbox.sh: not in cgroup $CG after joining" >&2; exit 125; } ;;
    *) echo "sandbox.sh: bad cgroup argument (v1:NAME, v2:NAME or -)" >&2; exit 125 ;;
  esac
  exec unshare --mount --net --pid --ipc --uts --fork --kill-child --propagation private -- /bin/sh "$0" --inner "$@"
fi
shift
RUN="$1"; SRC="$2"; IMAGE="$3"; U="$4"; DISK="$6"; CPU="$7"; FSIZE="$8"; NOFILE="$9"; NPROC="${10}"; shift 10
[ "$1" = "--" ] || { echo "sandbox.sh: expected --" >&2; exit 125; }
shift
R="$RUN/root"
mkdir -p "$R"
mount -t tmpfs -o "size=$DISK,mode=0755,nosuid,nodev" agentsmith-sandbox "$R"
mkdir -p "$R/usr" "$R/proc" "$R/dev" "$R/etc" "$R/tmp" "$R/agentsmith-snapshot" "$R/agentsmith-work/home" "$R$IMAGE"
for l in bin lib lib64 sbin; do ln -s "usr/$l" "$R/$l"; done
mount --bind /usr "$R/usr"; mount -o remount,bind,ro,nosuid,nodev "$R/usr"
mount --bind "$IMAGE" "$R$IMAGE"; mount -o remount,bind,ro,nosuid,nodev "$R$IMAGE"
mount --bind "$SRC" "$R/agentsmith-snapshot"; mount -o remount,bind,ro,nosuid,nodev,noexec "$R/agentsmith-snapshot"
for d in null zero random urandom; do touch "$R/dev/$d"; mount --bind "/dev/$d" "$R/dev/$d"; done
mount -t proc -o nosuid,nodev,noexec proc "$R/proc"
printf 'root:x:0:0::/nonexistent:/usr/sbin/nologin\nagentsmith-tool:x:%s:%s::/agentsmith-work/home:/usr/sbin/nologin\n' "$U" "$U" > "$R/etc/passwd"
printf 'root:x:0:\nagentsmith-tool:x:%s:\n' "$U" > "$R/etc/group"
chown -R "$U:$U" "$R/agentsmith-work"; chown "$U:$U" "$R/tmp"; chmod 0700 "$R/agentsmith-work"; chmod 1777 "$R/tmp"
cd "$R"
exec chroot "$R" /usr/bin/setpriv --reuid="$U" --regid="$U" --clear-groups --no-new-privs --inh-caps=-all --bounding-set=-all \
  /usr/bin/prlimit --cpu="$CPU" --fsize="$FSIZE" --nofile="$NOFILE" --nproc="$NPROC" --core=0 -- \
  /usr/bin/env -i PATH=/usr/bin:/bin HOME=/agentsmith-work/home LANG=C.UTF-8 /bin/sh -c 'cd /agentsmith-snapshot && exec "$@"' agentsmith-sandbox "$@"
